import { canonicalCategory } from "@/lib/words";
import { transactionParts } from "@/lib/splitTransactions";

// Money in is business income, a salary, or personal money / a transfer. Only business counts as profit.
// A salary is stored as "personal" with the category "Salary", so the database needs no change.
export const SALARY = "Salary";
export const PERSONAL_IN = "Personal / transfer";

export const incomeKinds = (en) => [
  ["business", en ? "Business income" : "Besigheidsinkomste"],
  ["salary", en ? "Salary (from my job)" : "Salaris (van my werk)"],
  ["personal", en ? "Personal money or own transfer" : "Persoonlike geld of eie oorplasing"],
  ["uncertain", en ? "Not sure yet" : "Nog nie seker nie"],
];
export function kindOf({ category, expense_type }) {
  if (expense_type === "personal") return canonicalCategory(category) === SALARY ? "salary" : "personal";
  return expense_type === "uncertain" ? "uncertain" : "business";
}
export function applyKind(kind, category) {
  const ordinary = category && category !== SALARY && category !== PERSONAL_IN ? category : "Services";
  if (kind === "salary") return { expense_type: "personal", category: SALARY };
  if (kind === "personal") return { expense_type: "personal", category: PERSONAL_IN };
  return { expense_type: kind === "uncertain" ? "uncertain" : "business", category: ordinary };
}
export const looksLikeSalary = (text) => /\b(salary|salaris|salaries|payroll|wages?|loon)\b/i.test(String(text || ""));

export function incomeCheck(transactions) {
  let uncertain = 0, salaryIn = 0, suspected = 0;
  for (const tx of transactions) {
    const parts = transactionParts(tx);
    if (parts.some((part) => part.classification === "uncertain")) uncertain++;
    if (tx.direction !== "in") continue;
    salaryIn += parts.filter((part) => part.classification === "personal" && part.category === SALARY).reduce((sum, part) => sum + part.amount, 0);
    if (looksLikeSalary(`${tx.description} ${tx.party}`) && parts.some((part) => part.classification === "business")) suspected++;
  }
  return { uncertain, salaryIn, suspected };
}
