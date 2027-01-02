import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { taxYearOf, taxYearRange, todayIso } from "@/lib/tax";

// One financial year for the whole app (1 March to the end of February), named after the year it ends in.
// It starts on the current year every time the app opens, so nobody is left in an old year by accident.
const YearContext = createContext(null);
const YEAR_PAGES = ["/", "/transaksies", "/verslae", "/begroting", "/sars", "/tiende"];

export function YearProvider({ children }) {
  const { activeBusiness } = useBusinesses();
  const id = activeBusiness?.id;
  const current = taxYearOf(todayIso());
  const [year, setYear] = useState(current);
  const all = useQuery({ queryKey: ["transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const years = useMemo(() => {
    const list = new Set([current - 1, ...Array.from({ length: 10 }, (_, i) => current + i), year]);
    for (const tx of all.data || []) if (/^\d{4}-\d{2}-\d{2}/.test(String(tx.date))) { const value = taxYearOf(String(tx.date).slice(0, 10)); if (value >= 2000 && value <= current + 9) list.add(value); }
    return [...list].sort((a, b) => a - b);
  }, [all.data, current, year]);
  // Another business starts on the current year again; the first load keeps a year asked for in the link.
  const previous = useRef(id);
  useEffect(() => { if (previous.current && id && previous.current !== id) setYear(current); if (id) previous.current = id; }, [id, current]);
  const value = useMemo(() => ({ year, setYear, years, current }), [year, years, current]);
  return <YearContext.Provider value={value}>{children}</YearContext.Provider>;
}
export function useYear() {
  const context = useContext(YearContext);
  if (!context) throw new Error("useYear must be used within <YearProvider>");
  return context;
}

export function YearBar() {
  const { year, setYear, years, current } = useYear();
  const { language } = useLanguage();
  const { activeBusiness } = useBusinesses();
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (!activeBusiness || !YEAR_PAGES.includes(path.replace(/(.)\/$/, "$1"))) return null;
  const en = language === "en";
  const show = (value) => new Intl.DateTimeFormat(en ? "en-ZA" : "af-ZA", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`));
  const { from, to } = taxYearRange(year);
  return <div className={year === current ? "year-bar" : "year-bar other"}>
    <label>{en ? "Year I am working on" : "Jaar waarmee ek werk"}<select value={year} onChange={(event) => setYear(Number(event.target.value))}>{years.map((item) => <option key={item} value={item}>{item}{item === current ? (en ? " (now)" : " (nou)") : ""}</option>)}</select></label>
    <span>{show(from)} {en ? "to" : "tot"} {show(to)}</span>
    {year !== current && <button type="button" className="text-button" onClick={() => setYear(current)}>{en ? `Back to ${current}` : `Terug na ${current}`}</button>}
  </div>;
}
