import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { ReserveJar } from "@/components/ReserveJar";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";

export function TithePage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const transactions = useQuery({ queryKey: ["tithe-transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }) });
  const payments = useQuery({ queryKey: ["reserve-payments", id, "giving"], enabled: Boolean(id), queryFn: () => base44.entities.ReservePayment.filterAll({ business_id: id, reserve_type: "giving" }, "-date") });

  if (!activeBusiness) return <main className="page-wrap"><h1>{t("tithe.title")}</h1><p>{t("sars.createFirst")}</p></main>;
  return (
    <main className="page-wrap">
      <header className="page-heading"><div><p className="eyebrow">{language === "en" ? "TITHE / GIVING" : "TIENDE / GEE"}</p><h1>{t("tithe.title")}</h1><p className="muted">{t("tithe.subtitle")}</p></div></header>
      <ReserveJar key={id} type="giving" business={activeBusiness} basis={activeBusiness.giving_basis || "profit"} transactions={transactions.data || []} rows={payments.data || []} loading={transactions.isLoading || payments.isLoading} error={transactions.error || payments.error} />
    </main>
  );
}
