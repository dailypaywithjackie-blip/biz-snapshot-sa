// What does one job really cost, and what should it be sold for?
const num = (value) => Math.max(0, Number(value) || 0);
const WEEKS = 52 / 12;

export const TRADES = {
  nails: { af: "Naels", en: "Nails", name: ["Gel-stel", "Gel set"], items: [["Gel", "Gel"], ["Primer en top coat", "Primer and top coat"], ["Tips of vorms", "Tips or forms"], ["Vyle en handskoene", "Files and gloves"]] },
  lashes: { af: "Wimpers", en: "Lashes", name: ["Klassieke stel", "Classic set"], items: [["Wimpers", "Lashes"], ["Lash-lym", "Lash glue"], ["Eye pads en tape", "Eye pads and tape"], ["Borseltjies", "Brushes"]] },
  hair: { af: "Hare / salon", en: "Hair / salon", name: ["Kleur en sny", "Colour and cut"], items: [["Kleur", "Colour"], ["Developer", "Developer"], ["Sjampoe en behandeling", "Shampoo and treatment"]] },
  sewing: { af: "Naaldwerk / borduurwerk", en: "Sewing / embroidery", name: ["Geborduurde hemp", "Embroidered shirt"], items: [["Materiaal of kledingstuk", "Fabric or garment"], ["Garing", "Thread"], ["Borduur-rugsteun", "Embroidery backing"], ["Ritse en knope", "Zips and buttons"], ["Ontwerp van die patroon", "Design of the pattern"]] },
  mechanic: { af: "Werktuigkundige", en: "Mechanic", name: ["Diens", "Service"], items: [["Olie", "Oil"], ["Filters", "Filters"], ["Onderdele", "Parts"], ["Skoonmaakmiddels", "Cleaning products"]] },
  electrician: { af: "Elektrisiën", en: "Electrician", name: ["Kragprop insit", "Install a plug point"], items: [["Kabel", "Cable"], ["Prop of skakelaar", "Plug or switch"], ["Klein onderdele", "Small parts"]] },
  other: { af: "Iets anders", en: "Something else", name: ["", ""], items: [["", ""]] },
};

export function monthPlan(costs) {
  const fixed = (costs.fixed || []).reduce((sum, row) => sum + num(row.amount), 0);
  const hours = num(costs.weekHours) * WEEKS;
  return { fixed, hours, pay: num(costs.pay), fixedPerHour: hours ? fixed / hours : 0, payPerHour: hours ? num(costs.pay) / hours : 0 };
}
export function roundUp(price) {
  const step = price < 200 ? 5 : price < 1000 ? 10 : 50;
  return Math.ceil(Math.round((price / step) * 1e6) / 1e6) * step;
}
export function priceJob(job, plan) {
  const time = num(job.hours) + num(job.minutes) / 60;
  const materials = (job.materials || []).reduce((sum, row) => sum + num(row.cost) / Math.max(1, num(row.uses) || 1), 0);
  const travel = num(job.km) * num(job.perKm), helper = num(job.helper);
  const overhead = time * plan.fixedPerHour, pay = time * plan.payPerHour;
  const costs = materials + travel + helper + overhead, full = costs + pay;
  const fee = Math.min(50, num(job.feePct)) / 100, extra = num(job.profitPct) / 100;
  const exact = (full * (1 + extra)) / (1 - fee), suggested = roundUp(exact);
  // What is left in rand for any price: after every cost, before her own pay.
  const check = (price) => { const received = price * (1 - fee), left = received - costs; return { price, fee: price * fee, left, perHour: time ? left / time : 0, business: left - pay, verdict: left < 0 ? "loss" : received + 0.005 < full ? "low" : price + 0.005 < exact ? "ok" : "good" }; };
  const current = num(job.current);
  return { time, materials, travel, helper, overhead, pay, costs, full, exact, suggested, atSuggested: check(suggested), current: current ? check(current) : null, ready: time > 0 && full > 0 };
}

const OVERHEADS = ["Rent", "Electricity & Water", "Phone & Internet", "Marketing", "Bank Fees", "Subscriptions"];
// Average monthly running costs from her own records: the last three full months that have any expenses.
export function overheadFromBooks(transactions, today, partsOf) {
  const thisMonth = today.slice(0, 7), months = new Map();
  for (const tx of transactions) {
    const month = String(tx.date).slice(0, 7);
    if (tx.direction !== "out" || month >= thisMonth) continue;
    for (const part of partsOf(tx)) {
      if (part.classification !== "business") continue;
      const row = months.get(month) || {}; row[part.category] = (row[part.category] || 0) + part.amount; months.set(month, row);
    }
  }
  const used = [...months.keys()].sort().slice(-3);
  return { months: used, rows: OVERHEADS.map((key) => ({ key, amount: used.reduce((sum, month) => sum + (months.get(month)[key] || 0), 0) / Math.max(1, used.length) })).filter((row) => row.amount > 0) };
}
