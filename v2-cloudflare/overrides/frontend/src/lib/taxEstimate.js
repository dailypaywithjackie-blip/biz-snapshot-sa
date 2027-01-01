import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import { calculateTax, daysBetween, inTaxYear, projectProfit, provisionalDates, TAX_TABLES, taxYearOf, taxYearRange } from "@/lib/tax";

export function yearEstimate({ form, year, today, transactions }) {
  const rows = transactions.filter((tx) => inTaxYear(tx.date, year));
  const { income, fees } = businessIncomeAndFees(rows);
  const profit = income - fees - expenseTotals(rows).business;
  const firstDate = rows.map((tx) => String(tx.date || "").slice(0, 10)).filter(Boolean).sort()[0];
  const typed = String(form.expectedProfit ?? "").trim() !== "";
  const yearProfit = today > taxYearRange(year).to ? profit : typed ? Number(form.expectedProfit) || 0 : projectProfit({ profit, firstDate, today, year }).value;
  return { profit, yearProfit, result: calculateTax({ ...form, year, profit: yearProfit }) };
}

// The next IRP6 payment and whether the savings pot covers it.
export function nextPayment({ form, today, transactions, balance }) {
  const year = taxYearOf(today);
  if (!TAX_TABLES[year]) return null;
  const dates = provisionalDates(year);
  const which = today <= dates.first ? "first" : "second";
  const date = dates[which];
  const { result } = yearEstimate({ form, year, today, transactions });
  const due = Math.max(0, which === "first" ? result.first - (Number(form.firstPaid) || 0) : result.second - (Number(form.secondPaid) || 0));
  const short = Math.max(0, due - balance);
  const [y1, m1] = today.split("-").map(Number), [y2, m2] = date.split("-").map(Number);
  const months = Math.max(1, (y2 - y1) * 12 + m2 - m1 + 1);
  return { year, which, date, days: daysBetween(today, date), due, balance, short, months, perMonth: short / months, askFirst: which === "second" && !(Number(form.firstPaid) > 0) && result.first > 0 };
}
