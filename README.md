## Database setup (PostgreSQL)

- Create an empty database (e.g. `softledger_takehome`).
- Apply the target schema from `src/scripts/db/initSoftLedgerSchema.sql` against that database (any SQL client is fine). Example if `psql` is on your PATH:

  `psql "postgres://USER:PASSWORD@HOST:PORT/DATABASE" -f src/scripts/db/initiSoftLedgerSchema.sql`

- Then set `DB_URL` in `src/.env` to the same connection string the sync scripts will use.

## How to run (PostgreSQL)

- Database: PostgreSQL (schema applied as above)
- Set `EMAIL` and `DB_URL` in `src/.env`
- Run scripts in order from repo root:
  - `npx ts-node src/scripts/sync/1_syncLedgerAccounts.ts`
  - `npx ts-node src/scripts/sync/2_syncVendors.ts`
  - `npx ts-node src/scripts/sync/3_syncBills.ts`
  - `npx ts-node src/scripts/sync/4_syncBillLineItems.ts`
  - `npx ts-node src/scripts/sync/5_syncPayments.ts`

## Edge Cases and Decisions/Assumptions

- Bills with missing vendors are skipped and logged instead of failing the full sync.
- Bill line items or payments with missing parent bill or missing ledger account are skipped and logged.
- Unknown Abacus account types fail fast during account sync to prevent bad account classification data.
- Rely on stability and uniqueness of Abacus external id's.
- Don't convert currencies. 
- Syncing order based on dependencies.

## What I’d Change/Add With More Time

- Write script that handles entire ETL pipeline.
- Add more robust handling or API limits and make sure retry logic ensures all data always gets extracted.
- Add more qa to detect bugs or data integrity issues.

## AI Use

- Gemini: drafted initial SQL migration for SoftLedger target schema.
- Gemini: helped evaluate Abacus-to-SoftLedger account type mapping approach.
- ChatGPT: discussed strategy for handling bills with missing vendors.
- Cursor: wrote all scripts under my instruction, reviewed by me.

