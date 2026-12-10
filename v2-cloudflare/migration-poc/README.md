# V1 → V2 migration proof of concept

This work is isolated on branch `v2-v1-migration-poc`. It is a preview/testing branch only; it is not the production branch and must not be merged to `main`.

## What is implemented

- Reads and validates the V1 JSON backup.
- Converts V1 business settings, income/expense rows, reserve balances and month checks into the current V2 Data API format.
- Keeps income gross amounts and transaction fees separate.
- Preserves payment method and receipt references in the transaction note until V2 has dedicated fields and secure receipt storage.
- Shows a local preview before any data is sent to V2.
- Adds a V1 migration test panel to the V2 Settings screen on this isolated branch.
- Only after a user selects the file, reviews the preview and ticks the confirmation box does the tool create a clearly named `[MIGRASIE-TOETS]` business in that user's V2 account.
- Checks for existing IDs before each create so an interrupted test can be resumed without creating duplicate rows.
- Verifies the test business, account, transaction count, settings count and financial totals after import.
- Preserves V1 set-aside balances and month check history as AppSettings.
- Shows imported V1 month bank-check marks in a read-only section in V2 Settings. The original V1 marks are displayed separately from V2's current month workflow.

## Preview connection fix

The V2 Data API Worker originally allowed only a small fixed list of Pages origins. It now also allows HTTPS preview origins only from this exact Cloudflare Pages project: `*.biz-snapshot-sa-v2.pages.dev`. Unrelated Pages sites remain blocked.

**This is a Data API Worker source change, not a Pages-only change.** It must be deployed separately to the existing `biz-snapshot-v2-api` Worker before the migration preview can load data. Use the complete source at `reference/api/biz-snapshot-v2-api-worker.js`, preserve its existing binding `DB → biz-snapshot-data`, and deploy. Do not modify the Auth Worker or either licence database.

## What is not yet implemented

- Receipt bytes are held only in the browser migration plan and are sent only after the user clicks the receipt-upload button.
- Receipt upload/download is provided by a separate Worker source at `reference/api/biz-snapshot-v1-migration-receipts-worker.js`; it is not the production Data API Worker.
- Deploy that source as a new Worker with D1 binding `DB -> biz-snapshot-data` and R2 binding `TEST_RECEIPTS -> a new private test-only bucket`. The Worker allows only the fixed migration Pages branch origin and businesses whose names start with `[MIGRASIE-TOETS]`.
- The frontend upload client targets `biz-snapshot-v1-migration-receipts-test.dailypaywithjackie.workers.dev`. Create and bind that new Worker before testing receipt uploads. Keep the original V1 backup.
- The import panel exists only on this isolated preview branch and has not yet been run against live D1.
- It does not modify an existing V2 business or delete/alter V1 data.
- It does not mark an existing V1 customer as entitled to V2; entitlement remains a separate verified-purchase rule.

## Tests and build

```bash
node --test v1ToV2Converter.test.mjs v1ToV2Importer.test.mjs
node --input-type=module --check < ../reference/api/biz-snapshot-v2-api-worker.js
bash v2-cloudflare/build-frontend.sh
```

A successful build is not a live database migration test.
