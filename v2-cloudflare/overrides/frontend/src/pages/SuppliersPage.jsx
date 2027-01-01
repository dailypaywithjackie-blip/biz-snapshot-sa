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
  const bills = useSupplierBills(id);
  const save = useMutation({
    mutationFn: () => base44.entities.Supplier.create({ ...form, business_id: id }),
    onSuccess: async (supplier) => { await qc.invalidateQueries({ queryKey: ["suppliers", id] }); setAdded(supplier.id); setForm({ name: "", email: "", phone: "", notes: "" }); },
  });
  if (!activeBusiness) return <main className="page-wrap"><h1>{t("suppliers.title")}</h1><p>{t("accounts.first")}</p></main>;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <main className="page-wrap">
    <header className="page-heading"><div><p className="eyebrow">{t("suppliers.title").toUpperCase()}</p><h1>{t("suppliers.title")}</h1><p className="muted">{t("suppliers.subtitle")}</p></div></header>
    <section className="panel"><h2>{t("suppliers.add")}</h2>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <label>{t("suppliers.name")}<input required value={form.name} onChange={(event) => update("name", event.target.value)} /></label>
        <label>{t("suppliers.email")}<input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} /></label>
        <label>{t("suppliers.phone")}<input value={form.phone} onChange={(event) => update("phone", event.target.value)} /></label>
        <label>{t("suppliers.note")}<input value={form.notes} onChange={(event) => update("notes", event.target.value)} /></label>
        <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? t("suppliers.saving") : t("suppliers.save")}</button></div>
      </form>
      {save.error && <p className="error-note">{save.error.message}</p>}
    </section>
    <SupplierBills key={id} business={activeBusiness} suppliers={query.data || []} chosenSupplier={added} />
    <section className="panel"><h2>{t("suppliers.list")}</h2>
      {query.isLoading ? <p>{t("suppliers.loading")}</p> : query.error ? <p className="error-note">{query.error.message}</p> : !query.data?.length ? <p className="empty-state">{t("suppliers.empty")}</p> :
        <div className="record-list">{query.data.map((supplier) => { const owed = bills.open.filter((row) => row.supplier_id === supplier.id).reduce((sum, row) => sum + row.remaining, 0); return <div className="record-row" key={supplier.id}><div><strong>{supplier.name}</strong><small>{supplier.email} {supplier.phone && `· ${supplier.phone}`}</small></div>{owed > 0 && <b>{language === "en" ? "I owe" : "Ek skuld"} {formatCurrency(owed)}</b>}</div>; })}</div>}
    </section>
  </main>;
}
