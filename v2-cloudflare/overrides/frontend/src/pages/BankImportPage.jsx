import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { CategoryInput } from "@/components/CategoryInput";
import { accountType, appText, EXPENSE, INCOME } from "@/lib/words";
import { formatCurrency } from "@/lib/format";
import { checkDuplicates, parseAmount, parseDate, willImport, withFingerprints } from "@/lib/bankImport";
import { SheetImport } from "@/components/SheetImport";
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
  const [view, setView] = useState(() => (window.location.hash === "#spreadsheet" ? "sheet" : "bank"));
  const [fileName, setFileName] = useState("");
  const [message, setMessage] = useState("");
  const loadExisting = () => base44.entities.Transaction.filterAll({ business_id: businessId });
  const transactions = useQuery({ queryKey: ["import-transactions", businessId], enabled: Boolean(businessId), queryFn: loadExisting });
  const ready = Boolean(transactions.data) && !transactions.isError;
  const checked = useMemo(() => checkDuplicates(rows, transactions.data || [], selectedAccount), [rows, transactions.data, selectedAccount]);
  const blocked = checked.filter((row) => row.status === "duplicate").length;
  const possible = checked.filter((row) => row.status === "possible").length;
  const chosen = checked.filter(willImport).length;

  const save = useMutation({
    mutationFn: async () => {
      let count = 0;
      // Check once more against what is saved right now, in case another tab or device imported in the meantime.
      const latest = checkDuplicates(rows, await loadExisting(), selectedAccount);
      for (const row of latest.filter(willImport)) {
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
    // Some rows may already be saved. Reloading marks them as imported, so trying again cannot double them.
    onError: () => qc.invalidateQueries(),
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
      const item = { date: parseDate(row[dateIndex]), description: String(row[descriptionIndex] || "").trim(), amount: Math.abs(amount), direction, category: direction === "in" ? "Services" : "Other", expense_type: "business" };
      if (direction === "in" && looksLikeSalary(item.description)) Object.assign(item, applyKind("salary"));
      return item;
    }).filter((item) => item.date && item.description && item.amount > 0 && !/opening balance|closing balance|available balance/i.test(item.description));
    const unreadable = table.slice(1).filter((row) => row[dateIndex] && !parseDate(row[dateIndex])).length;
    setRows(withFingerprints(parsed));
    setMessage(en ? `${parsed.length} transactions found. Check the categories and classifications before importing.` : `${parsed.length} transaksies gevind. Kontroleer die kategorie en klassifikasie voor invoer.`);
    if (unreadable) setMessage((old) => `${old} ${en ? `${unreadable} lines had no readable date and were left out.` : `${unreadable} reëls het nie 'n leesbare datum gehad nie en is uitgelaat.`}`);
  }

  if (!activeBusiness) return <main className="page-wrap"><h1>{en ? "Import" : "Invoer"}</h1><p>{en ? "Create a business first." : "Skep eers 'n besigheid."}</p></main>;

  return <main className="page-wrap">
    <header className="page-heading"><div><p className="eyebrow">{en ? "IMPORT" : "INVOER"}</p><h1>{view === "sheet" ? (en ? "Bring in my spreadsheet" : "Bring my spreadsheet in") : (en ? "Import bank statement" : "Bankstaat invoer")}</h1><p className="muted">{view === "sheet" ? (en ? "Have you been keeping your figures in Excel or Google Sheets? Bring them along, so you do not have to type everything again." : "Hou jy jou syfers al in Excel of Google Sheets? Bring dit net saam, dan hoef jy niks oor te tik nie.") : (en ? "Upload a CSV, review the transactions and prevent duplicate imports." : "Laai 'n CSV op. Kontroleer die transaksies en voorkom duplikaat-invoer.")}</p></div></header>
    <div className="tax-tabs" role="tablist"><button type="button" role="tab" aria-selected={view === "bank"} className={view === "bank" ? "active" : ""} onClick={() => setView("bank")}>{en ? "Bank statement" : "Bankstaat"}</button><button type="button" role="tab" aria-selected={view === "sheet"} className={view === "sheet" ? "active" : ""} onClick={() => setView("sheet")}>My spreadsheet</button></div>
    {view === "sheet" ? <SheetImport key={businessId} business={activeBusiness} en={en} /> : <>
    <section className="panel">
      <label>{en ? "Bank account" : "Bankrekening"}<select required value={selectedAccount} onChange={(event) => setAccountId(event.target.value)}>{(accounts.data || []).map((account) => <option key={account.id} value={account.id}>{appText(account.name, en)} · {account.bank_name || accountType(account.type, en)}</option>)}</select></label>
      {!accounts.isLoading && !accounts.data?.length && <p className="error-note">{en ? "Add a bank account before importing a statement." : "Voeg eers 'n bankrekening by voor jy 'n bankstaat invoer."}</p>}
      <p className="salary-note"><strong>{en ? "Do you have a separate account for your side hustle?" : "Het jy 'n aparte rekening vir jou besigheid of ekstra werk?"}</strong> {en ? "Import only that account's statement. Leave your salary account out." : "Voer net daardie rekening se bankstaat in. Los jou salarisrekening uit."}</p>
      <label className="upload-box">{en ? "Choose CSV bank statement" : "Kies CSV-bankstaat"}<input type="file" accept=".csv,text/csv" onChange={(event) => event.target.files?.[0] && loadFile(event.target.files[0])} /></label>
      {fileName && <p className="muted">{fileName}</p>}
      {message && <p className="notice">{message}</p>}
      {transactions.error && <p className="error-note">{transactions.error.message}</p>}
    </section>
    {rows.length > 0 && <section className="panel">
      <div className="panel-heading"><h2>{en ? "Review import" : "Kontroleer invoer"}</h2><span className="count-pill">{rows.length}</span></div>
      {!ready ? <p className="notice">{en ? "Checking for duplicates…" : "Kyk vir duplikate…"}</p> : <div className={blocked || possible ? "import-check" : "import-check ok"}>
        {blocked > 0 && <p><strong>{blocked === 1 ? (en ? "1 transaction is already in the app." : "1 transaksie is reeds in die app.") : (en ? `${blocked} transactions are already in the app.` : `${blocked} transaksies is reeds in die app.`)}</strong> {en ? "They will not be imported again." : "Dit word nie weer ingevoer nie."}</p>}
        {possible > 0 && <p><strong>{possible === 1 ? (en ? "1 may be a duplicate." : "1 is dalk 'n duplikaat.") : (en ? `${possible} may be duplicates.` : `${possible} is dalk duplikate.`)}</strong> {en ? "They are switched off. Tick one only if it is really a different transaction." : "Dit is afgeskakel. Merk dit net as dit regtig 'n ander transaksie is."}</p>}
        {!blocked && !possible && <p>{en ? "No duplicates found." : "Geen duplikate gevind nie."}</p>}
      </div>}
      {rows.some((row) => row.direction === "in") && <p className="salary-note"><strong>{en ? "Is your salary on this statement?" : "Is jou salaris op hierdie bankstaat?"}</strong> {en ? "Choose Salary in the Classification column, so it does not count as business income. Money from family and transfers between your own accounts are Personal. Enter your gross salary only under SARS planning › My tax." : "Kies Salaris in die Klassifikasie-kolom, sodat dit nie as besigheidsinkomste tel nie. Geld van familie en oorplasings tussen jou eie rekeninge is Persoonlik. Vul jou bruto salaris net in by SARS-beplanning › My belasting."}</p>}
      {checked.some((row) => row.direction === "in" && row.status === "new" && /paypal|payfast|yoco|stripe|payoneer|ikhokha|snapscan|zapper|peach|ozow|systeme|beacons|stan store/i.test(row.description)) && <p className="salary-note payout-note"><strong>{en ? "Is this a payout for sales you have already recorded?" : "Is dit 'n uitbetaling vir verkope wat jy klaar aangeteken het?"}</strong> {en ? "PayPal, Yoco and others often pay many sales out in one amount. If those sales are already in the app, for example from your spreadsheet, untick the payout. Otherwise the same money is counted twice." : "PayPal, Yoco en ander betaal dikwels baie verkope in een bedrag uit. Is daardie verkope klaar in die app, byvoorbeeld uit jou spreadsheet, haal die merkie by die uitbetaling af. Anders tel dieselfde geld twee keer."}</p>}
      <div className="table-wrap"><table>
        <thead><tr><th>{en ? "Import" : "Invoer"}</th><th>{en ? "Date" : "Datum"}</th><th>{en ? "Description" : "Beskrywing"}</th><th>{en ? "Amount" : "Bedrag"}</th><th>{en ? "Type" : "Tipe"}</th><th>{en ? "Category" : "Kategorie"}</th><th>{en ? "Classification" : "Klassifikasie"}</th></tr></thead>
        <tbody>{checked.map((row, index) => <tr key={index} className={row.status === "new" ? "" : "duplicate-row"}>
          <td><input type="checkbox" aria-label={`${en ? "Import" : "Voer in"}: ${row.description}`} checked={willImport(row)} disabled={row.status === "duplicate"} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, selected: event.target.checked } : item))} />
            {row.status === "duplicate" && <small>{en ? "Already in the app" : "Reeds in die app"}</small>}
            {row.status === "possible" && <small>{en ? "Duplicate? Already recorded:" : "Duplikaat? Reeds aangeteken:"} {String(row.match.date).slice(0, 10)} · {appText(row.match.description || row.match.party, en)}</small>}
            {row.status === "new" && row.repeated && <small>{en ? "Same amount twice on this day" : "Dieselfde bedrag twee keer op dié dag"}</small>}</td>
          <td>{row.date}</td><td>{row.description}</td><td>{formatCurrency(row.amount)}</td><td>{row.direction === "in" ? (en ? "Money In" : "Geld In") : (en ? "Expense" : "Uitgawe")}</td>
          <td><CategoryInput className="table-input" value={row.category} options={row.direction === "in" ? INCOME : EXPENSE} en={en} onChange={(value) => setRows((items) => items.map((item, i) => i === index ? { ...item, category: value } : item))} /></td>
          <td>{row.direction === "out" ? <select className="table-input" value={row.expense_type} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, expense_type: event.target.value } : item))}>
            <option value="business">{en ? "Business" : "Besigheid"}</option><option value="personal">{en ? "Personal" : "Persoonlik"}</option><option value="sars">SARS</option><option value="giving">{en ? "Tithe / Giving" : "Tiende / Gee"}</option><option value="uncertain">{en ? "Uncertain" : "Onseker"}</option>
          </select> : <select className="table-input" value={kindOf(row)} onChange={(event) => setRows((items) => items.map((item, i) => i === index ? { ...item, ...applyKind(event.target.value, item.category) } : item))}>{incomeKinds(en).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}</td>
        </tr>)}</tbody>
      </table></div>
      <button className="primary-button" disabled={save.isPending || !selectedAccount || !ready || !chosen} onClick={() => save.mutate()}>
        {save.isPending ? (en ? "Importing…" : "Voer in…") : (en ? "Import selected transactions" : "Voer gekose transaksies in")}
      </button>
      {save.error && <p className="error-note">{save.error.message}</p>}
    </section>}
    </>}
  </main>;
}
