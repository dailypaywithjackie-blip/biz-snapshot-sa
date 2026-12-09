import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";

export function CustomersPage() {
  const { activeBusiness } = useBusinesses();
  const { t } = useLanguage();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", email: "", phone: "", notes: "" });
  const query = useQuery({ queryKey: ["customers", id], enabled: Boolean(id), queryFn: () => base44.entities.Customer.filter({ business_id: id }, "name") });
  const save = useMutation({
    mutationFn: () => base44.entities.Customer.create({ ...form, business_id: id }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["customers", id] }); setForm({ name: "", email: "", phone: "", notes: "" }); },
  });
  if (!activeBusiness) return <main className="page-wrap"><h1>{t("customers.title")}</h1><p>{t("accounts.first")}</p></main>;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <main className="page-wrap">
    <header className="page-heading"><div><p className="eyebrow">{t("customers.title").toUpperCase()}</p><h1>{t("customers.title")}</h1><p className="muted">{t("customers.subtitle")}</p></div></header>
    <section className="panel"><h2>{t("customers.add")}</h2>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <label>{t("customers.name")}<input required value={form.name} onChange={(event) => update("name", event.target.value)} /></label>
        <label>{t("customers.email")}<input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} /></label>
        <label>{t("customers.phone")}<input value={form.phone} onChange={(event) => update("phone", event.target.value)} /></label>
        <label>{t("customers.note")}<input value={form.notes} onChange={(event) => update("notes", event.target.value)} /></label>
        <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? t("customers.saving") : t("customers.save")}</button></div>
      </form>
      {save.error && <p className="error-note">{save.error.message}</p>}
    </section>
    <section className="panel"><h2>{t("customers.list")}</h2>
      {query.isLoading ? <p>{t("customers.loading")}</p> : query.error ? <p className="error-note">{query.error.message}</p> : !query.data?.length ? <p className="empty-state">{t("customers.empty")}</p> :
        <div className="record-list">{query.data.map((customer) => <div className="record-row" key={customer.id}><div><strong>{customer.name}</strong><small>{customer.email} {customer.phone && `· ${customer.phone}`}</small></div></div>)}</div>}
    </section>
  </main>;
}
