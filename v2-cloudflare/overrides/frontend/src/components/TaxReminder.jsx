import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useBusinesses } from "@/lib/BusinessContext";
import { SarsReady } from "@/components/SarsReady";
import { deadlines, todayIso } from "@/lib/tax";

const KEY = "bizSnapshotV2.taxReminders";
const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export function longDate(value, language) {
  return new Intl.DateTimeFormat(language === "en" ? "en-ZA" : "af-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}
export function deadlineText(item, language) {
  const en = language === "en";
  return {
    itr12: en
      ? [`${item.year} annual tax return (ITR12)`, "Last day for provisional taxpayers to submit on eFiling."]
      : [`Jaarlikse belastingopgawe ${item.year} (ITR12)`, "Laaste dag vir voorlopige belastingbetalers om op eFiling in te dien."],
    first: en
      ? [`First provisional payment for ${item.year} (IRP6)`, "Submit your IRP6 on eFiling and pay SARS by this day."]
      : [`Eerste voorlopige betaling vir ${item.year} (IRP6)`, "Dien jou IRP6 op eFiling in en betaal SARS teen hierdie dag."],
    second: en
      ? [`Second provisional payment for ${item.year} (IRP6)`, "Submit your IRP6 on eFiling and pay SARS by this day."]
      : [`Tweede voorlopige betaling vir ${item.year} (IRP6)`, "Dien jou IRP6 op eFiling in en betaal SARS teen hierdie dag."],
    third: en
      ? [`Voluntary top-up payment for ${item.year}`, "Optional: pay in what you are still short to limit interest."]
      : [`Vrywillige derde betaling vir ${item.year}`, "Opsioneel: betaal in wat jy nog kort om rente te beperk."],
  }[item.type];
}
export function countdown(days, language) {
  const en = language === "en";
  if (days < 0) return en ? "This date has passed" : "Hierdie datum is verby";
  if (days === 0) return en ? "Today is the last day" : "Vandag is die laaste dag";
  if (days === 1) return en ? "1 day left" : "Nog 1 dag";
  return en ? `${days} days left` : `Nog ${days} dae`;
}

export function TaxReminder() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const { activeBusiness } = useBusinesses();
  const navigate = useNavigate();
  const [, redraw] = useState(0);
  const en = language === "en";
  const person = (user?.email || "").toLowerCase();
  if (!person) return null;

  const today = todayIso();
  const mine = readAll()[person] || {};
  const item = deadlines(today).find(({ id, daysLeft, lead, grace }) => daysLeft <= lead && daysLeft >= -grace && mine[id] !== "done" && !(mine[id] && mine[id] > today));
  if (!item) return null;

  const remember = (value) => {
    const all = readAll();
    all[person] = { ...all[person], [item.id]: value };
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* Storage is full or blocked; the reminder will simply show again. */ }
    redraw((n) => n + 1);
  };
  const snooze = () => {
    const next = new Date();
    next.setDate(next.getDate() + (item.daysLeft > 7 ? 7 : 1));
    remember(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`);
  };
  const [title, body] = deadlineText(item, language);

  return (
    <div className="tax-reminder-backdrop">
      <div className="tax-reminder" role="dialog" aria-modal="true" aria-labelledby="tax-reminder-title">
        <p className="eyebrow"><CalendarClock size={16} /> {en ? "TAX SEASON" : "BELASTINGSEISOEN"}</p>
        <h2 id="tax-reminder-title">{title}</h2>
        <p className="tax-reminder-date"><strong>{longDate(item.date, language)}</strong><span>{countdown(item.daysLeft, language)}</span></p>
        <p>{item.daysLeft < 0 ? (en ? "If you have not done this yet, do it as soon as possible. Penalties and interest may apply." : "As jy dit nog nie gedoen het nie, doen dit so gou moontlik. Boetes en rente kan geld.") : body}</p>
        {activeBusiness && item.daysLeft >= 0 && (item.type === "first" || item.type === "second") && <SarsReady business={activeBusiness} today={today} quiet />}
        <div className="tax-reminder-actions">
          <button className="primary-button" type="button" autoFocus onClick={() => { snooze(); navigate({ to: "/sars", search: { year: item.year } }); }}>{en ? "Show my figures" : "Wys my syfers"}</button>
          <button className="secondary-button" type="button" onClick={snooze}>{en ? "Remind me later" : "Herinner my later"}</button>
          <button className="text-button" type="button" onClick={() => remember("done")}>{en ? "I have done this" : "Ek het dit klaar gedoen"}</button>
        </div>
      </div>
    </div>
  );
}
