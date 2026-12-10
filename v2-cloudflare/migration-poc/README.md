# V1 → V2 migration — isolated test branch

This branch is for isolated testing only. It must not be merged into production until all acceptance tests pass and Jackie explicitly approves.

## Safety boundary — mandatory

- Use only the separate Cloudflare D1 database `biz-snapshot-migration-test`.
- Use separate test Auth, Data API and Receipt Workers.
- Use a separate private R2 bucket for test receipt files.
- Do not bind any test Worker to `biz-snapshot-data`, `biz-snapshot-licenses`, or any production bucket.
- Do not deploy or change the existing production Auth Worker, Data API Worker, licence Worker, D1 databases, or V1 app.
- Do not use the production licence database for test sign-in. Test entitlements must be synthetic and isolated in a test-only licence store.
- The frontend must fail closed when any test URL or test binding is missing. No production fallback is permitted.

## Existing POC status

- V1 JSON validation and conversion are implemented.
- A local preview is shown before import.
- The importer creates a clearly named `[MIGRASIE-TOETS]` business and checks for existing IDs before retrying.
- The V2 Data API contains mappings between frontend fields and the actual D1 column names.
- Receipt conversion recognises receipt metadata and file data, but receipt upload has not yet been proven end-to-end in an isolated environment.
- The original POC receipt Worker and README were written with a binding to the existing production D1 database. **That configuration is prohibited and must not be deployed.** The receipt Worker must be changed to use the test D1 only.
- The original POC Data API source contains production CORS configuration and must be copied/adapted as a separate test Worker. Do not deploy it over the production Worker.
- The original OTP Auth Worker checks a licence D1 binding. A test-specific version must use a separate test entitlement store and the test D1. Never point it at production licence storage.

## Confirmed live schema details supplied for compatibility review

The following table definitions have been checked against the existing V2 D1 schema by read-only queries: `app_users`, `app_sessions`, `businesses`, `bank_accounts`, `categories`, `transactions`, `app_settings`, and `receipt_files`.

Important live column names include:
- `bank_accounts.account_name`, `account_type`, `opening_balance_cents`
- `transactions.transaction_date`, `transaction_type`, `amount_cents`, `fees_cents`
- `app_settings.setting_key`, `setting_value`
- `receipt_files.object_key`, `file_name`, `mime_type`, `size_bytes`

Do not assume the older schema snapshot in `schema/V2_DATABASE_SCHEMA.sql` is identical to the current live schema. The current live definitions take precedence for test compatibility.

## Test-only Worker source files now prepared

These are separate copies; they do not replace the existing production Worker files:

- `workers/biz-snapshot-migration-test-auth-worker.js`
- `workers/biz-snapshot-migration-test-data-worker.js`
- `workers/biz-snapshot-migration-test-receipts-worker.js`
- `test-schema.sql`

### Test Worker bindings

- Auth Worker: `DB` = `biz-snapshot-migration-test`; `LICENSES` = the same test D1 database; secrets `RESEND_API_KEY` and a new test-only `AUTH_PEPPER`; variable `TEST_ALLOWED_ORIGIN` = exact test Pages origin.
- Data Worker: `DB` = `biz-snapshot-migration-test`; variable `TEST_ALLOWED_ORIGIN` = exact test Pages origin.
- Receipt Worker: `DB` = `biz-snapshot-migration-test`; `TEST_RECEIPTS` = a new private test R2 bucket; variable `TEST_ALLOWED_ORIGIN` = exact test Pages origin.

Do not use a production secret or production binding in any test Worker. The test Auth Worker retains OTP login and the device-limit logic; it does not bypass purchase checks. For testing, create only synthetic rows in the test D1 `v2_entitlements` table. No real payment or production entitlement is used.

The schema file is a deliberately limited schema for the current migration scope (business, bank account, transactions, app settings, receipts and test authentication). It is not a replacement for the complete V2 production schema.

## Required before deployment

1. Prepare a test-only D1 schema matching the verified live schema and any additional tables required by the test Workers.
2. Prepare a test-only Auth Worker with synthetic test entitlements; no production licence binding.
3. Prepare a test-only Data API Worker bound only to `biz-snapshot-migration-test`.
4. Prepare a test-only Receipt Worker bound only to `biz-snapshot-migration-test` and a new private test R2 bucket.
5. Configure the frontend with the three test Worker URLs. Confirm all production hosts are rejected.
6. Run unit tests and build checks.
7. Deploy only to test resources, then verify two test users cannot read or modify each other's businesses, transactions, settings, or receipts.
8. Verify import, retry/resume, existing V2 data preservation, transaction totals, and receipt upload/download.
9. Only after every test passes may a separate production implementation be planned. No production deployment is authorised by this README.

## Test commands

```bash
node --test v1ToV2Converter.test.mjs v1ToV2Importer.test.mjs
node --input-type=module --check < ../reference/api/biz-snapshot-v2-api-worker.js
bash v2-cloudflare/build-frontend.sh
```

A successful build is not a live isolated database test.
