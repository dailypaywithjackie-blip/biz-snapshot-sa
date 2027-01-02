import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { checkDuplicates, willImport, withFingerprints } from "@/lib/bankImport";
import { formatCurrency } from "@/lib/format";
import { readSpreadsheet } from "@/lib/readSheet";
import { applyChoice, guessChoice, guessSheet, readEntries } from "@/lib/sheetImport";
import { taxYearOf, todayIso } from "@/lib/tax";
import { appText, categoryName, EXPENSE, INCOME } from "@/lib/words";
import { makeXlsx, saveFile } from "@/lib/xlsx";

const BATCH = "sheet_import_";
const nameOf = (entry) => entry.group || entry.about || entry.description;
const keyOf = (entry) => `${entry.direction}|${nameOf(entry).toLowerCase()}`;

// A few at a time: quick enough for a long list, and gentle on the server.
async function eachOf(items, work, onStep) {
  let next = 0, done = 0, failed = null;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < items.length && !failed) {
      const item = items[next++];
      try { await work(item); done++; onStep(done); } catch (error) { failed = failed || error; }
    }
  }));
  if (failed) throw failed;
}
const readBatch = (row) => { try { return { ...JSON.parse(row.setting_value), row: row.id }; } catch { return null; } };

export function SheetImport({ business, en }) {
  const L = (af, english) => (en ? english : af);
  const id = business.id, qc = useQueryClient(), today = todayIso();
  const accounts = useQuery({ queryKey: ["accounts", id], queryFn: () => base44.entities.Account.filter({ business_id: id }, "name") });
  const loadExisting = () => base44.entities.Transaction.filterAll({ business_id: id });
  const existing = useQuery({ queryKey: ["import-transactions", id], queryFn: loadExisting });
  const batches = useQuery({ queryKey: ["sheet-imports", id], queryFn: async () => (await base44.entities.AppSetting.filter({ business_id: id, setting_key: { $like: `${BATCH}%` } })).filter((row) => String(row.setting_key).startsWith(BATCH)).map(readBatch).filter(Boolean) });
  const [accountId, setAccountId] = useState("");
  const account = accountId || accounts.data?.[0]?.id || "";
  const [fileName, setFileName] = useState(""), [sheets, setSheets] = useState([]), [off, setOff] = useState({});
  const [problem, setProblem] = useState(""), [reading, setReading] = useState(false);
  const [choices, setChoices] = useState({}), [ticks, setTicks] = useState({}), [rates, setRates] = useState({});
  const [showAll, setShowAll] = useState(false), [showGroups, setShowGroups] = useState(false);
  const [progress, setProgress] = useState(null), [done, setDone] = useState("");

  const reset = () => { setSheets([]); setOff({}); setChoices({}); setTicks({}); setRates({}); setShowAll(false); setShowGroups(false); };
  const PROBLEMS = {
    old: L("Hierdie is 'n ou Excel-lêer, of een met 'n wagwoord. Maak dit in Excel oop, haal die wagwoord af, en kies Save as > Excel Workbook (.xlsx). Laai dan daardie een op.", "This is an old Excel file, or one with a password. Open it in Excel, remove the password, and choose Save as > Excel Workbook (.xlsx). Then upload that one."),
    type: L("Die app kan net Excel-lêers (.xlsx) en CSV lees. In Google Sheets: File > Download > Microsoft Excel. In Numbers: File > Export To > Excel.", "The app can only read Excel files (.xlsx) and CSV. In Google Sheets: File > Download > Microsoft Excel. In Numbers: File > Export To > Excel."),
    big: L("Hierdie lêer is te groot. Verdeel dit in kleiner lêers, byvoorbeeld een per jaar.", "This file is too big. Split it into smaller files, for example one per year."),
    empty: L("Hierdie lêer is leeg.", "This file is empty."),
    nothing: L("Die app kon geen lys met bedrae in hierdie lêer vind nie. Probeer die klaar spreadsheet hieronder.", "The app could not find a list with amounts in this file. Try the ready-made spreadsheet below."),
    damaged: L("Die app kon nie hierdie lêer oopmaak nie. Stoor dit weer in Excel of Google Sheets en probeer dan weer.", "The app could not open this file. Save it again in Excel or Google Sheets and then try again."),
  };
  async function choose(file) {
    reset(); setDone(""); setProblem(""); setFileName(file.name); setReading(true);
    try {
      const guessed = (await readSpreadsheet(file)).filter((sheet) => sheet.rows.some((row) => row.some((value) => value !== ""))).map((sheet, index) => ({ ...guessSheet(sheet, file.name), key: index }));
      // A sheet without any date or amount (notes, a summary) starts switched off.
      const useful = (sheet) => (sheet.map.date >= 0 || (sheet.month && sheet.year)) && (sheet.map.amount >= 0 || sheet.mode === "two") && sheet.columns.some((column) => column.count && column.numbers > 0.3);
      if (!guessed.some((sheet) => sheet.columns.some((column) => column.numbers > 0))) throw new Error("nothing");
      setOff(Object.fromEntries(guessed.filter((sheet) => !useful(sheet) && guessed.some(useful)).map((sheet) => [sheet.key, true])));
      setSheets(guessed);
    } catch (error) { setProblem(PROBLEMS[error.message] || PROBLEMS.damaged); } finally { setReading(false); }
  }
  const change = (key, values) => { setSheets((list) => list.map((sheet) => (sheet.key === key ? { ...sheet, ...values, map: { ...sheet.map, ...values.map } } : sheet))); setTicks({}); };

  const read = useMemo(() => sheets.map((sheet) => ({ sheet, ...readEntries(sheet, { rates, today, names: { in: L("Inkomste", "Income"), out: L("Uitgawes", "Expenses") } }) })), [sheets, rates, today, en]);
  const active = read.filter((item) => !off[item.sheet.key]);
  const currencies = [...new Set(active.flatMap((item) => item.currencies))];
  const open = active.filter((item) => item.missing.length);
  const rateMissing = currencies.some((currency) => !(Number(rates[currency]) > 0));
  const entries = useMemo(() => active.flatMap((item) => (item.missing.length ? [] : item.entries.map((entry) => ({ ...entry, sheet: item.sheet.name })))), [read, off]);
  const skipped = active.flatMap((item) => (item.missing.length ? [] : item.skipped.map((row) => ({ ...row, sheet: item.sheet.name }))));
  const groups = useMemo(() => {
    const map = new Map();
    for (const entry of entries) {
      const key = keyOf(entry), group = map.get(key) || { key, name: nameOf(entry), direction: entry.direction, count: 0, total: 0, guess: guessChoice(entry), own: Boolean(entry.group) };
      group.count++; group.total += entry.amount; map.set(key, group);
    }
    return [...map.values()].sort((a, b) => (a.direction === b.direction ? b.total - a.total : a.direction === "in" ? -1 : 1));
  }, [entries]);
  const choiceOf = (key) => choices[key] || groups.find((group) => group.key === key)?.guess || "Other";
  const rows = useMemo(() => {
    const picked = new Map(groups.map((group) => [group.key, choices[group.key] || group.guess]));
    const list = withFingerprints(entries.filter((entry) => picked.get(keyOf(entry)) !== "skip").map((entry) => ({ ...entry, ...applyChoice(entry.direction, picked.get(keyOf(entry)), nameOf(entry)) })));
    return checkDuplicates(list, existing.data || [], account, "sheet").map((row) => {
      const future = row.date > today;
      return { ...row, future, selected: ticks[row.fingerprint] ?? (future ? false : undefined) };
    });
  }, [entries, groups, choices, existing.data, account, ticks, today]);
  const chosen = rows.filter(willImport), sum = (direction) => chosen.filter((row) => row.direction === direction).reduce((total, row) => total + row.amount, 0);
  const duplicates = rows.filter((row) => row.status === "duplicate").length, possible = rows.filter((row) => row.status === "possible").length, future = rows.filter((row) => row.future).length;
  const years = [...new Set(chosen.map((row) => taxYearOf(row.date)))].sort();
  const attention = rows.filter((row) => row.status !== "new" || row.future), ordinary = rows.filter((row) => row.status === "new" && !row.future);
  const shown = showAll ? [...attention, ...ordinary] : [...attention, ...ordinary].slice(0, 12);

  const save = useMutation({
    mutationFn: async () => {
      let target = account;
      if (!target) target = (await base44.entities.Account.create({ business_id: id, name: L("Hoofrekening", "Main account"), type: "bank", opening_balance: 0 })).id;
      // Look once more at what is saved right now, in case something was added in another tab or on another device.
      const list = checkDuplicates(rows, await loadExisting(), target, "sheet").filter(willImport).map((row) => ({ ...row, id: crypto.randomUUID() }));
      if (!list.length) return 0;
      // The list of numbers is saved first, so the import can always be taken out again, even if the internet drops halfway.
      const batch = { file: fileName, at: new Date().toISOString(), ids: list.map((row) => row.id) };
      const kept = await base44.entities.AppSetting.create({ business_id: id, setting_key: `${BATCH}${Date.now()}`, setting_value: JSON.stringify(batch) });
      const renamed = new Map();
      setProgress({ done: 0, total: list.length });
      await eachOf(list, async (row) => {
        const saved = await base44.entities.Transaction.create({
          id: row.id, business_id: id, account_id: target, currency: business.currency || "ZAR", direction: row.direction, date: row.date,
          description: row.description, party: row.description, category: row.category, amount: row.amount, fees: row.fee || 0, expense_type: row.expense_type,
          status: row.direction === "in" ? "received" : "paid", import_key: row.fingerprint,
          note: `Spreadsheet · ${fileName}${row.currency ? ` · ${row.currency} ${Math.abs(row.signed).toFixed(2)} x ${rates[row.currency]}` : ""}`,
        });
        if (saved?.id && saved.id !== row.id) renamed.set(row.id, saved.id);
      }, (count) => setProgress({ done: count, total: list.length })).finally(async () => {
        if (renamed.size) await base44.entities.AppSetting.update(kept.id, { setting_value: JSON.stringify({ ...batch, ids: batch.ids.map((item) => renamed.get(item) || item) }) });
      });
      return list.length;
    },
    onSuccess: (count) => { setDone(count ? L(`Klaar! ${count} ${count === 1 ? "inskrywing is" : "inskrywings is"} nou in Biz Snapshot.`, `Done! ${count} ${count === 1 ? "entry is" : "entries are"} now in Biz Snapshot.`) : L("Alles was reeds in die app. Niks is bygesit nie.", "Everything was already in the app. Nothing was added.")); reset(); setFileName(""); qc.invalidateQueries(); window.scrollTo({ top: 0 }); },
    onError: () => qc.invalidateQueries(),
    onSettled: () => setProgress(null),
  });
  const undo = useMutation({
    mutationFn: async (batch) => {
      const here = new Set((await loadExisting()).map((tx) => tx.id)), list = batch.ids.filter((item) => here.has(item));
      setProgress({ done: 0, total: list.length, undo: true });
      await eachOf(list, (item) => base44.entities.Transaction.delete(item), (count) => setProgress({ done: count, total: list.length, undo: true }));
      await base44.entities.AppSetting.delete(batch.row);
      return list.length;
    },
    onSuccess: (count) => { setDone(L(`${count} ${count === 1 ? "inskrywing is" : "inskrywings is"} weer uitgehaal. Jou ander inligting het nie verander nie.`, `${count} ${count === 1 ? "entry was" : "entries were"} taken out again. Your other information did not change.`)); qc.invalidateQueries(); },
    onError: () => qc.invalidateQueries(),
    onSettled: () => setProgress(null),
  });
  const busy = save.isPending || undo.isPending;
  useEffect(() => {
    if (!busy) return undefined;
    const stop = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [busy]);

  function template() {
    const head = { style: "head", cells: [L("Datum", "Date"), L("Beskrywing", "Description"), L("Bedrag", "Amount"), L("Kategorie", "Category")] }, widths = [14, 38, 14, 24];
    const names = (list) => list.map((name) => [categoryName(name, en)]);
    saveFile(makeXlsx([
      { name: L("Lees eers", "Read first"), widths: [95], rows: [{ style: "title", cells: ["Biz Snapshot"] }, [""], [L("1. Plak of tik wat jy ontvang het op die blad Geld in.", "1. Paste or type what you received on the sheet Money in.")], [L("2. Plak of tik wat jy betaal het op die blad Geld uit.", "2. Paste or type what you paid on the sheet Money out.")], [L("3. Skryf die datum so: 2026-03-25. Skryf net die syfer by Bedrag, sonder 'n minus.", "3. Write the date like this: 2026-03-25. At Amount, write only the number, without a minus.")], [L("4. Kategorie is opsioneel. Jy kan enige naam gebruik.", "4. Category is optional. You can use any name.")], [L("5. Stoor die lêer en laai dit in Biz Snapshot op.", "5. Save the file and upload it in Biz Snapshot.")], [""], { style: "bold", cells: [L("Kategorieë vir geld in:", "Categories for money in:")] }, ...names(INCOME), [""], { style: "bold", cells: [L("Kategorieë vir geld uit:", "Categories for money out:")] }, ...names(EXPENSE)] },
      { name: L("Geld in", "Money in"), widths, freeze: 1, rows: [head] }, { name: L("Geld uit", "Money out"), widths, freeze: 1, rows: [head] },
    ]), L("Biz-Snapshot-spreadsheet.xlsx", "Biz-Snapshot-spreadsheet.xlsx"));
  }

  const options = (group) => <>
    <option value="keep">{L("Hou die naam:", "Keep the name:")} {group.name.slice(0, 40)}</option>
    {(group.direction === "in" ? INCOME : EXPENSE).map((name) => <option key={name} value={name}>{categoryName(name, en)}</option>)}
    {group.direction === "in" ? <><option value="salary">{L("Salaris (van my werk)", "Salary (from my job)")}</option><option value="personal">{L("Persoonlike geld of eie oorplasing", "Personal money or own transfer")}</option></>
      : <><option value="personal">{L("Persoonlik, nie vir die besigheid nie", "Personal, not for the business")}</option><option value="sars">{L("Betaal aan SARS", "Paid to SARS")}</option><option value="giving">{L("Tiende of skenking", "Tithe or donation")}</option></>}
    <option value="skip">{L("Los hierdie uit", "Leave this out")}</option>
  </>;
  const WHY = { date: L("geen leesbare datum nie", "no readable date"), amount: L("bedrag kon nie gelees word nie", "amount could not be read"), type: L("nie duidelik of dit geld in of uit is nie", "not clear whether it is money in or out") };
  const date = (value) => new Intl.DateTimeFormat(en ? "en-ZA" : "af-ZA", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));

  return <div className="sheet-import">
    {done && <p className="notice" role="status"><strong>{done}</strong></p>}
    <section className="panel">
      <h2>{L("1. Kies jou spreadsheet", "1. Choose your spreadsheet")}</h2>
      <p className="muted">{L("Jy hoef niks reg te maak nie. Kies die lêer net soos dit is, en die app wys eers vir jou wat dit gevind het. Niks word gestoor voor jy ja sê nie.", "You do not have to tidy anything. Choose the file just as it is, and the app first shows you what it found. Nothing is saved until you say yes.")}</p>
      <label className="upload-box">{reading ? L("Lees jou spreadsheet…", "Reading your spreadsheet…") : L("Kies Excel- of CSV-lêer", "Choose Excel or CSV file")}<input type="file" disabled={busy || reading} accept=".xlsx,.xlsm,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) choose(file); }} /></label>
      {fileName && <p className="muted">{fileName}</p>}
      {problem && <p className="error-note">{problem}</p>}
      <p className="micro-note">{L("Google Sheets: kies File > Download > Microsoft Excel (.xlsx).", "Google Sheets: choose File > Download > Microsoft Excel (.xlsx).")}</p>
      <div className="sheet-template"><span>{L("Is jou syfers baie deurmekaar? Plak dit in ons klaar spreadsheet.", "Are your figures in a real mess? Paste them into our ready-made spreadsheet.")}</span><button type="button" className="secondary-button" onClick={template}>{L("Laai klaar spreadsheet af", "Download ready-made spreadsheet")}</button></div>
    </section>

    {sheets.length > 0 && <section className="panel">
      <h2>{L("2. Kyk of die app reg gelees het", "2. Check that the app read it correctly")}</h2>
      {read.map(({ sheet, entries: found, missing }) => <SheetCard key={sheet.key} {...{ sheet, found, missing, L, date }} on={!off[sheet.key]} single={sheets.length === 1} toggle={() => { setOff((old) => ({ ...old, [sheet.key]: !old[sheet.key] })); setTicks({}); }} change={(values) => change(sheet.key, values)} today={today} />)}
      {currencies.map((currency) => <div className="salary-note" key={currency}><strong>{L(`Van hierdie bedrae wys as ${currency}.`, `Some of these amounts are shown as ${currency}.`)}</strong> {L("Jou boeke is in rand. Watter koers moet die app gebruik?", "Your books are in rand. Which rate should the app use?")}
        <label>{L(`1 ${currency} is hoeveel rand?`, `1 ${currency} is how many rand?`)}<input type="number" min="0" step="0.01" inputMode="decimal" value={rates[currency] ?? ""} onChange={(event) => { setRates((old) => ({ ...old, [currency]: event.target.value })); setTicks({}); }} /></label>
        <button type="button" className="text-button" onClick={() => { setRates((old) => ({ ...old, [currency]: "1" })); setTicks({}); }}>{L("Dit is eintlik rand", "These are really rand")}</button></div>)}
    </section>}

    {sheets.length > 0 && !open.length && !rateMissing && groups.length > 0 && <>
      <section className="panel">
        <div className="panel-heading"><h2>{L("3. Waar hoort dit?", "3. Where does this belong?")}</h2><span className="count-pill">{groups.length}</span></div>
        <p className="muted">{L("Die app het klaar geraai. Verander net wat verkeerd is. Jy kies een keer, en dit geld vir al daardie rye.", "The app has already guessed. Change only what is wrong. You choose once, and it counts for all those rows.")}</p>
        {["in", "out"].map((direction) => { const list = groups.filter((group) => group.direction === direction); return list.length > 0 && <div key={direction} className="sheet-groups"><h3>{direction === "in" ? L("Geld in", "Money in") : L("Geld uit", "Money out")}</h3>
          {(showGroups ? list : list.slice(0, 8)).map((group) => <label key={group.key}><span><strong>{group.name}</strong><small>{group.count} x · {formatCurrency(group.total)}</small></span><select value={choiceOf(group.key)} onChange={(event) => setChoices((old) => ({ ...old, [group.key]: event.target.value }))}>{options(group)}</select></label>)}</div>; })}
        {!showGroups && ["in", "out"].some((direction) => groups.filter((group) => group.direction === direction).length > 8) && <button type="button" className="secondary-button" onClick={() => setShowGroups(true)}>{L(`Wys al ${groups.length}`, `Show all ${groups.length}`)}</button>}
      </section>
      <section className="panel">
        <h2>{L("4. Kyk en stoor", "4. Check and save")}</h2>
        <div className="sheet-sums"><div><small>{L("Geld in", "Money in")}</small><strong>{formatCurrency(sum("in"))}</strong></div><div><small>{L("Geld uit", "Money out")}</small><strong>{formatCurrency(sum("out"))}</strong></div><div><small>{L("Inskrywings", "Entries")}</small><strong>{chosen.length}</strong></div></div>
        {chosen.some((row) => row.fee > 0) && <p className="muted">{L("Fooie wat afgetrek is:", "Fees taken off:")} <strong>{formatCurrency(chosen.reduce((total, row) => total + (row.direction === "in" ? row.fee : 0), 0))}</strong></p>}
        <p className="muted">{L("Vergelyk hierdie totale met jou eie spreadsheet.", "Compare these totals with your own spreadsheet.")} {years.length > 0 && <>{years.length === 1 ? L("Belastingjaar:", "Tax year:") : L("Belastingjare:", "Tax years:")} <strong>{years.join(", ")}</strong>.</>}</p>
        {!existing.data ? <p className="notice">{L("Kyk vir duplikate…", "Checking for duplicates…")}</p> : <div className={duplicates || possible || future ? "import-check" : "import-check ok"}>
          {duplicates > 0 && <p><strong>{L(`${duplicates} is reeds in die app.`, `${duplicates} ${duplicates === 1 ? "is" : "are"} already in the app.`)}</strong> {L("Dit gaan nie weer in nie.", "Nothing goes in twice.")}</p>}
          {possible > 0 && <p><strong>{possible === 1 ? L("1 is dalk 'n duplikaat.", "1 may be a duplicate.") : L(`${possible} is dalk duplikate.`, `${possible} may be duplicates.`)}</strong> {L("Dit is afgeskakel. Merk dit net as dit regtig 'n ander betaling is.", "They are switched off. Tick one only if it is really a different payment.")}</p>}
          {future > 0 && <p><strong>{L(`${future} het 'n datum wat nog moet kom.`, `${future} ${future === 1 ? "has" : "have"} a date in the future.`)}</strong> {L("Dit is afgeskakel. Merk dit as die geld reeds betaal is.", "They are switched off. Tick them if the money was already paid.")}</p>}
          {!duplicates && !possible && !future && <p>{L("Geen duplikate gevind nie.", "No duplicates found.")}</p>}
        </div>}
        {skipped.length > 0 && <details className="sheet-skipped"><summary>{L(`${skipped.length} ${skipped.length === 1 ? "ry is" : "rye is"} uitgelaat. Kyk hoekom.`, `${skipped.length} ${skipped.length === 1 ? "row was" : "rows were"} left out. See why.`)}</summary><ul>{skipped.slice(0, 50).map((row, index) => <li key={index}>{row.sheet}, {L("ry", "row")} {row.line}: {row.text || "-"} ({WHY[row.why]})</li>)}</ul></details>}
        <div className="sheet-rows">{shown.map((row) => <label key={row.fingerprint} className={row.status === "new" && !row.future ? "" : "duplicate-row"}>
          <input type="checkbox" aria-label={`${L("Voer in", "Import")}: ${row.description}`} checked={willImport(row)} disabled={row.status === "duplicate"} onChange={(event) => setTicks((old) => ({ ...old, [row.fingerprint]: event.target.checked }))} />
          <span><strong>{row.description}</strong><small>{date(row.date)} · {row.expense_type === "sars" ? "SARS" : row.expense_type === "giving" ? L("Tiende of skenking", "Tithe or donation") : categoryName(row.category, en)}{row.expense_type === "personal" && !["Salary", "Personal / transfer"].includes(row.category) ? ` · ${L("Persoonlik", "Personal")}` : ""}</small>
            {row.status === "duplicate" && <small className="why">{L("Reeds in die app", "Already in the app")}</small>}{row.status === "possible" && <small className="why">{L("Duplikaat? Reeds aangeteken:", "Duplicate? Already recorded:")} {String(row.match.date).slice(0, 10)} · {appText(row.match.description || row.match.party, en)}</small>}{row.future && <small className="why">{L("Datum moet nog kom", "Date is in the future")}</small>}</span>
          <b className={row.direction}>{row.direction === "in" ? "+" : "-"} {formatCurrency(row.amount)}</b></label>)}</div>
        {rows.length > 12 && <button type="button" className="secondary-button" onClick={() => setShowAll(!showAll)}>{showAll ? L("Wys minder", "Show fewer") : L(`Wys al ${rows.length}`, `Show all ${rows.length}`)}</button>}
        {accounts.data?.length > 0 && <label className="sheet-account">{L("In watter rekening was hierdie geld?", "Which account was this money in?")}<select value={account} onChange={(event) => { setAccountId(event.target.value); setTicks({}); }}>{accounts.data.map((item) => <option key={item.id} value={item.id}>{appText(item.name, en)}</option>)}</select></label>}
        <p className="micro-note">{L("Moenie dieselfde maande ook met 'n bankstaat invoer nie. Kies een van die twee, anders tel jy geld dubbel.", "Do not import the same months from a bank statement as well. Choose one of the two, or money is counted twice.")}</p>
        <button type="button" className="primary-button" disabled={busy || !existing.data || accounts.isLoading || !chosen.length} onClick={() => save.mutate()}>{save.isPending ? L("Besig om te stoor…", "Saving…") : L(`Ja, sit ${chosen.length} ${chosen.length === 1 ? "inskrywing" : "inskrywings"} in`, `Yes, bring in ${chosen.length} ${chosen.length === 1 ? "entry" : "entries"}`)}</button>
        {save.error && <p className="error-note">{save.error.message} {L("Wat reeds gestoor is, is veilig. Druk die knoppie weer; niks gaan twee keer in nie.", "What was already saved is safe. Press the button again; nothing goes in twice.")}</p>}
      </section>
    </>}
    {sheets.length > 0 && !open.length && !rateMissing && !groups.length && <section className="panel"><p className="empty-state">{L("Geen rye met 'n datum en 'n bedrag gevind nie. Maak 'n blad hierbo oop en kies die regte kolomme.", "No rows with a date and an amount were found. Open a sheet above and choose the right columns.")}</p></section>}
    {progress && <div className="sheet-progress" role="status"><p>{progress.undo ? L("Haal uit", "Taking out") : L("Stoor", "Saving")} {progress.done} / {progress.total}. {L("Hou hierdie bladsy oop.", "Keep this page open.")}</p><progress max={progress.total || 1} value={progress.done} /></div>}

    <Imports {...{ batches, existing, busy, undo, L, date }} />
  </div>;
}

function SheetCard({ sheet, found, missing, on, single, toggle, change, L, date, today }) {
  const { map, mode, columns } = sheet, need = on && missing.length > 0;
  const [open, setOpen] = useState(need);
  useEffect(() => { if (need) setOpen(true); }, [need]);
  const title = (column) => `${L("Kolom", "Column")} ${String.fromCharCode(65 + (column.c % 26))}${column.title ? `: ${column.title}` : column.samples.length ? ` (${column.samples.slice(0, 2).join(", ").slice(0, 34)})` : ""}`;
  const pick = (label, role, optional) => <label className={need && ((role === "date" && missing.includes("date")) || (role === "amount" && missing.includes("amount"))) ? "need" : ""}>{label}<select value={map[role]} onChange={(event) => change({ map: { [role]: Number(event.target.value) } })}><option value={-1}>{optional ? L("Nie in my spreadsheet nie", "Not in my spreadsheet") : L("Kies die kolom", "Choose the column")}</option>{columns.filter((column) => column.count || column.title).map((column) => <option key={column.c} value={column.c}>{title(column)}</option>)}</select></label>;
  const setMode = (value) => {
    if (value === "two") return change({ mode: value, map: { in: map.in, out: map.out } });
    return change({ mode: value });
  };
  const now = Number(today.slice(0, 4));
  const ways = [["in", L("Alles is geld wat ingekom het", "Everything is money that came in")], ["out", L("Alles is geld wat uitgegaan het", "Everything is money that went out")], ["sign", L("'n Minus voor die bedrag beteken geld uit", "A minus before the amount means money out")], ["two", L("Daar is een kolom vir geld in en een vir geld uit", "There is one column for money in and one for money out")], ["type", L("'n Ander kolom sê of dit in of uit is", "Another column says whether it is in or out")]];
  return <div className={need ? "sheet-card need" : on ? "sheet-card" : "sheet-card off"}>
    <div className="sheet-card-head">{single ? <strong>{sheet.name}</strong> : <label className="tick"><input type="checkbox" checked={on} onChange={toggle} /><strong>{sheet.name}</strong></label>}
      <span>{!on ? (map.date < 0 && columns.some((column) => column.count > 2 && column.numbers > 0.5) ? L("Geen datums gevind nie, word uitgelaat", "No dates found, left out") : L("Word uitgelaat", "Left out")) : need ? L("Die app het jou hulp nodig", "The app needs your help") : `${found.length} ${found.length === 1 ? L("ry gevind", "row found") : L("rye gevind", "rows found")}`}</span></div>
    {on && !need && found.length > 0 && <ul className="sheet-sample">{found.slice(0, 3).map((entry, index) => <li key={index}><span>{date(entry.date)}</span><span>{entry.description}</span><b className={entry.direction}>{entry.direction === "in" ? L("In", "In") : L("Uit", "Out")} {Math.abs(entry.signed).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}</b></li>)}</ul>}
    {on && <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? L("Maak toe", "Close") : L("Is dit verkeerd? Kies self die kolomme", "Is this wrong? Choose the columns yourself")}</button>}
    {on && open && <div className="sheet-columns">
      {pick(L("Waar is die datum?", "Where is the date?"), "date", Boolean(sheet.month && sheet.year))}
      {pick(L("Waar staan waarvoor dit was?", "Where does it say what it was for?"), "description", true)}
      {pick(L("Nog 'n kolom met besonderhede?", "Another column with details?"), "extra", true)}
      {pick(L("Waar is die kategorie?", "Where is the category?"), "category", true)}
      <fieldset className={need && missing.includes("mode") ? "need" : ""}><legend>{L("Hoe weet ons of dit geld in of geld uit is?", "How do we know whether it is money in or money out?")}</legend>{ways.map(([value, label]) => <label className="tick" key={value}><input type="radio" name={`mode-${sheet.key}`} checked={mode === value} onChange={() => setMode(value)} /><span>{label}</span></label>)}</fieldset>
      {mode === "two" ? <>{pick(L("Waar is geld in?", "Where is money in?"), "in")}{pick(L("Waar is geld uit?", "Where is money out?"), "out")}</> : pick(L("Waar is die bedrag?", "Where is the amount?"), "amount")}
      {mode !== "out" && columns.some((column) => column.count && column.numbers > 0.5) && pick(L("Fooie wat afgetrek is (PayPal, bank)?", "Fees taken off (PayPal, bank)?"), "fee", true)}
      {mode === "type" && pick(L("Watter kolom sê in of uit?", "Which column says in or out?"), "type")}
      {(missing.includes("year") || sheet.askYear) && <label className={missing.includes("year") ? "need" : ""}>{sheet.nextYear?.length ? L("In watter jaar begin hierdie maande?", "In which year do these months start?") : L("Watter jaar is dit?", "Which year is this?")}<select value={sheet.year || ""} onChange={(event) => change({ year: Number(event.target.value), askYear: true })}><option value="">{L("Kies die jaar", "Choose the year")}</option>{Array.from({ length: 8 }, (_, i) => now - i).map((year) => <option key={year} value={year}>{year}</option>)}</select></label>}
    </div>}
  </div>;
}

function Imports({ batches, existing, busy, undo, L, date }) {
  const here = useMemo(() => new Set((existing.data || []).map((tx) => tx.id)), [existing.data]);
  const list = (batches.data || []).map((batch) => ({ ...batch, left: (batch.ids || []).filter((item) => here.has(item)).length })).filter((batch) => batch.left).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!list.length) return null;
  return <section className="panel"><h2>{L("Spreadsheets wat jy ingebring het", "Spreadsheets you brought in")}</h2>
    <div className="record-list">{list.map((batch) => <div className="record-row" key={batch.row}><div><strong>{batch.file}</strong><small>{date(String(batch.at).slice(0, 10))} · {batch.left} {batch.left === 1 ? L("inskrywing", "entry") : L("inskrywings", "entries")}</small></div>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => { if (window.confirm(L(`Haal al ${batch.left} inskrywings van "${batch.file}" weer uit? Ook dié wat jy daarna verander het. Jou ander inligting bly net so.`, `Take out all ${batch.left} entries from "${batch.file}" again? Also the ones you changed afterwards. Your other information stays as it is.`))) undo.mutate(batch); }}>{L("Haal hierdie invoer weer uit", "Take this import out again")}</button></div>)}</div>
    {undo.error && <p className="error-note">{undo.error.message}</p>}
  </section>;
}
