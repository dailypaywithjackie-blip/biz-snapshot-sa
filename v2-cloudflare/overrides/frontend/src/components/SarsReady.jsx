import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { potTotals } from "@/lib/reserve";
import { nextPayment } from "@/lib/taxEstimate";
import { TAX_TABLES, taxYearOf } from "@/lib/tax";
import { longDate } from "@/components/TaxReminder";

// "Do you have enough for SARS?" - used in the savings pot and in the Tax Season reminder.
export function SarsReady({ business, today, onOpenTax, quiet = false }) {
  const { language } = useLanguage();
  const L = (af, en) => (language === "en" ? en : af);
  const id = business.id, year = taxYearOf(today);
  const transactions = useQuery({ queryKey: ["transactions", id], queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const reserves = useQuery({ queryKey: ["reserve-payments", id, "sars"], queryFn: () => base44.entities.ReservePayment.filterAll({ business_id: id, reserve_type: "sars" }, "-date") });
  const saved = useQuery({ queryKey: ["tax-profile", id, year], queryFn: async () => (await base44.entities.AppSetting.filter({ business_id: id, setting_key: `tax_profile_${year}` }))[0] || null });
  if (!TAX_TABLES[year] || (business.currency && business.currency !== "ZAR")) return null;
  if (!transactions.data || !reserves.data || saved.isLoading || saved.error) return null;
  const link = onOpenTax ? <button type="button" className="text-button" onClick={onOpenTax}>{L("My belasting", "My tax")}</button> : <strong>{L("My belasting", "My tax")}</strong>;
  let form = null;
  try { form = saved.data ? JSON.parse(saved.data.setting_value) : null; } catch { form = null; }
  if (!form) return quiet ? null : <section className="sars-ready unknown"><h2>{L("Het jy genoeg vir SARS?", "Do you have enough for SARS?")}</h2><p>{L("Vul jou besonderhede een keer in en stoor dit by", "Enter and save your details once under")} {link}. {L("Dan wys die app wat jou volgende betaling omtrent is en of jou potjie dit dek.", "Then the app shows roughly what your next payment is and whether your pot covers it.")}</p></section>;
  const next = nextPayment({ form: { age: "under65", medicalMonths: 12, ...form }, today, transactions: transactions.data, balance: potTotals(reserves.data, 0).balance });
  if (!next) return null;
  const ok = next.short < 0.01;
  return <section className={ok ? "sars-ready ok" : "sars-ready"}>
    <h2>{next.due < 0.01 ? L("Geen SARS-betaling word nou verwag nie", "No SARS payment expected right now") : ok ? L("Jy het genoeg vir SARS", "You have enough for SARS") : L("Jy het nog nie genoeg vir SARS nie", "You do not have enough for SARS yet")}</h2>
    <p>{L("Volgende betaling", "Next payment")}: <strong>{longDate(next.date, language)}</strong></p>
    <dl><div><dt>{L("Omtrent verskuldig", "Estimated payment")}</dt><dd>{formatCurrency(next.due)}</dd></div><div><dt>{L("In jou potjie", "In your pot")}</dt><dd>{formatCurrency(next.balance)}</dd></div>{!ok && <div><dt>{L("Nog kort", "Still short")}</dt><dd>{formatCurrency(next.short)}</dd></div>}</dl>
    {!ok && <p>{next.months > 1 ? L(`Sit omtrent ${formatCurrency(next.perMonth)} per maand weg vir die volgende ${next.months} maande.`, `Set aside about ${formatCurrency(next.perMonth)} a month for the next ${next.months} months.`) : L("Probeer dit voor die betaaldatum in jou potjie kry.", "Try to get this into your pot before the payment date.")}</p>}
    {next.askFirst && <p>{L("Het jy in Augustus reeds betaal? Vul dit in by", "Did you already pay in August? Enter it under")} {link}, {L("anders is hierdie bedrag te hoog.", "otherwise this amount is too high.")}</p>}
    {!quiet && <small>{L("Dit is 'n raming wat verander soos jy inkomste en uitgawes aanteken.", "This is an estimate that changes as you record income and expenses.")}</small>}
  </section>;
}
