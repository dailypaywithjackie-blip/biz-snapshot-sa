import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import { Link, useSearch } from "@tanstack/react-router";
import { RateHint, TaxCalculator } from "@/components/TaxCalculator";
import { ReserveJar } from "@/components/ReserveJar";
import { SarsReady } from "@/components/SarsReady";
import { incomeCheck } from "@/lib/incomeKind";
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
  const query = useQuery({
    queryKey: ["sars-transactions", id],
    enabled: Boolean(id),
    queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }),
  });
  const reserves = useQuery({
    queryKey: ["reserve-payments", id, "sars"],
    enabled: Boolean(id),
    queryFn: () => base44.entities.ReservePayment.filterAll({ business_id: id, reserve_type: "sars" }, "-date"),
  });
  // Only this tax year counts (1 March to the end of February).
  const transactions = (query.data || []).filter((item) => inTaxYear(item.date, year));
  const { income, fees } = businessIncomeAndFees(transactions);
  const expenses = expenseTotals(transactions).business;
  const profit = income - fees - expenses;
  const check = incomeCheck(transactions);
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
          {(check.uncertain > 0 || check.suspected > 0) && <div className="check-note"><strong>{L("Kyk eers hierna, want dit verander jou belasting:", "Check this first, because it changes your tax:")}</strong><ul>
            {check.uncertain > 0 && <li>{check.uncertain === 1 ? L("1 transaksie is as Onseker gemerk en tel nou nêrens nie.", "1 transaction is marked Uncertain and is not counted anywhere.") : L(`${check.uncertain} transaksies is as Onseker gemerk en tel nou nêrens nie.`, `${check.uncertain} transactions are marked Uncertain and are not counted anywhere.`)}</li>}
            {check.suspected > 0 && <li>{check.suspected === 1 ? L("1 inkomste lyk soos 'n salaris, maar tel as besigheidsinkomste.", "1 income entry looks like a salary but counts as business income.") : L(`${check.suspected} inkomstes lyk soos 'n salaris, maar tel as besigheidsinkomste.`, `${check.suspected} income entries look like a salary but count as business income.`)}</li>}
          </ul><Link to="/transaksies" className="text-button">{L("Maak dit reg by Transaksies", "Fix it under Transactions")}</Link></div>}
          <TaxCalculator key={`${id}-${year}`} business={activeBusiness} businessCount={businesses.length} year={year} today={today} transactions={transactions} income={income} costs={expenses + fees} profit={profit} />
          </>}

          {view === "reserve" && <SarsReady business={activeBusiness} today={today} onOpenTax={() => { setPicked(taxYearOf(today)); setView("tax"); }} />}
          {view === "reserve" && <ReserveJar key={`${id}-${year}`} type="sars" business={activeBusiness} transactions={transactions} rows={reserves.data || []} loading={reserves.isLoading} error={reserves.error} counts={(date) => inTaxYear(date, year)} periodText={String(year)}
            onSavedDate={(date) => { const savedYear = taxYearOf(date); if (years.includes(savedYear)) setPicked(savedYear); }}
            hint={<RateHint business={activeBusiness} year={year} today={today} transactions={transactions} L={L} onOpen={() => setView("tax")} />} />}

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
