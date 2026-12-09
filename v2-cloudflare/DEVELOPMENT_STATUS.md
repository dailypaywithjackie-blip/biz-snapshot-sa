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

## Build and preview

The frontend build has passed GitHub Actions. Cloudflare Pages has successfully deployed the V2 feature branch preview. The preview is for functional testing only until the data flows have passed end-to-end acceptance tests.

## Confirmed in Cloudflare dashboard

The existing `biz-snapshot-v2-api` Worker is deployed and bound to `biz-snapshot-data`. Its entity mapping includes SupplierBillPayment; it translates payment date to `paid_date`, amount to `amount_cents`, and applies cents conversion. This confirms the backend fields exist, but it does not replace full create/read/update/delete tests from the V2 app.

## Manual Cloudflare Auth Worker update

The frontend build does not deploy the separate `biz-snapshot-v2-auth` Worker. The new device list/revoke endpoints and device-limit correction are committed in `reference/auth/biz-snapshot-v2-auth-worker.js` and require the manual deployment in `DEVICE_MANAGEMENT_DEPLOYMENT.md`. Until then, the Settings device-management panel cannot complete its API calls.

## Not yet signed off for customer launch

- End-to-end API and D1 tests for every entity, multiple-business isolation, account type values and supplier/customer partial-payment flows.
- Actual live D1 schema review, backup and any needed additive migration. No production data migration has been run.
- Split details use a versioned JSON envelope in `transactions.note`; normalized `transaction_splits` persistence is not wired up.
- SARS values are a fixed 2027 table and require a reviewed annual update; they do not automatically synchronize with SARS.
- Full V1 data export/import, R2 receipt storage, OCR, bank reconciliation, PDF/Excel/ZIP exports, backup/restore, and purchase entitlement/device acceptance tests remain outstanding.

Never deploy these changes to `main` or modify V1's license database as part of the V2 app-data work.