import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { ReserveJar } from "@/components/ReserveJar";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";
import { formatCurrency } from "@/lib/format";
import { potTotals } from "@/lib/reserve";
import { inTaxYear, taxYearOf } from "@/lib/tax";
import { useYear } from "@/lib/YearContext";

export function TithePage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const transactions = useQuery({ queryKey: ["transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const payments = useQuery({ queryKey: ["reserve-payments", id, "giving"], enabled: Boolean(id), queryFn: () => base44.entities.ReservePayment.filterAll({ business_id: id, reserve_type: "giving" }, "-date") });

  const { year, setYear, years } = useYear();
  const all = transactions.data || [], rows = payments.data || [];
  const basis = activeBusiness?.giving_basis || "profit";
  // What was not set aside in earlier years must stay visible when a new year starts.
  const behind = years.filter((item) => item < year).map((item) => {
    const list = all.filter((tx) => inTaxYear(tx.date, item));
    const { income, fees } = businessIncomeAndFees(list);
    const base = income - fees - (basis === "income" ? 0 : expenseTotals(list).business);
    return { year: item, short: potTotals(rows, Math.max(0, base) * Number(activeBusiness?.giving_rate ?? 0.1), (date) => inTaxYear(date, item)).stillToMove };
  }).filter((item) => item.short > 0);

  if (!activeBusiness) return <main className="page-wrap"><h1>{t("tithe.title")}</h1><p>{t("sars.createFirst")}</p></main>;
  return (
    <main className="page-wrap">
      <header className="page-heading"><div><p className="eyebrow">{language === "en" ? "TITHE / GIVING" : "TIENDE / GEE"}</p><h1>{t("tithe.title")}</h1><p className="muted">{t("tithe.subtitle")}</p></div></header>
      {behind.length > 0 && <p className="salary-note">{language === "en" ? "Still open from earlier years:" : "Staan nog oop van vorige jare:"} {behind.map((item) => <button key={item.year} type="button" className="text-button" onClick={() => setYear(item.year)}>{item.year}: {formatCurrency(item.short)}</button>)}</p>}
      <ReserveJar key={`${id}-${year}`} type="giving" business={activeBusiness} basis={basis} transactions={all.filter((tx) => inTaxYear(tx.date, year))} rows={rows} counts={(date) => inTaxYear(date, year)} periodText={String(year)} onSavedDate={(date) => setYear(taxYearOf(date))} loading={transactions.isLoading || payments.isLoading} error={transactions.error || payments.error} />
    </main>
  );
}
