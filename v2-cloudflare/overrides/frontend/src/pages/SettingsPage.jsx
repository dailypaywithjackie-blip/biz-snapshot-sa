import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";

function displayDate(value, language) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(language === "en" ? "en-ZA" : "af-ZA", { dateStyle: "medium", timeStyle: "short" });
}

export function SettingsPage() {
  const { activeBusiness, refresh } = useBusinesses();
  const { language, setLanguage, t } = useLanguage();
  const qc = useQueryClient();
  const [form, setForm] = useState(null);
  const vatSettingQuery = useQuery({
    queryKey: ["business-vat-setting", activeBusiness?.id],
    enabled: Boolean(activeBusiness?.id),
    queryFn: async () => {
      const rows = await base44.entities.AppSetting.filter({
        business_id: activeBusiness.id,
        setting_key: "vat_registered",
      });
      return rows[0] || null;
    },
  });
  const values = form || {
    name: activeBusiness?.name || "",
    currency: activeBusiness?.currency || "ZAR",
    sars_reserve_rate: Number(activeBusiness?.sars_reserve_rate ?? 0.25) * 100,
    giving_rate: Number(activeBusiness?.giving_rate ?? 0.1) * 100,
    giving_basis: activeBusiness?.giving_basis || "profit",
    vat_registered: vatSettingQuery.data?.setting_value === "true",
    language,
  };

  const save = useMutation({
    mutationFn: async () => {
      await base44.entities.Business.update(activeBusiness.id, {
      name: values.name, currency: values.currency,
      sars_reserve_rate: Number(values.sars_reserve_rate) / 100,
      giving_rate: Number(values.giving_rate) / 100,
      giving_basis: values.giving_basis, language: values.language,
      });
      const vatValue = values.vat_registered ? "true" : "false";
      const existingVatSetting = vatSettingQuery.data;
      if (existingVatSetting?.id) {
        await base44.entities.AppSetting.update(existingVatSetting.id, { setting_value: vatValue });
      } else {
        await base44.entities.AppSetting.create({
          business_id: activeBusiness.id,
          setting_key: "vat_registered",
          setting_value: vatValue,
        });
      }
    },
    onSuccess: async () => {
      setLanguage(values.language);
      await refresh();
      await qc.invalidateQueries();
      setForm(null);
    },
  });

  const devicesQuery = useQuery({
    queryKey: ["account-devices", activeBusiness?.id],
    enabled: Boolean(activeBusiness?.id),
    queryFn: () => base44.auth.listDevices(),
    retry: false,
  });
  const revoke = useMutation({
    mutationFn: (deviceRecordId) => base44.auth.revokeDevice(deviceRecordId),
    onSuccess: async () => {
      // Device revocation also invalidates sessions for security.
      window.location.reload();
    },
  });

  if (!activeBusiness) {
    return <main className="page-wrap"><h1>{t("settings.title")}</h1><p>{t("sars.createFirst")}</p></main>;
  }

  const set = (key, value) => setForm({ ...values, [key]: value });
  const devices = devicesQuery.data?.devices || [];
  const activeDevices = devices.filter((device) => !device.revokedAt);
  const deviceLimit = Number(devicesQuery.data?.deviceLimit || 3);
  const activeCount = Number(devicesQuery.data?.activeCount ?? activeDevices.length);

  return (
    <main className="page-wrap">
      <header className="page-heading"><div><p className="eyebrow">{t("settings.eyebrow")}</p><h1>{t("settings.title")}</h1><p className="muted">{t("settings.subtitle")}</p></div></header>

      <section className="panel">
        <h2>{t("settings.business")}</h2>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
          <label>{t("settings.name")}<input required value={values.name} onChange={(event) => set("name", event.target.value)} /></label>
          <label>{t("settings.currency")}<select value={values.currency} onChange={(event) => set("currency", event.target.value)}>
            <option value="ZAR">ZAR · {language === "en" ? "South African rand" : "Suid-Afrikaanse rand"}</option>
            <option value="USD">USD · {language === "en" ? "US dollar" : "Amerikaanse dollar"}</option>
            <option value="GBP">GBP · {language === "en" ? "British pound" : "Britse pond"}</option>
            <option value="EUR">EUR · Euro</option>
            <option value="AUD">AUD · {language === "en" ? "Australian dollar" : "Australiese dollar"}</option>
          </select></label>
          <label>{t("settings.sarsRate")}<input type="number" min="0" max="100" step="0.1" value={values.sars_reserve_rate} onChange={(event) => set("sars_reserve_rate", event.target.value)} /></label>
          <label>{t("settings.givingRate")}<input type="number" min="0" max="100" step="0.1" value={values.giving_rate} onChange={(event) => set("giving_rate", event.target.value)} /></label>
          <label>{language === "en" ? "Is this business VAT registered?" : "Is hierdie besigheid vir BTW geregistreer?"}
            <select value={values.vat_registered ? "true" : "false"} onChange={(event) => set("vat_registered", event.target.value === "true")}>
              <option value="false">{language === "en" ? "No — not VAT registered" : "Nee — nie BTW-geregistreer nie"}</option>
              <option value="true">{language === "en" ? "Yes — VAT registered" : "Ja — BTW-geregistreer"}</option>
            </select>
          </label>
          <label>{t("settings.givingBasis")}<select value={values.giving_basis} onChange={(event) => set("giving_basis", event.target.value)}>
            <option value="income">{t("settings.income")}</option><option value="profit">{t("settings.profit")}</option>
          </select></label>
          <label>{t("settings.language")}<select value={values.language} onChange={(event) => set("language", event.target.value)}>
            <option value="af">Afrikaans</option><option value="en">English</option>
          </select></label>
          <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending ? t("settings.saving") : t("settings.save")}</button></div>
        </form>
        {save.error && <p className="error-note">{save.error.message}</p>}
        {save.isSuccess && <p className="notice">{t("settings.saved")}</p>}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>{t("devices.title")}</h2><p className="muted">{t("devices.subtitle")}</p></div>
          {devicesQuery.data && <span className="count-pill">{t("devices.limit", { active: activeCount, limit: deviceLimit })}</span>}
        </div>
        <p className="notice">{t("devices.help")}</p>
        {devicesQuery.isLoading ? <p className="loading-card">{language === "en" ? "Loading devices…" : "Laai toestelle…"}</p> :
          devicesQuery.error ? <p className="error-note">{t("devices.error")} {devicesQuery.error.message}</p> :
          activeDevices.length === 0 ? <p className="empty-state">{t("devices.empty")}</p> : (
            <div className="record-list">
              {activeDevices.map((device) => (
                <div className="record-row" key={device.id}>
                  <div><strong>{device.deviceLabel || (language === "en" ? "Device" : "Toestel")}</strong>
                    <small>{t("devices.registered")}: {displayDate(device.createdAt, language)}</small>
                    <small>{t("devices.lastSeen")}: {displayDate(device.lastSeenAt, language)}</small>
                    {device.isCurrent && <small><strong>{t("devices.current")}</strong></small>}
                  </div>
                  <div className="row-actions">
                    {device.isCurrent ? <span className="count-pill">{t("devices.current")}</span> : (
                      <button type="button" className="secondary-button compact" disabled={revoke.isPending}
                        onClick={() => { if (window.confirm(t("devices.confirm"))) revoke.mutate(device.id); }}>
                        {revoke.isPending && revoke.variables === device.id ? t("devices.removing") : t("devices.remove")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        {revoke.error && <p className="error-note">{t("devices.removeError")} {revoke.error.message}</p>}
        {revoke.isSuccess && <p className="notice">{t("devices.removed")}</p>}
        <p className="micro-note">{t("devices.currentWarning")}</p>
      </section>

      <section className="panel"><h2>{t("settings.data")}</h2><p className="muted">{t("settings.dataNote")}</p></section>
    </main>
  );
}
