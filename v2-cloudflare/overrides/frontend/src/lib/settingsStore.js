import { base44 } from "@/api/base44Client";

// Small JSON values kept per business in the existing app_settings table.
const parse = (row) => { try { return row ? { ...JSON.parse(row.setting_value), _id: row.id } : null; } catch { return null; } };
export async function readSetting(business_id, setting_key) {
  return parse((await base44.entities.AppSetting.filter({ business_id, setting_key }))[0]);
}
export async function writeSetting(business_id, setting_key, value) {
  const { _id, ...clean } = value, setting_value = JSON.stringify(clean);
  const row = (await base44.entities.AppSetting.filter({ business_id, setting_key }))[0];
  return row ? base44.entities.AppSetting.update(row.id, { setting_value }) : base44.entities.AppSetting.create({ business_id, setting_key, setting_value });
}
export async function readPriceList(business_id) {
  const rows = await base44.entities.AppSetting.filter({ business_id, setting_key: { $like: "price_item_%" } });
  return rows.filter((row) => String(row.setting_key).startsWith("price_item_")).map(parse).filter(Boolean).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}
