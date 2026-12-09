import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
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

  if (!activeBusiness) {
    return <main className="page-wrap"><h1>SARS-beplanning</h1><p>Skep eers 'n besigheid.</p></main>;
  }

  return (
    <main className="page-wrap">
      <header className="page-heading">
        <div>
          <p className="eyebrow">SARS · BELASTINGJAAR {YEAR}</p>
          <h1>SARS-beplanning</h1>
          <p className="muted">Eenvoudige belastingbeplanning vir eenmansaakeienaars en individue.</p>
        </div>
        <span className="status-pill">2027-tabel</span>
      </header>

      {query.isLoading ? <p className="loading-card">Laai transaksies…</p> : query.error ? (
        <p className="error-note">{query.error.message}</p>
      ) : (
        <>
          <div className="notice">
            <strong>Belastingjaar 2027:</strong> 1 Maart 2026 tot 28 Februarie 2027.
            Hierdie is 'n beplanningsberaming, nie 'n SARS-assessering of belastingadvies nie.
            Dit is ontwerp vir 'n eenmansaak waar die besigheid se wins deel van die eienaar se
            persoonlike belasbare inkomste vorm.
          </div>

          <section className="stats-grid">
            <Stat label="Besigheidsinkomste" value={income} />
            <Stat label="Besigheidsuitgawes en fooie" value={expenses + fees} />
            <Stat label="Besigheidswins (raming)" value={profit} highlight />
          </section>

          <section className="panel">
            <h2>Jou persoonlike inkomstebelasting</h2>
            <p className="muted">
              Jou eenmansaak se geskatte wins word by jou salaris en ander belasbare inkomste
              gevoeg. Gebruik die berekening om vooruit te beplan en geld opsy te sit vir jou
              inkomstebelasting en voorlopige belastingbetalings.
            </p>
            <div className="form-grid">
              <label>Ouderdomsgroep
                <select value={age} onChange={(e) => setAge(e.target.value)}>
                  <option value="under65">Jonger as 65</option>
                  <option value="age65">65 tot 74</option>
                  <option value="age75">75 en ouer</option>
                </select>
              </label>
              <label>Bruto jaarlikse salaris (R)
                <input type="number" min="0" step="0.01" value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="bv. 360000" />
              </label>
              <label>Ander belasbare inkomste (R)
                <input type="number" min="0" step="0.01" value={other} onChange={(e) => setOther(e.target.value)} placeholder="bv. rente of huurwins" />
              </label>
              <label>PAYE reeds betaal / afgetrek (R)
                <input type="number" min="0" step="0.01" value={paye} onChange={(e) => setPaye(e.target.value)} placeholder="Jaarlikse totaal" />
              </label>
            </div>
            <div className="stats-grid compact-stats">
              <Stat label="Gesamentlike belasbare inkomste" value={totalIncome} />
              <Stat label="Belasting ná ouderdomskorting" value={afterRebate} />
              <Stat label="PAYE reeds betaal" value={payePaid} />
              <Stat label={balance >= 0 ? "Geskatte saldo om te betaal" : "Moontlike krediet / oorbetaling"} value={Math.abs(balance)} highlight />
            </div>
            <p className="notice">
              <strong>PAYE-waarskuwing:</strong> Indien jy reeds 'n salaris verdien en PAYE betaal,
              word bykomende belasbare eenmansaakwins gewoonlik by jou ander belasbare inkomste
              gevoeg. Dit kan jou marginale belastingkoers verhoog. PAYE is belasting wat reeds
              betaal is en word van die finale geraamde belasting afgetrek.
            </p>
            <p className="micro-note">
              Hierdie vereenvoudigde skatting neem nie aftreefondsbydraes, mediese belastingkrediete,
              voorlopige betalings of ander individuele aanpassings in ag nie. Die PAYE-veld moet
              die totaal wees wat vir dieselfde belastingjaar betaal is.
            </p>
          </section>

          <section className="panel">
            <h2>Individuele inkomstebelastingtabel – 2027</h2>
            <p className="muted">Belasting op belasbare inkomste vóór die toepaslike korting.</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Belasbare inkomste</th><th>Berekening</th><th>Marginale koers</th></tr></thead>
                <tbody>
                  {BRACKETS.map((x) => (
                    <tr key={x.from}>
                      <td>{x.label}</td>
                      <td>{formatCurrency(x.base)} + {Math.round(x.rate * 100)}% bo {formatCurrency(x.from)}</td>
                      <td>{Math.round(x.rate * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="record-list">
              <div className="record-row"><div><strong>Primêre korting</strong><small>Alle individue</small></div><b>{formatCurrency(17820)}</b></div>
              <div className="record-row"><div><strong>Sekondêre korting</strong><small>65 jaar en ouer</small></div><b>{formatCurrency(9765)}</b></div>
              <div className="record-row"><div><strong>Tersiêre korting</strong><small>75 jaar en ouer</small></div><b>{formatCurrency(3249)}</b></div>
              <div className="record-row"><div><strong>Belastingdrempel: onder 65</strong></div><b>{formatCurrency(THRESHOLDS.under65)}</b></div>
              <div className="record-row"><div><strong>Belastingdrempel: 65–74</strong></div><b>{formatCurrency(THRESHOLDS.age65)}</b></div>
              <div className="record-row"><div><strong>Belastingdrempel: 75+</strong></div><b>{formatCurrency(THRESHOLDS.age75)}</b></div>
            </div>
            <p className="micro-note">
              SARS se 2027-individuele belastingtabel. Hierdie tabel is 'n vaste jaarlikse weergawe
              en word nie outomaties met SARS gesinkroniseer nie. Dit moet jaarliks hersien word.
            </p>
            <p><a className="text-button" href="https://www.sars.gov.za/tax-rates/income-tax/rates-of-tax-for-individuals/" target="_blank" rel="noreferrer">SARS: individuele belastingkoerse ↗</a></p>
          </section>

          <section className="panel">
            <h2>Thinking about registering for VAT? Read this first.</h2>
            <p><strong>VAT and Turnover Tax are two different things.</strong> VAT is a tax your customers pay on top of your prices, which you collect and pass on to SARS. Turnover Tax is a simplified way for qualifying micro businesses to pay income tax based on taxable turnover instead of profit.</p>

            <h3>Turnover Tax in a nutshell</h3>
            <ul>
              <li>It is for qualifying micro businesses with annual taxable turnover of R2.3 million or less, from 1 April 2026.</li>
              <li>The first R600,000 is taxed at 0%; the portion from R600,001 to R950,000 at 1%; from R950,001 to R1.4 million the tax is R3,500 plus 2% of the amount above R950,000; above R1.4 million the tax is R12,500 plus 3% of the amount above R1.4 million.</li>
              <li>Example: at R800,000 taxable turnover, the tax is 1% of R200,000 = R2,000.</li>
              <li>Tax is based on taxable turnover, not profit. Normal business expenses are therefore not deducted in the Turnover Tax calculation.</li>
              <li>Sole proprietors may qualify, but eligibility rules apply. A natural person may be excluded if more than 20% of total receipts come from professional services. Personal service providers and labour brokers may also be excluded. Check the SARS eligibility test before applying.</li>
              <li>Applications are made through the SARS Online Query System (SOQS). SARS explains the registration and administration process in its official guide.</li>
            </ul>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/turnover-tax/" target="_blank" rel="noreferrer">SARS: Turnover Tax and eligibility ↗</a> · <a className="text-button" href="https://www.sars.gov.za/guide-to-administration-of-turnover-tax/" target="_blank" rel="noreferrer">Guide to administration of Turnover Tax ↗</a></p>

            <h3>About VAT</h3>
            <ul>
              <li>From 1 April 2026, VAT registration is compulsory when taxable supplies exceed R2.3 million in any consecutive 12-month period. Voluntary registration may be available once taxable supplies exceed R120,000 in a 12-month period.</li>
              <li>The standard VAT rate is 15%. VAT-registered vendors charge VAT on taxable supplies and submit VAT returns. Input VAT may only be claimed when the legal requirements are met and valid supporting tax invoices are held.</li>
              <li>Voluntary VAT registration can make sense when many customers are VAT-registered businesses. For a business selling mainly to individuals, the pricing and admin impact should be considered carefully.</li>
              <li>A business registered for Turnover Tax may elect to remain registered for VAT. Turnover Tax and VAT are not automatically mutually exclusive.</li>
            </ul>
            <p><a className="text-button" href="https://www.sars.gov.za/faq/what-is-vat-and-who-needs-to-register/" target="_blank" rel="noreferrer">SARS: VAT and registration thresholds ↗</a> · <a className="text-button" href="https://www.sars.gov.za/about/sars-tax-and-customs-system/budget/budget-2026-frequently-asked-questions/" target="_blank" rel="noreferrer">SARS: Budget 2026 FAQs ↗</a></p>

            <div className="notice">
              <strong>Our advice:</strong> Biz Snapshot is designed for sole proprietors who are not
              VAT-registered and want a clear view of their money and how much to set aside for
              ordinary income tax and provisional tax. It does not prepare VAT reports, VAT
              reconciliations or VAT returns. If you register for VAT, use accounting software
              such as Pastel (Sage) for VAT invoices and returns, and speak to an accountant about
              the right setup for your business.
            </div>
            <p className="micro-note">
              If you register for Turnover Tax, the tax treatment is different: for a qualifying
              micro business it replaces normal Income Tax and Provisional Tax. Biz Snapshot's
              personal tax estimate is not a Turnover Tax calculator. Confirm your tax regime with
              SARS or a tax practitioner before relying on a set-aside estimate.
            </p>
          </section>

          <section className="panel">
            <h2>Voorlopige belasting</h2>
            <p className="muted">
              Eenmansaakeienaars wat onder die gewone inkomstebelastingstelsel val, moet moontlik
              voorlopige belasting betaal op inkomste wat nie deur PAYE gedek word nie. Gebruik
              hierdie beplanning om vroegtydig geld opsy te sit.
            </p>
            <p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/provisional-tax/" target="_blank" rel="noreferrer">SARS: voorlopige belasting ↗</a></p>
          </section>
        </>
      )}
    </main>
  );
}

function Stat({ label, value, highlight }) {
  return <article className={highlight ? "stat-card highlight" : "stat-card"}><small>{label}</small><strong>{formatCurrency(value)}</strong></article>;
}
