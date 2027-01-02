import { useEffect, useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { BudgetBoard } from "@/components/BudgetBoard";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useYear } from "@/lib/YearContext";
import { HOME_GROUPS, readBudget } from "@/lib/budget";
import { formatCurrency } from "@/lib/format";
import { SALARY } from "@/lib/incomeKind";
import { transactionParts } from "@/lib/splitTransactions";
import { categoryName, FEES, statement, yearMonths } from "@/lib/statement";
import { todayIso } from "@/lib/tax";
import { canonicalCategory, EXPENSE, INCOME } from "@/lib/words";

export function BudgetPage() {
  const { activeBusiness } = useBusinesses();
  const { language } = useLanguage();
  const { year, current } = useYear();
  const en = language === "en";
  const L = (af, english) => (en ? english : af);
  const id = activeBusiness?.id;
  const hash = useRouterState({ select: (state) => state.location.hash });
  const [view, setView] = useState(hash === "huis" ? "home" : "biz");
  useEffect(() => { if (hash === "huis") setView("home"); }, [hash]);
  const thisMonth = todayIso().slice(0, 7);
  const months = useMemo(() => yearMonths(year), [year]);
  const [month, setMonth] = useState(months.includes(thisMonth) ? thisMonth : months[0]);
  useEffect(() => { setMonth((old) => (old === "year" || months.includes(old) ? old : months.includes(thisMonth) ? thisMonth : months[0])); }, [months, thisMonth]);

  const transactionsQ = useQuery({ queryKey: ["transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const transactions = transactionsQ.data || [];
  // Always read fresh, so a budget changed on another device is never overwritten with an old copy.
  const budgetQ = useQuery({ queryKey: ["budget", view, id], enabled: Boolean(id), queryFn: () => readBudget(id, view), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false });

  const books = useMemo(() => {
    const map = new Map();
    for (const key of new Set(transactions.map((tx) => String(tx.date).slice(0, 7)))) {
      const data = statement(transactions, [key]), values = {};
      for (const row of data.in) values[`in:${row.key}`] = row.amount;
      for (const row of data.out) values[`out:${row.key}`] = row.amount;
      map.set(key, values);
    }
    return map;
  }, [transactionsQ.data]);

  if (!activeBusiness) return <main className="page-wrap"><h1>{L("Begroting", "Budget")}</h1><p>{L("Skep eers 'n besigheid.", "Create a business first.")}</p></main>;

  const monthName = (key, withYear, style = "long") => `${new Intl.DateTimeFormat(en ? "en-ZA" : "af-ZA", { month: style }).format(new Date(`${key}-01T00:00:00`))}${withYear ? ` ${key.slice(0, 4)}` : ""}`;
  const soFar = months.filter((key) => key <= thisMonth);
  const shared = { businessId: id, loaded: budgetQ.data, month, setMonth, months, soFar: soFar.length ? soFar : months, thisMonth, monthName, L, yearText: year === current ? L("Jaar tot nou", "Year so far") : L("Hele jaar", "Whole year") };

  // Business: the real figures come from the books. Lines are the app's own categories plus any that were used or added.
  const businessGroups = (data) => {
    const line = (side, standard) => {
      const keys = new Set(standard.map((name) => `${side}:${name}`));
      for (const key of months) for (const name of [...Object.keys(books.get(key) || {}), ...Object.keys(data.months[key]?.b || {})]) if (name.startsWith(`${side}:`)) keys.add(name);
      const own = new Set(data.rows.filter((row) => row.group === side).map((row) => `${side}:${canonicalCategory(row.name)}`));
      const used = new Set(months.flatMap((key) => Object.keys(books.get(key) || {})));
      return [...new Set([...keys, ...own])].map((key) => {
        const name = key.slice(side.length + 1), mine = data.rows.find((row) => row.group === side && canonicalCategory(row.name) === name);
        return { id: key, name: name === FEES ? L("Fooie afgetrek (bv. PayPal)", "Fees deducted (e.g. PayPal)") : categoryName(name, en), own: Boolean(mine) && !used.has(key) && !standard.includes(name), ...(mine ? { ruleId: mine.id } : {}) };
      });
    };
    return [
      { id: "in", type: "in", short: L("In", "In"), title: L("Wat ek wil verdien", "What I want to earn"), total: L("Totaal inkomste", "Total income"), rows: line("in", INCOME) },
      { id: "out", type: "out", short: L("Uit", "Out"), title: L("Wat ek wil spandeer", "What I want to spend"), total: L("Totaal uitgawes", "Total expenses"), rows: line("out", EXPENSE) },
    ];
  };
  // The average of up to three finished months before this one, rounded to R10.
  const suggest = (key) => {
    const before = [...books.keys()].filter((name) => name < key && name < thisMonth && Object.keys(books.get(name)).length).sort().slice(-3);
    if (!before.length) return null;
    const sum = {};
    for (const name of before) for (const [row, value] of Object.entries(books.get(name))) sum[row] = (sum[row] || 0) + value;
    const idea = Object.fromEntries(Object.entries(sum).map(([row, value]) => [row, Math.round(value / before.length / 10) * 10]).filter(([, value]) => value > 0));
    return Object.keys(idea).length ? idea : null;
  };
  const homeGroups = (data) => HOME_GROUPS.map((group) => ({ id: group.id, type: group.type, title: L(...group.title), total: L(...group.total), rows: [...group.rows.map(([row, af, english]) => ({ id: row, name: L(af, english) })), ...data.rows.filter((row) => row.group === group.id).map((row) => ({ ...row, own: true }))] }));

  const personal = (key, direction, wanted) => transactions.filter((tx) => tx.direction === direction && String(tx.date).startsWith(key)).flatMap(transactionParts).filter((part) => part.classification === "personal" && wanted(part)).reduce((sum, part) => Math.round((sum + part.amount) * 100) / 100, 0);
  const homeFooter = (key) => {
    const spent = personal(key, "out", () => true);
    return spent > 0 && <p className="salary-note">{L(`Jy het hierdie maand ${formatCurrency(spent)} se persoonlike uitgawes by Transaksies aangeteken. Tel dit hierbo by die regte reël in, een keer.`, `You recorded ${formatCurrency(spent)} of personal expenses under Transactions this month. Add it to the right line above, once.`)}</p>;
  };

  const tabs = [["biz", L("My besigheid", "My business")], ["home", L("My huis", "My household")]];
  const loading = budgetQ.isLoading || transactionsQ.isLoading, error = budgetQ.error || transactionsQ.error;
  return <main className="page-wrap">
    <header className="page-heading"><div><p className="eyebrow">{L("MY GELDPLAN", "MY MONEY PLAN")}</p><h1>{L("Begroting", "Budget")}</h1><p className="muted">{L("Besluit vooraf waarheen jou geld gaan, en kyk of jy by jou plan hou.", "Decide beforehand where your money goes, and see whether you keep to your plan.")}</p></div></header>
    <div className="tax-tabs" role="tablist">{tabs.map(([key, text]) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "active" : ""} onClick={() => setView(key)}>{text}</button>)}</div>
    {loading ? <p className="loading-card">{L("Laai jou begroting…", "Loading your budget…")}</p> : error ? <p className="error-note">{error.message}</p>
      : view === "biz" ? <BudgetBoard key={`biz-${id}`} kind="biz" {...shared} groupsFor={businessGroups} actualOf={(key, row) => books.get(key)?.[row] || 0} suggest={suggest} leftText={[L("Wins", "Profit"), L("Wins", "Profit")]}
        intro={<>{L("Tik net wat jy beplan. Die werklike bedrae kom vanself uit jou", "Type only what you plan. The actual amounts come by themselves from your")} <Link className="text-button" to="/transaksies">{L("Transaksies", "Transactions")}</Link>.</>} />
      : <BudgetBoard key={`home-${id}`} kind="home" {...shared} groupsFor={homeGroups} leftText={[L("Geld wat oorbly", "Money left over"), L("Geld wat oorbly", "Money left over")]}
        hintFor={(row, key) => (row === "salary" ? personal(key, "in", (part) => canonicalCategory(part.category) === SALARY) : 0)} footer={homeFooter}
        intro={L("Jou huis se geld staan apart. Dit tel nie by jou besigheid se wins of belasting nie. Tik wat jy beplan, en later wat jy regtig betaal het.", "Your household money is kept apart. It does not count in your business profit or tax. Type what you plan, and later what you really paid.")} />}
  </main>;
}
