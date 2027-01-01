import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import { useSearch } from "@tanstack/react-router";
import { TaxCalculator } from "@/components/TaxCalculator";
import { countdown, deadlineText, longDate } from "@/components/TaxReminder";
import { deadlines, inTaxYear, selectableTaxYears, TAX_TABLES, taxYearOf, taxYearRange, todayIso } from "@/lib/tax";

const label = (language, af, en) => (language === "en" ? en : af);

export function SarsPage() {
  const { activeBusiness, businesses } = useBusinesses();
  const today = todayIso();
  const years = selectableTaxYears(today);
  const asked = Number(useSearch({ strict: false }).year);
  const [picked, setPicked] = useState(null);
  const [view, setView] = useState("tax");
  const year = picked ?? (years.includes(asked) ? asked : taxYearOf(today));
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [reserveDate, setReserveDate] = useState(new Date().toISOString().slice(0, 10));
  const [reserveAmount, setReserveAmount] = useState("");
  const [reserveNote, setReserveNote] = useState("");
  const [reserveEntryType, setReserveEntryType] = useState("payment");
  const [editingReserve, setEditingReserve] = useState(null);
  const query = useQuery({
    queryKey: ["sars-transactions", id],
    enabled: Boolean(id),
    queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }),
  });
  const reserves = useQuery({
    queryKey: ["reserve-payments", id, "sars"],
    enabled: Boolean(id),
    queryFn: () => base44.entities.ReservePayment.filter({ business_id: id, reserve_type: "sars" }, "-date"),
  });
  const reserveSave = useMutation({
    mutationFn: () => {
      const value = Number(reserveAmount);
      if (!(value > 0)) throw new Error(language === "en" ? "Enter an amount greater than zero." : "Voer 'n bedrag groter as nul in.");
      const payload = { business_id: id, reserve_type: "sars", date: reserveDate, amount: Math.round(value * 100) / 100, note: reserveNote.trim(), entry_type: reserveEntryType };
      return editingReserve
        ? base44.entities.ReservePayment.update(editingReserve.id, payload)
        : base44.entities.ReservePayment.create(payload);
    },
    onSuccess: async () => {
      const savedYear = taxYearOf(reserveDate);
      if (years.includes(savedYear)) setPicked(savedYear);
      await qc.invalidateQueries({ queryKey: ["reserve-payments", id, "sars"] });
      setReserveAmount(""); setReserveNote(""); setReserveEntryType("payment"); setEditingReserve(null);
    },
  });
  const startReserveEdit = (item) => {
    setEditingReserve(item); setReserveDate(item.date || new Date().toISOString().slice(0, 10));
    setReserveAmount(String(item.amount ?? "")); setReserveNote(item.note || "");
    setReserveEntryType(item.entry_type || "payment");
  };
  const cancelReserveEdit = () => {
    setEditingReserve(null); setReserveAmount(""); setReserveNote(""); setReserveEntryType("payment");
    setReserveDate(new Date().toISOString().slice(0, 10));
  };
  // Only this tax year counts (1 March to the end of February).
  const transactions = (query.data || []).filter((item) => inTaxYear(item.date, year));
  const { income, fees } = businessIncomeAndFees(transactions);
  const expenses = expenseTotals(transactions).business;
  const profit = income - fees - expenses;
  const plannedReserve = Math.max(0, profit) * Number(activeBusiness?.sars_reserve_rate ?? 0.25);
  const reserveRows = (reserves.data || []).filter((item) => inTaxYear(item.date, year));
  const reservePaid = reserveRows.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const reserveRemaining = plannedReserve - reservePaid;
  const otherYear = years.find((item) => item !== year && (query.data || []).some((tx) => inTaxYear(tx.date, item)));
  const range = taxYearRange(year);
  const table = TAX_TABLES[year];
  const L = (af, en) => label(language, af, en);
  const views = [["tax", L("My belasting", "My tax")], ["reserve", L("Geld opsy", "Money set aside")], ["dates", L("Datums", "Dates")], ["info", L("Tabelle en inligting", "Tables and information")]];

  if (!activeBusiness) return <main className="page-wrap"><h1>{t("sars.title")}</h1><p>{t("sars.createFirst")}</p></main>;

  return (
    <main className="page-wrap">
      <header className="page-heading">
        <div><p className="eyebrow">SARS · {language === "en" ? "TAX YEAR" : "BELASTINGJAAR"} {year}</p><h1>{t("sars.title")}</h1><p className="muted">{t("sars.subtitle")}</p></div>
        <label className="tax-year-picker">{L("Belastingjaar", "Tax year")}<select value={year} onChange={(event) => setPicked(Number(event.target.value))}>{years.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </header>

      {query.isLoading ? <p className="loading-card">{t("sars.loading")}</p> : query.error ? <p className="error-note">{query.error.message}</p> : (
        <>
          <div className="tax-tabs" role="tablist">{views.map(([key, text]) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "active" : ""} onClick={() => setView(key)}>{text}</button>)}</div>
          {view === "tax" && <>
          <div className="notice"><strong>{L(`Belastingjaar ${year}: ${formatDate(range.from)} tot ${formatDate(range.to)}.`, `${year} tax year: ${formatDate(range.from)} to ${formatDate(range.to)}.`)}</strong> {L("Net transaksies tussen hierdie datums word getel.", "Only transactions between these dates are counted.")}</div>
          {!transactions.length && <div className="notice tax-empty"><strong>{L(`Jy het geen transaksies vir ${year} in hierdie besigheid nie.`, `This business has no transactions for ${year}.`)}</strong> {otherYear ? <>{L("Jou ander transaksies is nog veilig in die app.", "Your other transactions are still safe in the app.")} <button type="button" className="text-button" onClick={() => setPicked(otherYear)}>{L(`Wys ${otherYear}`, `Show ${otherYear}`)}</button></> : L("Voeg transaksies by of voer 'n bankstaat in om jou belasting te bereken.", "Add transactions or import a bank statement to calculate your tax.")}</div>}
          <section className="stats-grid tax-totals">
            <Stat label={t("sars.income")} value={income} />
            <Stat label={t("sars.expenses")} value={expenses + fees} />
            <Stat label={t("sars.profit")} value={profit} highlight />
          </section>
          <TaxCalculator key={`${id}-${year}`} business={activeBusiness} businessCount={businesses.length} year={year} today={today} transactions={transactions} income={income} costs={expenses + fees} profit={profit} />
          </>}

          {view === "reserve" && <section className="panel">
            <h2>{language === "en" ? "SARS reserve tracker" : "SARS-reserwe tracker"}</h2>
            <p className="muted">{language === "en" ? "Track the amount planned, paid to SARS, and transferred into your SARS savings account. Both entries reduce the remaining reserve, but are shown separately." : "Hou rekord van die bedrag wat jy beplan om opsy te sit, aan SARS betaal het, en na jou SARS-spaarrekening oorgeplaas het. Albei verminder die bedrag wat oorbly, maar word apart gewys."}</p>
            <div className="stats-grid compact-stats">
              <Stat label={language === "en" ? "Planned SARS reserve" : "Beplande SARS-reserwe"} value={plannedReserve} />
              <Stat label={language === "en" ? "Paid / transferred" : "Betaal / oorgeplaas"} value={reservePaid} />
              <Stat label={language === "en" ? "Remaining" : "Oorbly"} value={reserveRemaining} highlight />
            </div>
            <div className="record-list">
              <div className="record-row"><div><strong>{language === "en" ? "Paid to SARS" : "Aan SARS betaal"}</strong></div><b>{formatCurrency(reserveRows.filter(x => (x.entry_type || "payment") === "payment").reduce((sum,x)=>sum+Number(x.amount||0),0))}</b></div>
              <div className="record-row"><div><strong>{language === "en" ? "Transferred to SARS savings" : "Na SARS-spaarrekening oorgeplaas"}</strong></div><b>{formatCurrency(reserveRows.filter(x => x.entry_type === "transfer").reduce((sum,x)=>sum+Number(x.amount||0),0))}</b></div>
            </div>
            <form className="form-grid" onSubmit={(event) => { event.preventDefault(); reserveSave.mutate(); }}>
              <label>{language === "en" ? "Entry type" : "Tipe inskrywing"}<select value={reserveEntryType} onChange={(event)=>setReserveEntryType(event.target.value)}>
                <option value="payment">{language === "en" ? "Payment to SARS" : "Betaling aan SARS"}</option>
                <option value="transfer">{language === "en" ? "Transfer to SARS savings" : "Oorplasing na SARS-spaarrekening"}</option>
              </select></label>
              <label>{language === "en" ? "Date" : "Datum"}<input type="date" required value={reserveDate} onChange={(event)=>setReserveDate(event.target.value)} /></label>
              <label>{language === "en" ? "Amount (R)" : "Bedrag (R)"}<input type="number" min="0.01" step="0.01" required value={reserveAmount} onChange={(event)=>setReserveAmount(event.target.value)} /></label>
              <label className="form-field-wide">{language === "en" ? "Note" : "Nota"}<input value={reserveNote} onChange={(event)=>setReserveNote(event.target.value)} /></label>
              {reserveDate && !inTaxYear(reserveDate, year) && <p className="notice form-field-wide">{L(`Hierdie datum val in belastingjaar ${taxYearOf(reserveDate)}. Die inskrywing word daar gestoor en gewys, nie by ${year} nie.`, `This date falls in the ${taxYearOf(reserveDate)} tax year. The entry will be saved and shown there, not under ${year}.`)}</p>}
              <div className="form-actions">
                <button className="primary-button" disabled={reserveSave.isPending}>{reserveSave.isPending ? (language === "en" ? "Saving…" : "Stoor…") : editingReserve ? (language === "en" ? "Update entry" : "Werk inskrywing by") : (language === "en" ? "Save entry" : "Stoor inskrywing")}</button>
                {editingReserve && <button type="button" className="secondary-button" onClick={cancelReserveEdit}>{language === "en" ? "Cancel" : "Kanselleer"}</button>}
              </div>
            </form>
            {reserveSave.error && <p className="error-note">{reserveSave.error.message}</p>}
            {reserves.error && <p className="error-note">{reserves.error.message}</p>}
            <h3 className="reserve-history">{language === "en" ? "Reserve history" : "Reserwegeskiedenis"}</h3>
            {reserves.isLoading ? <p>{language === "en" ? "Loading…" : "Laai…"}</p> : !reserveRows.length ? <p className="empty-state">{language === "en" ? "No SARS entries recorded yet." : "Nog geen SARS-inskrywings aangeteken nie."}</p> : (
              <div className="record-list">{reserveRows.map(item => <div className="record-row" key={item.id}>
                <div><strong>{formatDate(item.date)} · {item.entry_type === "transfer" ? (language === "en" ? "Transfer to savings" : "Oorplasing na spaargeld") : (language === "en" ? "Payment to SARS" : "Betaling aan SARS")}</strong><small>{item.note}</small></div>
                <b>{formatCurrency(item.amount)}</b>
                <button type="button" className="secondary-button compact" onClick={()=>startReserveEdit(item)}>{language === "en" ? "Edit" : "Wysig"}</button>
              </div>)}</div>
            )}
          </section>}

          {view === "dates" && <section className="panel">
            <h2>{L("Belangrike SARS-datums", "Important SARS dates")}</h2>
            <p className="muted">{L("Vir voorlopige belastingbetalers. Die app herinner jou ook voor elke datum.", "For provisional taxpayers. The app also reminds you before each date.")}</p>
            <div className="record-list">{deadlines(today).filter((item) => item.daysLeft >= 0).slice(0, 5).map((item) => { const [title] = deadlineText(item, language); return <div className="record-row" key={item.id}><div><strong>{title}</strong><small>{longDate(item.date, language)}</small></div><b>{countdown(item.daysLeft, language)}</b></div>; })}</div>
            <p className="micro-note">{L("SARS kondig elke jaar die datum vir die jaarlikse opgawe (ITR12) aan. Dit word hier bygevoeg sodra dit bekend is. Bevestig altyd die datum op SARS se webwerf.", "SARS announces the date for the annual return (ITR12) each year. It is added here once known. Always confirm the date on the SARS website.")}</p>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/personal-income-tax/filing-season/" target="_blank" rel="noreferrer">SARS: Filing Season ↗</a> · <a className="text-button" href="https://www.sars.gov.za/types-of-tax/provisional-tax/" target="_blank" rel="noreferrer">{L("SARS: voorlopige belasting ↗", "SARS: provisional tax ↗")}</a></p>
          </section>}

          {view === "info" && <>
          {table && <section className="panel">
            <h2>{L(`Individuele inkomstebelastingtabel – ${year}`, `Individual income tax table – ${year}`)}</h2><p className="muted">{t("sars.bracketsNote")}</p>
            <div className="table-wrap"><table><thead><tr><th>{t("sars.taxableIncome")}</th><th>{t("sars.calculation")}</th><th>{t("sars.marginal")}</th></tr></thead>
              <tbody>{table.brackets.map(([from, base, rate], index) => { const next = table.brackets[index + 1]?.[0]; return <tr key={from}><td>{next ? `${formatCurrency(from ? from + 1 : 0)} – ${formatCurrency(next)}` : `${formatCurrency(from + 1)} ${L("en hoër", "and above")}`}</td><td>{formatCurrency(base)} + {Math.round(rate * 100)}% {L("bo", "above")} {formatCurrency(from)}</td><td>{Math.round(rate * 100)}%</td></tr>; })}</tbody>
            </table></div>
            <div className="record-list">
              <div className="record-row"><div><strong>{t("sars.primary")}</strong><small>{t("sars.allIndividuals")}</small></div><b>{formatCurrency(table.rebates.primary)}</b></div>
              <div className="record-row"><div><strong>{t("sars.secondary")}</strong><small>{t("sars.age65plus")}</small></div><b>{formatCurrency(table.rebates.secondary)}</b></div>
              <div className="record-row"><div><strong>{t("sars.tertiary")}</strong><small>{t("sars.age75plus")}</small></div><b>{formatCurrency(table.rebates.tertiary)}</b></div>
              <div className="record-row"><div><strong>{t("sars.thresholdUnder")}</strong></div><b>{formatCurrency(table.thresholds.under65)}</b></div>
              <div className="record-row"><div><strong>{t("sars.threshold6574")}</strong></div><b>{formatCurrency(table.thresholds.age65)}</b></div>
              <div className="record-row"><div><strong>{t("sars.threshold75")}</strong></div><b>{formatCurrency(table.thresholds.age75)}</b></div>
            </div>
            <p className="micro-note">{L(`SARS se tabel vir ${year}. Elke jaar se tabel word apart gehou en ná die Begroting nagegaan.`, `SARS table for ${year}. Each year's table is kept separately and reviewed after the Budget.`)}</p>
            <p><a className="text-button" href="https://www.sars.gov.za/tax-rates/income-tax/rates-of-tax-for-individuals/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: individual tax rates ↗" : "SARS: individuele belastingkoerse ↗"}</a></p>
          </section>}

          <section className="panel">
            <h2>{t("sars.ttTitle")}</h2>
            <p>{L("'n Eenvoudiger manier waarop klein besighede wat kwalifiseer, belasting op hul omset eerder as op hul wins betaal.", "A simpler way for qualifying small businesses to pay tax on turnover instead of on profit.")}</p>
            <ul><li>{t("sars.tt1")}</li><li>{t("sars.tt2")}</li><li>{t("sars.tt3")}</li><li>{t("sars.tt4")}</li><li>{t("sars.tt5")}</li><li>{t("sars.tt6")}</li></ul>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/turnover-tax/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: Turnover Tax and eligibility ↗" : "SARS: Omsetbelasting en geskiktheid ↗"}</a> · <a className="text-button" href="https://www.sars.gov.za/guide-to-administration-of-turnover-tax/" target="_blank" rel="noreferrer">{language === "en" ? "Guide to administration of Turnover Tax ↗" : "Gids tot administrasie van Omsetbelasting ↗"}</a></p>
            <p className="micro-note">{L("Gaan jou omset oor R2,3 miljoen in enige 12 maande? Dan moet jy by SARS uitvind oor BTW. Biz Snapshot doen nie BTW nie.", "Is your turnover going over R2.3 million in any 12 months? Then ask SARS about VAT. Biz Snapshot does not do VAT.")}</p>
            <p className="micro-note">{t("sars.ttCaveat")}</p>
          </section>

          <section className="panel">
            <h2>{t("sars.provisional")}</h2><p className="muted">{t("sars.provisionalNote")}</p>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/provisional-tax/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: provisional tax ↗" : "SARS: voorlopige belasting ↗"}</a></p>
          </section>
          </>}
        </>
      )}
    </main>
  );
}
function Stat({ label, value, highlight }) {
  return <article className={highlight ? "stat-card highlight" : "stat-card"}><small>{label}</small><strong>{formatCurrency(value)}</strong></article>;
}
