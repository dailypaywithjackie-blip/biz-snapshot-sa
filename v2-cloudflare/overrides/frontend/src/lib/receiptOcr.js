import { chosenLanguage } from "@/lib/serverText";
const say = (af, en) => (chosenLanguage() === "en" ? en : af);
import { parseAmount } from "@/lib/bankImport";
import { prepareReceipt, turn } from "@/lib/receiptImage";

// Browser-side OCR helper. Receipt pixels are processed in the browser by Tesseract.js.
// The library and English language data are downloaded from the public CDN on first use;
// no receipt image is uploaded to an OCR provider. PDF files use manual entry for now.
let tesseractPromise;

function loadTesseract() {
  if (window.Tesseract && typeof window.Tesseract.createWorker === "function") {
    return Promise.resolve(window.Tesseract);
  }
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.async = true;
      script.onload = () => {
        if (window.Tesseract && typeof window.Tesseract.createWorker === "function") {
          resolve(window.Tesseract);
        } else {
          reject(new Error(say("Die app kon nie begin om strokies te lees nie. Herlaai die bladsy en probeer weer.", "The app could not start reading receipts. Reload the page and try again.")));
        }
      };
      script.onerror = () => reject(new Error(say("Die strokieleser kon nie laai nie. Kyk of jou internet werk en probeer weer.", "The receipt reader could not load. Check your internet connection and try again.")));
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

// Reads the photo in a few ways until two readings agree on the total. One reading alone is offered, but marked as not sure.
export async function readReceipt(file, onProgress = () => {}) {
  if (!file || file.type === "application/pdf") throw new Error(say("Die app kan nie PDF-strokies lees nie. Vul dit self in.", "The app cannot read PDF receipts. Fill it in yourself."));
  const views = await prepareReceipt(file);
  onProgress(5);
  const Tesseract = await loadTesseract();
  const ways = [...(views.cut ? [["slipSoft", "6"]] : []), ["wholeSoft", "6"], ["slipSoft", "4"], ["slipHard", "6"], ["wholeSoft", "4"], ["wholeHard", "6"]];
  let step = 0;
  const began = Date.now(), late = () => Date.now() - began > 30000;
  const worker = await Tesseract.createWorker("eng", 1, { logger: (message) => { if (message.status === "recognizing text") onProgress(Math.min(99, Math.round(10 + (step + (message.progress || 0)) * 89 / Math.max(3, step + 1)))); } });
  const seen = [];
  const read = async (canvas, mode) => {
    await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(canvas, { rotateAuto: true });
    seen.push({ text: data.text || "", trust: data.confidence || 0, ...suggestReceiptFields(data.text) }); step++;
  };
  const agreed = () => { const count = new Map(); for (const row of seen) if (row.labelled) count.set(row.total, (count.get(row.total) || 0) + 1); const [first, second] = [...count].sort((a, b) => b[1] - a[1]); return first?.[1] >= 2 && first[1] > (second?.[1] || 0) ? first[0] : 0; };
  try {
    for (const [view, mode] of ways) { await read(views[view](), mode); if (agreed() && seen.some((row) => row.date)) break; if ((step >= 4 && agreed()) || (step >= 2 && late())) break; }
    // Nothing readable: the slip may have been photographed sideways.
    if (!late() && !seen.some((row) => row.labelled || row.date)) for (const quarter of [1, 3]) { await read(turn(views.wholeSoft(), quarter), "6"); if (seen.at(-1).labelled) break; }
  } finally { worker.terminate?.(); }
  return bestFields(seen, agreed());
}
const most = (values) => { const count = new Map(); for (const value of values) if (value) count.set(value, (count.get(value) || 0) + 1); return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]; };
// How much a line looks like a real name: letters and whole words, few loose signs.
const nameScore = (text) => { const words = text.split(/\s+/), good = words.filter((word) => /^[A-Za-z][A-Za-z'&.-]{2,}$/.test(word)).join("").length; return good / Math.max(1, text.length) + Math.min(good, 14) / 28; };
// Shadows leave loose signs next to the name; keep the part that reads like one.
const tidyName = (text) => String(text || "").split(/\s{3,}/).sort((a, b) => nameScore(b) - nameScore(a))[0].replace(/^(?:\W*\b[A-Za-z]{1,2}\b\W+(?=[A-Z]))+/, "").replace(/\s+/g, " ").trim();
export function bestFields(seen, agreed) {
  const byTrust = [...seen].sort((a, b) => b.trust - a.trust), main = byTrust.find((row) => agreed ? row.total === agreed : row.labelled) || byTrust[0] || { text: "", items: [] };
  const names = byTrust.map((row) => tidyName(row.supplier)).filter((name) => name && nameScore(name) >= 0.85).sort((a, b) => nameScore(b) - nameScore(a));
  const total = agreed || main.total || most(byTrust.map((row) => row.total)) || 0;
  // Amounts she can choose from, the most likely first.
  const points = new Map(); const give = (value, n) => { if (value > 0 && value < 1000000) points.set(value, (points.get(value) || 0) + n); };
  for (const row of seen) { for (const value of row.strong || []) give(value, 4); for (const value of row.seenAmounts || []) give(value, 1); }
  const choices = [...points].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([value]) => value).slice(0, 8);
  return { choices, text: main.text, items: main.items || [], supplier: names[0] || "", date: most(byTrust.map((row) => row.date)) || "", vat: most(byTrust.filter((row) => row.vat < total).map((row) => row.vat)) || 0, subtotal: 0, total, sure: Boolean(agreed) };
}

function parseReceiptDate(text, lines) {
  const monthNames = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  };
  const toIso = (year, month, day) => {
    year = Number(year);
    month = Number(month);
    day = Number(day);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
    return String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  };
  // Ignore identifiers and contact/tax lines: numbers in these fields are not receipt dates.
  const safeLines = lines.filter((line) => !/\b(NTV|VAT\s*(No|Number)?|tax\s*(No|number)|card\s*number|tel\s*no|phone|reference|ref\.?|invoice\s*(No|number))\b/i.test(line));
  const labelled = safeLines.filter((line) => /\b(date|datum|invoice date|receipt date|transaction date)\b/i.test(line));
  // Prefer explicitly labelled dates; only inspect other lines for complete date formats.
  const candidates = [...labelled, ...safeLines.filter((line) => !labelled.includes(line))];
  for (const line of candidates) {
    // A short date such as 05/01/27 can be read two ways; take the most recent one that is not in the future.
    const short = line.match(/(?:^|[^\d/.-])(\d{2})[-/.](\d{2})[-/.](\d{2})(?![\d/.-])/);
    if (short) {
      const limit = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const best = [toIso(short[3], short[2], short[1]), toIso(short[1], short[2], short[3])].filter((value) => value && value <= limit).sort().pop();
      if (best) return best;
    }
    let match = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (match) {
      const iso = toIso(match[1], match[2], match[3]);
      if (iso) return iso;
    }
    match = line.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/);
    if (match) {
      const iso = toIso(match[3], match[2], match[1]);
      if (iso) return iso;
    }
    match = line.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})[,]?\s+(20\d{2}|\d{2})\b/i);
    if (match) {
      const month = monthNames[match[2].toLowerCase()];
      if (month) {
        const iso = toIso(match[3], month, match[1]);
        if (iso) return iso;
      }
    }
    match = line.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})[,]?\s+(20\d{2}|\d{2})\b/i);
    if (match) {
      const month = monthNames[match[1].toLowerCase()];
      if (month) {
        const iso = toIso(match[3], month, match[2]);
        if (iso) return iso;
      }
    }
  }
  return "";
}

// The shop is normally the first line with a real word on it.
function shopName(lines) {
  const skip = /(tax\s*invoice|invoice|receipt|faktuur|strokie|welcome|welkom|thank|dankie|vat\s*(no|reg)|btw|date|datum|tel\b|phone|www\.|@|cashier|till\b|total|\bslip\b)/i;
  const line = lines.slice(0, 8).find((text) => (text.match(/[A-Za-z]/g) || []).length >= 3 && !skip.test(text) && !/\d+[.,]\d{2}\b/.test(text) && !/\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}/.test(text) && !/^\W*\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{2,4}/.test(text));
  return String(line || "").replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)&.']+$/g, "").slice(0, 60);
}
function amountsIn(line) {
  // Thermal print often comes through with a gap around the point: "249 .90" or "249. 90".
  return [...String(line || "").replace(/(\d)\s?([.,])\s?(\d{2})(?!\d)/g, "$1$2$3").matchAll(/(?:R\s*)?(\d{1,3}(?:[ ,]\d{3})+[.,]\d{2}|\d+[.,]\d{2})(?!\d)/gi)].map((match) => Math.abs(parseAmount(match[1])));
}
// Less certain readings of a garbled amount, such as 24990 or 249.9O. Only ever offered as a choice.
function looseAmounts(line) {
  const fixed = String(line || "").replace(/(?<=[\d.,])[oOQ]/g, "0").replace(/(?<=[\d.,])[lI|]/g, "1").replace(/(?<=[\d.,])S/g, "5");
  const exact = amountsIn(fixed);
  return exact.length ? exact : [...fixed.matchAll(/(?<![\d.,:/-])(\d{3,7})(?![\d.,:/%-])/g)].map((match) => Number(match[1]) / 100);
}
export function suggestReceiptFields(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const isTotal = (line) => /(^|[^a-z])([t7][o0][t7]a{1,2}[l1i|]|amount\s*due|balance\s*due|te\s*betaal)(?![a-z])/i.test(line) && !/sub\s*-?\s*[t7][o0][t7]|saving|spaar|discount|afslag|items|vat|btw|tax/i.test(line);
  const isCard = (line) => /\b(visa|master\s*card|debit|credit|kaart|card|kredietkaart|eft|snapscan|zapper)\b/i.test(line) && !/number|no\b/i.test(line);
  const skip = /\b(change|tendered|cash|kontant|kleingeld|rounding)\b/i;
  // The amount can stand on the line after the word "Total".
  const totals = lines.flatMap((line, i) => isTotal(line) ? (amountsIn(line).length ? amountsIn(line) : /\d/.test(line) || skip.test(lines[i + 1] || "") ? [] : amountsIn(lines[i + 1])) : []);
  const cards = lines.filter(isCard).flatMap(amountsIn);
  const every = lines.filter((line) => !skip.test(line) && !/@/.test(line)).flatMap(amountsIn);
  const vatLine = lines.find((line) => /\b(vat|btw|tax)\b/i.test(line) && amountsIn(line).length);
  const vat = amountsIn(vatLine), labelled = totals.length ? totals : cards;
  const maybe = lines.flatMap((line, i) => isTotal(line) || isCard(line) ? [...looseAmounts(line), ...(/\d/.test(line) ? [] : looseAmounts(lines[i + 1]))] : []);
  return {
    strong: [...new Set([...labelled, ...maybe])], seenAmounts: [...new Set(every)],
    supplier: shopName(lines), date: parseReceiptDate(text, lines), subtotal: 0, vat: vat[vat.length - 1] || 0,
    total: labelled.length ? Math.max(...labelled) : every.length ? Math.max(...every) : 0, labelled: labelled.length > 0,
    items: lines.slice(0, 40),
  };
}
