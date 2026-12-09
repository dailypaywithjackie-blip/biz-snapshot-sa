import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, Mail, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import InvoiceStatusBadge from "@/components/InvoiceStatusBadge";
import PaymentForm from "@/components/PaymentForm";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useAccounts } from "@/hooks/useFinance";
import { useCustomers, useInvoice, useInvoicePayments } from "@/hooks/useInvoices";
import { downloadInvoicePDF } from "@/lib/invoicePdf";
import { effectiveStatus, outstanding, paymentMethodLabel, round2 } from "@/lib/invoices";
import { formatCurrency, formatDate } from "@/lib/format";

export const Route = createFileRoute("/_authed/fakture/$invoiceId")({
  ssr: false,
  component: InvoiceDetailPage,
});

function InvoiceDetailPage() {
  const { invoiceId } = Route.useParams();
  const { activeBusiness } = useBusinesses();
  const businessIds = activeBusiness ? [activeBusiness.id] : [];
  const invoiceQuery = useInvoice(invoiceId);
  const paymentsQuery = useInvoicePayments(invoiceId);
  const customers = useCustomers(businessIds);
  const accounts = useAccounts(businessIds);
  const queryClient = useQueryClient();

  const invoice = invoiceQuery.data;
  const payments = paymentsQuery.data || [];
  const customer = (customers.data || []).find((item) => item.id === invoice?.customer_id);

  const recordPayment = useMutation({
    mutationFn: async (values) => {
      const payment = await base44.entities.Payment.create({
        business_id: invoice.business_id,
        invoice_id: invoice.id,
        invoice_number: invoice.number,
        customer_name: invoice.customer_name,
        amount: values.amount,
        date: values.date,
        method: values.method,
        account_id: values.accountId || "",
        reference: values.reference,
      });

      const paid = round2((Number(invoice.amount_paid) || 0) + values.amount);
      await base44.entities.Invoice.update(invoice.id, {
        amount_paid: paid,
        status: paid >= (Number(invoice.total) || 0) ? "paid" : "partially_paid",
      });

      if (values.accountId) {
        await base44.entities.Transaction.create({
          business_id: invoice.business_id,
          account_id: values.accountId,
          direction: "in",
          amount: values.amount,
          category: "Faktuur-betaling",
          description: `Faktuur ${invoice.number} – ${invoice.customer_name || "Klant"}`,
          date: values.date,
          currency: "ZAR",
          import_key: `invoice-payment:${payment.id}`,
        });
      }

      return payment;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success("Betaling gestoor");
    },
    onError: () => toast.error("Kon nie die betaling stoor nie."),
  });

  const markAsSent = useMutation({
    mutationFn: () => base44.entities.Invoice.update(invoice.id, { status: "sent" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success("Faktuur is as gestuur gemerk");
    },
  });

  if (invoiceQuery.isLoading) {
    return <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />;
  }

  if (!invoice) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
        <p className="font-medium text-foreground">Hierdie faktuur bestaan nie meer nie.</p>
        <Link to="/fakture" className="mt-2 inline-block text-sm font-medium text-primary hover:underline">
          Terug na fakture
        </Link>
      </div>
    );
  }

  const stillOwed = outstanding(invoice);
  const status = effectiveStatus(invoice);
  const shareText = `Faktuur ${invoice.number}\nTotaal: ${formatCurrency(invoice.total)}\nBetaal voor: ${formatDate(invoice.due_date)}`;
  const whatsappLink = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const mailLink = `mailto:${customer?.email || ""}?subject=${encodeURIComponent(`Faktuur ${invoice.number}`)}&body=${encodeURIComponent(shareText)}`;

  return (
    <div className="space-y-6">
      <Link to="/fakture" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
        <ArrowLeft className="h-4 w-4" /> Terug na fakture
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/70">
            Faktuur
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground">
            {invoice.number}
          </h1>
          <p className="mt-1 text-muted-foreground">
            {invoice.customer_name || "Klant"} · {formatDate(invoice.issue_date)}
          </p>
        </div>
        <InvoiceStatusBadge invoice={invoice} />
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Totaal</p>
          <p className="mt-1 font-display text-xl font-semibold tabular text-foreground">
            {formatCurrency(invoice.total)}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Betaal</p>
          <p className="mt-1 font-display text-xl font-semibold tabular text-foreground">
            {formatCurrency(invoice.amount_paid)}
          </p>
        </div>
        <div className="rounded-2xl border border-primary bg-primary p-4 text-primary-foreground">
          <p className="text-sm text-primary-foreground/80">Nog uitstaande</p>
          <p className="mt-1 font-display text-xl font-semibold tabular">
            {formatCurrency(stillOwed)}
          </p>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <ul className="divide-y divide-border">
          {(invoice.items || []).map((item, index) => (
            <li key={index} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{item.description}</p>
                <p className="text-xs text-muted-foreground">
                  {item.quantity} × {formatCurrency(item.unit_price)}
                </p>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular text-foreground">
                {formatCurrency((Number(item.quantity) || 0) * (Number(item.unit_price) || 0))}
              </span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-border px-4 py-3 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotaal</span>
            <span className="tabular">{formatCurrency(invoice.subtotal)}</span>
          </div>
          {Number(invoice.vat_amount) > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>BTW ({Number(invoice.vat_rate) || 0}%)</span>
              <span className="tabular">{formatCurrency(invoice.vat_amount)}</span>
            </div>
          )}
          <div className="flex justify-between font-semibold text-foreground">
            <span>Totaal</span>
            <span className="tabular">{formatCurrency(invoice.total)}</span>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => downloadInvoicePDF({ invoice, customer })} className="h-11">
          <Download className="mr-1.5 h-4 w-4" /> Laai PDF
        </Button>
        <Button asChild variant="outline" className="h-11">
          <a href={whatsappLink} target="_blank" rel="noreferrer">
            <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
          </a>
        </Button>
        <Button asChild variant="outline" className="h-11">
          <a href={mailLink}>
            <Mail className="mr-1.5 h-4 w-4" /> E-pos
          </a>
        </Button>
        {status === "draft" && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => markAsSent.mutate()}
            disabled={markAsSent.isPending}
          >
            <Send className="mr-1.5 h-4 w-4" /> Merk as gestuur
          </Button>
        )}
      </div>

      {invoice.notes && (
        <p className="rounded-2xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
          {invoice.notes}
        </p>
      )}

      {stillOwed > 0 && (
        <PaymentForm
          outstanding={stillOwed}
          accounts={accounts.data || []}
          onSubmit={(values) => recordPayment.mutateAsync(values)}
          saving={recordPayment.isPending}
        />
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Betalings</h2>
        {payments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-8 text-center text-sm text-muted-foreground">
            Nog geen betalings op hierdie faktuur nie.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <ul className="divide-y divide-border">
              {payments.map((payment) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {paymentMethodLabel(payment.method)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(payment.date)}
                      {payment.reference ? ` · ${payment.reference}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular text-primary">
                    + {formatCurrency(payment.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}