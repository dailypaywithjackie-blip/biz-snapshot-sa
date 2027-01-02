// Works out what someone's own spreadsheet says: which column is what, and which rows are money in or out.
import { parseAmount, parseDate } from "@/lib/bankImport";
import { canonicalCategory, EXPENSE, INCOME } from "@/lib/words";
import { applyKind, looksLikeSalary } from "@/lib/incomeKind";

const norm = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
const MONTH_WORDS = [["januarie", "january", "jan"], ["februarie", "february", "feb"], ["maart", "march", "mrt", "mar"], ["april", "apr"], ["mei", "may"], ["junie", "june", "jun"], ["julie", "july", "jul"], ["augustus", "august", "aug"], ["september", "sept", "sep"], ["oktober", "october", "okt", "oct"], ["november", "nov"], ["desember", "december", "des", "dec"]];
const MONTHS = new Map(MONTH_WORDS.flatMap((names, i) => names.map((name) => [name, i + 1])));
const pad = (n) => String(n).padStart(2, "0");
const lastDay = (y, m) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
const real = (y, m, d) => { const date = new Date(Date.UTC(y, m - 1, d)); return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : ""; };

// "Maart", "Mrt 2026", "2026 March": a month, perhaps with its year. Anything more is not a month name.
export function monthOf(value) {
  const words = norm(value).split(" ").filter(Boolean);
  if (!words.length || words.length > 2) return null;
  const month = words.map((word) => MONTHS.get(word)).find(Boolean);
  const rest = words.filter((word) => !MONTHS.has(word));
  if (!month || rest.length > 1 || (rest[0] && !/^(20)?\d{2}$/.test(rest[0]))) return null;
  return { month, year: rest[0] ? Number(rest[0]) % 100 + 2000 : 0 };
}
// A month or year somewhere in a longer name: "Uitgawes Maart 2026".
function monthInside(value) {
  const words = norm(value).split(" ");
  return { month: words.map((word) => MONTHS.get(word)).find(Boolean) || 0, year: Number(words.find((word) => /^20\d{2}$/.test(word)) || 0) };
}

const IN = /\b(inkomstes?|income|geld in|money in|inkomend|received|ontvang|credits?|krediet|deposits?|sales|verkope|revenue|omset|takings|earnings|verdienste|in)\b/;
const OUT = /\b(uitgawes?|expenses?|geld uit|money out|uitgaande|debits?|debiet|costs?|kostes?|spent|spending|withdrawals?|payments?|purchases|aankope|betaal|paid|uit|out)\b/;
const HEAD = {
  ignore: /\b(balance|balans|saldo|running|vat|btw|tax|%|no|nr|qty|hoeveelheid|aantal|quantity|paid on|status)\b/,
  date: /\b(date|datum|dag|day|maand|month)\b/,
  type: /\b(type|tipe|in uit|in out|direction|rigting|in of uit|in or out)\b/,
  category: /\b(category|categories|kategorie|kategoriee|soort|group|groep|account type|klas|class)\b/,
  amount: /\b(amount|bedrag|bedrae|total|totaal|value|waarde|price|prys|rand|gross|bruto|net|netto|zar|usd)\b/,
  description: /\b(description|beskrywing|details?|items?|wat|waarvoor|clients?|customer|klante?|klient|kliente|name|naam|supplier|verskaffer|payee|from|to|van|aan|product|produk|service|diens|note|nota|notes|narrative|merchant|reason|reference|verwysing|what)\b/,
};
export function roleOfHeader(value) {
  const text = norm(value);
  if (!text || text.length > 45) return "";
  if (HEAD.date.test(text)) return "date";
  if (/\b(fees?|fooie?)\b/.test(text)) return "fee";
  if (HEAD.type.test(text)) return "type";
  if (HEAD.category.test(text)) return "category";
  if (HEAD.ignore.test(text)) return "ignore";
  const plain = text.replace(/\b(paid|betaal)\b/g, "").trim();
  if (HEAD.amount.test(text) && !(IN.test(plain) || OUT.test(plain))) return "amount";
  if (IN.test(text) && !OUT.test(text)) return "in";
  if (OUT.test(text) && !IN.test(text)) return "out";
  if (HEAD.amount.test(text)) return "amount";
  return HEAD.description.test(text) ? "description" : "";
}

export const isNumber = (value) => typeof value === "number" || (/\d/.test(value) && /^[-+(]?\s*(R|ZAR|US\$|USD|\$|€|£|EUR|GBP)?\s*[-+(]?\s*[\d\s.,\u00a0']+\)?\s*(R|ZAR|USD|EUR|GBP|DR|CR)?-?$/i.test(String(value).trim()) && !parseDate(value));
const amountOf = (value) => (typeof value === "number" ? value : isNumber(value) ? parseAmount(String(value).replace(/US\$|USD|EUR|GBP|[$€£+]/gi, "")) : 0);
const filled = (value) => value !== "" && value !== null && value !== undefined;
// "Total", "Totaal uitgawes", "Total March 2026" are sums, not entries. "Total Energies" is a petrol station.
const SUM_WORDS = new Set("groot grand sub totaal total totale totals subtotal subtotaal balans balance saldo opening closing begin eind beginsaldo eindsaldo wins profit loss verlies net nett netto bruto gross income inkomste inkomstes expenses expense uitgawes uitgawe sales verkope cost costs koste kostes money geld in out uit for vir the die of van en and month maand maandelikse monthly year jaar to date tot nou amount bedrag paid received".split(" "));
const SUM_START = /\b(totaal|total|totale|totals|subtotal|subtotaal|balans|balance|saldo|beginsaldo|eindsaldo|wins|profit|nett?|netto)\b/;
const TOTAL = { test: (text) => SUM_START.test(text) && text.split(" ").every((word) => SUM_WORDS.has(word) || MONTHS.has(word) || /^(20)?\d{2}$/.test(word)) };
const totalRow = (row) => row.filter((value) => typeof value === "string" && filled(value) && !isNumber(value)).some((value) => TOTAL.test(norm(value)));

// A table with months across the top becomes an ordinary list: one line per month and item.
function unfoldMonths(sheet) {
  for (let h = 0; h < Math.min(sheet.rows.length, 25); h++) {
    const months = sheet.rows[h].map((value, c) => ({ c, ...(monthOf(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${MONTH_WORDS[Number(value.slice(5, 7)) - 1][0]} ${value.slice(0, 4)}` : value) || {}) })).filter((item) => item.month);
    if (months.length < 2 || new Set(months.map((item) => `${item.month}/${item.year}`)).size < months.length) continue;
    const nextYear = wrapped(months.filter((item) => !item.year).map((item) => item.month));
    const first = months[0].c, side = sideOf(sheet.name), rows = [["Datum", "Beskrywing", "Kategorie", "Tipe", "Bedrag"]], money = {}, lines = [0];
    let section = side;
    for (let r = h + 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r], label = row.slice(0, first).filter(filled).join(" ").trim(), values = months.filter(({ c }) => filled(row[c]) && isNumber(row[c]) && amountOf(row[c]));
      if (!values.length) { const found = sideOf(label); if (found) section = found; continue; }
      if (!label || TOTAL.test(norm(label))) continue;
      for (const { c, month, year } of values) {
        if (sheet.money[`${r},${c}`]) money[`${rows.length},4`] = sheet.money[`${r},${c}`];
        rows.push([`${MONTH_WORDS[month - 1][0]}${year ? ` ${year}` : ""}`, label, label, section, row[c]]); lines.push(r);
      }
    }
    return rows.length > 1 ? { ...sheet, rows, money, lines, nextYear, monthly: true } : null;
  }
  return null;
}
// "Mar ... Dec, Jan, Feb": the months after December belong to the next year.
function wrapped(months) {
  const turns = months.filter((month, i) => i && month < months[i - 1]).length;
  return turns === 1 && months[months.length - 1] < months[0] ? [...new Set(months.slice(months.findIndex((month, i) => i && month < months[i - 1])))] : [];
}
function sideOf(name) {
  const text = norm(name), a = IN.test(text), b = OUT.test(text);
  return a && !b ? "in" : b && !a ? "out" : "";
}

const rank = (title) => { const text = norm(title); return /\b(total|totaal)\b/.test(text) ? 0 : /\b(amount|bedrag)\b/.test(text) ? 1 : /\b(gross|bruto)\b/.test(text) ? 2 : /\b(net|netto)\b/.test(text) ? 3 : 4; };

// First guess for one sheet. The person sees it and can change every answer.
export function guessSheet(source, fileName = "") {
  const sheet = unfoldMonths(source) || source, { rows } = sheet;
  let header = -1, best = 0;
  rows.slice(0, 25).forEach((row, r) => {
    const roles = new Set(row.filter((value) => typeof value === "string" && !isNumber(value)).map(roleOfHeader).filter((role) => role && role !== "ignore"));
    if (roles.size > best && roles.size >= 2) { best = roles.size; header = r; }
  });
  const body = rows.slice(header + 1), width = Math.min(40, rows.reduce((max, row) => Math.max(max, row.length), 0));
  const columns = Array.from({ length: width }, (_, c) => {
    const values = body.map((row) => row[c]).filter(filled), n = values.length || 1;
    const share = (test) => values.filter(test).length / n;
    return { c, title: header >= 0 ? String(rows[header][c] ?? "") : "", count: values.length, dates: share((value) => Boolean(readDate(value, {})?.date || monthOf(value))), numbers: share(isNumber), samples: values.slice(0, 3), distinct: new Set(values).size };
  });
  const map = { date: -1, description: -1, category: -1, type: -1, amount: -1, in: -1, out: -1, fee: -1, extra: -1 };
  for (const column of columns) {
    let role = roleOfHeader(column.title);
    if (["amount", "in", "out", "fee"].includes(role) && column.count && column.numbers < 0.5) role = "";
    if (role === "date" && column.count && column.dates < 0.3 && column.numbers < 0.5) role = "";
    if (role && role !== "ignore" && map[role] < 0) map[role] = column.c;
    else if (role === "description" && map.extra < 0 && column.count && column.numbers < 0.5) map.extra = column.c;
    // "Price, quantity, total": the total is what was paid.
    else if (role === "amount" && rank(column.title) < rank(columns[map.amount].title)) map.amount = column.c;
  }
  const used = () => new Set(Object.values(map)), free = () => columns.filter((column) => column.count && !used().has(column.c) && roleOfHeader(column.title) !== "ignore");
  if (map.date < 0) map.date = free().filter((column) => column.dates >= 0.5).sort((a, b) => b.dates - a.dates)[0]?.c ?? -1;
  if (map.amount < 0 && map.in < 0 && map.out < 0) map.amount = free().filter((column) => column.numbers >= 0.6 && column.dates < 0.5).sort((a, b) => b.count - a.count)[0]?.c ?? -1;
  if (map.description < 0) map.description = free().filter((column) => column.numbers < 0.5 && column.dates < 0.5).sort((a, b) => b.distinct - a.distinct)[0]?.c ?? -1;
  const sided = (c) => c >= 0 && columns[c].count > 0 && body.filter((row) => filled(row[c]) && typeSide(row[c])).length >= columns[c].count * 0.8;
  if (map.type < 0 && sided(map.category)) { map.type = map.category; map.category = -1; }
  else if (map.type >= 0 && !sided(map.type)) { if (map.category < 0) map.category = map.type; map.type = -1; }
  if (map.description < 0) map.description = map.category;

  // "Client" and "What for" next to each other: the client is the name, the other says what it was.
  const person = (c) => c >= 0 && /\b(client|clients|customer|klant|klante|klient|kliente|name|naam|supplier|verskaffer|payee|from|van)\b/.test(norm(columns[c].title));
  if (map.extra >= 0 && person(map.extra) && !person(map.description)) [map.description, map.extra] = [map.extra, map.description];

  // One side only ("Inkomste" next to a date) is a list of that side.
  let mode = map.in >= 0 && map.out >= 0 ? "two" : "";
  if (!mode && map.amount < 0) { mode = sideOf(source.name) || (map.in >= 0 ? "in" : map.out >= 0 ? "out" : ""); map.amount = map.in >= 0 ? map.in : map.out; }
  if (!mode) {
    const amounts = body.map((row) => amountOf(row[map.amount] ?? "")).filter(Boolean);
    const negative = amounts.filter((value) => value < 0).length, titles = rows.slice(0, Math.max(header, 0)).flat().filter(filled).join(" ");
    mode = map.type >= 0 && amounts.length ? "type" : sideOf(source.name) || sideOf(titles) || (negative && negative < amounts.length ? "sign" : "");
  }
  if (mode !== "two") { map.in = -1; map.out = -1; }
  // A net amount already has the fee taken off.
  if (map.fee === map.amount || (map.fee >= 0 && rank(columns[map.amount >= 0 ? map.amount : map.in]?.title) === 3)) map.fee = -1;
  const where = monthInside(source.name), file = monthInside(fileName);
  const firstDates = map.date >= 0 ? body.map((row) => String(row[map.date] ?? "")) : [];
  const parts = firstDates.map((value) => value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/)).filter(Boolean);
  const american = parts.some((part) => Number(part[2]) > 12) && !parts.some((part) => Number(part[1]) > 12);
  const nextYear = sheet.nextYear || wrapped(firstDates.map(monthOf).filter((item) => item && !item.year).map((item) => item.month));
  return { ...sheet, header, columns, map, mode, month: where.month, year: where.year || file.year || 0, american, nextYear };
}

const typeSide = (value) => {
  const text = norm(value);
  if (!text) return String(value).trim() === "+" ? "in" : String(value).trim() === "-" ? "out" : "";
  return sideOf(text) || (/^(cr|sale|verkoop|c)$/.test(text) ? "in" : /^(dr|purchase|aankoop|bill|d)$/.test(text) ? "out" : "");
};

// { date } when it can be read, { needYear } when only the year is missing.
export function readDate(value, { month = 0, year = 0, american = false, nextYear = [] }) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const swap = american && text.match(/^(\d{1,2})([-/.])(\d{1,2})[-/.](\d{2,4})/);
  const date = parseDate(swap ? `${swap[3]}/${swap[1]}/${swap[4]}` : text.replace(/^(ma|di|wo|do|vr|sa|so|mon|tue|wed|thu|fri|sat|sun|maandag|dinsdag|woensdag|donderdag|vrydag|saterdag|sondag|monday|tuesday|wednesday|thursday|friday|saturday|sunday)[,.]?\s+/i, ""));
  if (date) return { date };
  const american2 = text.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i);
  if (american2 && MONTHS.has(norm(american2[1]))) return { date: real(Number(american2[3]), MONTHS.get(norm(american2[1])), Number(american2[2])) };
  const named = monthOf(text);
  if (named) return named.year || year ? { date: lastDay(named.year || year + (nextYear.includes(named.month) ? 1 : 0), named.month) } : { needYear: true };
  const short = text.match(/^(\d{1,2})[-/. ]+([a-z]{3,9})\.?$/i) || text.match(/^([a-z]{3,9})\.?[-/. ]+(\d{1,2})$/i);
  if (short) { const word = /^\d/.test(short[1]) ? short[2] : short[1], day = Number(/^\d/.test(short[1]) ? short[1] : short[2]), m = MONTHS.get(norm(word)); if (m) return year ? { date: real(year, m, day) } : { needYear: true }; }
  const slash = text.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (slash) { const [d, m] = american ? [slash[2], slash[1]] : [slash[1], slash[2]]; return year ? { date: real(year, Number(m), Number(d)) } : { needYear: true }; }
  if (/^\d{1,2}$/.test(text) && Number(text) >= 1 && Number(text) <= 31 && month) return year ? { date: real(year, month, Number(text)) } : { needYear: true };
  return null;
}

// The category list of the app, recognised from what people usually write.
const GUESS = [
  ["out", "sars", /\b(sars|belasting|tax|provisional|paye)\b/], ["out", "giving", /\b(tiende|tithe|donation|donasie|offering|kollekte|church|kerk)\b/],
  ["out", "personal", /\b(personal|persoonlik|private|privaat|drawings?|onttrekking|groceries|kruideniers\w*|household|huishou\w*|own use|eie gebruik)\b/],
  ["out", "Marketing", /\b(marketing|bemarking|advert\w*|ads?|facebook|meta|instagram|tiktok|google ads|boost|flyers?|branding)\b/],
  ["out", "Phone & Internet", /\b(phone|foon|selfoon|cell\w*|airtime|lugtyd|data|internet|wifi|fibre|vesel|telkom|vodacom|mtn|cell c|rain)\b/],
  ["out", "Electricity & Water", /\b(electricity|elektrisiteit|krag|water|eskom|prepaid|municipal\w*|munisipal\w*|utilities)\b/],
  ["out", "Rent", /\b(rent|rental|huur|stoel huur|chair)\b/], ["out", "Bank Fees", /\b(bank ?(fees?|charges?|koste|kostes|fooie?)|paypal fees?|transaction fees?|payfast)\b/],
  ["out", "Transport", /\b(transport|vervoer|fuel|petrol|diesel|brandstof|uber|bolt|travel|reis\w*|parking|parkering|toll|courier|koerier|delivery|aflewering)\b/],
  ["out", "Subscriptions", /\b(subscriptions?|intekening\w*|software|sagteware|canva|systeme( io)?|beacons|stan store|chatgpt|claude|hosting|domain|domein|godaddy|zoom|netflix|apps?|membership|lidmaatskap)\b/],
  ["out", "Equipment", /\b(equipment|toerusting|laptop|computer|rekenaar|printer|drukker|camera|kamera|tools?|gereedskap|furniture|meubels)\b/],
  ["out", "Stock & Materials", /\b(stock|voorraad|materials?|materiaal|supplies|inventory|products?|produkte?|packaging|verpakking|ingredients|bestanddele)\b/],
  ["in", "salary", /\b(salary|salaris|wages?|loon|payroll)\b/], ["in", "personal", /\b(personal|persoonlik|loan|lening|gift|geskenk|own money|eie geld|transfer|oorplasing)\b/],
  ["in", "Digital Products", /\b(digital\w*|digitale?|course|kursus|ebooks?|e books?|e ?boek\w*|templates?|printables?|planners?|affiliates?|commission|kommissie|stan store|beacons|systeme( io)?|download)\b/],
  ["in", "Services", /\b(services?|dienste?|treatments?|behandeling\w*|nails?|naels?|lash\w*|wimper\w*|hair|hare|coaching|consult\w*|konsult\w*|session|sessie)\b/],
  ["in", "Sales", /\b(sales?|verkope?|verkoop|products?|produkte?|orders?|bestelling\w*)\b/],
];
export const SPECIAL = { sars: { expense_type: "sars", category: "Other" }, giving: { expense_type: "giving", category: "Other" }, personalOut: { expense_type: "personal", category: "Other" } };
export function choiceFor(direction, text) {
  const known = canonicalCategory(String(text || "").trim());
  if ((direction === "in" ? INCOME : EXPENSE).includes(known)) return known;
  const clean = norm(text);
  return GUESS.find(([side, , pattern]) => side === direction && pattern.test(clean))?.[1] || "";
}
export function applyChoice(direction, choice, name) {
  if (direction === "in") return ["salary", "personal"].includes(choice) ? applyKind(choice) : { expense_type: "business", category: choice === "keep" ? canonicalCategory(name) : choice };
  if (choice === "personal") return { ...SPECIAL.personalOut, category: canonicalCategory(name || "Other") };
  if (SPECIAL[choice]) return { ...SPECIAL[choice], category: canonicalCategory(name || "Other") };
  return { expense_type: "business", category: choice === "keep" ? canonicalCategory(name) : choice };
}

// Turns a sheet and its answers into entries, and says plainly which rows were left out and why.
export function readEntries(sheet, { rates = {}, today = "9999-12-31", names = { in: "-", out: "-" } } = {}) {
  const { rows, header, map, mode, month, year, american, nextYear, money, lines } = sheet, entries = [], skipped = [], currencies = new Set();
  let needYear = false, carried = "";
  const cell = (row, index) => (index >= 0 ? row[index] ?? "" : "");
  rows.forEach((row, r) => {
    if (r <= header || !row.some(filled)) return;
    const line = (lines ? lines[r] : r) + 1, columns = mode === "two" ? [["in", map.in], ["out", map.out]] : [["", map.amount]];
    const found = columns.map(([side, c]) => ({ side, c, value: amountOf(cell(row, c)) })).filter((item) => item.value);
    const unread = columns.some(([, c]) => filled(cell(row, c)) && !isNumber(cell(row, c)));
    const when = readDate(cell(row, map.date), { month, year, american, nextYear });
    if (when?.needYear) needYear = true;
    if (when?.date) carried = when.date;
    if (totalRow(row)) return;
    const category = String(cell(row, map.category)).trim(), about = String(cell(row, map.extra)).trim(), description = [String(cell(row, map.description)).trim(), about].filter(Boolean).join(" · ") || category;
    if (!found.length) { if (unread && when && description) skipped.push({ line, why: "amount", text: description }); return; }
    if (!description && !filled(cell(row, map.date))) return;
    // Many people write the date once and leave it blank for the next lines of that day.
    const date = when?.date || (!filled(cell(row, map.date)) ? carried || (month && year ? lastDay(year, month) : "") : "");
    if (when?.needYear) return;
    if (!date) { skipped.push({ line, why: "date", text: description }); return; }
    for (const { side, c, value } of found) {
      let direction = side || (mode === "type" ? typeSide(cell(row, map.type)) : mode === "sign" ? (value > 0 ? "in" : "out") : mode);
      if (!direction) { skipped.push({ line, why: "type", text: description }); continue; }
      const currency = money[`${r},${c}`] || "";
      if (currency) currencies.add(currency);
      const rate = currency ? Number(rates[currency]) || 0 : 1, fee = direction === "in" && value > 0 ? Math.round(Math.abs(amountOf(cell(row, map.fee))) * rate * 100) / 100 : 0;
      entries.push({ line, fee, date: date > today && monthOf(cell(row, map.date)) && date.slice(0, 7) === today.slice(0, 7) ? today : date, description: description || names[direction], group: category, about, direction, signed: value, currency, amount: Math.round(Math.abs(value) * rate * 100) / 100 });
    }
  });
  // In a list of one kind, a minus between ordinary amounts is money going the other way, such as a refund.
  if (["in", "out", "two", "type"].includes(mode)) for (const side of ["in", "out"]) {
    const list = entries.filter((entry) => entry.direction === side), minus = list.filter((entry) => entry.signed < 0);
    if (minus.length && minus.length < list.length / 2) for (const entry of minus) entry.direction = side === "in" ? "out" : "in";
  }
  const missing = [map.date < 0 && !(month && year) ? "date" : "", mode === "two" ? "" : map.amount < 0 ? "amount" : "", !mode ? "mode" : "", needYear && !year ? "year" : ""].filter(Boolean);
  return { entries, skipped, currencies: [...currencies], missing };
}
export const guessChoice = (entry) => choiceFor(entry.direction, entry.group) || (entry.direction === "in" && looksLikeSalary(entry.description) ? "salary" : entry.group ? "keep" : choiceFor(entry.direction, entry.description) || (entry.direction === "in" ? "Services" : "Other"));
