function sameBusiness(record, businessId) {
  return record && String(record.business_id || "") === String(businessId);
}

async function ensureRecord(entity, payload, businessId, label) {
  const existing = await entity.get(payload.id);
  if (existing) {
    if (businessId && !sameBusiness(existing, businessId)) {
      throw new Error(`${label}: hierdie ID behoort aan 'n ander besigheid. Geen rekord is oorskryf nie.`);
    }
    if (!businessId && entity === undefined) {
      throw new Error("Invalid migration entity.");
    }
    return { record: existing, created: false };
  }
  const record = await entity.create(payload);
  return { record, created: true };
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
  const batchSize = 5;
  for (let offset = 0; offset < plan.transactions.length; offset += batchSize) {
    const batch = plan.transactions.slice(offset, offset + batchSize);
    const results = await Promise.all(batch.map(tx => ensureRecord(entities.Transaction, tx, plan.business.id, "Transaksie")));
    transactionCreated += results.filter(x => x.created).length;
    transactionSkipped += results.filter(x => !x.created).length;
    onProgress({
      phase: "transactions",
      done: Math.min(offset + batch.length, plan.transactions.length),
      total: plan.transactions.length,
      message: `${Math.min(offset + batch.length, plan.transactions.length)} van ${plan.transactions.length} transaksies nagegaan.`,
    });
  }

  let settingsCreated = 0;
  let settingsSkipped = 0;
  for (let offset = 0; offset < plan.appSettings.length; offset += batchSize) {
    const batch = plan.appSettings.slice(offset, offset + batchSize);
    const results = await Promise.all(batch.map(setting => ensureRecord(entities.AppSetting, setting, plan.business.id, "Instelling")));
    settingsCreated += results.filter(x => x.created).length;
    settingsSkipped += results.filter(x => !x.created).length;
  }
  onProgress({ phase: "settings", done: plan.appSettings.length, total: plan.appSettings.length, message: "Besigheidsinstellings en ou maandkontroles is bewaar." });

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
    expectedTransactions: plan.transactions.length,
    expectedSettings: plan.appSettings.length,
  };

  if (!verification.businessFound ||
      verification.accountCount < 1 ||
      verification.transactionCount !== plan.transactions.length ||
      verification.settingsCount < plan.appSettings.length) {
    throw new Error(
      `V2-verifikasie het nie deurgekom nie. Besigheid: ${verification.businessFound}; rekeninge: ${verification.accountCount}; transaksies: ${verification.transactionCount}/${plan.transactions.length}; instellings: ${verification.settingsCount}/${plan.appSettings.length}. Die toetsdata is nie van V1 verwyder nie.`
    );
  }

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

  if (!totalsMatch) {
    throw new Error("Die transaksie-aantalle is reg, maar die bedragkontrole verskil. Moenie hierdie migrasie as voltooi beskou nie.");
  }

  onProgress({ phase: "verified", done: 1, total: 1, message: "V2-rekords en bedrae is nagegaan." });

  return {
    business: savedBusiness,
    businessCreated,
    accountCreated: accountResult.created,
    transactionCreated,
    transactionSkipped,
    settingsCreated,
    settingsSkipped,
    verification,
    totals,
    receiptsPending: plan.receiptsPending || [],
  };
}
