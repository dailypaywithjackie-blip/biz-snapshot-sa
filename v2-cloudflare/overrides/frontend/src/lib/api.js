// ISOLATED MIGRATION TEST ONLY.
// All service URLs must be explicitly supplied by the isolated test build.
// Deliberately no production fallbacks: a missing setting must fail closed.
const TEST_ENV = import.meta.env || {};

function requireIsolatedTestUrl(name) {
  const value = String(TEST_ENV[name] || "").trim();
  if (!value) {
    throw new Error(`Isolated migration test is not configured: ${name} is missing.`);
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Isolated migration test has an invalid URL for ${name}.`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Isolated migration test requires HTTPS for ${name}.`);
  }
  const blockedProductionHosts = new Set([
    "biz-snapshot-v2-auth.dailypaywithjackie.workers.dev",
    "biz-snapshot-v2-api.dailypaywithjackie.workers.dev",
    "biz-snapshot-v1-migration-receipts-test.dailypaywithjackie.workers.dev",
  ]);
  if (blockedProductionHosts.has(parsed.host.toLowerCase())) {
    throw new Error(`Production service URL blocked in isolated migration test: ${name}.`);
  }
  return value.replace(/\/$/, "");
}

export const AUTH_API_BASE = requireIsolatedTestUrl("VITE_MIGRATION_TEST_AUTH_API");
export const DATA_API_BASE = requireIsolatedTestUrl("VITE_MIGRATION_TEST_DATA_API");
export const RECEIPT_MIGRATION_API_BASE = requireIsolatedTestUrl("VITE_MIGRATION_TEST_RECEIPTS_API");

const TOKEN_KEY = "bizSnapshotV2.sessionToken";
const DEVICE_KEY = "bizSnapshotV2.deviceId";

export function getSessionToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setSessionToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getDeviceId() {
  let value = localStorage.getItem(DEVICE_KEY);
  if (!value) {
    value = crypto.randomUUID ? crypto.randomUUID() : `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_KEY, value);
  }
  return value;
}

async function request(base, path, { method = "GET", body, token = "", headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
  if (token) requestHeaders.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      mode: "cors",
      credentials: "omit",
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not connect to Biz Snapshot. Check your internet connection and try again.");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`The server returned an invalid response (${response.status}).`);
  }

  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export function authRequest(path, options = {}) {
  return request(AUTH_API_BASE, path, options);
}

export async function dataRequest(path, options = {}) {
  try {
    return await request(DATA_API_BASE, path, { ...options, token: options.token ?? getSessionToken() });
  } catch (error) {
    if (error?.status === 401) {
      setSessionToken("");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("biz-snapshot:session-expired"));
      }
    }
    throw error;
  }
}


export async function uploadReceiptFile({ businessId, transactionId, receiptId, file, filename }) {
  const token = getSessionToken();
  if (!token) throw new Error("Your session has expired. Please sign in again.");

  const form = new FormData();
  form.append("business_id", String(businessId || ""));
  form.append("transaction_id", String(transactionId || ""));
  form.append("receipt_id", String(receiptId || ""));
  form.append("file", file, filename || "receipt");

  let response;
  try {
    response = await fetch(RECEIPT_MIGRATION_API_BASE + "/api/receipts/import", {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: { Authorization: "Bearer " + token },
      body: form,
    });
  } catch {
    throw new Error("Could not connect to the isolated receipt test service.");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The receipt service returned an invalid response (" + response.status + ").");
  }

  if (response.status === 401) {
    setSessionToken("");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("biz-snapshot:session-expired"));
    }
  }
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error || ("Receipt upload failed (" + response.status + ")."));
    error.status = response.status;
    throw error;
  }
  return payload.data;
}


function expireReceiptSession() {
  setSessionToken("");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("biz-snapshot:session-expired"));
  }
}

export async function listReceiptFiles({ businessId }) {
  const token = getSessionToken();
  if (!token) throw new Error("Your session has expired. Please sign in again.");
  try {
    const result = await request(
      RECEIPT_MIGRATION_API_BASE,
      "/api/receipts?business_id=" + encodeURIComponent(String(businessId || "")),
      { token }
    );
    return result.data || [];
  } catch (error) {
    if (error?.status === 401) expireReceiptSession();
    throw error;
  }
}

export async function downloadReceiptFile(receiptId) {
  const token = getSessionToken();
  if (!token) throw new Error("Your session has expired. Please sign in again.");

  let response;
  try {
    response = await fetch(
      RECEIPT_MIGRATION_API_BASE + "/api/receipts/" + encodeURIComponent(String(receiptId || "")) + "/file",
      {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        headers: { Authorization: "Bearer " + token },
      }
    );
  } catch {
    throw new Error("Could not connect to the isolated receipt test service.");
  }

  if (!response.ok) {
    let message = "Receipt download failed (" + response.status + ").";
    try {
      const payload = await response.json();
      if (payload?.error) message = payload.error;
    } catch {}
    if (response.status === 401) expireReceiptSession();
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response.blob();
}
