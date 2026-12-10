# V1 → V2 migration proof of concept

This folder is an isolated proof of concept on branch `v2-v1-migration-poc`.
It is not part of the Cloudflare Pages production branch and does not deploy.

## What it does

- Validates the V1 JSON backup shape.
- Converts V1 business settings, transaction rows, month checks and reserve settings into payloads compatible with the captured V2 Data API.
- Preserves the gross income and fees separately, as V2 expects.
- Maps V1 income/expense classifications and paid/outstanding/uncertain statuses.
- Uses stable source-derived IDs and import keys to support safe retries in a later importer.
- Produces a preview summary and reports receipt file counts.

## What it deliberately does not do

- It does not call the V2 API or write to D1.
- It does not make changes to V1 or the live V2 app.
- It does not upload receipt blobs. V2 receipt upload/download through R2 is not implemented yet; receipts must remain available in the original backup until that work is complete.
- It stores V1 month-check and reserve-history data as AppSetting payloads for preservation. The existing V2 screens do not yet display those historic V1 fields.

## Run the mapping tests

```bash
node --test v1ToV2Converter.test.mjs
```

A future live importer must add authentication, a dedicated migration batch/idempotency record, a dry-run screen, explicit user confirmation, record-by-record verification and rollback/retry handling before any write to D1.
