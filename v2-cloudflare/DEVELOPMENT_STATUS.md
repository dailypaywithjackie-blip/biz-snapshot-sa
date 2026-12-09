# V2 Cloudflare feature branch – status

V1 remains on `main`. The current V2 changes are isolated on `v2-feature-additions-2026-12-09`; the feature PR targets `v2-cloudflare`, not `main`.

## Implemented in the V2 frontend feature overlay

- GELD IN / GELD UIT transaction buttons and the requested income/expense categories.
- Split transaction capture with amount balancing and one original bank movement. Split allocations are used consistently in dashboard, reports, SARS and giving/tithe calculations.
- Multiple-business scoping through the selected business context; account, transaction, invoice, report and SARS queries include the selected business ID.
- Bank, cash, savings, investment, PayPal, credit and other account types.
- Ten financial-year-end dates on the dashboard.
- Customer Outstanding and Supplier Outstanding with paid, remaining, due-date and overdue information; partial payment capture and supplier bill status update.
- SARS 2027 individual estimate with salary, other income and PAYE for sole proprietors/individuals. Company-tax planning removed.
- Educational SARS panel for Turnover Tax versus VAT, 2026 thresholds/rates and eligibility notes; no VAT reports, reconciliations or VAT returns.
- Customer invoice capture no longer adds VAT or displays a VAT percentage field; new invoices save with 0% VAT.
- The Afrikaans/English switch is connected across the main V2 screens, including the complete SARS Turnover Tax/VAT explanation. The selected business language is saved and restored on another device.
- Settings has self-service V2 device management: customers can list active devices and revoke an old device without purchasing again. Device removal invalidates active sessions for security; the customer signs in again on the device they are keeping.

## Build and preview

The frontend build has passed GitHub Actions. Cloudflare Pages has successfully deployed the V2 feature branch preview. On 9 December 2026, Jackie confirmed that the preview login, Afrikaans/English switching (including the SARS explanation), and self-service device management all work in her test session. This is a user-confirmed preview smoke test; it does not replace the remaining data/API acceptance tests.

## Confirmed in Cloudflare dashboard

The existing `biz-snapshot-v2-api` Worker is deployed and bound to `biz-snapshot-data`. Its exact source was supplied on 9 December 2026, saved in `reference/api/biz-snapshot-v2-api-worker.js`, and passed `node --check`. The Worker maps all current frontend entities to D1, uses owner-scoped reads/writes, checks active business ownership, validates invoice/customer and payment/transaction relationships, and converts money to/from integer cents. It maps `SupplierBillPayment.date` to `paid_date` and `amount` to `amount_cents`.

## Manual Cloudflare Auth Worker update

The separate `biz-snapshot-v2-auth` Worker was manually updated and deployed in Cloudflare on 9 December 2026. The active deployment responded successfully to the Worker health check. It includes the device list/revoke endpoints, per-entitlement device-limit enforcement for new and reactivated devices, ownership checks, protection against removing the current device, and session invalidation after device removal. The user then confirmed the device-management feature works in the V2 preview. Future Auth Worker updates still require a separate manual Cloudflare deployment; Pages builds do not deploy this Worker.

## Not yet signed off for customer launch

- End-to-end API and D1 tests for every entity, multiple-business isolation, account type values and supplier/customer partial-payment flows. The detailed matrix is in `DATA_API_ACCEPTANCE_CHECKLIST.md`.
- The live `biz-snapshot-v2-api` Worker source must be captured from Cloudflare and reviewed/version-controlled before changes to endpoint or D1 mappings. The source is not presently stored in this repository.
- Actual live D1 schema review, backup and any needed additive migration. No production data migration has been run. Important: the checked-in `schema/V2_DATABASE_SCHEMA.sql` and migration files do not yet describe all the column names used by the deployed Data API Worker (for example, `account_name`, `transaction_type`, and the current TaxYear/TaxBracket fields). The Worker header refers to migration 0003, but no migration 0003 file is currently in this branch. Do not run any migration until the exact `biz-snapshot-data` schema is inventoried read-only and reconciled.
- Split details use a versioned JSON envelope in `transactions.note`; normalized `transaction_splits` persistence is not wired up.
- SARS values are a fixed 2027 table and require a reviewed annual update; they do not automatically synchronize with SARS.
- Full V1 data export/import, R2 receipt storage, OCR, bank reconciliation, PDF/Excel/ZIP exports, backup/restore, and purchase entitlement/device acceptance tests remain outstanding.

Never deploy these changes to `main` or modify V1's license database as part of the V2 app-data work.