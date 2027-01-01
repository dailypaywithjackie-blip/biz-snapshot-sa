import { getReceiptDetails, downloadReceipt, listReceipts } from "@/lib/api";
import { appText } from "@/lib/words";
import { transactionParts } from "@/lib/splitTransactions";
import { BUCKETS, categoryName, FEES } from "@/lib/statement";
import { column, makeXlsx } from "@/lib/xlsx";
import { csvText, zipStore } from "@/lib/zip";

export function reportWorkbook({ en, business, year, range, months, perMonth, transactions, accounts, owedToMe, iOwe, today }) {
  const L = (af, english) => (en ? english : af);
  const monthName = (key) => `${new Intl.DateTimeFormat(en ? "en-ZA" : "af-ZA", { month: "short" }).format(new Date(`${key}-01T00:00:00`)).replace(".", "")} ${key.slice(0, 4)}`;
  const last = column(months.length), totalColumn = column(months.length + 1);
  const rows = [{ style: "title", cells: [business] }, [`${L("Verslag vir", "Report for")} ${range.from} ${L("tot", "to")} ${range.to}`], [], { style: "head", cells: [L("Maand", "Month"), ...months.map(monthName), L("Hele jaar", "Whole year")] }];
  const label = (key) => key === FEES ? L("Fooie afgetrek", "Fees deducted") : categoryName(key, en);
  const block = (part, sum, title, totalText) => {
    rows.push({ style: "bold", cells: [title] });
    const keys = [...new Set(perMonth.flatMap((row) => row[part].map((item) => item.key)))], first = rows.length + 1;
    for (const key of keys) {
      const values = perMonth.map((row) => row[part].find((item) => item.key === key)?.amount || 0), r = rows.length + 1;
      rows.push([label(key), ...values, { f: `SUM(B${r}:${last}${r})`, v: values.reduce((a, b) => a + b, 0) }]);
    }
    const end = rows.length, sums = [...perMonth.map((row) => row[sum]), perMonth.reduce((a, row) => a + row[sum], 0)];
    rows.push({ style: "total", cells: [totalText, ...sums.map((v, i) => keys.length ? { f: `SUM(${column(i + 1)}${first}:${column(i + 1)}${end})`, v } : 0)] });
    return rows.length;
  };
  const inRow = block("in", "income", L("Wat het ingekom", "What came in"), L("Totaal in", "Total in"));
  rows.push([]);
  const outRow = block("out", "costs", L("Wat het uitgegaan", "What went out"), L("Totaal uit", "Total out"));
  rows.push([]);
  const profits = [...perMonth.map((row) => row.profit), perMonth.reduce((a, row) => a + row.profit, 0)];
  rows.push({ style: "total", cells: [L("Wat het oorgebly (wins)", "What is left (profit)"), ...profits.map((v, i) => ({ f: `${column(i + 1)}${inRow}-${column(i + 1)}${outRow}`, v }))] });

  const names = new Map(accounts.map((row) => [row.id, appText(row.name, en)]));
  const kinds = { business: L("Besigheid", "Business"), personal: L("Persoonlik", "Personal"), sars: "SARS", giving: L("Tiende / Gee", "Tithe / Giving"), uncertain: L("Onseker", "Uncertain") };
  const list = [{ style: "head", cells: [L("Datum", "Date"), L("Beskrywing", "Description"), L("Van / aan wie", "From / to"), L("Kategorie", "Category"), L("Soort", "Kind"), L("Rekening", "Account"), L("Geld in", "Money in"), L("Geld uit", "Money out"), L("Fooie", "Fees")] },
    ...[...transactions].sort((a, b) => String(a.date).localeCompare(String(b.date))).flatMap((tx) => transactionParts(tx).map((part, i) => [{ d: String(tx.date).slice(0, 10) }, appText(tx.description || "", en), tx.party || "", categoryName(part.category, en), kinds[part.classification] || part.classification, names.get(tx.account_id) || L("Eie rekening", "Own account"), tx.direction === "in" ? part.amount : null, tx.direction === "out" ? part.amount : null, i === 0 && Number(tx.fees) ? Number(tx.fees) : null]))];
  const age = (data, title, who) => {
    const heads = [L("Nog nie laat nie", "Not late yet"), L("1-30 dae laat", "1-30 days late"), L("31-60 dae laat", "31-60 days late"), L("61-90 dae laat", "61-90 days late"), L("Meer as 90 dae laat", "More than 90 days late")];
    const out = [{ style: "title", cells: [title] }, [`${L("Soos op", "As at")} ${today}`], [], { style: "head", cells: [who, ...heads, L("Totaal", "Total")] }];
    const first = out.length + 1;
    for (const row of data.people) { const r = out.length + 1; out.push([row.who, ...BUCKETS.map((key) => row[key]), { f: `SUM(B${r}:F${r})`, v: row.total }]); }
    const end = out.length;
    out.push({ style: "total", cells: [L("Totaal", "Total"), ...[...BUCKETS, "total"].map((key, i) => data.people.length ? { f: `SUM(${column(i + 1)}${first}:${column(i + 1)}${end})`, v: data[key] } : 0)] }, [], { style: "head", cells: [who, L("Faktuur", "Invoice"), L("Betaal voor", "Due date"), L("Dae laat", "Days late"), L("Faktuurbedrag", "Invoice amount"), L("Nog te betaal", "Still to pay")] });
    for (const row of data.people) for (const item of row.items) out.push([row.who, String(item.number || ""), { d: item.due }, String(Math.max(0, item.late)), item.total, item.remaining]);
    return out;
  };
  return makeXlsx([
    { name: L("Maand vir maand", "Month by month"), widths: [30, ...months.map(() => 14), 16], rows, freeze: 4 },
    { name: L("Transaksies", "Transactions"), widths: [12, 42, 26, 24, 14, 22, 15, 15, 12], rows: list, freeze: 1 },
    { name: L("Wie skuld my", "Who owes me"), widths: [28, 18, 16, 16, 16, 20, 16], rows: age(owedToMe, L("Wie skuld my?", "Who owes me?"), L("Kliënt", "Customer")) },
    { name: L("Wie skuld ek", "Who do I owe"), widths: [28, 18, 16, 16, 16, 20, 16], rows: age(iOwe, L("Wie skuld ek?", "Who do I owe?"), L("Verskaffer", "Supplier")) },
  ]);
}

// The package for a bookkeeper: the Excel report, plain CSV files and every receipt that can be fetched.
export async function bookkeeperZip({ en, business, year, range, perMonth, transactions, accounts, workbook }) {
  const L = (af, english) => (en ? english : af);
  const kinds = { business: L("Besigheid", "Business"), personal: L("Persoonlik", "Personal"), sars: "SARS", giving: L("Tiende / Gee", "Tithe / Giving"), uncertain: L("Onseker", "Uncertain") };
  const money = (value) => Number(value || 0).toFixed(2), names = new Map(accounts.map((row) => [row.id, appText(row.name, en)]));
  const files = [
    { name: L("00-excel-verslag.xlsx", "00-excel-report.xlsx"), data: new Uint8Array(await workbook.arrayBuffer()) },
    { name: L("01-transaksies.csv", "01-transactions.csv"), data: csvText([en ? ["Date", "Description", "Category", "Kind", "Money in/out", "Amount", "Account"] : ["Datum", "Beskrywing", "Kategorie", "Soort", "Geld in/uit", "Bedrag", "Rekening"], ...transactions.flatMap((tx) => transactionParts(tx).map((part) => [tx.date, appText(tx.description || tx.party, en), categoryName(part.category, en), kinds[part.classification] || part.classification, tx.direction === "in" ? L("Geld in", "Money in") : L("Geld uit", "Money out"), money(part.amount), names.get(tx.account_id) || L("Eie rekening", "Own account")]))]) },
    { name: L("02-maandelikse-verslag.csv", "02-monthly-report.csv"), data: csvText([en ? ["Month", "Money in", "Money out (fees included)", "Profit"] : ["Maand", "Geld in", "Geld uit (fooie ingesluit)", "Wins"], ...perMonth.map((row) => [row.key, money(row.income), money(row.costs), money(row.profit)])]) },
  ];
  const receipts = (await listReceipts({ businessId: business.id, from: range.from, to: range.to })).data || [];
  const missing = [], details = [en ? ["Receipt", "Transaction", "Supplier", "Date", "Subtotal", "VAT", "Total", "Category", "Allocated"] : ["Strokie", "Transaksie", "Verskaffer", "Datum", "Subtotaal", "BTW", "Totaal", "Kategorie", "Toegeken"]];
  let included = 0;
  for (const receipt of receipts) {
    try {
      const bytes = new Uint8Array(await (await downloadReceipt(receipt.id)).arrayBuffer());
      files.push({ name: `${L("strokies", "receipts")}/${receipt.date || L("datum", "date")}-${String(receipt.transaction_id || "").slice(-6)}-${String(receipt.id).slice(-4)}-${String(receipt.file_name || L("strokie", "receipt")).replace(/[^a-zA-Z0-9._-]+/g, "-")}`, data: bytes });
      included++;
    } catch (error) { missing.push(`${receipt.file_name} (${L("transaksie", "transaction")} ${receipt.transaction_id}): ${error.message}`); }
    try {
      const detail = await getReceiptDetails(receipt.id);
      for (const part of detail?.allocations || []) details.push([receipt.file_name, receipt.transaction_id, detail.supplier, detail.receipt_date, money(detail.subtotal_cents / 100), money(detail.vat_cents / 100), money(detail.total_cents / 100), categoryName(part.category, en), money(part.amount_cents / 100)]);
    } catch (error) { missing.push(`${L("Besonderhede vir", "Details for")} ${receipt.file_name}: ${error.message}`); }
  }
  if (details.length > 1) files.push({ name: L("03-strokie-besonderhede.csv", "03-receipt-details.csv"), data: csvText(details) });
  files.push({ name: L("LEES-EERS.txt", "READ-FIRST.txt"), data: ["BIZ SNAPSHOT SA", `${L("Besigheid", "Business")}: ${business.name}`, `${L("Finansiële jaar", "Financial year")} ${year}: ${range.from} ${L("tot", "to")} ${range.to}`, `${L("Transaksies", "Transactions")}: ${transactions.length}`, `${L("Strokies ingesluit", "Receipts included")}: ${included} ${L("van", "of")} ${receipts.length}`, ...(missing.length ? ["", L("STROKIES WAT NIE INGESLUIT KON WORD NIE:", "RECEIPTS THAT COULD NOT BE INCLUDED:"), ...missing] : [])].join("\r\n") });
  return zipStore(files);
}
