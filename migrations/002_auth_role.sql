-- Biz Snapshot SA V2 — Base44 compatibility migration (Cloudflare D1 / SQLite)
-- TARGET: the NEW biz-snapshot-data D1 database only.
-- DO NOT run against biz-snapshot-licenses.
-- Apply ONCE after V2_DATABASE_SCHEMA_CLEAN.sql.
-- This migration is additive: it does not drop or rewrite existing user data.
-- Before production use, take a D1 backup and test against a staging database.

PRAGMA foreign_keys = ON;

-- 1) Business settings present in the original Base44 Business entity.
ALTER TABLE businesses ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN sars_base TEXT NOT NULL DEFAULT 'profit'
  CHECK (sars_base IN ('profit','income'));

-- 2) Account metadata present in the original Base44 Account entity.
ALTER TABLE bank_accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'bank'
  CHECK (account_type IN ('cheque','bank','savings','investment','paypal','other'));
ALTER TABLE bank_accounts ADD COLUMN notes TEXT NOT NULL DEFAULT '';

-- 3) Preserve fields from Base44 Transaction that the current V2 schema does not store.
-- The V2 model continues to use integer cents for amounts.
ALTER TABLE transactions ADD COLUMN currency TEXT NOT NULL DEFAULT 'ZAR';
ALTER TABLE transactions ADD COLUMN receipt_uri TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN legacy_split_group TEXT NOT NULL DEFAULT '';

-- 4) Preserve the full Base44 invoice payload and exact original status.
ALTER TABLE customer_invoices ADD COLUMN customer_name_snapshot TEXT NOT NULL DEFAULT '';
ALTER TABLE customer_invoices ADD COLUMN items_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE customer_invoices ADD COLUMN vat_rate REAL NOT NULL DEFAULT 0 CHECK (vat_rate >= 0 AND vat_rate <= 100);
ALTER TABLE customer_invoices ADD COLUMN payment_methods_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE customer_invoices ADD COLUMN currency TEXT NOT NULL DEFAULT 'ZAR';
-- Base44 statuses include 'sent' and 'partially_paid'; V2's existing status check
-- uses 'part_paid' and does not include 'sent'. Keep the exact source status here
-- while the app adapter maps it to/from the V2 operational status.
ALTER TABLE customer_invoices ADD COLUMN base44_status TEXT NOT NULL DEFAULT 'unpaid'
  CHECK (base44_status IN ('draft','sent','unpaid','partially_paid','paid','overdue'));
ALTER TABLE customer_invoices ADD COLUMN imported_amount_paid_cents INTEGER NOT NULL DEFAULT 0
  CHECK (imported_amount_paid_cents >= 0);

-- 5) Preserve the bank account and note on each Base44 invoice payment.
ALTER TABLE customer_invoice_payments ADD COLUMN bank_account_id TEXT
  REFERENCES bank_accounts(id) ON DELETE SET NULL;
ALTER TABLE customer_invoice_payments ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE customer_invoice_payments ADD COLUMN currency TEXT NOT NULL DEFAULT 'ZAR';

-- 6) Preserve the selected bank account on each SARS / tithe set-aside record.
ALTER TABLE reserve_payments ADD COLUMN bank_account_id TEXT
  REFERENCES bank_accounts(id) ON DELETE SET NULL;

-- 7) Preserve source URIs while old receipt files are copied to durable object storage.
ALTER TABLE receipt_files ADD COLUMN source_uri TEXT NOT NULL DEFAULT '';

-- 8) Preserve the trusted Base44 application role on the V2 user identity.
-- Default all existing accounts to normal user; promote the verified site administrator
-- manually through a trusted admin process, never through a browser-supplied field.
ALTER TABLE app_users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'
  CHECK (role IN ('admin','user'));

-- 9) Base44 TaxYear is a shared tax table: users may read the active record,
-- while only administrators may create/update/delete records (enforced by Worker).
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

-- Field mapping (performed by the application migration/import job, not this DDL):
-- Business.year_end_month -> businesses.financial_year_start_month = (year_end_month % 12) + 1.
-- Business.sars_percent -> businesses.sars_reserve_rate = sars_percent / 100.
-- Business.sars_base -> businesses.sars_base (exact value: profit|income).
-- Business.tithe_percent -> businesses.giving_rate = tithe_percent / 100.
-- Business.tithe_base -> businesses.giving_basis (profit|income).
-- Account.type -> bank_accounts.account_type; Account.opening_balance -> opening_balance_cents.
-- Transaction.direction in|out -> transactions.type income|expense.
-- Transaction.expense_type -> transactions.classification business|personal.
-- Transaction.currency -> transactions.currency; Transaction.import_key -> source_fingerprint.
-- Transaction.receipt_uri -> transactions.receipt_uri until migrated into object storage.
-- Transaction.split_group -> transactions.legacy_split_group; preserve split rows and classifications.
-- Invoice.number/customer_name/items/vat_rate/payment_methods/amount_paid -> the added snapshot fields.
-- Invoice.status -> base44_status; also map to V2 status (partially_paid -> part_paid).
-- Payment.account_id -> customer_invoice_payments.bank_account_id; Payment.note -> note.
-- SetAside.purpose tithe -> reserve_type giving; SetAside.date -> payment_date;
-- SetAside.account_id -> reserve_payments.bank_account_id.
-- TaxYear.brackets -> brackets_json; currency amounts remain in rand units (not cents).
-- For all money values stored in *_cents columns, convert decimal rand amount * 100 and round.
-- For transaction/invoice/payment currency snapshots, use the Base44 record currency where
-- present; otherwise use the linked business currency, not a hard-coded ZAR.

-- Security requirements (implemented in the Cloudflare Worker, not SQLite RLS):
-- * Derive owner_id from the verified session; never trust client-supplied owner_id.
-- * Verify every business_id and bank_account_id belongs to that session owner.
-- * Allow normal users to read only the active tax_year; only admin role may mutate tax_years.
-- * Keep the existing licensing Worker and its payload contract unchanged until separately verified.
