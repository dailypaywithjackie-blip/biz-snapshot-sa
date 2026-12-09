# Live D1 schema review — 9 December 2026

Source: read-only `sqlite_master` table inventory pasted from Cloudflare D1 Console for `biz-snapshot-data` by the owner on 9 December 2026. No database changes or migrations were run.

## Observed live tables

The screenshots show the following tables:

- `_cf_KV`
- `app_sessions`
- `app_settings`
- `app_users`
- `bank_accounts`
- `bank_import_rows`
- `bank_statement_imports`
- `businesses`
- `categories`
- `customer_invoice_payments`
- `customer_invoices`
- `customers`
- `email_otps`
- `receipt_files`
- `receipt_upload_tokens`
- `reserve_payments`
- `supplier_bill_payments`
- `supplier_bills`
- `suppliers`
- `tax_brackets`
- `tax_years`
- `transaction_splits`
- `transactions`
- `v2_test`

The `v2_test` table appears to be a test table. Do not delete it without first checking its contents and dependencies.

## Deployed Data API mapping — observed compatibility

The captured `reference/api/biz-snapshot-v2-api-worker.js` entity map aligns with the main tables visible in the live D1 output:

| API entity | Live D1 table | Important observed columns |
|---|---|---|
| Business | businesses | owner_id, name, business_type, financial_year_start_month, currency, is_active, sars_reserve_rate, giving_rate, giving_basis, language |
| Account | bank_accounts | owner_id, business_id, account_name, bank_name, account_type, opening_balance_cents, is_active |
| Transaction | transactions | owner_id, business_id, bank_account_id, transaction_date, transaction_type, category, amount_cents, is_business, transfer_reference, source, currency, party, fees_cents, status, classification, source_fingerprint, note |
| Customer | customers | owner_id, business_id, name, email, phone, notes |
| Invoice | customer_invoices | owner_id, business_id, customer_id, invoice_number, issue_date, due_date, description, subtotal_cents, tax_cents, total_cents, status, notes, items_json, vat_rate, payment_methods_json, amount_paid_cents, customer_name, is_draft |
| Payment | customer_invoice_payments | owner_id, business_id, invoice_id, transaction_id, payment_date, amount_cents, method, reference |
| Supplier | suppliers | owner_id, business_id, name, email, phone, notes |
| SupplierBill | supplier_bills | owner_id, business_id, supplier_id, bill_number, issue_date, due_date, description, subtotal_cents, tax_cents, total_cents, status, notes, items_json, vat_rate, payment_methods_json |
| SupplierBillPayment | supplier_bill_payments | owner_id, business_id, bill_id, transaction_id, paid_date, amount_cents, method, reference |
| ReservePayment | reserve_payments | owner_id, business_id, reserve_type, payment_date, amount_cents, note |
| AppSetting | app_settings | owner_id, business_id, setting_key, setting_value |
| TaxYear | tax_years | owner_id, label, start_date, end_date, is_current, last_updated |
| TaxBracket | tax_brackets | owner_id, tax_year_id, lower_bound_cents, upper_bound_cents, base_tax_cents, marginal_rate |

The screenshots expose most table DDL directly. A separate compact column inventory and foreign-key review is still recommended before production sign-off.

## D1 tables present but not exposed by the current Data API entity map

The live database also contains:

- `categories`
- `bank_statement_imports`
- `bank_import_rows`
- `receipt_files`
- `receipt_upload_tokens`
- `transaction_splits)

The current captured Data API does not define CRUD entities/endpoints for those tables. Their presence in D1 does **not** mean the corresponding features are fully connected to the app.

### Specific gaps

1. **Normalized transaction splits:** the live `transaction_splits` table shown in the screenshot has `id`, `owner_id`, `transaction_id`, `category`, `amount_cents`, `note`, and `created_at`. It does not show `business_id` or `classification`. The current frontend stores split metadata inside the transaction note as a versioned JSON envelope; it does not use this table. A safe normalization needs a reviewed additive migration for the extra classification (and any desired ownership/business indexes) plus authenticated API endpoints and a data-backfill plan. Do not guess or apply this migration yet.

2. **Bank statement import:** the D1 `bank_statement_imports` and `bank_import_rows` tables exist, but the current CSV import screen saves accepted rows directly as transactions using a source fingerprint. It does not create an import batch/row history through these tables. This is a useful future improvement for stronger retry and audit handling.

3. **Receipts:** `receipt_files` and `receipt_upload_tokens` exist, but the captured Data API has no receipt upload/sign/download routes. R2 upload and secure download behaviour still needs a separate implementation and test.

4. **Categories:** a `categories` table exists, but the Data API currently uses fixed categories in the frontend and has no Category entity endpoint.

## Repository schema drift — do not run old SQL blindly

The checked-in `schema/V2_DATABASE_SCHEMA.sql` and `migrations/001_base44_compatibility.sql` do not describe the live D1 layout exactly. Examples from the visible DDL:

- The live account column is `account_name`; the checked-in baseline schema uses `name`.
- The live transaction column is `transaction_type`; the checked-in baseline uses `type`.
- The live transaction table has `is_business`, `transfer_reference`, and `source`, which are not reflected in the baseline table definition.
- The live customer invoice table has `customer_name` and `is_draft`; the checked-in migration describes different preservation fields such as `customer_name_snapshot` and `base44_status`.
- The live `tax_years` and `tax_brackets` structure differs from the earlier checked-in TaxYear JSON-style design.
- The live DB has import/receipt-token tables not all represented in the baseline schema.

The deployed Data API header says it is compatible with the current live `biz-snapshot-data` schema plus migration 0003, but migration 0003 is not present in the current repository branch. Obtain the exact historical migration from the deployment/release history if available, or use the captured live schema as the source of truth for a new clean-install schema. Do not run `V2_DATABASE_SCHEMA.sql`, `001_base44_compatibility.sql`, or `002_auth_role.sql` against the existing live database until an explicit drift/duplicate-column check and backup have been completed.

## Next read-only verification

Run the following in Cloudflare D1 Console against `biz-snapshot-data` only. This returns a compact list of all columns without changing data:

```sql
SELECT m.name AS table_name,
       group_concat(p.name, ', ') AS columns
FROM sqlite_master AS m,
     pragma_table_info(m.name) AS p
WHERE m.type = 'table'
  AND m.name NOT LIKE 'sqlite_%'
GROUP BY m.name
ORDER BY m.name;
```

Then verify foreign keys for the main money tables, for example:

```sql
PRAGMA foreign_key_list('transactions');
PRAGMA foreign_key_list('customer_invoices');
PRAGMA foreign_key_list('customer_invoice_payments');
PRAGMA foreign_key_list('supplier_bills');
PRAGMA foreign_key_list('supplier_bill_payments');
PRAGMA foreign_key_list('transaction_splits');
```

These are read-only inspection queries. Do not run any `ALTER TABLE`, `CREATE TABLE`, `DROP TABLE`, or migration while this review is in progress.

## Release boundaries

- No D1 migration has been run as part of this review.
- No data was inserted, updated or deleted.
- Do not use `biz-snapshot-licenses` for app-data changes.
- V1 remains on `main`; this V2 work stays on `v2-cloudflare` via PR #2.


## Focused DDL confirmation from follow-up screenshots

The owner subsequently ran the same `sqlite_master` query against ten key tables. The visible DDL confirms:

- `businesses`: `business_type` default `sole_proprietor`; `financial_year_start_month`; `sars_reserve_rate`; `giving_rate`; `giving_basis`; and `language`.
- `bank_accounts`: `account_name`, `bank_name`, `account_type`, `opening_balance_cents`, `is_active`.
- `transactions`: `bank_account_id`, `transaction_date`, `transaction_type` constrained to `income|expense|transfer`, `amount_cents`, `is_business`, `transfer_reference`, `source`, `currency`, `fees_cents`, `status`, `classification` constrained to `business|personal|sars|giving|uncertain`, `source_fingerprint`, `note`.
- `customer_invoices`: `invoice_number`, `issue_date`, `due_date`, `subtotal_cents`, `tax_cents`, `total_cents`, `status` constrained to `unpaid|part_paid|paid|overdue|cancelled`, `items_json`, `vat_rate`, `payment_methods_json`, `amount_paid_cents`, `customer_name`, `is_draft`.
- `customer_invoice_payments`: `invoice_id`, `transaction_id`, `payment_date`, `amount_cents`, `method`, `reference`.
- `supplier_bills`: `bill_number`, `issue_date`, `due_date`, `subtotal_cents`, `tax_cents`, `total_cents`, `status`, `items_json`, `vat_rate`, `payment_methods_json`.
- `supplier_bill_payments`: `bill_id`, `transaction_id`, `paid_date`, `amount_cents`, `method`, `reference`.
- `tax_years`: `owner_id`, `label`, `start_date`, `end_date`, `is_current`, `last_updated`.
- `tax_brackets`: `owner_id`, `tax_year_id`, `lower_bound_cents`, `upper_bound_cents`, `base_tax_cents`, `marginal_rate`.
- `transaction_splits`: `owner_id`, `transaction_id`, `category`, `amount_cents`, `note`, `created_at`. There is no `business_id` or `classification` column in the live table.

The API mapping is correct for the two different payment dates: frontend `Payment.date` maps to D1 `payment_date`, while frontend `SupplierBillPayment.date` maps to D1 `paid_date`. The API returns either stored date as the frontend `date`.

No schema change is required for invoice payment date mapping. Do not add a redundant `business_id` to `transaction_splits` without a clear need; its `transaction_id` already references a transaction which carries `owner_id` and `business_id`. Classification remains the missing normalized split field.


## Read-only payment and split consistency check — 9 December 2026

The owner ran the combined read-only integrity query against `biz-snapshot-data`. All five checks returned **0 issues**:

| Check | Issues |
|---|---:|
| Customer payments without valid income transaction | 0 |
| Supplier payments without valid expense transaction | 0 |
| Invoice paid amount differs from payment records | 0 |
| Supplier bill payments exceed bill total | 0 |
| Split amounts differ from original transaction | 0 |

This confirms the existing stored rows pass these five consistency checks at the time of the query. It does not yet prove that new frontend payment flows, API authorization, business isolation, rollback paths, bank statement imports, or all entity CRUD operations pass end-to-end tests.


## Business ownership and relationship integrity checks — 9 December 2026

The owner ran the business-link integrity checks in two read-only queries because D1 rejected the nine-subquery version as exceeding the compound SELECT limit.

All nine checks returned **0 issues**:

| Check | Issues |
|---|---:|
| Bank accounts linked to wrong business owner | 0 |
| Transactions linked to wrong business or account | 0 |
| Customers linked to wrong business owner | 0 |
| Invoices linked to wrong customer business | 0 |
| Customer payments linked to wrong invoice or transaction | 0 |
| Supplier bills linked to wrong supplier business | 0 |
| Supplier payments linked to wrong bill or transaction | 0 |
| Reserve payments linked to wrong business | 0 |
| Settings linked to wrong business | 0 |

Together with the previous five payment and split consistency checks, all fourteen read-only integrity counts returned zero at the time of testing.

This is a check of existing stored relationships. It does not prove that all API access-control attempts or new writes are isolated correctly; those still require authenticated end-to-end tests with at least two test businesses and preferably two separate test users.


## Invoice and supplier bill status consistency — 9 December 2026

The owner ran the read-only invoice-status consistency check against `biz-snapshot-data`. Both checks returned **0 issues**:

| Check | Issues |
|---|---:|
| Customer invoice status versus `amount_paid_cents` | 0 |
| Supplier bill status versus linked supplier payment totals | 0 |

Together with the five payment/split checks and nine business ownership/linkage checks above, all **16 read-only integrity counts returned zero** at the time of testing.

This covers current stored records only. It does not replace tests of new creates/updates, API authorization, rollback, multi-business switching, or isolation between two separate user accounts.


## Two-business preview isolation smoke test — 9 December 2026

The owner created a second test business named `Biz Snapshot Isolation Test 2`, recorded a R100.00 income transaction, then switched between it and the original `Biz Snapshot Cloud Test`.

Observed dashboard/account values:

| Metric | Isolation Test 2 | Original business |
|---|---:|---:|
| Business income | R100.00 | R20,007.20 |
| Business expenses | R0.00 | R19,950.00 |
| Profit | R100.00 | R57.20 |
| Main account balance | R100.00 | R57.20 |

The screenshots show distinct totals and account balances for the two selected businesses. This is a successful **UI smoke test of dashboard/account separation**.

Scope limitation: this does not yet establish complete API-level cross-business authorization, nor does it test every screen (transactions, customers, suppliers, invoices, bills, reports, SARS, giving, imports) under both business selections. A separate-user authorization test also remains outstanding.

## Two-business transactions-page isolation smoke test — 9 December 2026

The owner supplied screenshots of the Transactions page for each selected business after recording a R100.00 test income transaction in `Biz Snapshot Isolation Test 2`.

Observed:
- `Biz Snapshot Isolation Test 2` displayed exactly one transaction: `ISOLASIE-TOETS-2`, 9 December 2026, Services, Money In, R100.00.
- The original `Biz Snapshot Cloud Test` displayed its own 11 transactions, including its existing Printer, Digital, interest and PayShap entries; the R100.00 isolation-test transaction was not present.

This is a successful **two-business Transactions-page UI isolation smoke test**, in addition to the previously recorded dashboard/account summary test.

Scope limitation: these two screenshots confirm selected-business filtering in the dashboard/account summaries and transaction lists. Customer, supplier, invoice, supplier-bill, reports, SARS, giving, bank imports and separate-user/API authorization still need their own end-to-end tests.


## Two-business customers-page isolation smoke test — 9 December 2026

The owner supplied screenshots of the Customers page with each business selected.

Observed:
- Original `Biz Snapshot Cloud Test` shows the existing customer `Susan`.
- `Biz Snapshot Isolation Test 2` shows the empty state: no customers yet.

This is a successful **Customers-page UI isolation smoke test**: the original business's customer record is not displayed in the second test business.

Scope limitation: this confirms the Customers page's selected-business filter for the records shown. It does not yet test adding a new customer in each business, invoice/customer dropdown isolation, supplier separation, reports, or cross-user API authorization.
