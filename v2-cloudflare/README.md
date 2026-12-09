# Biz Snapshot SA V2 — Cloudflare migration workspace

This directory is an isolated V2 workspace on the `v2-cloudflare` branch.
The production V1 site remains on `main`. Do not merge this branch into `main` until the complete V2 test plan passes.

## Recovered Base44 React source

The files under `reference/base44/` are source files the owner pasted into ChatGPT on 8 December 2026. They are retained as migration references, not yet wired into the Cloudflare app.

- HomePage: business dashboard, business switching, account summaries, outstanding invoices and recent transactions.
- ReportsPage: date range reports, totals, CSV/Excel/PDF and ZIP bookkeeper export.
- NewInvoicePage and InvoiceDetailPage: invoice creation, VAT, due dates, payments and customer sharing.
- SarsPage: SARS estimate, tax table, provisional dates and set-aside tracker.

The original files import the Base44 SDK. Those calls must be routed through a Cloudflare API compatibility layer before the pages can run outside Base44.

## Non-negotiable deployment rules

- V1 stays live on the existing `main` branch and retains its current Systeme.io / PayPal sales flow.
- Existing V1 customers who do not purchase V2 continue using V1.
- Only confirmed V2 purchases receive a V2 entitlement.
- The existing `biz-snapshot-license` Worker and `biz-snapshot-licenses` D1 database are not to be modified for the app-data migration.
- The existing `biz-snapshot-v2-auth` Worker remains the email OTP login service.

## Status

- Recovered Base44 React pages are preserved in this branch.
- The complete React runtime, missing shared modules, Cloudflare data API, file storage integration, schema migrations and production deployment remain to be implemented and tested.
- This is a development workspace, not the customer-facing production app.
