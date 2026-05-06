import path from "path";
import { Pool } from "pg";
import {
  fetchAllPages,
  getSyncConfig,
  toIdMap,
  writeJsonOutput,
} from "../utils/syncUtils";

type Address = {
  line1: string;
  line2?: string;
  city: string;
  stateOrProvince: string;
  zipOrPostalCode: string;
  country: string;
  payeeName?: string;
};

type Vendor = {
  id: string;
  entity: "Vendor";
  name: string;
  shortName?: string;
  email?: string;
  accountType: string;
  is1099: boolean;
  isActive: boolean;
  billCurrency: string;
  defaultExpenseAccountId?: string;
  address?: Address;
  contactName?: string;
  contactPhone?: string;
  createdTime: string;
  updatedTime: string;
};

type SoftLedgerVendor = {
  external_id: string;
  name: string;
  email: string | null;
  ein: string | null;
  is_1099: boolean;
  inactive: boolean;
  expense_account_external_id: string | null;
  address_line1: string | null;
  address_line2: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  address_country: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
};

const { baseUrl, token, dbUrl } = getSyncConfig();

const OUT_FILE = path.resolve(__dirname, "../../output/softledger-vendors.json");

function toSoftLedgerVendor(vendor: Vendor): SoftLedgerVendor {
  return {
    external_id: vendor.id,
    name: vendor.name,
    email: vendor.email ?? null,
    ein: null,
    is_1099: vendor.is1099,
    inactive: !vendor.isActive,
    expense_account_external_id: vendor.defaultExpenseAccountId ?? null,
    address_line1: vendor.address?.line1 ?? null,
    address_line2: vendor.address?.line2 ?? null,
    address_city: vendor.address?.city ?? null,
    address_state: vendor.address?.stateOrProvince ?? null,
    address_zip: vendor.address?.zipOrPostalCode ?? null,
    address_country: vendor.address?.country ?? null,
    contact_name: vendor.contactName ?? null,
    contact_phone: vendor.contactPhone ?? null,
    contact_email: vendor.email ?? null,
  };
}

async function run() {
  const pool = new Pool({ connectionString: dbUrl });
  try {
    const abacusResults = await fetchAllPages<Vendor>(baseUrl, token, "/v1/vendors");

    const payload: SoftLedgerVendor[] = abacusResults.map(toSoftLedgerVendor);

    const { rows } = await pool.query<{
      id: string;
      external_id: string;
    }>(`SELECT id, external_id FROM ledger_accounts`);
    const expenseAccountMap = toIdMap(rows);

    for (const vendor of payload) {
      const expenseAccountId = vendor.expense_account_external_id
        ? expenseAccountMap.get(vendor.expense_account_external_id) ?? null
        : null;

      await pool.query(
        `INSERT INTO vendors
          (external_id, name, email, ein, is_1099, inactive, expense_account_id, address_line1, address_line2, address_city, address_state, address_zip, address_country, contact_name, contact_phone, contact_email)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (external_id) DO UPDATE SET
          name = EXCLUDED.name,
          email = EXCLUDED.email,
          ein = EXCLUDED.ein,
          is_1099 = EXCLUDED.is_1099,
          inactive = EXCLUDED.inactive,
          expense_account_id = EXCLUDED.expense_account_id,
          address_line1 = EXCLUDED.address_line1,
          address_line2 = EXCLUDED.address_line2,
          address_city = EXCLUDED.address_city,
          address_state = EXCLUDED.address_state,
          address_zip = EXCLUDED.address_zip,
          address_country = EXCLUDED.address_country,
          contact_name = EXCLUDED.contact_name,
          contact_phone = EXCLUDED.contact_phone,
          contact_email = EXCLUDED.contact_email`,
        [
          vendor.external_id,
          vendor.name,
          vendor.email,
          vendor.ein,
          vendor.is_1099,
          vendor.inactive,
          expenseAccountId,
          vendor.address_line1,
          vendor.address_line2,
          vendor.address_city,
          vendor.address_state,
          vendor.address_zip,
          vendor.address_country,
          vendor.contact_name,
          vendor.contact_phone,
          vendor.contact_email,
        ]
      );
    }

    writeJsonOutput(OUT_FILE, payload);
    console.log(`Inserted/updated ${payload.length} vendors into Postgres`);
    console.log(`Wrote ${payload.length} vendors to ${OUT_FILE}`);
  } catch (err: any) {
    console.error(err.response?.data || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
