import { Pool } from "pg";

export type QaCheckResult = {
  name: string;
  passed: boolean;
  details: string;
};

async function scalarCount(pool: Pool, sql: string): Promise<number> {
  const res = await pool.query<{ count: string }>(sql);
  return Number(res.rows[0]?.count ?? "0");
}

export async function runQaChecks(pool: Pool): Promise<QaCheckResult[]> {
  const results: QaCheckResult[] = [];

  const tableCounts = await pool.query<{
    ledger_accounts_count: string;
    vendors_count: string;
    bills_count: string;
    bill_line_items_count: string;
    payments_count: string;
  }>(
    `SELECT
      (SELECT COUNT(*) FROM ledger_accounts) AS ledger_accounts_count,
      (SELECT COUNT(*) FROM vendors) AS vendors_count,
      (SELECT COUNT(*) FROM bills) AS bills_count,
      (SELECT COUNT(*) FROM bill_line_items) AS bill_line_items_count,
      (SELECT COUNT(*) FROM payments) AS payments_count`
  );
  const counts = tableCounts.rows[0];
  results.push({
    name: "table_counts",
    passed: true,
    details: `ledger_accounts=${counts.ledger_accounts_count}, vendors=${counts.vendors_count}, bills=${counts.bills_count}, bill_line_items=${counts.bill_line_items_count}, payments=${counts.payments_count}`,
  });

  const dupLedgerExternal = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT external_id FROM ledger_accounts GROUP BY external_id HAVING COUNT(*) > 1
    ) d`
  );
  const dupLedgerNumber = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT number FROM ledger_accounts GROUP BY number HAVING COUNT(*) > 1
    ) d`
  );
  results.push({
    name: "duplicates_ledger_accounts",
    passed: dupLedgerExternal === 0 && dupLedgerNumber === 0,
    details: `duplicate_external_id_groups=${dupLedgerExternal}, duplicate_number_groups=${dupLedgerNumber}`,
  });

  const dupVendors = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT external_id FROM vendors GROUP BY external_id HAVING COUNT(*) > 1
    ) d`
  );
  const dupBills = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT external_id FROM bills GROUP BY external_id HAVING COUNT(*) > 1
    ) d`
  );
  const dupLineItems = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT external_id FROM bill_line_items GROUP BY external_id HAVING COUNT(*) > 1
    ) d`
  );
  const dupPayments = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT external_id, bill_id FROM payments GROUP BY external_id, bill_id HAVING COUNT(*) > 1
    ) d`
  );
  results.push({
    name: "duplicates_business_keys",
    passed: dupVendors === 0 && dupBills === 0 && dupLineItems === 0 && dupPayments === 0,
    details: `vendors=${dupVendors}, bills=${dupBills}, bill_line_items=${dupLineItems}, payments_external_bill=${dupPayments}`,
  });

  const orphanBillsVendor = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM bills b LEFT JOIN vendors v ON v.id = b.vendor_id WHERE v.id IS NULL`
  );
  const orphanBillsAp = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM bills b LEFT JOIN ledger_accounts la ON la.id = b.ap_account_id WHERE la.id IS NULL`
  );
  const orphanLineItemBills = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM bill_line_items li LEFT JOIN bills b ON b.id = li.bill_id WHERE b.id IS NULL`
  );
  const orphanLineItemLedger = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM bill_line_items li LEFT JOIN ledger_accounts la ON la.id = li.ledger_account_id WHERE la.id IS NULL`
  );
  const orphanPaymentBills = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM payments p LEFT JOIN bills b ON b.id = p.bill_id WHERE b.id IS NULL`
  );
  const orphanPaymentLedger = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM payments p LEFT JOIN ledger_accounts la ON la.id = p.ledger_account_id WHERE la.id IS NULL`
  );
  results.push({
    name: "orphan_reference_checks",
    passed:
      orphanBillsVendor === 0 &&
      orphanBillsAp === 0 &&
      orphanLineItemBills === 0 &&
      orphanLineItemLedger === 0 &&
      orphanPaymentBills === 0 &&
      orphanPaymentLedger === 0,
    details: `bills.vendor=${orphanBillsVendor}, bills.ap=${orphanBillsAp}, line_items.bill=${orphanLineItemBills}, line_items.ledger=${orphanLineItemLedger}, payments.bill=${orphanPaymentBills}, payments.ledger=${orphanPaymentLedger}`,
  });

  const invalidDates = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT id FROM bills WHERE invoice_date > posting_date + INTERVAL '3650 days'
      UNION ALL
      SELECT id FROM payments WHERE payment_date > CURRENT_DATE + INTERVAL '3650 days'
    ) x`
  );
  const invalidAmounts = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM (
      SELECT id FROM bill_line_items WHERE amount <= 0 OR quantity <= 0
      UNION ALL
      SELECT id FROM payments WHERE amount <= 0
    ) x`
  );
  results.push({
    name: "value_sanity_checks",
    passed: invalidDates === 0 && invalidAmounts === 0,
    details: `invalid_dates=${invalidDates}, non_positive_amounts_or_qty=${invalidAmounts}`,
  });

  const billsWithoutLineItems = await scalarCount(
    pool,
    `SELECT COUNT(*) FROM bills b
     LEFT JOIN bill_line_items li ON li.bill_id = b.id
     GROUP BY b.id
     HAVING COUNT(li.id) = 0`
  );
  results.push({
    name: "reconciliation_bills_have_line_items",
    passed: billsWithoutLineItems === 0,
    details: `bills_without_line_items=${billsWithoutLineItems}`,
  });

  return results;
}
