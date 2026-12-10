import test from "node:test";
import assert from "node:assert/strict";
import { parseV1MonthCheckSettings } from "./v1MonthHistory.mjs";

test("maps V1 zero-based month values to the correct Afrikaans and English names", () => {
  const settings = [
    { id: "m9", setting_key: "v1_month_check_2026_8", setting_value: JSON.stringify({ year: 2026, month: 8, bankChecked: true }) },
    { id: "m1", setting_key: "v1_month_check_2026_0", setting_value: JSON.stringify({ year: 2026, month: 0, bankChecked: false }) },
    { id: "m12", setting_key: "v1_month_check_2026_11", setting_value: JSON.stringify({ year: 2026, month: 11, bankChecked: true }) },
  ];
  const af = parseV1MonthCheckSettings(settings, "af");
  assert.deepEqual(af.map(x => x.monthName), ["Januarie", "September", "Desember"]);
  assert.deepEqual(af.map(x => x.bankChecked), [false, true, true]);
  const en = parseV1MonthCheckSettings(settings, "en");
  assert.deepEqual(en.map(x => x.monthName), ["January", "September", "December"]);
});

test("ignores malformed settings and invalid month indexes", () => {
  const settings = [
    { setting_key: "v1_month_check_2026_12", setting_value: JSON.stringify({ year: 2026, month: 12, bankChecked: true }) },
    { setting_key: "v1_month_check_2026_4", setting_value: "not-json" },
    { setting_key: "some_other_setting", setting_value: "{}" },
  ];
  assert.deepEqual(parseV1MonthCheckSettings(settings), []);
});
