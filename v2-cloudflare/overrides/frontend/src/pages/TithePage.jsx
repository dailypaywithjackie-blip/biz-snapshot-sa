import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import "@/styles/feature-additions.css";

export function TithePage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(null);
  const transactions = useQuery({ queryKey: ["tithe-transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filter({ business_id: id }) });
  const payments = useQuery({ queryKey: ["reserve-payments", id, "giving"], enabled: Boolean(id), queryFn: () => base44.entities.ReservePayment.filter({ business_id: id, reserve_type: "giving" }, "-date") });
  const tx = transactions.data || [];
  const { income, fees } = businessIncomeAndFees(tx);
  const { business: businessExpenses } = expenseTotals(tx);
  const basis = activeBusiness?.giving_basis || "profit";
  const rate = Number(activeBusiness?.giving_rate ?? 0.1);
  const givingBase = Math.max(0, basis === "income" ? income - fees : income - fees - businessExpenses);
  const planned = givingBase * rate;
  const paid = (payments.data || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const save = useMutation({
    mutationFn: () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(language === "en" ? "Enter an amount greater than zero." : "Voer 'n bedrag groter as nul in.");
      const payload = { business_id: id, reserve_type: "giving", date, amount: Math.round(value * 100) / 100, note: note.trim() };
      return editing ? base44.entities.ReservePayment.update(editing.id, payload) : base44.entities.ReservePayment.create(payload);
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["reserve-payments", id, "giving"] }); setAmount(""); setNote(""); setEditing(null); },
  });

  if (!activeBusiness) return <main className="page-wrap"><h1>{t("tithe.title")}</h1><p>{t("sars.createFirst")}</p></main>;

  return (
    <main className="page-wrap">
      <header className="page-heading"><div><p className="eyebrow">{language === "en" ? "TITHE / GIVING" : "TIENDE / GEE"}</p><h1>{t("tithe.title")}</h1><p className="muted">{t("tithe.subtitle")}</p></div></header>
      <section className="stats-grid"><Stat label={t("tithe.planned")} value={planned} /><Stat label={t("tithe.paid")} value={paid} /><Stat label={t("tithe.remaining")} value={Math.max(0, planned - paid)} /></section>
      <section className="panel">
        <h2>{editing ? (language === "en" ? "Edit payment" : "Wysig betaling") : t("tithe.record")}</h2>
        <p className="muted">{t("tithe.basedOn")} {basis === "income" ? t("tithe.incomeBasis") : t("tithe.profitBasis")}.</p>
        {transactions.isError && <p className="error-note">{language === "en" ? "Could not load transactions:" : "Transaksies kon nie laai nie:"} {transactions.error.message}</p>}
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
          <label>{t("tithe.date")}<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label>{t("tithe.amount")}<input type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
          <label className="form-field-wide">{t("tithe.note")}<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
          <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? t("tithe.saving") : editing ? (language === "en" ? "Update payment" : "Werk betaling by") : t("tithe.save")}</button>{editing && <button type="button" className="secondary-button" onClick={() => { setEditing(null); setDate(new Date().toISOString().slice(0,10)); setAmount(""); setNote(""); }}>{language === "en" ? "Cancel" : "Kanselleer"}</button>}</div>
        </form>
        {save.error && <p className="error-note">{save.error.message}</p>}
      </section>
      <section className="panel">
        <h2>{t("tithe.history")}</h2>
        {payments.isLoading ? <p>{t("tithe.loading")}</p> : payments.error ? <p className="error-note">{payments.error.message}</p> : !payments.data?.length ? <p className="empty-state">{t("tithe.empty")}</p> : (
          <div className="record-list">{payments.data.map((item) => <div className="record-row" key={item.id}><div><strong>{formatDate(item.date)}</strong><small>{item.note}</small></div><b>{formatCurrency(item.amount)}</b><button type="button" className="secondary-button compact" onClick={() => { setEditing(item); setDate(item.date || new Date().toISOString().slice(0,10)); setAmount(String(item.amount ?? "")); setNote(item.note || ""); }}>{language === "en" ? "Edit" : "Wysig"}</button></div>)}</div>
        )}
      </section>
    </main>
  );
}
function Stat({ label, value }) { return <article className="stat-card"><small>{label}</small><strong>{formatCurrency(value)}</strong></article>; }
