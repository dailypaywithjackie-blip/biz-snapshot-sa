import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import "@/styles/feature-additions.css";

export function TithePage() {
  const { activeBusiness } = useBusinesses();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const transactions = useQuery({
    queryKey: ["tithe-transactions", id],
    enabled: Boolean(id),
    queryFn: () => base44.entities.Transaction.filter({ business_id: id }),
  });
  const payments = useQuery({
    queryKey: ["reserve-payments", id, "giving"],
    enabled: Boolean(id),
    queryFn: () => base44.entities.ReservePayment.filter({ business_id: id, reserve_type: "giving" }, "-date"),
  });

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
      if (!(value > 0)) throw new Error("Voer 'n bedrag groter as nul in.");
      return base44.entities.ReservePayment.create({
        business_id: id,
        reserve_type: "giving",
        date,
        amount: Math.round(value * 100) / 100,
        note: note.trim(),
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["reserve-payments", id, "giving"] });
      setAmount("");
      setNote("");
    },
  });

  if (!activeBusiness) return <main className="page-wrap"><h1>Tiende / Gee</h1><p>Skep eers 'n besigheid.</p></main>;

  return (
    <main className="page-wrap">
      <header className="page-heading">
        <div>
          <p className="eyebrow">TIENDE / GEE</p>
          <h1>Tiende / Gee tracker</h1>
          <p className="muted">Hou rekord van wat bereken is, wat jy betaal het en wat oorbly.</p>
        </div>
      </header>
      <section className="stats-grid">
        <Stat label="Beplan" value={planned} />
        <Stat label="Reeds betaal" value={paid} />
        <Stat label="Oorbly" value={Math.max(0, planned - paid)} />
      </section>
      <section className="panel">
        <h2>Rekordeer betaling</h2>
        <p className="muted">Bereken op {basis === "income" ? "besigheidsinkomste ná fooie" : "besigheidswins ná fooie en besigheidsuitgawes"}.</p>
        {transactions.isError && <p className="error-note">Transaksies kon nie laai nie: {transactions.error.message}</p>}
        <form className="form-grid" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
          <label>Datum<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>Bedrag (R)<input type="number" min="0.01" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} /></label>
          <label className="form-field-wide">Nota<input value={note} onChange={event => setNote(event.target.value)} /></label>
          <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? "Stoor…" : "Stoor betaling"}</button></div>
        </form>
        {save.error && <p className="error-note">{save.error.message}</p>}
      </section>
      <section className="panel">
        <h2>Betalingsgeskiedenis</h2>
        {payments.isLoading ? <p>Laai…</p> : payments.error ? <p className="error-note">{payments.error.message}</p> : !payments.data?.length ? <p className="empty-state">Nog geen betalings aangeteken nie.</p> : (
          <div className="record-list">
            {payments.data.map(item => (
              <div className="record-row" key={item.id}>
                <div><strong>{formatDate(item.date)}</strong><small>{item.note}</small></div>
                <b>{formatCurrency(item.amount)}</b>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function Stat({ label, value }) {
  return <article className="stat-card"><small>{label}</small><strong>{formatCurrency(value)}</strong></article>;
}
