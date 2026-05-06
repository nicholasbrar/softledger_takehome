import path from "path";
import { Pool } from "pg";
import {
  fetchAllPages,
  getSyncConfig,
  toIdMap,
  writeJsonOutput,
} from "../utils/syncUtils";

type BillLineItem = {
  id: string;
  billId: string;
  lineNumber: number;
  description?: string;
  quantity: string;
  price: string;
  amount: string;
  classifications?: {
    chartOfAccountId?: string;
  };
};

type Bill = {
  id: string;
  entity: "Bill";
  billLineItems: BillLineItem[];
};

type SoftLedgerBillLineItem = {
  external_id: string;
  bill_external_id: string;
  ledger_account_external_id: string;
  line_type: string;
  description: string | null;
  amount: string;
  quantity: string;
  tax_amount: string | null;
};

const { baseUrl, token, dbUrl } = getSyncConfig();

const OUT_FILE = path.resolve(__dirname, "../../output/softledger-bill-line-items.json");

function toSoftLedgerBillLineItems(bills: Bill[]): SoftLedgerBillLineItem[] {
  const lineItems: SoftLedgerBillLineItem[] = [];

  for (const bill of bills) {
    for (const lineItem of bill.billLineItems ?? []) {
      const ledgerAccountExternalId = lineItem.classifications?.chartOfAccountId;
      if (!ledgerAccountExternalId) {
        continue;
      }

      lineItems.push({
        external_id: lineItem.id,
        bill_external_id: bill.id,
        ledger_account_external_id: ledgerAccountExternalId,
        line_type: "expense",
        description: lineItem.description ?? null,
        amount: lineItem.amount,
        quantity: lineItem.quantity,
        tax_amount: null,
      });
    }
  }

  return lineItems;
}

async function run() {
  const pool = new Pool({ connectionString: dbUrl });
  try {
    const allBills = await fetchAllPages<Bill>(baseUrl, token, "/v1/bills");

    const payload = toSoftLedgerBillLineItems(allBills);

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

    for (const lineItem of payload) {
      const billId = billIdByExternalId.get(lineItem.bill_external_id);
      if (!billId) {
        skippedCount += 1;
        console.warn(
          `[SKIP] Missing bill for line item ${lineItem.external_id}: ${lineItem.bill_external_id}`
        );
        console.warn(JSON.stringify(lineItem, null, 2));
        continue;
      }

      const ledgerAccountId = ledgerIdByExternalId.get(
        lineItem.ledger_account_external_id
      );
      if (!ledgerAccountId) {
        skippedCount += 1;
        console.warn(
          `[SKIP] Missing ledger account for line item ${lineItem.external_id}: ${lineItem.ledger_account_external_id}`
        );
        console.warn(JSON.stringify(lineItem, null, 2));
        continue;
      }

      await pool.query(
        `INSERT INTO bill_line_items
          (external_id, bill_id, ledger_account_id, line_type, description, amount, quantity, tax_amount)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (external_id) DO UPDATE SET
          bill_id = EXCLUDED.bill_id,
          ledger_account_id = EXCLUDED.ledger_account_id,
          line_type = EXCLUDED.line_type,
          description = EXCLUDED.description,
          amount = EXCLUDED.amount,
          quantity = EXCLUDED.quantity,
          tax_amount = EXCLUDED.tax_amount`,
        [
          lineItem.external_id,
          billId,
          ledgerAccountId,
          lineItem.line_type,
          lineItem.description,
          lineItem.amount,
          lineItem.quantity,
          lineItem.tax_amount,
        ]
      );
      insertedOrUpdatedCount += 1;
    }

    writeJsonOutput(OUT_FILE, payload);
    console.log(`Inserted/updated ${insertedOrUpdatedCount} bill line items into Postgres`);
    console.log(`Skipped ${skippedCount} bill line items`);
    console.log(`Wrote ${payload.length} bill line items to ${OUT_FILE}`);
  } catch (err: any) {
    console.error(err.response?.data || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
