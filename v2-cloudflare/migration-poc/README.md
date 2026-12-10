# V1 → V2 migration proof of concept

This work is isolated on branch `v2-v1-migration-poc`. It is a preview/testing branch only; it is not the production branch and must not be merged to `main`.

## What is implemented

- Reads and validates the V1 JSON backup.
- Converts V1 business settings, transaction rows, reserve balances and month checks into the current V2 Data API format.
- Keeps income gross amounts and transaction fees separate.
- Preserves payment method and receipt references in the transaction note until V2 has dedicated fields and secure receipt storage.
- Shows a local preview before any data is sent to V2.
- Adds a V1 migration test panel to the V2 Settings screen on this isolated branch.
- Only after a user selects the file, reviews the preview and ticks the confirmation box does the tool create a clearly named `[MIGRASIE-TOETS]` business in that user's V2 account.
- Checks for existing IDs before each create so an interrupted test can be resumed without creating duplicate rows.
- Verifies the test business, account, transaction count, settings count and financial totals after import.
- Preserves V1 set-aside balances and month check history as AppSettings; the V2 screen does not yet display these legacy values.

## What is not yet implemented

- Receipt contents are not uploaded. V2 secure R2 receipt upload/download routes must be implemented and tested separately. Keep the original V1 backup.
- This feature is not available on the normal production V2 branch and has not been run against live D1 yet.
- It does not modify an existing V2 business or delete/alter V1 data.
- It does not mark an existing V1 customer as entitled to V2; entitlement remains a separate verified-purchase rule.

## Tests and build

```bash
node --test v1ToV2Converter.test.mjs v1ToV2Importer.test.mjs
bash v2-cloudflare/build-frontend.sh
```

The GitHub Actions workflow on this branch runs both the migration tests and the isolated frontend build. A successful build alone is not a live database migration test.
