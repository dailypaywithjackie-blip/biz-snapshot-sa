# V2 Cloudflare migration — current development status

The `v2-cloudflare` branch is isolated from the production V1 `main` branch.

## Recovered Base44 React source preserved in this branch
- `reference/base44/HomePage.jsx`
- `reference/base44/ReportsPage.jsx`
- `reference/base44/NewInvoicePage.jsx`
- `reference/base44/InvoiceDetailPage.jsx`
- `reference/base44/SarsPage.jsx`

These are the original React/TanStack pages pasted by the owner on 8 December 2026. They still contain Base44 SDK calls and are migration references, not yet deployed production pages.

## Backend reference files
- `schema/V2_DATABASE_SCHEMA.sql`
- `reference/auth/biz-snapshot-v2-auth-worker.js`

The existing `biz-snapshot-v2-auth` Worker was previously tested successfully using email OTP. Do not replace it as part of the data API work unless a specific defect is confirmed.

## Current separate development scaffold
A companion Vite/React + Cloudflare D1 data API source bundle has been assembled and locally tested. It includes the OTP login client, a Base44-compatible Cloudflare API facade, dashboard, transactions, accounts, customer/supplier lists, invoice creation/payments, CSV bank import, reports, SARS reserve estimate, tithe/giving tracker and business settings.

## Local checks
- 23 JavaScript/JSX source files passed TypeScript transpilation syntax checks.
- All local frontend imports resolve.
- D1 base schema plus additive migration executed successfully in a throwaway SQLite database.
- Data API integration checks passed for business/account/transaction/customer/invoice/payment operations, invoice updates, transaction filters and owner/tenant isolation.
- Health, CORS and unauthenticated access checks passed.

## Still required before customer launch
- Install dependencies and complete a production Vite build.
- Deploy a separate `biz-snapshot-v2-api` Worker with the `biz-snapshot-data` D1 binding.
- Inspect live D1 columns before applying the additive migration; it has not been applied to the live database.
- Implement R2 receipt uploads and signed downloads.
- Integrate the complete SARS tax bracket / age / salary / provisional tax module.
- Complete PDF, Excel and full ZIP report exports.
- Complete full bank reconciliation, OCR receipt capture and backup/restore.
- Finish V1-to-V2 data import and test the one-time purchase / entitlement flow end-to-end.

## Non-negotiable release rules
- Keep V1 live on `main`; do not merge V2 into it until V2 passes release tests.
- V1 customers who do not purchase V2 continue using V1.
- Only manually verified / confirmed V2 payments create active V2 entitlements.
- Do not modify the current V1 license Worker, the `biz-snapshot-licenses` database or the working Systeme.io V1 sale webhook as part of the app-data migration.

This branch and the companion source bundle are development workspaces, not yet a customer-ready release.
