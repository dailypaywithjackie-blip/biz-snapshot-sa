# Biz Snapshot SA — Base44 to V2 schema comparison

Status: first-pass mapping based on the Base44 entity definitions and React screens supplied in the conversation, compared with V2_DATABASE_SCHEMA_CLEAN.sql and the V2 development ZIP. This is a design/migration map, not a claim that data has been migrated or deployed.

## Confirmed Base44 entities

| Base44 entity | V2 destination | Coverage / action |
|---|---|---|
| Business | businesses | Add notes and sars_base. Map year_end_month to financial_year_start_month using (year_end_month % 12) + 1. Convert sars_percent and tithe_percent from whole percentages to decimal rates. |
| Account | bank_accounts | Add account_type and notes. Convert opening_balance to cents. |
| Transaction | transactions, transaction_splits, receipt_files | Add transaction currency, temporary receipt_uri, and legacy split_group. Map direction to type, expense_type to classification, import_key to source_fingerprint. Preserve split rows and totals. |
| Invoice | customer_invoices | Add item JSON, VAT percentage, payment methods JSON, customer-name snapshot, currency snapshot, imported amount-paid snapshot, and exact Base44 status. Map partially_paid to V2 part_paid for operational status while preserving source status. |
| Payment | customer_invoice_payments + related transactions | Add bank_account_id, note, and currency snapshot. Payment creation, ledger row, invoice paid total/status and income transaction need one atomic Worker operation. |
| Customer | customers | Main fields already exist. Preserve notes, contact details and business scope. UI currently creates/deletes but has no edit flow. |
| Expense | Not yet mapped | Legacy/simple entity with only amount, category and date. Search Base44 code for references before migrating; do not duplicate rows already represented by Transaction. |
| Income | Not yet mapped | Legacy/simple entity with amount, source and date only. Search Base44 code for references before migrating; do not duplicate rows already represented by Transaction. |
| License | Existing separate licensing store / Worker | Base44 entity contains email, active/disabled status, purchased_at and order_reference; admin-only CRUD. Compare with the existing Cloudflare licensing table and Worker contract. Do not merge license records into the financial D1 database or replace the OTP flow. |
| User | Existing auth/session identity + app role | Base44 User adds role (admin|user) and backend-controlled license_active boolean. Derive role and license state server-side from trusted records; never accept these fields from client input. Preserve admin-only control of license_active. |
| WebhookLog | Existing licensing Worker audit log (if available) | Base44 entity records action (register|revoke), email, result and message; admin-only CRUD. Compare with existing Worker webhook/audit logging before creating a second log table. Never store secrets or OTP codes in logs. |
| SetAside | reserve_payments | Add bank_account_id. Map purpose=tithe to reserve_type=giving and preserve date/note. |
| TaxYear | tax_years (new table) | Entire entity is missing in current V2 schema. Store bracket JSON, rebates, thresholds, dates, source, updated date and active flag. Enforce one active row and admin-only writes in Worker. |

## Confirmed V2 capabilities / gaps from the supplied project notes and schema

- V2 data schema is Cloudflare D1 / SQLite (PRAGMA, integer cents), not a Supabase/Postgres schema. Keep the licensing database (biz-snapshot-licenses) separate from the new data database (biz-snapshot-data).
- Existing V2 schema has accounts, transactions, splits, customers/invoices/payments, suppliers/bills, receipt metadata, reserve payments, settings, sessions and users.
- The V2 design has supplier_bills and supplier-payment structures, but no matching Base44 Supplier/Bill entity definitions have yet been inspected; treat those as V2 additions until verified.
- Current V2 HTML is local-first IndexedDB and does not yet provide cloud sync, full Base44 invoice/customer workflows, durable receipt cloud storage, internal transfers as first-class records, or verified duplicate detection in the CSV import-save path.
- Existing V2 SQL has a password-based app_users shape, while the agreed user experience is email + six-digit OTP. Do not switch authentication or migrate to password login without explicit decision. The Cloudflare Worker source is not in the supplied ZIP, so preserve its current /activate and /verify contract until inspected.

## Cross-cutting corrections to make in the app layer

1. Percentages: tax rates and VAT rates are percentages at the UI boundary (18%, 15%, etc.). For the reserve planner, persist decimal fractions only where the V2 schema expects them (0.27 = 27%). Never format a percentage as currency/cents.
2. Currency: retain business currency and per-transaction currency. Invoice/payment currency should be snapshotted at creation so later business-currency changes do not reinterpret old documents. Never total different currencies together without an explicit exchange-rate conversion.
3. Expense classification: preserve Base44 business|personal; retain the newer V2 split-level classifications without losing the original transaction-level classification.
4. Invoices: preserve line items, VAT rate, customer-name snapshot, payment methods, exact source status and amount-paid snapshot. Make payment + invoice balance/status + matching income transaction atomic and reject overpayment.
5. Receipts: preserve existing receipt_uri until each file has been copied and verified in object storage; do not discard the original reference prematurely.
6. Set-aside: preserve selected bank account. A set-aside record is tracking only; it must not silently create a bank movement.
7. Access control: Base44 RLS must be recreated in the Worker: owner-scoped records, license-active access, global active tax table read for users, admin-only tax table management. Never trust browser-supplied owner_id.
8. Migration safety: create a V1 backup, use a staging D1 database, compare record counts and monetary totals, then test restore before production. Do not deploy this SQL directly to the licensing database.

## Separate, confirmed UI-level defects / enhancements

- TaxBracketTable.jsx currently rounds rates and passes them as cents; translate as a percent (18%, not 18c).
- TaxBracketEditor.jsx should visibly suffix the rate input with %, while preserving the numeric value 18 in storage and calculations.
- PaymentForm.jsx currently validates positive amounts but not amount <= outstanding.
- Invoice payment creation currently writes currency: ZAR; it should use the invoice/business currency.
- nextInvoiceNumber() currently uses invoices.length + 1, which can duplicate a number after deletion or concurrent creation; use a server-side sequence/unique-safe allocator.
- addDaysISO() uses local date parsing and should be tested for timezone rollover in Africa/Johannesburg.
- The reports and tithe calculations currently include all outgoing transactions; explicitly exclude personal expenses from business profit where appropriate.
- Multi-business reports/dashboard must not add incompatible currency totals together without conversion.
- Customer screen currently has create/delete only; provide edit and protect customers linked to outstanding invoices.

## Remaining source confirmation

The Base44 Code view screenshot also shows these entity files: Expense (inspected: amount, category, date only), Income (inspected: amount, source, date only), License (inspected: email, active/disabled status, purchased_at, order_reference; admin-only CRUD), User (inspected: role admin|user and backend-controlled license_active; user role required), and WebhookLog (inspected: action register|revoke, email, result, message; admin-only CRUD). Check Base44 code references for Expense and Income before deciding whether these are active records or legacy entities. User and WebhookLog need to be classified as identity/admin support before migration.

Supplier/Bill entities were not visible in the captured Base44 entity list. The V2 suppliers/bills tables therefore appear to be additional V2 scope unless more Base44 source confirms otherwise.

The Base44 app source is not yet in GitHub; this branch currently contains the separate HTML V2 source only. Therefore no claim is made that React/Base44 code has been integrated.
## Schema migration smoke test

- Additive compatibility migrations 001 and 002 were executed successfully in a temporary in-memory SQLite database after applying V2_DATABASE_SCHEMA_CLEAN.sql. This includes creation of tax_years and addition of the app_users.role column.
- This confirms the SQL statements are syntactically compatible with the current base schema and that the expected added columns / tax_years table can be created.
- This is NOT a production D1 deployment, a live data migration, a Cloudflare Worker authorization test, or an application integration test. Do not run it against the licensing database. Back up and test against a staging D1 database first.
## Financial query and calculation findings — src/hooks/useFinance.js

- `useMoneyOverview` loads up to 200 accounts and up to 2,000 transactions for the selected business scope, then calculates balances from opening_balance plus income minus expenses.
- `useReportTransactions` filters by business_id and date range, sorts by date, and loads up to 2,000 transactions. There is no pagination in either hook. Accounts/reports can silently undercount once the record limit is exceeded; V2 APIs must paginate or aggregate safely server-side.
- Dashboard/global totals and month totals sum transaction.amount values directly across all selected businesses. Since businesses can have different currency values, the app must group totals by currency or explicitly convert with a disclosed exchange rate. Never aggregate mixed currencies as one number.
- These hooks count all outgoing transactions. They do not filter `expense_type === 'personal'`; use a clear classification policy for dashboard business summaries, reports, SARS estimates and tithe-on-profit calculations. Preserve personal spending for account balance/cashflow views, but exclude it from business deductible expenses/profit where appropriate.
- Account balance is opening_balance + income movements - outgoing movements. Keep opening balances and account currency/business currency aligned during migration; never double-count opening balances as transactions.
- Data scope is business_id based; multi-business aggregation should first partition by currency and owner, and every query must remain owner-scoped server-side.
## Invoice/customer query findings — src/hooks/useInvoices.js

- `useCustomers` filters by business_id, sorts by name and caps results at 300. V2 should paginate or provide a server-side searchable customer list; do not silently omit customers above the cap.
- `useInvoices` filters by business_id, sorts newest issue_date first and caps results at 300. V2 should paginate and compute open/outstanding totals accurately across all pages, not just the first 300.
- `useInvoice` fetches one invoice by id; `useInvoicePayments` fetches by invoice_id, newest date first, capped at 100. Worker must verify invoice ownership and same-owner relation on every payment request, even when only an invoice id is supplied.
- Payment and invoice reads must remain consistent with owner/business scope. Client-side business filters are not a security boundary; enforce ownership in the Cloudflare Worker.
- Payment history can exceed 100 rows; V2 must paginate or aggregate safely and must not truncate totals or audit history.
## Base44 API client and offline queue — src/api/base44Client.js

- The original UI uses the Base44 SDK client created from app parameters (appId, token, functionsVersion, appBaseUrl).
- Entity writes are wrapped by a Proxy. The actions create, update, delete, bulkCreate, deleteMany and updateMany are queued when `isOnline()` is false; other actions and all reads pass through to the SDK.
- Offline creates return temporary IDs prefixed `queued-`; bulkCreate returns temporary record IDs; updates/deletes return optimistic queued markers. This is an optimistic UI contract that callers may depend on.
- The source imports `enqueue` and `isOnline` from `@/lib/sync-queue`. That queue's durability, replay ordering, conflict handling, idempotency, and failure recovery have not yet been reviewed. Inspect `src/lib/sync-queue.js` (or its actual path) before porting or removing offline writes.
- V2's Base44 replacement needs an API adapter with a compatible entity/action surface or a deliberate UI migration. It must preserve offline write queueing, retry and idempotency, temporary-ID reconciliation, and visible sync status. Do not report a queued write as server-committed until sync succeeds.
- Offline deletes and updates must be replayed with owner/business authorization on the server. Queue replay must not bypass license checks or session expiry.
## Offline sync queue findings — src/lib/sync-queue.js

- Queue storage key is `bizsnapshot.sync.queue` in browser localStorage. Queue records hold operation id, entity, action, args, optional tempId and queued_at timestamp.
- Supported replay actions: create, bulkCreate, delete, deleteMany, updateMany and update. Update first fetches the current record and skips the queued edit if current.updated_date is later than queued_at.
- A queued create's temporary ID is recursively replaced in later queued operation args after the real ID is returned. bulkCreate does not currently create a tempId-to-real-ID mapping for each returned row, so follow-on writes referencing optimistic bulk-created rows are not reconciled.
- flushQueue replays one operation at a time in queue order, stops on errors without a 4xx status or network/server failures, and returns synced/pending counts. No retry counter, retry schedule, dead-letter queue, per-operation error state, or user-visible permanent-failure record is present in this module.
- CRITICAL DATA-LOSS RISK: any error with an HTTP status from 400–499 causes the operation to be removed from localStorage and replay continues. This also includes potentially recoverable 401/403 responses caused by expired sessions, license state, or authorization changes. V2 must not silently discard user financial writes. Preserve failed operations, distinguish expired-auth/license and validation failures, show the affected record/action, and provide safe retry/export/recovery. Do not automatically retry permanent validation errors forever; move them to a visible recoverable error queue.
- localStorage is synchronous and quota-limited. Corrupt JSON currently returns an empty queue, effectively hiding pending writes. V2 should use durable IndexedDB storage with schema/versioning, corruption recovery and exportable backup.
- There is no transaction-level atomicity across replayed operations. Invoice payment flows, invoice+ledger updates and linked business/account creation need server-side atomic endpoints or compensating operations with idempotency keys.
- The module itself does not show when/how flushQueue is invoked (online event, app startup, authentication restoration, manual action). Inspect AppLayout.jsx / SyncStatus.jsx and their call sites before changing the queue lifecycle.
- V2 requirements: durable IndexedDB queue, stable idempotency keys, operation dependency graph and temp-ID mapping for create and bulkCreate, bounded backoff for transient failures, explicit handling of 401/403 and license expiry without data loss, visible error/retry/export UX, ordering and conflict policy, and owner/license checks on replay.
## App shell sync wiring — src/components/AppLayout.jsx

- The authenticated AppShell mounts `useRealtimeSync()` unconditionally, so the realtime/offline sync lifecycle is activated for the main authenticated application shell.
- `SyncStatus` is rendered in the top header beside the language toggle, so the UI has a persistent place to show sync state.
- The shell also mounts `BusinessProvider` around the routed app and provides the same shared header/mobile navigation for all child routes.
- This file does not reveal which events trigger replay, whether initial queue flush occurs on mount, how reconnect is handled, or what SyncStatus displays. Those behaviours live in `src/hooks/useRealtimeSync.js` and `src/components/SyncStatus.jsx`, which still need inspection.
- V2 should retain a persistent sync indicator and make queued / syncing / synced / failed states distinguishable, with a recoverable error path; do not show a misleading green/synced state while local writes remain pending.
## Realtime subscription findings — src/hooks/useRealtimeSync.js

- The hook subscribes to Base44 realtime events for Business, Account, Transaction, Invoice, Payment, Customer and SetAside.
- Any subscribed entity event schedules a debounced React Query invalidate after 800 ms. This refreshes cached queries across the app when another device changes a record.
- It does not subscribe to TaxYear, License, Expense, Income, User or WebhookLog.
- It does not import or call `flushQueue()`, so this hook alone is not the offline replay mechanism. The location that triggers queue flush (possibly SyncStatus.jsx, another hook, or app startup listener) still needs to be identified.
- Subscription errors are swallowed and returned null; the UI may continue without realtime updates and no warning is surfaced here. V2 should expose subscription connection state/failures and reconnect behaviour.
- For the Cloudflare/D1 V2 architecture, realtime invalidation needs a replacement transport or explicit polling/refetch strategy; do not assume Base44 subscribe is compatible with D1/Cloudflare.
## Sync status UI findings — src/components/SyncStatus.jsx

- The header status calls `useSyncStatus()` and receives only `online`, `pending`, and `syncing`.
- It displays offline, offline-with-pending-count, syncing, or synced. It does not expose a failed/dead-letter state, last successful sync time, last error, retry action, or per-record recovery details.
- When online, any pending item is shown as syncing even if replay is blocked by a permanent server response. This can mislead the user because the queue may remain pending without a clear explanation.
- V2 should add explicit queued, syncing, synced, needs-attention/failed, auth-expired/license-blocked states; include a user-accessible retry/export/recovery surface and never silently clear pending writes.
- The hook `src/hooks/useSyncStatus.js` still needs review to find the event listeners and any invocation of `flushQueue()`.
## Queue flush lifecycle — src/hooks/useSyncStatus.js

- The authenticated app mounts SyncStatus in AppLayout; SyncStatus uses `useSyncStatus()`. That hook calls `flushQueue(base44)` immediately on mount, when the browser fires `online`, and every 30 seconds while queueSize() > 0.
- It listens to queue changes and browser online/offline events, and refreshes the visible state (online, pending count, flushing flag). After any successful replay it invalidates React Query caches.
- The queue's `flushing` guard prevents overlapping flushQueue loops. The polling interval retries pending entries, but transient failures have no backoff and may be retried every 30 seconds indefinitely.
- There is no explicit handling in this hook for auth/session expiry or license expiry before replay. Given the queue currently drops all 4xx operations, a 401/403 can permanently remove offline financial changes. Treat this as a priority data-integrity fix: retain blocked operations and surface an actionable status until the user re-authenticates or license support resolves access.
- The lifecycle is now confirmed: startup + reconnect + 30-second pending-queue retry. Realtime subscriptions in useRealtimeSync are a separate cache-invalidation mechanism, not the queue flusher.
## Authentication context findings — src/lib/AuthContext.jsx

- The original React app currently uses Base44's auth SDK directly: `hasToken()`, `auth.me()`, `auth.logout()`, and `auth.redirectToLogin()`. It is not yet wired to the separate Cloudflare six-digit email OTP Worker described in the V2 notes.
- The authenticated user record is resolved once on page load and cached in TanStack Query under `['auth','me']` with `staleTime: Infinity`; refresh explicitly refetches. Auth errors 401/403 are treated as anonymous, while outages/429/503 reject and are not cached as signed-out.
- A Base44-specific `user_not_registered` reason is surfaced as an authError. Logout clears the query cache then calls Base44 logout; login navigation delegates to Base44 redirectToLogin with a return URL.
- V2 must replace the Base44 SDK calls with a session adapter for the existing Cloudflare OTP flow while preserving the context contract consumed by components (user, isAuthenticated, isLoadingAuth, authError, refresh, logout, navigateToLogin) or deliberately update every consumer.
- Verify the Cloudflare Worker response shape includes trusted user id, role and license_active, and align handling for anonymous, unregistered, disabled-license, expired-session and temporary network errors. Do not cache a transient outage as signed out, and do not accept role/license flags from the browser.
- The login gate and auth pages still need review (`src/components/auth/AuthGate.jsx`, login/OTP routes, and any auth return-to helper) before the replacement is implemented.
## Authenticated route gate — src/components/auth/AuthGate.jsx

- The TanStack Router pathless route `/_authed` uses `requireSignedIn` as its beforeLoad gate, protecting all child routes grouped under `src/routes/_authed/`.
- The gate obtains the user from the shared QueryClient via `ensureQueryData(authQuery)`. Child loaders do not run until a signed-in user is available.
- Anonymous visitors are redirected with a full document navigation to `/login`, carrying both `returnTo` and `from_url` for compatibility with the app's own login page and the Base44 hosted login.
- A specific `user_not_registered` response shows a dedicated UserNotRegistered screen. Other auth failures use the default error boundary; retry can re-request the session.
- The Cloudflare OTP adapter must preserve these routing guarantees: only verify OTP/session then populate the trusted authQuery result; keep anonymous vs unregistered vs expired/disabled licence vs temporary outage as distinct states; always enforce auth server-side in the Worker as well. Do not allow child loaders to run with no valid session.
- Remaining auth review: inspect the login route/page, OTP components, and `authReturnTo.js` to map the complete sign-in and return navigation flow before replacing Base44 auth calls.
## Login route wrapper — src/routes/login.jsx

- The `/login` route is client-only (`ssr: false`) and delegates all login UI and behaviour to `components/auth/LoginPage`.
- This wrapper contains no authentication API calls, form validation, OTP logic, returnTo parsing, or error handling itself. Those behaviours must be inspected in `src/components/auth/LoginPage.jsx` and its child components before replacing the Base44 sign-in flow.
- The OTP integration should keep the same /login route so AuthGate's redirect target remains stable; preserve returnTo/from_url handling through the login component and return navigation helper.
## Login page findings — src/components/auth/LoginPage.jsx

- The current Base44 login form asks for email AND password, uses `loginWithMfa(email, password)`, and may then show an MFA step via an authenticator app or SMS. It also offers Google sign-in and a forgot-password link.
- This does not match the agreed Biz Snapshot V2 sign-in UX: email address + six-digit code delivered by email, with no password. The Base44 password/MFA/Google flows should be replaced by the existing Cloudflare email OTP flow, not layered on top of it.
- Keep `safeReturnTo()` semantics: after a successful OTP verification, navigate back to the original in-app path safely. Preserve the support email and clear handling for unregistered email, disabled/no licence, expired OTP, rate limits and temporary Worker/email delivery outages.
- The exact Base44 MFA and return-to helpers still need inspection: `src/lib/authMfa.js`, `src/lib/authReturnTo.js`, and the email OTP Worker request/response contract. Do not remove Base44 auth imports until the replacement contract and all consumers are mapped.

## Base44 auth MFA helper and existing Cloudflare OTP Worker contract

### Base44 helper — src/lib/authMfa.js
- Current Base44 password login calls `POST /api/apps/{appId}/auth/login` with email/password and may set a Base44 access token.
- Base44 MFA continuation uses an MFA handoff + PKCE verifier in sessionStorage and redirects to the Base44 `/auth/mfa` page.
- Social login (Google and other providers) also delegates to Base44 endpoints. This entire Base44-specific helper is not reusable for Cloudflare OTP.

### Existing Cloudflare Worker — /mnt/data/biz-snapshot-v2-auth-worker.txt
The provided Worker has these routes and contracts:
- `POST /auth/request-otp` body: `{ email }`; normal success response: `{ ok:true, message }`. It deliberately returns a generic message when no active entitlement exists, to reduce license enumeration. OTP expires after 10 minutes; max 3 requests per 15 minutes.
- `POST /auth/verify-otp` body: `{ email, code, deviceId, deviceLabel }`; success response: `{ ok:true, token, expiresAt, user:{id,email}, entitlement:{deviceLimit} }`. OTP is six digits, single-use, max five attempts. Active entitlement is required and device slots are enforced.
- `POST /auth/me` with `Authorization: Bearer <token>`; success currently returns `{ ok:true, user:{id,email}, expiresAt }`; invalid/expired session returns 401.
- `POST /auth/logout` with Bearer token; revokes the current session.
- The Worker stores only a hash of the session token, creates seven-day sessions, and expects a stable deviceId supplied by the client.
- CORS currently allows only `https://dailypaywithjackie-blip.github.io` (or no Origin). Confirm the final Base44/custom app origin and add only the required production/test origins before serving the React app from a different domain.
- Worker success responses currently omit Base44's `user.role` and `license_active`. The React app uses `user.role === "admin"` to render the licence admin link and gates entity access on license_active. Add trusted role to app_users (or a separately managed role table) and include it from /auth/me; derive license state from the entitlement store/server check. Never accept role/license status from request JSON.
- Current `/auth/me` authenticates the session against app_users but does not re-check the active entitlement in LICENSES. The financial API Worker must enforce active entitlement on every data request (and ideally /auth/me should report a current license state) so a revoked entitlement cannot continue using an unexpired seven-day session.
- The browser adapter must store/retrieve the bearer token and device identifier carefully, call these exact routes/methods, preserve session expiry, expose `me/logout/requestOtp/verifyOtp` methods, and normalize Worker responses into the AuthContext contract. Do not invent Base44-style SDK endpoints.
- The Worker returns a generic request-OTP response for unknown/no-entitlement email addresses; the UI should say "check your inbox if the purchase email is eligible" and let verify step show the actual inactive/no-purchase result.
## Safe authentication return navigation — src/lib/authReturnTo.js

- Both `?returnTo=` and the platform-compatible `?from_url=` parameters are accepted.
- Return destinations are resolved against the current origin and rejected when they point to a different origin. The sanitizer also rejects normalized protocol-relative paths, backslashes, and auth pages (/login, /register, /forgot-password, /reset-password) to prevent open redirects and auth loops.
- Bootstrap/session parameters (access_token, clear_access_token, app_id, app_base_url, functions_version, from_url, returnTo) are stripped from the destination before navigation. Legitimate in-app query parameters remain.
- `currentPath()`, `currentUrl()` and `returnToSearch()` share the same safe rules. Keep this sanitizer when moving to Cloudflare OTP; do not replace it with a simple origin-only check.
- The OTP UI should use `safeReturnTo()` before starting the flow and navigate only to the sanitized destination after successful verification. Never put OTP codes, session tokens, or raw secrets in returnTo/from_url query strings.

## OTP implementation cross-check from the existing V2 HTML test and Cloudflare Worker

- The existing HTML OTP test already calls `POST /auth/request-otp`, `POST /auth/verify-otp`, `POST /auth/me`, and `POST /auth/logout` on the current deployed auth Worker host. It does not use the Base44 SDK for OTP calls.
- The HTML test stores auth session data in its own IndexedDB `auth` object store, not in the React app's Base44 token store. It creates a persistent device ID in localStorage under `bizSnapshotDeviceId` and sends it with a device label during OTP verification. A React port must not accidentally share/overwrite Base44 auth tokens or assume the HTML test's IndexedDB schema exists in the React application.
- The HTML test is explicitly local-first: it stores business financial data and receipts in browser IndexedDB and says cloud sync will be added later. Therefore it is not a cloud-backed replacement for the Base44 React app and must not be presented as the complete merged V2.
- Current deployed OTP Worker source in `biz-snapshot-v2-auth-worker.txt` allows CORS only from `https://dailypaywithjackie-blip.github.io` (or a request with no Origin). A Base44-hosted React app origin will be blocked unless explicitly and narrowly added to the allowlist. Do not use wildcard CORS with Authorization headers.
- The Worker verifies active entitlement during OTP request and OTP verification, but its current `/auth/me` endpoint only validates user session and active app_users row; it does NOT re-check active entitlement. A revoked licence could therefore continue to hold a valid seven-day auth session. The financial data Worker must independently enforce current licence entitlement on every request; additionally, consider adding entitlement validation to /auth/me.
- The current Worker success payloads return `user: {id,email}` only. The React app needs `user.role` for admin UI and the original User entity has `license_active`. After the role migration is applied, update both verify-otp and /auth/me to return server-derived `role` and current `license_active` (or normalize an equivalent trusted entitlement status). Never trust these values from browser input.
- The existing Worker uses the separate LICENSES database binding for entitlements/devices and the DB binding for OTPs/users/sessions. Continue to keep licensing data separate from business financial data. Purchase entitlements are created only by the verified PayPal payment handler, not by OTP.
- The existing HTML test uses a seven-day bearer session. Its local session storage and the React Query auth cache lifecycle must be reconciled carefully; do not store OTP code or raw session tokens in URL parameters.

## Shared auth UI pieces — src/components/auth/parts.jsx

- Reusable pieces include AuthError (alert), SubmitButton (busy/disabled state), GoogleButton (Base44 social auth flow), OrDivider, and AuthLink (preserves sanitized returnTo through returnToSearch).
- For email OTP, AuthError, SubmitButton and AuthLink can be reused. GoogleButton is Base44/social-provider-specific and should not appear in the passwordless OTP screen unless a separate social-login feature is explicitly retained.
- Keep the loading/disabled and accessible alert semantics when replacing the login form. Preserve the AuthLink returnTo propagation and continue sanitizing the target with safeReturnTo/sanitizeReturnTo.
- This file does not include OTP input, resend countdown, code length validation, request throttling display, or device identity UI; those need a dedicated OTP flow component that talks to the existing Cloudflare Worker contract.

## Exact passwordless login implementation contract (React app adapter)

The existing Cloudflare Auth Worker source currently supports:
- POST /auth/request-otp with JSON { email }. Generic success is { ok:true, message }; rate-limit is 429; delivery failure is 502; configuration failure is 503.
- POST /auth/verify-otp with JSON { email, code, deviceId, deviceLabel }. Success is { ok:true, token, expiresAt, user:{id,email}, entitlement:{deviceLimit} }. Invalid/expired code is 400, too many attempts 429, inactive entitlement/device limit 403.
- POST /auth/me with Authorization: Bearer <token>. Success returns { ok:true, user:{id,email}, expiresAt }; missing/expired/revoked session returns 401.
- POST /auth/logout with Authorization: Bearer <token>; returns { ok:true } even if already expired.

Implementation decisions required before replacing Base44 AuthContext:
1. Persist the bearer token in a secure app session store and clear it after logout/401. The existing HTML prototype uses IndexedDB, but the React app currently has no equivalent store shown; select a deliberate durable store and protect against XSS. Never put tokens in URL/search params or logs.
2. Generate and persist a stable device ID (the HTML prototype uses localStorage key bizSnapshotDeviceId) and send a short device label on verify-otp. Keep device identity separate from the session token.
3. Normalize Worker user into the AuthContext shape expected throughout React: {id,email,role,license_active}. Worker currently returns only {id,email}. Extend the Worker to fetch trusted role and active entitlement state; do not fake admin status client-side.
4. Add an entitlement/license re-check to /auth/me or, at minimum, on every financial API request. The current seven-day session authentication does not re-check active entitlement on /auth/me.
5. Add the final React app origin to the Worker CORS allowlist. Current source allows only https://dailypaywithjackie-blip.github.io; use the actual final deployment origin(s), narrowly allowlisted, never wildcard.
6. LoginPage UX: first form requests a code; after generic success, show a six-digit numeric input and verify action. Include resend cooldown/429 messaging, expired-code handling, busy state, accessible errors and a back/change-email action. No password, social Google or Base44 MFA route in the agreed default flow.
7. Use safeReturnTo() before starting and after verifying; preserve the sanitizer and never persist OTP code or token in the return URL.
8. AuthGate keeps the beforeLoad route guarantee: children/loaders only run after /auth/me validates a live session and trusted licence state. Distinguish anonymous, unregistered/no active licence, disabled user, and transient service outage.
9. Keep an explicit handling path for device-limit errors and support contact. OTP request responses are intentionally generic to avoid disclosing whether an email has an active entitlement.

Status: this is a contract/implementation plan. The Base44 React project is still not present in the GitHub repository; current repo branches contain the standalone HTML app. Do not treat this document as a completed React login implementation.

## Shared authentication layout — src/components/auth/AuthLayout.jsx

- The existing full-screen auth card uses the active app theme tokens, language toggle, Biz Snapshot wordmark, configurable icon/title/subtitle, a centered max-width card and optional footer.
- This layout is independent of Base44 authentication and can be retained for the passwordless email OTP screen. Keep responsive spacing, theme readability and the language toggle.
- The OTP screen can reuse AuthLayout for both steps: request email code, then verify six digits. The login-specific form, request/resend/verify logic belongs in the page/OTP component, not in the layout.
- This completes the visual shell review for the existing login page; it does not mean the React project has been copied into GitHub or that an OTP UI has been implemented.

## Cloudflare dashboard confirmation — 2026-12-08

- The Cloudflare Workers & Pages dashboard screenshot confirms the existing OTP Worker is named `biz-snapshot-v2-auth` and its workers.dev hostname is `https://biz-snapshot-v2-auth.dailypaywithjackie.workers.dev`.
- The same dashboard separately lists `biz-snapshot-license` at `https://biz-snapshot-license.dailypaywithjackie.workers.dev`; do not confuse this legacy/license-related Worker with the V2 passwordless OTP Worker.
- The Base44 app dashboard screenshot confirms the current hosted app origin is `https://bizsnapshot.base44.app`.
- The current OTP Worker source ALLOWED_ORIGIN is only `https://dailypaywithjackie-blip.github.io`. Therefore browser calls from the Base44 app origin will not pass CORS until the Worker is deliberately updated to allow the verified app origin (and the eventual production/custom domain if applicable). Do not change CORS or deploy without first confirming the intended final app origin(s).

## Approved narrow CORS patch for current Base44 app origin

The source inspection confirms `corsHeaders()` currently checks `origin === ALLOWED_ORIGIN` and returns one fixed origin. For the current Base44 development origin, the safe narrow allowlist patch is:

```js
const ALLOWED_ORIGINS = new Set([
  "https://dailypaywithjackie-blip.github.io",
  "https://bizsnapshot.base44.app",
]);

const DEFAULT_CORS_ORIGIN = "https://dailypaywithjackie-blip.github.io";

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  const allowedOrigin = !origin
    ? DEFAULT_CORS_ORIGIN
    : ALLOWED_ORIGINS.has(origin)
      ? origin
      : null;

  return {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}
```

This preserves the existing GitHub Pages origin, adds only the verified current Base44 origin, and omits `Access-Control-Allow-Origin` for any other browser origin. Requests without an Origin header retain the existing server-to-server/default behaviour. This CORS patch must be tested on a preview or after a rollback point before deployment. It is not authentication: OTP validation, active entitlement, session validation and owner-scoped financial API authorization must remain enforced server-side.

Do not add an unconfirmed custom domain or wildcard origin. When the final React app is deployed on another verified origin, add that exact origin deliberately.

## CORS preflight test results from Cloudflare editor — 2026-12-08

- Preflight test for Origin `https://bizsnapshot.base44.app` to `/auth/request-otp` returned HTTP 204 and included `Access-Control-Allow-Origin: https://bizsnapshot.base44.app`, plus allowed methods and headers. This confirms the current preview/editor code allows the verified Base44 origin.
- Negative preflight test for Origin `https://example.com` returned HTTP 204 but did NOT include `Access-Control-Allow-Origin`. This is expected: HTTP 204 only means the OPTIONS handler answered; the browser will block the cross-origin POST because the response does not authorize that origin.
- These are Cloudflare editor/preview HTTP panel tests only. The screenshot does not prove the change has been deployed to production. Do not describe CORS as live until a post-deployment check against the production Worker confirms both cases.
- Before any future OTP browser fetch uses cookies/credentials, review the fetch credentials setting. The current CORS response does not include `Access-Control-Allow-Credentials`; the planned Bearer-token adapter should avoid credentialed cross-origin cookies unless explicitly required.

## Production CORS deployment status — 2026-12-08

- Cloudflare editor screenshot after deployment shows revision `ab606d27` marked `(Active) Latest`, confirming that the edited Worker revision is active in production.
- The HTTP panel still had the negative test Origin `https://example.com` selected after deployment and returned HTTP 204 without an `Access-Control-Allow-Origin` header, consistent with the deny behaviour.
- One final live production preflight remains: set Origin to `https://bizsnapshot.base44.app` and send OPTIONS to `/auth/request-otp`; confirm response includes `Access-Control-Allow-Origin: https://bizsnapshot.base44.app`. Only then mark the Base44 production CORS path verified.
- Do not infer that the React app has been connected or launched by this CORS deployment; this only publishes the updated existing OTP Worker.

## Final post-deployment CORS verification — 2026-12-08

- After Cloudflare revision `ab606d27` was marked Active, the Base44 preflight test was repeated against `https://biz-snapshot-v2-auth.dailypaywithjackie.workers.dev/auth/request-otp` with Origin `https://bizsnapshot.base44.app`, requested method POST, and requested headers content-type, authorization.
- The HTTP panel returned 204 and included `Access-Control-Allow-Origin: https://bizsnapshot.base44.app`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, and `Access-Control-Allow-Headers: content-type, authorization`.
- The preceding negative test using Origin `https://example.com` returned 204 but omitted `Access-Control-Allow-Origin`.
- Together these screenshots confirm the edited Worker configuration allows the Base44 app origin and does not grant an arbitrary origin CORS access. This verifies CORS preflight only; it does not yet verify a real OTP request, email delivery, verification, /auth/me session response, licence enforcement, or React app integration.

## OTP email delivery smoke test — user confirmed receipt

- The user confirmed that the OTP email arrived after calling POST /auth/request-otp with the actual licensed purchase email address (not the example placeholder).
- This verifies that the production OTP Worker can deliver the OTP email for this licensed account. It does not yet prove /auth/verify-otp, session creation, /auth/me, logout, device-limit handling, or integration with the React app.
- Do not store or ask the user to share the six-digit OTP value in the repository or chat. Verify it directly in Cloudflare HTTP panel. Use a deliberate stable deviceId for the test; successful verification may register a device against the license and consume one of its device slots. Reuse that same deviceId in the eventual app on this browser/device to avoid a duplicate device registration.

## Production health endpoint confirmation — 2026-12-09

- The user opened the production Worker URL directly using the Cloudflare Visit link (not the editor HTTP Preview panel). The live root endpoint returned `{"ok":true,"service":"Biz Snapshot V2 Auth","mode":"email-otp"}`.
- This confirms the active production Worker is reachable and the health route is responding. The prior 1031 `Invalid Workers Preview configuration` response came from the editor's HTTP Preview panel and is not evidence that the production Worker root is down.
- The user had earlier confirmed receipt of an OTP email after entering the actual licensed purchase email, so OTP email delivery has been observed working at least once. The later 1031 response prevented that subsequent preview-based request from reaching the Worker route.
- Continue testing OTP verification only through a real request path to the production Worker; do not rely on the editor Preview panel while it returns Error 1031. Avoid requesting repeated codes unnecessarily because OTP requests are rate-limited (3 per 15 minutes) and previous codes are invalidated when a new one is requested.

## License support helper — src/lib/license.js

- The supplied Base44 `src/lib/license.js` file contains only `SUPPORT_EMAIL = "dailypaywithjackie@gmail.com"`.
- It does not implement entitlement lookup, licence activation, licence status validation, or auth. Those remain in the Cloudflare licensing/OTP Worker and its separate LICENSES D1 binding.
- Preserve this support contact in the passwordless login and licence-blocked screens. No database migration is required for this constant.

## License helper check — src/lib/license.js

- The supplied file contains only the support-email constant `dailypaywithjackie@gmail.com`. It has no entitlement or licence validation logic.
- This means the Base44 React app's licence enforcement is elsewhere (likely LicenseGate / LicenseBlocked components and AuthGate, with the Cloudflare Worker enforcing V2 entitlements).
- Keep the support address in the OTP and licence-blocked UI. Inspect `src/components/licenses/LicenseGate.jsx` and `LicenseBlocked.jsx` next to understand the frontend licence gate and error states.

## Frontend license gate — src/components/licenses/LicenseGate.jsx

- LicenseGate waits for Base44 AuthContext to finish loading, then calls a server function `checkLicense()` on each app open before rendering any page or data.
- While checking, it shows a full-screen loading state. If `active` is false, it renders `LicenseBlocked` with the email and a retry action. If active, it renders the protected children.
- The catch path currently converts ANY checkLicense exception (including a temporary network/server outage) into `active: false` with `failed: true`, then renders LicenseBlocked. This conflates inactive entitlement with an unavailable license service. V2 should distinguish `inactive/revoked` from `network/5xx`, show an outage/retry state for transient errors, and never mislabel a paid user as unlicensed because the Worker is temporarily unavailable.
- The source of truth for the original licence check is `src/lib/license-fns.js` (server-side Base44 function), not `src/lib/license.js`. Inspect that function and LicenseBlocked before replacing the frontend gate.
- With V2, the Cloudflare Auth Worker / financial API must enforce current entitlement server-side on every protected request. The React gate is UX only; it must never be the security boundary. It may call `/auth/me` for current trusted state and show LicenseBlocked when entitlement is genuinely inactive.

## Original Base44 license server functions — src/lib/license-fns.js

### Normal user license check
- `checkLicense` runs behind `requireUser`, normalizes the signed-in email, finds a Base44 `License` record, treats only status `active` as active, and synchronizes the Base44 User.license_active flag via `syncUserAccess` when it changes.
- This is currently backed by Base44 service-role entities (`License` and `User`), not by the Cloudflare V2 `LICENSES` D1 binding. The current OTP Worker instead looks up `v2_entitlements` in `biz-snapshot-licenses`. No automatic bridge from Base44 License records to V2 entitlements has been established.

### Admin license management
- All admin functions are protected by Base44 `requireUser` plus `context.user.role === 'admin'`.
- `adminListLicenses` reads up to 200 Base44 License rows and filters the list in memory by email query.
- `adminCreateLicense` creates an active Base44 License with purchased_at=today and optional order_reference, attempts to invite the user to Base44, and sets Base44 User.license_active=true.
- `adminSetLicenseStatus` sets Base44 License status active/disabled and syncs Base44 User.license_active.
- `adminChangeLicenseEmail` checks for duplicate email, updates the Base44 License email, deactivates the old Base44 user flag and syncs the new email to the prior license status.
- `adminListWebhookLogs` returns the latest 25 Base44 WebhookLog records.

### Critical parity gaps for V2
- The current Cloudflare OTP Worker has no admin routes corresponding to list/create/disable/change-email licences or list webhook logs. Its public OTP routes only read existing V2 entitlements; the worker comment explicitly says it does not create purchase entitlements, which are created by a verified PayPal handler.
- Therefore a license manually created or disabled through the original Base44 admin UI will NOT automatically create/disable the V2 `v2_entitlements` row, revoke active seven-day sessions, or update the Worker’s entitlement state. Do not claim Base44 admin license actions control V2 access until a secure synchronization/admin API is built and tested.
- Design a trusted admin API or shared server-side entitlement service: verify the caller's session; derive role from the database; create/disable/change email on `v2_entitlements`; revoke sessions and device access on disable/email change as appropriate; audit every action; keep PayPal verified purchase creation as the only automatic purchase-entitlement source. Manual admin comp/override creation, if still required, must be a separately audited explicit admin operation.
- Do not invite Base44 users as part of the V2 OTP flow. The passwordless Worker creates the V2 app_users identity on successful OTP verification. Avoid having two user directories drift.
- `checkLicense` currently turns Base44 license absence into inactive and syncs User.license_active. In V2, the React LicenseGate should call a trusted `/auth/me`/entitlement status path; it must distinguish no-active-entitlement from Worker/network outage and never use a client-supplied `license_active` flag.
- Existing admin licence screens/routes need inspection to preserve the admin workflow; the new Worker must implement explicit RBAC and audit logging before those screens are migrated.

## Shared Base44 licence helpers — src/lib/license-shared.js

- `normalizeEmail` trims and lowercases email addresses. Use the same normalization consistently in the Cloudflare entitlement store, OTP lookup, admin operations and payment webhook.
- `today()` returns `new Date().toISOString().slice(0,10)`, i.e. the UTC calendar date. Review timezone semantics before using it for purchase dates in the South African app.
- `findLicense` filters Base44 License by email and returns the first record (limit 1). The code does not show an enforced unique-email constraint; V2 should enforce a unique normalized entitlement email and handle duplicate legacy records explicitly rather than arbitrarily selecting one.
- `syncUserAccess` queries all Base44 User records for the email and mirrors the active licence state into each User.license_active field. In V2, do not copy mutable entitlement state into client-side profiles as the authority; derive it server-side from the single entitlement source on protected requests.
- `logWebhook` writes Base44 WebhookLog records but deliberately swallows logging errors so a real purchase is not broken by audit-log failure. V2 should preserve the non-blocking payment-processing principle while also emitting durable operational logs/alerts; ensure audit events for admin grants/revokes and failed entitlement sync cannot disappear silently.
- These helpers confirm the original licence source of truth is the Base44 License entity, with User.license_active as a mirrored access flag. The new OTP Worker uses the separate LICENSES D1 `v2_entitlements` store. There is no automatic synchronization between them yet; do not assume the systems are linked.

## License-blocked user experience — src/components/LicenseBlocked.jsx

- When licence access is blocked, the Base44 app shows a full-screen themed card with lock icon, translated title/body, the user's email, a mailto support button, Retry, Sign out, language toggle and a note about device limits.
- Preserve the same UX in V2, but distinguish a confirmed inactive/revoked/no-entitlement state from temporary Worker/network/5xx outage. Only show the blocked-licence screen when the server has authoritatively confirmed entitlement is inactive. For service outages, show a retryable service-unavailable screen and do not imply the customer has lost their licence.
- Keep the support email `dailypaywithjackie@gmail.com`, language toggle, email display, retry and sign-out actions. Include a clear device-limit message when the OTP Worker rejects a device because the allowed device count has been reached.
- Logout must revoke the bearer session through the Cloudflare Worker and clear the local session token; retry should call the trusted /auth/me or licence-status endpoint, not a client-side cached flag.


## License administration route — routes/_authed/lisensies.jsx

- This is the authenticated owner-facing license management page. It reads `user.role` from AuthContext and renders the admin screen only when the role is exactly `admin`; a non-admin sees an owner-only message and a link back home.
- This role check is a UI guard only. It is useful for navigation and presentation, but it is NOT a security boundary. Every server function called by this page and its child components must independently validate the bearer session and derive the admin role from trusted server-side user data. Never trust a role value supplied by the browser.
- On mount, the page calls `adminListLicenses({ query: "" })` only for an admin. Search submits the current email query and replaces the list with `result.items`. The UI displays a loading state, an error message, an empty state, or one `LicenseCard` per returned license.
- `NewLicenseForm` is embedded above the list. When it reports a successful create through `onCreated`, the page reloads the current search query. Each `LicenseCard` similarly triggers a reload after a change. The precise create, enable/disable and email-change actions live in those child components and still need source inspection before their complete UI contract can be ported.
- `WebhookLogList` is rendered at the bottom of the page as a separate admin audit-log panel. Its data-loading function and empty/error behaviour still need inspection. The corresponding server function must be admin-only and return a safe, bounded audit history; never expose OTPs, session tokens, API secrets or other credentials in logs.
- The list is currently refreshed on initial page mount, explicit search, create and card change. This source does not show pagination, sorting controls, or a manual refresh button. The existing `adminListLicenses` implementation is capped at 200 records and filters in memory; V2 should provide server-side search and pagination rather than silently limiting the owner's view.
- The route depends on AuthContext exposing a trustworthy `user.role`. The current Cloudflare `/auth/me` response only returns user id and email, so the OTP Worker must be extended to return the database-derived role (and authoritative entitlement state) before this route can work in V2. Default new users to `user`; promote the owner's account through a trusted server-side process only.
- V2 parity requirement: retain a private owner-only page for searching entitlements, granting a manual licence where explicitly intended, changing the licensed email safely, enabling/disabling access, and reviewing audit events. Each mutation must update the single authoritative `v2_entitlements` record, apply the agreed session/device revocation policy, and write an audit event. Verified purchase webhooks remain a separate trusted entitlement-creation path.
- Status: route behaviour has been reviewed from the supplied source. The full form/card/log interaction contract is not yet reviewed, and no React admin page or Cloudflare admin endpoint has been implemented or deployed.


## License card actions — components/licenses/LicenseCard.jsx

- Each card displays the licence email, purchase date (when present), order reference (when present), and an active/closed status badge.
- The owner can toggle status through `adminSetLicenseStatus({ id, status })`: an active licence is changed to `disabled` ("Sluit toegang"), and a disabled licence is changed to `active` ("Maak oop"). The UI shows a success toast and refreshes the list after success; failures are shown inline. The button is disabled while the request is in progress.
- The owner can edit the email through `adminChangeLicenseEmail({ id, email })`. The UI uses a required email input, supports cancel/reset, shows a success toast and refreshes the list after success; failures are shown inline. The save action is disabled while the request is in progress.
- The card initialises its local email state from `license.email`. When a refreshed license prop changes without the card being remounted, the component does not explicitly synchronize that local state except when Cancel is clicked. Confirm whether the card key/list refresh remounts it or reset local email when opening/canceling edit to avoid stale email text.
- The current UI does not request confirmation before closing access, reopening access or changing the email. V2 should consider a clear confirmation step for destructive/impactful changes, especially disabling a paid customer's access or changing the sign-in address.
- Important backend semantics: disabling a licence must update the authoritative entitlement in `biz-snapshot-licenses`, prevent future OTP verification and protected API use, and apply a defined policy to existing seven-day sessions and registered devices (prefer immediate session revocation for a disabled entitlement). Email change must be unique/normalized, update the entitlement without accidentally creating a duplicate, and explicitly decide how existing sessions/devices and the customer's next OTP login are handled. These are server-side obligations; hiding or changing the card is not enforcement.
- The mutation endpoints must independently validate the Bearer session, derive `role=admin` from trusted `app_users` data, validate status to the exact allowed values, validate/normalize email, and write an audit event with actor, target entitlement, old/new values and timestamp. Never accept an admin role or owner ID from the client.
- This source confirms the front-end mutation calls and feedback only. It does not show server-side implementation details beyond the previously inspected Base44 server-function summary, nor does it show a deployed Cloudflare admin API. No V2 admin mutation has been implemented or deployed yet.


## Manual license creation form — components/licenses/NewLicenseForm.jsx

- The owner can manually create a licence by entering the customer's email address and an optional order reference. The form requires an email, sends `{ email, order_reference: reference }` to `adminCreateLicense`, and disables the submit button while the request is running.
- On success, the form displays one of two messages depending on `result.invited`: if an invite was sent, it says the licence was created and an email invitation was sent; otherwise it tells the owner to invite the customer manually under App Users. It then clears both fields and asks the parent page to refresh the list.
- On failure, the form keeps the entered values and displays the server error (or a generic creation error). It does not locally create a licence or assume the action succeeded.
- The current Base44 server function (reviewed earlier) creates an active License record with purchase date and optional order reference, attempts a Base44 user invitation, and mirrors `User.license_active=true`. This Base44 invitation behaviour must NOT be copied into the V2 OTP flow: V2 should create/update the app identity through the OTP verification path, without password-based Base44 invitations.
- V2 parity requirement: retain an owner-only manual entitlement grant for legitimate manual/offline sales or support corrections, separate from the verified PayPal webhook path. The server must normalize email (trim + lowercase), validate it, prevent duplicate normalized entitlement emails, store the optional order reference and grant source/actor, set the entitlement active, and audit the operation. The UI should explain that the customer signs in using an email OTP; no invitation or password is needed.
- The API must independently verify a live Bearer session and database-derived `admin` role. Never trust the page's role check or any client-supplied role. Repeated submissions should be idempotent or return a clear duplicate message rather than creating multiple active licences.
- The supplied form has no explicit confirmation step and no separate field for purchase date, price, currency, or payment evidence; those details are not captured by this component. Do not infer that the form validates payment—manual granting is an owner action and must be logged as such.
- Status: the create-form UI contract and current Base44 server-function behaviour have been documented. No Cloudflare admin-grant endpoint or V2 React form has been implemented or deployed.


## Webhook audit log panel — components/licenses/WebhookLogList.jsx

- The panel calls `adminListWebhookLogs()` once on mount and displays the returned items in the order provided by the server. The previously inspected Base44 server function returns the latest 25 WebhookLog records.
- Each row displays the email (or "(geen e-pos)"), a localized display of `created_date`, the action, the result, and an optional message. The section explicitly tells the owner that the list contains calls from the payment system and that the secret token is never logged.
- The component has loading, error and empty states. It does not include manual refresh, pagination, filtering, or a visible limit indicator. If the initial fetch fails, the error remains until a remount; there is no retry control on this component.
- `toLocaleString("af-ZA")` formats according to the browser's locale and local timezone; it does not explicitly force `Africa/Johannesburg`. V2 can set the timezone explicitly if consistent South African timestamps are required.
- Security requirement: the admin-only route is not sufficient protection. `adminListWebhookLogs` must independently validate the live bearer session and database-derived admin role. Return only safe audit fields and a bounded page of results; never include webhook secrets, OTP values, session tokens, authorization headers, raw payment payloads containing personal/financial data, or other credentials.
- V2 audit parity should include verified payment webhook events and manual admin entitlement grants, disables, reactivations and email changes. Each event should include a timestamp, action, outcome, normalized target email, safe reference/correlation ID, and actor (system/payment provider or authenticated admin). Record failures safely without exposing secrets. Retain the user's promise that the secret token is never logged.
- Do not assume the Base44 WebhookLog records are already available in the Cloudflare licensing database. The current OTP Worker/admin API does not yet provide this admin listing endpoint, and there is no confirmed migration or synchronization of historical Base44 WebhookLog entries.
- Status: the supplied log-panel UI has been reviewed and documented. No V2 webhook-log UI or admin endpoint has been implemented or deployed.


## Cloudflare OTP Worker review — source supplied 2026-12-09

### Existing implementation confirmed
- Passwordless email OTP only; there is no customer password verification in this Worker. OTP lifetime is 10 minutes, maximum 5 incorrect attempts, maximum 3 code requests per email per 15 minutes, and session lifetime is 7 days.
- Browser CORS allowlist includes the previously verified GitHub Pages origin and `https://bizsnapshot.base44.app`; arbitrary origins do not receive `Access-Control-Allow-Origin`.
- `requestOtp` normalizes/validates the email, checks the separate `LICENSES` D1 binding for an active row in `v2_entitlements`, and sends no code for an email without an active entitlement. Its successful response is intentionally generic to avoid revealing licence status.
- `verifyOtp` checks the active entitlement again, validates and consumes the six-digit code, creates an `app_users` row when needed, checks `is_active`, registers/reuses a device up to the entitlement device limit, and stores only a SHA-256 hash of the generated session token in `app_sessions`.
- The Worker has only these routes: GET health; POST `/auth/request-otp`; POST `/auth/verify-otp`; POST `/auth/me`; POST `/auth/logout`. It contains no admin licence routes and no webhook-log listing route.
- The Worker comment explicitly says it does not create purchase entitlements; those are expected to come from a verified PayPal payment handler. Keep that separation: a browser must never be able to create a paid entitlement by calling an unauthenticated endpoint.

### Confirmed critical gaps before admin parity
1. **No admin API exists.** There are no server routes to list, create, activate, deactivate or change the email on `v2_entitlements`, and no route to list audit/webhook logs. The original React admin UI cannot be connected until these are built.
2. **Role is absent from authentication.** The `authenticate` query selects session/user identity and `is_active`, but not `app_users.role`. The `/auth/me` response returns only user id and email. The new role migration 002 is still a draft on the integration branch and has not been applied to the production `biz-snapshot-data` D1 database. Apply and verify the schema change in staging before deploying Worker code that selects `role`.
3. **Existing sessions do not re-check entitlement.** `activeEntitlement` is used when requesting and verifying OTP, but not in `authenticate`. Therefore changing an entitlement to disabled does not currently invalidate already-issued sessions by itself. Update the authentication/authorization helper to re-check the active entitlement against the user's normalized email on every protected request; immediately revoke the user's sessions on admin disable and email change as defence in depth. Logout should still be able to revoke a valid session even if the entitlement was subsequently disabled.
4. **No admin bootstrap is defined.** New `app_users` rows are inserted without an explicit role, so they depend on the schema default. Keep all new users at `user`; promote the owner's verified account to `admin` with a one-time trusted database operation. Never accept a role from a browser request and never make every user/admin based only on matching a public email value.
5. **Email-change identity handling is not designed yet.** The admin operation must update the unique normalized entitlement email and preserve the existing `app_users.id` / ownership of financial records where possible, while revoking all sessions so the next OTP is sent to the new address. Check for an existing user with the target email and resolve conflicts safely; do not create two owner identities or orphan financial records.
6. **Audit log parity is not implemented in this Worker.** The supplied code does not write or read the Base44 `WebhookLog` entity and has no admin audit-log table/endpoint. Historical Base44 logs are not automatically present in Cloudflare. Add safe, bounded audit events for verified payment webhook results and each admin grant/status/email-change action. Never log OTPs, bearer tokens, secrets, authorization headers or raw payment payloads.
7. **Device management is incomplete in the visible routes.** OTP verification enforces the device limit and supports reactivating a previously revoked device, but this Worker exposes no owner/customer endpoint to view/remove devices. The message telling users to remove an old device therefore needs a corresponding safe device-management workflow or support procedure.
8. **Entitlement and data database separation remains important.** `DB` is the app/session database and `LICENSES` is the entitlement/device database. A D1 query cannot use a cross-database join; admin actions that must update both databases (for example entitlement email plus user email/session revocation) need carefully ordered operations, compensation/retry handling, and audit records. Do not assume a single D1 batch makes writes atomic across the two bindings.

### Required secure V2 admin design
- Add a shared `requireAdmin` server helper: validate bearer session, ensure session and user are active, derive `role=admin` from `app_users`, and confirm a current active entitlement for all app-protected operations. Admin routes must call this helper independently; a React route guard is only presentation.
- Build bounded/searchable admin endpoints matching the existing React calls: list/search entitlements; manually grant an explicitly approved active entitlement; set status to `active|disabled`; change email with uniqueness and identity preservation; list a bounded newest-first audit history.
- Manual grants must be distinguishable from verified PayPal purchases and carry the admin actor, reason/reference where supplied, timestamp, and source. They must not be exposed without an authenticated admin session.
- Disabling an entitlement should deny future OTP requests/verifications and all existing protected API access immediately; revoke associated sessions and define whether device registrations remain for later reactivation. Re-enabling should restore entitlement eligibility without creating a duplicate.
- Preserve the current generic OTP request response for non-entitled email addresses. Do not leak whether a customer has a purchase through public responses.
- Preserve the current CORS allowlist; do not use wildcard origins or add unverified origins.
- Before production changes: back up both D1 databases, apply migrations to staging, test owner/non-admin/unauthenticated cases, active/disabled/expired entitlements, session invalidation, duplicate-email conflicts, email change preserving financial ownership, device limits, admin audit entries, and rollback. No admin endpoint, role migration deployment, or Worker change was made as part of this review.

### Source and status note
- This review is based on the complete Worker source supplied in the conversation and not on a live read of Cloudflare production source or its current D1 data. The pasted Worker code itself has not been copied into the GitHub repository or deployed from GitHub.


## Live licensing D1 table schema — Cloudflare console screenshot supplied 2026-12-09

The user ran a `sqlite_master` table-definition query in the Cloudflare D1 console for `biz-snapshot-licenses`. The screenshot confirms these tables and visible definitions:

- `_cf_KV`: Cloudflare internal key/value table; do not modify as part of the app.
- `licenses`: legacy table with integer autoincrement id, unique non-null `purchase_key`, `customer_email`, unique `device_id`, and `activated_at`. Keep separate from the V2 entitlement system unless a deliberate legacy migration is planned.
- `paypal_transactions`: payment idempotency/history table with `transaction_id` primary key, non-null `customer_email`, `amount`, `currency`, and `processed_at`. Preserve it; do not use it as a substitute for entitlement status.
- `v2_devices`: V2 device registry with text primary key, foreign key `entitlement_id` referencing `v2_entitlements(id)` with ON DELETE CASCADE, non-null `device_id_hash`, `device_label`, `created_at`, `last_seen_at`, optional `revoked_at`, and unique (`entitlement_id`, `device_id_hash`).
- `v2_entitlements`: V2 source-of-truth entitlement table with text primary key, `customer_email` declared `TEXT NOT NULL COLLATE NOCASE UNIQUE`, status non-null default `active` with CHECK limited to `active` and `revoked`, `device_limit` default 3 with a positive-value CHECK, `source` default `paypal`, optional `external_order_id`, `purchased_at`, `created_at` and `updated_at`.
- `sqlite_sequence`: SQLite internal auto-increment sequence table; do not modify manually.

Implications:
- The OTP Worker already reads active rows from `v2_entitlements`, so V2 admin operations should update this table, not the legacy `licenses` table. The status value for closing access must be `revoked` (not Base44's `disabled`), and reactivation should return it to `active`.
- The unique case-insensitive customer email constraint already helps prevent duplicate entitlements. Admin email changes must still check for conflicts and handle the unique-constraint error safely.
- The V2 device table is already linked to entitlements and supports revocation timestamps. Admin disable/email-change policy should revoke sessions in the app DB and decide whether devices remain registered or are marked revoked; do not delete the entitlement and cascade-delete device history.
- The PayPal transaction table should remain the trusted purchase/idempotency record; manual admin grants should have an explicit source/audit marker and must not impersonate a verified PayPal event.
- This is a screenshot-based confirmation of the visible table definitions, not a live programmatic read of every D1 index, trigger, row, or production record. The complete source text for any definition clipped in the screenshot has not been independently checked. Do not apply schema changes or deploy from this evidence alone.


## Licensing D1 indexes and trigger — Cloudflare console screenshots supplied 2026-12-09

The user queried `sqlite_master` for indexes and triggers on `licenses`, `paypal_transactions`, `v2_entitlements`, and `v2_devices`. The screenshots visibly confirm:

- Legacy `licenses` has SQLite autoindexes `sqlite_autoindex_licenses_1` and `sqlite_autoindex_licenses_2`, consistent with its UNIQUE constraints on `purchase_key` and `device_id` from the table definition.
- `paypal_transactions` has `sqlite_autoindex_paypal_transactions_1`, consistent with `transaction_id` primary key.
- `v2_devices` has explicit index `idx_v2_devices_entitlement` on `v2_devices(entitlement_id)`, plus `sqlite_autoindex_v2_devices_1` and `sqlite_autoindex_v2_devices_2`, consistent with its primary key and UNIQUE (`entitlement_id`, `device_id_hash`) constraint.
- The screenshot shows trigger `v2_max_three_devices` on `v2_devices`, defined as a BEFORE INSERT trigger that only begins when `NEW.revoked_at IS NULL`. The visible part includes a check against `v2_entitlements`; the remaining SQL is clipped and must be fetched before relying on exact trigger behaviour.
- `v2_entitlements` has unique index `idx_v2_entitlements_order` on `external_order_id` where `external_order_id IS NOT NULL`, plus autoindexes `sqlite_autoindex_v2_entitlements_1` and `sqlite_autoindex_v2_entitlements_2`, consistent with its primary key and unique case-insensitive customer email constraints.
- No other trigger is visible in the screenshots. Because the screenshots may be scrolled and clipped, do not claim there are no other triggers; request a complete trigger-only query.

Implications:
- Device-limit enforcement is already present at the database layer for at least INSERT operations that create a non-revoked device. Do not remove or bypass `v2_max_three_devices` when adding admin APIs.
- Application-level checks in the Worker are still useful for friendly messages, but the D1 trigger remains an important race-condition safeguard. The actual trigger SQL must be read in full to confirm whether it checks entitlement activity and the exact maximum count/error behaviour.
- The unique order index means a non-null PayPal external order ID cannot be attached to multiple entitlements; preserve that idempotency protection in purchase processing and manual-grant design.
- These findings are based on visible screenshot rows only. They do not prove the absence of additional indexes/triggers or confirm every SQL body in full.


## Complete licensing D1 device-limit trigger — Cloudflare console screenshot supplied 2026-12-09

The full trigger SQL is now visible:

```sql
CREATE TRIGGER v2_max_three_devices
BEFORE INSERT ON v2_devices
WHEN NEW.revoked_at IS NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM v2_entitlements
      WHERE id = NEW.entitlement_id AND status = 'active'
    )
    THEN RAISE(ABORT, 'No active entitlement')
  END;
  SELECT CASE
    WHEN (
      SELECT COUNT(*) FROM v2_devices
      WHERE entitlement_id = NEW.entitlement_id
        AND revoked_at IS NULL
    ) >= (
      SELECT device_limit FROM v2_entitlements
      WHERE id = NEW.entitlement_id
    )
    THEN RAISE(ABORT, 'Maximum three devices reached')
  END;
END;
```

Confirmed behaviour:
- It runs BEFORE INSERT on `v2_devices`, only when the new row is active (`NEW.revoked_at IS NULL`).
- It refuses insertion if no matching active entitlement exists, with error `No active entitlement`.
- It counts all current non-revoked devices for that entitlement and refuses insertion once the count is greater than or equal to that entitlement's own `device_limit`.
- It therefore enforces the configured limit stored per entitlement, not a hard-coded constant of three, despite the trigger name and error string.
- It does not run on UPDATE. The current Worker has a path that changes an existing revoked device back to active using UPDATE; this trigger will not protect that reactivation path. Before enabling reactivation, the Worker must perform an atomic/serialized capacity check or the schema must gain an equivalent BEFORE UPDATE trigger (after checking existing constraints and safe rollback).
- It also does not run when an existing active device row is updated; the visible Worker only updates last_seen_at and device_label for already active devices.
- Do not delete this trigger or treat it as the only entitlement check. Protected sessions/API calls must independently re-check the current entitlement. The trigger protects new-device INSERTs only.
- The phrase "Maximum three devices reached" is a static message even though the limit is configurable; improve the user-facing Worker error translation to use a generic device-limit message or include the actual limit safely.


## Legacy license and payment Worker review — source supplied 2026-12-09

Source reviewed: user-supplied complete Worker code for the separate `biz-snapshot-license` service. The file uses `env.DB` and the legacy tables `licenses` and `paypal_transactions`, whose definitions match the tables visible in the user's `biz-snapshot-licenses` D1 console screenshots.

### Confirmed legacy routes and behaviour
- GET `/`: basic service health response.
- POST `/activate`: accepts customer email and raw deviceId, returns success when that email/device pair is already associated, otherwise claims one unused legacy `licenses` row for that email by setting `device_id` and `activated_at`. The conditional UPDATE checks the purchase is still unused; this protects a purchase from two concurrent device claims.
- POST `/verify`: considers a device activated if any legacy `licenses` row contains the submitted raw `device_id`. No email or authenticated user is required for the lookup.
- POST `/systeme-webhook`: parses a payload, tries several email field paths, and inserts a new legacy `licenses` row with a random purchase key if an email is found.
- POST `/paypal-ipn`: forwards the raw IPN message to PayPal's IPN verification endpoint and proceeds only when the returned status is `VERIFIED`. It then checks Completed payment status, transaction ID, buyer email, one hard-coded receiver address, and exactly USD 47.00; it checks `paypal_transactions` for an existing transaction and batches insertion of the transaction record and legacy license row.
- CORS in this legacy Worker only allows `https://dailypaywithjackie-blip.github.io`; it does not include the Base44 app origin. The V2 auth Worker has a separate allowlist and should not be confused with this legacy Worker.

### Critical gap: legacy sales do not create V2 entitlements
- This Worker writes only to legacy `licenses` and `paypal_transactions`. It does not insert into `v2_entitlements`.
- The V2 OTP Worker reads `v2_entitlements` through its `LICENSES` binding to decide if an email may request or verify an OTP. Therefore a paid sale processed only by this legacy Worker will not automatically grant V2 OTP access.
- Keep the legacy and V2 structures separate during the transition. Define one deliberate, idempotent bridge so a verified sale creates one V2 entitlement with normalized customer email, source, external order reference, purchase date and device limit. Do not rely on a browser call or the legacy `licenses` row as an OTP entitlement.
- For PayPal, use the verified PayPal transaction ID as an external order/idempotency reference in V2, preserving the unique index on non-null `external_order_id`. The V2 entitlement insert and legacy payment idempotency record need robust retry/reconciliation semantics; they may be in different worker code paths or separate D1 operations, so do not assume cross-database atomicity.
- For Systeme.io, the current source has no visible signature, shared-secret, authorization-header or token validation before creating a licence. If the endpoint is reachable, a party who knows its URL could submit an arbitrary email and create a legacy licence. Before using it to create V2 entitlements, add provider-supported webhook authentication/signature verification or a strong secret token in the request, rate limiting, payload validation, and safe idempotency. Confirm Systeme.io's available webhook security mechanism before choosing an implementation.
- The Systeme handler logs the entire received payload and then logs the buyer email and generated purchase key. This may expose personal data and unnecessary identifiers in Worker logs. Replace full-payload logging with minimal, redacted event metadata; never log secrets or raw payment payloads.
- Both legacy handlers return/log raw error strings in some failure paths. Avoid exposing raw internal exception messages to callers or logs; return generic errors and log a safe correlation ID.
- The PayPal handler hard-codes the allowed amount to exactly USD 47.00. Any valid Completed payment at a different amount or currency will be ignored. Confirm the current live checkout price(s) and intentionally support each approved product/price/currency rather than accidentally blocking later price changes. The code also hard-codes one receiver account, which must be confirmed against the actual PayPal receiving account before any change.
- PayPal verification is a positive control worth preserving: do not create an entitlement unless the provider verification says VERIFIED and the transaction meets the agreed recipient, status, amount and currency rules. Preserve transaction de-duplication. Ensure retries after a partial failure can safely complete entitlement creation without granting duplicate purchases.
- Legacy `/activate` and `/verify` operate on raw device IDs and the old one-purchase/one-device schema. They are not substitutes for the V2 entitlement/device flow, which hashes device IDs, tracks multiple devices with a configurable limit, and checks active entitlements. Do not expose the legacy activation route as the V2 login mechanism.
- The legacy Worker returns JSON errors that can include `String(error)` in `/activate` and `/systeme-webhook`; avoid reflecting implementation or database errors to the public caller.

### Migration / cutover recommendation
- Do not delete or repurpose legacy `licenses` or `paypal_transactions` during transition; the legacy frontend may still rely on them.
- Preserve the existing verified PayPal IPN flow while adding the V2 entitlement grant in a controlled, idempotent manner. For Systeme.io, do not bridge into V2 until the webhook origin is authenticated.
- Build a reconciliation report comparing verified payment transaction IDs/emails with V2 `external_order_id` / entitlement emails so missed or duplicate grants can be detected and corrected by an admin.
- Define a source mapping for `paypal`, `systeme` and `manual` grants; manual grants must be explicitly admin-authorized and audited, not represented as provider-verified payments.
- Do not deploy a modified legacy Worker or change live payment settings until the new entitlement bridge has been tested with staging data, duplicate deliveries, retries, wrong amounts, wrong receiver, incomplete payments, spoofed Systeme requests, and partial failure recovery.

### Status and unresolved facts
- Review is based on the supplied Worker source, not a live read of deployed Worker configuration, secrets, webhook settings or real transactions.
- The current live Systeme.io webhook authentication settings and any request signing support have not been inspected. The code itself contains no visible verification.
- The currently active checkout price(s) were not verified by this Worker review; the supplied PayPal code accepts USD 47 only.
- No file has been changed in Cloudflare, and no Worker code has been deployed or edited. This review was added to the V2 integration planning document only.


## Systeme.io webhook configuration screenshot and official signature documentation — 2026-12-09

### User account screenshot confirms
- The Systeme.io Settings > Webhooks page lists one webhook named `Biz Snapshot SA Sale`.
- The visible destination begins `https://biz-snapshot-license.dailypaywithjackie.workers.dev/sy...`, consistent with the legacy Worker route `/systeme-webhook` from the supplied Worker source. The full URL is truncated in the list.
- The visible subscribed event is `New sale`.
- This list screenshot does not show the edit form or the configured secret-key value; it does not establish whether a secret has been set.

### Official Systeme.io docs independently verified
- Systeme.io's webhook setup article says the webhook configuration includes a name, destination URL, secret key, active toggle and selected events. It also documents logs and retry behaviour (latest article update shown 12 June 2026): https://help.systeme.io/article/2930-how-to-use-systeme-ios-webhook-service
- Official developer docs state each webhook has an endpoint URL, secret token and event subscriptions. Requests include `X-Webhook-Signature`, described as a SHA-256 signature encoded using the configured webhook secret. The docs tell receivers to hash the normalized received JSON payload with SHA256 using the same secret and compare against this header. The request also has delivery-attempt ID/timestamp, event, event timestamp, message ID, subscription ID and schema-version headers: https://developer.systeme.io/docs/webhooks
- The official New sale example payload stores the buyer email under `customer.email`, and payment details include price plan id, type, amount and currency: https://developer.systeme.io/docs/webhooks-events-new-sale
- The supplied legacy Worker already extracts `payload.customer?.email`, so it supports the documented buyer email field. It does not inspect `X-Webhook-Signature`, preserve/normalize the raw request body for validation, or verify a Systeme event header before creating a legacy licence. This is a confirmed security gap, not a lack of platform support.
- The current Systeme.io settings screenshot alone does not prove whether the configured webhook secret field is populated. Do not ask the user to paste or reveal the secret. Inspect the edit form only to confirm whether a value exists; if it is absent or lost, rotate/set a fresh secret and store the same secret in a Cloudflare Worker secret variable.

### Security and implementation plan
- Before any new entitlement is granted from `/systeme-webhook`, validate the incoming `X-Webhook-Signature` using the secret configured on that Systeme webhook and the provider's documented payload-normalization rules. Use Web Crypto HMAC-SHA256 as specified by the provider's algorithm and compare signatures in constant time. Confirm exact encoding/canonicalization against official examples or a real test delivery before production deployment.
- Preserve raw request-body bytes/text and the provider's signature header. Do not parse and then re-stringify arbitrary JSON without following the provider's normalization procedure.
- Restrict the accepted event to the documented New sale event, validate required `customer.email`, use the message/delivery IDs for safe idempotency where supported, and record a minimal safe audit event. Verify the payload's relevant product/price plan before granting the entitlement; a generic New sale event could concern another product in the same Systeme account.
- Remove full payload logging and buyer email/purchase-key debug logging from the legacy Worker. Do not log signature values, secret material, raw webhook bodies or sensitive customer details.
- The docs also describe up to 12 webhook retries and automatic disabling of a subscription if delivery success rate drops below 80% over the last five days. Ensure the endpoint returns 2xx only after durable processing, and make entitlement creation idempotent so retries cannot grant duplicates.
- No live webhook setting was changed. No secret was read or copied. No Worker code or webhook configuration was deployed or edited as part of this review.
