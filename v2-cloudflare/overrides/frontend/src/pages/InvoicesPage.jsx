import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { useLanguage } from "@/lib/LanguageContext";

export function InvoicesPage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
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
  const accounts = useQuery({
    queryKey: ["accounts", businessId],
    enabled: Boolean(businessId),
    queryFn: () => base44.entities.Account.filter({ business_id: businessId }, "name"),
  });
  const payments = useQuery({
    queryKey: ["invoice-payments", businessId],
    enabled: Boolean(businessId),
    queryFn: () => base44.entities.Payment.filter({ business_id: businessId }),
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
    account_id: "",
    reference: "",
  });

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0), 0),
    [items],
  );

  const create = useMutation({
    mutationFn: async () => {
      const customer = (customers.data || []).find((item) => item.id === customerId) || customers.data?.[0];
      if (!customer) throw new Error(language === "en" ? "Add a customer first." : "Voeg eers 'n kliënt by.");
      const list = invoices.data || [];
      const invoiceNumber = number.trim() || `INV-${String(list.length + 1).padStart(4, "0")}`;
      const cleanItems = items.filter((item) => item.description.trim() || Number(item.unit_price) > 0);
      if (!cleanItems.length || subtotal <= 0) {
        throw new Error(language === "en" ? "Add at least one item with a price." : "Voeg ten minste een item met 'n prys by.");
      }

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
        currency: activeBusiness?.currency || "ZAR",
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["invoices", businessId] });
      await qc.invalidateQueries({ queryKey: ["dashboard", businessId] });
      setItems([{ description: "", quantity: 1, unit_price: "" }]);
      setNotes("");
      setNumber("");
      setDescription("");
    },
  });

  const recordPayment = useMutation({
    mutationFn: async (invoice) => {
      const amount = Math.round((Number(payment.amount) || 0) * 100) / 100;
      if (!(amount > 0)) {
        throw new Error(language === "en" ? "Enter a valid amount." : "Voer 'n geldige bedrag in.");
      }
      const accountId = payment.account_id || accounts.data?.[0]?.id || "";
      if (!accountId) {
        throw new Error(language === "en" ? "Add or select the bank account where this money was received." : "Voeg die bankrekening by of kies waar hierdie geld ontvang is.");
      }
      const recordedPayments = (payments.data || [])
        .filter((row) => row.invoice_id === invoice.id)
        .reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const alreadyPaid = Math.max(Number(invoice.amount_paid || 0), recordedPayments);
      const remaining = Math.max(0, Number(invoice.total || 0) - alreadyPaid);
      if (amount > remaining + 0.005) {
        throw new Error(language === "en" ? "The payment is more than the outstanding amount." : "Die betaling is groter as die bedrag wat uitstaande is.");
      }

      let transaction = null;
      let paymentRow = null;
      try {
        transaction = await base44.entities.Transaction.create({
          business_id: businessId,
          account_id: accountId,
          direction: "in",
          date: payment.date,
          description: `Invoice payment ${invoice.number || invoice.invoice_number || ""}`.trim(),
          party: invoice.customer_name || "",
          category: "Sales",
          expense_type: "business",
          status: "received",
          amount,
          fees: 0,
          currency: activeBusiness?.currency || "ZAR",
          note: payment.reference.trim(),
        });

        paymentRow = await base44.entities.Payment.create({
          business_id: businessId,
          invoice_id: invoice.id,
          transaction_id: transaction?.id || null,
          account_id: accountId,
          paid_date: payment.date,
          amount,
          method: payment.method,
          reference: payment.reference.trim(),
        });

        const nextPaid = Math.round((alreadyPaid + amount) * 100) / 100;
        await base44.entities.Invoice.update(invoice.id, {
          amount_paid: nextPaid,
          status: nextPaid + 0.005 >= Number(invoice.total || 0) ? "paid" : "partially_paid",
        });
      } catch (error) {
        // Best-effort compensation prevents a failed invoice update leaving
        // an orphan ledger transaction or payment record.
        if (paymentRow?.id) {
          try { await base44.entities.Payment.delete(paymentRow.id); } catch (cleanupError) {
            console.error("Could not roll back invoice payment row", cleanupError);
          }
        }
        if (transaction?.id) {
          try { await base44.entities.Transaction.delete(transaction.id); } catch (cleanupError) {
            console.error("Could not roll back invoice payment transaction", cleanupError);
          }
        }
        throw error;
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries();
      setPayingFor(null);
      setPayment({
        amount: "",
        date: new Date().toISOString().slice(0, 10),
        method: "EFT",
        account_id: "",
        reference: "",
      });
    },
  });

  if (!activeBusiness) {
    return <main className="page-wrap"><h1>{t("invoice.title")}</h1><p>{t("sars.createFirst")}</p></main>;
  }

  const paidFor = (invoice) => {
    const recorded = (payments.data || [])
      .filter((row) => row.invoice_id === invoice.id)
      .reduce((sum, row) => sum + Number(row.amount || 0), 0);
    return Math.max(Number(invoice.amount_paid || 0), recorded);
  };

  return (
    <main className="page-wrap">
      <header className="page-heading">
        <div>
          <p className="eyebrow">{language === "en" ? "INVOICES" : "FAKTURE"}</p>
          <h1>{t("invoice.title")}</h1>
          <p className="muted">{t("invoice.subtitle")}</p>
        </div>
      </header>

      <section className="panel">
        <h2>{t("invoice.new")}</h2>
        <div className="notice">{t("invoice.noVat")}</div>
        {customers.isLoading ? <p>{language === "en" ? "Loading customers…" : "Laai kliënte…"}</p> : !customers.data?.length ? (
          <div className="notice">{t("invoice.noCustomers")}</div>
        ) : (
          <form className="stack-form" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
            <div className="form-grid">
              <label>{t("invoice.customer")}
                <select required value={customerId || customers.data[0]?.id || ""} onChange={(event) => setCustomerId(event.target.value)}>
                  {customers.data.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
                </select>
              </label>
              <label>{t("invoice.number")}
                <input value={number} onChange={(event) => setNumber(event.target.value)} placeholder={`INV-${String((invoices.data?.length || 0) + 1).padStart(4, "0")}`} />
              </label>
              <label>{t("invoice.issue")}
                <input type="date" required value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
              </label>
              <label>{t("invoice.due")}
                <input type="date" required value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              </label>
              <label>{t("invoice.description")}
                <input value={description} onChange={(event) => setDescription(event.target.value)} />
              </label>
            </div>

            <div className="panel-sub">
              <div className="panel-heading">
                <h3>{t("invoice.items")}</h3>
                <button type="button" className="secondary-button" onClick={() => setItems((current) => [...current, { description: "", quantity: 1, unit_price: "" }])}>{t("invoice.addItem")}</button>
              </div>
              {items.map((item, index) => (
                <div className="line-item" key={index}>
                  <label>{t("invoice.itemDescription")}
                    <input value={item.description} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} />
                  </label>
                  <label>{t("invoice.quantity")}
                    <input type="number" min="0" step="0.01" value={item.quantity} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} />
                  </label>
                  <label>{t("invoice.price")}
                    <input type="number" min="0" step="0.01" value={item.unit_price} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, unit_price: event.target.value } : row))} />
                  </label>
                  {items.length > 1 && <button type="button" className="icon-button" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}>{language === "en" ? "Remove" : "Verwyder"}</button>}
                </div>
              ))}
            </div>

            <label>{t("invoice.note")}
              <textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </label>
            <div className="invoice-totals">
              <span className="grand-total">{t("invoice.total")} <b>{formatCurrency(subtotal)}</b></span>
            </div>
            <button className="primary-button" disabled={create.isPending || subtotal <= 0}>
              {create.isPending ? t("invoice.saving") : t("invoice.save")}
            </button>
            {create.error && <p className="error-note">{create.error.message}</p>}
          </form>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading"><h2>{t("invoice.list")}</h2><span className="count-pill">{invoices.data?.length || 0}</span></div>
        {invoices.isLoading || payments.isLoading ? <p>{language === "en" ? "Loading invoices…" : "Laai fakture…"}</p> : invoices.error || payments.error ? (
          <p className="error-note">{(invoices.error || payments.error).message}</p>
        ) : !invoices.data?.length ? (
          <p className="empty-state">{t("invoice.noInvoices")}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t("invoice.number")}</th><th>{t("invoice.date")}</th><th>{t("invoice.customer")}</th><th>{t("invoice.status")}</th><th>{t("invoice.total")}</th><th>{t("invoice.paid")}</th><th>{t("invoice.remaining")}</th><th></th></tr></thead>
              <tbody>
                {invoices.data.map((invoice) => {
                  const paid = paidFor(invoice);
                  const left = Math.max(0, Number(invoice.total || 0) - paid);
                  return (
                    <tr key={invoice.id}>
                      <td>{invoice.number}</td><td>{formatDate(invoice.issue_date)}</td><td>{invoice.customer_name}</td><td>{invoice.status}</td>
                      <td>{formatCurrency(invoice.total)}</td><td>{formatCurrency(paid)}</td><td>{formatCurrency(left)}</td>
                      <td><button className="secondary-button compact" onClick={() => {
                        setPayingFor(invoice);
                        setPayment((current) => ({ ...current, amount: left.toFixed(2), account_id: current.account_id || accounts.data?.[0]?.id || "" }));
                      }} disabled={left <= 0}>{t("invoice.recordPayment")}</button></td>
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
            <h2>{t("invoice.recordPayment")} · {payingFor.number}</h2>
            <form className="stack-form" onSubmit={(event) => { event.preventDefault(); recordPayment.mutate(payingFor); }}>
              <label>{language === "en" ? "Amount (R)" : "Bedrag (R)"}
                <input type="number" min="0.01" max={Math.max(0, Number(payingFor.total) - paidFor(payingFor))} step="0.01" required value={payment.amount} onChange={(event) => setPayment((current) => ({ ...current, amount: event.target.value }))} />
              </label>
              <label>{t("invoice.date")}
                <input type="date" required value={payment.date} onChange={(event) => setPayment((current) => ({ ...current, date: event.target.value }))} />
              </label>
              <label>{language === "en" ? "Deposit into account" : "Ontvang in rekening"}
                <select required value={payment.account_id || accounts.data?.[0]?.id || ""} onChange={(event) => setPayment((current) => ({ ...current, account_id: event.target.value }))}>
                  <option value="">{language === "en" ? "Choose account" : "Kies rekening"}</option>
                  {(accounts.data || []).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                </select>
              </label>
              <label>{language === "en" ? "Method" : "Metode"}
                <select value={payment.method} onChange={(event) => setPayment((current) => ({ ...current, method: event.target.value }))}>
                  <option>EFT</option><option>{language === "en" ? "Card" : "Kaart"}</option><option>{language === "en" ? "Cash" : "Kontant"}</option><option>{language === "en" ? "Other" : "Ander"}</option>
                </select>
              </label>
              <label>{language === "en" ? "Reference" : "Verwysing"}
                <input value={payment.reference} onChange={(event) => setPayment((current) => ({ ...current, reference: event.target.value }))} />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={() => setPayingFor(null)}>{language === "en" ? "Cancel" : "Kanselleer"}</button>
                <button className="primary-button" disabled={recordPayment.isPending || accounts.isLoading || !accounts.data?.length}>{recordPayment.isPending ? (language === "en" ? "Saving…" : "Stoor…") : (language === "en" ? "Save payment" : "Stoor betaling")}</button>
              </div>
              {recordPayment.error && <p className="error-note">{recordPayment.error.message}</p>}
              {!accounts.isLoading && !accounts.data?.length && <p className="error-note">{language === "en" ? "Add a bank account before recording a received payment." : "Voeg eers 'n bankrekening by voordat jy 'n ontvangde betaling aanteken."}</p>}
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
