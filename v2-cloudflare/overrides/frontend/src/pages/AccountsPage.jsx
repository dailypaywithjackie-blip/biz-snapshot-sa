import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { appText } from "@/lib/words";
import { formatCurrency } from "@/lib/format";

export function AccountsPage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", bank_name: "", account_nickname: "", type: "bank", opening_balance: "0" });
  const accountTypes = [
    ["bank", language === "en" ? "Bank account" : "Bankrekening"],
    ["cash", language === "en" ? "Cash" : "Kontant"],
    ["savings", language === "en" ? "Savings account" : "Spaarrekening"],
    ["investment", language === "en" ? "Investment account" : "Beleggingsrekening"],
    ["paypal", "PayPal"],
    ["credit", language === "en" ? "Credit account" : "Kredietrekening"],
    ["other", language === "en" ? "Other" : "Ander"],
  ];
  const accounts = useQuery({ queryKey: ["accounts", id], enabled: Boolean(id), queryFn: () => base44.entities.Account.filter({ business_id: id }, "name") });
  const transactions = useQuery({ queryKey: ["account-transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }) });
  const balanceFor = (account) => Number(account.opening_balance || 0) + (transactions.data || []).filter((tx) => tx.account_id === account.id).reduce((sum, tx) => sum + (tx.direction === "in" ? Number(tx.amount || 0) - Number(tx.fees || 0) : tx.direction === "out" ? -Number(tx.amount || 0) : 0), 0);
  const save = useMutation({
    mutationFn: () => base44.entities.Account.create({ ...form, business_id: id, opening_balance: Number(form.opening_balance || 0) }),
    onSuccess: () => { qc.invalidateQueries(); setForm({ name: "", bank_name: "", account_nickname: "", type: "bank", opening_balance: "0" }); },
  });
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  if (!activeBusiness) return <main className="page-wrap"><h1>{t("accounts.title")}</h1><p>{t("accounts.first")}</p></main>;

  return (
    <main className="page-wrap">
      <header className="page-heading"><div><p className="eyebrow">{language === "en" ? "BUSINESS" : "BESIGHEID"}</p><h1>{t("accounts.title")}</h1><p className="muted">{t("accounts.subtitle")}</p></div></header>
      <div className="salary-note"><strong>{language === "en" ? "Keep business and personal money apart" : "Hou besigheid en persoonlik apart"}</strong>
        <p>{language === "en" ? "Add only the accounts you use for your business. Do you also earn a salary? You do not need to add that account or import its bank statement here." : "Voeg net die rekeninge by wat jy vir jou besigheid gebruik. Trek jy ook 'n salaris? Dan hoef jy nie daardie rekening by te voeg of die bankstaat hier in te trek nie."}</p>
        <p>{language === "en" ? "Try to run all business income and expenses through one separate account. Then you can see what your business really earns, and tax time is much easier." : "Probeer om al jou besigheidsinkomste en -uitgawes deur een aparte rekening te laat gaan. Dan sien jy wat jou besigheid regtig verdien, en belastingtyd is baie makliker."}</p></div>
      <section className="panel">
        <h2>{t("accounts.add")}</h2>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
          <label>{t("accounts.name")}<input required value={form.name} onChange={(event) => update("name", event.target.value)} /></label>
          <label>{t("accounts.platform")}<input value={form.bank_name} onChange={(event) => update("bank_name", event.target.value)} /></label>
          <label>{t("accounts.type")}<select value={form.type} onChange={(event) => update("type", event.target.value)}>{accountTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>{t("accounts.opening")}<input type="number" step="0.01" value={form.opening_balance} onChange={(event) => update("opening_balance", event.target.value)} /></label>
          <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? t("accounts.saving") : t("accounts.save")}</button></div>
        </form>
        {save.error && <p className="error-note">{save.error.message}</p>}
      </section>
      <section className="panel">
        <h2>{t("accounts.list")}</h2>
        {accounts.isLoading || transactions.isLoading ? <p>{t("accounts.loading")}</p> :
          accounts.error || transactions.error ? <p className="error-note">{(accounts.error || transactions.error).message}</p> :
          !accounts.data?.length ? <p className="empty-state">{t("accounts.empty")}</p> : (
            <div className="record-list">{accounts.data.map((account) => {
              const accountType = accountTypes.find((item) => item[0] === account.type)?.[1] || account.type;
              return <div className="record-row" key={account.id}>
                <div><strong>{appText(account.name, language === "en")}</strong><small>{account.bank_name ? `${account.bank_name} · ` : ""}{accountType} · {t("accounts.openingShort")} {formatCurrency(account.opening_balance)}</small></div>
                <b>{formatCurrency(balanceFor(account))}</b>
              </div>;
            })}</div>
          )}
      </section>
    </main>
  );
}
