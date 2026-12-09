import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Archive, FileSpreadsheet, FileText, Table } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { createZip } from "@/lib/zip";
import { downloadBlob } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useAccounts, useReportTransactions } from "@/hooks/useFinance";
import { groupByCategory } from "@/lib/finance";
import { formatCurrency, formatDate } from "@/lib/format";
import { t as translate } from "@/lib/i18n";
import { downloadCSV, downloadExcel, downloadPDF } from "@/lib/reports";
import { monthRange } from "@/lib/months";
import MonthStepper from "@/components/MonthStepper";

export const Route = createFileRoute("/_authed/verslae")({
  ssr: false,
  component: ReportsPage,
});

function ReportsPage() {
  const { businesses, activeBusiness, isLoading } = useBusinesses();
  const { t } = useLanguage();
  const [scope, setScope] = useState("business");
  const [from, setFrom] = useState(() => monthRange().from);
  const [to, setTo] = useState(() => monthRange().to);
  const [zipping, setZipping] = useState(false);

  const all = scope === "all" && businesses.length > 1;
  const businessIds = all
    ? businesses.map((business) => business.id)
    : activeBusiness
      ? [activeBusiness.id]
      : [];

  const accounts = useAccounts(businessIds);
  const report = useReportTransactions({ businessIds, from, to });

  const transactions = report.data || [];
  const accountNames = new Map((accounts.data || []).map((account) => [account.id, account.name]));
  const businessNames = new Map(businesses.map((business) => [business.id, business.name]));

  const income = transactions
    .filter((transaction) => transaction.direction === "in")
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const expense = transactions
    .filter((transaction) => transaction.direction === "out")
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const balance = income - expense;
  const summary = { income, expense, balance };

  const rows = transactions.map((transaction) => ({
    date: transaction.date,
    description: transaction.description || transaction.category || "",
    category: transaction.category || "",
    account: accountNames.get(transaction.account_id) || "",
    business: businessNames.get(transaction.business_id) || "",
    direction: transaction.direction,
    amount: Number(transaction.amount) || 0,
  }));

  const periodLabel = t("reports.period", { from: formatDate(from), to: formatDate(to) });
  const categories = groupByCategory(transactions).slice(0, 6);

  const downloadZip = async () => {
    setZipping(true);
    try {
      const header = [
        translate("export.date"),
        translate("export.description"),
        translate("export.category"),
        translate("export.account"),
        translate("export.business"),
        translate("export.direction"),
        translate("export.amount"),
      ];
      const lines = rows.map((row) =>
        [
          row.date,
          row.description,
          row.category,
          row.account,
          row.business,
          row.direction === "in" ? translate("common.moneyIn") : translate("common.moneyOut"),
          Number(row.amount).toFixed(2),
        ]
          .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
          .join(","),
      );

      const files = [
        {
          name: "transaksies.csv",
          data: new TextEncoder().encode([header.join(","), ...lines].join("\r\n")),
        },
      ];

      const withReceipts = transactions.filter((item) => item.receipt_uri).slice(0, 100);

      for (const item of withReceipts) {
        const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
          file_uri: item.receipt_uri,
        });
        const response = await fetch(signed_url);
        if (!response.ok) continue;
        const bytes = new Uint8Array(await response.arrayBuffer());
        const extension = item.receipt_uri.split(".").pop()?.toLowerCase() || "jpg";
        const label = (item.description || item.category || "strokie")
          .replace(/[^a-zA-Z0-9]+/g, "-")
          .slice(0, 30);
        files.push({
          name: `strokies/${item.date}-${label}-${item.id.slice(-5)}.${extension}`,
          data: bytes,
        });
      }

      downloadBlob(createZip(files), `biz-snapshot-${from}-tot-${to}.zip`);
      toast.success(
        withReceipts.length > 0
          ? t("reports.zipReceipts", { count: withReceipts.length })
          : t("reports.zipDone"),
      );
    } catch {
      toast.error(t("reports.zipError"));
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/70">{t("reports.eyebrow")}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground">
          {t("reports.title")}
        </h1>
        <p className="mt-2 max-w-lg text-muted-foreground">{t("reports.subtitle")}</p>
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
          <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div className="space-y-2">
              <Label>{t("reports.chooseMonth")}</Label>
              <MonthStepper
                from={from}
                onChange={(month) => {
                  setFrom(month.from);
                  setTo(month.to);
                }}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {businesses.length > 1 && (
                <div className="space-y-2">
                  <Label htmlFor="report-scope">{t("common.business")}</Label>
                  <select
                    id="report-scope"
                    value={scope}
                    onChange={(event) => setScope(event.target.value)}
                    className="h-12 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="business">{activeBusiness.name}</option>
                    <option value="all">{t("reports.allBusinesses")}</option>
                  </select>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="report-from">{t("reports.from")}</Label>
                <Input
                  id="report-from"
                  type="date"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  className="h-12"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="report-to">{t("reports.to")}</Label>
                <Input
                  id="report-to"
                  type="date"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  className="h-12"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-sm font-medium text-muted-foreground">{t("common.moneyIn")}</p>
              <p className="mt-2 font-display text-2xl font-semibold tabular text-foreground">
                {report.isLoading ? "—" : formatCurrency(income)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-sm font-medium text-muted-foreground">{t("common.moneyOut")}</p>
              <p className="mt-2 font-display text-2xl font-semibold tabular text-foreground">
                {report.isLoading ? "—" : formatCurrency(expense)}
              </p>
            </div>
            <div className="rounded-2xl bg-primary p-5 text-primary-foreground">
              <p className="text-sm font-medium text-primary-foreground/75">{t("common.left")}</p>
              <p className="mt-2 font-display text-2xl font-semibold tabular">
                {report.isLoading ? "—" : formatCurrency(balance)}
              </p>
            </div>
          </div>

          {categories.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">{t("reports.whereTitle")}</h2>
              <ul className="divide-y divide-border/70 rounded-2xl border border-border bg-card px-5">
                {categories.map((category) => (
                  <li key={category.category} className="flex items-center justify-between gap-4 py-3">
                    <p className="truncate text-sm font-medium text-foreground">{category.category}</p>
                    <p className="shrink-0 text-sm tabular text-muted-foreground">
                      {category.in > 0 && <span className="text-primary">+ {formatCurrency(category.in)}</span>}
                      {category.in > 0 && category.out > 0 && " · "}
                      {category.out > 0 && <span>− {formatCurrency(category.out)}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              className="h-12 flex-1 text-base font-semibold"
              onClick={() => downloadPDF({ rows, summary, periodLabel })}
              disabled={rows.length === 0}
            >
              <FileText className="mr-2 h-4 w-4" />
              {t("reports.downloadPdf")}
            </Button>
            <Button
              variant="outline"
              className="h-12 flex-1 border-primary/25 text-base font-semibold text-primary hover:bg-secondary/20 hover:text-primary"
              onClick={() => downloadExcel({ rows, summary, periodLabel })}
              disabled={rows.length === 0}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {t("reports.downloadExcel")}
            </Button>
            <Button
              variant="outline"
              className="h-12 flex-1 border-primary/25 text-base font-semibold text-primary hover:bg-secondary/20 hover:text-primary"
              onClick={() => downloadCSV({ rows })}
              disabled={rows.length === 0}
            >
              <Table className="mr-2 h-4 w-4" />
              {t("reports.downloadCsv")}
            </Button>
          </div>

          <Button
            variant="outline"
            className="h-12 w-full border-primary/25 text-base font-semibold text-primary hover:bg-secondary/20 hover:text-primary"
            onClick={downloadZip}
            disabled={zipping || rows.length === 0}
          >
            <Archive className="mr-2 h-4 w-4" />
            {zipping ? t("reports.zipping") : t("reports.downloadZip")}
          </Button>

          {!report.isLoading && rows.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
              <p className="font-medium text-foreground">{t("reports.empty")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("reports.emptyHint")}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}