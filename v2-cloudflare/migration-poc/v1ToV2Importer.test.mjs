import test from "node:test";
import assert from "node:assert/strict";
import { importV1PlanToV2 } from "./v1ToV2Importer.mjs";

function memoryEntities({ failOnceIds = [] } = {}) {
  const failedOnce = new Set(failOnceIds);
  const stores = {
    Business: new Map(),
    Account: new Map(),
    Transaction: new Map(),
    AppSetting: new Map(),
  };
  const entity = name => ({
    async get(id) { return stores[name].get(id) || null; },
    async create(value) {
      if (stores[name].has(value.id)) throw new Error("duplicate id");
      if (name === "Transaction" && failedOnce.has(value.id)) {
        failedOnce.delete(value.id);
        throw new Error("Simulated D1 constraint error");
      }
      stores[name].set(value.id, structuredClone(value));
      return value;
    },
    async filter(filters = {}) {
      return [...stores[name].values()].filter(row => Object.entries(filters).every(([key, value]) => row[key] === value));
    },
  });
  return {
    stores,
    entities: Object.fromEntries(Object.keys(stores).map(name => [name, entity(name)])),
  };
}

const planFixture = () => {
  const businessId = "v1biz_test";
  const transactions = [
    { id: "t1", business_id: businessId, account_id: "a1", direction: "in", date: "2026-09-01", description: "Income one", status: "paid", amount: 1000, fees: 20, expense_type: "business" },
    { id: "t2", business_id: businessId, account_id: "a1", direction: "in", date: "2026-09-02", description: "Income two", status: "outstanding", amount: 250, fees: 0, expense_type: "business" },
    { id: "t3", business_id: businessId, account_id: "a1", direction: "out", date: "2026-09-03", description: "Business expense", status: "paid", amount: 100, fees: 0, expense_type: "business" },
    { id: "t4", business_id: businessId, account_id: "a1", direction: "out", date: "2026-09-04", description: "Personal expense", status: "paid", amount: 50, fees: 0, expense_type: "personal" },
  ];
  return {
    business: { id: businessId, name: "Jackie Toets", language: "af" },
    account: { id: "a1", business_id: businessId, name: "V1 ingevoerde rekening", opening_balance: 0 },
    transactions,
    appSettings: [{ id: "s1", business_id: businessId, setting_key: "old_month", setting_value: "{\"bankChecked\":true}" }],
    receiptsPending: [{ id: "r1", hasFileData: true }],
    summary: { transactionCount: 4, monthCheckCount: 1, receiptCount: 1, receiptsWithFileData: 1, incomeReceived: 980, outstandingIncome: 250, businessExpenses: 100, personalExpenses: 50, profit: 880 },
    safeToWriteAutomatically: false,
  };
};

test("writes a test business, account, transactions and settings, then verifies totals", async () => {
  const db = memoryEntities();
  const result = await importV1PlanToV2(planFixture(), db.entities);
  assert.equal(result.business.name, "[MIGRASIE-TOETS] Jackie Toets");
  assert.equal(result.businessCreated, true);
  assert.equal(result.transactionCreated, 4);
  assert.equal(result.transactionSkipped, 0);
  assert.deepEqual(result.totals, { incomeReceived: 980, outstandingIncome: 250, businessExpenses: 100, personalExpenses: 50 });
  assert.equal(result.verification.transactionCount, 4);
});

test("a retry skips rows already present instead of duplicating them", async () => {
  const db = memoryEntities();
  const plan = planFixture();
  await importV1PlanToV2(plan, db.entities);
  const result = await importV1PlanToV2(plan, db.entities);
  assert.equal(result.businessCreated, false);
  assert.equal(result.transactionCreated, 0);
  assert.equal(result.transactionSkipped, 4);
  assert.equal(db.stores.Transaction.size, 4);
});

test("stops if the derived business ID belongs to a different business", async () => {
  const db = memoryEntities();
  await db.entities.Business.create({ id: "v1biz_test", name: "Existing customer's real business" });
  await assert.rejects(() => importV1PlanToV2(planFixture(), db.entities), /ander naam/);
  assert.equal(db.stores.Transaction.size, 0);
});


test("continues after a failed row and resumes without duplicating existing rows", async () => {
  const db = memoryEntities({ failOnceIds: ["t2"] });
  const plan = planFixture();

  const first = await importV1PlanToV2(plan, db.entities);
  assert.equal(first.completed, false);
  assert.equal(first.verification.transactionCount, 3);
  assert.equal(first.failedTransactions.length, 1);
  assert.equal(first.failedTransactions[0].id, "t2");
  assert.equal(first.failedTransactions[0].rowNumber, 2);
  assert.equal(first.failedTransactions[0].description, "Income two");
  assert.equal(db.stores.Transaction.size, 3);

  const second = await importV1PlanToV2(plan, db.entities);
  assert.equal(second.completed, true);
  assert.equal(second.transactionCreated, 1);
  assert.equal(second.transactionSkipped, 3);
  assert.equal(second.verification.transactionCount, 4);
  assert.equal(db.stores.Transaction.size, 4);
});


test("does not send zero-value V1 rows to D1 and reports them explicitly", async () => {
  const db = memoryEntities();
  const plan = planFixture();
  plan.transactions.push({
    id: "t-zero",
    business_id: plan.business.id,
    account_id: plan.account.id,
    direction: "in",
    date: "2026-09-21",
    description: "Toets",
    status: "paid",
    amount: 0,
    fees: 0,
    expense_type: "business",
  });
  plan.summary.transactionCount = 5;

  const result = await importV1PlanToV2(plan, db.entities);

  assert.equal(result.completed, true);
  assert.equal(result.sourceTransactionCount, 5);
  assert.equal(result.verification.expectedTransactions, 4);
  assert.equal(result.verification.transactionCount, 4);
  assert.equal(result.excludedZeroAmountTransactions.length, 1);
  assert.equal(result.excludedZeroAmountTransactions[0].id, "t-zero");
  assert.equal(result.excludedZeroAmountTransactions[0].date, "2026-09-21");
  assert.equal(result.excludedZeroAmountTransactions[0].amount, 0);
  assert.equal(db.stores.Transaction.size, 4);
  assert.equal(result.totalsMatch, true);
});
