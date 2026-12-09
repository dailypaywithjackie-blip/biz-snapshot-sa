# V2 Cloudflare feature branch – status
V1 remains on main. The current changes are isolated on v2-feature-additions-2026-12-09.

Implemented UI overlays:
- Geld In / Geld Uit buttons
- Split transactions with original bank movement counted once
- Account types including investment and PayPal
- Dashboard ten-year financial year end list
- Customer Outstanding and Supplier Outstanding reporting, including bill capture and part-payments
- SARS 2027 individual calculation inputs, PAYE offset warning, standard company tax / SBC option and separate VAT thresholds

Not yet verified / not ready for customer launch:
- GitHub Actions build and live Cloudflare Pages preview
- Data API Worker compatibility for supplier bills, supplier bill payments, and the account type mapping
- Live D1 schema inspection and safe additive migration after backup
- Dedicated transaction_splits-table persistence (UI currently stores split metadata in note)
- Automatic yearly SARS tax table update
- R2 receipts, signed downloads, OCR, full bank reconciliation, PDF/Excel/ZIP exports, backup/restore
- Full V1-to-V2 data import and purchase entitlement / device flow test

The tax page uses SARS 2027 tables and rates as published for the 1 March 2026 to 28 February 2027 tax year. Rates are a fixed version in the front end and must be reviewed annually. This branch is a feature preview, not an approved production launch.
