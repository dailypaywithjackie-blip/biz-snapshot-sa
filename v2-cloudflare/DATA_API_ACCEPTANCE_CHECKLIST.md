# Biz Snapshot V2 — Data API and D1 acceptance checklist

Use this checklist before considering V2 ready for paying customers.

## Safety boundaries

- Test only in the V2 preview and a dedicated V2 test business.
- Take a backup before any schema change or live-data migration.
- Do not apply any app-data migration to `biz-snapshot-licenses`.
- Do not merge this feature branch to `main`; V1 remains unchanged.
- Do not run destructive SQL or delete existing V2 user/business records as part of acceptance testing.

## Required source capture before API changes

The deployed `biz-snapshot-v2-api` Worker is currently configured in Cloudflare but its full source is not version-controlled in this repository. Before modifying API routes or database mappings:

1. Open Cloudflare → Workers & Pages → `biz-snapshot-v2-api` → Edit code.
2. Copy the complete `worker.js` source into a local text file or paste it into the engineering conversation.
3. Do not share secrets, environment variable values, account tokens, or customer data.
4. Commit the reviewed Worker source to `reference/api/biz-snapshot-v2-api-worker.js` only after confirming it matches the currently deployed worker.
5. Keep the existing bindings and secrets unchanged during source capture.

## Read-only D1 schema inventory

Run this only in `biz-snapshot-data` (the app-data database), never in `biz-snapshot-licenses`:

```sql
SELECT name, sql
FROM sqlite_master
WHERE type = 'table'
  AND name NOT LIKE 'sqlite_%'
ORDER BY name;
```

This is read-only. Compare the live table and column definitions with `schema/V2_DATABASE_SCHEMA.sql` and `migrations/001_base44_compatibility.sql`. Do not assume a repository migration has been applied merely because the file exists.

## Entity CRUD tests

Use one temporary test business and its dedicated test records. For each item, test create, list/filter, read, update, and delete where the app supports deletion:

- Business
- Account
- Transaction
- Customer
- Invoice
- Payment
- Supplier
- SupplierBill
- SupplierBillPayment
- ReservePayment
- AppSetting
- TaxYear (read active tax-year record; test admin-only changes separately)

For every API operation confirm:
- The session is required.
- The Worker derives `owner_id` from the authenticated session, not browser input.
- `business_id` belongs to the signed-in user.
- A user cannot read or mutate another user's business by guessing its ID.
- Money is converted between rand decimals in the UI and integer cents in D1 correctly.
- Dates, statuses, optional fields and references are mapped to the correct D1 columns.

## Business isolation test

1. Create two test businesses under the test account.
2. Create one account and one transaction in each business with distinct descriptions and amounts.
3. Switch the active business.
4. Confirm dashboard, transactions, accounts, invoices, reports, SARS and tithe/giving show only the selected business.
5. Attempt a request using Business B's ID while the selected user/session is not authorized for it. The Worker must reject it.
6. Confirm no records were duplicated or moved between businesses.

## Customer invoice and partial payment test

1. Create a test customer and a non-VAT invoice (for example R1,000).
2. Record a partial payment (for example R400) into the chosen bank account.
3. Confirm one Payment record is linked to one GELD IN transaction and the invoice.
4. Confirm bank-account balance increases by R400 exactly once.
5. Confirm invoice total R1,000, paid R400, outstanding R600 and status partially paid.
6. Record the remaining R600.
7. Confirm invoice is paid, outstanding is zero and total linked ledger income is R1,000.
8. Attempt to overpay and confirm the app blocks it.
9. Simulate a failed payment/invoice update and confirm rollback does not leave an orphan Payment or Transaction.

The V2 invoice frontend now creates the linked GELD IN transaction and payment record together, and updates the invoice balance. This path still requires live D1/API acceptance testing.

## Supplier bill and partial payment test

1. Create a supplier and a supplier bill for R1,000.
2. Record R400 paid from the chosen bank account.
3. Confirm one SupplierBillPayment is linked to one GELD UIT transaction and the bill.
4. Confirm bank-account balance decreases by R400 exactly once.
5. Confirm supplier bill outstanding R600 and status part-paid.
6. Record remaining R600; confirm bill paid and outstanding zero.
7. Attempt to overpay and confirm the app blocks it.
8. Simulate a failed bill update and confirm the frontend rollback removes the provisional payment and transaction.

## Split transaction test

1. Create one R1,000 income transaction and split it into R700 business and R300 personal.
2. Confirm the bank ledger displays only one R1,000 transaction.
3. Confirm dashboard/SARS/profit calculations include R700 business income, not R1,000.
4. Confirm the personal amount is displayed as personal and is excluded from taxable business income.
5. Test a split outgoing transaction with business and personal portions.
6. Confirm split amounts equal the original amount to the cent.
7. Note: current split details are encoded in a versioned JSON envelope in the transaction note. The normalized `transaction_splits` table is not yet used by the current API.

## Bank statement import test

- Import a small CSV with known rows into the test account.
- Confirm date, description, direction and rand amount map correctly.
- Import the identical file a second time and confirm duplicates are identified / not imported again.
- Check one credit and one debit against the original statement.
- Confirm one import never creates duplicate ledger entries after a retry.

## Release gate

Do not mark V2 production-ready until each test has a recorded pass/fail result and any failure has a tracked fix. Also complete a tested backup/restore and a V1-to-V2 export/import rehearsal before customer migration.
