import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { monthPlan, overheadFromBooks, priceJob, TRADES } from "@/lib/pricing";
import { readPriceList, readSetting, writeSetting } from "@/lib/settingsStore";
import { appText } from "@/lib/words";
import { transactionParts } from "@/lib/splitTransactions";
import { categoryName } from "@/lib/statement";
import { todayIso } from "@/lib/tax";

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 18);
const blankJob = () => ({ id: "", name: "", materials: [{ name: "", cost: "", uses: "1" }], hours: "", minutes: "", km: "", perKm: "", helper: "", feePct: "", profitPct: "10", current: "" });

export function PricingPage() {
  const { activeBusiness } = useBusinesses();
  const { language } = useLanguage();
  const en = language === "en";
  const L = (af, english) => (en ? english : af);
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const defaults = () => ({ fixed: [L("Huur of stoel-huur", "Rent or chair rental"), L("Krag en water", "Electricity and water"), L("Foon en data", "Phone and data"), L("Versekering", "Insurance"), L("Bemarking", "Marketing"), L("Gereedskap vervang", "Replacing tools")].map((name) => ({ name, amount: "" })), weekHours: "", pay: "" });
  const [view, setView] = useState("calc");
  const [costs, setCosts] = useState(defaults);
  const [costsOpen, setCostsOpen] = useState(true);
  const [job, setJob] = useState(blankJob);
  const [note, setNote] = useState("");
  const [bookMonths, setBookMonths] = useState(0);
  const savedCosts = useQuery({ queryKey: ["price-costs", id], enabled: Boolean(id), queryFn: () => readSetting(id, "price_costs") });
  const list = useQuery({ queryKey: ["price-list", id], enabled: Boolean(id), queryFn: () => readPriceList(id) });
  const books = useQuery({ queryKey: ["transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  useEffect(() => { if (savedCosts.data) { setCosts(shownCosts(savedCosts.data)); setCostsOpen(false); } else if (savedCosts.isSuccess) { setCosts(defaults()); setCostsOpen(true); } }, [savedCosts.data, savedCosts.isSuccess, id]);
  // The app's own example names follow the chosen language; names she typed stay as they are.
  const shownCosts = (row) => ({ ...row, fixed: (row.fixed || []).map((item) => ({ ...item, name: appText(item.name, en) })) });
  const shownJob = (row) => ({ ...row, name: appText(row.name, en), materials: (row.materials || []).map((item) => ({ ...item, name: appText(item.name, en) })) });
  useEffect(() => { setCosts(shownCosts); setJob(shownJob); setNote(""); }, [en]);
  useEffect(() => { setJob(blankJob()); setNote(""); setBookMonths(0); }, [id]);

  const plan = useMemo(() => monthPlan(costs), [costs]);
  const result = useMemo(() => priceJob(job, plan), [job, plan]);
  const planReady = plan.hours > 0 && plan.pay > 0;
  const saveCosts = useMutation({ mutationFn: () => writeSetting(id, "price_costs", costs), onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["price-costs", id] }); setCostsOpen(false); } });
  const saveJob = useMutation({
    mutationFn: async () => {
      if (!job.name.trim()) throw new Error(L("Gee eers vir hierdie werk 'n naam.", "First give this job a name."));
      const key = job.id || newId();
      await writeSetting(id, `price_item_${key}`, { ...job, id: key, name: job.name.trim(), price: Number(job.current) > 0 ? Number(job.current) : result.suggested });
      return key;
    },
    onSuccess: async (key) => { setJob((old) => ({ ...old, id: key })); await qc.invalidateQueries({ queryKey: ["price-list", id] }); setNote(L("Gestoor in jou pryslys. Jy kan dit nou ook op 'n faktuur kies.", "Saved in your price list. You can now choose it on an invoice too.")); },
  });
  const remove = useMutation({ mutationFn: (row) => base44.entities.AppSetting.delete(row._id), onSuccess: () => qc.invalidateQueries({ queryKey: ["price-list", id] }) });

  if (!activeBusiness) return <main className="page-wrap"><h1>{L("Wat moet ek vra?", "What should I charge?")}</h1><p>{L("Skep eers 'n besigheid.", "Create a business first.")}</p></main>;
  const setJ = (key) => (event) => { setNote(""); setJob((old) => ({ ...old, [key]: event.target.value })); };
  const setRow = (index, key) => (event) => { setNote(""); setJob((old) => ({ ...old, materials: old.materials.map((row, i) => i === index ? { ...row, [key]: event.target.value } : row) })); };
  const setFixed = (index, key) => (event) => setCosts((old) => ({ ...old, fixed: old.fixed.map((row, i) => i === index ? { ...row, [key]: event.target.value } : row) }));
  const pickTrade = (key) => { const trade = TRADES[key], at = en ? 1 : 0; setNote(""); setJob({ ...blankJob(), name: trade.name[at], materials: trade.items.map((item) => ({ name: item[at], cost: "", uses: "1" })) }); };
  const fromBooks = () => {
    const found = overheadFromBooks(books.data || [], todayIso(), transactionParts);
    if (!found.rows.length) { window.alert(L("Daar is nog nie vaste uitgawes soos huur, foon of bemarking in jou boeke vir 'n volle maand nie. Tik dit self in.", "There are no running costs such as rent, phone or marketing in your books for a full month yet. Enter them yourself.")); return; }
    setBookMonths(found.months.length);
    setCosts((old) => ({ ...old, fixed: [...found.rows.map((row) => ({ name: categoryName(row.key, en), amount: String(Math.round(row.amount * 100) / 100) })), ...old.fixed.filter((row) => Number(row.amount) > 0 && !found.rows.some((item) => categoryName(item.key, en) === row.name))] }));
  };
  const number = (value, onChange, props = {}) => <input type="number" inputMode="decimal" min="0" step="0.01" value={value} onChange={onChange} {...props} />;

  return <main className="page-wrap pricing">
    <header className="page-heading"><div><p className="eyebrow">{L("PRYSE", "PRICES")}</p><h1>{L("Wat moet ek vra?", "What should I charge?")}</h1><p className="muted">{L("Kyk wat 'n werk jou regtig kos, en of jou prys vir jou werk.", "See what a job really costs you, and whether your price works for you.")}</p></div></header>
    <div className="tax-tabs" role="tablist">{[["calc", L("Bereken 'n prys", "Work out a price")], ["list", `${L("My pryslys", "My price list")} (${list.data?.length || 0})`]].map(([key, text]) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "active" : ""} onClick={() => setView(key)}>{text}</button>)}</div>

    {view === "calc" && <>
      <section className="panel"><div className="panel-heading"><div><h2>1. {L("Jou gewone maand", "Your normal month")}</h2><p className="muted">{costsOpen ? L("Vul dit een keer in. Dit word vir al jou pryse gebruik.", "Fill this in once. It is used for all your prices.") : `${L("Vaste koste", "Running costs")} ${formatCurrency(plan.fixed)} · ${L("Jou eie geld", "Your own pay")} ${formatCurrency(plan.pay)} · ${Math.round(plan.hours)} ${L("uur per maand", "hours a month")}`}</p></div>{!costsOpen && <button type="button" className="secondary-button" onClick={() => setCostsOpen(true)}>{L("Verander", "Change")}</button>}</div>
        {costsOpen && <form className="tax-form" onSubmit={(event) => { event.preventDefault(); saveCosts.mutate(); }}>
          <div className="form-grid"><label>{L("Hoeveel wil jy per maand vir jouself verdien? (R)", "How much do you want to earn for yourself per month? (R)")}{number(costs.pay, (event) => setCosts((old) => ({ ...old, pay: event.target.value })), { required: true })}</label>
            <label>{L("Hoeveel uur per week werk jy vir kliënte?", "How many hours a week do you work for clients?")}{number(costs.weekHours, (event) => setCosts((old) => ({ ...old, weekHours: event.target.value })), { required: true, max: 120, step: 0.5 })}<small>{L("Net ure waarvoor 'n kliënt betaal, nie admin of skoonmaak nie.", "Only hours a client pays for, not admin or cleaning.")}</small></label></div>
          <div className="panel-heading sub"><h3>{L("Wat betaal jy elke maand, al kom daar geen kliënt nie?", "What do you pay every month, even if no client comes?")}</h3><button type="button" className="secondary-button compact" onClick={fromBooks} disabled={books.isLoading}>{L("Haal uit my boeke", "Get from my books")}</button></div>
          {bookMonths > 0 && <p className="micro-note">{L(`Gemiddeld per maand, uit ${bookMonths === 1 ? "1 maand" : `${bookMonths} maande`} se uitgawes in jou boeke. Kyk of dit reg lyk en verander wat nodig is.`, `Monthly average from ${bookMonths} month${bookMonths === 1 ? "" : "s"} of expenses in your books. Check that it looks right and change what you need to.`)}</p>}
          {costs.fixed.map((row, index) => <div className="cost-row two" key={index}><input aria-label={L("Koste", "Cost")} value={row.name} onChange={setFixed(index, "name")} />{number(row.amount, setFixed(index, "amount"), { placeholder: "R", "aria-label": `${row.name || L("Koste", "Cost")} (R)` })}<button type="button" className="icon-button" aria-label={L("Verwyder", "Remove")} onClick={() => setCosts((old) => ({ ...old, fixed: old.fixed.filter((_, i) => i !== index) }))}><Trash2 size={15} /></button></div>)}
          <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setCosts((old) => ({ ...old, fixed: [...old.fixed, { name: "", amount: "" }] }))}><Plus size={14} /> {L("Nog 'n koste", "Another cost")}</button><button className="primary-button" disabled={saveCosts.isPending || !planReady}>{saveCosts.isPending ? L("Stoor…", "Saving…") : L("Stoor en gaan aan", "Save and continue")}</button></div>
          {saveCosts.error && <p className="error-note">{saveCosts.error.message}</p>}
        </form>}
      </section>

      <section className="panel"><h2>2. {L("Een werk of produk", "One job or product")}</h2>
        <div className="month-picker trades" role="group" aria-label={L("Begin met 'n voorbeeld", "Start with an example")}>{Object.entries(TRADES).map(([key, trade]) => <button key={key} type="button" onClick={() => pickTrade(key)}>{en ? trade.en : trade.af}</button>)}</div>
        <form className="tax-form" onSubmit={(event) => { event.preventDefault(); saveJob.mutate(); }}>
          <div className="form-grid"><label>{L("Wat doen of verkoop jy?", "What do you do or sell?")}<input value={job.name} onChange={setJ("name")} placeholder={L("Byvoorbeeld: Gel-stel", "For example: Gel set")} /></label>
            <div className="time-pair"><label>{L("Ure", "Hours")}{number(job.hours, setJ("hours"), { step: 1 })}</label><label>{L("Minute", "Minutes")}{number(job.minutes, setJ("minutes"), { step: 1, max: 59 })}</label><small>{L("Hoe lank neem dit, van begin tot einde? Tel opstel en skoonmaak by.", "How long does it take, start to finish? Include setting up and cleaning.")}</small></div></div>
          <h3>{L("Wat gebruik jy daarvoor?", "What do you use for it?")}</h3>
          <div className="cost-row heads" aria-hidden="true"><span>{L("Produk of onderdeel", "Product or part")}</span><span>{L("Wat kos dit? (R)", "What does it cost? (R)")}</span><span>{L("Vir hoeveel werke hou dit?", "How many jobs does it last?")}</span><span>{L("Per werk", "Per job")}</span><span /></div>
          {job.materials.map((row, index) => <div className="cost-row" key={index}><label><span>{L("Produk of onderdeel", "Product or part")}</span><input value={row.name} onChange={setRow(index, "name")} /></label><label><span>{L("Wat kos dit? (R)", "What does it cost? (R)")}</span>{number(row.cost, setRow(index, "cost"))}</label><label><span>{L("Vir hoeveel werke hou dit?", "How many jobs does it last?")}</span>{number(row.uses, setRow(index, "uses"), { min: 1, step: 1 })}</label><b>{formatCurrency((Number(row.cost) || 0) / Math.max(1, Number(row.uses) || 1))}</b><button type="button" className="icon-button" aria-label={L("Verwyder", "Remove")} disabled={job.materials.length < 2} onClick={() => setJob((old) => ({ ...old, materials: old.materials.filter((_, i) => i !== index) }))}><Trash2 size={15} /></button></div>)}
          <button type="button" className="secondary-button compact" onClick={() => setJob((old) => ({ ...old, materials: [...old.materials, { name: "", cost: "", uses: "1" }] }))}><Plus size={14} /> {L("Nog 'n produk", "Another product")}</button>
          {[L("Ontwerp van die patroon", "Design of the pattern")].some((name) => job.materials.some((row) => row.name === name)) && <p className="micro-note"><strong>{L("Borduur jy dieselfde patroon oor en oor?", "Do you embroider the same pattern many times?")}</strong> {L("Deel die koste van die ontwerp deur die aantal stukke. Kos die patroon R200 en maak jy 20 hemde, tik 200 en 20. Werk die prys vir een stuk uit, en tel net die tyd wat jy self daarmee besig is.", "Spread the cost of the design over the number of pieces. If the pattern costs R200 and you make 20 shirts, enter 200 and 20. Work out the price for one piece, and count only the time you are busy with it yourself.")}</p>}
          <p className="micro-note">{L("Voorbeeld: 'n bottel gel kos R300 en hou vir 20 kliënte. Tik 300 en 20. Gebruik die volle prys wat jy betaal, BTW ingesluit, want jy kan nie BTW terugeis nie.", "Example: a bottle of gel costs R300 and lasts 20 clients. Enter 300 and 20. Use the full price you pay, VAT included, because you cannot claim VAT back.")}</p>
          <details className="more-options" key={job.id || "new"} open={Number(job.km) > 0 || Number(job.helper) > 0 || Number(job.feePct) > 0 || undefined}><summary>{L("Ry jy, betaal jy 'n helper of 'n kaartmasjien?", "Do you travel, pay a helper or use a card machine?")}</summary><div className="form-grid">
            <label>{L("Kilometers heen en terug", "Kilometres there and back")}{number(job.km, setJ("km"))}</label><label>{L("Koste per km (R)", "Cost per km (R)")}{number(job.perKm, setJ("perKm"))}</label>
            <label>{L("Helper vir hierdie werk (R)", "Helper for this job (R)")}{number(job.helper, setJ("helper"))}</label><label>{L("Kaartmasjien-fooi (%)", "Card machine fee (%)")}{number(job.feePct, setJ("feePct"), { max: 50 })}</label></div></details>
          <div className="form-grid last"><label>{L("Wat vra jy nou? (R)", "What do you charge now? (R)")}{number(job.current, setJ("current"))}<small>{L("Los leeg as jy nog nie 'n prys het nie.", "Leave blank if you do not have a price yet.")}</small></label><label>{L("Ekstra wins vir die besigheid (%)", "Extra profit for the business (%)")}{number(job.profitPct, setJ("profitPct"))}<small>{L("Vir stil maande, nuwe toerusting en foute.", "For quiet months, new equipment and mistakes.")}</small></label></div>

          <Answer result={result} planReady={planReady} L={L} />
          <div className="form-actions"><button className="primary-button" disabled={saveJob.isPending || !result.ready || !planReady}>{saveJob.isPending ? L("Stoor…", "Saving…") : job.id ? L("Werk my pryslys by", "Update my price list") : L("Stoor in my pryslys", "Save to my price list")}</button>{job.id && <button type="button" className="secondary-button" onClick={() => { setJob(blankJob()); setNote(""); }}>{L("Nuwe berekening", "New calculation")}</button>}</div>
          {saveJob.error && <p className="error-note">{saveJob.error.message}</p>}{note && <p className="notice" role="status">{note}</p>}
        </form>
      </section>
      <div className="salary-note"><strong>{L("Betaal minder belasting, op die regte manier", "Pay less tax, the right way")}</strong><p>{L("Hierdie bladsy help jou net met jou prys. Om jou produkte, huur, data en ry-koste van jou belasbare wins af te trek, moet jy dit ook by Transaksies aanteken en die strokies bêre. Jou eie tyd kan jy nie as uitgawe eis nie.", "This page only helps you with your price. To deduct your products, rent, data and travel costs from your taxable profit, you must also record them under Transactions and keep the receipts. You cannot claim your own time as an expense.")}</p></div>
    </>}

    {view === "list" && <section className="panel"><h2>{L("My pryslys", "My price list")}</h2>{list.isLoading ? <p>{L("Laai…", "Loading…")}</p> : list.error ? <p className="error-note">{list.error.message}</p> : !list.data?.length ? <p className="empty-state">{L("Nog geen pryse gestoor nie. Begin by Bereken 'n prys.", "No prices saved yet. Start with Work out a price.")}</p> : <ul className="tx-list">{list.data.map((row) => { const now = priceJob({ ...row, current: row.price }, plan); return <li key={row.id} className="tx-row price"><div><strong>{appText(row.name, en)}</strong><small>{L("Kos jou", "Costs you")} {formatCurrency(now.costs)} · {L("Jy hou", "You keep")} {formatCurrency(now.current?.left || 0)}</small>{planReady && now.current && <em className={now.current.verdict}>{verdictText(now.current.verdict, L)}</em>}</div><b>{formatCurrency(row.price)}</b><span className="row-buttons"><button type="button" className="secondary-button compact" onClick={() => { setJob(shownJob({ ...blankJob(), ...row })); setNote(""); setView("calc"); setCostsOpen(!planReady); window.scrollTo({ top: 0 }); }}>{L("Wysig", "Edit")}</button><button type="button" className="icon-button" disabled={remove.isPending} onClick={() => { if (window.confirm(L(`Verwyder ${appText(row.name, en)} uit jou pryslys?`, `Remove ${appText(row.name, en)} from your price list?`))) remove.mutate(row); }}>{L("Vee uit", "Delete")}</button></span></li>; })}</ul>}{remove.error && <p className="error-note">{remove.error.message}</p>}
      <p className="micro-note">{L("Verander jou huur of ure, dan werk die app hierdie lys vanself by. Jou pryse bly soos jy dit gestoor het.", "If your rent or hours change, the app updates this list by itself. Your prices stay as you saved them.")}</p></section>}
  </main>;
}
function verdictText(key, L) { return { loss: L("Jy verloor geld", "You lose money"), low: L("Te min vir jou tyd", "Too little for your time"), ok: L("Dek jou koste en tyd", "Covers your costs and time"), good: L("Goeie prys", "Good price") }[key]; }
function Answer({ result, planReady, L }) {
  if (!planReady) return <p className="notice">{L("Vul eers Stap 1 in, dan wys die app jou prys hier.", "First fill in Step 1, then the app shows your price here.")}</p>;
  if (!result.ready) return <p className="notice">{L("Tik in hoe lank die werk neem, dan wys die app jou prys hier.", "Enter how long the job takes, then the app shows your price here.")}</p>;
  const now = result.current, hour = (value) => `${formatCurrency(value)} ${L("per uur", "per hour")}`;
  return <div className="price-answer">
    <div className="jar-balance"><small>{L("Vra omtrent", "Charge about")}</small><strong>{formatCurrency(result.suggested)}</strong><span>{L("Dit dek jou koste, jou eie geld en jou ekstra wins.", "This covers your costs, your own pay and your extra profit.")}</span></div>
    {now && <div className={`price-now ${now.verdict}`}><strong>{L("Jou prys nou", "Your price now")}: {formatCurrency(now.price)} · {verdictText(now.verdict, L)}</strong>
      <p>{now.verdict === "loss" ? L(`Elke keer as jy dit doen, betaal jy ${formatCurrency(-now.left)} uit jou eie sak.`, `Every time you do this, you pay ${formatCurrency(-now.left)} out of your own pocket.`) : now.verdict === "low" ? L(`Jy hou ${formatCurrency(now.left)} oor. Dit is ${hour(now.perHour)}, minder as wat jy vir jouself wil verdien.`, `You keep ${formatCurrency(now.left)}. That is ${hour(now.perHour)}, less than you want to earn for yourself.`) : now.verdict === "ok" ? L(`Jy hou ${formatCurrency(now.left)} oor, omtrent ${hour(now.perHour)}. Daar is net min of niks ekstra vir stil maande nie.`, `You keep ${formatCurrency(now.left)}, about ${hour(now.perHour)}. There is just little or nothing extra for quiet months.`) : L(`Jy hou ${formatCurrency(now.left)} oor, omtrent ${hour(now.perHour)}, en daar is iets ekstra vir die besigheid.`, `You keep ${formatCurrency(now.left)}, about ${hour(now.perHour)}, and there is something extra for the business.`)}</p></div>}
    <details className="tax-help"><summary>{L("Hoe is dit uitgewerk?", "How was this worked out?")}</summary><div className="record-list tax-steps">
      {[[L("Produkte en onderdele", "Products and parts"), result.materials], [L("Ry-koste", "Travel"), result.travel], [L("Helper", "Helper"), result.helper], [L("Deel van jou vaste koste", "Share of your running costs"), result.overhead]].filter(([, value], i) => i === 0 || i === 3 || value > 0).map(([name, value]) => <div className="record-row" key={name}><div>{name}</div><b>{formatCurrency(value)}</b></div>)}
      <div className="record-row tax-strong"><div>{L("Wat dit jou kos", "What it costs you")}</div><b>{formatCurrency(result.costs)}</b></div>
      <div className="record-row"><div>{L("Jou eie geld vir die tyd", "Your own pay for the time")}</div><b>{formatCurrency(result.pay)}</b></div>
      {result.atSuggested.fee > 0 && <div className="record-row"><div>{L("Kaartmasjien-fooi", "Card machine fee")}</div><b>{formatCurrency(result.atSuggested.fee)}</b></div>}
      <div className="record-row"><div>{L("Ekstra vir die besigheid", "Extra for the business")}</div><b>{formatCurrency(result.atSuggested.business)}</b></div>
      <div className="record-row tax-strong"><div>{L("Voorgestelde prys, afgerond", "Suggested price, rounded")}</div><b>{formatCurrency(result.suggested)}</b></div></div></details>
  </div>;
}
