/**
 * Biz Snapshot V1 -> V2 migration receipt test service.
 *
 * Deploy this as a NEW Worker, separate from biz-snapshot-v2-api.
 * Required bindings:
 *   DB            -> biz-snapshot-migration-test D1 database ONLY
 *   TEST_RECEIPTS -> a NEW, private R2 bucket used only for migration testing
 *
 * This Worker accepts browser requests only from the fixed migration Pages
 * branch preview and only for businesses named [MIGRASIE-TOETS] ...
 */
const TEST_ONLY = true;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const encoder = new TextEncoder();

function corsHeaders(request, env = {}) {
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Expose-Headers": "Content-Disposition, Content-Length",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (TEST_ONLY && env.TEST_ALLOWED_ORIGIN && origin === env.TEST_ALLOWED_ORIGIN) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

function serviceError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function authenticate(request, env) {
  const match = String(request.headers.get("Authorization") || "")
    .match(/^Bearer\s+([A-Za-z0-9_-]{30,})$/);
  if (!match) return null;

  const tokenHash = await sha256(match[1]);
  const now = new Date().toISOString();
  return env.DB.prepare(
    "SELECT s.id AS session_id, s.user_id, s.expires_at, u.email " +
    "FROM app_sessions s JOIN app_users u ON u.id = s.user_id " +
    "WHERE s.token_hash = ? AND s.revoked_at IS NULL " +
    "AND s.expires_at > ? AND u.is_active = 1 LIMIT 1"
  ).bind(tokenHash, now).first();
}

function safeFilename(value) {
  const lastPart = String(value || "receipt").split(/[\\/]/).pop() || "receipt";
  const safe = lastPart
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .slice(0, 180);
  return safe || "receipt";
}

function safeSegment(value) {
  return String(value || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120);
}

async function requireTestBusiness(env, ownerId, businessId, transactionId) {
  if (!businessId) throw serviceError("The test business is required.", 400);
  const business = await env.DB.prepare(
    "SELECT id, name FROM businesses WHERE id = ? AND owner_id = ? AND is_active = 1 LIMIT 1"
  ).bind(businessId, ownerId).first();

  if (!business || !String(business.name || "").startsWith("[MIGRASIE-TOETS]")) {
    throw serviceError("Receipt migration is restricted to [MIGRASIE-TOETS] businesses.", 403);
  }

  if (transactionId) {
    const transaction = await env.DB.prepare(
      "SELECT id FROM transactions WHERE id = ? AND owner_id = ? AND business_id = ? " +
      "AND transaction_type = 'expense' LIMIT 1"
    ).bind(transactionId, ownerId, businessId).first();
    if (!transaction) throw serviceError("The linked test expense was not found.", 404);
  }
  return business;
}

function normaliseMime(file) {
  const mime = String(file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();
  const isSafeImage = mime.startsWith("image/") && mime !== "image/svg+xml";
  if (!isSafeImage && mime !== "application/pdf" && mime !== "application/octet-stream") {
    throw serviceError("Only receipt images and PDF files can be uploaded.", 415);
  }
  return mime || "application/octet-stream";
}

async function importReceipt(request, env, session) {
  if (!env.TEST_RECEIPTS) {
    throw serviceError("The private TEST_RECEIPTS R2 binding is not configured yet.", 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    throw serviceError("The receipt upload form could not be read.", 400);
  }

  const businessId = String(form.get("business_id") || "");
  const transactionId = String(form.get("transaction_id") || "") || null;
  const receiptId = String(form.get("receipt_id") || "");
  const file = form.get("file");

  if (!/^[A-Za-z0-9_-]{1,120}$/.test(receiptId)) {
    throw serviceError("The migration receipt ID is invalid.", 400);
  }
  if (!file || typeof file.stream !== "function" || typeof file.size !== "number") {
    throw serviceError("The receipt file is missing.", 400);
  }
  if (file.size < 1 || file.size > MAX_FILE_BYTES) {
    throw serviceError("Each receipt must be between 1 byte and 15 MB.", 413);
  }

  await requireTestBusiness(env, session.user_id, businessId, transactionId);
  const filename = safeFilename(file.name);
  const mimeType = normaliseMime(file);
  const existing = await env.DB.prepare(
    "SELECT id, business_id, transaction_id, object_key, file_name, mime_type, size_bytes " +
    "FROM receipt_files WHERE id = ? AND owner_id = ? LIMIT 1"
  ).bind(receiptId, session.user_id).first();

  if (existing && existing.business_id !== businessId) {
    throw serviceError("This receipt ID is already used by another business.", 409);
  }
  if (existing && (existing.transaction_id || null) !== transactionId) {
    throw serviceError("This receipt is already linked to a different transaction.", 409);
  }

  const objectKey = existing?.object_key ||
    ("migration-test/" + safeSegment(session.user_id) + "/" +
      safeSegment(businessId) + "/" + receiptId);

  const currentObject = await env.TEST_RECEIPTS.head(objectKey);
  if (currentObject) {
    if (Number(currentObject.size) !== Number(file.size)) {
      throw serviceError("A receipt with this migration ID already exists with a different file size.", 409);
    }
    // Recover safely if a previous attempt stored the R2 object but failed
    // before the D1 metadata insert completed.
    if (!existing) {
      await env.DB.prepare(
        "INSERT INTO receipt_files (id, owner_id, business_id, transaction_id, object_key, file_name, mime_type, size_bytes) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(receiptId, session.user_id, businessId, transactionId, objectKey, filename, mimeType, file.size).run();
    }
    return json({
      ok: true,
      data: {
        id: receiptId,
        file_name: existing?.file_name || filename,
        mime_type: existing?.mime_type || mimeType,
        size_bytes: Number(currentObject.size),
        transaction_id: transactionId,
        alreadyUploaded: true,
      },
    }, 200, corsHeaders(request, env));
  }

  await env.TEST_RECEIPTS.put(objectKey, file.stream(), {
    httpMetadata: {
      contentType: mimeType,
      cacheControl: "private, no-store",
    },
    customMetadata: {
      migrationReceiptId: receiptId,
      businessId: safeSegment(businessId),
    },
  });

  try {
    if (existing) {
      await env.DB.prepare(
        "UPDATE receipt_files SET object_key = ?, file_name = ?, mime_type = ?, size_bytes = ? " +
        "WHERE id = ? AND owner_id = ? AND business_id = ?"
      ).bind(objectKey, filename, mimeType, file.size, receiptId, session.user_id, businessId).run();
    } else {
      await env.DB.prepare(
        "INSERT INTO receipt_files (id, owner_id, business_id, transaction_id, object_key, file_name, mime_type, size_bytes) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(receiptId, session.user_id, businessId, transactionId, objectKey, filename, mimeType, file.size).run();
    }
  } catch (error) {
    if (!existing) {
      try { await env.TEST_RECEIPTS.delete(objectKey); } catch {}
    }
    throw error;
  }

  return json({
    ok: true,
    data: {
      id: receiptId,
      file_name: filename,
      mime_type: mimeType,
      size_bytes: file.size,
      transaction_id: transactionId,
      alreadyUploaded: false,
    },
  }, 201, corsHeaders(request, env));
}

async function listReceipts(request, env, session, url) {
  const businessId = String(url.searchParams.get("business_id") || "");
  await requireTestBusiness(env, session.user_id, businessId, null);
  const result = await env.DB.prepare(
    "SELECT rf.id, rf.file_name, rf.mime_type, rf.size_bytes, rf.transaction_id, rf.created_at, " +
    "t.transaction_date, t.description AS transaction_description, " +
    "t.amount_cents / 100.0 AS transaction_amount, t.transaction_type " +
    "FROM receipt_files rf " +
    "LEFT JOIN transactions t ON t.id = rf.transaction_id " +
    "AND t.owner_id = rf.owner_id AND t.business_id = rf.business_id " +
    "WHERE rf.owner_id = ? AND rf.business_id = ? ORDER BY rf.created_at, rf.id"
  ).bind(session.user_id, businessId).all();
  return json({ ok: true, data: result.results || [] }, 200, corsHeaders(request, env));
}

async function downloadReceipt(request, env, session, url) {
  if (!env.TEST_RECEIPTS) {
    throw serviceError("The private TEST_RECEIPTS R2 binding is not configured yet.", 503);
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length !== 4 || parts[3] !== "file") {
    throw serviceError("Receipt route not found.", 404);
  }
  const receiptId = decodeURIComponent(parts[2]);
  const record = await env.DB.prepare(
    "SELECT id, business_id, object_key, file_name, mime_type " +
    "FROM receipt_files WHERE id = ? AND owner_id = ? LIMIT 1"
  ).bind(receiptId, session.user_id).first();

  if (!record) throw serviceError("Receipt not found.", 404);
  await requireTestBusiness(env, session.user_id, record.business_id, null);
  const object = await env.TEST_RECEIPTS.get(record.object_key);
  if (!object) throw serviceError("Receipt file is not present in test storage.", 404);

  const filename = safeFilename(record.file_name);
  const asciiFilename = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encodedFilename = encodeURIComponent(filename).replace(/['()*]/g, character =>
    "%" + character.charCodeAt(0).toString(16).toUpperCase()
  );
  return new Response(object.body, {
    status: 200,
    headers: {
      ...corsHeaders(request, env),
      "Content-Type": record.mime_type || "application/octet-stream",
      "Content-Length": String(object.size),
      "Content-Disposition": "attachment; filename=\"" + asciiFilename + "\"; filename*=UTF-8''" + encodedFilename,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function handle(request, env) {
  const headers = corsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

  const url = new URL(request.url);
  if (url.pathname === "/health" || url.pathname === "/") {
    return json({
      ok: true,
      service: "Biz Snapshot migration receipt test service",
      database: Boolean(env.DB),
      privateReceiptBucket: Boolean(env.TEST_RECEIPTS),
    }, 200, headers);
  }

  if (!TEST_ONLY || !env.TEST_ALLOWED_ORIGIN || request.headers.get("Origin") !== env.TEST_ALLOWED_ORIGIN) {
    return json({ ok: false, error: "This service is only available to the migration test preview." }, 403, headers);
  }
  if (!env.DB) return json({ ok: false, error: "D1 binding DB is missing." }, 503, headers);

  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: "Session expired. Please sign in again." }, 401, headers);

  try {
    if (request.method === "POST" && url.pathname === "/api/receipts/import") {
      return await importReceipt(request, env, session);
    }
    if (request.method === "GET" && url.pathname === "/api/receipts") {
      return await listReceipts(request, env, session, url);
    }
    if (request.method === "GET" && url.pathname.startsWith("/api/receipts/")) {
      return await downloadReceipt(request, env, session, url);
    }
    return json({ ok: false, error: "Route not found." }, 404, headers);
  } catch (error) {
    console.error("Migration receipt request failed", String(error?.message || error).slice(0, 180));
    return json({
      ok: false,
      error: String(error?.message || "Receipt request failed.").slice(0, 220),
    }, error?.status || 400, headers);
  }
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env || {});
    } catch (error) {
      console.error("Migration receipt Worker error", String(error?.message || error).slice(0, 180));
      return json({ ok: false, error: "Unexpected receipt service error." }, 500, corsHeaders(request, env));
    }
  },
};
