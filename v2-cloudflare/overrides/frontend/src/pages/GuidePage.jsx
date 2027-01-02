import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { GUIDE } from "@/lib/guide";

// Only the addresses are in the app. A picture is downloaded when its topic is opened.
const pictures = import.meta.glob("../guide/*/*.webp", { eager: true, query: "?url", import: "default" });

function Text({ children }) {
  return String(children).split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

export function GuidePage() {
  const { language } = useLanguage();
  const lang = language === "en" ? 1 : 0;
  const L = (af, en) => (lang ? en : af);
  const { activeBusiness } = useBusinesses();
  const businessId = activeBusiness?.id;
  const hash = useRouterState({ select: (state) => state.location.hash });
  const [open, setOpen] = useState(hash || "");
  const show = (id) => {
    setOpen(id);
    window.setTimeout(() => document.getElementById(`gids-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  useEffect(() => { if (hash) show(hash); }, [hash]);

  // Ticks follow what is really in the books, so nobody has to keep a list.
  const started = useQuery({
    queryKey: ["guide-progress", businessId], enabled: Boolean(businessId),
    queryFn: async () => {
      const all = await base44.entities.Transaction.filterAll({ business_id: businessId });
      return { in: all.some((x) => x.direction === "in"), out: all.some((x) => x.direction === "out") };
    },
  });
  const done = started.data || {};
  const steps = [
    { id: "", done: Boolean(businessId), text: L("Jou besigheid is geskep", "Your business is set up") },
    { id: "geld-in", done: done.in, text: L("Teken jou eerste geld in aan", "Record your first money in") },
    { id: "geld-uit", done: done.out, text: L("Teken jou eerste geld uit aan", "Record your first money out") },
    { id: "wins", done: Boolean(done.in && done.out), text: L("Kyk wat oorbly", "See what is left") },
  ];
  const next = started.isSuccess ? steps.findIndex((step) => !step.done) : -1;

  return <main className="page-wrap guide">
    <header className="page-heading"><div><p className="eyebrow">{L("LEER DIE APP KEN", "GET TO KNOW THE APP")}</p><h1>{L("Hoe werk dit?", "How it works")}</h1><p className="muted">{L("Kies waarmee jy hulp soek. Elke nommer op die prent wys wat om te druk of te tik.", "Choose what you need help with. Each number on the picture shows what to press or type.")}</p></div></header>

    <section className="panel guide-start">
      <h2>{L("Jou eerste 10 minute", "Your first 10 minutes")}</h2>
      <ol>{steps.map((step, i) => <li key={i} className={step.done ? "done" : i === next ? "next" : ""}>
        <span className="guide-tick">{step.done ? <Check size={16} aria-label={L("Klaar", "Done")} /> : i + 1}</span>
        {step.id ? <button type="button" onClick={() => show(step.id)}>{step.text}<ChevronRight size={17} aria-hidden="true" /></button> : <span>{step.text}</span>}
      </li>)}</ol>
      <p className="muted">{L("Het jy al syfers in Excel of by die bank?", "Already have figures in Excel or at the bank?")} <button type="button" className="text-button" onClick={() => show("spreadsheet")}>{L("Bring dit in", "Bring them in")}</button></p>
    </section>

    {GUIDE.map((group) => <section key={group.id} className="guide-group">
      <h2>{group.title[lang]}</h2>
      {(group.topics || []).filter((topic) => !topic.pdf).map((topic) => <article key={topic.id} id={`gids-${topic.id}`} className={open === topic.id ? "guide-topic open" : "guide-topic"}>
        <button type="button" className="guide-head" aria-expanded={open === topic.id} onClick={() => (open === topic.id ? setOpen("") : show(topic.id))}>{topic.title[lang]}<ChevronRight size={19} aria-hidden="true" /></button>
        {open === topic.id && <div className="guide-body">
          <p><Text>{topic.intro[lang]}</Text></p>
          {topic.parts.map((part, number) => <div className="guide-part" key={part.img}>
            {topic.parts.length > 1 && <p className="guide-count">{L("Prent", "Picture")} {number + 1}</p>}
            {part.lead && <p className="guide-lead"><Text>{part.lead[lang]}</Text></p>}
            <img src={pictures[`../guide/${lang ? "en" : "af"}/${part.img}.webp`]} alt="" loading="lazy" />
            {part.steps.length > 0 && <ol className="guide-steps">{part.steps.map((step, i) => <li key={i}><span>{i + 1}</span><p><Text>{step[lang]}</Text></p></li>)}</ol>}
          </div>)}
          {topic.after && <p><Text>{topic.after[lang]}</Text></p>}
          {topic.tip && <p className="guide-tip"><Text>{topic.tip[lang]}</Text></p>}
          <Link className="primary-button" to={topic.to} hash={topic.hash}>{L("Doen dit nou", "Do it now")}</Link>
        </div>}
      </article>)}
      {(group.faq || []).map(([question, answer]) => <details key={question[0]} className="guide-topic"><summary className="guide-head">{question[lang]}<ChevronRight size={19} aria-hidden="true" /></summary><div className="guide-body"><p><Text>{answer[lang]}</Text></p></div></details>)}
    </section>)}
  </main>;
}
