import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { appText } from "@/lib/words";
import { formatCurrency } from "@/lib/format";
import { readPriceList, readSetting, writeSetting } from "@/lib/settingsStore";
import { guessMailbox, MAILBOXES, insideApp, mailLink, onPhone } from "@/lib/mailLink";
import { cleanPayLink, readPayCode } from "@/lib/payCode";
import { invoicePdf } from "@/lib/invoicePdf";
import { saveFile } from "@/lib/xlsx";
import { daysBetween, todayIso } from "@/lib/tax";

const NEW = "__new__";
const HELP_SEEN = "bizSnapshotV2.sendHelpSeen";
const plusDays = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
const blankItem = () => ({ description: "", quantity: 1, unit_price: "" });
const blankClient = () => ({ name: "", phone: "", email: "", notes: "" });
const blankInvoice = () => ({ customer_id: "", number: "", issue_date: todayIso(), due_date: plusDays(7), notes: "", items: [blankItem()] });
const blankPayment = () => ({ amount: "", date: todayIso(), method: "EFT", account_id: "", reference: "", books: "new", fees: "" });
const cents = (value) => Math.round((Number(value) || 0) * 100);
const sumOf = (items) => items.reduce((sum, item) => sum + Math.round((Number(item.quantity) || 0) * cents(item.unit_price)), 0) / 100;

function nextNumber(invoices) {
  const highest = invoices.reduce((max, row) => Math.max(max, Number(String(row.number || "").match(/(\d+)\s*$/)?.[1] || 0)), 0);
  return `INV-${String(highest + 1).padStart(4, "0")}`;
}

// Clients and invoices on one page: create the client while writing the invoice, then send it and record the payment.
export function CustomersPage() {
  const { activeBusiness } = useBusinesses();
  const { language } = useLanguage();
  const en = language === "en";
  const L = (af, english) => (en ? english : af);
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const on = { enabled: Boolean(id) };
  const clients = useQuery({ queryKey: ["customers", id], ...on, queryFn: () => base44.entities.Customer.filterAll({ business_id: id }, "name") });
  const invoices = useQuery({ queryKey: ["invoices", id], ...on, queryFn: () => base44.entities.Invoice.filterAll({ business_id: id }, "-issue_date") });
  const payments = useQuery({ queryKey: ["invoice-payments", id], ...on, queryFn: () => base44.entities.Payment.filterAll({ business_id: id }) });
  const accounts = useQuery({ queryKey: ["accounts", id], ...on, queryFn: () => base44.entities.Account.filter({ business_id: id }, "name") });
  const prices = useQuery({ queryKey: ["price-list", id], ...on, queryFn: () => readPriceList(id) });
  const books = useQuery({ queryKey: ["transactions", id], ...on, queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const details = useQuery({ queryKey: ["invoice-details", id], ...on, queryFn: () => readSetting(id, "invoice_details") });

  const code = useQuery({ queryKey: ["invoice-code", id], ...on, queryFn: () => readSetting(id, "invoice_code") });
  const [newCode, setNewCode] = useState(undefined); // undefined = unchanged, null = take it off
  const [codeError, setCodeError] = useState("");
  const [mineOpen, setMineOpen] = useState(false);
  const shownCode = newCode === undefined ? code.data : newCode;

  const [view, setView] = useState("new");
  const [form, setForm] = useState(blankInvoice);
  const [client, setClient] = useState(blankClient);
  const [editing, setEditing] = useState(null);
  const [mine, setMine] = useState({ contact: "", bank: "", payLink: "" });
  const [fixing, setFixing] = useState(null); // the invoice being corrected
  const [open, setOpen] = useState(null);
  const [paying, setPaying] = useState(null);
  const [payment, setPayment] = useState(blankPayment);
  const [prepaid, setPrepaid] = useState(null); // the client paid before the invoice was made, e.g. on a sales page
  const [notPaidNote, setNotPaidNote] = useState("");
  const [filter, setFilter] = useState("open");
  useEffect(() => { setForm(blankInvoice()); setClient(blankClient()); setEditing(null); setOpen(null); setPaying(null); setFixing(null); setNewCode(undefined); setCodeError(""); setMineOpen(false); setPrepaid(null); setNotPaidNote(""); }, [id]);
  useEffect(() => { if (details.isSuccess) setMine({ contact: "", bank: "", payLink: "", ...(details.data || {}) }); }, [details.data, details.isSuccess]);

  const people = clients.data || [], all = invoices.data || [];
  const chosen = form.customer_id || (clients.isSuccess && !people.length ? NEW : "");
  const vatRate = Number(fixing?.vat_amount) > 0 ? Number(fixing.vat_rate) || 0 : 0; // only very old invoices can have VAT
  const vat = Math.round(cents(sumOf(form.items)) * vatRate / 100) / 100, total = (cents(sumOf(form.items)) + cents(vat)) / 100;
  const paidOf = (invoice) => Math.max(Number(invoice.amount_paid || 0), (payments.data || []).filter((row) => row.invoice_id === invoice.id).reduce((sum, row) => sum + cents(row.amount), 0) / 100);
  const leftOf = (invoice) => Math.max(0, cents(invoice.total) - cents(paidOf(invoice))) / 100;
  const stateOf = (invoice) => {
    if (invoice.status === "cancelled") return ["off", L("Gekanselleer", "Cancelled")];
    if (leftOf(invoice) <= 0) return ["current", L("Betaal", "Paid")];
    if (invoice.status === "draft") return ["off", L("Konsep", "Draft")];
    const late = invoice.due_date ? daysBetween(String(invoice.due_date).slice(0, 10), todayIso()) : 0;
    if (late > 0) return [late > 60 ? "older" : "d60", late === 1 ? L("1 dag laat", "1 day late") : L(`${late} dae laat`, `${late} days late`)];
    return paidOf(invoice) > 0 ? ["d30", L("Gedeeltelik betaal", "Partly paid")] : ["d30", L("Nog nie betaal nie", "Not paid yet")];
  };
  const owing = all.filter((row) => !["draft", "cancelled"].includes(row.status) && leftOf(row) > 0);
  const shown = filter === "open" ? all.filter((row) => row.status !== "cancelled" && leftOf(row) > 0) : all;

  const freshPayments = (invoice) => base44.entities.Payment.filterAll({ business_id: id, invoice_id: invoice.id });
  const stopFixing = (next = "invoices") => { setFixing(null); setForm(blankInvoice()); setClient(blankClient()); saveInvoice.reset(); change.reset(); setView(next); };
  // Cancel, reopen, delete, or take a wrongly recorded payment off. Nothing with money on it is ever deleted silently.
  const change = useMutation({
    mutationFn: async ({ action, invoice, payment: row }) => {
      if (action === "reopen") return base44.entities.Invoice.update(invoice.id, { status: "sent" });
      if (action === "unpay") {
        const left = Math.max(0, cents(paidOf(invoice)) - cents(row.amount)) / 100;
        await base44.entities.Payment.delete(row.id);
        let fixed;
        try { fixed = await base44.entities.Invoice.update(invoice.id, { amount_paid: left, status: left > 0 ? "partially_paid" : "sent" }); }
        catch (problem) {
          try { await base44.entities.Payment.create({ business_id: id, invoice_id: invoice.id, transaction_id: row.transaction_id, date: row.date, amount: row.amount, method: row.method, reference: row.reference }); } catch { /* keep the first error */ }
          throw problem;
        }
        setFixing(fixed);
        if (row.transaction_id) { try { await base44.entities.Transaction.delete(row.transaction_id); } catch { throw new Error(L("Die betaling is van die faktuur af, maar die Geld in-inskrywing staan nog by Transaksies. Vee dit daar uit.", "The payment is off the invoice, but the Money in entry is still under Transactions. Delete it there.")); } }
        return fixed;
      }
      if ((await freshPayments(invoice)).length || paidOf(invoice) > 0) throw new Error(L("Daar is 'n betaling op hierdie faktuur. Haal eers die betaling weg.", "There is a payment on this invoice. Remove the payment first."));
      return action === "cancel" ? base44.entities.Invoice.update(invoice.id, { status: "cancelled" }) : base44.entities.Invoice.delete(invoice.id);
    },
    onSuccess: async (_, { action }) => { saveInvoice.reset(); await qc.invalidateQueries(); if (action === "cancel" || action === "delete") stopFixing(); },
    onError: () => qc.invalidateQueries(),
  });
  const removeClient = useMutation({
    mutationFn: async (row) => {
      if ((await base44.entities.Invoice.filter({ business_id: id, customer_id: row.id })).length) throw new Error(L(`${row.name} het fakture in die app, so die klant bly bestaan. Jy kan die besonderhede wel wysig.`, `${row.name} has invoices in the app, so the client is kept. You can still edit the details.`));
      return base44.entities.Customer.delete(row.id);
    },
    onSuccess: async () => { setEditing(null); setClient(blankClient()); await qc.invalidateQueries(); },
  });
  const saveInvoice = useMutation({
    mutationFn: async () => {
      const items = form.items.filter((item) => item.description.trim() || Number(item.unit_price) > 0).map((item) => ({ description: item.description.trim(), quantity: Number(item.quantity) || 0, unit_price: Number(item.unit_price) || 0 }));
      if (!items.length || !(total > 0)) throw new Error(L("Voeg ten minste een item met 'n prys by.", "Add at least one item with a price."));
      const number = form.number.trim() || nextNumber(all);
      if (all.some((row) => row.id !== fixing?.id && String(row.number).trim().toLowerCase() === number.toLowerCase())) throw new Error(L(`Faktuurnommer ${number} bestaan reeds.`, `Invoice number ${number} already exists.`));
      let person = people.find((row) => row.id === chosen);
      if (chosen === NEW) {
        const name = client.name.trim();
        if (!name) throw new Error(L("Tik die klant se naam in.", "Enter the client's name."));
        // If saving the invoice failed just after the client was created, use that client again.
        person = people.find((row) => row.name.trim().toLowerCase() === name.toLowerCase()) || await base44.entities.Customer.create({ business_id: id, name, phone: client.phone.trim(), email: client.email.trim(), notes: "" });
      }
      if (!person) throw new Error(L("Kies 'n klant, of kies Nuwe klant.", "Choose a client, or choose New client."));
      if (fixing) {
        const paid = Math.max(Number(fixing.amount_paid || 0), (await freshPayments(fixing)).reduce((sum, row) => sum + cents(row.amount), 0) / 100);
        if (cents(total) < cents(paid)) throw new Error(L(`Die klant het reeds ${formatCurrency(paid)} betaal. Die totaal kan nie minder wees nie. Haal eers die betaling weg.`, `The client has already paid ${formatCurrency(paid)}. The total cannot be less. Remove the payment first.`));
        const status = cents(paid) > 0 ? (cents(paid) >= cents(total) ? "paid" : "partially_paid") : fixing.status === "draft" ? "draft" : "sent";
        return base44.entities.Invoice.update(fixing.id, { customer_id: person.id, customer_name: person.name, number, issue_date: form.issue_date, due_date: form.due_date || null, status, items, subtotal: sumOf(items), vat_amount: vat, total, notes: form.notes.trim(), description: items[0].description });
      }
      if (prepaid && !prepaid.books) throw new Error(L("Sê eers of die geld reeds in die app is.", "First say whether the money is already in the app."));
      const made = await base44.entities.Invoice.create({ business_id: id, customer_id: person.id, customer_name: person.name, number, issue_date: form.issue_date, due_date: prepaid ? form.issue_date : form.due_date, status: "sent", items, vat_rate: 0, subtotal: total, vat_amount: 0, total, amount_paid: 0, payment_methods: ["eft"], notes: form.notes.trim(), description: items[0].description, currency: activeBusiness.currency || "ZAR" });
      if (!prepaid) return made;
      // The invoice exists now. If only the payment fails, she keeps the invoice and can record the payment again.
      try { return await recordPayment(made, { ...prepaid, amount: String(total) }, 0); }
      catch (problem) { setNotPaidNote(`${L("Die faktuur is gestoor, maar nog nie as betaal gemerk nie. Druk Geld ontvang langs die faktuur.", "The invoice is saved, but not marked as paid yet. Press Money received next to the invoice.")} (${problem.message})`); return { ...made, unpaid: true }; }
    },
    onSuccess: async (saved) => { await qc.invalidateQueries(); setForm(blankInvoice()); setClient(blankClient()); if (fixing || saved.unpaid) setView("invoices"); setFixing(null); setPrepaid(null); setOpen(saved.unpaid ? null : saved); },
    onError: () => qc.invalidateQueries({ queryKey: ["customers", id] }),
  });
  const saveClient = useMutation({
    mutationFn: () => {
      const values = { name: client.name.trim(), phone: client.phone.trim(), email: client.email.trim(), notes: client.notes.trim() };
      if (!values.name) throw new Error(L("Tik die klant se naam in.", "Enter the client's name."));
      return editing ? base44.entities.Customer.update(editing, values) : base44.entities.Customer.create({ business_id: id, ...values });
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["customers", id] }); setClient(blankClient()); setEditing(null); },
  });
  const saveMine = useMutation({ mutationFn: async () => {
    const payLink = cleanPayLink(mine.payLink);
    if (payLink === null) throw new Error(L("Die betaalskakel lyk nie reg nie. Dit begin gewoonlik met https://", "The payment link does not look right. It usually starts with https://"));
    await writeSetting(id, "invoice_details", { ...(details.data || {}), contact: mine.contact.trim(), bank: mine.bank.trim(), payLink });
    if (newCode !== undefined) await writeSetting(id, "invoice_code", newCode || { image: "" });
  }, onSuccess: async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["invoice-details", id] }), qc.invalidateQueries({ queryKey: ["invoice-code", id] })]); setNewCode(undefined); } });
  const pickCode = async (file) => {
    if (!file) return;
    setCodeError(""); saveMine.reset();
    try { setNewCode(await readPayCode(file)); } catch { setCodeError(L("Kies 'n prent (JPG of PNG) van jou skandeerkode. 'n Skermskoot werk ook.", "Choose a picture (JPG or PNG) of your scan code. A screenshot works too.")); }
  };
  const markSent = useMutation({ mutationFn: (row) => base44.entities.Invoice.update(row.id, { status: paidOf(row) > 0 ? "partially_paid" : "sent" }), onSuccess: () => qc.invalidateQueries() });
  // Puts a payment on an invoice. "recorded" = the money is already in the books, so no second income entry is made.
  const recordPayment = async (invoice, entry, before) => {
    const amount = cents(entry.amount) / 100, left = Math.max(0, cents(invoice.total) - cents(before)) / 100;
    if (!(amount > 0) || amount > left + 0.001) throw new Error(L(`Die bedrag moet tussen R0,01 en ${formatCurrency(left)} wees.`, `The amount must be between R0.01 and ${formatCurrency(left)}.`));
    const booked = entry.books === "recorded", account_id = entry.account_id || accounts.data?.[0]?.id, fees = cents(entry.fees) / 100;
    if (!booked && !account_id) throw new Error(L("Voeg eers 'n bankrekening by.", "Add a bank account first."));
    if (!booked && (fees < 0 || fees >= amount)) throw new Error(L("Die fooi moet minder as die bedrag wees.", "The fee must be less than the amount."));
    const tx = booked ? null : await base44.entities.Transaction.create({ business_id: id, account_id, direction: "in", date: entry.date, description: `${L("Betaling vir faktuur", "Payment for invoice")} ${invoice.number}`, party: invoice.customer_name || "", category: "Sales", expense_type: "business", status: "received", amount, fees, currency: activeBusiness.currency || "ZAR", note: entry.reference.trim() });
    let saved;
    try {
      saved = await base44.entities.Payment.create({ business_id: id, invoice_id: invoice.id, transaction_id: tx?.id || null, date: entry.date, amount, method: entry.method, reference: entry.reference.trim() });
      const paid = (cents(before) + cents(amount)) / 100;
      return await base44.entities.Invoice.update(invoice.id, { amount_paid: paid, status: cents(paid) >= cents(invoice.total) ? "paid" : "partially_paid" });
    } catch (problem) {
      if (saved?.id) { try { await base44.entities.Payment.delete(saved.id); } catch { /* keep the first error */ } }
      if (tx) { try { await base44.entities.Transaction.delete(tx.id); } catch { /* keep the first error */ } }
      throw problem;
    }
  };
  const pay = useMutation({
    mutationFn: () => recordPayment(paying, payment, paidOf(paying)),
    onSuccess: async () => { await qc.invalidateQueries(); setPaying(null); setPayment(blankPayment()); },
  });

  if (!activeBusiness) return <main className="page-wrap"><h1>{L("Klante en fakture", "Clients and invoices")}</h1><p>{L("Skep eers 'n besigheid.", "Create a business first.")}</p></main>;
  const setF = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));
  const setC = (key) => (event) => setClient((old) => ({ ...old, [key]: event.target.value }));
  const setP = (key) => (event) => setPayment((old) => ({ ...old, [key]: event.target.value }));
  const setItem = (index, key, value) => setForm((old) => ({ ...old, items: old.items.map((item, i) => {
    if (i !== index) return item;
    const next = { ...item, [key]: value };
    // Choosing something from the price list fills in its price.
    const match = key === "description" && (prices.data || []).find((row) => [row.name, appText(row.name, en)].some((name) => name.toLowerCase() === value.trim().toLowerCase()));
    return match ? { ...next, unit_price: String(match.price) } : next;
  }) }));
  const invoiceFor = (person) => { setFixing(null); setForm({ ...blankInvoice(), customer_id: person.id }); saveInvoice.reset(); setView("new"); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const startFixing = (row) => {
    setPrepaid(null);
    const items = row.items?.length ? row.items.map((item) => ({ description: item.description || "", quantity: item.quantity ?? 1, unit_price: String(item.unit_price ?? "") })) : [{ description: row.description || L("Dienste", "Services"), quantity: 1, unit_price: String(Number(row.subtotal) || Number(row.total) || "") }];
    saveInvoice.reset(); change.reset(); setClient(blankClient()); setFixing(row);
    setForm({ customer_id: people.some((person) => person.id === row.customer_id) ? row.customer_id : "", number: row.number || "", issue_date: String(row.issue_date || todayIso()).slice(0, 10), due_date: String(row.due_date || "").slice(0, 10), notes: row.notes || "", items });
    setView("new"); window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const ask = (action, invoice, row) => {
    const text = { cancel: L(`Kanselleer faktuur ${invoice.number}? Dit bly in jou lys, maar tel nie meer as geld wat iemand jou skuld nie.`, `Cancel invoice ${invoice.number}? It stays in your list, but no longer counts as money owed to you.`), delete: L(`Vee faktuur ${invoice.number} heeltemal uit? Dit kan nie teruggebring word nie. Het die klant dit reeds gekry, kanselleer dit eerder.`, `Delete invoice ${invoice.number} completely? This cannot be undone. If the client already received it, rather cancel it.`), unpay: row && !row.transaction_id ? L(`Haal die betaling van ${formatCurrency(row.amount)} van hierdie faktuur af? Jou inkomste verander nie.`, `Take the payment of ${formatCurrency(row.amount)} off this invoice? Your income does not change.`) : L(`Haal die betaling van ${formatCurrency(row?.amount)} weg? Die Geld in-inskrywing by Transaksies word ook uitgevee.`, `Remove the payment of ${formatCurrency(row?.amount)}? The Money in entry under Transactions is deleted too.`) }[action];
    if (!text || window.confirm(text)) change.mutate({ action, invoice, payment: row });
  };
  const day = (value) => value ? new Intl.DateTimeFormat(en ? "en-ZA" : "af-ZA", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${String(value).slice(0, 10)}T00:00:00`)) : "";
  const go = (next) => { setNotPaidNote(""); setPrepaid(null); if (fixing) { setFixing(null); setForm(blankInvoice()); } change.reset(); removeClient.reset(); setView(next); setClient(blankClient()); setEditing(null); saveClient.reset(); saveInvoice.reset(); };
  const error = clients.error || invoices.error || payments.error;

  return <main className="page-wrap clients">
    <header className="page-heading"><div><p className="eyebrow">{L("KLANTE EN FAKTURE", "CLIENTS AND INVOICES")}</p><h1>{L("Klante en fakture", "Clients and invoices")}</h1><p className="muted">{L("Skep die klant, stuur die faktuur en teken die betaling aan. Alles hier.", "Create the client, send the invoice and record the payment. All here.")}</p></div></header>
    <div className="tax-tabs" role="tablist">{[["new", L("Nuwe faktuur", "New invoice")], ["invoices", `${L("Fakture", "Invoices")} (${owing.length} ${L("oop", "open")})`], ["clients", `${L("My klante", "My clients")} (${people.length})`]].map(([key, text]) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "active" : ""} onClick={() => go(key)}>{text}</button>)}</div>
    {error && <p className="error-note">{error.message}</p>}

    {view === "new" && <><section className="panel"><h2>{fixing ? `${L("Wysig faktuur", "Edit invoice")} ${fixing.number}` : L("Nuwe faktuur", "New invoice")}</h2>
      {fixing && fixing.status !== "draft" && <p className="notice">{L("Het die klant hierdie faktuur reeds gekry? Stuur dit weer nadat jy dit gewysig het.", "Has the client already received this invoice? Send it again after you change it.")}</p>}
      {clients.isLoading || invoices.isLoading ? <p>{L("Laai…", "Loading…")}</p> : <form className="tax-form" onSubmit={(event) => { event.preventDefault(); saveInvoice.mutate(); }}>
        <div className="form-grid"><label className="form-field-wide">{L("Vir wie is dit?", "Who is it for?")}<select required value={chosen} onChange={setF("customer_id")}><option value="">{L("Kies 'n klant", "Choose a client")}</option><option value={NEW}>+ {L("Nuwe klant", "New client")}</option>{people.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          {chosen === NEW && <div className="form-field-wide new-client"><div className="form-grid"><label>{L("Naam van klant", "Client name")}<input required value={client.name} onChange={setC("name")} /></label><label>{L("Selfoon", "Cellphone")}<input type="tel" value={client.phone} onChange={setC("phone")} /></label><label>{L("E-pos", "Email")}<input type="email" value={client.email} onChange={setC("email")} /></label></div><small>{L("Die app bêre die klant vanself saam met die faktuur.", "The app saves the client together with the invoice.")}</small></div>}</div>
        <h3>{L("Waarvoor betaal hulle?", "What are they paying for?")}</h3>
        <datalist id="price-list">{(prices.data || []).map((row) => <option key={row.id} value={appText(row.name, en)}>{formatCurrency(row.price)}</option>)}</datalist>
        {form.items.map((item, index) => <div className="line-item" key={index}><label>{L("Beskrywing", "Description")}<input list="price-list" required={index === 0} value={item.description} onChange={(event) => setItem(index, "description", event.target.value)} /></label><label>{L("Hoeveel", "How many")}<input type="number" inputMode="decimal" min="0" step="0.01" value={item.quantity} onChange={(event) => setItem(index, "quantity", event.target.value)} /></label><label>{L("Prys elk (R)", "Price each (R)")}<input type="number" inputMode="decimal" min="0" step="0.01" value={item.unit_price} onChange={(event) => setItem(index, "unit_price", event.target.value)} /></label>{form.items.length > 1 && <button type="button" className="icon-button" onClick={() => setForm((old) => ({ ...old, items: old.items.filter((_, i) => i !== index) }))}>{L("Verwyder", "Remove")}</button>}</div>)}
        <button type="button" className="secondary-button compact" onClick={() => setForm((old) => ({ ...old, items: [...old.items, blankItem()] }))}>+ {L("Nog 'n item", "Another item")}</button>
        {!prices.data?.length ? null : <p className="micro-note">{L("Begin tik by Beskrywing en kies uit jou pryslys.", "Start typing in Description and choose from your price list.")}</p>}
        <div className="form-grid last"><label>{L("Faktuurdatum", "Invoice date")}<input type="date" required value={form.issue_date} onChange={setF("issue_date")} /></label>{!prepaid && <label>{L("Betaal voor", "Pay by")}<input type="date" required={!fixing} min={form.issue_date} value={form.due_date} onChange={setF("due_date")} /></label>}</div>
        {!fixing && <div className={prepaid ? "prepaid open" : "prepaid"}><label className="tick"><input type="checkbox" checked={Boolean(prepaid)} onChange={(event) => { saveInvoice.reset(); setPrepaid(event.target.checked ? { ...blankPayment(), method: "Card", books: "", account_id: accounts.data?.[0]?.id || "" } : null); }} /><span><strong>{L("Klant het reeds betaal", "Client has already paid")}</strong><small>{L("Byvoorbeeld op jou verkoopsblad, met PayPal of 'n kaart.", "For example on your sales page, with PayPal or a card.")}</small></span></label>
          {prepaid && <div className="form-grid"><label>{L("Datum betaal", "Date paid")}<input type="date" required value={prepaid.date} onChange={(event) => setPrepaid((old) => ({ ...old, date: event.target.value }))} /></label><PayMethod value={prepaid.method} L={L} onChange={(method) => setPrepaid((old) => ({ ...old, method }))} /><InBooks entry={prepaid} set={setPrepaid} amount={total} accounts={accounts.data || []} books={books.data || []} L={L} en={en} /></div>}</div>}
        <details className="more-options" key={fixing?.id || "new"} open={Boolean(fixing) || undefined}><summary>{L("Meer opsies (faktuurnommer, nota)", "More options (invoice number, note)")}</summary><div className="form-grid"><label>{L("Faktuurnommer", "Invoice number")}<input value={form.number} onChange={setF("number")} placeholder={nextNumber(all)} /></label><label>{L("Nota vir die klant", "Note for the client")}<input value={form.notes} onChange={setF("notes")} /></label></div></details>
        {vat > 0 && <p className="micro-note">{L("BTW", "VAT")} {vatRate}%: {formatCurrency(vat)}</p>}<div className="invoice-totals"><span className="grand-total">{L("Totaal", "Total")} <b>{formatCurrency(total)}</b></span></div>
        <div className="form-actions"><button className="primary-button" disabled={saveInvoice.isPending || !(total > 0)}>{saveInvoice.isPending ? L("Stoor…", "Saving…") : fixing ? L("Stoor veranderinge", "Save changes") : L("Stoor en wys faktuur", "Save and show invoice")}</button>{fixing && <button type="button" className="secondary-button" onClick={() => stopFixing()}>{L("Moenie verander nie", "Do not change")}</button>}</div>
        {saveInvoice.error && <p className="error-note">{saveInvoice.error.message}</p>}</form>}</section>
      {fixing && <section className="panel">
        {(payments.data || []).some((row) => row.invoice_id === fixing.id) && <><h2>{L("Betalings op hierdie faktuur", "Payments on this invoice")}</h2><ul className="tx-list">{payments.data.filter((row) => row.invoice_id === fixing.id).map((row) => <li key={row.id} className="tx-row"><div><strong>{formatCurrency(row.amount)}</strong><small>{day(row.date)}</small></div><button type="button" className="icon-button" disabled={change.isPending} onClick={() => ask("unpay", fixing, row)}>{L("Haal betaling weg", "Remove payment")}</button></li>)}</ul><p className="micro-note">{L("Verkeerde bedrag aangeteken? Haal dit weg en teken dit weer reg aan.", "Recorded the wrong amount? Remove it and record it again.")}</p></>}
        {paidOf(fixing) <= 0 && <><h2>{L("Het jy hierdie faktuur nie meer nodig nie?", "Do you no longer need this invoice?")}</h2><p className="muted">{L("Het die klant dit reeds gekry, kanselleer dit. Was dit net 'n fout, vee dit uit.", "If the client already received it, cancel it. If it was just a mistake, delete it.")}</p><div className="form-actions">{fixing.status !== "draft" && <button type="button" className="secondary-button" disabled={change.isPending} onClick={() => ask("cancel", fixing)}>{L("Kanselleer faktuur", "Cancel invoice")}</button>}<button type="button" className="icon-button" disabled={change.isPending} onClick={() => ask("delete", fixing)}>{L("Vee faktuur uit", "Delete invoice")}</button></div></>}
        {change.error && <p className="error-note">{change.error.message}</p>}</section>}
      {!fixing && <section className="panel"><details className="tax-help" key={id} open={mineOpen || (details.isSuccess && !details.data) || undefined}><summary>{L("Wat moet van jou op die faktuur wys?", "What should the invoice show about you?")}</summary><form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); saveMine.mutate(); }}><label>{L("Jou selfoon, e-pos en adres", "Your cellphone, email and address")}<textarea rows="3" value={mine.contact} onChange={(event) => setMine((old) => ({ ...old, contact: event.target.value }))} /></label><label>{L("Hoe moet klante jou betaal? (bankbesonderhede)", "How should clients pay you? (bank details)")}<textarea rows="3" value={mine.bank} onChange={(event) => setMine((old) => ({ ...old, bank: event.target.value }))} /></label><div className="form-field-wide pay-code"><strong>{L("Scan to Pay (opsioneel)", "Scan to Pay (optional)")}</strong><small>{L("Het jy SnapScan, Zapper of jou bank se skandeerkode? Laai die prent hier op, dan wys dit op elke faktuur.", "Do you have a SnapScan, Zapper or bank scan code? Upload the picture here and it shows on every invoice.")}</small>
          {shownCode?.image && <img src={shownCode.image} alt={L("Jou skandeerkode", "Your scan code")} />}
          <span className="row-buttons"><label className="secondary-button compact">{shownCode?.image ? L("Kies 'n ander prent", "Choose another picture") : L("Laai skandeerkode op", "Upload scan code")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { pickCode(event.target.files?.[0]); event.target.value = ""; }} /></label>{shownCode?.image && <button type="button" className="icon-button" onClick={() => { saveMine.reset(); setNewCode(null); }}>{L("Haal weg", "Remove")}</button>}</span>
          {newCode !== undefined && <small><b>{L("Druk Stoor om dit te hou.", "Press Save to keep it.")}</b></small>}{codeError && <p className="error-note">{codeError}</p>}
          {shownCode?.image && <small>{L("Skandeer dit eers self met jou foon en kyk of jou eie besigheid se naam wys, voor jy 'n faktuur stuur.", "First scan it yourself with your phone and check that your own business name shows before you send an invoice.")}</small>}</div>
        <label className="form-field-wide">{L("Betaalskakel (opsioneel)", "Payment link (optional)")}<input type="text" inputMode="url" value={mine.payLink || ""} placeholder="https://" onChange={(event) => { saveMine.reset(); setMine((old) => ({ ...old, payLink: event.target.value })); }} /><small>{L("Kliënte wat die faktuur op hul foon oopmaak, kan nie hul eie skerm skandeer nie. Hulle druk dan net op hierdie skakel. Jy kry dit by jou betaaldiens, soos SnapScan of Yoco.", "Clients who open the invoice on their phone cannot scan their own screen. They simply tap this link. You get it from your payment service, such as SnapScan or Yoco.")}</small></label>
        <div className="form-actions"><button className="secondary-button" disabled={saveMine.isPending}>{saveMine.isPending ? L("Stoor…", "Saving…") : L("Stoor", "Save")}</button>{saveMine.isSuccess && <small className="muted">{L("Gestoor", "Saved")}</small>}</div></form>{saveMine.error && <p className="error-note">{saveMine.error.message}</p>}</details></section>}</>}

    {view === "invoices" && <section className="panel"><div className="panel-heading"><h2>{L("Fakture", "Invoices")}</h2><select className="compact-select" aria-label={L("Wys", "Show")} value={filter} onChange={(event) => setFilter(event.target.value)}><option value="open">{L("Nog nie betaal nie", "Not paid yet")}</option><option value="all">{L("Alle fakture", "All invoices")}</option></select></div>
      {notPaidNote && <p className="error-note">{notPaidNote}</p>}
      {owing.length > 0 && <p className="owe-line"><strong>{L("Klante skuld jou", "Clients owe you")} {formatCurrency(owing.reduce((sum, row) => sum + leftOf(row), 0))}</strong></p>}
      {invoices.isLoading || payments.isLoading ? <p>{L("Laai…", "Loading…")}</p> : !shown.length ? <p className="empty-state">{all.length ? L("Alles is betaal.", "Everything is paid.") : L("Nog geen fakture nie.", "No invoices yet.")}</p> : <ul className="tx-list">{shown.map((row) => { const [tone, text] = stateOf(row), left = leftOf(row); return <li key={row.id} className="tx-row invoice"><div><strong>{row.customer_name || L("Klant", "Client")} · {row.number}</strong><small>{day(row.issue_date)}{row.due_date ? ` · ${L("betaal voor", "pay by")} ${day(row.due_date)}` : ""}</small><em className={tone}>{text}</em></div><b>{formatCurrency(left > 0 ? left : row.total)}{left > 0 && left < Number(row.total) && <small>{L("van", "of")} {formatCurrency(row.total)}</small>}</b><span className="row-buttons"><button type="button" className="secondary-button compact" onClick={() => setOpen(row)}>{L("Wys of stuur", "Show or send")}</button>{row.status === "draft" && <button type="button" className="secondary-button compact" disabled={markSent.isPending} onClick={() => markSent.mutate(row)}>{L("Merk as gestuur", "Mark as sent")}</button>}{left > 0 && row.status !== "cancelled" && <button type="button" className="primary-button compact" onClick={() => { pay.reset(); setPayment({ ...blankPayment(), amount: left.toFixed(2), account_id: accounts.data?.[0]?.id || "" }); setPaying(row); }}>{L("Geld ontvang", "Money received")}</button>}{row.status === "cancelled" ? <><button type="button" className="secondary-button compact" disabled={change.isPending} onClick={() => ask("reopen", row)}>{L("Maak weer oop", "Open again")}</button><button type="button" className="icon-button" disabled={change.isPending} onClick={() => ask("delete", row)}>{L("Vee uit", "Delete")}</button></> : <button type="button" className="secondary-button compact" onClick={() => startFixing(row)}>{L("Wysig", "Edit")}</button>}</span></li>; })}</ul>}{(markSent.error || change.error) && <p className="error-note">{(markSent.error || change.error).message}</p>}
      {all.some((row) => row.status === "draft") && <p className="micro-note">{L("'n Konsep tel nog nie as geld wat iemand jou skuld nie. Merk dit as gestuur wanneer die klant dit het.", "A draft does not count as money owed to you yet. Mark it as sent once the client has it.")}</p>}</section>}

    {view === "clients" && <><section className="panel"><h2>{editing ? L("Wysig klant", "Edit client") : L("Voeg 'n klant by", "Add a client")}</h2><form className="form-grid" onSubmit={(event) => { event.preventDefault(); saveClient.mutate(); }}><label>{L("Naam van klant", "Client name")}<input required value={client.name} onChange={setC("name")} /></label><label>{L("Selfoon", "Cellphone")}<input type="tel" value={client.phone} onChange={setC("phone")} /></label><label>{L("E-pos", "Email")}<input type="email" value={client.email} onChange={setC("email")} /></label><label>{L("Nota", "Note")}<input value={client.notes} onChange={setC("notes")} /></label><div className="form-actions"><button className="primary-button" disabled={saveClient.isPending}>{saveClient.isPending ? L("Stoor…", "Saving…") : L("Stoor klant", "Save client")}</button>{editing && <button type="button" className="secondary-button" onClick={() => { setEditing(null); setClient(blankClient()); removeClient.reset(); }}>{L("Kanselleer", "Cancel")}</button>}{editing && <button type="button" className="icon-button" disabled={removeClient.isPending} onClick={() => { const row = people.find((item) => item.id === editing); if (row && window.confirm(L(`Vee ${row.name} uit?`, `Delete ${row.name}?`))) removeClient.mutate(row); }}>{L("Vee klant uit", "Delete client")}</button>}</div></form>{removeClient.error && <p className="error-note">{removeClient.error.message}</p>}{saveClient.error && <p className="error-note">{saveClient.error.message}</p>}</section>
      <section className="panel"><h2>{L("My klante", "My clients")}</h2>{!people.length ? <p className="empty-state">{L("Nog geen klante nie.", "No clients yet.")}</p> : <ul className="tx-list">{people.map((row) => { const due = owing.filter((invoice) => invoice.customer_id === row.id).reduce((sum, invoice) => sum + leftOf(invoice), 0); return <li key={row.id} className="tx-row"><div><strong>{row.name}</strong><small>{[row.phone, row.email].filter(Boolean).join(" · ")}</small>{due > 0 && <em className="d30">{L("Skuld jou", "Owes you")} {formatCurrency(due)}</em>}</div><span className="row-buttons"><button type="button" className="primary-button compact" onClick={() => invoiceFor(row)}>{L("Maak faktuur", "Create invoice")}</button><button type="button" className="secondary-button compact" onClick={() => { setEditing(row.id); setClient({ name: row.name || "", phone: row.phone || "", email: row.email || "", notes: row.notes || "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{L("Wysig", "Edit")}</button></span></li>; })}</ul>}</section></>}

    {open && <InvoiceSheet code={code.data?.image ? code.data : null} onSetup={() => { setOpen(null); setFixing(null); setForm(blankInvoice()); setMineOpen(true); setView("new"); window.setTimeout(() => document.querySelector(".pay-code")?.scrollIntoView({ behavior: "smooth", block: "center" }), 150); }} invoice={open} business={activeBusiness} person={people.find((row) => row.id === open.customer_id)} businessId={id} mine={details.data || {}} paid={paidOf(open)} day={day} L={L} onClose={() => setOpen(null)} />}
    {paying && <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true"><h2>{L("Geld ontvang", "Money received")}: {paying.customer_name} · {paying.number}</h2><form className="stack-form" onSubmit={(event) => { event.preventDefault(); pay.mutate(); }}><label>{L("Bedrag (R)", "Amount (R)")}<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={payment.amount} onChange={setP("amount")} /></label><label>{L("Datum ontvang", "Date received")}<input required type="date" value={payment.date} onChange={setP("date")} /></label><PayMethod value={payment.method} L={L} onChange={(method) => setPayment((old) => ({ ...old, method }))} /><InBooks entry={payment} set={setPayment} amount={Number(payment.amount)} accounts={accounts.data || []} books={books.data || []} L={L} en={en} /><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setPaying(null)}>{L("Kanselleer", "Cancel")}</button><button className="primary-button" disabled={pay.isPending || (payment.books === "new" && !accounts.data?.length)}>{pay.isPending ? L("Stoor…", "Saving…") : L("Stoor betaling", "Save payment")}</button></div>{pay.error && <p className="error-note">{pay.error.message}</p>}</form></section></div>}
  </main>;
}

// GoDaddy webmail cannot be opened with a filled-in email, so each part gets its own copy button, in the order she needs it.
function MailSteps({ withPdf, from, to, subject, message, L, onPdf }) {
  const [copied, setCopied] = useState("");
  const [blocked, setBlocked] = useState("");
  const copy = async (key, text) => { try { await navigator.clipboard.writeText(text); setBlocked(""); setCopied(key); } catch { setCopied(""); setBlocked(text); } };
  const button = (key, text, label) => <button type="button" className={copied === key ? "secondary-button compact copied" : "secondary-button compact"} onClick={() => copy(key, text)}>{copied === key ? L("Gekopieer", "Copied") : label}</button>;
  return <div className="mail-steps no-print" role="status"><strong>{L("Stuur met GoDaddy", "Send with GoDaddy")}</strong><ol>
    <li><span>{L("Maak jou posbus oop en begin 'n nuwe e-pos. Kom dan terug na hierdie blad.", "Open your mailbox and start a new email. Then come back to this tab.")}</span><a className="primary-button compact" href="https://email.godaddy.com/" target="_blank" rel="noreferrer">{L("Maak posbus oop", "Open mailbox")}</a><small>{L("Meld aan met", "Sign in with")} {from}</small></li>
    <li><span>{to ? L(`Kopieer en plak die klant se adres by Aan: ${to}`, `Copy and paste the client's address at To: ${to}`) : L("Tik die klant se adres by Aan in. Daar is nog geen e-pos by hierdie klant gestoor nie.", "Type the client's address at To. No email is saved for this client yet.")}</span>{to && button("to", to, L("Kopieer adres", "Copy address"))}</li>
    <li><span>{L("Plak die onderwerp.", "Paste the subject.")}</span>{button("subject", subject, L("Kopieer onderwerp", "Copy subject"))}</li>
    <li><span>{L("Plak die boodskap.", "Paste the message.")}</span>{button("message", message, L("Kopieer boodskap", "Copy message"))}</li>
    <li>{withPdf ? <span>{L("Die PDF is reeds gestoor. Heg dit aan met die skuifspeld. Jy kry dit by jou aflaaie (Downloads).", "The PDF is already saved. Attach it with the paper clip. You will find it in your Downloads.")}</span> : <><span>{L("Wil jy die faktuur self ook aanheg? Stoor dit eers.", "Want to attach the invoice itself too? Save it first.")}</span><button type="button" className="secondary-button compact" onClick={onPdf}>{L("Stoor PDF", "Save PDF")}</button></>}</li>
    <li><span>{L("Kyk of alles reg is en druk Stuur in GoDaddy.", "Check that everything is right and press Send in GoDaddy.")}</span></li></ol>
    {blocked && <label className="copy-self">{L("Jou blaaier laat nie kopieer toe nie. Kies die teks en kopieer dit self.", "Your browser does not allow copying. Select the text and copy it yourself.")}<textarea readOnly rows="5" value={blocked} onFocus={(event) => event.target.select()} /></label>}</div>;
}
function PayMethod({ value, onChange, L }) {
  return <label>{L("Hoe het hulle betaal?", "How did they pay?")}<select value={value} onChange={(event) => onChange(event.target.value)}><option value="EFT">EFT</option><option value="Card">{L("Kaart", "Card")}</option><option value="PayPal">PayPal</option><option value="Cash">{L("Kontant", "Cash")}</option><option value="Other">{L("Ander", "Other")}</option></select></label>;
}
// One question that keeps income from being counted twice: is this money already in the books?
function InBooks({ entry, set, amount, accounts, books, L, en }) {
  const name = useId();
  const near = entry.books === "new" && amount > 0 ? books.find((tx) => tx.direction === "in" && cents(tx.amount) === cents(amount) && Math.abs(daysBetween(String(tx.date).slice(0, 10), entry.date || todayIso())) <= 5) : null;
  const pick = (value) => () => set((old) => ({ ...old, books: value }));
  return <div className="form-field-wide in-books" role="radiogroup" aria-label={L("Is hierdie geld reeds in die app?", "Is this money already in the app?")}><strong>{L("Is hierdie geld reeds in die app?", "Is this money already in the app?")}</strong>
    <label className="tick"><input type="radio" name={name} checked={entry.books === "new"} onChange={pick("new")} /><span>{L("Nee, teken dit nou as Geld in aan", "No, record it as Money in now")}</span></label>
    <label className="tick"><input type="radio" name={name} checked={entry.books === "recorded"} onChange={pick("recorded")} /><span>{L("Ja, of dit kom met my bankstaat in", "Yes, or it will come in with my bank statement")}</span></label>
    {entry.books === "recorded" && <small>{L("Goed. Die faktuur word as betaal gemerk, en jou inkomste verander nie.", "Good. The invoice is marked as paid and your income does not change.")}</small>}
    {entry.books === "new" && <><div className="form-grid"><label>{L("In watter rekening?", "Into which account?")}<select required value={entry.account_id} onChange={(event) => set((old) => ({ ...old, account_id: event.target.value }))}>{accounts.map((row) => <option key={row.id} value={row.id}>{appText(row.name, en)}</option>)}</select></label><label>{L("Fooi afgetrek, bv. PayPal (opsioneel)", "Fee taken off, e.g. PayPal (optional)")}<input type="number" inputMode="decimal" min="0" step="0.01" value={entry.fees} onChange={(event) => set((old) => ({ ...old, fees: event.target.value }))} /></label></div>
      {near ? <p className="check-note">{L(`Pasop: daar is reeds ${formatCurrency(near.amount)} op ${String(near.date).slice(0, 10)} aangeteken (${appText(near.description || near.party, en)}). Is dit dieselfde geld, kies Ja.`, `Careful: ${formatCurrency(near.amount)} is already recorded on ${String(near.date).slice(0, 10)} (${appText(near.description || near.party, en)}). If it is the same money, choose Yes.`)}</p> : <small>{L("Die app teken dit vanself by Transaksies aan. Moet dit nie weer daar insit of met jou bankstaat invoer nie.", "The app records it under Transactions by itself. Do not add it there again or import it with your bank statement.")}</small>}</>}</div>;
}

// The invoice as the client sees it. Printing or "Save as PDF" prints only this sheet.
function InvoiceSheet({ code, onSetup, invoice, businessId, business, person, mine, paid, day, L, onClose }) {
  const [done, setDone] = useState("");
  const qc = useQueryClient();
  const [plainShare, setPlainShare] = useState(false); // the first way failed, so the next press sends the file alone
  const [reason, setReason] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [box, setBox] = useState({ from: "", mailbox: "" });
  const saveBox = useMutation({
    mutationFn: async () => writeSetting(businessId, "invoice_details", { ...((await readSetting(businessId, "invoice_details")) || {}), from: box.from.trim(), mailbox: box.mailbox }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["invoice-details", businessId] }); setChoosing(false); },
  });
  const phoneHere = onPhone();
  const [helpOpen] = useState(() => { try { return localStorage.getItem(HELP_SEEN) !== "yes"; } catch { return true; } });
  const items = invoice.items?.length ? invoice.items : [{ description: invoice.description || L("Dienste", "Services"), quantity: 1, unit_price: invoice.total }];
  const left = Math.max(0, cents(invoice.total) - cents(paid)) / 100;
  const phone = String(person?.phone || "").replace(/\D/g, "").replace(/^0(?=\d{9}$)/, "27");
  const message = [`${L("Hallo", "Hi")} ${invoice.customer_name},`, "", `${L("Hier is jou faktuur van", "Here is your invoice from")} ${business.name}.`, `${L("Faktuur", "Invoice")}: ${invoice.number}`, `${L("Bedrag", "Amount")}: ${formatCurrency(left || invoice.total)}`, left <= 0 ? L("Ten volle betaal.", "Paid in full.") : invoice.due_date ? `${L("Betaal asseblief voor", "Please pay by")} ${day(invoice.due_date)}` : "", mine.bank && left > 0 ? `\n${mine.bank}` : "", mine.payLink && left > 0 ? `\n${L("Betaal maklik met jou foon", "Pay easily with your phone")}: ${mine.payLink}` : "", "", L("Dankie!", "Thank you!")].filter((line, i, list) => line !== "" || list[i - 1] !== "").join("\n");
  const say = (key) => setDone(key);
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); say("copied"); }
    catch { say("copy-self"); } // Some browsers block copying; then she can select the text herself.
  };
  const pasteBox = !phoneHere && mine.from && mine.mailbox === "godaddy";
  const subject = `${L("Faktuur", "Invoice")} ${invoice.number} - ${business.name}`;
  const makeFile = () => new File([invoicePdf({
    title: L("FAKTUUR", "INVOICE"), number: invoice.number, business: business.name, contact: mine.contact,
    toLabel: L("Aan", "To"), to: invoice.customer_name, toContact: person ? [person.phone, person.email].filter(Boolean).join("\n") : "",
    dateLabel: L("Datum", "Date"), date: day(invoice.issue_date), dueLabel: L("Betaal voor", "Pay by"), due: left > 0 ? day(invoice.due_date) : "",
    heads: [L("Beskrywing", "Description"), L("Hoeveel", "Quantity"), L("Prys elk", "Price each"), L("Bedrag", "Amount")],
    items: items.map((item) => [item.description, String(Number(item.quantity)), formatCurrency(item.unit_price), formatCurrency(sumOf([item]))]),
    sums: [...(Number(invoice.vat_amount) > 0 ? [[L("BTW", "VAT"), formatCurrency(invoice.vat_amount)]] : []), [L("Totaal", "Total"), formatCurrency(invoice.total)], ...(paid > 0 ? [[L("Reeds betaal", "Already paid"), formatCurrency(paid)]] : []), [left > 0 ? L("Nog te betaal", "Still to pay") : L("Ten volle betaal", "Paid in full"), formatCurrency(left)]],
    bankLabel: L("Betaal hier", "Pay here"), bank: (mine.bank || code) && left > 0 ? `${mine.bank ? `${mine.bank}\n` : ""}${L("Verwysing", "Reference")}: ${invoice.number}` : "", notes: invoice.notes,
    code: left > 0 ? code : null, codeLabel: L("Skandeer om te betaal", "Scan to pay"), payLink: left > 0 ? mine.payLink : "", payLabel: L("Op jou foon? Druk hier om te betaal", "On your phone? Tap here to pay"),
  })], `${L("Faktuur", "Invoice")}-${String(invoice.number).replace(/[^a-zA-Z0-9_-]+/g, "-")}.pdf`, { type: "application/pdf" });
  const sendPdf = async () => {
    const file = makeFile();
    let why = "";
    if (phoneHere) {
      // Some phones only accept the file on its own, without the message.
      const pack = [{ files: [file], title: file.name, text: message }, { files: [file] }].find((item) => { try { return navigator.canShare?.(item); } catch { return false; } });
      why = navigator.share ? "no-file" : "no-share";
      if (pack && !plainShare) {
        try { await navigator.share(pack); return; }
        catch (problem) { if (problem?.name === "AbortError") return; why = problem?.name || "error"; setPlainShare(true); }
      } else if (pack) {
        try { await navigator.share({ files: [file] }); return; }
        catch (problem) { if (problem?.name === "AbortError") return; why = `${problem?.name || "error"}-2`; }
      }
    }
    // This device cannot pass a file to another app, so save it and explain the last step.
    saveFile(file, file.name); setReason(why); say(pasteBox ? "steps-pdf" : phoneHere ? "attach-phone" : "attach");
  };
  const savePdf = () => { const file = makeFile(); saveFile(file, file.name); say("saved"); };
  const closeHelp = (event) => { if (!event.currentTarget.open) { try { localStorage.setItem(HELP_SEEN, "yes"); } catch { /* It simply opens again next time. */ } } };
  return <div className="modal-backdrop invoice-view"><section className="modal-card invoice-card" role="dialog" aria-modal="true" aria-label={`${L("Faktuur", "Invoice")} ${invoice.number}`}>
    <div className="invoice-tools no-print"><button type="button" className="primary-button" onClick={sendPdf}>{L("Stuur faktuur (PDF)", "Send invoice (PDF)")}</button><button type="button" className="secondary-button" onClick={savePdf}>{L("Stoor PDF", "Save PDF")}</button><button type="button" className="secondary-button" onClick={() => window.print()}>{L("Druk", "Print")}</button><button type="button" className="secondary-button" onClick={onClose}>{L("Maak toe", "Close")}</button></div>
    {done === "attach" && <p className="notice no-print" role="status"><strong>{L("Die PDF is op hierdie toestel gestoor.", "The PDF is saved on this device.")}</strong> {L("Druk nou WhatsApp of E-pos hieronder. Heg dan die PDF aan met die skuifspeld of + voor jy stuur. Jy kry dit by jou aflaaie (Downloads).", "Now press WhatsApp or Email below. Then attach the PDF with the paper clip or + before you send. You will find it in your Downloads.")}</p>}
    {done === "attach-phone" && <div className="notice no-print" role="status"><strong>{L("Die PDF is op jou foon gestoor.", "The PDF is saved on your phone.")}</strong> {insideApp() ? L("Hierdie skerm is binne-in 'n ander app oop, en kan nie die PDF self deurgee nie. Maak Biz Snapshot in Chrome of Safari oop, dan gaan die PDF vanself saam.", "This screen is open inside another app and cannot pass the PDF on. Open Biz Snapshot in Chrome or Safari and the PDF goes along by itself.") : plainShare && !reason.endsWith("-2") ? L("Druk weer op Stuur faktuur (PDF). Die app probeer dan op 'n ander manier.", "Press Send invoice (PDF) again. The app then tries another way.") : L("Jou blaaier kan nie die PDF self vir WhatsApp gee nie. In Chrome of Safari werk dit gewoonlik.", "Your browser cannot pass the PDF to WhatsApp. It usually works in Chrome or Safari.")}
      <p>{L("Of heg dit self aan: druk WhatsApp hieronder, dan die skuifspeld of +, kies Dokument en kies die faktuur.", "Or attach it yourself: press WhatsApp below, then the paper clip or +, choose Document and choose the invoice.")}</p>{reason && <small>{L("Kode", "Code")}: {reason}</small>}</div>}
    {done === "saved" && <p className="notice no-print" role="status">{L("Die PDF is gestoor. Jy kry dit by jou aflaaie (Downloads).", "The PDF is saved. You will find it in your Downloads.")}</p>}
    <div className="invoice-tools message no-print"><span>{L("Net 'n boodskap, sonder die PDF:", "Only a message, without the PDF:")}</span><a className="secondary-button" target="_blank" rel="noreferrer" href={`https://wa.me/${phone.length >= 10 ? phone : ""}?text=${encodeURIComponent(message)}`}>WhatsApp</a>{pasteBox ? <button type="button" className="secondary-button" onClick={() => say("steps")}>{L("E-pos", "Email")}</button> : <a className="secondary-button" target={phoneHere || !mine.from || mine.mailbox === "device" ? undefined : "_blank"} rel="noreferrer" href={mailLink({ from: mine.from, mailbox: mine.mailbox, to: person?.email || "", subject, body: message })}>{L("E-pos", "Email")}</a>}<button type="button" className="secondary-button" onClick={copy}>{L("Kopieer boodskap", "Copy message")}</button></div>
    {!code && !mine.payLink && <p className="micro-note no-print">{L("Wil jy hê kliënte moet kan skandeer om te betaal?", "Want clients to be able to scan to pay?")} <button type="button" className="text-button" onClick={onSetup}>{L("Voeg Scan to Pay by", "Add Scan to Pay")}</button></p>}
    <div className="mail-from no-print">{!choosing ? <p>{mine.from ? <>{L("Stuur van", "Send from")}: <strong>{mine.from}</strong></> : L("Maak die verkeerde e-pos oop, byvoorbeeld jou werk s'n?", "Does the wrong email open, for example your work one?")} <button type="button" className="text-button" onClick={() => { setBox({ from: mine.from || "", mailbox: mine.mailbox || "" }); setChoosing(true); }}>{mine.from ? L("Verander", "Change") : L("Kies jou besigheid se e-pos", "Choose your business email")}</button></p>
      : <form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); saveBox.mutate(); }}>
        <label>{L("Jou besigheid se e-posadres", "Your business email address")}<input type="email" required value={box.from} placeholder={L("naam@gmail.com", "name@gmail.com")} onChange={(event) => { const from = event.target.value; setBox((old) => ({ from, mailbox: guessMailbox(from) || old.mailbox })); }} /></label>
        <label>{L("Waar lees jy hierdie e-pos?", "Where do you read this email?")}<select required value={box.mailbox} onChange={(event) => setBox((old) => ({ ...old, mailbox: event.target.value }))}><option value="">{L("Kies", "Choose")}</option>{MAILBOXES.map(([key, name]) => <option key={key} value={key}>{name || L("In die e-posprogram op hierdie toestel", "In the mail program on this device")}</option>)}</select>{/^(office|godaddy)?$/.test(box.mailbox) && <small>{L("Het jy GoDaddy? Lyk jou posbus soos Outlook, kies Outlook / Microsoft 365. Anders kies Webmail.", "Do you use GoDaddy? If your mailbox looks like Outlook, choose Outlook / Microsoft 365. Otherwise choose Webmail.")}</small>}</label>
        <div className="form-actions"><button className="primary-button" disabled={saveBox.isPending}>{saveBox.isPending ? L("Stoor…", "Saving…") : L("Stoor", "Save")}</button><button type="button" className="secondary-button" onClick={() => setChoosing(false)}>{L("Kanselleer", "Cancel")}</button></div>
        {saveBox.error && <p className="error-note form-field-wide">{saveBox.error.message}</p>}</form>}
      {mine.from && !choosing && <p className="micro-note">{phoneHere ? L("Kies hierdie adres by Van in jou e-posprogram voor jy stuur.", "Choose this address at From in your mail app before you send.") : mine.mailbox === "office" ? L("Dit maak Outlook in jou blaaier oop. Gebruik jou werk ook Outlook op hierdie rekenaar? Dan kan jou werk se posbus oopmaak. Kyk altyd na Van. Is dit verkeerd, gebruik Kopieer boodskap in 'n ander blaaier waar jy met hierdie adres aangemeld is.", "It opens Outlook in your browser. Does your work also use Outlook on this computer? Then your work mailbox may open. Always check From. If it is wrong, use Copy message in another browser where you are signed in with this address.") : mine.mailbox === "godaddy" ? L("Druk E-pos of Stuur faktuur (PDF), dan wys die app jou stap vir stap wat om te doen.", "Press Email or Send invoice (PDF) and the app shows you what to do, step by step.") : mine.mailbox === "device" ? L("Die e-posprogram op hierdie rekenaar maak oop. Kyk of hierdie adres by Van staan.", "The mail program on this computer opens. Check that this address is at From.") : L("Dit maak in jou blaaier oop. Vra dit jou om aan te meld, gebruik hierdie adres. Kyk altyd na Van voor jy stuur.", "It opens in your browser. If it asks you to sign in, use this address. Always check From before you send.")}</p>}</div>
    {(done === "steps" || done === "steps-pdf") && <MailSteps withPdf={done === "steps-pdf"} from={mine.from} to={person?.email || ""} subject={subject} message={message} L={L} onPdf={sendPdf} />}
    {done === "copied" && <p className="notice no-print" role="status">{L("Gekopieer. Plak dit nou waar jy wil, byvoorbeeld in Gmail.", "Copied. Now paste it where you want, for example in Gmail.")}</p>}
    {done === "copy-self" && <label className="copy-self no-print">{L("Jou blaaier laat nie toe dat die app self kopieer nie. Kies die teks hieronder en kopieer dit.", "Your browser does not let the app copy. Select the text below and copy it.")}<textarea readOnly rows="8" value={message} onFocus={(event) => event.target.select()} /></label>}
    <details className="tax-help send-help no-print" open={helpOpen || undefined} onToggle={closeHelp}><summary>{L("Van watter WhatsApp of e-pos gaan dit?", "Which WhatsApp or email does it go from?")}</summary>
      <p>{L("Dit gaan van jou eie WhatsApp of e-pos op hierdie toestel. Die app stuur niks self nie. Jy druk altyd self Stuur.", "It goes from your own WhatsApp or email on this device. The app never sends anything by itself. You always press Send yourself.")}</p>
      <ul><li><strong>WhatsApp:</strong> {L("Maak WhatsApp se instellings oop en kyk of dit jou besigheid se nommer is. Het jy ook WhatsApp Business, maak seker jy kies die regte een.", "Open the WhatsApp settings and check that it is your business number. If you also have WhatsApp Business, make sure you choose the right one.")}</li>
        <li><strong>{L("Op 'n rekenaar", "On a computer")}:</strong> {L("WhatsApp gebruik die foon wat jy daaraan gekoppel het.", "WhatsApp uses the phone you linked to it.")}</li>
        <li><strong>{L("E-pos", "Email")}:</strong> {L("Kies hierbo van watter adres jy wil stuur. Kyk altyd na die Van-adres voor jy stuur.", "Choose above which address you want to send from. Always check the From address before you send.")}</li>
        <li><strong>{L("Die klant", "The client")}:</strong> {L("By Stuur faktuur (PDF) kies jy self die klant. Kyk altyd of die regte naam bo-aan staan.", "With Send invoice (PDF) you choose the client yourself. Always check that the right name is at the top.")}</li></ul></details>
    <div className="invoice-sheet"><header><div><h2>{business.name}</h2>{mine.contact && <p>{mine.contact}</p>}</div><div><strong>{L("FAKTUUR", "INVOICE")}</strong><span>{invoice.number}</span></div></header>
      <div className="invoice-meta"><div><small>{L("Aan", "To")}</small><strong>{invoice.customer_name}</strong>{person && <span>{[person.phone, person.email].filter(Boolean).join(" · ")}</span>}</div><div><small>{L("Datum", "Date")}</small><strong>{day(invoice.issue_date)}</strong></div>{invoice.due_date && left > 0 && <div><small>{L("Betaal voor", "Pay by")}</small><strong>{day(invoice.due_date)}</strong></div>}</div>
      <table><thead><tr><th>{L("Beskrywing", "Description")}</th><th>{L("Hoeveel", "Quantity")}</th><th>{L("Prys elk", "Price each")}</th><th>{L("Bedrag", "Amount")}</th></tr></thead><tbody>{items.map((item, index) => <tr key={index}><td>{item.description}</td><td>{Number(item.quantity)}</td><td>{formatCurrency(item.unit_price)}</td><td>{formatCurrency(sumOf([item]))}</td></tr>)}</tbody></table>
      <div className="invoice-sum">{Number(invoice.vat_amount) > 0 && <p><span>{L("BTW", "VAT")}</span><b>{formatCurrency(invoice.vat_amount)}</b></p>}<p><span>{L("Totaal", "Total")}</span><b>{formatCurrency(invoice.total)}</b></p>{paid > 0 && <p><span>{L("Reeds betaal", "Already paid")}</span><b>{formatCurrency(paid)}</b></p>}<p className="due"><span>{left > 0 ? L("Nog te betaal", "Still to pay") : L("Ten volle betaal", "Paid in full")}</span><b>{formatCurrency(left)}</b></p></div>
      {(mine.bank || code || mine.payLink) && left > 0 && <div className="invoice-bank"><div><small>{L("Betaal hier", "Pay here")}</small>{mine.bank && <p>{mine.bank}</p>}<p>{L("Verwysing", "Reference")}: {invoice.number}</p>{mine.payLink && <p><small>{L("Op jou foon? Druk hier om te betaal", "On your phone? Tap here to pay")}</small><a href={mine.payLink} target="_blank" rel="noreferrer">{mine.payLink}</a></p>}</div>{code && <div className="scan"><small>{L("Skandeer om te betaal", "Scan to pay")}</small><img src={code.image} alt={L("Skandeer om te betaal", "Scan to pay")} /></div>}</div>}{invoice.notes && <p className="invoice-note">{invoice.notes}</p>}</div>
  </section></div>;
}
