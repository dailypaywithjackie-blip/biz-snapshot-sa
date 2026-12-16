
/**
 * Biz Snapshot SA V2 Data API
 * Compatible with the existing biz-snapshot-data schema plus migration 0003.
 * Separate from the existing V1 licence Worker and V2 OTP Auth Worker.
 * Required binding: DB -> biz-snapshot-data
 */

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://dailypaywithjackie-blip.github.io",
  "http://localhost:5173",
  "https://7b41a81c.biz-snapshot-sa-v2.pages.dev",
"https://v2-feature-additions-2026-12.biz-snapshot-sa-v2.pages.dev"
]);

const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

function corsHeaders(request, env = {}) {
  const origin = request.headers.get("Origin");

  const configured = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);

  const allowed = new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...configured,
  ]);

  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };

  if (!origin || allowed.has(origin)) {
    headers["Access-Control-Allow-Origin"] =
      origin ||
      configured[0] ||
      "https://dailypaywithjackie-blip.github.io";
  }

  return headers;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(value)
  );

  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function authenticate(request, env) {
  const match = String(
    request.headers.get("Authorization") || ""
  ).match(/^Bearer\s+([A-Za-z0-9_-]{30,})$/);

  if (!match) return null;

  const tokenHash = await sha256(match[1]);
  const now = new Date().toISOString();

  return env.DB.prepare(`
    SELECT
      s.id AS session_id,
      s.user_id,
      s.expires_at,
      u.email
    FROM app_sessions s
    JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = ?
      AND s.revoked_at IS NULL
      AND s.expires_at > ?
      AND u.is_active = 1
    LIMIT 1
  `).bind(tokenHash, now).first();
}

async function readJson(request) {
  const text = await request.text();

  if (!text || text.length > 1_000_000) {
    throw new Error("Invalid request body");
  }

  return JSON.parse(text);
}

/**
 * Actual existing D1 table and column names.
 */
const ENTITY = {
  Business: {
    table: "businesses",
    fields: [
      "id",
      "name",
      "business_type",
      "currency",
      "financial_year_start_month",
      "is_active",
      "sars_reserve_rate",
      "giving_rate",
      "giving_basis",
      "language",
    ],
    business: false,
  },

  Account: {
    table: "bank_accounts",
    fields: [
      "id",
      "business_id",
      "account_name",
      "bank_name",
      "account_type",
      "opening_balance_cents",
      "is_active",
    ],
    business: true,
  },

  Transaction: {
    table: "transactions",
    fields: [
      "id",
      "business_id",
      "bank_account_id",
      "transaction_date",
      "description",
      "transaction_type",
      "category",
      "amount_cents",
      "is_business",
      "transfer_reference",
      "source",
      "currency",
      "party",
      "fees_cents",
      "status",
      "classification",
      "source_fingerprint",
      "note",
    ],
    business: true,
  },

  Customer: {
    table: "customers",
    fields: [
      "id",
      "business_id",
      "name",
      "email",
      "phone",
      "notes",
    ],
    business: true,
  },

  Invoice: {
    table: "customer_invoices",
    fields: [
      "id",
      "business_id",
      "customer_id",
      "customer_name",
      "invoice_number",
      "issue_date",
      "due_date",
      "description",
      "subtotal_cents",
      "tax_cents",
      "total_cents",
      "amount_paid_cents",
      "status",
      "is_draft",
      "notes",
      "items_json",
      "vat_rate",
      "payment_methods_json",
    ],
    business: true,
  },

  Payment: {
    table: "customer_invoice_payments",
    fields: [
      "id",
      "business_id",
      "invoice_id",
      "transaction_id",
      "payment_date",
      "amount_cents",
      "method",
      "reference",
    ],
    business: true,
  },

  Supplier: {
    table: "suppliers",
    fields: [
      "id",
      "business_id",
      "name",
      "email",
      "phone",
      "notes",
    ],
    business: true,
  },

  SupplierBill: {
    table: "supplier_bills",
    fields: [
      "id",
      "business_id",
      "supplier_id",
      "bill_number",
      "issue_date",
      "due_date",
      "description",
      "subtotal_cents",
      "tax_cents",
      "total_cents",
      "status",
      "notes",
      "items_json",
      "vat_rate",
      "payment_methods_json",
    ],
    business: true,
  },

  SupplierBillPayment: {
    table: "supplier_bill_payments",
    fields: [
      "id",
      "business_id",
      "bill_id",
      "transaction_id",
      "paid_date",
      "amount_cents",
      "method",
      "reference",
    ],
    business: true,
  },

  ReservePayment: {
    table: "reserve_payments",
    fields: [
      "id",
      "business_id",
      "reserve_type",
      "payment_date",
      "amount_cents",
      "note",
      "entry_type",
    ],
    business: true,
  },

  AppSetting: {
    table: "app_settings",
    fields: [
      "id",
      "business_id",
      "setting_key",
      "setting_value",
    ],
    business: true,
  },

  TaxYear: {
    table: "tax_years",
    fields: [
      "id",
      "label",
      "start_date",
      "end_date",
      "is_current",
      "last_updated",
    ],
    business: false,
  },

  TaxBracket: {
    table: "tax_brackets",
    fields: [
      "id",
      "tax_year_id",
      "lower_bound_cents",
      "upper_bound_cents",
      "base_tax_cents",
      "marginal_rate",
    ],
    business: false,
  },
};

/**
 * Frontend property names -> actual D1 column names.
 */
const API_TO_DB = {
  Business: {},

  Account: {
    name: "account_name",
    type: "account_type",
    opening_balance: "opening_balance_cents",
  },

  Transaction: {
    account_id: "bank_account_id",
    direction: "transaction_type",
    date: "transaction_date",
    amount: "amount_cents",
    gross: "amount_cents",
    fees: "fees_cents",
    expense_type: "classification",
    import_key: "source_fingerprint",
    transfer_pair_id: "transfer_reference",
  },

  Customer: {},

  Invoice: {
    number: "invoice_number",
    subtotal: "subtotal_cents",
    vat_amount: "tax_cents",
    total: "total_cents",
    amount_paid: "amount_paid_cents",
    items: "items_json",
    payment_methods: "payment_methods_json",
  },

  Payment: {
    date: "payment_date",
    amount: "amount_cents",
  },

  Supplier: {},

  SupplierBill: {
    number: "bill_number",
    subtotal: "subtotal_cents",
    vat_amount: "tax_cents",
    total: "total_cents",
    items: "items_json",
    payment_methods: "payment_methods_json",
  },

  SupplierBillPayment: {
    date: "paid_date",
    amount: "amount_cents",
  },

  ReservePayment: {
    date: "payment_date",
    amount: "amount_cents",
  },

  AppSetting: {},
  TaxYear: {},
  TaxBracket: {},
};

const MONEY_FIELDS = {
  Account: ["opening_balance"],
  Transaction: ["amount", "gross", "fees"],
  Invoice: ["subtotal", "vat_amount", "total", "amount_paid"],
  Payment: ["amount"],
  SupplierBill: ["subtotal", "vat_amount", "total"],
  SupplierBillPayment: ["amount"],
  ReservePayment: ["amount"],
};

const UPDATED_AT_ENTITIES = new Set([
  "Business",
  "Account",
  "Transaction",
  "Customer",
  "Invoice",
  "Supplier",
  "SupplierBill",
  "AppSetting",
]);

function toCents(value) {
  return Math.round((Number(value) || 0) * 100);
}

function fromCents(value) {
  return Number(value || 0) / 100;
}

function toDbDirection(value) {
  if (value === "in") return "income";
  if (value === "out") return "expense";
  return value;
}

function toApiDirection(value) {
  if (value === "income") return "in";
  if (value === "expense") return "out";
  return value;
}

function safeJson(value, fallback) {
  try {
    return JSON.parse(value || "");
  } catch {
    return fallback;
  }
}

function mapInput(entity, input = {}) {
  const config = ENTITY[entity];

  if (!config) {
    throw new Error("Unsupported entity");
  }

  const aliases = API_TO_DB[entity] || {};
  const out = {};

  for (const [key, raw] of Object.entries(input)) {
    const column = aliases[key] || key;

    if (!config.fields.includes(column)) continue;

    let value = raw;

    if (MONEY_FIELDS[entity]?.includes(key)) {
      value = toCents(raw);
    }

    if (entity === "Transaction" && key === "direction") {
      value = toDbDirection(raw);
    }

    if (entity === "Transaction" && key === "expense_type") {
      value = String(raw || "business");
      out.is_business = value === "personal" ? 0 : 1;
    }

    if (entity === "Transaction" && key === "transfer_pair_id") {
      value = raw || "";
    }

    if (
      (entity === "Invoice" || entity === "SupplierBill") &&
      ["items", "payment_methods"].includes(key)
    ) {
      value = JSON.stringify(raw || []);
    }

    if (entity === "Invoice" && key === "status") {
      if (raw === "draft") {
        out.is_draft = 1;
        value = "unpaid";
      } else {
        out.is_draft = 0;

        if (raw === "sent") value = "unpaid";
        if (raw === "partially_paid") value = "part_paid";
      }
    }

    if (
      entity === "SupplierBill" &&
      key === "status" &&
      raw === "partially_paid"
    ) {
      value = "part_paid";
    }

    if (
      ["Account", "Transaction", "Payment", "SupplierBillPayment"].includes(entity) &&
      value === "" &&
      ["bank_account_id", "transaction_id"].includes(column)
    ) {
      value = null;
    }

    out[column] = value;
  }

  return out;
}

function mapRow(entity, row) {
  if (!row) return row;

  const out = { ...row };

  if (entity === "Account") {
    out.name = row.account_name;
    out.type = row.account_type || "bank";
    out.opening_balance = fromCents(row.opening_balance_cents);
  }

  if (entity === "Transaction") {
    out.direction = toApiDirection(row.transaction_type);
    out.date = row.transaction_date;
    out.amount = fromCents(row.amount_cents);
    out.gross = out.amount;
    out.fees = fromCents(row.fees_cents);
    out.account_id = row.bank_account_id;

    out.expense_type =
      row.classification ||
      (Number(row.is_business) === 0 ? "personal" : "business");

    out.import_key = row.source_fingerprint;
    out.transfer_pair_id = row.transfer_reference;
  }

  if (entity === "Invoice" || entity === "SupplierBill") {
    out.number =
      entity === "Invoice" ? row.invoice_number : row.bill_number;

    out.subtotal = fromCents(row.subtotal_cents);
    out.vat_amount = fromCents(row.tax_cents);
    out.total = fromCents(row.total_cents);

    out.items = safeJson(row.items_json, []);
    out.payment_methods = safeJson(row.payment_methods_json, ["eft"]);

    if (entity === "Invoice") {
      out.amount_paid = fromCents(row.amount_paid_cents);

      out.status =
        Number(row.is_draft) === 1
          ? "draft"
          : row.status === "unpaid"
            ? "sent"
            : row.status === "part_paid"
              ? "partially_paid"
              : row.status;
    } else if (row.status === "part_paid") {
      out.status = "partially_paid";
    }
  }

  if (
    entity === "Payment" ||
    entity === "SupplierBillPayment" ||
    entity === "ReservePayment"
  ) {
    out.date = row.payment_date || row.paid_date;
    out.amount = fromCents(row.amount_cents);
  }
  if (entity === "ReservePayment") out.entry_type = row.entry_type || "payment";

  return out;
}

function filterColumn(entity, key) {
  if (entity === "Invoice" && key === "status") {
    return "status";
  }

  const alias = API_TO_DB[entity]?.[key] || key;

  return ENTITY[entity].fields.includes(alias) ? alias : null;
}

function buildWhere(entity, filters, ownerId) {
  const clauses = ["owner_id = ?"];
  const values = [ownerId];

  for (const [key, raw] of Object.entries(filters || {})) {
    const column = filterColumn(entity, key);

    if (!column) continue;

    const condition =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? raw
        : { $eq: raw };

    for (const [operator, value] of Object.entries(condition)) {
      if (operator === "$in" && Array.isArray(value)) {
        if (!value.length) {
          clauses.push("1 = 0");
        } else {
          clauses.push(
            `${column} IN (${value.map(() => "?").join(",")})`
          );

          values.push(
            ...value.map(item =>
              entity === "Transaction" && key === "direction"
                ? toDbDirection(item)
                : item
            )
          );
        }
      } else if (
        ["$eq", "$gte", "$gt", "$lte", "$lt", "$like"].includes(operator)
      ) {
        const sqlOperator = {
          $eq: "=",
          $gte: ">=",
          $gt: ">",
          $lte: "<=",
          $lt: "<",
          $like: "LIKE",
        }[operator];

        let normalized = value;

        if (entity === "Transaction" && key === "direction") {
          normalized = toDbDirection(value);
        }

        if (entity === "Invoice" && key === "status") {
          if (value === "draft") {
            clauses.push("is_draft = 1");
            continue;
          }

          clauses.push("is_draft = 0");

          if (value === "sent") normalized = "unpaid";
          if (value === "partially_paid") normalized = "part_paid";
        }

        clauses.push(`${column} ${sqlOperator} ?`);
        values.push(normalized);
      }
    }
  }

  return {
    sql: clauses.join(" AND "),
    values,
  };
}

async function checkBusiness(env, ownerId, businessId) {
  if (!businessId) return true;

  const row = await env.DB.prepare(`
    SELECT id
    FROM businesses
    WHERE id = ?
      AND owner_id = ?
      AND is_active = 1
    LIMIT 1
  `).bind(businessId, ownerId).first();

  return Boolean(row);
}

async function ownsRelatedRecord(
  env,
  table,
  id,
  ownerId,
  businessId = null
) {
  if (!id) return true;

  const sql = businessId
    ? `SELECT id FROM ${table}
       WHERE id = ? AND owner_id = ? AND business_id = ?
       LIMIT 1`
    : `SELECT id FROM ${table}
       WHERE id = ? AND owner_id = ?
       LIMIT 1`;

  const bindings = businessId
    ? [id, ownerId, businessId]
    : [id, ownerId];

  return Boolean(
    await env.DB.prepare(sql).bind(...bindings).first()
  );
}

async function validateRelations(env, ownerId, entity, data) {
  const businessId = data.business_id || null;
  const checks = [];

  if (entity === "Transaction") {
    checks.push([
      "bank_accounts",
      data.bank_account_id,
      businessId,
    ]);
  }

  if (entity === "Invoice") {
    checks.push([
      "customers",
      data.customer_id,
      businessId,
    ]);
  }

  if (entity === "Payment") {
    checks.push([
      "customer_invoices",
      data.invoice_id,
      businessId,
    ]);

    checks.push([
      "transactions",
      data.transaction_id,
      businessId,
    ]);
  }

  if (entity === "SupplierBill") {
    checks.push([
      "suppliers",
      data.supplier_id,
      businessId,
    ]);
  }

  if (entity === "SupplierBillPayment") {
    checks.push([
      "supplier_bills",
      data.bill_id,
      businessId,
    ]);

    checks.push([
      "transactions",
      data.transaction_id,
      businessId,
    ]);
  }

  if (entity === "TaxBracket") {
    checks.push([
      "tax_years",
      data.tax_year_id,
      null,
    ]);
  }

  for (const [table, id, relationBusinessId] of checks) {
    if (
      !(await ownsRelatedRecord(
        env,
        table,
        id,
        ownerId,
        relationBusinessId
      ))
    ) {
      throw new Error("Related record not found");
    }
  }
}

const SORT_COLUMNS = {
  Business: ["name", "created_at", "updated_at"],
  Account: ["account_name", "created_at", "updated_at"],
  Transaction: ["transaction_date", "created_at", "updated_at"],
  Customer: ["name", "created_at", "updated_at"],
  Invoice: ["issue_date", "due_date", "invoice_number", "created_at", "updated_at"],
  Payment: ["payment_date", "created_at"],
  Supplier: ["name", "created_at", "updated_at"],
  SupplierBill: ["issue_date", "due_date", "bill_number", "created_at", "updated_at"],
  SupplierBillPayment: ["paid_date", "created_at"],
  ReservePayment: ["payment_date", "created_at"],
  AppSetting: ["setting_key", "updated_at"],
  TaxYear: ["start_date", "end_date", "label", "created_at"],
  TaxBracket: ["lower_bound_cents", "created_at"],
};

async function listEntity(env, session, entity, url) {
  const config = ENTITY[entity];

  const filters = safeJson(
    url.searchParams.get("filter"),
    {}
  );

  const { sql, values } = buildWhere(
    entity,
    filters,
    session.user_id
  );

  const rawSort = String(
    url.searchParams.get("sort") || "created_at"
  );

  const descending = rawSort.startsWith("-");
  const requestedSort = rawSort.replace(/^-/, "");

  const mappedSort =
    API_TO_DB[entity]?.[requestedSort] || requestedSort;

  const allowedSorts = SORT_COLUMNS[entity] || ["created_at"];

  const sort = allowedSorts.includes(mappedSort)
    ? mappedSort
    : allowedSorts[0];

  const direction = descending ? "DESC" : "ASC";

  const limit = Math.min(
    Math.max(Number(url.searchParams.get("limit") || 500), 1),
    1000
  );
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset") || 0)));

  const result = await env.DB.prepare(`
    SELECT *
    FROM ${config.table}
    WHERE ${sql}
    ORDER BY ${sort} ${direction}, id ASC
    LIMIT ? OFFSET ?
  `).bind(...values, limit, offset).all();

  return (result.results || []).map(row =>
    mapRow(entity, row)
  );
}

async function createEntity(env, session, entity, input) {
  const config = ENTITY[entity];

  if (
    config.business &&
    (
      !input.business_id ||
      !(await checkBusiness(
        env,
        session.user_id,
        input.business_id
      ))
    )
  ) {
    throw new Error("Business not found");
  }

  const data = mapInput(entity, input);

  data.id = String(data.id || crypto.randomUUID());
  data.owner_id = session.user_id;

  if (entity === "Business") {
    data.business_type ??= "sole_proprietor";
    data.financial_year_start_month ??= 3;
    data.currency ??= "ZAR";
    data.is_active ??= 1;
    data.language ??= "af";
    data.sars_reserve_rate ??= 0.25;
    data.giving_rate ??= 0.10;
    data.giving_basis ??= "profit";
  }

  if (entity === "Account") {
    data.account_type ??= "bank";
    data.opening_balance_cents ??= 0;
    data.account_name ??= "Hoofrekening";
    data.is_active ??= 1;
  }

  if (entity === "Transaction") {
    data.transaction_type ??= "expense";
    data.amount_cents ??= 0;
    data.currency ??= "ZAR";
    data.is_business ??=
      data.classification === "personal" ? 0 : 1;
    data.classification ??= "business";
    data.fees_cents ??= 0;
    data.status ??= "paid";
    data.source ??= "manual";
  }

  if (entity === "Invoice" || entity === "SupplierBill") {
    data.items_json ??= "[]";
    data.payment_methods_json ??= '["eft"]';
    data.subtotal_cents ??= 0;
    data.tax_cents ??= 0;
    data.total_cents ??= 0;
  }

  if (entity === "Invoice") {
    data.is_draft ??= 0;
    data.status ??= "unpaid";
  }

  await validateRelations(
    env,
    session.user_id,
    entity,
    data
  );

  const columns = Object.keys(data).filter(
    key => config.fields.includes(key) || key === "owner_id"
  );

  const placeholders = columns.map(() => "?").join(",");

  await env.DB.prepare(`
    INSERT INTO ${config.table}
    (${columns.join(",")})
    VALUES (${placeholders})
  `).bind(...columns.map(key => data[key])).run();

  const saved = await env.DB.prepare(`
    SELECT *
    FROM ${config.table}
    WHERE id = ?
      AND owner_id = ?
    LIMIT 1
  `).bind(data.id, session.user_id).first();

  return mapRow(entity, saved);
}

async function updateEntity(env, session, entity, id, input) {
  const config = ENTITY[entity];

  const existing = await env.DB.prepare(`
    SELECT *
    FROM ${config.table}
    WHERE id = ?
      AND owner_id = ?
    LIMIT 1
  `).bind(id, session.user_id).first();

  if (!existing) {
    throw new Error("Record not found");
  }

  const data = mapInput(entity, input);

  delete data.id;
  delete data.owner_id;

  const merged = {
    ...existing,
    ...data,
  };

  if (
    config.business &&
    (
      !merged.business_id ||
      !(await checkBusiness(
        env,
        session.user_id,
        merged.business_id
      ))
    )
  ) {
    throw new Error("Business not found");
  }

  await validateRelations(
    env,
    session.user_id,
    entity,
    merged
  );

  if (Object.keys(data).length) {
    const columns = Object.keys(data);

    const updatedAt = UPDATED_AT_ENTITIES.has(entity)
      ? ", updated_at = CURRENT_TIMESTAMP"
      : entity === "TaxYear"
        ? ", last_updated = CURRENT_TIMESTAMP"
        : "";

    await env.DB.prepare(`
      UPDATE ${config.table}
      SET ${columns.map(key => `${key} = ?`).join(",")}
      ${updatedAt}
      WHERE id = ?
        AND owner_id = ?
    `).bind(
      ...columns.map(key => data[key]),
      id,
      session.user_id
    ).run();
  }

  const saved = await env.DB.prepare(`
    SELECT *
    FROM ${config.table}
    WHERE id = ?
      AND owner_id = ?
    LIMIT 1
  `).bind(id, session.user_id).first();

  if (!saved) {
    throw new Error("Record not found");
  }

  return mapRow(entity, saved);
}

async function deleteEntity(env, session, entity, id) {
  const result = await env.DB.prepare(`
    DELETE FROM ${ENTITY[entity].table}
    WHERE id = ?
      AND owner_id = ?
  `).bind(id, session.user_id).run();

  return {
    deleted: Number(result.meta?.changes || 0) > 0,
  };
}


const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
const RECEIPT_TYPES = new Set(["image/jpeg","image/png","image/webp","application/pdf"]);
function cleanFileName(value){return String(value||"receipt").replace(/[^a-zA-Z0-9._-]+/g,"-").slice(0,100)||"receipt";}
async function handleReceiptRoutes(request,env,session,url,headers){
 if(!url.pathname.startsWith("/api/receipts")) return null;
 if(!env.RECEIPTS) return json({ok:false,error:"Secure receipt storage is not configured yet."},503,headers);
 const parts=url.pathname.split("/").filter(Boolean);
 if(request.method==="POST" && parts.length===2){
  const form=await request.formData();
  const file=form.get("file"), businessId=String(form.get("business_id")||""), transactionId=String(form.get("transaction_id")||"");
  if(!(file instanceof File)) return json({ok:false,error:"Choose a receipt file."},400,headers);
  if(!RECEIPT_TYPES.has(file.type)) return json({ok:false,error:"Only JPG, PNG, WEBP or PDF receipts are allowed."},415,headers);
  if(file.size<1||file.size>RECEIPT_MAX_BYTES) return json({ok:false,error:"Receipt must be 10 MB or smaller."},413,headers);
  if(!(await checkBusiness(env,session.user_id,businessId))) return json({ok:false,error:"Business not found."},404,headers);
  const tx=await env.DB.prepare("SELECT id FROM transactions WHERE id=? AND business_id=? AND owner_id=? LIMIT 1").bind(transactionId,businessId,session.user_id).first();
  if(!tx) return json({ok:false,error:"Transaction not found."},404,headers);
  const id=crypto.randomUUID(), key=`${session.user_id}/${businessId}/${transactionId}/${id}`;
  await env.RECEIPTS.put(key,file.stream(),{httpMetadata:{contentType:file.type},customMetadata:{ownerId:session.user_id,businessId,transactionId}});
  try{
   await env.DB.prepare("INSERT INTO receipt_files (id,owner_id,business_id,transaction_id,object_key,file_name,mime_type,size_bytes) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id,session.user_id,businessId,transactionId,key,cleanFileName(file.name),file.type,file.size).run();
  }catch(error){await env.RECEIPTS.delete(key);throw error;}
  return json({ok:true,data:{id,transaction_id:transactionId,file_name:cleanFileName(file.name),mime_type:file.type,size_bytes:file.size}},201,headers);
 }
 if(request.method==="GET" && parts.length===2){
  const businessId=url.searchParams.get("business_id"), from=url.searchParams.get("from"), to=url.searchParams.get("to");
  if(!businessId||!(await checkBusiness(env,session.user_id,businessId))) return json({ok:false,error:"Business not found."},404,headers);
  const rows=await env.DB.prepare("SELECT id,transaction_id,file_name,mime_type,size_bytes,created_at,object_key FROM receipt_files WHERE owner_id=? AND business_id=? ORDER BY created_at")
   .bind(session.user_id,businessId).all();
  const ids=(rows.results||[]).map(r=>r.transaction_id).filter(Boolean);
  if(!ids.length) return json({ok:true,data:[]},200,headers);
  const txRows=await env.DB.prepare("SELECT id,transaction_date FROM transactions WHERE owner_id=? AND business_id=?").bind(session.user_id,businessId).all();
  const dates=new Map((txRows.results||[]).map(r=>[r.id,r.transaction_date]));
  const data=[];
  for(const row of rows.results||[]){
   const date=dates.get(row.transaction_id)||"";
   if(from&&date<from) continue;if(to&&date>to) continue;
   data.push({id:row.id,transaction_id:row.transaction_id,date,file_name:row.file_name,mime_type:row.mime_type,size_bytes:row.size_bytes,download_url:`/api/receipts/${encodeURIComponent(row.id)}/download`});
  }
  return json({ok:true,data},200,headers);
 }
 if(parts.length===4 && parts[3]==="details" && (request.method==="GET" || request.method==="PUT")){
  const receiptId=decodeURIComponent(parts[2]);
  const receipt=await env.DB.prepare("SELECT id,business_id FROM receipt_files WHERE id=? AND owner_id=? LIMIT 1").bind(receiptId,session.user_id).first();
  if(!receipt) return json({ok:false,error:"Receipt not found."},404,headers);
  if(request.method==="GET"){
   const row=await env.DB.prepare("SELECT supplier,receipt_date,items_json,subtotal_cents,vat_cents,total_cents,allocations_json,ocr_text,reviewed_at,updated_at FROM receipt_details WHERE receipt_id=? AND owner_id=?").bind(receiptId,session.user_id).first();
   if(!row) return json({ok:true,data:null},200,headers);
   let items=[],allocations=[];
   try{items=JSON.parse(row.items_json||"[]");}catch{}
   try{allocations=JSON.parse(row.allocations_json||"[]");}catch{}
   return json({ok:true,data:{...row,items,allocations}},200,headers);
  }
  const body=await request.json();
  const supplier=String(body.supplier||"").slice(0,200), receiptDate=String(body.receipt_date||"").slice(0,10);
  const items=Array.isArray(body.items)?body.items.slice(0,100):[];
  const allocations=Array.isArray(body.allocations)?body.allocations.slice(0,30):[];
  const subtotal=Math.max(0,Math.round(Number(body.subtotal_cents)||0));
  const vat=Math.max(0,Math.round(Number(body.vat_cents)||0));
  const total=Math.max(0,Math.round(Number(body.total_cents)||0));
  if(!total) return json({ok:false,error:"Receipt total must be greater than zero."},400,headers);
  if(!allocations.length || allocations.some(x=>!String(x.category||"").trim() || !(Number(x.amount_cents)>0)) || allocations.reduce((sum,x)=>sum+Math.round(Number(x.amount_cents)||0),0)!==total){
   return json({ok:false,error:"Receipt allocations must add up exactly to the receipt total."},400,headers);
  }
  await env.DB.prepare(`INSERT INTO receipt_details (receipt_id,owner_id,business_id,supplier,receipt_date,items_json,subtotal_cents,vat_cents,total_cents,allocations_json,ocr_text,reviewed_at,updated_at)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
   ON CONFLICT(receipt_id) DO UPDATE SET supplier=excluded.supplier,receipt_date=excluded.receipt_date,items_json=excluded.items_json,subtotal_cents=excluded.subtotal_cents,vat_cents=excluded.vat_cents,total_cents=excluded.total_cents,allocations_json=excluded.allocations_json,ocr_text=excluded.ocr_text,reviewed_at=excluded.reviewed_at,updated_at=CURRENT_TIMESTAMP`)
   .bind(receiptId,session.user_id,receipt.business_id,supplier,receiptDate,JSON.stringify(items),subtotal,vat,total,JSON.stringify(allocations),String(body.ocr_text||"").slice(0,20000),new Date().toISOString()).run();
  return json({ok:true,data:{receipt_id:receiptId,reviewed:true}},200,headers);
 }
 if(request.method==="GET" && parts.length===4 && parts[3]==="download"){
  const row=await env.DB.prepare("SELECT * FROM receipt_files WHERE id=? AND owner_id=? LIMIT 1").bind(decodeURIComponent(parts[2]),session.user_id).first();
  if(!row) return json({ok:false,error:"Receipt not found."},404,headers);
  const object=await env.RECEIPTS.get(row.object_key);
  if(!object) return json({ok:false,error:"Receipt file is missing from storage."},404,headers);
  const outHeaders=new Headers(headers);outHeaders.set("Content-Type",row.mime_type);outHeaders.set("Content-Length",String(row.size_bytes));outHeaders.set("Content-Disposition",`attachment; filename="${cleanFileName(row.file_name)}"`);outHeaders.set("Cache-Control","private, no-store");
  return new Response(object.body,{status:200,headers:outHeaders});
 }
 return json({ok:false,error:"Receipt route not found."},404,headers);
}

async function handle(request, env) {
  const headers = corsHeaders(request, env);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers,
    });
  }

  const url = new URL(request.url);

  if (
    request.method === "GET" &&
    (url.pathname === "/" || url.pathname === "/health")
  ) {
    return json({
      ok: true,
      service: "Biz Snapshot V2 Data API",
    }, 200, headers);
  }
if (
  request.method === "GET" &&
  url.pathname === "/health-db"
) {
  try {
    await env.DB.prepare("SELECT 1 AS ok").first();

    return json({
      ok: true,
      service: "Biz Snapshot V2 Data API",
      database: "connected"
    }, 200, headers);

  } catch (error) {
    console.error("D1 health check failed", error);

    return json({
      ok: false,
      database: "unavailable"
    }, 503, headers);
  }
}
  if (!url.pathname.startsWith("/api/")) {
    return json({
      ok: false,
      error: "Not found",
    }, 404, headers);
  }

  const session = await authenticate(request, env);
  if (!session) {
    return json({ok:false,error:"Session expired. Please sign in again."},401,headers);
  }
  const receiptResponse=await handleReceiptRoutes(request,env,session,url,headers);
  if(receiptResponse) return receiptResponse;


  if (!session) {
    return json({
      ok: false,
      error: "Session expired. Please sign in again.",
    }, 401, headers);
  }

  const parts = url.pathname.split("/").filter(Boolean);
  const entity = decodeURIComponent(parts[1] || "");

  if (!ENTITY[entity]) {
    return json({
      ok: false,
      error: "Unsupported entity",
    }, 404, headers);
  }

  try {
    if (request.method === "GET" && !parts[2]) {
      return json({
        ok: true,
        data: await listEntity(env, session, entity, url),
      }, 200, headers);
    }

    if (request.method === "POST" && !parts[2]) {
      return json({
        ok: true,
        data: await createEntity(
          env,
          session,
          entity,
          await readJson(request)
        ),
      }, 201, headers);
    }

    if (
      ["PATCH", "PUT"].includes(request.method) &&
      parts[2]
    ) {
      return json({
        ok: true,
        data: await updateEntity(
          env,
          session,
          entity,
          decodeURIComponent(parts[2]),
          await readJson(request)
        ),
      }, 200, headers);
    }

    if (request.method === "DELETE" && parts[2]) {
      return json({
        ok: true,
        data: await deleteEntity(
          env,
          session,
          entity,
          decodeURIComponent(parts[2])
        ),
      }, 200, headers);
    }

    return json({
      ok: false,
      error: "Method not allowed",
    }, 405, headers);

  } catch (error) {
    console.error(
      "V2 data API request failed",
      String(error?.message || error).slice(0, 180)
    );

    const status =
      String(error?.message || "") === "Record not found"
        ? 404
        : 400;

    return json({
      ok: false,
      error: status === 404
        ? "Record not found"
        : "The record could not be saved. Check the details and try again.",
    }, status, headers);
  }
}

export default {
  async fetch(request, env) {
    try {
      if (!env.DB) {
        return json({
          ok: false,
          error: "D1 binding DB is missing",
        }, 503, corsHeaders(request, env));
      }

      return await handle(request, env);

    } catch (error) {
      console.error(
        "V2 data Worker error",
        String(error?.message || error).slice(0, 180)
      );

      return json({
        ok: false,
        error: "Unexpected data service error",
      }, 500, corsHeaders(request, env));
    }
  },
};