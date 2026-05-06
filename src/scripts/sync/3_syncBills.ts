import path from "path";
import { Pool } from "pg";
import {
  fetchAllPages,
  getSyncConfig,
  toIdMap,
  writeJsonOutput,
} from "../utils/syncUtils";

type BillInvoice = {
  invoiceNumber?: string;
  invoiceDate: string;
  glPostingDate: string;
  payFromChartOfAccountId: string;
};

type Bill = {
  id: string;
  entity: "Bill";
  vendorId: string;
  invoice: BillInvoice;
  dueDate?: string;
  description?: string;
  amount: string;
  amountDue: string;
  billCurrency: string;
  paymentStatus: string;
  archived: boolean;
  billLineItems: unknown[];
  createdTime: string;
  updatedTime: string;
};

type SoftLedgerBill = {
  external_id: string;
  vendor_external_id: string;
  ap_account_external_id: string;
  invoice_date: string;
  posting_date: string;
  due_date: string | null;
  description: string | null;
  currency: string;
  inactive: boolean;
};

const { baseUrl, token, dbUrl } = getSyncConfig();

const OUT_FILE = path.resolve(__dirname, "../../output/softledger-bills.json");

function toSoftLedgerBill(bill: Bill): SoftLedgerBill {
  return {
    external_id: bill.id,
    vendor_external_id: bill.vendorId,
    ap_account_external_id: bill.invoice.payFromChartOfAccountId,
    invoice_date: bill.invoice.invoiceDate,
    posting_date: bill.invoice.glPostingDate,
    due_date: bill.dueDate ?? null,
    description: bill.description ?? null,
    currency: bill.billCurrency,
    inactive: bill.archived,
  };
}

async function run() {
  const pool = new Pool({ connectionString: dbUrl });
  try {
    const abacusResults = await fetchAllPages<Bill>(baseUrl, token, "/v1/bills");

    const payload: SoftLedgerBill[] = abacusResults.map(toSoftLedgerBill);

    const vendorRows = await pool.query<{ id: string; external_id: string }>(
      `SELECT id, external_id FROM vendors`
    );
    const vendorIdByExternalId = toIdMap(vendorRows.rows);

    const ledgerRows = await pool.query<{ id: string; external_id: string }>(
      `SELECT id, external_id FROM ledger_accounts`
    );
    const ledgerIdByExternalId = toIdMap(ledgerRows.rows);

    let insertedOrUpdatedCount = 0;
    let skippedMissingVendorCount = 0;

    for (const bill of payload) {
      const vendorId = vendorIdByExternalId.get(bill.vendor_external_id);
      if (!vendorId) {
        skippedMissingVendorCount += 1;
        console.warn(
          `[SKIP] Missing vendor for bill ${bill.external_id}: ${bill.vendor_external_id}`
        );
        console.warn(JSON.stringify(bill, null, 2));
        continue;
      }

      const apAccountId = ledgerIdByExternalId.get(bill.ap_account_external_id);
      if (!apAccountId) {
        throw new Error(
          `Missing AP account for bill ${bill.external_id}: ${bill.ap_account_external_id}`
        );
      }

      await pool.query(
        `INSERT INTO bills
          (external_id, vendor_id, ap_account_id, invoice_date, posting_date, due_date, description, currency, inactive)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (external_id) DO UPDATE SET
          vendor_id = EXCLUDED.vendor_id,
          ap_account_id = EXCLUDED.ap_account_id,
          invoice_date = EXCLUDED.invoice_date,
          posting_date = EXCLUDED.posting_date,
          due_date = EXCLUDED.due_date,
          description = EXCLUDED.description,
          currency = EXCLUDED.currency,
          inactive = EXCLUDED.inactive`,
        [
          bill.external_id,
          vendorId,
          apAccountId,
          bill.invoice_date,
          bill.posting_date,
          bill.due_date,
          bill.description,
          bill.currency,
          bill.inactive,
        ]
      );
      insertedOrUpdatedCount += 1;
    }

    writeJsonOutput(OUT_FILE, payload);
    console.log(`Inserted/updated ${insertedOrUpdatedCount} bills into Postgres`);
    console.log(`Skipped ${skippedMissingVendorCount} bills due to missing vendors`);
    console.log(`Wrote ${payload.length} bills to ${OUT_FILE}`);
  } catch (err: any) {
    console.error(err.response?.data || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
