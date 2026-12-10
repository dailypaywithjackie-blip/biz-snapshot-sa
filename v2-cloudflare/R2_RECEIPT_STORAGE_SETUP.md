# Biz Snapshot V2 secure receipt storage

This change adds authenticated receipt routes to the Data API Worker source and receipt upload/download calls to the frontend.

## Required Cloudflare setup before enabling the feature

1. Create an R2 bucket named `biz-snapshot-v2-receipts`.
2. On the deployed Worker `biz-snapshot-v2-api`, add an R2 bucket binding:
   - Variable name: `RECEIPTS`
   - Bucket: `biz-snapshot-v2-receipts`
3. Keep the existing D1 binding named `DB` pointed at `biz-snapshot-data`.
4. Deploy the updated Data API Worker source from `reference/api/biz-snapshot-v2-api-worker.js`.
5. Confirm the deployed Worker's CORS allow-list includes the production Pages origin `https://biz-snapshot-sa-v2.pages.dev` (via `ALLOWED_ORIGINS`).
6. Test upload, list, download and a bookkeeper ZIP using a non-production test account before release.

## Security and limits

- Every receipt route requires a valid existing Biz Snapshot V2 session.
- Business and transaction ownership are checked against the authenticated user.
- Files are limited to 10 MB and JPG, PNG, WEBP or PDF.
- R2 object keys are generated server-side and scoped by owner/business/transaction.
- Downloads are private and sent as attachments with no-store caching.
- Do not expose the R2 bucket publicly and do not add R2 credentials to frontend code.

## API routes

- `POST /api/receipts` multipart fields: `business_id`, `transaction_id`, `file`.
- `GET /api/receipts?business_id=...&from=YYYY-MM-DD&to=YYYY-MM-DD`.
- `GET /api/receipts/:id/download`.

The D1 `receipt_files` table must exist in `biz-snapshot-data`. Do not run schema changes against the separate licensing database.

## Deployment boundary

The repository contains the reference Data API Worker source, not proof of the exact currently deployed Worker source. Do not deploy this Worker or change the production Pages branch until the deployed Worker configuration and R2 binding have been confirmed.
