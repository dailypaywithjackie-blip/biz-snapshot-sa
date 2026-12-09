# V2 device management — Cloudflare deployment

The V2 frontend now includes **Settings → My devices**. Customers can list their devices and revoke an old device registration without buying Biz Snapshot again.

The authenticated Worker changes are in:
`reference/auth/biz-snapshot-v2-auth-worker.js`

Raw source for copying into Cloudflare:
https://raw.githubusercontent.com/dailypaywithjackie-blip/biz-snapshot-sa/v2-feature-additions-2026-12-09/v2-cloudflare/reference/auth/biz-snapshot-v2-auth-worker.js

## Required manual deployment

Cloudflare Pages builds the frontend automatically. The Auth Worker is a separate service and is **not** automatically deployed by the Pages build.

1. Open Cloudflare → Workers & Pages → `biz-snapshot-v2-auth` → Edit code.
2. Open the raw source link above in another browser tab and copy the complete file.
3. In the Cloudflare editor, select all of `worker.js`, paste the full source, and review the start/end of the file.
4. Deploy the Worker.
5. Keep the existing Worker bindings and secrets unchanged:
   - `DB` → `biz-snapshot-data`
   - `LICENSES` → `biz-snapshot-licenses`
   - `RESEND_API_KEY`
   - `AUTH_PEPPER`

The Worker source retains email OTP authentication and the V2 purchase entitlement check. It also:
- Allows the V2 Cloudflare Pages project and its preview subdomains through CORS.
- Enforces each entitlement's stored `device_limit` for new as well as reactivated devices.
- Adds authenticated `POST /auth/devices/list` and `POST /auth/devices/revoke` endpoints.
- Restricts device listing/removal to the signed-in user's active entitlement.
- Prevents removal of the device currently being used.
- Revokes the user's active sessions after a device is removed. For security, the customer must sign in again on the device they are keeping. This prevents an old device from continuing to use a bearer session issued before it was removed.

No D1 migration is required for this implementation. It uses the existing `v2_devices`, `v2_entitlements`, and `app_sessions` tables. It changes no purchase entitlement or business data.

## Customer experience

When a customer replaces a phone or laptop:
1. Sign in on a device they still have using the original purchase email.
2. Open Settings → My devices.
3. Remove the old phone/laptop registration.
4. The customer is signed out for security; sign in again on the device they are keeping.
5. On the replacement device, open the same V2 app URL and sign in with the original purchase email. No second purchase is needed.

Current device limit remains the value stored on the customer's entitlement (currently 3 for the test purchase).
