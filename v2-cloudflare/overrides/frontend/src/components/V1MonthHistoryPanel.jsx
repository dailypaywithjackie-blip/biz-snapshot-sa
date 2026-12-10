import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { parseV1MonthCheckSettings } from "../../../migration-poc/v1MonthHistory.mjs";

export function V1MonthHistoryPanel({ businessId, language = "af" }) {
  const en = language === "en";
  const query = useQuery({
    queryKey: ["v1-migration-month-history", businessId],
    enabled: Boolean(businessId),
    queryFn: () => base44.entities.AppSetting.filter({ business_id: businessId }),
    retry: false,
  });

  const months = parseV1MonthCheckSettings(query.data || [], language);
  if (!query.isLoading && !query.error && months.length === 0) return null;

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{en ? "READ-ONLY IMPORTED HISTORY" : "INGEVOERDE GESKIEDENIS — LEESALLEEN"}</p>
          <h2>{en ? "V1 monthly bank checks" : "V1 se maandelikse bankkontroles"}</h2>
          <p className="muted">
            {en
              ? "These are the historical check marks copied from V1. They do not reconcile bank statements or change V2 transaction data."
              : "Hierdie is die historiese merkies wat uit V1 gekopieer is. Dit rekonsilieer nie bankstate nie en verander nie V2 se transaksiedata nie."}
          </p>
        </div>
      </div>

      {query.isLoading ? (
        <p className="loading-card">{en ? "Loading imported history…" : "Laai ingevoerde geskiedenis…"}</p>
      ) : query.error ? (
        <p className="error-note">{en ? "The V1 month history could not be loaded:" : "Die V1-maandgeskiedenis kon nie gelaai word nie:"} {query.error.message}</p>
      ) : (
        <>
          <div className="record-list">
            {months.map(month => (
              <div className="record-row" key={month.id}>
                <div>
                  <strong>{month.monthName} {month.year}</strong>
                  <small>{en ? "V1 bank check" : "V1-bankkontrole"}</small>
                </div>
                <span className="count-pill">
                  {month.bankChecked
                    ? (en ? "Checked in V1" : "In V1 nagegaan")
                    : (en ? "Not marked in V1" : "Nie in V1 gemerk nie")}
                </span>
              </div>
            ))}
          </div>
          <p className="micro-note">
            {en
              ? "This is a historical record only. V2's current monthly workflow remains separate."
              : "Dit is slegs ’n historiese rekord. V2 se huidige maandwerkvloei bly apart."}
          </p>
        </>
      )}
    </section>
  );
}
