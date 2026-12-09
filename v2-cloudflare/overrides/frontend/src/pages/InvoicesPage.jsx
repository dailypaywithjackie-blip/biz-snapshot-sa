import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { formatCurrency, formatDate } from "@/lib/format";

export function InvoicesPage() {
  const { activeBusiness } = useBusinesses();
  const businessId = activeBusiness?.id;
  const qc = useQueryClient();
  const customers = useQuery({
    queryKey: ["customers", businessId],
    enabled: Boolean(businessId),
    queryFn: () => base44.entities.Customer.filter({ business_id: businessId }, "name"),
  });
  const invoices = useQuery({
    queryKey: ["invoices", businessId],
    enabled: Boolean(businessId),
    queryFn: () => base44.entities.Invoice.filter({ business_id: businessId }, "-issue_date"),
  });

  const [customerId, setCustomerId] = useState("");
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 30);
    return date.toISOString().slice(0, 10);
  });
  const [number, setNumber] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState([{ description: "", quantity: 1, unit_price: "" }]);
  const [notes, setNotes] = useState("");
  const [payingFor, setPayingFor] = useState(null);
  const [payment, setPayment] = useState({
    amount: "",
    date: new Date().toISOString().slice(0, 10),
    method: "EFT",
    reference: "",
  });

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0), 0),
    [items],
  );

  const create = useMutation({
    mutationFn: async () => {
      const customer = (customers.data || []).find((item) => item.id === customerId) || customers.data?.[0];
      if (!customer) throw new Error("Voeg eers 'n kliënt by.");
      const list = invoices.data || [];
      const invoiceNumber = number.trim() || `INV-${String(list.length + 1).padStart(4, "0")}`;
      const cleanItems = items.filter((item) => item.description.trim() || Number(item.unit_price) > 0);
      if (!cleanItems.length || subtotal <= 0) throw new Error("Voeg ten minste een item met 'n prys by.");

      return base44.entities.Invoice.create({
        business_id: businessId,
        customer_id: customer.id,
        customer_name: customer.name,
        number: invoiceNumber,
        issue_date: issueDate,
        due_date: dueDate,
        status: "draft",
        items: cleanItems,
        vat_rate: 0,
        subtotal,
        vat_amount: 0,
        total: subtotal,
        amount_paid: 0,
        payment_methods: ["eft"],
        notes,
        description,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["invoices", businessId] });
      qc.invalidateQueries({ queryKey: ["dashboard", businessId] });
      setItems([{ description: "", quantity: 1, unit_price: "" }]);
      setNotes("");
      setNumber("");
      setDescription("");
    },
  });

  const recordPayment = useMutation({
    mutationFn: async (invoice) => {
      const amount = Number(payment.amount) || 0;
      if (amount <= 0) throw new Error("Voer 'n geldige bedrag in.");
      const paid = Number(invoice.amount_paid || 0) + amount;
      if (paid > Number(invoice.total || 0) + 0.005) {
        throw new Error("Die betaling is groter as die bedrag wat uitstaande is.");
      }
      await base44.entities.Payment.create({
        business_id: businessId,
        invoice_id: invoice.id,
        paid_date: payment.date,
        amount,
        method: payment.method,
        reference: payment.reference,
      });
      await base44.entities.Invoice.update(invoice.id, {
        amount_paid: paid,
        status: paid >= Number(invoice.total || 0) ? "paid" : "partially_paid",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["invoices", businessId] });
      qc.invalidateQueries({ queryKey: ["dashboard", businessId] });
      setPayingFor(null);
      setPayment({
        amount: "",
        date: new Date().toISOString().slice(0, 10),
        method: "EFT",
        reference: "",
      });
    },
  });

  if (!activeBusiness) {
    return <main className="page-wrap"><h1>Fakture</h1><p>Skep eers 'n besigheid.</p></main>;
  }

  return (
    <main className="page-wrap">
      <header className="page-heading">
        <div>
          <p className="eyebrow">FAKTURE</p>
          <h1>Fakture</h1>
          <p className="muted">Skep eenvoudige fakture en hou gedeeltelike betalings dop.</p>
        </div>
      </header>

      <section className="panel">
        <h2>Skep nuwe faktuur</h2>
        <div className="notice">
          Biz Snapshot se fakture is vir eenmansaakeienaars wat nie vir BTW geregistreer is nie.
          Geen BTW word by die pryse gevoeg of as BTW bereken nie.
        </div>
        {customers.isLoading ? <p>Laai kliënte…</p> : !customers.data?.length ? (
          <div className="notice">Voeg eers 'n kliënt by onder Klante voordat jy 'n faktuur skep.</div>
        ) : (
          <form className="stack-form" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
            <div className="form-grid">
              <label>Kliënt
                <select required value={customerId || customers.data[0]?.id || ""} onChange={(event) => setCustomerId(event.target.value)}>
                  {customers.data.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
                </select>
              </label>
              <label>Faktuurnommer
                <input value={number} onChange={(event) => setNumber(event.target.value)} placeholder={`INV-${String((invoices.data?.length || 0) + 1).padStart(4, "0")}`} />
              </label>
              <label>Uitgereik op
                <input type="date" required value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
              </label>
              <label>Betaal voor
                <input type="date" required value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              </label>
              <label>Faktuur beskrywing
                <input value={description} onChange={(event) => setDescription(event.target.value)} />
              </label>
            </div>

            <div className="panel-sub">
              <div className="panel-heading">
                <h3>Lynitems</h3>
                <button type="button" className="secondary-button" onClick={() => setItems((current) => [...current, { description: "", quantity: 1, unit_price: "" }])}>+ Voeg item by</button>
              </div>
              {items.map((item, index) => (
                <div className="line-item" key={index}>
                  <label>Beskrywing
                    <input value={item.description} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} />
                  </label>
                  <label>Hoeveelheid
                    <input type="number" min="0" step="0.01" value={item.quantity} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} />
                  </label>
                  <label>Prys per item
                    <input type="number" min="0" step="0.01" value={item.unit_price} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, unit_price: event.target.value } : row))} />
                  </label>
                  {items.length > 1 && <button type="button" className="icon-button" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}>Verwyder</button>}
                </div>
              ))}
            </div>

            <label>Nota / voorwaardes
              <textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </label>
            <div className="invoice-totals">
              <span className="grand-total">Totaal <b>{formatCurrency(subtotal)}</b></span>
            </div>
            <button className="primary-button" disabled={create.isPending || subtotal <= 0}>
              {create.isPending ? "Stoor…" : "Stoor faktuur as konsep"}
            </button>
            {create.error && <p className="error-note">{create.error.message}</p>}
          </form>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading"><h2>Faktuurlys</h2><span className="count-pill">{invoices.data?.length || 0}</span></div>
        {invoices.isLoading ? <p>Laai fakture…</p> : invoices.error ? <p className="error-note">{invoices.error.message}</p> : !invoices.data?.length ? (
          <p className="empty-state">Nog geen fakture nie.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nommer</th><th>Datum</th><th>Kliënt</th><th>Status</th><th>Totaal</th><th>Betaal</th><th>Oorbly</th><th></th></tr></thead>
              <tbody>
                {invoices.data.map((invoice) => {
                  const paid = Number(invoice.amount_paid || 0);
                  const left = Math.max(0, Number(invoice.total || 0) - paid);
                  return (
                    <tr key={invoice.id}>
                      <td>{invoice.number}</td><td>{formatDate(invoice.issue_date)}</td><td>{invoice.customer_name}</td><td>{invoice.status}</td>
                      <td>{formatCurrency(invoice.total)}</td><td>{formatCurrency(paid)}</td><td>{formatCurrency(left)}</td>
                      <td><button className="secondary-button compact" onClick={() => { setPayingFor(invoice); setPayment((current) => ({ ...current, amount: String(left) })); }} disabled={left <= 0}>Rekordeer betaling</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {payingFor && (
        <div className="modal-backdrop">
          <section className="modal-card">
            <h2>Rekordeer betaling · {payingFor.number}</h2>
            <form className="stack-form" onSubmit={(event) => { event.preventDefault(); recordPayment.mutate(payingFor); }}>
              <label>Bedrag (R)
                <input type="number" min="0.01" max={Math.max(0, Number(payingFor.total) - Number(payingFor.amount_paid || 0))} step="0.01" required value={payment.amount} onChange={(event) => setPayment((current) => ({ ...current, amount: event.target.value }))} />
              </label>
              <label>Datum
                <input type="date" required value={payment.date} onChange={(event) => setPayment((current) => ({ ...current, date: event.target.value }))} />
              </label>
              <label>Metode
                <select value={payment.method} onChange={(event) => setPayment((current) => ({ ...current, method: event.target.value }))}>
                  <option>EFT</option><option>Kaart</option><option>Kontant</option><option>Ander</option>
                </select>
              </label>
              <label>Verwysing
                <input value={payment.reference} onChange={(event) => setPayment((current) => ({ ...current, reference: event.target.value }))} />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={() => setPayingFor(null)}>Kanselleer</button>
                <button className="primary-button" disabled={recordPayment.isPending}>Stoor betaling</button>
              </div>
              {recordPayment.error && <p className="error-note">{recordPayment.error.message}</p>}
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
