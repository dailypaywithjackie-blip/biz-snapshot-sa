/**
 * Biz Snapshot V2 authentication Worker — ISOLATED MIGRATION TEST COPY
 * Passwordless email OTP authentication. No customer passwords are used.
 * Required Cloudflare bindings:
 *   DB       -> biz-snapshot-migration-test
 *   LICENSES -> the SAME biz-snapshot-migration-test D1 binding (test entitlements only)
 * Required secrets:
 *   RESEND_API_KEY
 *   AUTH_PEPPER
 *
 * This Worker deliberately does NOT create purchase entitlements.
 * Those must be created only by the verified PayPal payment handler.
 */

// Test-only: configure TEST_ALLOWED_ORIGIN to the exact Pages branch preview URL.
const TEST_ONLY = true;
const EMAIL_FROM = "Biz Snapshot SA <admin@dailypaywithjackie.com>";
const EMAIL_REPLY_TO = "admin@dailypaywithjackie.com";
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_REQUESTS_PER_15_MIN = 3;
const SESSION_DAYS = 7;

const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function corsHeaders(request, env = {}) {
  const origin = request.headers.get("Origin") || "";
  const allowed = Boolean(TEST_ONLY && env.TEST_ALLOWED_ORIGIN && origin === env.TEST_ALLOWED_ORIGIN);
  return {
    ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function validEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function randomHex(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, "0");
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

async function readJson(request) {
  const text = await request.text();
  if (!text || text.length > 8192) throw new Error("Invalid request body");
  return JSON.parse(text);
}

async function activeEntitlement(env, email) {
  return await env.LICENSES.prepare(`
    SELECT id, customer_email, device_limit
    FROM v2_entitlements
    WHERE LOWER(TRIM(customer_email)) = ? AND status = 'active'
    LIMIT 1
  `).bind(email).first();
}

async function sendOtpEmail(env, email, code) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email],
      reply_to: EMAIL_REPLY_TO,
      subject: "Your Biz Snapshot SA login code",
      text: `Your Biz Snapshot SA login code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes. If you did not request this code, you can ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;color:#26352d;max-width:520px;margin:auto;padding:24px"><h2>Biz Snapshot SA</h2><p>Use this six-digit code to sign in:</p><div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:18px 0">${code}</div><p>This code expires in ${OTP_TTL_MINUTES} minutes and can only be used once.</p><p>If you did not request this code, you can ignore this email.</p></div>`,
    }),
  });
  if (!response.ok) {
    // Do not log email addresses, OTPs, API keys, or provider response bodies.
    console.error("Resend email request failed", response.status);
    throw new Error(`Email provider rejected request (HTTP ${response.status})`);
  }
}

async function requestOtp(request, env, headers) {
  let body;
  try { body = await readJson(request); } catch { return json({ ok: false, error: "Invalid request" }, 400, headers); }
  const email = validEmail(body.email);
  if (!email) return json({ ok: false, error: "Enter a valid email address." }, 400, headers);
  if (!TEST_ONLY || !env.DB || !env.LICENSES || !env.RESEND_API_KEY || !env.AUTH_PEPPER) {
    console.error("Authentication Worker configuration is incomplete");
    return json({ ok: false, error: "Login service is not configured yet." }, 503, headers);
  }

  const entitlement = await activeEntitlement(env, email);
  // Return the same message for non-entitled emails to avoid exposing licence status.
  const generic = { ok: true, message: "If this email has an active Biz Snapshot V2 purchase, a login code will be sent." };
  if (!entitlement) return json(generic, 200, headers);

  const recent = await env.DB.prepare(`
    SELECT COUNT(*) AS total
    FROM email_otps
    WHERE LOWER(email) = ? AND created_at >= datetime('now', '-15 minutes')
  `).bind(email).first();
  if (Number(recent?.total || 0) >= OTP_MAX_REQUESTS_PER_15_MIN) {
    return json({ ok: false, error: "Too many codes requested. Please try again in 15 minutes." }, 429, headers);
  }

  const code = randomCode();
  const otpId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
  const codeHash = await sha256(`${email}:${code}:${env.AUTH_PEPPER}`);

  // Invalidate any previously unused code for this email before inserting the new one.
  await env.DB.batch([
    env.DB.prepare(`UPDATE email_otps SET consumed_at = ? WHERE LOWER(email) = ? AND consumed_at IS NULL`)
      .bind(now.toISOString(), email),
    env.DB.prepare(`INSERT INTO email_otps (id, email, code_hash, expires_at, attempts, consumed_at) VALUES (?, ?, ?, ?, 0, NULL)`)
      .bind(otpId, email, codeHash, expiresAt),
  ]);

  try {
    await sendOtpEmail(env, email, code);
  } catch (error) {
    await env.DB.prepare(`UPDATE email_otps SET consumed_at = ? WHERE id = ?`).bind(new Date().toISOString(), otpId).run();
    const detail = String(error?.message || "");
    const safeDetail = /^Email provider rejected request \(HTTP \d{3}\)$/.test(detail) ? detail : "Email delivery failed";
    return json({ ok: false, error: safeDetail }, 502, headers);
  }

  return json(generic, 200, headers);
}

async function verifyOtp(request, env, headers) {
  let body;
  try { body = await readJson(request); } catch { return json({ ok: false, error: "Invalid request" }, 400, headers); }

  const email = validEmail(body.email);
  const code = String(body.code || "").trim();
  const deviceId = String(body.deviceId || "").trim();
  const deviceLabel = String(body.deviceLabel || "Device").trim().slice(0, 120) || "Device";
  if (!email || !/^\d{6}$/.test(code) || deviceId.length < 12 || deviceId.length > 200) {
    return json({ ok: false, error: "Enter your email, six-digit code and valid device information." }, 400, headers);
  }
  if (!TEST_ONLY || !env.DB || !env.LICENSES || !env.AUTH_PEPPER) {
    console.error("Authentication Worker configuration is incomplete");
    return json({ ok: false, error: "Login service is not configured yet." }, 503, headers);
  }

  const entitlement = await activeEntitlement(env, email);
  if (!entitlement) return json({ ok: false, error: "No active Biz Snapshot V2 purchase was found for this email." }, 403, headers);

  const now = new Date().toISOString();
  const otp = await env.DB.prepare(`
    SELECT id, code_hash, attempts
    FROM email_otps
    WHERE LOWER(email) = ? AND consumed_at IS NULL AND expires_at > ?
    ORDER BY created_at DESC
    LIMIT 1
  `).bind(email, now).first();
  if (!otp) return json({ ok: false, error: "That code has expired or was already used. Request a new code." }, 400, headers);
  if (Number(otp.attempts) >= OTP_MAX_ATTEMPTS) {
    return json({ ok: false, error: "Too many incorrect attempts. Request a new code." }, 429, headers);
  }

  const submittedHash = await sha256(`${email}:${code}:${env.AUTH_PEPPER}`);
  if (!safeEqual(submittedHash, String(otp.code_hash))) {
    await env.DB.prepare(`UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?`).bind(otp.id).run();
    return json({ ok: false, error: "The code is incorrect. Please try again." }, 400, headers);
  }

  const consumed = await env.DB.prepare(`
    UPDATE email_otps SET consumed_at = ?
    WHERE id = ? AND consumed_at IS NULL AND attempts < ?
  `).bind(now, otp.id, OTP_MAX_ATTEMPTS).run();
  if (Number(consumed?.meta?.changes || 0) !== 1) {
    return json({ ok: false, error: "That code has already been used. Request a new code." }, 400, headers);
  }

  // app_users has legacy NOT NULL password columns. V2 never reads or verifies
  // these values; the marker is only to satisfy the existing schema/FKs.
  let user = await env.DB.prepare(`SELECT id, email, is_active FROM app_users WHERE LOWER(email) = ? LIMIT 1`).bind(email).first();
  if (!user) {
    const userId = crypto.randomUUID();
    await env.DB.prepare(`
      INSERT OR IGNORE INTO app_users (id, email, password_hash, password_salt, is_active)
      VALUES (?, ?, 'OTP_ONLY_NO_PASSWORD', ?, 1)
    `).bind(userId, email, randomHex(24)).run();
    user = await env.DB.prepare(`SELECT id, email, is_active FROM app_users WHERE LOWER(email) = ? LIMIT 1`).bind(email).first();
  }
  if (!user || Number(user.is_active) !== 1) {
    return json({ ok: false, error: "This account is inactive. Please contact Biz Snapshot support." }, 403, headers);
  }

  const deviceHash = await sha256(`${user.id}:${deviceId}:${env.AUTH_PEPPER}`);
  let device = await env.LICENSES.prepare(`
    SELECT id, revoked_at FROM v2_devices
    WHERE entitlement_id = ? AND device_id_hash = ? LIMIT 1
  `).bind(entitlement.id, deviceHash).first();

  try {
    if (device && !device.revoked_at) {
      // A device already registered to this purchase can continue to sign in.
      await env.LICENSES.prepare(`UPDATE v2_devices SET last_seen_at = ?, device_label = ? WHERE id = ?`)
        .bind(now, deviceLabel, device.id).run();
    } else {
      // Enforce the purchased device limit for BOTH new devices and reactivated devices.
      const activeCount = await env.LICENSES.prepare(`
        SELECT COUNT(*) AS total FROM v2_devices
        WHERE entitlement_id = ? AND revoked_at IS NULL
      `).bind(entitlement.id).first();
      const deviceLimit = Number(entitlement.device_limit || 3);
      if (Number(activeCount?.total || 0) >= deviceLimit) {
        return json({ ok: false, error: "All device slots are in use. Remove an old device before signing in here." }, 403, headers);
      }

      if (device) {
        await env.LICENSES.prepare(`
          UPDATE v2_devices SET revoked_at = NULL, device_label = ?, last_seen_at = ? WHERE id = ?
        `).bind(deviceLabel, now, device.id).run();
      } else {
        await env.LICENSES.prepare(`
          INSERT INTO v2_devices (id, entitlement_id, device_id_hash, device_label, created_at, last_seen_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).bind(crypto.randomUUID(), entitlement.id, deviceHash, deviceLabel, now, now).run();
      }
    }
  } catch (error) {
    const message = String(error?.message || error);
    if (message.includes("Maximum three devices reached") || message.includes("No active entitlement")) {
      return json({ ok: false, error: "All device slots are in use, or this purchase is inactive. Contact Biz Snapshot support." }, 403, headers);
    }
    console.error("Device registration failed", message.slice(0, 160));
    return json({ ok: false, error: "We could not register this device. Please try again." }, 500, headers);
  }

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const sessionToken = base64Url(tokenBytes);
  const tokenHash = await sha256(sessionToken);
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare(`
    INSERT INTO app_sessions (id, user_id, token_hash, device_label, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(sessionId, user.id, tokenHash, deviceLabel, expiresAt).run();

  return json({
    ok: true,
    token: sessionToken,
    expiresAt,
    user: { id: user.id, email: user.email },
    entitlement: { deviceLimit: Number(entitlement.device_limit || 3) },
  }, 200, headers);
}

async function listDevices(request, env, headers) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: "Session expired. Please sign in again." }, 401, headers);
  if (!env.LICENSES || !env.AUTH_PEPPER) {
    return json({ ok: false, error: "Device management is not configured yet." }, 503, headers);
  }

  const entitlement = await activeEntitlement(env, session.email);
  if (!entitlement) return json({ ok: false, error: "No active Biz Snapshot V2 purchase was found." }, 403, headers);

  let body = {};
  try { body = await readJson(request); } catch { /* current device marker is optional */ }
  const currentDeviceId = String(body.deviceId || "").trim();
  const currentHash = currentDeviceId
    ? await sha256(`${session.user_id}:${currentDeviceId}:${env.AUTH_PEPPER}`)
    : "";

  const result = await env.LICENSES.prepare(`
    SELECT id, device_label, created_at, last_seen_at, revoked_at, device_id_hash
    FROM v2_devices
    WHERE entitlement_id = ?
    ORDER BY last_seen_at DESC
  `).bind(entitlement.id).all();
  const devices = (result.results || []).map((row) => ({
    id: row.id,
    deviceLabel: row.device_label || "Device",
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    revokedAt: row.revoked_at,
    isCurrent: Boolean(currentHash && safeEqual(currentHash, String(row.device_id_hash || ""))),
  }));
  const activeCount = devices.filter((device) => !device.revokedAt).length;
  return json({
    ok: true,
    devices,
    activeCount,
    deviceLimit: Number(entitlement.device_limit || 3),
  }, 200, headers);
}

async function revokeDevice(request, env, headers) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: "Session expired. Please sign in again." }, 401, headers);
  if (!env.LICENSES || !env.AUTH_PEPPER) {
    return json({ ok: false, error: "Device management is not configured yet." }, 503, headers);
  }

  let body;
  try { body = await readJson(request); } catch { return json({ ok: false, error: "Invalid request." }, 400, headers); }
  const deviceRecordId = String(body.deviceRecordId || "").trim();
  const currentDeviceId = String(body.deviceId || "").trim();
  if (!deviceRecordId) return json({ ok: false, error: "Choose a device to remove." }, 400, headers);

  const entitlement = await activeEntitlement(env, session.email);
  if (!entitlement) return json({ ok: false, error: "No active Biz Snapshot V2 purchase was found." }, 403, headers);

  const target = await env.LICENSES.prepare(`
    SELECT id, device_id_hash
    FROM v2_devices
    WHERE id = ? AND entitlement_id = ? AND revoked_at IS NULL
    LIMIT 1
  `).bind(deviceRecordId, entitlement.id).first();
  if (!target) return json({ ok: false, error: "That device is no longer active. Refresh the list." }, 404, headers);

  const currentHash = currentDeviceId
    ? await sha256(`${session.user_id}:${currentDeviceId}:${env.AUTH_PEPPER}`)
    : "";
  if (currentHash && safeEqual(currentHash, String(target.device_id_hash || ""))) {
    return json({ ok: false, error: "You cannot remove the device you are currently using. Sign in on another device to remove this one." }, 400, headers);
  }

  const now = new Date().toISOString();
  await env.LICENSES.prepare(`
    UPDATE v2_devices SET revoked_at = ?
    WHERE id = ? AND entitlement_id = ? AND revoked_at IS NULL
  `).bind(now, deviceRecordId, entitlement.id).run();

  // Sessions do not yet carry a device-record foreign key. Revoke all of this
  // user's sessions after a device removal so the removed device cannot keep
  // using a previously issued bearer token. The remaining devices can sign in
  // again with the same purchase email; no purchase or business data is changed.
  await env.DB.prepare(`
    UPDATE app_sessions SET revoked_at = ?
    WHERE user_id = ? AND revoked_at IS NULL
  `).bind(now, session.user_id).run();

  return json({ ok: true, deviceRecordId, revokedAt: now, sessionsRevoked: true }, 200, headers);
}

async function authenticate(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+([A-Za-z0-9_-]{30,})$/);
  if (!match) return null;
  const tokenHash = await sha256(match[1]);
  const now = new Date().toISOString();
  return await env.DB.prepare(`
    SELECT s.id AS session_id, s.user_id, s.expires_at, u.email, u.is_active
    FROM app_sessions s
    JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.is_active = 1
    LIMIT 1
  `).bind(tokenHash, now).first();
}

async function handle(request, env) {
  const headers = corsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

  const url = new URL(request.url);
  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
    return json({ ok: true, service: "Biz Snapshot V2 Auth", mode: "email-otp" }, 200, headers);
  }
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405, headers);

  if (url.pathname === "/auth/request-otp") return await requestOtp(request, env, headers);
  if (url.pathname === "/auth/verify-otp") return await verifyOtp(request, env, headers);
  if (url.pathname === "/auth/devices/list") return await listDevices(request, env, headers);
  if (url.pathname === "/auth/devices/revoke") return await revokeDevice(request, env, headers);

  if (url.pathname === "/auth/me") {
    const session = await authenticate(request, env);
    if (!session) return json({ ok: false, error: "Session expired. Please sign in again." }, 401, headers);
    return json({ ok: true, user: { id: session.user_id, email: session.email }, expiresAt: session.expires_at }, 200, headers);
  }

  if (url.pathname === "/auth/logout") {
    const session = await authenticate(request, env);
    if (!session) return json({ ok: true }, 200, headers);
    await env.DB.prepare(`UPDATE app_sessions SET revoked_at = ? WHERE id = ?`).bind(new Date().toISOString(), session.session_id).run();
    return json({ ok: true }, 200, headers);
  }

  return json({ ok: false, error: "Not found" }, 404, headers);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      console.error("V2 Auth Worker error", String(error?.message || error).slice(0, 200));
      return json({ ok: false, error: "An unexpected server error occurred." }, 500, corsHeaders(request, env));
    }
  },
};