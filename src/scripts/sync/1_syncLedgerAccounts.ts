import path from "path";
import { Pool } from "pg";
import { fetchAllPages, getSyncConfig, writeJsonOutput } from "../utils/syncUtils";

type ChartOfAccount = {
  id: string;
  entity: "ChartOfAccount";
  accountNumber: string;
  name: string;
  accountType: string;
  description?: string;
  isActive: boolean;
  createdTime: string;
  updatedTime: string;
};

type SoftLedgerAccountType = "Asset" | "Liability" | "Equity" | "Revenue" | "Expense";
type NaturalBalance = "debit" | "credit";

type SoftLedgerLedgerAccount = {
  external_id: string;
  name: string;
  number: string;
  type: SoftLedgerAccountType;
  subtype: string;
  natural_balance: NaturalBalance;
  description: string | null;
  inactive: boolean;
};

const { baseUrl, token, dbUrl } = getSyncConfig();

const OUT_FILE = path.resolve(__dirname, "../../output/softledger-ledger-accounts.json");

function mapAccountType(accountType: string): {
  type: SoftLedgerAccountType;
  natural_balance: NaturalBalance;
} {
  switch (accountType) {
    case "BANK":
    case "ACCOUNTS_RECEIVABLE":
      return { type: "Asset", natural_balance: "debit" };
    case "ACCOUNTS_PAYABLE":
    case "OTHER_CURRENT_LIABILITY":
      return { type: "Liability", natural_balance: "credit" };
    case "EQUITY":
      return { type: "Equity", natural_balance: "credit" };
    case "INCOME":
      return { type: "Revenue", natural_balance: "credit" };
    case "EXPENSE":
    case "COST_OF_GOODS_SOLD":
      return { type: "Expense", natural_balance: "debit" };
    default:
      throw new Error(`Unsupported Abacus accountType: ${accountType}`);
  }
}

function toSoftLedgerAccount(a: ChartOfAccount): SoftLedgerLedgerAccount {
  const mapped = mapAccountType(a.accountType);

  return {
    external_id: a.id,
    name: a.name,
    number: a.accountNumber,
    type: mapped.type,
    subtype: a.accountType,
    natural_balance: mapped.natural_balance,
    description: a.description ?? null,
    inactive: !a.isActive,
  };
}

async function run() {
  const pool = new Pool({ connectionString: dbUrl });
  try {
    const abacusResults = await fetchAllPages<ChartOfAccount>(
      baseUrl,
      token,
      "/v1/ledger-accounts"
    );

    const payload: SoftLedgerLedgerAccount[] = abacusResults.map(toSoftLedgerAccount);

    for (const account of payload) {
      await pool.query(
        `INSERT INTO ledger_accounts
          (external_id, name, number, type, subtype, natural_balance, description, inactive)
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (external_id) DO NOTHING`,
        [
          account.external_id,
          account.name,
          account.number,
          account.type,
          account.subtype,
          account.natural_balance,
          account.description,
          account.inactive,
        ]
      );
    }

    writeJsonOutput(OUT_FILE, payload);
    console.log(`Inserted up to ${payload.length} ledger accounts into Postgres`);
    console.log(`Wrote ${payload.length} ledger accounts to ${OUT_FILE}`);
  } catch (err: any) {
    console.error(err.response?.data || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
