import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import { potTotals, writeEntry } from "@/lib/reserve";
import { todayIso } from "@/lib/tax";

function baseOf(transactions, basis) {
  const { income, fees } = businessIncomeAndFees(transactions);
  return basis === "income" ? income - fees : income - fees - expenseTotals(transactions).business;
}

// type: "sars" or "giving". counts(date) limits the target to a tax year; the pot balance is always all time.
export function ReserveJar({ type, business, transactions, rows, loading, error, counts, periodText, basis = "profit", onSavedDate, hint }) {
  const { refresh } = useBusinesses();
  const { language } = useLanguage();
  const L = (af, en) => (language === "en" ? en : af);
  const sars = type === "sars";
  const rateKey = sars ? "sars_reserve_rate" : "giving_rate";
  const rate = Number(business[rateKey] ?? (sars ? 0.25 : 0.1));
  const qc = useQueryClient();
  const empty = { kind: "transfer", date: todayIso(), amount: "", note: "" };
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [percent, setPercent] = useState(null);
  const shownPercent = percent ?? String(Math.round(rate * 1000) / 10);

  const base = baseOf(transactions, basis);
  const target = Math.max(0, base) * rate;
  const pot = potTotals(rows, target, counts);
  const months = [...new Set(transactions.map((x) => String(x.date || "").slice(0, 7)).filter(Boolean))].sort().reverse().map((month) => {
    const value = baseOf(transactions.filter((x) => String(x.date).startsWith(month)), basis);
    const moved = pot.entries.filter((x) => x.kind === "transfer" && String(x.date).startsWith(month)).reduce((sum, x) => sum + Number(x.amount || 0), 0);
    return { month, value, target: value * rate, moved };
  });
  const names = {
    transfer: L("Na spaarrekening oorgeplaas", "Moved to savings account"),
    payment: sars ? L("Aan SARS betaal", "Paid to SARS") : L("Tiende / gif gegee", "Tithe / gift given"),
    withdrawal: L("Vir iets anders uitgehaal", "Taken out for something else"),
  };
  const monthName = (value) => new Intl.DateTimeFormat(language === "en" ? "en-ZA" : "af-ZA", { month: "long", year: "numeric" }).format(new Date(`${value}-01T00:00:00`));
  const reset = () => { setForm({ ...empty, date: todayIso() }); setEditing(null); };
  const reload = () => qc.invalidateQueries({ queryKey: ["reserve-payments", business.id, type] });

  const saveRate = useMutation({
    mutationFn: async () => {
      const value = Number(shownPercent);
      if (!(value >= 0 && value <= 100) || shownPercent === "") throw new Error(L("Kies 'n persentasie tussen 0 en 100.", "Choose a percentage between 0 and 100."));
      await base44.entities.Business.update(business.id, { [rateKey]: Math.round(value * 10) / 1000 });
      await refresh();
    },
    onSuccess: () => setPercent(null),
  });
  const save = useMutation({
    mutationFn: () => {
      const value = Math.round(Number(form.amount) * 100) / 100;
      if (!(value > 0)) throw new Error(L("Voer 'n bedrag groter as nul in.", "Enter an amount greater than zero."));
      if (form.kind === "withdrawal") {
        const others = rows.filter((x) => x.id !== editing).filter((x) => String(x.date) <= form.date);
        const available = potTotals(others, 0).balance;
        if (value > available) throw new Error(L(`Daar was net ${formatCurrency(available)} in die potjie op hierdie datum.`, `There was only ${formatCurrency(available)} in the pot on this date.`));
      }
      const payload = { business_id: business.id, reserve_type: type, date: form.date, amount: value, ...writeEntry(form) };
      return editing ? base44.entities.ReservePayment.update(editing, payload) : base44.entities.ReservePayment.create(payload);
    },
    onSuccess: async () => { onSavedDate?.(form.date); await reload(); reset(); },
  });
  const remove = useMutation({ mutationFn: (id) => base44.entities.ReservePayment.delete(id), onSuccess: async () => { await reload(); reset(); } });
  const set = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));
  const outside = counts && form.date && !counts(form.date);

  if (loading) return <p className="loading-card">{L("Laai…", "Loading…")}</p>;
  if (error) return <p className="error-note">{error.message}</p>;
  return <>
    <section className="panel">
      <h2>{sars ? L("My SARS-spaarpotjie", "My SARS savings pot") : L("My tiende-potjie", "My tithe pot")}</h2>
      <p className="muted">{sars ? L("Soos verkope inkom, groei die bedrag wat jy moet wegsit. Skuif dit na 'n aparte rekening, dan is die geld daar wanneer SARS betaal moet word.", "As sales come in, the amount to set aside grows. Move it to a separate account so the money is there when SARS must be paid.") : L("Soos verkope inkom, groei die bedrag wat jy wil gee. Skuif dit eenkant en teken aan wanneer jy dit gee.", "As sales come in, the amount you want to give grows. Set it aside and record it when you give.")}</p>
      <form className="jar-rate" onSubmit={(event) => { event.preventDefault(); saveRate.mutate(); }}>
        <label>{basis === "income" ? L("Hoeveel % van jou inkomste wil jy wegsit?", "What % of your income do you want to set aside?") : L("Hoeveel % van jou wins wil jy wegsit?", "What % of your profit do you want to set aside?")}<span><input type="number" inputMode="decimal" min="0" max="100" step="0.1" value={shownPercent} onChange={(event) => setPercent(event.target.value)} /><b>%</b></span></label>
        <button className="secondary-button" disabled={percent === null || saveRate.isPending}>{saveRate.isPending ? L("Stoor…", "Saving…") : L("Stoor %", "Save %")}</button>
      </form>
      {percent !== null && <p className="micro-note">{L("'n Nuwe % geld vir al die maande wat hier wys, nie net van nou af nie.", "A new % applies to every month shown here, not only from now on.")}</p>}
      {saveRate.error && <p className="error-note">{saveRate.error.message}</p>}
      {hint}
      <div className="jar-balance"><small>{L("Nou in die potjie", "In the pot now")}</small><strong>{formatCurrency(pot.balance)}</strong></div>
      <div className="stats-grid tax-totals">
        <Stat label={`${L("Moet weggesit word", "To set aside")}${periodText ? ` · ${periodText}` : ""}`} value={target} />
        <Stat label={names.transfer} value={pot.moved} />
        <Stat label={names.payment} value={pot.paid} />
      </div>
      <p className={pot.stillToMove > 0 ? "jar-next" : "jar-next ok"}>{pot.stillToMove > 0 ? <>{L("Skuif nog", "Still to move:")} <strong>{formatCurrency(pot.stillToMove)}</strong> {L("na jou spaarrekening.", "to your savings account.")}</> : pot.ahead > 0 ? <>{L("Jy is voor met", "You are ahead by")} <strong>{formatCurrency(pot.ahead)}</strong>.</> : L("Jy is op datum.", "You are up to date.")}</p>
    </section>

    <section className="panel">
      <h2>{editing ? L("Wysig inskrywing", "Edit entry") : L("Teken geld aan", "Record money")}</h2>
      <form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <label className="form-field-wide">{L("Wat het jy gedoen?", "What did you do?")}<select value={form.kind} onChange={set("kind")}>{Object.entries(names).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
          <small>{form.kind === "transfer" ? L("Die potjie word voller.", "The pot goes up.") : form.kind === "payment" ? L("Dit kom eers uit die potjie. Was daar te min, tel die res as direk uit jou besigheid betaal.", "This comes out of the pot first. If there was too little, the rest counts as paid straight from your business.") : L("Die potjie word leër, en jy moet dit weer terugsit.", "The pot goes down, and you still need to put it back.")}</small></label>
        <label>{L("Datum", "Date")}<input type="date" required value={form.date} onChange={set("date")} /></label>
        <label>{L("Bedrag (R)", "Amount (R)")}<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={form.amount} onChange={set("amount")} /></label>
        <label className="form-field-wide">{L("Nota", "Note")}<input value={form.note} onChange={set("note")} /></label>
        {outside && <p className="notice form-field-wide">{L("Hierdie datum val in 'n ander belastingjaar. Die inskrywing word daar gewys.", "This date falls in another tax year. The entry will be shown there.")}</p>}
        <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? L("Stoor…", "Saving…") : editing ? L("Werk by", "Update") : L("Stoor inskrywing", "Save entry")}</button>
          {editing && <><button type="button" className="secondary-button" onClick={reset}>{L("Kanselleer", "Cancel")}</button><button type="button" className="icon-button" disabled={remove.isPending} onClick={() => { if (window.confirm(L("Vee hierdie inskrywing uit? Dit kan nie teruggebring word nie.", "Delete this entry? This cannot be undone."))) remove.mutate(editing); }}>{L("Vee uit", "Delete")}</button></>}</div>
      </form>
      {(save.error || remove.error) && <p className="error-note">{(save.error || remove.error).message}</p>}
    </section>

    {months.length > 0 && <section className="panel">
      <h2>{L("Maand vir maand", "Month by month")}</h2>
      <div className="table-wrap jar-months"><table><thead><tr><th>{L("Maand", "Month")}</th><th>{basis === "income" ? L("Inkomste", "Income") : L("Wins", "Profit")}</th><th>{L("Sit weg", "Set aside")}</th><th>{L("Oorgeplaas", "Moved")}</th></tr></thead>
        <tbody>{months.map((x) => <tr key={x.month}><td>{monthName(x.month)}</td><td>{formatCurrency(x.value)}</td><td><strong>{formatCurrency(x.target)}</strong></td><td>{formatCurrency(x.moved)}</td></tr>)}</tbody></table></div>
      {months.some((x) => x.value < 0) && <p className="micro-note">{L("In 'n maand met 'n verlies verminder die totaal wat jy moet wegsit.", "In a month with a loss, the total to set aside goes down.")}</p>}
    </section>}

    <section className="panel">
      <h2>{L("Geskiedenis", "History")}</h2>
      {!pot.entries.length ? <p className="empty-state">{L("Nog niks aangeteken nie.", "Nothing recorded yet.")}</p> : <div className="record-list">{pot.entries.map((item) => <div className="record-row" key={item.id}>
        <div><strong>{names[item.kind]}</strong><small>{formatDate(item.date)}{item.note ? ` · ${item.note}` : ""}</small><small>{L("Balans daarna", "Balance after")}: {formatCurrency(item.balanceAfter)}</small></div>
        <b className={item.kind === "transfer" ? "jar-in" : "jar-out"}>{item.kind === "transfer" ? "+" : "−"} {formatCurrency(item.amount)}</b>
        <button type="button" className="secondary-button compact" onClick={() => { setEditing(item.id); setForm({ kind: item.kind, date: String(item.date).slice(0, 10), amount: String(item.amount), note: item.note }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{L("Wysig", "Edit")}</button>
      </div>)}</div>}
    </section>
  </>;
}
function Stat({ label, value }) { return <article className="stat-card"><small>{label}</small><strong>{formatCurrency(value)}</strong></article>; }
