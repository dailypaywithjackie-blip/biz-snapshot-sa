import test from "node:test";
import assert from "node:assert/strict";
import { buildV2MigrationPlan, validateV1Backup } from "./v1ToV2Converter.mjs";

const fixture = {
  version: 6,
  product: "Biz Snapshot SA",
  exportedAt: "2026-12-10T09:32:21.038Z",
  business: {
    business: "Jackie Toets",
    sarsRate: 0.25,
    givingRate: 0.1,
    givingBasis: "profit",
    language: "af",
    setAside: 0,
    setAsideByFY: { "2026": 1200 },
    sarsPaidByFY: { "2026": 900 },
    givingPaidByFY: { "2026": 300 }
  },
  transactions: [
    { id: "income-1", accountId: "old-account", type: "income", date: "2026-09-18", party: "Kliënt A", purpose: "Digitale produk", category: "Digitale produkte", gross: 5500, fees: 50, status: "received" },
    { id: "income-2", accountId: "old-account", type: "income", date: "2026-09-19", party: "Kliënt B", purpose: "Uitstaande werk", category: "Dienste", gross: 1000, fees: 0, status: "outstanding" },
    { id: "expense-1", accountId: "old-account", type: "expense", date: "2026-10-27", party: "Verskaffer", purpose: "Tikwerk", category: "Kantoor", amount: 150, classification: "business", status: "paid", method: "EFT", note: "Oorspronklike nota", receiptId: "receipt-1" },
    { id: "expense-2", accountId: "old-account", type: "expense", date: "2026-10-28", party: "Persoonlik", purpose: "Huishouding", category: "Persoonlik", amount: 200, classification: "personal", status: "paid" }
  ],
  months: [{ id: "old-account_2026_8", accountId: "old-account", year: 2026, month: 8, bankChecked: true }],
  receipts: [{ id: "receipt-1", accountId: "old-account", name: "proof.jpg", type: "image/jpeg", size: 1000, blobData: "data:image/jpeg;base64,AAAA" }]
};

test("accepts a valid V1 backup", () => {
  assert.equal(validateV1Backup(fixture).valid, true);
});

test("maps V1 business, account and transactions to V2 API shapes", () => {
  const plan = buildV2MigrationPlan(fixture, { ownerId: "v2-user-jackie" });
  assert.equal(plan.business.name, "Jackie Toets");
  assert.equal(plan.business.currency, "ZAR");
  assert.equal(plan.account.business_id, plan.business.id);
  assert.equal(plan.transactions.length, 4);
  assert.equal(plan.transactions[0].direction, "in");
  assert.equal(plan.transactions[0].amount, 5500);
  assert.equal(plan.transactions[0].fees, 50);
  assert.equal(plan.transactions[0].status, "paid");
  assert.equal(plan.transactions[1].status, "outstanding");
  assert.equal(plan.transactions[2].expense_type, "business");
  assert.equal(plan.transactions[2].note.includes("V1 betaalmetode: EFT"), true);
  assert.equal(plan.transactions[3].expense_type, "personal");
});

test("preserves old reserve data and month checks as V2 app settings", () => {
  const plan = buildV2MigrationPlan(fixture, { ownerId: "v2-user-jackie" });
  assert.equal(plan.appSettings.some(item => item.setting_key === "v1_sars_paid_by_fy"), true);
  assert.equal(plan.appSettings.some(item => item.setting_key === "v1_giving_paid_by_fy"), true);
  assert.equal(plan.appSettings.some(item => item.setting_key === "v1_month_check_2026_8"), true);
});

test("calculates V1 totals without losing fees or personal expenses", () => {
  const plan = buildV2MigrationPlan(fixture, { ownerId: "v2-user-jackie" });
  assert.deepEqual(plan.summary, {
    transactionCount: 4,
    monthCheckCount: 1,
    receiptCount: 1,
    receiptsWithFileData: 1,
    incomeReceived: 5450,
    outstandingIncome: 1000,
    businessExpenses: 150,
    personalExpenses: 200,
    profit: 5300
  });
});

test("flags receipts as pending instead of pretending they were uploaded", () => {
  const plan = buildV2MigrationPlan(fixture, { ownerId: "v2-user-jackie" });
  assert.equal(plan.receiptsPending[0].hasFileData, true);
  assert.equal(plan.safeToWriteAutomatically, false);
  assert.equal(plan.warnings.some(item => item.includes("R2")), true);
});

test("keeps V1 receipt bytes in the browser plan and maps the related V2 expense", () => {
  const plan = buildV2MigrationPlan(fixture, { ownerId: "v2-user-jackie" });
  assert.equal(plan.receiptUploads.length, 1);
  assert.equal(plan.receiptUploads[0].hasFileData, true);
  assert.equal(plan.receiptUploads[0].blobData, "data:image/jpeg;base64,AAAA");
  assert.equal(plan.receiptUploads[0].transaction_id, plan.transactions[2].id);
  assert.equal(plan.receiptsPending[0].blobData, undefined);
  assert.equal(plan.receiptsPending[0].transaction_id, plan.transactions[2].id);
});

test("rejects duplicate transaction IDs", () => {
  const bad = structuredClone(fixture);
  bad.transactions[1].id = bad.transactions[0].id;
  assert.equal(validateV1Backup(bad).valid, false);
});


test("keeps IDs stable for the same owner and same backup", () => {
  const first = buildV2MigrationPlan(fixture, { ownerId: "v2-user-one" });
  const retry = buildV2MigrationPlan(fixture, { ownerId: "v2-user-one" });
  assert.equal(first.business.id, retry.business.id);
  assert.equal(first.account.id, retry.account.id);
  assert.deepEqual(first.transactions.map(row => row.id), retry.transactions.map(row => row.id));
  assert.deepEqual(first.appSettings.map(row => row.id), retry.appSettings.map(row => row.id));
  assert.deepEqual(first.receiptUploads.map(row => row.id), retry.receiptUploads.map(row => row.id));
});

test("creates separate IDs when two V2 owners upload the same V1 backup", () => {
  const first = buildV2MigrationPlan(fixture, { ownerId: "v2-user-one" });
  const second = buildV2MigrationPlan(fixture, { ownerId: "v2-user-two" });
  assert.notEqual(first.business.id, second.business.id);
  assert.notEqual(first.account.id, second.account.id);
  assert.notEqual(first.transactions[0].id, second.transactions[0].id);
  assert.notEqual(first.appSettings[0].id, second.appSettings[0].id);
  assert.notEqual(first.receiptUploads[0].id, second.receiptUploads[0].id);
});

test("refuses to build a migration plan without an authenticated V2 owner", () => {
  assert.throws(() => buildV2MigrationPlan(fixture), /V2-gebruiker/);
});
