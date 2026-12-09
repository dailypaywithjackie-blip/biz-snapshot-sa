# Biz Snapshot SA V2 feature additions
Feature branch: v2-feature-additions-2026-12-09

Implemented in the isolated feature overlay:
- Large GELD IN and GELD UIT transaction buttons replace the type dropdown.
- Split transaction editor validates that split parts add exactly to the original transaction. Parts are stored as versioned JSON metadata on the original transaction note; the bank ledger receives only one original transaction.
- Account selector includes bank, cash, savings, investment, PayPal and credit account types.
- Dashboard adds ten financial-year-end dates based on the business financial-year start month.
- Reports adds customer outstanding invoices and supplier outstanding bills, new supplier-bill capture, and partial supplier payment capture.
- SARS page includes the official 2027 individual tax brackets / rebates / thresholds, salary and other income plus PAYE input, a separate normal company tax / SBC estimate, and a separate VAT threshold monitor.

Important technical/release limitations:
- Must pass the GitHub Actions production build and be tested in a Cloudflare Pages preview before use.
- The live D1 compatibility migration must be checked against an actual backup and schema before applying. Never run it against the licensing database.
- The Cloudflare data API Worker source is not checked into this repository branch. Verify the live supplier bill/payment entity routes and account_type mapping before launch.
- Split parts use a versioned JSON envelope in transaction.note; the existing normalized transaction_splits table is not wired to the front end/data Worker yet.
- SARS table is a fixed 2027 snapshot, not automatic annual synchronization. It needs an annual SARS update and regression test.
- Tax estimates exclude personal deductions/credits and are planning estimates only. VAT screen is a turnover warning, not a VAT return or complete VAT calculation.
- R2 receipt storage, signed downloads, OCR, bank reconciliation, backup/restore, full PDF/Excel/ZIP reporting, full V1 import and payment entitlement tests remain unfinished.
- V1 remains isolated on main. Do not deploy this branch over V1.

