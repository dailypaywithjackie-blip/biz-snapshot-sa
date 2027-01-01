import { classifiedAmount, transactionParts } from "@/lib/splitTransactions";
import { daysBetween } from "@/lib/tax";

const NAMES_AF = { Sales: "Verkope", Services: "Dienste", "Digital Products": "Digitale produkte", Other: "Ander", "Stock & Materials": "Voorraad en materiaal", Rent: "Huur", "Electricity & Water": "Krag en water", "Phone & Internet": "Foon en internet", Marketing: "Bemarking", "Bank Fees": "Bankfooie", Transport: "Vervoer", Equipment: "Toerusting", Subscriptions: "Intekeninge", "Supplier payment": "Verskafferfakture" };
export const categoryName = (name, en) => name === "Supplier payment" && en ? "Supplier invoices" : en ? name : NAMES_AF[name] || name;
export const FEES = "__fees__";

export const yearMonths = (year) => Array.from({ length: 12 }, (_, i) => { const m = i + 3; return m > 12 ? `${year}-${String(m - 12).padStart(2, "0")}` : `${year - 1}-${String(m).padStart(2, "0")}`; });
const cents = (value) => Math.round((Number(value) || 0) * 100);

// Money in, money out and what is left, from the business parts of each transaction only.
export function statement(transactions, months) {
  const wanted = new Set(months), inside = new Map(), outside = new Map();
  let income = 0, costs = 0;
  const add = (map, key, tx, value) => { const row = map.get(key) || { key, cents: 0, items: [] }; row.cents += value; row.items.push({ tx, amount: value / 100 }); map.set(key, row); };
  for (const tx of transactions) {
    if (!wanted.has(String(tx.date).slice(0, 7))) continue;
    for (const part of transactionParts(tx)) {
      if (part.classification !== "business") continue;
      const value = cents(part.amount), key = part.category || "Other";
      if (tx.direction === "in") { add(inside, key, tx, value); income += value; }
      else if (tx.direction === "out") { add(outside, key, tx, value); costs += value; }
    }
    if (tx.direction === "in" && Number(tx.fees) > 0 && Number(tx.amount) > 0) {
      const fee = cents(Number(tx.fees) * (classifiedAmount(tx, "business") / Number(tx.amount)));
      if (fee) { add(outside, FEES, tx, fee); costs += fee; }
    }
  }
  const list = (map) => [...map.values()].map(({ key, cents: value, items }) => ({ key, amount: value / 100, items })).sort((a, b) => b.amount - a.amount);
  return { in: list(inside), out: list(outside), income: income / 100, costs: costs / 100, profit: (income - costs) / 100 };
}

// Who owes what, grouped by how late it is. Without a due date the invoice date counts.
export const BUCKETS = ["current", "d30", "d60", "d90", "older"];
export function ageing(invoices, today) {
  const people = new Map(), totals = Object.fromEntries(BUCKETS.map((key) => [key, 0]));
  let total = 0;
  for (const item of invoices) {
    const due = String(item.due_date || item.issue_date || "").slice(0, 10);
    const late = /^\d{4}-\d{2}-\d{2}$/.test(due) ? daysBetween(due, today) : 0;
    const bucket = late <= 0 ? "current" : late <= 30 ? "d30" : late <= 60 ? "d60" : late <= 90 ? "d90" : "older";
    const person = people.get(item.who) || { who: item.who, total: 0, items: [], ...Object.fromEntries(BUCKETS.map((key) => [key, 0])) };
    const value = cents(item.remaining);
    person[bucket] += value; person.total += value; totals[bucket] += value; total += value;
    person.items.push({ ...item, due, late, bucket });
    people.set(item.who, person);
  }
  const rand = (row) => ({ ...row, total: row.total / 100, ...Object.fromEntries(BUCKETS.map((key) => [key, row[key] / 100])) });
  return { people: [...people.values()].map(rand).map((row) => ({ ...row, items: row.items.sort((a, b) => b.late - a.late) })).sort((a, b) => b.total - a.total), ...rand({ ...totals, total }), late: (total - totals.current) / 100 };
}
