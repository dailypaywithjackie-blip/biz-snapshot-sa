import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useLanguage } from "@/lib/LanguageContext";
import { BIG_ITEM, categoryName } from "@/lib/words";
import { formatCurrency } from "@/lib/format";
import { transactionParts } from "@/lib/splitTransactions";
import { incomeCheck } from "@/lib/incomeKind";
import { yearEstimate } from "@/lib/taxEstimate";
import { calculateTax, projectProfit, provisionalDates, TAX_TABLES, taxYearRange } from "@/lib/tax";
import { longDate } from "@/components/TaxReminder";

const EMPTY = { age: "under65", salary: "", paye: "", other: "", retirement: "", medicalPeople: "", medicalMonths: "12", firstPaid: "", secondPaid: "", expectedProfit: "" };

export function TaxCalculator({ business, businessCount, year, today, transactions, income, costs, profit }) {
  const { language } = useLanguage();
  const L = (af, en) => (language === "en" ? en : af);
  const qc = useQueryClient();
  const settingKey = `tax_profile_${year}`;
  const queryKey = ["tax-profile", business.id, year];
  const saved = useQuery({
    queryKey,
    queryFn: async () => (await base44.entities.AppSetting.filter({ business_id: business.id, setting_key: settingKey }))[0] || null,
  });
  const [form, setForm] = useState(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (dirty || !saved.data) return;
    try { setForm({ ...EMPTY, ...JSON.parse(saved.data.setting_value) }); } catch { /* Unreadable value: keep the empty form. */ }
  }, [saved.data, dirty]);
  const set = (key) => (event) => { setDirty(true); setForm((old) => ({ ...old, [key]: event.target.value })); };
  const save = useMutation({
    mutationFn: async () => {
      const setting_value = JSON.stringify(form);
      const rows = await base44.entities.AppSetting.filter({ business_id: business.id, setting_key: settingKey });
      return rows[0]
        ? base44.entities.AppSetting.update(rows[0].id, { setting_value })
        : base44.entities.AppSetting.create({ business_id: business.id, setting_key: settingKey, setting_value });
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey }); setDirty(false); },
  });

  const range = taxYearRange(year);
  const finished = today > range.to;
  const firstDate = useMemo(() => transactions.map((x) => String(x.date || "").slice(0, 10)).filter(Boolean).sort()[0], [transactions]);
  const projection = projectProfit({ profit, firstDate, today, year });
  const typed = String(form.expectedProfit).trim() !== "";
  const yearProfit = finished ? profit : typed ? Number(form.expectedProfit) || 0 : projection.value;
  const result = calculateTax({ ...form, year, profit: yearProfit });
  const dates = provisionalDates(year);
  const check = useMemo(() => incomeCheck(transactions), [transactions]);
  const categories = useMemo(() => {
    const totals = new Map();
    for (const tx of transactions) {
      if (tx.direction !== "out") continue;
      for (const part of transactionParts(tx)) if (part.classification === "business") totals.set(part.category, (totals.get(part.category) || 0) + part.amount);
    }
    return [...totals].sort((a, b) => b[1] - a[1]);
  }, [transactions]);

  const bigItems = useMemo(() => transactions.filter((tx) => tx.direction === "out").flatMap(transactionParts).filter((part) => part.classification === "business" && part.category === "Equipment" && part.amount >= BIG_ITEM).reduce((sum, part) => sum + part.amount, 0), [transactions]);

  const money = (key, af, en, hintAf, hintEn) => <label>{L(af, en)}<input type="number" inputMode="decimal" min="0" step="0.01" value={form[key]} onChange={set(key)} />{hintAf && <small>{L(hintAf, hintEn)}</small>}</label>;
  const rows = result ? [
    [L("Besigheidsinkomste volgens die app", "Business income recorded in the app"), income],
    [L("Besigheidsuitgawes en fooie volgens die app", "Business expenses and fees recorded in the app"), costs],
    [finished ? L("Besigheidswins", "Business profit") : L("Geskatte wins vir die volle jaar", "Estimated profit for the full year"), yearProfit],
    [L("Bruto salaris", "Gross salary"), Number(form.salary) || 0],
    [L("Ander belasbare inkomste", "Other taxable income"), Number(form.other) || 0],
    [L("Aftreefonds-aftrekking", "Retirement deduction"), result.retirementDeduction],
    [L("Belasbare inkomste", "Taxable income"), result.taxableIncome],
    [L("Mediese belastingkrediet", "Medical tax credit"), result.medicalCredit],
    [L("PAYE afgetrek", "PAYE deducted"), result.payePaid],
    [L("Voorlopige belasting betaal", "Provisional tax paid"), (Number(form.firstPaid) || 0) + (Number(form.secondPaid) || 0)],
  ] : [];
  const copy = async () => {
    const lines = [`Biz Snapshot SA · ${business.name} · ${L("Belastingjaar", "Tax year")} ${year}`, ...rows.map(([name, value]) => `${name}: ${formatCurrency(value)}`), "", L("Uitgawes per kategorie:", "Expenses by category:"), ...categories.map(([name, value]) => `${categoryName(name, language === "en")}: ${formatCurrency(value)}`)];
    try { await navigator.clipboard.writeText(lines.join("\n")); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  };

  if (business.currency && business.currency !== "ZAR") return <section className="panel"><p className="notice">{L(`Hierdie besigheid se geldeenheid is ${business.currency}. SARS-belasting word in rand bereken, so die app kan dit nie hier betroubaar uitwerk nie.`, `This business uses ${business.currency}. SARS tax is calculated in rand, so the app cannot work it out reliably here.`)}</p></section>;
  if (!TAX_TABLES[year]) return <section className="panel"><p className="notice"><strong>{L(`Die SARS-tabel vir ${year} is nog nie in die app nie.`, `The SARS table for ${year} is not in the app yet.`)}</strong> {L("Jou inkomste en uitgawes word steeds reg getel. Die belastingberekening kom terug sodra die nuwe tabel gelaai is.", "Your income and expenses are still counted correctly. The tax calculation returns once the new table is loaded.")}</p></section>;

  return <>
    <section className="panel">
      <h2>{L("Jou belastingbesonderhede", "Your tax details")}</h2>
      <p className="muted">{L(`Vul bedrae in vir die hele belastingjaar ${year}, nie per maand nie. Los leeg wat nie op jou van toepassing is nie.`, `Enter amounts for the whole ${year} tax year, not per month. Leave blank what does not apply to you.`)}</p>
      {saved.error && <p className="error-note">{saved.error.message}</p>}
      <div className="salary-note"><strong>{L("Werk jy ook vir 'n salaris?", "Do you also earn a salary?")}</strong><p>{L("Tik jou bruto salaris net hier in. Het jy jou salaris ook by Transaksies of met 'n bankstaat ingevoer? Merk dit daar as Salaris, anders word dit twee keer belas.", "Enter your gross salary only here. Did you also add your salary under Transactions or with a bank statement? Mark it there as Salary, otherwise it is taxed twice.")}</p>
        {check.salaryIn > 0 && <p>{L(`${formatCurrency(check.salaryIn)} is by Transaksies as salaris gemerk. Dit tel nie as wins nie.`, `${formatCurrency(check.salaryIn)} is marked as salary under Transactions. It does not count as profit.`)}{!(Number(form.salary) > 0) && <> <strong>{L("Vul jou bruto salaris en PAYE hieronder in.", "Enter your gross salary and PAYE below.")}</strong></>}</p>}</div>
      <details className="tax-help"><summary>{L("Waar kry ek hierdie syfers?", "Where do I find these figures?")}</summary>
        <ul>
          <li>{finished ? L("Op jou IRP5. Jou werkgewer gee dit ná Februarie vir jou.", "On your IRP5. Your employer gives it to you after February.") : L("Op jou jongste betaalstrokie. Neem die totaal tot dusver en tel die maande tot einde Februarie by.", "On your latest payslip. Take the total so far and add the months to the end of February.")}</li>
          <li>{L("Bruto salaris is die bedrag voor aftrekkings, nie wat in jou bank inbetaal word nie.", "Gross salary is the amount before deductions, not what is paid into your bank.")}</li>
          <li>{L("Moenie pensioen en medies uitlos nie, anders wys die app dalk te veel belasting.", "Do not leave out pension and medical, or the app may show too much tax.")}</li>
          <li>{L("Jou salarisrekening se debietorders, skuld en huisuitgawes hoef nie in die app te kom nie.", "Debit orders, debt and household costs from your salary account do not need to be in the app.")}</li>
        </ul></details>
      <form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <label>{L("Ouderdom aan die einde van Februarie", "Age at the end of February")}<select value={form.age} onChange={set("age")}><option value="under65">{L("Jonger as 65", "Under 65")}</option><option value="age65">{L("65 tot 74", "65 to 74")}</option><option value="age75">{L("75 en ouer", "75 and older")}</option></select></label>
        {money("salary", "Bruto jaarlikse salaris (R)", "Gross annual salary (R)", "Vóór aftrekkings. Gebruik jou IRP5 of tel jou betaalstrokies op.", "Before deductions. Use your IRP5 or add up your payslips.")}
        {money("paye", "PAYE vir die jaar (R)", "PAYE for the year (R)", "Wat jou werkgewer reeds aan SARS betaal.", "What your employer already pays to SARS.")}
        {money("other", "Ander belasbare inkomste (R)", "Other taxable income (R)", businessCount > 1 ? "Huur, belasbare rente en die wins van jou ander besighede." : "Byvoorbeeld huur of belasbare rente.", businessCount > 1 ? "Rent, taxable interest and the profit of your other businesses." : "For example rent or taxable interest.")}
        {money("retirement", "Aftreefonds-bydraes (R)", "Retirement contributions (R)", "Pensioen-, voorsorg- en uittreefonds, volgens jou sertifikaat.", "Pension, provident and retirement annuity, per your certificate.")}
        <label>{L("Mense op jou mediese fonds", "People on your medical scheme")}<input type="number" inputMode="numeric" min="0" max="20" step="1" value={form.medicalPeople} onChange={set("medicalPeople")} /><small>{L("Tel jouself by. Dit tel ook as die bydrae van jou salaris afgaan.", "Include yourself. It also counts if the contribution comes off your salary.")}</small></label>
        <label>{L("Maande op die mediese fonds", "Months on the medical scheme")}<input type="number" inputMode="numeric" min="0" max="12" step="1" value={form.medicalMonths} onChange={set("medicalMonths")} /></label>
        {!finished && <label>{L("Verwagte wins vir die volle jaar (R)", "Expected profit for the full year (R)")}<input type="number" inputMode="decimal" min="0" step="0.01" value={form.expectedProfit} onChange={set("expectedProfit")} placeholder={String(Math.round(Math.max(0, projection.value)))} /><small>{projection.projected ? L("Leeg = die app skat dit uit jou wins tot dusver.", "Blank = the app estimates it from your profit so far.") : L("Leeg = die app gebruik jou wins tot dusver.", "Blank = the app uses your profit so far.")}</small></label>}
        {money("firstPaid", "Eerste voorlopige betaling reeds gemaak (R)", "First provisional payment already made (R)")}
        {money("secondPaid", "Tweede voorlopige betaling reeds gemaak (R)", "Second provisional payment already made (R)")}
        <div className="form-actions"><button className="primary-button" disabled={save.isPending || saved.isLoading}>{save.isPending ? L("Stoor…", "Saving…") : L("Stoor my besonderhede", "Save my details")}</button>{!dirty && saved.data && <small className="muted">{L("Gestoor", "Saved")}</small>}</div>
      </form>
      {save.error && <p className="error-note">{save.error.message}</p>}
    </section>

    <section className="panel">
      <h2>{L(`Jou geraamde belasting vir ${year}`, `Your estimated tax for ${year}`)}</h2>
      {!finished && <p className="muted">{typed ? L("Gebaseer op die wins wat jy verwag.", "Based on the profit you expect.") : projection.projected ? L(`Jou wins tot dusver is ${formatCurrency(profit)}. Teen hierdie tempo skat die app ${formatCurrency(projection.value)} vir die volle jaar.`, `Your profit so far is ${formatCurrency(profit)}. At this pace the app estimates ${formatCurrency(projection.value)} for the full year.`) : L("Gebaseer op jou wins tot dusver.", "Based on your profit so far.")}</p>}
      {typed && !finished && yearProfit < profit && <p className="error-note">{L("Jou verwagte wins is laer as wat jy reeds aangeteken het. Maak seker dit is reg.", "Your expected profit is lower than what you have already recorded. Please check it.")}</p>}
      {yearProfit < 0 && <p className="notice">{L("Die besigheid wys 'n verlies. Die app trek dit nie van jou salaris af nie, want SARS het spesiale reëls daarvoor. Kry asseblief raad.", "The business shows a loss. The app does not deduct it from your salary because SARS has special rules for this. Please get advice.")}</p>}
      <div className={result.balance >= 0 ? "tax-answer" : "tax-answer credit"}><small>{result.balance >= 0 ? L("Nog te betaal aan SARS", "Still to pay to SARS") : L("Moontlike krediet", "Possible credit")}</small><strong>{formatCurrency(Math.abs(result.balance))}</strong></div>
      {bigItems > 0 && <p className="notice"><strong>{L("Jy het duur toerusting gekoop.", "You bought expensive equipment.")}</strong> {L(`${formatCurrency(bigItems)} se toerusting van R7 000 of meer is hier ten volle afgetrek. SARS laat jou dit gewoonlik oor 'n paar jaar aftrek, so jou belasting kan hoër wees as wat hier wys.`, `${formatCurrency(bigItems)} of equipment costing R7,000 or more is deducted in full here. SARS usually lets you deduct it over a few years, so your tax may be higher than shown here.`)}</p>}
      <h3>{L("So is dit bereken", "How this was calculated")}</h3>
      <div className="record-list tax-steps">
        <Step label={L("Salaris + wins + ander inkomste", "Salary + profit + other income")} value={result.incomeBefore} />
        <Step label={L("Min: aftreefonds", "Less: retirement contributions")} value={-result.retirementDeduction} />
        <Step label={L("Belasbare inkomste", "Taxable income")} value={result.taxableIncome} strong />
        <Step label={L("Belasting volgens die SARS-tabel", "Tax per the SARS table")} value={result.taxBefore} />
        <Step label={L("Min: belastingkorting", "Less: tax rebate")} value={-result.rebate} />
        <Step label={L("Min: mediese belastingkrediet", "Less: medical tax credit")} value={-result.medicalCredit} />
        <Step label={L("Belasting vir die jaar", "Tax for the year")} value={result.tax} strong />
        <Step label={L("Min: PAYE", "Less: PAYE")} value={-result.payePaid} />
        <Step label={L("Min: voorlopige betalings", "Less: provisional payments")} value={-((Number(form.firstPaid) || 0) + (Number(form.secondPaid) || 0))} />
      </div>
    </section>

    <section className="panel">
      <h2>{L("Voorlopige belasting (IRP6)", "Provisional tax (IRP6)")}</h2>
      <div className="record-list">
        <div className="record-row"><div><strong>{L("Eerste betaling", "First payment")}</strong><small>{longDate(dates.first, language)} · {L("omtrent die helfte van die jaar se belasting ná PAYE", "about half of the year's tax after PAYE")}</small></div><b>{formatCurrency(result.first)}</b></div>
        <div className="record-row"><div><strong>{L("Tweede betaling", "Second payment")}</strong><small>{longDate(dates.second, language)} · {L("die res, min wat jy met die eerste betaling betaal het", "the rest, less what you paid the first time")}</small></div><b>{formatCurrency(result.second)}</b></div>
      </div>
      <p className="notice"><strong>{L("Pasop vir 'n te lae skatting.", "Watch out for an estimate that is too low.")}</strong> {L(`As jou tweede skatting te laag is, kan SARS 'n boete van 20% op die tekort hef. As jou belasbare inkomste op ${formatCurrency(result.taxableIncome)} uitkom, moet jou skatting gewoonlik minstens ${formatCurrency(result.taxableIncome * result.safeShare)} (${result.safeShare * 100}%) wees.`, `If your second estimate is too low, SARS can charge a 20% penalty on the shortfall. If your taxable income ends up at ${formatCurrency(result.taxableIncome)}, your estimate should usually be at least ${formatCurrency(result.taxableIncome * result.safeShare)} (${result.safeShare * 100}%).`)}</p>
      <p className="micro-note">{L("Jou IRP6 kan 'n ander bedrag wys, want SARS gebruik ook jou basiese bedrag van vorige aanslae.", "Your IRP6 may show a different amount because SARS also uses your basic amount from earlier assessments.")}</p>
    </section>

    <section className="panel">
      <div className="panel-heading"><div><h2>{L("Opsomming vir eFiling", "Summary for eFiling")}</h2><p className="muted">{L("Hou dit langs jou wanneer jy jou opgawe invul. Die app stuur niks self na SARS nie.", "Keep this next to you while you complete your return. The app does not send anything to SARS.")}</p></div><button className="secondary-button" type="button" onClick={copy}>{copied ? L("Gekopieer", "Copied") : L("Kopieer", "Copy")}</button></div>
      <div className="record-list tax-steps">{rows.map(([name, value]) => <Step key={name} label={name} value={value} />)}</div>
      {categories.length > 0 && <><h3>{L("Uitgawes per kategorie", "Expenses by category")}</h3><div className="record-list tax-steps">{categories.map(([name, value]) => <Step key={name} label={categoryName(name, language === "en")} value={value} />)}</div></>}
    </section>

    <p className="notice">{L("Hierdie is 'n raming om jou te help beplan, nie belastingadvies of 'n SARS-aanslag nie. Dit werk nie huiskantoor, slytasie, reistoelae, kapitaalwins, buitelandse belasting, ekstra mediese koste, skenkings of omsetbelasting uit nie. Praat met 'n geregistreerde belastingpraktisyn as enige hiervan op jou van toepassing is.", "This is an estimate to help you plan, not tax advice or a SARS assessment. It does not work out home office, wear and tear, travel allowances, capital gains, foreign tax, extra medical costs, donations or turnover tax. Speak to a registered tax practitioner if any of these apply to you.")}</p>
  </>;
}
function Step({ label, value, strong }) { return <div className={strong ? "record-row tax-strong" : "record-row"}><div>{label}</div><b>{formatCurrency(value)}</b></div>; }

// Helps her choose a percentage: what her own tax estimate comes to as a share of the profit. She still decides.
export function RateHint({ business, year, today, transactions, L, onOpen }) {
  const saved = useQuery({
    queryKey: ["tax-profile", business.id, year],
    queryFn: async () => (await base44.entities.AppSetting.filter({ business_id: business.id, setting_key: `tax_profile_${year}` }))[0] || null,
  });
  if (!TAX_TABLES[year] || (business.currency && business.currency !== "ZAR") || saved.isLoading) return null;
  const link = <button type="button" className="text-button" onClick={onOpen}>{L("My belasting", "My tax")}</button>;
  if (!saved.data) return <p className="notice">{L("Nie seker watter % om te kies nie? Vul eers jou besonderhede in en stoor dit by", "Not sure which % to choose? First enter and save your details under")} {link}.</p>;
  let form = EMPTY;
  try { form = { ...EMPTY, ...JSON.parse(saved.data.setting_value) }; } catch { return null; }
  const { yearProfit, result } = yearEstimate({ form, year, today, transactions });
  if (yearProfit <= 0) return null;
  const share = Math.ceil((Math.max(0, result.tax - result.payePaid) / yearProfit) * 1000) / 10;
  return <p className="notice"><strong>{L(`Ter inligting: jou geraamde belasting is omtrent ${String(share).replace(".", ",")}% van jou wins.`, `For information: your estimated tax is about ${share}% of your profit.`)}</strong> {L("Dit kom van jou besonderhede by", "This comes from your details under")} {link}. {L("Jy kies self hoeveel jy wegsit.", "You choose how much to set aside.")}</p>;
}
