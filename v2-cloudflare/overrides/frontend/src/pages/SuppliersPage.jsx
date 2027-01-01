import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { SupplierBills, useSupplierBills } from "@/components/SupplierBills";

export function SuppliersPage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", email: "", phone: "", notes: "" });
  const query = useQuery({ queryKey: ["suppliers", id], enabled: Boolean(id), queryFn: () => base44.entities.Supplier.filter({ business_id: id }, "name") });
  const [added, setAdded] = useState("");
  const [editing, setEditing] = useState("");
  const en = language === "en", blank = { name: "", email: "", phone: "", notes: "" };
  const bills = useSupplierBills(id);
  const save = useMutation({
    mutationFn: () => editing ? base44.entities.Supplier.update(editing, form) : base44.entities.Supplier.create({ ...form, business_id: id }),
    onSuccess: async (supplier) => { await qc.invalidateQueries({ queryKey: ["suppliers", id] }); if (!editing) setAdded(supplier.id); setEditing(""); setForm(blank); },
  });
  const remove = useMutation({
    mutationFn: async (row) => {
      if ((await base44.entities.SupplierBill.filter({ business_id: id, supplier_id: row.id })).length) throw new Error(en ? `${row.name} has invoices in the app, so the supplier is kept. Delete those invoices first, or just edit the details.` : `${row.name} het fakture in die app, so die verskaffer bly bestaan. Vee eers daardie fakture uit, of wysig net die besonderhede.`);
      return base44.entities.Supplier.delete(row.id);
    },
    onSuccess: async () => { setAdded(""); setEditing(""); setForm(blank); await qc.invalidateQueries(); },
  });
  const startEdit = (row) => { save.reset(); remove.reset(); setEditing(row.id); setForm({ name: row.name || "", email: row.email || "", phone: row.phone || "", notes: row.notes || "" }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  if (!activeBusiness) return <main className="page-wrap"><h1>{t("suppliers.title")}</h1><p>{t("accounts.first")}</p></main>;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <main className="page-wrap">
    <header className="page-heading"><div><p className="eyebrow">{t("suppliers.title").toUpperCase()}</p><h1>{t("suppliers.title")}</h1><p className="muted">{t("suppliers.subtitle")}</p></div></header>
    <section className="panel"><h2>{editing ? (en ? "Edit supplier" : "Wysig verskaffer") : t("suppliers.add")}</h2>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <label>{t("suppliers.name")}<input required value={form.name} onChange={(event) => update("name", event.target.value)} /></label>
        <label>{t("suppliers.email")}<input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} /></label>
        <label>{t("suppliers.phone")}<input value={form.phone} onChange={(event) => update("phone", event.target.value)} /></label>
        <label>{t("suppliers.note")}<input value={form.notes} onChange={(event) => update("notes", event.target.value)} /></label>
        <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? t("suppliers.saving") : t("suppliers.save")}</button>{editing && <><button type="button" className="secondary-button" onClick={() => { setEditing(""); setForm(blank); remove.reset(); }}>{en ? "Cancel" : "Kanselleer"}</button><button type="button" className="icon-button" disabled={remove.isPending} onClick={() => { const row = query.data?.find((item) => item.id === editing); if (row && window.confirm(en ? `Delete ${row.name}?` : `Vee ${row.name} uit?`)) remove.mutate(row); }}>{en ? "Delete supplier" : "Vee verskaffer uit"}</button></>}</div>
      </form>
      {(save.error || remove.error) && <p className="error-note">{(save.error || remove.error).message}</p>}
    </section>
    <SupplierBills key={id} business={activeBusiness} suppliers={query.data || []} chosenSupplier={added} />
    <section className="panel"><h2>{t("suppliers.list")}</h2>
      {query.isLoading ? <p>{t("suppliers.loading")}</p> : query.error ? <p className="error-note">{query.error.message}</p> : !query.data?.length ? <p className="empty-state">{t("suppliers.empty")}</p> :
        <div className="record-list">{query.data.map((supplier) => { const owed = bills.open.filter((row) => row.supplier_id === supplier.id).reduce((sum, row) => sum + row.remaining, 0); return <div className="record-row" key={supplier.id}><div><strong>{supplier.name}</strong><small>{supplier.email} {supplier.phone && `· ${supplier.phone}`}</small></div>{owed > 0 && <b>{language === "en" ? "I owe" : "Ek skuld"} {formatCurrency(owed)}</b>}<button type="button" className="secondary-button compact" onClick={() => startEdit(supplier)}>{en ? "Edit" : "Wysig"}</button></div>; })}</div>}
    </section>
  </main>;
}
