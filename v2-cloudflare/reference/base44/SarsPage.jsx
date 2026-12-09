import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import AsideTracker from "@/components/AsideTracker";
import TaxBracketTable from "@/components/tax/TaxBracketTable";
import TaxDisclaimer from "@/components/tax/TaxDisclaimer";
import TaxEstimateCard from "@/components/tax/TaxEstimateCard";
import TaxInputs from "@/components/tax/TaxInputs";
import { useAuth } from "@/lib/AuthContext";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useActiveTaxYear } from "@/hooks/useTaxYear";
import { useReportTransactions } from "@/hooks/useFinance";
import { groupByCategory } from "@/lib/finance";
import { formatCurrency, formatDate, todayISO } from "@/lib/format";
import { currentTaxYear, daysUntil, provisionalDates, taxYearOptions } from "@/lib/sars";
import { estimateTax, isYearRunningOn } from "@/lib/tax";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/sars")({
  ssr: false,
  component: SarsPage,
});

function SarsPage() {
  const { user } = useAuth();
  const { activeBusiness, isLoading } = useBusinesses();
  const { t } = useLanguage();
  const taxYear = useActiveTaxYear();
  const year = taxYear.data;
  const today = todayISO();

  const fallback = taxYearOptions()[0];
  const from = year?.start_date || fallback.from;
  const to = year?.end_date || fallback.to;

  const businessIds = activeBusiness ? [activeBusiness.id] : [];
  const report = useReportTransactions({ businessIds, from, to });
  const transactions = report.data || [];

  const income = transactions
    .filter((item) => item.direction === "in")
    .reduce((total, item) => total + (Number(item.amount) || 0), 0);
  const expense = transactions
    .filter((item) => item.direction === "out" && item.expense_type !== "personal")
    .reduce((total, item) => total + (Number(item.amount) || 0), 0);
  const profit = income - expense;

  // Profit so far this tax year: everything up to today (or the whole year if it has passed).
  const cutoff = year && today < year.end_date ? today : to;
  const profitSoFar = transactions
    .filter((item) => !item.date || item.date <= cutoff)
    .reduce((total, item) => {
      const amount = Number(item.amount) || 0;
      if (item.direction === "in") return total + amount;
      return item.expense_type === "personal" ? total : total - amount;
    }, 0);

  const [ageGroup, setAgeGroup] = useState("under65");
  const [profitInput, setProfitInput] = useState("");
  const [salaryOn, setSalaryOn] = useState(false);
  const [salary, setSalary] = useState("");

  const prefilledFor = useRef(null);
  useEffect(() => {
    if (report.isLoading) return;
    const key = `${from}|${to}`;
    if (prefilledFor.current === key) return;
    prefilledFor.current = key;
    setProfitInput(String(Math.max(Math.round(profitSoFar), 0)));
  }, [report.isLoading, from, to, profitSoFar]);

  const estimate = estimateTax({
    profit: Number(profitInput) || 0,
    salary: salaryOn ? Number(salary) || 0 : 0,
    ageGroup,
    year,
  });

  const categories = groupByCategory(
    transactions.filter((item) => item.direction === "out" && item.expense_type !== "personal"),
  );
  const startYear = year?.start_date ? Number(year.start_date.slice(0, 4)) : currentTaxYear();
  const running = isYearRunningOn(year, today);

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/70">SARS</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground">
          {t("sars.title")}
        </h1>
        <p className="mt-2 text-muted-foreground">{t("sars.subtitle")}</p>
      </header>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />
      ) : !activeBusiness ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
          <p className="font-medium text-foreground">{t("common.createBusinessFirst")}</p>
          <Link to="/besighede" className="mt-1 inline-block text-sm font-medium text-primary hover:underline">
            {t("common.goToBusinesses")}
          </Link>
        </div>
      ) : (
        <>
          <TaxDisclaimer />

          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              {year
                ? t("sars.tableNote", { label: year.label, date: formatDate(year.last_updated) })
                : t("sars.noTable")}
            </p>
            {year && !running && (
              <p className="rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                {t("sars.tableStale")}
              </p>
            )}
            {user?.role === "admin" && (
              <Link to="/belasting-tabel" className="inline-block text-xs font-medium text-primary hover:underline">
                {t("sars.adminLink")}
              </Link>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: t("sars.income"), value: income },
              { label: t("sars.deductible"), value: expense },
              { label: t("sars.profit"), value: profit, highlight: true },
            ].map((card) => (
              <div
                key={card.label}
                className={cn(
                  "rounded-2xl border p-4",
                  card.highlight
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground",
                )}
              >
                <p
                  className={cn(
                    "text-sm",
                    card.highlight ? "text-primary-foreground/80" : "text-muted-foreground",
                  )}
                >
                  {card.label}
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular">
                  {report.isLoading ? "—" : formatCurrency(card.value)}
                </p>
              </div>
            ))}
          </div>

          <p className="text-xs text-muted-foreground">{t("sars.personalNote")}</p>

          {year ? (
            <>
              <TaxInputs
                ageGroup={ageGroup}
                onAgeGroup={setAgeGroup}
                profit={profitInput}
                onProfit={setProfitInput}
                salaryOn={salaryOn}
                onSalaryOn={setSalaryOn}
                salary={salary}
                onSalary={setSalary}
              />

              {salaryOn && (
                <p className="rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
                  {t("sars.salaryWarning")}
                </p>
              )}

              <TaxEstimateCard estimate={estimate} />

              <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
                <h2 className="text-sm font-medium text-foreground">{t("sars.notIncludedTitle")}</h2>
                <ul className="list-inside list-disc space-y-1 text-sm text-muted-foreground">
                  <li>{t("sars.notIncluded.medical")}</li>
                  <li>{t("sars.notIncluded.retirement")}</li>
                  <li>{t("sars.notIncluded.other")}</li>
                  <li>{t("sars.notIncluded.paid")}</li>
                </ul>
                <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                  {t("sars.companyNote")}
                </p>
              </section>

              <TaxBracketTable year={year} />

              <AsideTracker
                businessId={activeBusiness.id}
                purpose="sars"
                from={from}
                to={to}
                target={estimate.tax}
                title={t("sars.setAsideTitle")}
                hint={t("sars.setAsideHint", {
                  amount: formatCurrency(estimate.tax),
                  profit: formatCurrency(estimate.businessProfit),
                })}
              />

              <Link to="/tiende" className="inline-block text-sm font-medium text-primary hover:underline">
                {t("sars.seeTithe")}
              </Link>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-8 text-center text-sm text-muted-foreground">
              {t("sars.noTable")}
            </div>
          )}

          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">{t("sars.whenToPay")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {provisionalDates(startYear).map((deadline) => {
                const days = daysUntil(deadline.date);
                return (
                  <div key={deadline.date} className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center gap-2 text-primary">
                      <CalendarClock className="h-4 w-4" />
                      <p className="text-sm font-medium">{deadline.label}</p>
                    </div>
                    <p className="mt-2 font-display text-lg font-semibold text-foreground">
                      {formatDate(deadline.date)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {days >= 0 ? t("sars.daysLeft", { count: days }) : t("sars.datePassed")}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">{t("sars.deductibleTitle")}</h2>
            {report.isLoading ? (
              <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
            ) : categories.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-8 text-center text-sm text-muted-foreground">
                {t("sars.noExpenses")}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <ul className="divide-y divide-border">
                  {categories.map((category) => (
                    <li
                      key={category.category}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <span className="truncate text-sm font-medium text-foreground">
                        {category.category}
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular text-foreground">
                        {formatCurrency(category.out)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <TaxDisclaimer />
        </>
      )}
    </div>
  );
}