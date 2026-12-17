-- Biz Snapshot SA V2 — distinguish SARS payments from transfers to a SARS savings account.
-- Additive migration. Apply only to the V2 biz-snapshot-data D1 database after migration 001.
-- Existing reserve entries remain valid and are treated as payments by the API when entry_type is NULL/legacy.

ALTER TABLE reserve_payments
  ADD COLUMN entry_type TEXT NOT NULL DEFAULT 'payment'
  CHECK (entry_type IN ('payment','transfer'));

