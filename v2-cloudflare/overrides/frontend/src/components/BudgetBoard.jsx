import { Fragment, useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { addUp, readAmount, writeBudget } from "@/lib/budget";

const has = (values) => Object.values(values || {}).some((value) => Number(value) > 0);
const shown = (value) => (Number(value) ? new Intl.NumberFormat("af-ZA", { maximumFractionDigits: 2, minimumFractionDigits: Number(value) % 1 ? 2 : 0 }).format(value) : "");

// What the person types stays as typed until they leave the field.
function Amount({ value, onChange, label }) {
  const [text, setText] = useState(null);
  return <input inputMode="decimal" autoComplete="off" aria-label={label} placeholder="0" value={text ?? shown(value)}
    onFocus={(event) => { setText(Number(value) ? String(value).replace(".", ",") : ""); const field = event.target; window.setTimeout(() => field.select(), 0); }}
    onChange={(event) => { setText(event.target.value); onChange(readAmount(event.target.value)); }} onBlur={() => setText(null)}
    onKeyDown={(event) => { if (event.key === "Enter") event.target.blur(); }} />;
}

function Gap({ type, b, a, L, on }) {
  const difference = Math.round((b - a) * 100) / 100;
  if (!on || (!b && !a)) return null;
  if (!difference) return <small className="gap ok">{L("Presies reg", "Exactly right")}</small>;
  const money = formatCurrency(Math.abs(difference));
  if (type === "out") return difference > 0 ? <small className="gap ok">{L(`${money} oor`, `${money} left`)}</small>
    : <small className="gap over">{b ? L(`${money} te veel`, `${money} too much`) : L("Nie beplan nie", "Not planned")}</small>;
  return difference > 0 ? <small className="gap">{L(`nog ${money}`, `${money} to go`)}</small> : <small className="gap ok">{L(`${money} meer`, `${money} more`)}</small>;
}

/* kind: "biz" or "home". actualOf(month,row) is given for the business, because the books already know it;
   without it the person types the real amount. suggest(month) may offer a first budget. */
export function BudgetBoard({ kind, businessId, loaded, groupsFor, actualOf, suggest, month, setMonth, months, soFar, thisMonth, yearText, monthName, L, leftText, intro, hintFor, footer }) {
  const [data, setData] = useState(loaded);
  const [state, setState] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(null);
  const [newRow, setNewRow] = useState(null);
  const latest = useRef(loaded), dirty = useRef(new Set()), timer = useRef(0), alive = useRef(true);
  const typed = !actualOf;

  const flush = async () => {
    window.clearTimeout(timer.current);
    const parts = [...dirty.current];
    if (!parts.length) return;
    dirty.current.clear();
    if (alive.current) setState("busy");
    let failed = false;
    await Promise.all(parts.map((part) => writeBudget(businessId, kind, part, part === "rows" ? { rows: latest.current.rows } : latest.current.months[part] || { b: {}, a: {} }).catch(() => { failed = true; dirty.current.add(part); })));
    if (alive.current) setState(failed ? "error" : dirty.current.size ? "busy" : "saved");
  };
  const flushNow = useRef(flush); flushNow.current = flush;
  const change = (parts, next) => {
    latest.current = next; setData(next); setState("busy");
    for (const part of parts) dirty.current.add(part);
    window.clearTimeout(timer.current); timer.current = window.setTimeout(() => flushNow.current(), 900);
  };
  useEffect(() => {
    alive.current = true;
    const warn = (event) => { if (dirty.current.size) { flushNow.current(); event.preventDefault(); } };
    const hide = () => { if (document.visibilityState === "hidden") flushNow.current(); };
    window.addEventListener("beforeunload", warn); document.addEventListener("visibilitychange", hide);
    return () => { alive.current = false; window.removeEventListener("beforeunload", warn); document.removeEventListener("visibilitychange", hide); flushNow.current(); };
  }, []);
  useEffect(() => { if (state !== "saved") return undefined; const hide = window.setTimeout(() => setState(""), 2500); return () => window.clearTimeout(hide); }, [state, data]);
  useEffect(() => { setNote(""); setAdding(null); setNewRow(null); }, [month]);

  const groups = groupsFor(data);
  const budgetOf = (key, row) => data.months[key]?.b?.[row] || 0;
  const realOf = actualOf || ((key, row) => data.months[key]?.a?.[row] || 0);
  const whole = month === "year";
  // The year only compares months that have a budget, or ten unplanned months would look like overspending.
  const withPlan = soFar.filter((key) => has(data.months[key]?.b));
  const compared = whole ? (withPlan.length ? withPlan : soFar) : [month];
  const anyPlan = whole ? withPlan.length > 0 : has(data.months[month]?.b);
  const sums = addUp(groups, compared, budgetOf, realOf);
  const perMonth = months.map((key) => ({ key, ...addUp(groups, [key], budgetOf, realOf) }));
  const year = addUp(groups, months, budgetOf, realOf);

  const put = (key, side, row, value) => {
    const old = latest.current.months[key] || { b: {}, a: {} }, values = { ...old[side] };
    if (value > 0) values[row] = value; else delete values[row];
    change([key], { ...latest.current, months: { ...latest.current.months, [key]: { ...old, [side]: values } } });
  };
  const putBudgets = (keys, b) => {
    const next = { ...latest.current.months };
    for (const key of keys) next[key] = { a: {}, ...next[key], b: { ...b } };
    change(keys, { ...latest.current, months: next });
  };
  const planned = !whole && has(data.months[month]?.b);
  const source = whole ? null : Object.keys(data.months).filter((key) => key < month && has(data.months[key].b)).sort().pop();
  const later = whole ? [] : months.filter((key) => key > month);
  const idea = !whole && !planned && suggest ? suggest(month) : null;
  const copyOn = () => {
    const other = later.filter((key) => has(latest.current.months[key]?.b));
    if (other.length && !window.confirm(L(`${other.length === 1 ? "1 maand het" : `${other.length} maande het`} reeds 'n begroting. Vervang dit met hierdie een?`, `${other.length === 1 ? "1 month already has" : `${other.length} months already have`} a budget. Replace it with this one?`))) return;
    putBudgets(later, latest.current.months[month].b);
    setNote(later.length === 1 ? L(`Klaar. ${monthName(later[0])} het nou dieselfde begroting.`, `Done. ${monthName(later[0])} now has the same budget.`) : L(`Klaar. ${monthName(later[0])} tot ${monthName(later[later.length - 1])} het nou dieselfde begroting.`, `Done. ${monthName(later[0])} to ${monthName(later[later.length - 1])} now have the same budget.`));
  };
  const addRow = (event, group) => {
    event.preventDefault();
    const name = newRow.name.trim();
    if (!name) return;
    const id = kind === "biz" ? name : `own_${Date.now().toString(36)}`;
    const taken = group.rows.some((row) => row.name.toLowerCase() === name.toLowerCase());
    if (!taken) change(["rows"], { ...latest.current, rows: [...latest.current.rows, { id, group: group.id, name }] });
    setNewRow(null);
  };
  const removeRow = (row) => {
    if (!window.confirm(L(`Haal "${row.name}" uit jou begroting? Dit val uit elke maand.`, `Take "${row.name}" out of your budget? It is removed from every month.`))) return;
    const touched = [], next = {};
    for (const [key, value] of Object.entries(latest.current.months)) {
      const drop = (side) => Object.fromEntries(Object.entries(value[side] || {}).filter(([name]) => name !== row.id));
      if (value.b?.[row.id] || value.a?.[row.id]) { touched.push(key); next[key] = { b: drop("b"), a: drop("a") }; } else next[key] = value;
    }
    change(["rows", ...touched], { ...latest.current, months: next, rows: latest.current.rows.filter((item) => item.id !== (row.ruleId || row.id)) });
  };

  const left = sums.left, plan = left.b;
  return <div className="budget" onBlur={() => { if (dirty.current.size) { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => flushNow.current(), 120); } }}>
    <p className="muted">{intro}</p>
    <div className="month-picker" role="group" aria-label={L("Kies 'n maand", "Choose a month")}>
      <button type="button" aria-pressed={whole} className={whole ? "active wide" : "wide"} onClick={() => setMonth("year")}>{yearText}</button>
      {months.map((key) => <button key={key} type="button" aria-pressed={month === key} title={monthName(key, true)} className={month === key ? "active" : ""} onClick={() => setMonth(key)}>{monthName(key, false, "short").replace(".", "")}</button>)}
    </div>

    <section className="profit-cards">
      <article className={left.a < 0 ? "profit-card loss" : "profit-card"}><small>{whole ? yearText : monthName(month, true)}</small><p>{left.a < 0 ? L("Kort", "Short") : leftText[0]}</p><strong>{formatCurrency(Math.abs(left.a))}</strong><span>{formatCurrency(sums.in.a)} {L("in", "in")} · {formatCurrency(sums.out.a)} {L("uit", "out")}</span></article>
      <article className="profit-card second"><small>{L("Jou plan", "Your plan")}</small><p>{plan < 0 ? L("Kort", "Short") : leftText[1]}</p><strong>{formatCurrency(Math.abs(plan))}</strong><span>{formatCurrency(sums.in.b)} {L("in", "in")} · {formatCurrency(sums.out.b)} {L("uit", "out")}</span></article>
    </section>

    {!whole && planned && plan < 0 && <p className="check-note">{L(`Jou plan is ${formatCurrency(-plan)} meer as wat inkom. Maak iets kleiner.`, `Your plan is ${formatCurrency(-plan)} more than what comes in. Make something smaller.`)}</p>}
    {kind === "home" && !whole && planned && plan > 0 && <p className="budget-tip">{L(`Gee elke rand 'n doel: jy het nog ${formatCurrency(plan)} om te beplan.`, `Give every rand a purpose: you still have ${formatCurrency(plan)} to plan.`)}</p>}
    {!whole && !planned && (source || idea) && <div className="budget-start"><strong>{L(`Begin vinnig met ${monthName(month)}`, `A quick start for ${monthName(month)}`)}</strong><div className="form-actions">
      {source && <button type="button" className="primary-button" onClick={() => putBudgets([month], latest.current.months[source].b)}>{L(`Gebruik ${monthName(source, true)} se begroting`, `Use the budget of ${monthName(source, true)}`)}</button>}
      {idea && <button type="button" className={source ? "secondary-button" : "primary-button"} onClick={() => { putBudgets([month], idea); setNote(L("Dit is jou gemiddeld van die vorige maande. Verander wat jy wil.", "This is your average of the previous months. Change what you like.")); }}>{L("Stel vir my 'n begroting voor", "Suggest a budget for me")}</button>}
    </div></div>}
    {whole && !withPlan.length && <p className="budget-tip">{L("Jy het nog nie 'n begroting vir hierdie jaar nie. Kies 'n maand en begin daar.", "You do not have a budget for this year yet. Choose a month and start there.")}</p>}
    {whole && withPlan.length > 0 && withPlan.length < soFar.length && <p className="budget-tip">{L("Ons vergelyk net die maande waarvoor jy 'n begroting het:", "We compare only the months you have a budget for:")} {withPlan.map((key) => monthName(key)).join(", ")}.</p>}
    {note && <p className="notice" role="status">{note}</p>}

    {groups.map((group) => <section key={group.id} className="panel budget-group">
      <div className="budget-row budget-head"><h2>{group.title}</h2><span>{L("Begroot", "Budget")}</span><span>{L("Werklik", "Actual")}</span></div>
      {group.rows.map((row) => {
        const line = sums.rows[`${group.id}:${row.id}`], hint = !whole && hintFor?.(row.id, month);
        return <Fragment key={row.id}><div className="budget-row"><div className="budget-name"><span>{row.name}</span><Gap type={group.type} {...line} on={anyPlan} L={L} /></div>
          {whole ? <b>{formatCurrency(line.b)}</b> : <Amount value={budgetOf(month, row.id)} label={`${row.name}: ${L("begroot", "budget")}`} onChange={(value) => put(month, "b", row.id, value)} />}
          {whole || !typed ? <b>{formatCurrency(line.a)}</b> : <Amount value={realOf(month, row.id)} label={`${row.name}: ${L("werklik", "actual")}`} onChange={(value) => put(month, "a", row.id, value)} />}
          {!whole && ((typed && line.a > 0) || row.own) && <div className="budget-tools">
            {row.own && <button type="button" className="text-button" aria-label={`${L("Haal uit", "Remove")}: ${row.name}`} onClick={() => removeRow(row)}><Trash2 size={14} aria-hidden="true" />{L("Haal uit", "Remove")}</button>}
            {typed && line.a > 0 && <button type="button" className="text-button" onClick={() => setAdding(adding?.row === row.id ? null : { row: row.id, text: "" })}><Plus size={14} aria-hidden="true" />{L("Tel nog by", "Add more")}</button>}
          </div>}
        </div>
        {adding?.row === row.id && !whole && <form className="budget-add" onSubmit={(event) => { event.preventDefault(); const extra = readAmount(adding.text); if (extra > 0) put(month, "a", row.id, Math.round((realOf(month, row.id) + extra) * 100) / 100); setAdding(null); }}>
          <label>{L("Hoeveel het jy nou betaal?", "How much did you pay now?")}<input autoFocus inputMode="decimal" value={adding.text} onChange={(event) => setAdding({ ...adding, text: event.target.value })} /></label><button className="primary-button">{L("Tel by", "Add")}</button></form>}
        {hint > 0 && hint !== line.a && <p className="budget-hint">{L(`In Transaksies: ${formatCurrency(hint)}.`, `In Transactions: ${formatCurrency(hint)}.`)} <button type="button" className="text-button" onClick={() => put(month, "a", row.id, hint)}>{L("Gebruik dit", "Use this")}</button></p>}
        </Fragment>;
      })}
      {!whole && (newRow?.group === group.id
        ? <form className="budget-add" onSubmit={(event) => addRow(event, group)}><label>{L("Naam van die reël", "Name of the line")}<input autoFocus maxLength={60} value={newRow.name} onChange={(event) => setNewRow({ ...newRow, name: event.target.value })} /></label><button className="primary-button">{L("Voeg by", "Add line")}</button></form>
        : <button type="button" className="text-button budget-new" onClick={() => setNewRow({ group: group.id, name: "" })}><Plus size={15} aria-hidden="true" />{L("Nog 'n reël", "Another line")}</button>)}
      <div className="budget-row budget-total"><div className="budget-name"><span>{group.total}</span><Gap type={group.type} {...sums.groups[group.id]} on={anyPlan} L={L} /></div><b>{formatCurrency(sums.groups[group.id].b)}</b><b>{formatCurrency(sums.groups[group.id].a)}</b></div>
    </section>)}

    {planned && later.length > 0 && <div className="form-actions"><button type="button" className="secondary-button budget-copy" onClick={copyOn}>{L("Gebruik hierdie begroting vir die res van die jaar", "Use this budget for the rest of the year")}</button></div>}
    {!whole && footer?.(month)}

    <section className="panel budget-year"><h2>{L("Maand vir maand", "Month by month")}</h2><p className="muted">{L("Wat elke maand oorbly. Druk op 'n maand om dit oop te maak.", "What is left each month. Press a month to open it.")}</p>
      <div className="table-wrap"><table><thead><tr><th>{L("Maand", "Month")}</th>{groups.map((group) => <th key={group.id} className="wide-only">{group.short || group.title}</th>)}<th>{L("Jou plan", "Your plan")}</th><th>{L("Oorgebly", "Left over")}</th></tr></thead>
        <tbody>{perMonth.map((row) => <tr key={row.key} className={row.key === month ? "picked" : ""}><td><button type="button" className="text-button" onClick={() => { setMonth(row.key); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{monthName(row.key)}</button></td>{groups.map((group) => <td key={group.id} className="wide-only">{formatCurrency(row.groups[group.id].a)}</td>)}<td>{has(data.months[row.key]?.b) ? formatCurrency(row.left.b) : "–"}</td><td className={row.left.a < 0 ? "minus" : ""}>{row.key > thisMonth && !row.in.a && !row.out.a ? "–" : formatCurrency(row.left.a)}</td></tr>)}</tbody>
        <tfoot><tr><th>{L("Jaartotaal", "Year total")}</th>{groups.map((group) => <td key={group.id} className="wide-only">{formatCurrency(year.groups[group.id].a)}</td>)}<td>{formatCurrency(year.left.b)}</td><td className={year.left.a < 0 ? "minus" : ""}>{formatCurrency(year.left.a)}</td></tr></tfoot></table></div>
    </section>

    {state && <p className={`budget-saved ${state}`} role="status">{state === "busy" ? L("Stoor…", "Saving…") : state === "saved" ? L("Gestoor", "Saved") : <>{L("Kon nie stoor nie.", "Could not save.")} <button type="button" className="text-button" onClick={flush}>{L("Probeer weer", "Try again")}</button></>}</p>}
  </div>;
}
