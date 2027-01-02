import { base44 } from "@/api/base44Client";
import { writeSetting } from "@/lib/settingsStore";

// A budget is kept per month in the existing app_settings table, next to the books and never inside them:
// nothing here can change a transaction, the profit or the tax. kind is "biz" (business) or "home" (household).
// Month value: { b: { row: budget }, a: { row: actual } }. "a" is used for the household only.
const prefix = (kind) => `budget_${kind}_`;

// The household lines follow Jackie's "My Geldplan" sheet.
export const HOME_GROUPS = [
  { id: "in", type: "in", title: ["Inkomste", "Income"], total: ["Totaal inkomste", "Total income"], rows: [
    ["salary", "My salaris (wat in my rekening inkom)", "My salary (what lands in my account)"], ["drawings", "Geld uit my besigheid vir myself", "Money from my business for myself"], ["otherin", "Ander inkomste", "Other income"]] },
  { id: "house", type: "out", title: ["Huis en rekeninge", "Home and bills"], total: ["Totaal huis en rekeninge", "Total home and bills"], rows: [
    ["rent", "Huur of verband", "Rent or bond"], ["power", "Water en elektrisiteit", "Water and electricity"], ["internet", "Internet en data", "Internet and data"], ["phone", "Selfoon", "Cellphone"], ["insurance", "Versekering", "Insurance"], ["medical", "Mediese fonds", "Medical aid"], ["school", "Skool of opvoeding", "School or education"]] },
  { id: "daily", type: "out", title: ["Daaglikse uitgawes", "Daily spending"], total: ["Totaal daaglikse uitgawes", "Total daily spending"], rows: [
    ["food", "Kruideniersware", "Groceries"], ["petrol", "Vervoer of petrol", "Transport or petrol"], ["health", "Gesondheid of apteek", "Health or pharmacy"], ["care", "Persoonlike sorg", "Personal care"], ["fun", "Vermaak en uiteet", "Entertainment and eating out"], ["subs", "Persoonlike intekeninge", "Personal subscriptions"], ["otherhome", "Ander huishoudelike uitgawes", "Other household expenses"]] },
  { id: "goals", type: "goal", title: ["Skuld en spaar", "Debt and savings"], total: ["Totaal skuld en spaar", "Total debt and savings"], rows: [
    ["card", "Kredietkaart afbetaal", "Paying off credit card"], ["loans", "Lenings of ander skuld", "Loans or other debt"], ["emergency", "Noodfonds", "Emergency fund"], ["saving", "Spaar vir doelwitte", "Saving for goals"], ["tithe", "Tiende of skenkings", "Tithe or donations"]] },
];

const cents = (value) => Math.round((Number(value) || 0) * 100);
// "1 250,50", "R1250.50" and "1,250" all mean what the person meant.
export function readAmount(text) {
  let clean = String(text ?? "").replace(/[^\d.,]/g, "");
  if (/,\d{3}(?!\d)/.test(clean) && !/,\d{1,2}$/.test(clean)) clean = clean.replace(/,/g, "");
  else if (clean.includes(".") && clean.includes(",")) clean = clean.lastIndexOf(",") > clean.lastIndexOf(".") ? clean.replace(/\./g, "") : clean.replace(/,/g, "");
  const value = Number(clean.replace(",", "."));
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

// Adds months together. actual(month, row) gives the real amount; a row that is not in the groups is never counted.
export function addUp(groups, monthList, budgetOf, actualOf) {
  const out = { groups: {}, rows: {}, in: { b: 0, a: 0 }, out: { b: 0, a: 0 } };
  for (const group of groups) {
    const sum = { b: 0, a: 0 };
    for (const row of group.rows) {
      const line = { b: 0, a: 0 };
      for (const month of monthList) { line.b += cents(budgetOf(month, row.id)); line.a += cents(actualOf(month, row.id)); }
      sum.b += line.b; sum.a += line.a;
      out.rows[`${group.id}:${row.id}`] = { b: line.b / 100, a: line.a / 100 };
    }
    out.groups[group.id] = { b: sum.b / 100, a: sum.a / 100 };
    const side = group.type === "in" ? out.in : out.out;
    side.b += sum.b; side.a += sum.a;
  }
  const rand = (x) => ({ b: x.b / 100, a: x.a / 100 });
  const left = { b: (out.in.b - out.out.b) / 100, a: (out.in.a - out.out.a) / 100 };
  return { ...out, in: rand(out.in), out: rand(out.out), left };
}

// Writes for one month wait for each other, and a page that opens waits for writes still on their way.
let busy = Promise.resolve();
export async function readBudget(businessId, kind) {
  await busy.catch(() => {});
  const rows = await base44.entities.AppSetting.filter({ business_id: businessId, setting_key: { $like: `${prefix(kind)}%` } });
  const data = { months: {}, rows: [] };
  for (const row of rows) {
    const name = String(row.setting_key);
    if (!name.startsWith(prefix(kind))) continue;
    try {
      const value = JSON.parse(row.setting_value), part = name.slice(prefix(kind).length);
      if (part === "rows") data.rows = Array.isArray(value.rows) ? value.rows : [];
      else if (/^\d{4}-\d{2}$/.test(part)) data.months[part] = { b: value.b || {}, a: value.a || {} };
    } catch { /* an unreadable line is left alone */ }
  }
  return data;
}
export function writeBudget(businessId, kind, part, value) {
  const job = busy.catch(() => {}).then(() => writeSetting(businessId, `${prefix(kind)}${part}`, value));
  busy = job;
  return job;
}
