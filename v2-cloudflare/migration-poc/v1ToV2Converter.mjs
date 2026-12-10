const asMoney = value => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
};

const clean = value => String(value ?? "").trim();
const slug = value => clean(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";

// Stable, non-security identifier so a retry can recognise the same source records.
function stableId(prefix, source) {
  let hash = 2166136261;
  for (const char of String(source)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function normaliseStatus(value) {
  const status = clean(value).toLowerCase();
  if (["ontvang", "received", "paid", "betaal"].includes(status)) return "received";
  if (["uitstaande", "outstanding"].includes(status)) return "outstanding";
  if (["onseker", "uncertain"].includes(status)) return "uncertain";
  return status;
}

function normaliseClass(value) {
  const classification = clean(value).toLowerCase();
  if (classification.includes("besigheid") || classification === "business") return "business";
  if (classification.includes("huishoud") || classification.includes("persoon") || classification === "personal") return "personal";
  if (classification.includes("sars")) return "sars";
  if (classification.includes("gee") || classification.includes("giving") || classification.includes("tithe")) return "giving";
  if (classification.includes("seker") || classification === "uncertain") return "uncertain";
  return classification || "business";
}

export function validateV1Backup(data) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { valid: false, errors: ["Die lêer bevat nie 'n geldige JSON-objek nie."], warnings };
  }
  if (!clean(data.product).toLowerCase().includes("biz snapshot")) errors.push("Dit lyk nie soos 'n Biz Snapshot V1-rugsteun nie.");
  if (!Number.isInteger(Number(data.version)) || Number(data.version) < 1 || Number(data.version) > 6) {
    errors.push("Hierdie rugsteunweergawe word nie ondersteun nie.");
  }
  if (!data.business || typeof data.business !== "object" || !clean(data.business.business)) {
    errors.push("Besigheidsbesonderhede ontbreek.");
  }
  if (!Array.isArray(data.transactions)) errors.push("Die transaksielys ontbreek of is ongeldig.");
  if (data.months != null && !Array.isArray(data.months)) errors.push("Die maandkontroles is ongeldig.");
  if (data.receipts != null && !Array.isArray(data.receipts)) errors.push("Die strokielys is ongeldig.");

  const seen = new Set();
  for (const [index, tx] of (Array.isArray(data.transactions) ? data.transactions : []).entries()) {
    const label = `Transaksie ${index + 1}`;
    if (!clean(tx?.id)) errors.push(`${label}: unieke ID ontbreek.`);
    else if (seen.has(String(tx.id))) errors.push(`${label}: dubbele transaksie-ID.`);
    else seen.add(String(tx.id));
    if (!["income", "expense"].includes(clean(tx?.type).toLowerCase())) errors.push(`${label}: onbekende transaksietipe.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean(tx?.date))) errors.push(`${label}: datum is ongeldig.`);
    const amount = tx?.type === "income" ? tx?.gross : tx?.amount;
    if (!Number.isFinite(Number(amount)) || Number(amount) < 0) errors.push(`${label}: bedrag is ongeldig.`);
    if (tx?.type === "income" && (!Number.isFinite(Number(tx?.fees ?? 0)) || Number(tx?.fees ?? 0) < 0)) {
      errors.push(`${label}: fooie is ongeldig.`);
    }
  }

  if (Array.isArray(data.receipts) && data.receipts.length) {
    warnings.push("Strokiebewyse is herken, maar V2 se veilige R2-lêeroplaai is nog nie aan die migrasie gekoppel nie. Die oorspronklike V1-rugsteun moet behou word.");
  }
  if (Array.isArray(data.months) && data.months.length) {
    warnings.push("Maandkontroles sal as V2 App Settings bewaar word; die huidige V2-skerm wys nog nie hierdie ou bankkontrole-statusse nie.");
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function buildV2MigrationPlan(data, { ownerId } = {}) {
  const authenticatedOwnerId = clean(ownerId);
  if (!authenticatedOwnerId) {
    throw new Error("'n Geldige, geverifieerde V2-gebruiker is nodig voordat die rugsteun beplan kan word.");
  }
  const validation = validateV1Backup(data);
  if (!validation.valid) {
    const error = new Error("Die V1-rugsteun kan nie veilig omgeskakel word nie.");
    error.validation = validation;
    throw error;
  }

  const businessName = clean(data.business.business);
  const firstSourceId =
    data.transactions?.find(tx => tx?.accountId)?.accountId ||
    data.months?.find(month => month?.accountId)?.accountId ||
    data.receipts?.find(receipt => receipt?.accountId)?.accountId ||
    `${businessName}:${data.exportedAt || "legacy"}`;
  // Namespace every deterministic ID by the authenticated V2 owner. Never trust an owner ID from the uploaded backup.
  const ownerNamespace = stableId("owner", authenticatedOwnerId);
  const sourceKey = `${ownerNamespace}:${String(firstSourceId)}`;
  const businessId = stableId("v1biz", sourceKey);
  const accountId = stableId("v1acct", sourceKey);
  const language = data.business.language === "en" ? "en" : "af";

  const business = {
    id: businessId,
    name: businessName,
    business_type: "sole_proprietor",
    currency: "ZAR",
    financial_year_start_month: 3,
    is_active: 1,
    sars_reserve_rate: Number(data.business.sarsRate ?? 0.25),
    giving_rate: Number(data.business.givingRate ?? 0.10),
    giving_basis: data.business.givingBasis === "income" ? "income" : "profit",
    language,
  };

  // V1 did not manage bank accounts. A single migration account preserves the
  // single-ledger model without inventing an opening balance.
  const account = {
    id: accountId,
    business_id: businessId,
    name: language === "en" ? "V1 imported account" : "V1 ingevoerde rekening",
    bank_name: "V1 data migration",
    type: "bank",
    opening_balance: 0,
    is_active: 1,
  };

  const transactions = data.transactions.map((tx, index) => {
    const income = tx.type === "income";
    const oldStatus = normaliseStatus(tx.status);
    const status = income
      ? oldStatus === "received" ? "paid" : oldStatus
      : oldStatus === "uncertain" ? "uncertain" : "paid";
    const classification = income ? "business" : normaliseClass(tx.classification);
    const amount = asMoney(income ? tx.gross : tx.amount);
    const noteParts = [clean(tx.note)];
    if (tx.method) noteParts.push(`V1 betaalmetode: ${clean(tx.method)}`);
    if (tx.receiptId) noteParts.push(`V1 strokie-verwysing: ${clean(tx.receiptId)}`);

    return {
      id: stableId("v1tx", `${sourceKey}:${tx.id || index}`),
      business_id: businessId,
      account_id: accountId,
      direction: income ? "in" : "out",
      date: clean(tx.date),
      description: clean(tx.purpose) || clean(tx.party) || (income ? "V1 ingevoerde inkomste" : "V1 ingevoerde uitgawe"),
      party: clean(tx.party),
      category: clean(tx.category) || "Ander",
      amount,
      fees: income ? asMoney(tx.fees) : 0,
      expense_type: classification,
      status,
      currency: "ZAR",
      source: "v1_migration",
      import_key: `v1:${sourceKey}:${tx.id || index}`,
      note: noteParts.filter(Boolean).join("\\n"),
    };
  });

  const appSettings = [];
  const addSetting = (key, value) => {
    appSettings.push({
      id: stableId("v1set", `${sourceKey}:${key}`),
      business_id: businessId,
      setting_key: key,
      setting_value: JSON.stringify(value ?? {}),
    });
  };

  addSetting("v1_migration_source", {
    sourceKey,
    sourceVersion: Number(data.version),
    exportedAt: data.exportedAt || null,
  });
  addSetting("v1_set_aside_by_fy", data.business.setAsideByFY || {});
  addSetting("v1_sars_paid_by_fy", data.business.sarsPaidByFY || data.business.setAsideByFY || {});
  addSetting("v1_giving_paid_by_fy", data.business.givingPaidByFY || {});
  if (Number.isFinite(Number(data.business.setAside))) addSetting("v1_set_aside_current", { amount: asMoney(data.business.setAside) });

  for (const month of data.months || []) {
    const year = Number(month.year);
    const monthNumber = Number(month.month);
    if (!Number.isInteger(year) || !Number.isInteger(monthNumber)) continue;
    addSetting(`v1_month_check_${year}_${monthNumber}`, {
      year,
      month: monthNumber,
      bankChecked: Boolean(month.bankChecked),
    });
  }

  const receiptUploads = (data.receipts || []).map((receipt, index) => {
    const sourceReceiptId = String(receipt.id || index);
    const sourceTransaction = (data.transactions || []).find(tx =>
      String(tx?.receiptId || "") === String(receipt.id || "")
    );
    const sourceAmount = sourceTransaction
      ? Number(sourceTransaction.type === "income" ? sourceTransaction.gross : sourceTransaction.amount)
      : 0;
    const linkedTransactionId = sourceTransaction && sourceAmount > 0
      ? stableId("v1tx", sourceKey + ":" + sourceTransaction.id)
      : null;
    return {
      id: stableId("v1receipt", sourceKey + ":" + sourceReceiptId),
      name: clean(receipt.name) || ("V1 receipt " + String(index + 1)),
      type: clean(receipt.type) || "application/octet-stream",
      size: Number(receipt.size || 0),
      hasFileData: typeof receipt.blobData === "string" && receipt.blobData.startsWith("data:"),
      transaction_id: linkedTransactionId,
      // blobData stays in this browser-only plan. It is sent only to the
      // isolated receipt test Worker after the user clicks Upload receipts.
      blobData: typeof receipt.blobData === "string" ? receipt.blobData : "",
    };
  });
  const receiptsPending = receiptUploads.map(({ blobData, ...receipt }) => receipt);

  const incomeReceived = transactions
    .filter(tx => tx.direction === "in" && tx.status === "paid")
    .reduce((sum, tx) => sum + Math.max(0, tx.amount - tx.fees), 0);
  const outstandingIncome = transactions
    .filter(tx => tx.direction === "in" && tx.status === "outstanding")
    .reduce((sum, tx) => sum + tx.amount, 0);
  const businessExpenses = transactions
    .filter(tx => tx.direction === "out" && tx.expense_type === "business")
    .reduce((sum, tx) => sum + tx.amount, 0);
  const personalExpenses = transactions
    .filter(tx => tx.direction === "out" && tx.expense_type === "personal")
    .reduce((sum, tx) => sum + tx.amount, 0);

  return {
    validation,
    business,
    account,
    transactions,
    appSettings,
    receiptUploads,
    receiptsPending,
    summary: {
      transactionCount: transactions.length,
      monthCheckCount: (data.months || []).length,
      receiptCount: receiptsPending.length,
      receiptsWithFileData: receiptsPending.filter(receipt => receipt.hasFileData).length,
      incomeReceived: asMoney(incomeReceived),
      outstandingIncome: asMoney(outstandingIncome),
      businessExpenses: asMoney(businessExpenses),
      personalExpenses: asMoney(personalExpenses),
      profit: asMoney(incomeReceived - businessExpenses),
    },
    warnings: validation.warnings,
    safeToWriteAutomatically: false,
  };
}
