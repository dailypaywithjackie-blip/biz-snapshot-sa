function sameBusiness(record, businessId) {
  return record && String(record.business_id || "") === String(businessId);
}

async function ensureRecord(entity, payload, businessId, label) {
  const existing = await entity.get(payload.id);
  if (existing) {
    if (businessId && !sameBusiness(existing, businessId)) {
      throw new Error(`${label}: hierdie ID behoort aan 'n ander besigheid. Geen rekord is oorskryf nie.`);
    }
    return { record: existing, created: false };
  }
  const record = await entity.create(payload);
  return { record, created: true };
}

function transactionFailure(tx, index, error) {
  return {
    rowNumber: index + 1,
    id: String(tx?.id || ""),
    date: String(tx?.date || ""),
    description: String(tx?.description || tx?.purpose || tx?.party || "Geen beskrywing"),
    direction: String(tx?.direction || ""),
    classification: String(tx?.expense_type || ""),
    status: String(tx?.status || ""),
    amount: Number(tx?.amount ?? tx?.gross ?? 0),
    fees: Number(tx?.fees || 0),
    reason: String(error?.message || error || "Onbekende fout"),
  };
}

export async function importV1PlanToV2(plan, entities, { onProgress = () => {} } = {}) {
  if (!plan?.business?.id || !plan?.account?.id || !Array.isArray(plan.transactions) || !Array.isArray(plan.appSettings)) {
    throw new Error("Die migrasievoorskou is onvolledig. Geen data is gestuur nie.");
  }
  if (plan.safeToWriteAutomatically !== false) {
    throw new Error("Hierdie toetsinvoer verwag 'n handmatig bevestigde migrasieplan.");
  }

  const businessPayload = {
    ...plan.business,
    name: `[MIGRASIE-TOETS] ${plan.business.name}`,
  };

  const currentBusiness = await entities.Business.get(businessPayload.id);
  let businessCreated = false;
  if (currentBusiness) {
    if (currentBusiness.name !== businessPayload.name) {
      throw new Error("Die toetsbesigheid-ID bestaan reeds met 'n ander naam. Ek het gestop om enige bestaande data te beskerm.");
    }
  } else {
    await entities.Business.create(businessPayload);
    businessCreated = true;
  }
  onProgress({ phase: "business", done: 1, total: 1, message: businessCreated ? "Toetsbesigheid geskep." : "Bestaande toetsbesigheid herken; hervat veilige toets." });

  const accountResult = await ensureRecord(entities.Account, plan.account, plan.business.id, "Bankrekening");
  onProgress({ phase: "account", done: 1, total: 1, message: "Toetsrekening is gereed." });

  let transactionCreated = 0;
  let transactionSkipped = 0;
  const failedTransactions = [];
  const zeroAmountTransactions = [];
  const importableTransactions = [];

  // V2's live D1 constraint requires amount_cents > 0. Preserve R0 rows in
  // the original V1 backup and report them explicitly; never invent R0.01.
  plan.transactions.forEach((tx, sourceIndex) => {
    const amountCents = Math.round(Number(tx?.amount || 0) * 100);
    if (amountCents <= 0) {
      zeroAmountTransactions.push({
        ...transactionFailure(tx, sourceIndex, "V2 aanvaar nie transaksies met R0,00 nie. Hierdie ry bly in die oorspronklike V1-rugsteun."),
        reason: "V2 aanvaar nie transaksies met R0,00 nie. Hierdie ry bly in die oorspronklike V1-rugsteun.",
      });
    } else {
      importableTransactions.push({ tx, sourceIndex });
    }
  });

  const batchSize = 5;

  // allSettled is deliberate: one rejected D1 row must not stop the other
  // rows in the same batch. Re-running is safe because ensureRecord skips IDs
  // already present in this test business.
  for (let offset = 0; offset < importableTransactions.length; offset += batchSize) {
    const batch = importableTransactions.slice(offset, offset + batchSize);
    const results = await Promise.allSettled(
      batch.map(item => ensureRecord(entities.Transaction, item.tx, plan.business.id, "Transaksie"))
    );

    results.forEach((result, batchIndex) => {
      const { tx, sourceIndex } = batch[batchIndex];
      if (result.status === "fulfilled") {
        if (result.value.created) transactionCreated += 1;
        else transactionSkipped += 1;
      } else {
        failedTransactions.push(transactionFailure(tx, sourceIndex, result.reason));
      }
    });

    onProgress({
      phase: "transactions",
      done: Math.min(offset + batch.length, importableTransactions.length),
      total: importableTransactions.length,
      message: `${Math.min(offset + batch.length, importableTransactions.length)} van ${importableTransactions.length} geldige transaksies nagegaan; ${failedTransactions.length} moet nog nagegaan word.`,
    });
  }

  let settingsCreated = 0;
  let settingsSkipped = 0;
  const failedSettings = [];
  for (let offset = 0; offset < plan.appSettings.length; offset += batchSize) {
    const batch = plan.appSettings.slice(offset, offset + batchSize);
    const results = await Promise.allSettled(
      batch.map(setting => ensureRecord(entities.AppSetting, setting, plan.business.id, "Instelling"))
    );
    results.forEach((result, batchIndex) => {
      const setting = batch[batchIndex];
      if (result.status === "fulfilled") {
        if (result.value.created) settingsCreated += 1;
        else settingsSkipped += 1;
      } else {
        failedSettings.push({
          settingKey: String(setting?.setting_key || ""),
          reason: String(result.reason?.message || result.reason || "Onbekende fout"),
        });
      }
    });
  }
  onProgress({ phase: "settings", done: plan.appSettings.length, total: plan.appSettings.length, message: "Besigheidsinstellings en ou maandkontroles is nagegaan." });

  const [savedBusiness, savedAccounts, savedTransactions, savedSettings] = await Promise.all([
    entities.Business.get(plan.business.id),
    entities.Account.filter({ business_id: plan.business.id }),
    entities.Transaction.filter({ business_id: plan.business.id }),
    entities.AppSetting.filter({ business_id: plan.business.id }),
  ]);

  const verification = {
    businessFound: Boolean(savedBusiness && savedBusiness.name === businessPayload.name),
    accountCount: savedAccounts.length,
    transactionCount: savedTransactions.length,
    settingsCount: savedSettings.length,
    expectedTransactions: importableTransactions.length,
    sourceTransactions: plan.transactions.length,
    excludedZeroAmountTransactions: zeroAmountTransactions.length,
    expectedSettings: plan.appSettings.length,
  };

  const totals = savedTransactions.reduce((sum, tx) => {
    if (tx.direction === "in" && tx.status === "paid") sum.incomeReceived += Math.max(0, Number(tx.amount || 0) - Number(tx.fees || 0));
    if (tx.direction === "in" && tx.status === "outstanding") sum.outstandingIncome += Number(tx.amount || 0);
    if (tx.direction === "out" && tx.expense_type === "business") sum.businessExpenses += Number(tx.amount || 0);
    if (tx.direction === "out" && tx.expense_type === "personal") sum.personalExpenses += Number(tx.amount || 0);
    return sum;
  }, { incomeReceived: 0, outstandingIncome: 0, businessExpenses: 0, personalExpenses: 0 });

  for (const key of Object.keys(totals)) totals[key] = Math.round(totals[key] * 100) / 100;
  const totalsMatch = Object.keys(totals).every(key =>
    totals[key] === Math.round(Number(plan.summary[key]) * 100) / 100
  );

  const verificationErrors = [];
  if (!verification.businessFound) verificationErrors.push("Die toetsbesigheid kon nie weer gelees word nie.");
  if (verification.accountCount < 1) verificationErrors.push("Die toetsbankrekening ontbreek.");
  if (verification.transactionCount !== importableTransactions.length) verificationErrors.push(`Slegs ${verification.transactionCount} van ${importableTransactions.length} geldige transaksies is in V2.`);
  if (verification.settingsCount < plan.appSettings.length) verificationErrors.push(`Slegs ${verification.settingsCount} van ${plan.appSettings.length} instellings is in V2.`);
  if (!failedTransactions.length && verification.transactionCount === importableTransactions.length && !totalsMatch) {
    verificationErrors.push("Die transaksies is almal geskep, maar die V1- en V2-bedrae verskil.");
  }

  const completed = verificationErrors.length === 0 && failedTransactions.length === 0 && failedSettings.length === 0;
  if (completed) onProgress({ phase: "verified", done: 1, total: 1, message: "V2-rekords en bedrae is nagegaan." });

  return {
    completed,
    sourceTransactionCount: plan.transactions.length,
    eligibleTransactionCount: importableTransactions.length,
    business: savedBusiness,
    businessCreated,
    accountCreated: accountResult.created,
    transactionCreated,
    transactionSkipped,
    settingsCreated,
    settingsSkipped,
    verification,
    totals,
    totalsMatch,
    verificationErrors,
    failedTransactions,
    failedSettings,
    excludedZeroAmountTransactions: zeroAmountTransactions,
    receiptsPending: plan.receiptsPending || [],
  };
}
