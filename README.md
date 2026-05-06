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

## Assumptions


## Edge Cases and Decisions

- Bills with missing vendors are skipped and logged instead of failing the full sync.
- Bill line items or payments with missing parent bill or missing ledger account are skipped and logged.
- Unknown Abacus account types fail fast during account sync to prevent bad account classification data.

## What I’d Change/Add With More Time

- Add a single orchestrator script to run full sync order with one command.
- Add retry/backoff handling for rate limits and transient API failures.
- Add automated integrity checks and mapper tests for repeatable validation.

## AI Use

- Gemini: drafted initial SQL migration for SoftLedger target schema.
- Gemini: helped evaluate Abacus-to-SoftLedger account type mapping approach.
- ChatGPT: discussed strategy for handling bills with missing vendors.
- Cursor: wrote all scripts under my instruction, reviewed by me.

