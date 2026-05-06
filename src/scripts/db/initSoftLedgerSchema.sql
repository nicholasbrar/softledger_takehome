-- 1. Ledger Accounts
CREATE TABLE ledger_accounts (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  number TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,           -- 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense'
  subtype TEXT NOT NULL,
  natural_balance TEXT NOT NULL, -- 'debit' | 'credit'
  description TEXT,
  inactive BOOLEAN NOT NULL DEFAULT false
);

-- 2. Vendors
CREATE TABLE vendors (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT,
  ein TEXT,
  is_1099 BOOLEAN NOT NULL DEFAULT false,
  inactive BOOLEAN NOT NULL DEFAULT false,
  expense_account_id BIGINT REFERENCES ledger_accounts(id),
  address_line1 TEXT,
  address_line2 TEXT,
  address_city TEXT,
  address_state TEXT,
  address_zip TEXT,
  address_country TEXT,
  contact_name TEXT,
  contact_phone TEXT,
  contact_email TEXT
);

-- 3. Bills
CREATE TABLE bills (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  vendor_id BIGINT NOT NULL REFERENCES vendors(id),
  ap_account_id BIGINT NOT NULL REFERENCES ledger_accounts(id),
  invoice_date DATE NOT NULL,
  posting_date DATE NOT NULL,
  due_date DATE,
  description TEXT,
  currency TEXT NOT NULL,
  inactive BOOLEAN NOT NULL DEFAULT false
);

-- 4. Bill Line Items
CREATE TABLE bill_line_items (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  bill_id BIGINT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  ledger_account_id BIGINT NOT NULL REFERENCES ledger_accounts(id),
  line_type TEXT NOT NULL DEFAULT 'expense',
  description TEXT,
  amount NUMERIC(20,4) NOT NULL,
  quantity NUMERIC(20,4) NOT NULL,
  tax_amount NUMERIC(20,4)
);

-- 5. Payments
CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL,
  type TEXT NOT NULL,           -- 'manual'
  payment_date DATE NOT NULL,
  amount NUMERIC(20,4) NOT NULL,
  check_number TEXT,
  memo TEXT,
  ledger_account_id BIGINT NOT NULL REFERENCES ledger_accounts(id),
  bill_id BIGINT NOT NULL REFERENCES bills(id),
  UNIQUE (external_id, bill_id)
);