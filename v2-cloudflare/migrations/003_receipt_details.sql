-- Receipt OCR review data and category allocations.
-- Additive migration for the V2 biz-snapshot-data D1 database only.
-- Receipt binaries remain private in R2; this table stores reviewed text/amount metadata only.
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
