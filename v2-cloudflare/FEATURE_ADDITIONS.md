# Biz Snapshot SA V2 feature additions
Feature branch: v2-feature-additions-2026-12-09

## Included in this V2 feature build

- Large GELD IN and GELD UIT buttons replace the type dropdown.
- Income categories: Sales, Services, Digital Products and Other.
- Expense categories with Business, Personal, SARS reserve, Giving and Uncertain classifications.
- Split transactions validate that allocated parts equal the original bank amount. The original bank movement stays one transaction; split detail is stored in a versioned note envelope and used by dashboard, reports, SARS and giving calculations.
- Account types include bank, cash, savings, investment, PayPal, credit and other.
- Business dashboard and reporting queries remain scoped to the selected business.
- Dashboard shows the next ten financial year ends based on the selected business's financial-year start month.
- Customer Outstanding includes invoice total, paid amount, balance, due date and overdue status. Payment records and the invoice paid total are reconciled for display.
- Supplier Outstanding includes supplier bill, paid amount, balance, due date and overdue status. Partial payments create one linked bank transaction and a supplier payment record; bill status is updated to part-paid or paid.
- SARS planning is focused on sole proprietors/individuals: 2027 individual brackets and rebates, salary/other income and PAYE offset, plus ordinary income-tax and provisional-tax planning. The company-tax calculator has been removed.
- SARS information panel explains the difference between VAT and Turnover Tax, the 2026 thresholds, Turnover Tax brackets and eligibility cautions. It is educational content only; the app does not prepare VAT reports, VAT reconciliations or VAT returns.
- Customer invoices no longer offer a VAT percentage field or add VAT. New invoices save with zero VAT and a total equal to the line-item subtotal.
- Giving / tithe planning now uses the same split-aware business income, fees and business expense totals as the dashboard.
- The app language switch is wired to Afrikaans and English in the sidebar, business settings, dashboard, accounts, transactions, customers, suppliers, invoices, bank import, reports, SARS planning and tithe/giving screens. The selected business language is saved and restored on another device.
- Settings includes self-service V2 device management: customers can view active devices and remove an old device without purchasing again. Device removal signs out all existing sessions for security; the customer signs in again on the device they are keeping.

## Confirmed in the existing Cloudflare Data Worker

The current deployed Worker already registers SupplierBillPayment and contains the API-to-D1 field conversion for payment date and amount, including cents conversion. The frontend can therefore use the existing entity endpoint rather than adding a second payments service. This was inspected in the Cloudflare dashboard; the Worker source is not yet version-controlled in this repository.

## Cloudflare Worker deployment status

The Auth Worker source with device list/revoke endpoints and per-entitlement device-limit handling was manually deployed to `biz-snapshot-v2-auth` on 9 December 2026 and the user confirmed device management works in the V2 preview. Future Auth Worker source changes still require manual deployment; Cloudflare Pages frontend builds do not deploy this Worker.

The existing `biz-snapshot-v2-api` Worker source was supplied on 9 December 2026 and is now version-controlled at `reference/api/biz-snapshot-v2-api-worker.js`. It passed JavaScript syntax checking. The deployed Worker uses owner-scoped CRUD and checks the ownership of selected businesses and related records.

## Release boundaries still to complete

- Run end-to-end tests against a dedicated V2 test user and test business: create/edit/read/delete for businesses, accounts, transactions, customers, invoices/payments, suppliers, supplier bills/payments, reserve payments and tax tables.
- Confirm account-type values and every requested entity mapping against the live Worker and the actual D1 schema. The deployed API Worker source is now captured; the actual live D1 table/column inventory still needs a read-only export and comparison.
- Back up the dedicated `biz-snapshot-data` database and apply any required additive migration only after checking the live schema. Never run app-data migrations against `biz-snapshot-licenses`.
- Split detail currently persists as versioned JSON in the original transaction's note; the normalized `transaction_splits` table is not yet wired to this API.
- The SARS 2027 table is a fixed annual snapshot, not an automatic SARS sync. It needs a reviewed annual update when SARS publishes the next tax year.
- Tax figures are estimates; the calculator does not model every deduction, credit or assessment adjustment. The VAT panel is a turnover warning, not a VAT return or full VAT calculation.
- R2 receipt storage, OCR, bank reconciliation, PDF/Excel/ZIP exports, backup/restore, complete V1-to-V2 data import and purchase-entitlement/device-flow acceptance tests remain separate unfinished items.

## Deployment safety

V1 remains on `main` and is not changed by this feature branch. Keep this build in the V2 preview until the end-to-end tests and separate V2 database checks pass.