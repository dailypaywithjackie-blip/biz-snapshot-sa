// Reading bank-statement values and recognising transactions that are already in the app.
const MONTHS = { jan: 1, feb: 2, mar: 3, mrt: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };
const DAY = 86400000;

export function parseAmount(value) {
  let text = String(value || "").replace(/ZAR|(^|[^DC])R/gi, "$1").replace(/[\s\u00a0'"]/g, "").replace(/\u2212/g, "-");
  const negative = /^\(.*\)$/.test(text) || text.startsWith("-") || text.endsWith("-") || /dr$/i.test(text);
  text = text.replace(/[^0-9.,]/g, "");
  const comma = text.lastIndexOf(","), dot = text.lastIndexOf(".");
  // "1 234,56" uses a decimal comma; "1,234.56" and "1,234" use the comma for thousands.
  if (comma > dot && (dot >= 0 || /,\d{1,2}$/.test(text))) text = text.replace(/\./g, "").replace(/,(?=.*,)/g, "").replace(",", ".");
  else text = text.replace(/,/g, "");
  const amount = Number(text);
  return Number.isFinite(amount) ? (negative ? -Math.abs(amount) : amount) : 0;
}

export function parseDate(value) {
  const text = String(value || "").trim();
  const make = (y, m, d) => {
    const year = Number(y) < 100 ? 2000 + Number(y) : Number(y);
    const date = new Date(Date.UTC(year, Number(m) - 1, Number(d)));
    return date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d) ? date.toISOString().slice(0, 10) : "";
  };
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/) || text.match(/^(20\d{2})(\d{2})(\d{2})$/);
  if (match) return make(match[1], match[2], match[3]);
  match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/);
  if (match) return make(match[3], match[2], match[1]);
  match = text.match(/^(\d{1,2})[-/. ]+([a-z]{3})[a-z]*\.?[-/. ]+(\d{4}|\d{2})(?!\d)/i);
  if (match && MONTHS[match[2].toLowerCase()]) return make(match[3], MONTHS[match[2].toLowerCase()], match[1]);
  return "";
}

const baseKey = (row) => [row.date, row.direction, String(row.description).toLowerCase(), Number(row.amount).toFixed(2)].join("|");

// The bank can really have two identical lines on one day. The second gets "|#2", so both can be
// saved once, and uploading the same statement again still recognises both.
export function withFingerprints(rows) {
  const seen = new Map();
  return rows.map((row) => {
    const key = baseKey(row), count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    return { ...row, fingerprint: count === 1 ? key : `${key}|#${count}`, repeated: count > 1 };
  });
}

// "duplicate": already imported into this account, so it is blocked.
// "possible": looks like something already recorded by hand, under another description or in another account. She decides.
export function checkDuplicates(rows, existing, accountId) {
  const own = existing.filter((tx) => tx.account_id);
  const here = new Set(own.filter((tx) => tx.account_id === accountId && tx.import_key).map((tx) => tx.import_key));
  const elsewhere = new Map(own.filter((tx) => tx.account_id !== accountId && tx.import_key).map((tx) => [tx.import_key, tx]));
  const incoming = new Set(rows.map((row) => row.fingerprint));
  const free = own.filter((tx) => tx.account_id === accountId && !incoming.has(tx.import_key));
  const used = new Set();
  return rows.map((row) => {
    if (here.has(row.fingerprint)) return { ...row, status: "duplicate" };
    if (elsewhere.has(row.fingerprint)) return { ...row, status: "possible", match: elsewhere.get(row.fingerprint) };
    const gap = (tx) => Math.abs(Date.parse(row.date) - Date.parse(String(tx.date).slice(0, 10))) / DAY;
    const match = free.filter((tx) => !used.has(tx.id) && tx.direction === row.direction && Math.round(Number(tx.amount) * 100) === Math.round(row.amount * 100) && gap(tx) <= (tx.import_key ? 0 : 3)).sort((a, b) => gap(a) - gap(b))[0];
    if (match) { used.add(match.id); return { ...row, status: "possible", match }; }
    return { ...row, status: "new" };
  });
}
export const willImport = (row) => row.status !== "duplicate" && (row.selected ?? row.status === "new");
