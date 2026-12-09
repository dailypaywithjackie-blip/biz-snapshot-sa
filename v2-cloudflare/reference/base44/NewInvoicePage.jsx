import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import InvoiceLineItems from "@/components/InvoiceLineItems";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useCustomers, useInvoices } from "@/hooks/useInvoices";
import { PAYMENT_METHODS, addDaysISO, invoiceTotals, nextInvoiceNumber } from "@/lib/invoices";
import { formatCurrency, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/fakture/nuut")({
  ssr: false,
  component: NewInvoicePage,
});

function NewInvoicePage() {
  const { activeBusiness, isLoading } = useBusinesses();
  const businessIds = activeBusiness ? [activeBusiness.id] : [];
  const customers = useCustomers(businessIds);
  const invoices = useInvoices(businessIds);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [customerId, setCustomerId] = useState("");
  const [issueDate, setIssueDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 30));
  const [items, setItems] = useState([{ description: "", quantity: 1, unit_price: "" }]);
  const [vatRate, setVatRate] = useState("0");
  const [methods, setMethods] = useState(["eft"]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const customerList = customers.data || [];
  const customer = customerList.find((item) => item.id === customerId) || customerList[0] || null;
  const totals = invoiceTotals(items, vatRate);

  const saveInvoice = useMutation({
    mutationFn: async (status) => {
      if (!customer) throw new Error("Kies eers 'n klant.");
      const cleanItems = items
        .filter((item) => item.description.trim() || Number(item.unit_price) > 0)
        .map((item) => ({
          description: item.description.trim() || "Item",
          quantity: Number(item.quantity) || 0,
          unit_price: Number(item.unit_price) || 0,
        }));

      if (cleanItems.length === 0 || totals.total <= 0) throw new Error("Voeg ten minste een item met 'n prys by.");

      const invoice = await base44.entities.Invoice.create({
        business_id: activeBusiness.id,
        customer_id: customer.id,
        customer_name: customer.name,
        number: nextInvoiceNumber(invoices.data || []),
        issue_date: issueDate,
        due_date: dueDate,
        status,
        items: cleanItems,
        vat_rate: Number(vatRate) || 0,
        subtotal: totals.subtotal,
        vat_amount: totals.vat_amount,
        total: totals.total,
        amount_paid: 0,
        payment_methods: methods,
        notes: notes.trim(),
      });
      return invoice;
    },
    onSuccess: async (invoice) => {
      await queryClient.invalidateQueries();
      toast.success("Faktuur gestoor");
      navigate({ to: "/fakture/$invoiceId", params: { invoiceId: invoice.id } });
    },
    onError: (mutationError) => setError(mutationError.message || "Kon nie die faktuur stoor nie."),
  });

  const toggleMethod = (value) =>
    setMethods((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );

  if (isLoading || !activeBusiness) {
    return <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />;
  }

  if (customerList.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
          Nuwe faktuur
        </h1>
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
          <p className="font-medium text-foreground">Voeg eers 'n klant by.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            'n Faktuur word altyd vir iemand gemaak.
          </p>
          <Button asChild className="mt-4">
            <Link to="/klante">Gaan na klante</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary/70">Nuwe faktuur</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground">
          Maak 'n faktuur
        </h1>
      </header>

      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <div className="space-y-2">
          <Label htmlFor="invoice-customer">Vir wie is die faktuur?</Label>
          <select
            id="invoice-customer"
            value={customer?.id || ""}
            onChange={(event) => setCustomerId(event.target.value)}
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {customerList.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="invoice-issue">Datum</Label>
            <Input
              id="invoice-issue"
              type="date"
              value={issueDate}
              onChange={(event) => setIssueDate(event.target.value)}
              className="h-12"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invoice-due">Betaal voor</Label>
            <Input
              id="invoice-due"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className="h-12"
            />
          </div>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Wat staan op die faktuur?</h2>
        <InvoiceLineItems items={items} onChange={setItems} />
      </section>

      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <div className="space-y-2">
          <Label htmlFor="invoice-vat">BTW persentasie</Label>
          <Input
            id="invoice-vat"
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={vatRate}
            onChange={(event) => setVatRate(event.target.value)}
            className="h-11 tabular"
          />
          <p className="text-xs text-muted-foreground">Los dit op 0 as jy nie BTW vra nie.</p>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium text-foreground">Hoe kan die klant betaal?</span>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.filter((method) => method.value !== "other").map((method) => (
              <button
                key={method.value}
                type="button"
                onClick={() => toggleMethod(method.value)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                  methods.includes(method.value)
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {method.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="invoice-notes">Notas (opsioneel)</Label>
          <Input
            id="invoice-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Bv. bankbesonderhede of dankie-boodskap"
            className="h-11"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Subtotaal</span>
          <span className="tabular">{formatCurrency(totals.subtotal)}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-sm text-muted-foreground">
          <span>BTW</span>
          <span className="tabular">{formatCurrency(totals.vat_amount)}</span>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
          <span className="font-medium text-foreground">Totaal</span>
          <span className="font-display text-2xl font-semibold tabular text-foreground">
            {formatCurrency(totals.total)}
          </span>
        </div>
      </div>

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <Button
          type="button"
          onClick={() => {
            setError("");
            saveInvoice.mutate("unpaid");
          }}
          disabled={saveInvoice.isPending}
          className="h-12 text-base font-semibold"
        >
          {saveInvoice.isPending ? "Besig om te stoor..." : "Stoor faktuur"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setError("");
            saveInvoice.mutate("draft");
          }}
          disabled={saveInvoice.isPending}
          className="h-12 text-base font-semibold"
        >
          Stoor as konsep
        </Button>
      </div>
    </div>
  );
}