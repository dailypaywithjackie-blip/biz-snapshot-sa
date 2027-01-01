import { canonicalCategory } from "@/lib/words";

const PREFIX = "BIZSNAP_SPLIT_V1:";
export function decodeSplitNote(value) {
  const note = String(value || "");
  if (!note.startsWith(PREFIX)) return { note, splits: null };
  try {
    const payload = JSON.parse(note.slice(PREFIX.length));
    if (payload?.v !== 1 || !Array.isArray(payload.splits)) return { note, splits: null };
    return { note: String(payload.note || ""), splits: payload.splits.map((part) => ({
      category: canonicalCategory(String(part.category || "Other").trim() || "Other"),
      classification: ["business", "personal", "sars", "giving", "uncertain"].includes(part.classification) ? part.classification : "business",
      amount: Math.round((Number(part.amount) || 0) * 100) / 100,
    })).filter((part) => part.amount > 0) };
  } catch { return { note, splits: null }; }
}
export function encodeSplitNote(note, splits) {
  const clean = (splits || []).map((part) => ({
    category: String(part.category || "Other").trim() || "Other",
    classification: ["business", "personal", "sars", "giving", "uncertain"].includes(part.classification) ? part.classification : "business",
    amount: Math.round((Number(part.amount) || 0) * 100) / 100,
  })).filter((part) => part.amount > 0);
  return PREFIX + JSON.stringify({ v: 1, note: String(note || ""), splits: clean });
}
export function transactionParts(transaction) {
  const decoded = decodeSplitNote(transaction?.note || transaction?.notes || "");
  if (decoded.splits?.length) return decoded.splits;
  return [{ category: canonicalCategory(transaction?.category || "Other"), classification: transaction?.expense_type || transaction?.classification || "business", amount: Math.round((Number(transaction?.amount) || 0) * 100) / 100 }];
}
export function classifiedAmount(transaction, classification) {
  return transactionParts(transaction).filter((part) => part.classification === classification).reduce((sum, part) => sum + Number(part.amount || 0), 0);
}
export function businessIncomeAndFees(transactions) {
  let income = 0, fees = 0;
  for (const transaction of transactions || []) {
    if (transaction.direction !== "in") continue;
    const amount = Number(transaction.amount) || 0;
    const businessAmount = classifiedAmount(transaction, "business");
    income += businessAmount;
    if (amount > 0) fees += (Number(transaction.fees) || 0) * (businessAmount / amount);
  }
  return { income, fees };
}
export function expenseTotals(transactions) {
  let business = 0, personal = 0;
  for (const transaction of transactions || []) {
    if (transaction.direction !== "out") continue;
    business += classifiedAmount(transaction, "business");
    personal += classifiedAmount(transaction, "personal");
  }
  return { business, personal };
}
