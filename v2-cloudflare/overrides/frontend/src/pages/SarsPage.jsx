import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";

const YEAR = "2027";
const BRACKETS = [
  { from: 0, to: 245100, base: 0, rate: 0.18, label: "R0 – R245 100" },
  { from: 245100, to: 383100, base: 44118, rate: 0.26, label: "R245 101 – R383 100" },
  { from: 383100, to: 530200, base: 79998, rate: 0.31, label: "R383 101 – R530 200" },
  { from: 530200, to: 695800, base: 125599, rate: 0.36, label: "R530 201 – R695 800" },
  { from: 695800, to: 887000, base: 185215, rate: 0.39, label: "R695 801 – R887 000" },
  { from: 887000, to: 1878600, base: 259783, rate: 0.41, label: "R887 001 – R1 878 600" },
  { from: 1878600, to: Infinity, base: 666339, rate: 0.45, label: "R1 878 601 en hoër" },
];
const REBATES = { under65: 17820, age65: 27585, age75: 30834 };
const THRESHOLDS = { under65: 99000, age65: 153250, age75: 171300 };
function grossTax(value) {
  const income = Math.max(0, Number(value) || 0);
  const bracket = BRACKETS.find((x) => income <= x.to) || BRACKETS[BRACKETS.length - 1];
  return bracket.base + Math.max(0, income - bracket.from) * bracket.rate;
}
function n(value) { return Math.max(0, Number(value) || 0); }

export function SarsPage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const query = useQuery({
    queryKey: ["sars-transactions", id],
    enabled: Boolean(id),
    queryFn: () => base44.entities.Transaction.filter({ business_id: id }),
  });
  const [age, setAge] = useState("under65");
  const [salary, setSalary] = useState("");
  const [other, setOther] = useState("");
  const [paye, setPaye] = useState("");
  const transactions = query.data || [];
  const { income, fees } = businessIncomeAndFees(transactions);
  const expenses = expenseTotals(transactions).business;
  const profit = income - fees - expenses;
  const totalIncome = n(salary) + Math.max(0, profit) + n(other);
  const beforeRebate = grossTax(totalIncome);
  const afterRebate = Math.max(0, beforeRebate - REBATES[age]);
  const payePaid = n(paye);
  const balance = afterRebate - payePaid;

  if (!activeBusiness) return <main className="page-wrap"><h1>{t("sars.title")}</h1><p>{t("sars.createFirst")}</p></main>;

  return (
    <main className="page-wrap">
      <header className="page-heading">
        <div><p className="eyebrow">SARS · {language === "en" ? "TAX YEAR" : "BELASTINGJAAR"} {YEAR}</p><h1>{t("sars.title")}</h1><p className="muted">{t("sars.subtitle")}</p></div>
        <span className="status-pill">2027</span>
      </header>

      {query.isLoading ? <p className="loading-card">{t("sars.loading")}</p> : query.error ? <p className="error-note">{query.error.message}</p> : (
        <>
          <div className="notice"><strong>{t("sars.taxYear")}</strong> {t("sars.disclaimer")}</div>

          <section className="stats-grid">
            <Stat label={t("sars.income")} value={income} />
            <Stat label={t("sars.expenses")} value={expenses + fees} />
            <Stat label={t("sars.profit")} value={profit} highlight />
          </section>

          <section className="panel">
            <h2>{t("sars.personalTax")}</h2>
            <p className="muted">{t("sars.personalTaxNote")}</p>
            <div className="form-grid">
              <label>{t("sars.age")}<select value={age} onChange={(event) => setAge(event.target.value)}>
                <option value="under65">{t("sars.under65")}</option><option value="age65">{t("sars.age65")}</option><option value="age75">{t("sars.age75")}</option>
              </select></label>
              <label>{t("sars.salary")}<input type="number" min="0" step="0.01" value={salary} onChange={(event) => setSalary(event.target.value)} placeholder="360000" /></label>
              <label>{t("sars.other")}<input type="number" min="0" step="0.01" value={other} onChange={(event) => setOther(event.target.value)} placeholder={language === "en" ? "Interest or rental income" : "Rente of huurinkomste"} /></label>
              <label>{t("sars.paye")}<input type="number" min="0" step="0.01" value={paye} onChange={(event) => setPaye(event.target.value)} placeholder={language === "en" ? "Annual total" : "Jaarlikse totaal"} /></label>
            </div>
            <div className="stats-grid compact-stats">
              <Stat label={t("sars.totalIncome")} value={totalIncome} />
              <Stat label={t("sars.afterRebate")} value={afterRebate} />
              <Stat label={t("sars.payePaid")} value={payePaid} />
              <Stat label={balance >= 0 ? t("sars.balance") : t("sars.credit")} value={Math.abs(balance)} highlight />
            </div>
            <p className="notice"><strong>{language === "en" ? "PAYE note:" : "PAYE-waarskuwing:"}</strong> {t("sars.payeWarning")}</p>
            <p className="micro-note">{t("sars.estimateNote")}</p>
          </section>

          <section className="panel">
            <h2>{t("sars.brackets")}</h2><p className="muted">{t("sars.bracketsNote")}</p>
            <div className="table-wrap"><table><thead><tr><th>{t("sars.taxableIncome")}</th><th>{t("sars.calculation")}</th><th>{t("sars.marginal")}</th></tr></thead>
              <tbody>{BRACKETS.map((bracket) => <tr key={bracket.from}><td>{bracket.label}</td><td>{formatCurrency(bracket.base)} + {Math.round(bracket.rate * 100)}% {language === "en" ? "above" : "bo"} {formatCurrency(bracket.from)}</td><td>{Math.round(bracket.rate * 100)}%</td></tr>)}</tbody>
            </table></div>
            <div className="record-list">
              <div className="record-row"><div><strong>{t("sars.primary")}</strong><small>{t("sars.allIndividuals")}</small></div><b>{formatCurrency(17820)}</b></div>
              <div className="record-row"><div><strong>{t("sars.secondary")}</strong><small>{t("sars.age65plus")}</small></div><b>{formatCurrency(9765)}</b></div>
              <div className="record-row"><div><strong>{t("sars.tertiary")}</strong><small>{t("sars.age75plus")}</small></div><b>{formatCurrency(3249)}</b></div>
              <div className="record-row"><div><strong>{t("sars.thresholdUnder")}</strong></div><b>{formatCurrency(THRESHOLDS.under65)}</b></div>
              <div className="record-row"><div><strong>{t("sars.threshold6574")}</strong></div><b>{formatCurrency(THRESHOLDS.age65)}</b></div>
              <div className="record-row"><div><strong>{t("sars.threshold75")}</strong></div><b>{formatCurrency(THRESHOLDS.age75)}</b></div>
            </div>
            <p className="micro-note">{t("sars.tableNote")}</p>
            <p><a className="text-button" href="https://www.sars.gov.za/tax-rates/income-tax/rates-of-tax-for-individuals/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: individual tax rates ↗" : "SARS: individuele belastingkoerse ↗"}</a></p>
          </section>

          <section className="panel">
            <h2>{t("sars.turnoverTitle")}</h2>
            <p><strong>{language === "en" ? "VAT and Turnover Tax are two different things." : "BTW en Omsetbelasting is twee verskillende dinge."}</strong> {t("sars.turnoverIntro")}</p>
            <h3>{t("sars.ttTitle")}</h3>
            <ul><li>{t("sars.tt1")}</li><li>{t("sars.tt2")}</li><li>{t("sars.tt3")}</li><li>{t("sars.tt4")}</li><li>{t("sars.tt5")}</li><li>{t("sars.tt6")}</li></ul>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/turnover-tax/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: Turnover Tax and eligibility ↗" : "SARS: Omsetbelasting en geskiktheid ↗"}</a> · <a className="text-button" href="https://www.sars.gov.za/guide-to-administration-of-turnover-tax/" target="_blank" rel="noreferrer">{language === "en" ? "Guide to administration of Turnover Tax ↗" : "Gids tot administrasie van Omsetbelasting ↗"}</a></p>
            <h3>{t("sars.aboutVat")}</h3>
            <ul><li>{t("sars.vat1")}</li><li>{t("sars.vat2")}</li><li>{t("sars.vat3")}</li><li>{t("sars.vat4")}</li></ul>
            <p><a className="text-button" href="https://www.sars.gov.za/faq/what-is-vat-and-who-needs-to-register/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: VAT and registration thresholds ↗" : "SARS: BTW en registrasiedrempels ↗"}</a> · <a className="text-button" href="https://www.sars.gov.za/about/sars-tax-and-customs-system/budget/budget-2026-frequently-asked-questions/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: Budget 2026 FAQs ↗" : "SARS: Begroting 2026 VGV ↗"}</a></p>
            <div className="notice"><strong>{t("sars.adviceTitle")}:</strong> {t("sars.advice")}</div>
            <p className="micro-note">{t("sars.ttCaveat")}</p>
          </section>

          <section className="panel">
            <h2>{t("sars.provisional")}</h2><p className="muted">{t("sars.provisionalNote")}</p>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/provisional-tax/" target="_blank" rel="noreferrer">{language === "en" ? "SARS: provisional tax ↗" : "SARS: voorlopige belasting ↗"}</a></p>
          </section>
        </>
      )}
    </main>
  );
}
function Stat({ label, value, highlight }) {
  return <article className={highlight ? "stat-card highlight" : "stat-card"}><small>{label}</small><strong>{formatCurrency(value)}</strong></article>;
}
