-- Biz Snapshot SA V2 — trusted application role field (Cloudflare D1 / SQLite)
-- Apply AFTER 001_base44_compatibility.sql, once, to biz-snapshot-data only.
-- Do not run against biz-snapshot-licenses.
-- Existing users default to regular user. Promote the site administrator only
-- through a trusted, audited server-side/admin procedure.

ALTER TABLE app_users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'
  CHECK (role IN ('admin','user'));
