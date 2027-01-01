import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import current from "@/lib/release.json";

const CHECK_EVERY_MS = 15 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;
// Kept outside the component so moving between pages does not repeat the check or undo "Later".
let lastCheck = 0;
let available = null;
let postponedVersion = null;

const TEXT = {
  af: { title: "Daar is ’n nuwe weergawe van Biz Snapshot.", safe: "Jou gestoorde data bly veilig. Stoor eers waarmee jy nou besig is, en klik dan Refresh.", refresh: "Refresh", later: "Later" },
  en: { title: "There is a new version of Biz Snapshot.", safe: "Your saved data stays safe. Save what you are busy with first, then click Refresh.", refresh: "Refresh", later: "Later" },
};

async function fetchRelease() {
  const response = await fetch("/version.json", { cache: "no-store" });
  if (!response.ok) return null;
  const release = await response.json();
  return release && typeof release.version === "string" ? release : null;
}

export function UpdateNotice() {
  const { language } = useLanguage();
  const [release, setRelease] = useState(() => (available && available.version !== postponedVersion ? available : null));

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (document.visibilityState === "hidden" || Date.now() - lastCheck < MIN_GAP_MS) return;
      lastCheck = Date.now();
      try {
        const latest = await fetchRelease();
        if (!latest) return;
        available = latest.version === current.version ? null : latest;
        if (active) setRelease(available && available.version !== postponedVersion ? available : null);
      } catch {
        // Offline or not reachable: stay quiet and try again later.
      }
    };
    check();
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, []);

  if (!release) return null;
  const text = TEXT[language] || TEXT.af;
  const news = typeof release[language] === "string" ? release[language] : "";
  return (
    <div className="update-notice" role="status">
      <div><strong>{text.title}</strong>{news && <p className="update-news">{news}</p>}<p>{text.safe}</p></div>
      <div className="update-actions">
        <button className="secondary-button" type="button" onClick={() => { postponedVersion = release.version; setRelease(null); }}>{text.later}</button>
        <button className="primary-button" type="button" onClick={() => window.location.reload()}><RefreshCw size={15} /> {text.refresh}</button>
      </div>
    </div>
  );
}
