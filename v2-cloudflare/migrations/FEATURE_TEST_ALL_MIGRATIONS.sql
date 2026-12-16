-- Biz Snapshot SA V2 feature-test database setup
-- Run ONLY against biz-snapshot-v2-feature-test.
-- This combines the additive migrations required after V2_DATABASE_SCHEMA.sql.
-- Do NOT run against biz-snapshot-data, biz-snapshot-licenses, or production.
-- Run all statements in transaction.

PRAGMA foreign_keys = ON;

-- 001_base44_compatibility.sql
ALTER TABLE businesses ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN sars_base TEXT NOT NULL DEFAULT 'profit'
  CHECK (sars_base IN ('profit','income'));

ALTER TABLE bank_accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'bank'
  CHECK (account_type IN ('cheque','bank','cash','savings','investment','paypal','credit','other'));
ALTER TABLE bank_accounts ADD COLUMN notes TEXT NOT NULL DEFAULT '';

ALTER TABLE transactions ADD COLUMN currency TEXT NOT NULL DEFAULT 'ZAR';
ALTER TABLE transactions ADD COLUMN receipt_uri TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN legacy_split_group TEXT NOT NULL DEFAULT '';

ALTER TABLE customer_invoices ADD COLUMN customer_name_snapshot TEXT NOT NULL DEFAULT '';
ALTER TABLE customer_invoices ADD COLUMN items_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE customer_invoices ADD COLUMN vat_rate REAL NOT NULL DEFAULT 0 CHECK (vat_rate >= 0 AND vat_rate <= 100);
ALTER TABLE customer_invoices ADD COLUMN payment_methods_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE customer_invoices ADD COLUMN currency TEXT NOT NULL DEFAULT 'ZAR';
ALTER TABLE customer_invoices ADD COLUMN base44_status TEXT NOT NULL DEFAULT 'unpaid'
  CHECK (base44_status IN ('draft','sent','unpaid','partially_paid','paid','overdue'));
ALTER TABLE customer_invoices ADD COLUMN imported_amount_paid_cents INTEGER NOT NULL DEFAULT 0
  CHECK (imported_amount_paid_cents >= 0);

ALTER TABLE customer_invoice_payments ADD COLUMN bank_account_id TEXT
  REFERENCES bank_accounts(id) ON DELETE SET NULL;
ALTER TABLE customer_invoice_payments ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE customer_invoice_payments ADD COLUMN currency TEXT NOT NULL DEFAULT 'ZAR';

ALTER TABLE reserve_payments ADD COLUMN bank_account_id TEXT
  REFERENCES bank_accounts(id) ON DELETE SET NULL;

ALTER TABLE receipt_files ADD COLUMN source_uri TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS tax_years (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  brackets_json TEXT NOT NULL DEFAULT '[]',
  rebate_primary REAL NOT NULL DEFAULT 0,
  rebate_secondary REAL NOT NULL DEFAULT 0,
  rebate_tertiary REAL NOT NULL DEFAULT 0,
  threshold_under65 REAL NOT NULL DEFAULT 0,
  threshold_65 REAL NOT NULL DEFAULT 0,
  threshold_75 REAL NOT NULL DEFAULT 0,
  source_note TEXT NOT NULL DEFAULT '',
  last_updated TEXT,
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (end_date > start_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tax_years_one_active
  ON tax_years(is_active) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS ix_tax_years_dates
  ON tax_years(start_date, end_date);

-- 002_auth_role.sql
ALTER TABLE app_users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'
  CHECK (role IN ('admin','user'));

-- 002_reserve_entry_type.sql
ALTER TABLE reserve_payments
  ADD COLUMN entry_type TEXT NOT NULL DEFAULT 'payment'
  CHECK (entry_type IN ('payment','transfer'));

-- 003_receipt_details.sql
CREATE TABLE IF NOT EXISTS receipt_details (
  receipt_id TEXT PRIMARY KEY REFERENCES receipt_files(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  supplier TEXT NOT NULL DEFAULT '',
  receipt_date TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL DEFAULT '[]',
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  vat_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  allocations_json TEXT NOT NULL DEFAULT '[]',
  ocr_text TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_receipt_details_business ON receipt_details(owner_id, business_id);
