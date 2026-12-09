import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Wallet } from "lucide-react";
import { toast } from "sonner";
import BusinessForm from "@/components/BusinessForm";
import QuickActions from "@/components/QuickActions";
import SummaryCards from "@/components/SummaryCards";
import TransactionList from "@/components/TransactionList";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useMoneyOverview } from "@/hooks/useFinance";
import { useInvoices } from "@/hooks/useInvoices";
import { effectiveStatus, outstanding } from "@/lib/invoices";
import { LOGO_URL } from "@/lib/brand";
import { accountTypeLabel } from "@/lib/finance";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/")({
  ssr: false,
  component: HomePage,
});

function HomePage() {
  const { businesses, activeBusiness, selectBusiness, isLoading } = useBusinesses();
  const { t } = useLanguage();
  const [scope, setScope] = useState("business");
  const queryClient = useQueryClient();

  const combined = scope === "all" && businesses.length > 1;
  const businessIds = combined
    ? businesses.map((business) => business.id)
    : activeBusiness
      ? [activeBusiness.id]
      : [];

  const overview = useMoneyOverview(businessIds);
  const accounts = overview.data?.accounts || [];
  const transactions = overview.data?.transactions || [];

  const invoices = useInvoices(businessIds);
  const openInvoices = (invoices.data || []).filter(
    (invoice) => !["paid", "draft"].includes(effectiveStatus(invoice)),
  );
  const outstandingTotal = openInvoices.reduce(
    (total, invoice) => total + outstanding(invoice),
    0,
  );

  const createBusiness = useMutation({
    mutationFn: async (values) => {
      const business = await base44.entities.Business.create(values);
      await base44.entities.Account.create({
        business_id: business.id,
        name: t("home.mainAccount"),
        type: "bank",
        opening_balance: 0,
      });
      return business;
    },
    onSuccess: async (business) => {
      await queryClient.invalidateQueries();
      selectBusiness(business.id);
      toast.success(t("home.created"));
    },
  });

  return (
    <div className="space-y-10">
      <div>
        <img src={LOGO_URL} alt="Biz Snapshot SA" className="h-12 w-auto" />
        <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t("home.title")}
        </h1>
        <p className="mt-2 max-w-lg text-muted-foreground">{t("home.subtitle")}</p>
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />
      ) : businesses.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-foreground">
            {t("home.start.title")}
          </h2>
          <p className="mb-6 mt-1 text-sm text-muted-foreground">{t("home.start.body")}</p>
          <BusinessForm
            onSubmit={(values) => createBusiness.mutateAsync(values)}
            saving={createBusiness.isPending}
            submitLabel={t("home.start.submit")}
          />
        </div>
      ) : (
        <>
          {businesses.length > 1 && (
            <div className="inline-flex rounded-full border border-border bg-card p-1">
              {[
                { value: "business", label: t("home.scope.business") },
                { value: "all", label: t("home.scope.all") },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setScope(option.value)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
                    scope === option.value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}

          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">
              {t("home.thisMonth")}{overview.data?.monthLabel ? ` · ${overview.data.monthLabel}` : ""}
            </h2>
            <SummaryCards
              income={overview.data?.monthIncome || 0}
              expense={overview.data?.monthExpense || 0}
              balance={overview.data?.monthBalance || 0}
              loading={overview.isLoading}
            />
          </section>

          <QuickActions />

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">
                {combined ? t("home.accounts.all") : t("home.accounts.yours")}
              </h2>
              <Link
                to="/rekeninge"
                className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                {t("common.manage")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {overview.isLoading ? (
              <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
            ) : accounts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-8 text-center">
                <p className="font-medium text-foreground">{t("home.accounts.none")}</p>
                <Link
                  to="/rekeninge"
                  className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                >
                  {t("home.accounts.add")}
                </Link>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accounts.map((account) => (
                  <div key={account.id} className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center gap-2">
                      <Wallet className="h-4 w-4 shrink-0 text-primary" />
                      <p className="truncate text-sm font-medium text-foreground">{account.name}</p>
                    </div>
                    <p className="mt-2 font-display text-xl font-semibold tabular text-foreground">
                      {formatCurrency(account.balance)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {accountTypeLabel(account.type)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">{t("home.invoices")}</h2>
              <Link
                to="/fakture"
                className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                {t("common.seeAll")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {invoices.isLoading ? (
              <div className="h-20 animate-pulse rounded-2xl border border-border bg-card" />
            ) : openInvoices.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-6 text-center">
                <p className="font-medium text-foreground">{t("home.invoices.none")}</p>
                <Link
                  to="/fakture/nuut"
                  className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                >
                  {t("home.invoices.create")}
                </Link>
              </div>
            ) : (
              <Link to="/fakture" className="block rounded-2xl border border-border bg-card p-4">
                <p className="text-sm text-muted-foreground">{t("home.invoices.outstanding")}</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular text-foreground">
                  {formatCurrency(outstandingTotal)}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t(openInvoices.length === 1 ? "home.invoices.countOne" : "home.invoices.countMany", {
                    count: openInvoices.length,
                  })}
                </p>
              </Link>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">{t("home.recent")}</h2>

            {overview.isLoading ? (
              <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
            ) : transactions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
                <p className="font-medium text-foreground">{t("home.recent.none")}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t("home.recent.hint")}</p>
              </div>
            ) : (
              <TransactionList
                items={transactions.slice(0, 6)}
                accounts={accounts}
                businesses={businesses}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}