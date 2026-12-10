const MONTHS = {
  af: ["Januarie", "Februarie", "Maart", "April", "Mei", "Junie", "Julie", "Augustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function parseV1MonthCheckSettings(settings, language = "af") {
  const months = MONTHS[language === "en" ? "en" : "af"];
  return (Array.isArray(settings) ? settings : [])
    .filter(item => /^v1_month_check_\d{4}_\d{1,2}$/.test(String(item?.setting_key || "")))
    .map(item => {
      let value;
      try {
        value = JSON.parse(item.setting_value || "{}");
      } catch {
        return null;
      }
      const match = String(item.setting_key).match(/^v1_month_check_(\d{4})_(\d{1,2})$/);
      const year = Number(value?.year ?? match?.[1]);
      const month = Number(value?.month ?? match?.[2]);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
      // V1 used JavaScript Date month indexes: January = 0, December = 11.
      if (!Number.isInteger(month) || month < 0 || month > 11) return null;
      return {
        id: String(item.id || item.setting_key),
        year,
        month,
        monthName: months[month],
        bankChecked: value?.bankChecked === true,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.year - b.year || a.month - b.month);
}
