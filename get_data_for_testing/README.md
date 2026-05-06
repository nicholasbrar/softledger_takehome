# Abacus Data Snapshot Script

This folder is isolated from the sync scripts and is only for debugging/testing API data loads.

## Run

From repo root:

```bash
npx ts-node "get_data_for_testing/fetchAllAbacusData.ts"
```

The script reads `EMAIL` from `src/.env` and writes all outputs to `get_data_for_testing/data`.

## Output layout

- `data/health.json`
- `data/vendors/`
  - `list-pages/page-XXX.json`
  - `all.json`
  - `pagination-summary.json`
  - `by-id/<vendor-id>.json`
- `data/ledger-accounts/` (same structure)
- `data/bills/` (same structure)
- `data/bill-payments/` (same structure)
