import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useSupplierBills } from "@/components/SupplierBills";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useYear } from "@/lib/YearContext";
import { formatCurrency } from "@/lib/format";
import { ageing, BUCKETS, categoryName, FEES, statement, yearMonths } from "@/lib/statement";
import { classifiedAmount, transactionParts } from "@/lib/splitTransactions";
import { inTaxYear, taxYearRange, todayIso } from "@/lib/tax";
import { appText } from "@/lib/words";
import { bookkeeperZip, reportWorkbook } from "@/lib/reportFiles";
import { saveFile } from "@/lib/xlsx";

export function ReportsPage() {
  const { activeBusiness } = useBusinesses();
  const { language } = useLanguage();
  const { year, current } = useYear();
  const en = language === "en";
  const L = (af, english) => (en ? english : af);
  const id = activeBusiness?.id;
  const today = todayIso(), thisMonth = today.slice(0, 7);
  const [view, setView] = useState("money");
  const [month, setMonth] = useState(thisMonth);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => { setMonth(year === current ? todayIso().slice(0, 7) : "year"); }, [year, current]);

  const transactionsQ = useQuery({ queryKey: ["transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const invoicesQ = useQuery({ queryKey: ["report-invoices", id], enabled: Boolean(id), queryFn: () => base44.entities.Invoice.filterAll({ business_id: id }, "-issue_date") });
  const paidQ = useQuery({ queryKey: ["report-customer-payments", id], enabled: Boolean(id), queryFn: () => base44.entities.Payment.filterAll({ business_id: id }) });
  const suppliersQ = useQuery({ queryKey: ["suppliers", id], enabled: Boolean(id), queryFn: () => base44.entities.Supplier.filter({ business_id: id }, "name") });
  const accountsQ = useQuery({ queryKey: ["accounts", id], enabled: Boolean(id), queryFn: () => base44.entities.Account.filter({ business_id: id }, "name") });
  const bills = useSupplierBills(id);

  const months = useMemo(() => yearMonths(year), [year]);
  const transactions = useMemo(() => (transactionsQ.data || []).filter((tx) => inTaxYear(tx.date, year)), [transactionsQ.data, year]);
  const soFar = year === current ? months.filter((key) => key <= thisMonth) : months;
  const whole = month === "year" || !months.includes(month);
  const ytdMonths = whole ? soFar : months.slice(0, months.indexOf(month) + 1);
  const one = useMemo(() => statement(transactions, whole ? ytdMonths : [month]), [transactions, month, whole, ytdMonths.join()]);
  const total = useMemo(() => statement(transactions, ytdMonths), [transactions, ytdMonths.join()]);
  const perMonth = useMemo(() => months.map((key) => ({ key, ...statement(transactions, [key]) })), [transactions, months]);

  const owedToMe = useMemo(() => {
    const paid = new Map();
    for (const row of paidQ.data || []) paid.set(row.invoice_id, (paid.get(row.invoice_id) || 0) + Number(row.amount || 0));
    return ageing((invoicesQ.data || []).filter((x) => !["paid", "draft", "cancelled"].includes(x.status)).map((x) => ({ id: x.id, who: x.customer_name || L("Kliënt", "Customer"), number: x.number || x.invoice_number, due_date: x.due_date, issue_date: x.issue_date, total: Number(x.total || 0), remaining: Math.max(0, Number(x.total || 0) - Math.max(Number(x.amount_paid || 0), paid.get(x.id) || 0)) })).filter((x) => x.remaining > 0), today);
  }, [invoicesQ.data, paidQ.data, today, language]);
  const suppliers = new Map((suppliersQ.data || []).map((row) => [row.id, row.name]));
  const iOwe = ageing(bills.open.map((x) => ({ id: x.id, who: suppliers.get(x.supplier_id) || L("Verskaffer", "Supplier"), number: x.bill_number, due_date: x.due_date, issue_date: x.issue_date, total: Number(x.total || 0), remaining: x.remaining })), today);

  if (!activeBusiness) return <main className="page-wrap"><h1>{L("Verslae", "Reports")}</h1><p>{L("Skep eers 'n besigheid.", "Create a business first.")}</p></main>;

  const locale = en ? "en-ZA" : "af-ZA";
  const monthName = (key, style = "long") => new Intl.DateTimeFormat(locale, { month: style }).format(new Date(`${key}-01T00:00:00`));
  const withYear = (key) => `${monthName(key)} ${key.slice(0, 4)}`;
  const day = (value) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`));
  const range = taxYearRange(year);
  const yearTitle = L(`Hele jaar ${year}`, `Whole year ${year}`);
  const yearText = year === current ? L("Jaar tot nou", "Year so far") : L("Hele jaar", "Whole year");
  const ytdText = whole ? yearText : L(`Jaar tot einde ${monthName(month)}`, `Year to end of ${monthName(month)}`);
  const loading = transactionsQ.isLoading || invoicesQ.isLoading || paidQ.isLoading || suppliersQ.isLoading || bills.isLoading;
  const error = transactionsQ.error || invoicesQ.error || paidQ.error || suppliersQ.error || bills.error;
  const own = transactions.filter((x) => ytdMonths.includes(String(x.date).slice(0, 7)) && x.account_id).reduce((sum, x) => { sum[x.direction === "in" ? "in" : "out"] += classifiedAmount(x, "personal"); return sum; }, { in: 0, out: 0 });
  const unsure = transactions.filter((x) => transactionParts(x).some((part) => part.classification === "uncertain")).length;
  const slug = activeBusiness.name.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "Besigheid";

  const run = (name, job) => async () => { setBusy(name); setProblem(""); try { await job(); } catch (issue) { setProblem(issue.message); } finally { setBusy(""); } };
  const workbook = () => reportWorkbook({ en, business: activeBusiness.name, year, range, months, perMonth, transactions, accounts: accountsQ.data || [], owedToMe, iOwe, today });
  const excel = run("excel", async () => saveFile(workbook(), `Biz-Snapshot-${slug}-${year}.xlsx`));
  const zip = run("zip", async () => saveFile(await bookkeeperZip({ en, business: activeBusiness, year, range, months, perMonth, transactions, accounts: accountsQ.data || [], workbook: workbook() }), `Biz-Snapshot-${slug}-${L("boekhouer", "bookkeeper")}-${year}.zip`));
  const tabs = [["money", L("My geld", "My money")], ["tome", L("Wie skuld my?", "Who owes me?")], ["byme", L("Wie skuld ek?", "Who do I owe?")], ["files", L("Vir my boekhouer", "For my bookkeeper")]];
  const printTitle = view === "money" ? (whole ? `${yearTitle}` : withYear(month)) : `${tabs.find(([key]) => key === view)[1]} · ${day(today)}`;

  return <main className="page-wrap reports">
    <header className="page-heading"><div><p className="eyebrow">{L("VERSLAE", "REPORTS")}</p><h1>{L("Hoe gaan dit met jou besigheid?", "How is your business doing?")}</h1><p className="muted">{L("Kyk wat ingekom het, wat uitgegaan het en wat oorgebly het.", "See what came in, what went out and what is left.")}</p></div></header>
    <div className="tax-tabs" role="tablist">{tabs.map(([key, text]) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "active" : ""} onClick={() => setView(key)}>{text}</button>)}</div>
    {problem && <p className="error-note">{problem}</p>}
    {loading ? <p className="loading-card">{L("Laai jou verslag…", "Loading your report…")}</p> : error ? <p className="error-note">{error.message}</p> : <div className="report-print">
      <div className="print-head"><strong>{activeBusiness.name}</strong><span>{printTitle}</span></div>

      {view === "money" && <>
        <div className="month-picker" role="group" aria-label={L("Kies 'n maand", "Choose a month")}>
          <button type="button" aria-pressed={whole} className={whole ? "active wide" : "wide"} onClick={() => setMonth("year")}>{yearText}</button>
          {months.map((key) => <button key={key} type="button" aria-pressed={month === key} title={withYear(key)} disabled={!soFar.includes(key)} className={month === key ? "active" : ""} onClick={() => setMonth(key)}>{monthName(key, "short").replace(".", "")}</button>)}
        </div>

        <section className="profit-cards">
          {!whole && <Profit label={withYear(month)} data={one} L={L} />}
          <Profit label={ytdText} data={total} L={L} second={!whole} />
        </section>
        {unsure > 0 && <p className="check-note no-print">{unsure === 1 ? L("1 transaksie is as Onseker gemerk en tel nie hier nie.", "1 transaction is marked Uncertain and is not counted here.") : L(`${unsure} transaksies is as Onseker gemerk en tel nie hier nie.`, `${unsure} transactions are marked Uncertain and are not counted here.`)} <Link to="/transaksies" search={{ view: "all" }} className="text-button">{L("Maak dit reg", "Fix it")}</Link></p>}

        <section className="panel statement">
          <div className="panel-heading"><h2>{whole ? yearTitle : withYear(month)}</h2><Actions L={L} busy={busy} excel={excel} /></div>
          <table><thead><tr><th><span className="hint">{L("Klik op 'n reël om meer te sien", "Click a line to see more")}</span></th>{!whole && <th>{monthName(month)}</th>}<th>{ytdText}</th></tr></thead>
            <Lines title={L("Wat het ingekom", "What came in")} part="in" one={one} total={total} whole={whole} sum="income" sumText={L("Totaal wat ingekom het", "Total that came in")} en={en} L={L} empty={L("Niks het ingekom nie", "Nothing came in")} />
            <Lines title={L("Wat het uitgegaan", "What went out")} part="out" one={one} total={total} whole={whole} sum="costs" sumText={L("Totaal wat uitgegaan het", "Total that went out")} en={en} L={L} empty={L("Niks het uitgegaan nie", "Nothing went out")} />
            <tbody><tr className="left-over"><th>{L("Wat het oorgebly (wins)", "What is left (profit)")}</th>{!whole && <td>{formatCurrency(one.profit)}</td>}<td>{formatCurrency(total.profit)}</td></tr></tbody>
          </table>
          {own.in + own.out > 0 && <p className="micro-note">{L("Jou persoonlike geld tel nie hier nie.", "Your personal money is not counted here.")} {ytdText}: {L("ingesit", "put in")} {formatCurrency(own.in)}, {L("uitgehaal", "taken out")} {formatCurrency(own.out)}.</p>}
        </section>

        <MonthTable months={perMonth} soFar={soFar} picked={month} onPick={setMonth} name={withYear} L={L} />
      </>}

      {view === "tome" && <Ageing data={owedToMe} L={L} day={day} busy={busy} excel={excel} title={L("Kliënte wat my nog moet betaal", "Customers who still have to pay me")} who={L("Kliënt", "Customer")} none={L("Niemand skuld jou nou geld nie.", "Nobody owes you money right now.")} sentence={L(`Kliënte skuld jou altesaam ${formatCurrency(owedToMe.total)}.`, `Customers owe you ${formatCurrency(owedToMe.total)} in total.`)} link={<Link to="/klante" className="text-button no-print">{L("Gaan na Fakture", "Go to Invoices")}</Link>} />}
      {view === "byme" && <Ageing data={iOwe} L={L} day={day} busy={busy} excel={excel} title={L("Verskaffers wat ek nog moet betaal", "Suppliers I still have to pay")} who={L("Verskaffer", "Supplier")} none={L("Jy skuld nou geen verskaffer geld nie.", "You do not owe any supplier right now.")} sentence={L(`Jy skuld verskaffers altesaam ${formatCurrency(iOwe.total)}.`, `You owe suppliers ${formatCurrency(iOwe.total)} in total.`)} link={<Link to="/verskaffers" className="text-button no-print">{L("Gaan na Verskaffers", "Go to Suppliers")}</Link>} />}

      {view === "files" && <section className="panel"><h2>{L("Alles vir jou boekhouer, in een lêer", "Everything for your bookkeeper, in one file")}</h2>
        <p className="muted">{L(`Vir ${day(range.from)} tot ${day(range.to)}. Kies 'n ander jaar bo-aan.`, `For ${day(range.from)} to ${day(range.to)}. Choose another year at the top.`)}</p>
        <ul className="plain-list"><li>{L("Jou Excel-verslag met elke maand", "Your Excel report with every month")}</li><li>{L("Al jou transaksies", "All your transactions")}</li><li>{L("Die strokies wat jy opgelaai het", "The receipts you uploaded")}</li></ul>
        <div className="form-actions"><button className="primary-button" type="button" onClick={zip} disabled={Boolean(busy) || !transactions.length}>{busy === "zip" ? L("Maak gereed…", "Preparing…") : L("Laai alles af (ZIP)", "Download everything (ZIP)")}</button></div>
        {!transactions.length && <p className="micro-note">{L(`Geen transaksies vir ${year} nie.`, `No transactions for ${year}.`)}</p>}
      </section>}
    </div>}
  </main>;
}

function Actions({ L, busy, excel }) {
  return <div className="report-actions no-print"><button type="button" className="secondary-button" onClick={() => window.print()}>{L("Druk of stoor as PDF", "Print or save as PDF")}</button><button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={excel}>{busy === "excel" ? L("Maak gereed…", "Preparing…") : L("Laai af in Excel", "Download in Excel")}</button></div>;
}
function Profit({ label, data, L, second }) {
  const loss = data.profit < 0;
  return <article className={`profit-card${loss ? " loss" : ""}${second ? " second" : ""}`}><small>{label}</small><p>{loss ? L("Verlies", "Loss") : L("Wins", "Profit")}</p><strong>{formatCurrency(Math.abs(data.profit))}</strong>
    <span>{formatCurrency(data.income)} {L("in", "in")} · {formatCurrency(data.costs)} {L("uit", "out")}</span></article>;
}
function Lines({ title, part, one, total, whole, sum, sumText, en, L, empty }) {
  const [open, setOpen] = useState("");
  const rows = total[part], shown = new Map(one[part].map((row) => [row.key, row]));
  const name = (key) => key === FEES ? L("Fooie afgetrek (bv. PayPal)", "Fees deducted (e.g. PayPal)") : categoryName(key, en);
  return <tbody><tr className="group"><th colSpan={whole ? 2 : 3}>{title}</th></tr>
    {!rows.length && <tr><td className="muted" colSpan={whole ? 2 : 3}>{empty}</td></tr>}
    {rows.map((row) => {
      const items = (whole ? row : shown.get(row.key))?.items || [];
      return <Fragment key={row.key}><tr className="line"><td><button type="button" aria-expanded={open === row.key} onClick={() => setOpen(open === row.key ? "" : row.key)}>{name(row.key)}</button></td>{!whole && <td>{formatCurrency(shown.get(row.key)?.amount || 0)}</td>}<td>{formatCurrency(row.amount)}</td></tr>
        {open === row.key && <tr className="detail"><td colSpan={whole ? 2 : 3}>{!items.length ? <span>{L("Niks in hierdie maand nie.", "Nothing in this month.")}</span> : <ul>{[...items].sort((a, b) => String(b.tx.date).localeCompare(String(a.tx.date))).map((item, i) => <li key={i}><span>{String(item.tx.date).slice(0, 10)}</span><span>{appText(item.tx.description || item.tx.party, en)}{item.tx.party && item.tx.party !== item.tx.description ? ` · ${item.tx.party}` : ""}</span><b>{formatCurrency(item.amount)}</b></li>)}</ul>}</td></tr>}</Fragment>;
    })}
    <tr className="sum"><th>{sumText}</th>{!whole && <td>{formatCurrency(one[sum])}</td>}<td>{formatCurrency(total[sum])}</td></tr></tbody>;
}
// One row per month with a bar for what was left, so good and weak months stand out. The figures are always written next to it.
function MonthTable({ months, soFar, picked, onPick, name, L }) {
  const rows = months.filter((row) => soFar.includes(row.key));
  const biggest = Math.max(1, ...rows.map((row) => Math.abs(row.profit)));
  const anyLoss = rows.some((row) => row.profit < 0);
  return <section className="panel month-table"><h2>{L("Maand vir maand", "Month by month")}</h2><p className="muted no-print">{L("Klik op 'n maand om dit hierbo te sien.", "Click a month to see it above.")}</p>
    <div className="table-wrap"><table><thead><tr><th>{L("Maand", "Month")}</th><th>{L("In", "In")}</th><th>{L("Uit", "Out")}</th><th>{L("Oorgebly", "Left over")}</th><th className="bar-cell" aria-hidden="true" /></tr></thead><tbody>
      {rows.map((row) => <tr key={row.key} className={picked === row.key ? "picked" : ""} title={`${name(row.key)}: ${formatCurrency(row.profit)}`}><td><button type="button" onClick={() => { onPick(row.key); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{name(row.key)}</button><small className="phone-only">{formatCurrency(row.income)} {L("in", "in")} · {formatCurrency(row.costs)} {L("uit", "out")}</small></td><td>{formatCurrency(row.income)}</td><td>{formatCurrency(row.costs)}</td><td><strong>{formatCurrency(row.profit)}</strong>{row.profit < 0 && <small>{L("Verlies", "Loss")}</small>}</td>
        <td className="bar-cell" aria-hidden="true"><div className={anyLoss ? "bar split" : "bar"}>{row.profit !== 0 && <i className={row.profit < 0 ? "loss" : ""} style={{ width: `${Math.max(1.5, (Math.abs(row.profit) / biggest) * (anyLoss ? 50 : 100))}%` }} />}</div></td></tr>)}
    </tbody></table></div></section>;
}
function Ageing({ data, L, day, busy, excel, title, who, none, sentence, link }) {
  const names = { current: L("Nog nie laat nie", "Not late yet"), d30: L("1 tot 30 dae laat", "1 to 30 days late"), d60: L("31 tot 60 dae laat", "31 to 60 days late"), d90: L("61 tot 90 dae laat", "61 to 90 days late"), older: L("Meer as 90 dae laat", "More than 90 days late") };
  return <section className="panel ageing"><div className="panel-heading"><div><h2>{title}</h2><p className="muted">{L("Soos dit vandag is, alle jare saam.", "As it is today, all years together.")}</p></div><Actions L={L} busy={busy} excel={excel} /></div>
    {!data.people.length ? <p className="empty-state">{none}</p> : <>
      <p className="owe-line"><strong>{sentence}</strong> {data.late > 0 ? L(`${formatCurrency(data.late)} daarvan is laat.`, `${formatCurrency(data.late)} of that is late.`) : L("Niks daarvan is laat nie.", "None of it is late.")}</p>
      <div className="bucket-tiles">{BUCKETS.map((key) => <div key={key} className={data[key] > 0 ? `has ${key}` : ""}><small>{names[key]}</small><strong>{formatCurrency(data[key])}</strong></div>)}</div>
      <div className="table-wrap age-matrix"><table><thead><tr><th>{who}</th>{BUCKETS.map((key) => <th key={key}>{names[key]}</th>)}<th>{L("Totaal", "Total")}</th></tr></thead><tbody>{data.people.map((row) => <tr key={row.who}><td><strong>{row.who}</strong></td>{BUCKETS.map((key) => <td key={key}>{row[key] ? formatCurrency(row[key]) : "–"}</td>)}<td><strong>{formatCurrency(row.total)}</strong></td></tr>)}<tr className="sum"><th>{L("Totaal", "Total")}</th>{BUCKETS.map((key) => <td key={key}>{formatCurrency(data[key])}</td>)}<td>{formatCurrency(data.total)}</td></tr></tbody></table></div>
      <h3 className="reserve-history">{L("Elke faktuur", "Every invoice")}</h3>
      {data.people.map((row) => <div className="owe-person" key={row.who}><header><strong>{row.who}</strong><b>{formatCurrency(row.total)}</b></header><ul>{row.items.map((item) => <li key={item.id}><span>{item.number}<small>{item.due ? `${item.due_date ? L("Betaal voor", "Due") : L("Faktuurdatum", "Invoice date")} ${day(item.due)}` : ""}</small></span><em className={item.bucket}>{item.late <= 0 ? names.current : item.late === 1 ? L("1 dag laat", "1 day late") : L(`${item.late} dae laat`, `${item.late} days late`)}</em><b>{formatCurrency(item.remaining)}</b></li>)}</ul></div>)}
    </>}{link}</section>;
}
