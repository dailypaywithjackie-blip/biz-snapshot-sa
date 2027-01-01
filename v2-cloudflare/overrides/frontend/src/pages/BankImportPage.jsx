import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { applyKind, incomeKinds, kindOf, looksLikeSalary } from "@/lib/incomeKind";

function splitCsv(text, delimiter) {
  const lines = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (ch === delimiter && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell.trim()); cell = ""; if (row.some((x) => x !== "")) lines.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some((x) => x !== "")) lines.push(row);
  return lines;
}
function parseAmount(value) {
  let text = String(value || "").trim().replace(/[RrZAR\s,]/g, "");
  const negative = /^\(.*\)$/.test(text) || text.startsWith("-");
  text = text.replace(/[()]/g, "");
  const amount = Number(text);
  return Number.isFinite(amount) ? (negative ? -Math.abs(amount) : amount) : 0;
}
function parseDate(value) {
  const text = String(value || "").trim();
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) return `${match[1]}-${String(match[2]).padStart(2, "0")}-${String(match[3]).padStart(2, "0")}`;
  match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (match) return `${match[3]}-${String(match[2]).padStart(2, "0")}-${String(match[1]).padStart(2, "0")}`;
  return text;
}
function fingerprint(row) { return [row.date, row.direction, row.description.toLowerCase(), Number(row.amount).toFixed(2)].join("|"); }

export function BankImportPage() {
  const { activeBusiness } = useBusinesses();
  const { language } = useLanguage();
  const en = language === "en";
  const businessId = activeBusiness?.id;
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: ["accounts", businessId], enabled: Boolean(businessId), queryFn: () => base44.entities.Account.filter({ business_id: businessId }, "name") });
  const [accountId, setAccountId] = useState("");
  const selectedAccount = accountId || accounts.data?.[0]?.id || "";
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [message, setMessage] = useState("");
  const transactions = useQuery({ queryKey: ["transactions", businessId], enabled: Boolean(businessId), queryFn: () => base44.entities.Transaction.filter({ business_id: businessId }) });
  const duplicates = useMemo(() => new Set((transactions.data || []).map((tx) => tx.import_key).filter(Boolean)), [transactions.data]);

  const save = useMutation({
    mutationFn: async () => {
      let count = 0;
      for (const row of rows.filter((item) => item.selected && !item.duplicate)) {
        await base44.entities.Transaction.create({
          business_id: businessId, account_id: selectedAccount, currency: activeBusiness?.currency || "ZAR",
          direction: row.direction, date: row.date, description: row.description, party: row.description,
          category: row.category, amount: Math.abs(row.amount), fees: 0, expense_type: row.expense_type,
          status: row.direction === "in" ? "received" : "paid", import_key: row.fingerprint,
          note: `${en ? "Bank statement import" : "Bankstaat invoer"} · ${fileName}`,
        });
        count++;
      }
      return count;
    },
    onSuccess: (count) => {
      setMessage(en ? `${count} transactions imported.` : `${count} transaksies ingevoer.`);
      setRows([]);
      qc.invalidateQueries();
    },
  });

  async function loadFile(file) {
    setFileName(file.name); setMessage("");
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const firstLine = text.split("\n")[0] || "";
    const delimiter = (firstLine.split(";").length || 0) > (firstLine.split(",").length || 0) ? ";" : ",";
    const table = splitCsv(text, delimiter);
    if (table.length < 2) { setRows([]); setMessage(en ? "The CSV does not contain enough rows to import." : "Die CSV het nie genoeg rye om in te voer nie."); return; }
    const headers = table[0].map((value) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
    const pick = (patterns) => headers.findIndex((header) => patterns.some((pattern) => pattern.test(header)));
    let dateIndex = pick([/date/, /datum/]); let descriptionIndex = pick([/description/, /details/, /narrative/, /reference/, /payee/, /merchant/, /beskrywing/]);
    const amountIndex = pick([/^amount$/, /transaction amount/, /bedrag/]);
    const debitIndex = pick([/^debit$/, /withdrawal/, /payment/]); const creditIndex = pick([/^credit$/, /deposit/, /receipt/]);
    if (dateIndex < 0) dateIndex = 0; if (descriptionIndex < 0) descriptionIndex = Math.min(1, headers.length - 1);
    const parsed = table.slice(1).map((row) => {
      const amount = amountIndex >= 0 ? parseAmount(row[amountIndex]) : Math.abs(parseAmount(row[creditIndex] || 0)) - Math.abs(parseAmount(row[debitIndex] || 0));
      const direction = amount >= 0 ? "in" : "out";
      const item = { date: parseDate(row[dateIndex]), description: String(row[descriptionIndex] || "").trim(), amount: Math.abs(amount), direction, category: direction === "in" ? "Services" : "Other", expense_type: "business", selected: true };
      if (direction === "in" && looksLikeSalary(item.description)) Object.assign(item, applyKind("salary"));
      item.fingerprint = fingerprint(item); item.duplicate = duplicates.has(item.fingerprint);
      return item;
    }).filter((item) => item.date && item.description && item.amount > 0 && !/opening balance|closing balance|available balance/i.test(item.description));
    setRows(parsed);
    setMessage(en ? `${parsed.length} transactions found. Check the categories and classifications before importing.` : `${parsed.length} transaksies gevind. Kontroleer die kategorie en klassifikasie voor invoer.`);
  }

  if (!activeBusiness) return <main className="page-wrap"><h1>{en ? "Import bank statement" : "Bankstaat invoer"}</h1><p>{en ? "Create a business first." : "Skep eers 'n besigheid."}</p></main>;

  return <main className="page-wrap">
    <header className="page-heading"><div><p className="eyebrow">{en ? "BANK STATEMENT" : "BANKSTAAT"}</p><h1>{en ? "Import bank statement" : "Bankstaat invoer"}</h1><p className="muted">{en ? "Upload a CSV, review the transactions and prevent duplicate imports." : "Laai 'n CSV op. Kontroleer die transaksies en voorkom duplikaat-invoer."}</p></div></header>
    <section className="panel">
      <label>{en ? "Bank account" : "Bankrekening"}<select required value={selectedAccount} onChange={(event) => setAccountId(event.target.value)}>{(accounts.data || []).map((account) => <option key={account.id} value={account.id}>{account.name} · {account.bank_name || account.type}</option>)}</select></label>
      {!accounts.isLoading && !accounts.data?.length && <p className="error-note">{en ? "Add a bank account before importing a statement." : "Voeg eers 'n bankrekening by voor jy 'n bankstaat invoer."}</p>}
      <p className="salary-note"><strong>{en ? "Do you have a separate account for your side hustle?" : "Het jy 'n aparte rekening vir jou besigheid of ekstra werk?"}</strong> {en ? "Import only that account's statement. Leave your salary account out." : "Voer net daardie rekening se bankstaat in. Los jou salarisrekening uit."}</p>
      <label className="upload-box">{en ? "Choose CSV bank statement" : "Kies CSV-bankstaat"}<input type="file" accept=".csv,text/csv" onChange={(event) => event.target.files?.[0] && loadFile(event.target.files[0])} /></label>
      {fileName && <p className="muted">{fileName}</p>}
      {message && <p className="notice">{message}</p>}
      {transactions.error && <p className="error-note">{transactions.error.message}</p>}
    </section>
    {rows.length > 0 && <section className="panel">
      <div className="panel-heading"><h2>{en ? "Review import" : "Kontroleer invoer"}</h2><span className="count-pill">{rows.length}</span></div>
      {rows.some((row) => row.direction === "in") && <p className="salary-note"><strong>{en ? "Is your salary on this statement?" : "Is jou salaris op hierdie bankstaat?"}</strong> {en ? "Choose Salary in the Classification column, so it does not count as business income. Money from family and transfers between your own accounts are Personal. Enter your gross salary only under SARS planning › My tax." : "Kies Salaris in die Klassifikasie-kolom, sodat dit nie as besigheidsinkomste tel nie. Geld van familie en oorplasings tussen jou eie rekeninge is Persoonlik. Vul jou bruto salaris net in by SARS-beplanning › My belasting."}</p>}
      <div className="table-wrap"><table>
        <thead><tr><th>{en ? "Import" : "Invoer"}</th><th>{en ? "Date" : "Datum"}</th><th>{en ? "Description" : "Beskrywing"}</th><th>{en ? "Amount" : "Bedrag"}</th><th>{en ? "Type" : "Tipe"}</th><th>{en ? "Category" : "Kategorie"}</th><th>{en ? "Classification" : "Klassifikasie"}</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index} className={row.duplicate ? "duplicate-row" : ""}>
          <td><input type="checkbox" checked={row.selected && !row.duplicate} disabled={row.duplicate} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, selected: event.target.checked } : item))} />{row.duplicate && <small>{en ? "Duplicate" : "Duplikaat"}</small>}</td>
          <td>{row.date}</td><td>{row.description}</td><td>{formatCurrency(row.amount)}</td><td>{row.direction === "in" ? (en ? "Money In" : "Geld In") : (en ? "Expense" : "Uitgawe")}</td>
          <td><input className="table-input" value={row.category} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, category: event.target.value } : item))} /></td>
          <td>{row.direction === "out" ? <select className="table-input" value={row.expense_type} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, expense_type: event.target.value } : item))}>
            <option value="business">{en ? "Business" : "Besigheid"}</option><option value="personal">{en ? "Personal" : "Persoonlik"}</option><option value="sars">SARS</option><option value="giving">{en ? "Tithe / Giving" : "Tiende / Gee"}</option><option value="uncertain">{en ? "Uncertain" : "Onseker"}</option>
          </select> : <select className="table-input" value={kindOf(row)} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, ...applyKind(event.target.value, item.category) } : item))}>{incomeKinds(en).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}</td>
        </tr>)}</tbody>
      </table></div>
      <button className="primary-button" disabled={save.isPending || !selectedAccount || !rows.some((row) => row.selected && !row.duplicate)} onClick={() => save.mutate()}>
        {save.isPending ? (en ? "Importing…" : "Voer in…") : (en ? "Import selected transactions" : "Voer gekose transaksies in")}
      </button>
      {save.error && <p className="error-note">{save.error.message}</p>}
    </section>}
  </main>;
}
