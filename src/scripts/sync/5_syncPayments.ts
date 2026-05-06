import path from "path";
import { Pool } from "pg";
import {
  fetchAllPages,
  getSyncConfig,
  toIdMap,
  writeJsonOutput,
} from "../utils/syncUtils";

type BillPaymentAllocation = {
  id: string;
  billId: string;
  amount: string;
};

type BillPayment = {
  id: string;
  entity: "BillPayment";
  paymentDate: string;
  amount: string;
  memo?: string;
  fundingAccount: {
    id: string;
    type: string;
  };
  disbursement?: {
    type?: string;
    checkNumber?: string;
  };
  billPayments: BillPaymentAllocation[];
};

type SoftLedgerPayment = {
  external_id: string;
  type: string;
  payment_date: string;
  amount: string;
  check_number: string | null;
  memo: string | null;
  ledger_account_external_id: string;
  bill_external_id: string;
};

const { baseUrl, token, dbUrl } = getSyncConfig();

const OUT_FILE = path.resolve(__dirname, "../../output/softledger-payments.json");

function toSoftLedgerPayments(billPayments: BillPayment[]): SoftLedgerPayment[] {
  const payments: SoftLedgerPayment[] = [];

  for (const payment of billPayments) {
    for (const allocation of payment.billPayments ?? []) {
      payments.push({
        external_id: allocation.id,
        type: "manual",
        payment_date: payment.paymentDate,
        amount: allocation.amount,
        check_number: payment.disbursement?.checkNumber ?? null,
        memo: payment.memo ?? null,
        ledger_account_external_id: payment.fundingAccount.id,
        bill_external_id: allocation.billId,
      });
    }
  }

  return payments;
}

async function run() {
  const pool = new Pool({ connectionString: dbUrl });
  try {
    const allBillPayments = await fetchAllPages<BillPayment>(
      baseUrl,
      token,
      "/v1/bill-payments"
    );

    const payload = toSoftLedgerPayments(allBillPayments);

    const billRows = await pool.query<{ id: string; external_id: string }>(
      `SELECT id, external_id FROM bills`
    );
    const billIdByExternalId = toIdMap(billRows.rows);

    const ledgerRows = await pool.query<{ id: string; external_id: string }>(
      `SELECT id, external_id FROM ledger_accounts`
    );
    const ledgerIdByExternalId = toIdMap(ledgerRows.rows);

    let insertedOrUpdatedCount = 0;
    let skippedCount = 0;

    for (const payment of payload) {
      const billId = billIdByExternalId.get(payment.bill_external_id);
      if (!billId) {
        skippedCount += 1;
        console.warn(
          `[SKIP] Missing bill for payment ${payment.external_id}: ${payment.bill_external_id}`
        );
        console.warn(JSON.stringify(payment, null, 2));
        continue;
      }

      const ledgerAccountId = ledgerIdByExternalId.get(payment.ledger_account_external_id);
      if (!ledgerAccountId) {
        skippedCount += 1;
        console.warn(
          `[SKIP] Missing ledger account for payment ${payment.external_id}: ${payment.ledger_account_external_id}`
        );
        console.warn(JSON.stringify(payment, null, 2));
        continue;
      }

      await pool.query(
        `INSERT INTO payments
          (external_id, type, payment_date, amount, check_number, memo, ledger_account_id, bill_id)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (external_id, bill_id) DO UPDATE SET
          type = EXCLUDED.type,
          payment_date = EXCLUDED.payment_date,
          amount = EXCLUDED.amount,
          check_number = EXCLUDED.check_number,
          memo = EXCLUDED.memo,
          ledger_account_id = EXCLUDED.ledger_account_id`,
        [
          payment.external_id,
          payment.type,
          payment.payment_date,
          payment.amount,
          payment.check_number,
          payment.memo,
          ledgerAccountId,
          billId,
        ]
      );
      insertedOrUpdatedCount += 1;
    }

    writeJsonOutput(OUT_FILE, payload);
    console.log(`Inserted/updated ${insertedOrUpdatedCount} payments into Postgres`);
    console.log(`Skipped ${skippedCount} payments`);
    console.log(`Wrote ${payload.length} payments to ${OUT_FILE}`);
  } catch (err: any) {
    console.error(err.response?.data || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
