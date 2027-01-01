import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useLanguage } from "@/lib/LanguageContext";
import { appText } from "@/lib/words";
import { formatCurrency } from "@/lib/format";
import { todayIso } from "@/lib/tax";

const OWN_ACCOUNT = "__own__"; // Paid from her own account: counts as an expense, changes no business balance.

// Open supplier invoices with what has been paid. Shared by the supplier page and the report.
export function useSupplierBills(id) {
  const bills = useQuery({ queryKey: ["supplier-bills", id], enabled: Boolean(id), queryFn: () => base44.entities.SupplierBill.filterAll({ business_id: id }, "-issue_date") });
  const payments = useQuery({ queryKey: ["supplier-payments", id], enabled: Boolean(id), queryFn: () => base44.entities.SupplierBillPayment.filterAll({ business_id: id }) });
  const all = (bills.data || []).map((bill) => {
    const paid = (payments.data || []).filter((row) => row.bill_id === bill.id).reduce((sum, row) => sum + Number(row.amount || 0), 0);
    return { ...bill, paid, remaining: Math.max(0, Number(bill.total || 0) - paid) };
  });
  return { all, payments: payments.data || [], open: all.filter((bill) => !["paid", "cancelled"].includes(bill.status) && bill.remaining > 0), isLoading: bills.isLoading || payments.isLoading, error: bills.error || payments.error };
}
export const billStatus = (bill, en) => bill.due_date && bill.due_date < todayIso() ? (en ? "Overdue" : "Agterstallig") : bill.paid > 0 ? (en ? "Partly paid" : "Gedeeltelik betaal") : (en ? "Unpaid" : "Onbetaal");

const blankBill = () => ({ supplier_id: "", bill_number: "", issue_date: todayIso(), due_date: "", description: "", total: "" });
const blankPayment = () => ({ amount: "", date: todayIso(), account_id: "", reference: "" });

export function SupplierBills({ business, suppliers, chosenSupplier }) {
  const { language } = useLanguage();
  const en = language === "en";
  const L = (af, english) => (en ? english : af);
  const id = business.id;
  const qc = useQueryClient();
  const { all, open, payments, isLoading, error } = useSupplierBills(id);
  const accounts = useQuery({ queryKey: ["accounts", id], queryFn: () => base44.entities.Account.filter({ business_id: id }, "name") });
  const [bill, setBill] = useState(blankBill);
  const [paying, setPaying] = useState("");
  const [fixing, setFixing] = useState(null); // the supplier invoice being corrected
  const [showAll, setShowAll] = useState(false);
  const [payment, setPayment] = useState(blankPayment);
  const [message, setMessage] = useState("");
  const numberInput = useRef(null), payForm = useRef(null);
  const names = new Map(suppliers.map((row) => [row.id, row.name]));

  // A supplier saved a moment ago is chosen here straight away.
  useEffect(() => {
    if (!chosenSupplier) return;
    setBill((old) => ({ ...old, supplier_id: chosenSupplier }));
    numberInput.current?.focus();
  }, [chosenSupplier]);
  useEffect(() => { if (paying) payForm.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [paying]);

  const saveBill = useMutation({
    mutationFn: () => {
      const number = bill.bill_number.trim(), total = Math.round(Number(bill.total) * 100) / 100;
      if (!bill.supplier_id) throw new Error(L("Kies eers 'n verskaffer.", "Choose a supplier first."));
      if (!number) throw new Error(L("Voer die faktuurnommer in.", "Enter the invoice number."));
      if (!(total > 0)) throw new Error(L("Voer 'n geldige faktuurbedrag in.", "Enter a valid invoice amount."));
      if (all.some((row) => row.id !== fixing?.id && row.supplier_id === bill.supplier_id && String(row.bill_number).trim().toLowerCase() === number.toLowerCase())) throw new Error(L(`Faktuur ${number} van hierdie verskaffer is reeds in die app.`, `Invoice ${number} from this supplier is already in the app.`));
      if (fixing) {
        const paid = all.find((row) => row.id === fixing.id)?.paid || 0;
        if (total + 0.001 < paid) throw new Error(L(`Jy het reeds ${formatCurrency(paid)} hiervan betaal. Die totaal kan nie minder wees nie. Haal eers die betaling weg.`, `You have already paid ${formatCurrency(paid)} of this. The total cannot be less. Remove the payment first.`));
        // Very old invoices can have VAT stored separately. It is left alone unless the total changes.
        const amounts = Math.round(total * 100) === Math.round(Number(fixing.total) * 100) ? {} : { total, subtotal: total, vat_amount: 0 };
        return base44.entities.SupplierBill.update(fixing.id, { supplier_id: bill.supplier_id, bill_number: number, issue_date: bill.issue_date, due_date: bill.due_date || null, description: bill.description.trim(), ...amounts, status: paid <= 0 ? "unpaid" : paid + 0.005 >= total ? "paid" : "part_paid" });
      }
      return base44.entities.SupplierBill.create({ business_id: id, supplier_id: bill.supplier_id, bill_number: number, issue_date: bill.issue_date, due_date: bill.due_date || null, description: bill.description.trim(), subtotal: total, tax_amount: 0, total, status: "unpaid", currency: business.currency || "ZAR" });
    },
    onSuccess: async () => { await qc.invalidateQueries(); setMessage(fixing ? L("Faktuur gewysig.", "Invoice updated.") : L("Faktuur gestoor. Dit wys nou hieronder as uitstaande.", "Invoice saved. It now shows below as outstanding.")); setFixing(null); setBill({ ...blankBill(), supplier_id: bill.supplier_id }); },
  });
  const payBill = useMutation({
    mutationFn: async () => {
      const row = open.find((item) => item.id === paying);
      if (!row) throw new Error(L("Kies 'n geldige verskafferfaktuur.", "Choose a valid supplier invoice."));
      const amount = Math.round(Number(payment.amount) * 100) / 100;
      if (!(amount > 0) || amount > row.remaining + 0.001) throw new Error(L("Die betaling moet groter as nul wees en mag nie meer as die uitstaande bedrag wees nie.", "The payment must be more than zero and not more than the amount outstanding."));
      if (!payment.account_id) throw new Error(L("Kies die rekening waaruit jy betaal het.", "Choose the account you paid from."));
      const account_id = payment.account_id === OWN_ACCOUNT ? null : payment.account_id;
      const tx = await base44.entities.Transaction.create({ business_id: id, account_id, direction: "out", date: payment.date, description: `${L("Betaling van verskafferfaktuur", "Payment of supplier invoice")} ${row.bill_number}`, party: names.get(row.supplier_id) || L("Verskaffer", "Supplier"), category: "Supplier payment", expense_type: "business", amount, fees: 0, status: "paid", currency: business.currency || "ZAR" });
      let saved;
      try {
        saved = await base44.entities.SupplierBillPayment.create({ business_id: id, bill_id: row.id, supplier_id: row.supplier_id, transaction_id: tx.id, date: payment.date, amount, method: "EFT", account_id, reference: payment.reference.trim() });
        await base44.entities.SupplierBill.update(row.id, { status: row.paid + amount + 0.005 >= Number(row.total || 0) ? "paid" : "part_paid" });
      } catch (problem) {
        if (saved?.id) { try { await base44.entities.SupplierBillPayment.delete(saved.id); } catch { /* keep the first error */ } }
        try { await base44.entities.Transaction.delete(tx.id); } catch { /* keep the first error */ }
        throw problem;
      }
    },
    onSuccess: async () => { await qc.invalidateQueries(); setPaying(""); setPayment(blankPayment()); },
  });
  const change = useMutation({
    mutationFn: async ({ action, row, payment: paidRow }) => {
      if (action === "unpay") {
        const left = Math.max(0, row.paid - Number(paidRow.amount || 0));
        await base44.entities.SupplierBillPayment.delete(paidRow.id);
        try { await base44.entities.SupplierBill.update(row.id, { status: left > 0.005 ? "part_paid" : "unpaid" }); }
        catch (problem) {
          try { await base44.entities.SupplierBillPayment.create({ business_id: id, bill_id: row.id, transaction_id: paidRow.transaction_id, date: paidRow.date, amount: paidRow.amount, method: paidRow.method, reference: paidRow.reference }); } catch { /* keep the first error */ }
          throw problem;
        }
        if (paidRow.transaction_id) { try { await base44.entities.Transaction.delete(paidRow.transaction_id); } catch { throw new Error(L("Die betaling is van die faktuur af, maar die uitgawe staan nog by Transaksies. Vee dit daar uit.", "The payment is off the invoice, but the expense is still under Transactions. Delete it there.")); } }
        return null;
      }
      if ((await base44.entities.SupplierBillPayment.filterAll({ business_id: id, bill_id: row.id })).length) throw new Error(L("Daar is 'n betaling op hierdie faktuur. Haal eers die betaling weg.", "There is a payment on this invoice. Remove the payment first."));
      return base44.entities.SupplierBill.delete(row.id);
    },
    onSuccess: async (_, { action }) => { await qc.invalidateQueries(); if (action === "delete") stopFixing(); },
    onError: () => qc.invalidateQueries(),
  });
  const stopFixing = () => { setFixing(null); setBill(blankBill()); saveBill.reset(); change.reset(); setMessage(""); };
  const startFixing = (row) => { saveBill.reset(); change.reset(); setMessage(""); setPaying(""); setFixing(row); setBill({ supplier_id: row.supplier_id || "", bill_number: row.bill_number || "", issue_date: String(row.issue_date || todayIso()).slice(0, 10), due_date: String(row.due_date || "").slice(0, 10), description: row.description || "", total: String(row.total ?? "") }); numberInput.current?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const ask = (action, row, paidRow) => { if (window.confirm(action === "delete" ? L(`Vee verskafferfaktuur ${row.bill_number} uit? Dit kan nie teruggebring word nie.`, `Delete supplier invoice ${row.bill_number}? This cannot be undone.`) : L(`Haal die betaling van ${formatCurrency(paidRow.amount)} weg? Die uitgawe by Transaksies word ook uitgevee.`, `Remove the payment of ${formatCurrency(paidRow.amount)}? The expense under Transactions is deleted too.`))) change.mutate({ action, row, payment: paidRow }); };
  const current = fixing && all.find((row) => row.id === fixing.id), onIt = current ? payments.filter((row) => row.bill_id === current.id) : [];
  const shown = showAll ? all : open;
  const setB = (key) => (event) => { setMessage(""); setBill((old) => ({ ...old, [key]: event.target.value })); };
  const setP = (key) => (event) => setPayment((old) => ({ ...old, [key]: event.target.value }));
  const payingRow = open.find((row) => row.id === paying);

  return <>
    <section className="panel"><h2>{fixing ? `${L("Wysig verskafferfaktuur", "Edit supplier invoice")} ${fixing.bill_number}` : L("Voeg verskafferfaktuur by", "Add supplier invoice")}</h2>
      <p className="muted">{L("Vir 'n faktuur wat jy nog moet betaal. Dit tel eers as uitgawe wanneer jy die betaling aanteken.", "For an invoice you still have to pay. It only counts as an expense once you record the payment.")}</p>
      {!suppliers.length ? <p className="notice">{L("Voeg eers hierbo 'n verskaffer by.", "First add a supplier above.")}</p> : <form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); saveBill.mutate(); }}>
        <label>{L("Verskaffer", "Supplier")}<select required value={bill.supplier_id} onChange={setB("supplier_id")}><option value="">{L("Kies verskaffer", "Choose supplier")}</option>{suppliers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{L("Faktuurnommer", "Invoice number")}<input ref={numberInput} required value={bill.bill_number} onChange={setB("bill_number")} /></label>
        <label>{L("Faktuurdatum", "Invoice date")}<input required type="date" value={bill.issue_date} onChange={setB("issue_date")} /></label>
        <label>{L("Betaal voor", "Due date")}<input type="date" value={bill.due_date} onChange={setB("due_date")} /></label>
        <label className="form-field-wide">{L("Beskrywing", "Description")}<input value={bill.description} onChange={setB("description")} /></label>
        <label>{L("Totale bedrag (R)", "Total amount (R)")}<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={bill.total} onChange={setB("total")} /></label>
        <div className="form-actions"><button className="primary-button" disabled={saveBill.isPending || isLoading}>{saveBill.isPending ? L("Stoor…", "Saving…") : fixing ? L("Stoor veranderinge", "Save changes") : L("Stoor faktuur", "Save invoice")}</button>{fixing && <button type="button" className="secondary-button" onClick={stopFixing}>{L("Moenie verander nie", "Do not change")}</button>}{current && !onIt.length && <button type="button" className="icon-button" disabled={change.isPending} onClick={() => ask("delete", current)}>{L("Vee faktuur uit", "Delete invoice")}</button>}</div>
      </form>}
      {saveBill.error && <p className="error-note">{saveBill.error.message}</p>}
      {message && <p className="notice">{message}</p>}
      {onIt.length > 0 && <><h3>{L("Betalings op hierdie faktuur", "Payments on this invoice")}</h3><div className="record-list">{onIt.map((row) => <div className="record-row" key={row.id}><div><strong>{formatCurrency(row.amount)}</strong><small>{String(row.date || "").slice(0, 10)}</small></div><button type="button" className="icon-button" disabled={change.isPending} onClick={() => ask("unpay", current, row)}>{L("Haal betaling weg", "Remove payment")}</button></div>)}</div><p className="micro-note">{L("Verkeerde bedrag aangeteken? Haal dit weg en teken dit weer reg aan. Jy kan die faktuur eers uitvee as daar geen betaling op is nie.", "Recorded the wrong amount? Remove it and record it again. You can only delete the invoice once it has no payment on it.")}</p></>}
      {change.error && <p className="error-note">{change.error.message}</p>}
    </section>

    <section className="panel"><div className="panel-heading"><div><h2>{showAll ? L("Al my verskafferfakture", "All my supplier invoices") : L("Wat ek nog moet betaal", "What I still have to pay")}</h2></div>{all.length > open.length ? <button type="button" className="secondary-button compact" onClick={() => setShowAll((old) => !old)}>{showAll ? L("Wys net onbetaal", "Show unpaid only") : L("Wys ook betaal", "Show paid too")}</button> : <span className="count-pill">{open.length}</span>}</div>
      {isLoading ? <p>{L("Laai…", "Loading…")}</p> : error ? <p className="error-note">{error.message}</p> : !shown.length ? <p className="empty-state">{L("Geen uitstaande verskafferfakture nie.", "No outstanding supplier invoices.")}</p> : <>
        <div className="record-list">{shown.map((row) => <div className="record-row" key={row.id}><div><strong>{names.get(row.supplier_id) || L("Verskaffer", "Supplier")} · {row.bill_number}</strong><small>{row.remaining <= 0 ? L("Betaal", "Paid") : billStatus(row, en)}{row.due_date ? ` · ${L("Betaal voor", "Due")} ${row.due_date}` : ""}{row.paid > 0 ? ` · ${L("Reeds betaal", "Already paid")} ${formatCurrency(row.paid)}` : ""}</small></div><b>{formatCurrency(row.remaining > 0 ? row.remaining : row.total)}</b><button type="button" className="secondary-button compact" onClick={() => startFixing(row)}>{L("Wysig", "Edit")}</button>{row.remaining > 0 && <button className="secondary-button compact" type="button" onClick={() => { payBill.reset(); setPaying(row.id); setPayment({ ...blankPayment(), amount: row.remaining.toFixed(2), account_id: accounts.data?.[0]?.id || "" }); }}>{L("Teken betaling aan", "Record payment")}</button>}</div>)}</div>
        <p className="micro-note">{L("Totaal uitstaande", "Total outstanding")}: <strong>{formatCurrency(open.reduce((sum, row) => sum + row.remaining, 0))}</strong></p></>}
      {payingRow && <div className="panel-sub" ref={payForm}><h3>{L("Betaling", "Payment")}: {names.get(payingRow.supplier_id)} · {payingRow.bill_number}</h3><form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); payBill.mutate(); }}>
        <label>{L("Bedrag (R)", "Amount (R)")}<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={payment.amount} onChange={setP("amount")} /></label>
        <label>{L("Datum betaal", "Date paid")}<input required type="date" value={payment.date} onChange={setP("date")} /></label>
        <label>{L("Betaal uit rekening", "Paid from account")}<select required value={payment.account_id} onChange={setP("account_id")}><option value="">{L("Kies rekening", "Choose account")}</option>{(accounts.data || []).map((row) => <option key={row.id} value={row.id}>{appText(row.name, en)}</option>)}<option value={OWN_ACCOUNT}>{L("My eie rekening (bv. salarisrekening)", "My own account (e.g. salary account)")}</option></select></label>
        <label>{L("Verwysing", "Reference")}<input value={payment.reference} onChange={setP("reference")} /></label>
        <div className="form-actions"><button className="primary-button" disabled={payBill.isPending}>{payBill.isPending ? L("Stoor…", "Saving…") : L("Stoor betaling", "Save payment")}</button><button type="button" className="secondary-button" onClick={() => setPaying("")}>{L("Kanselleer", "Cancel")}</button></div>
      </form>
        <p className="micro-note">{L("Die app teken dit vanself as 'n uitgawe by Transaksies aan. Moet dit nie weer daar insit nie.", "The app records this as an expense under Transactions by itself. Do not add it there again.")}</p>
        {payBill.error && <p className="error-note">{payBill.error.message}</p>}</div>}
    </section>
  </>;
}
