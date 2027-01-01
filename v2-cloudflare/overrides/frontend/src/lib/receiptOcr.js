import { chosenLanguage } from "@/lib/serverText";
const say = (af, en) => (chosenLanguage() === "en" ? en : af);
import { parseAmount } from "@/lib/bankImport";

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

export async function readReceiptImage(file, onProgress = () => {}) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
    throw new Error(say("Die app kan JPG-, PNG- en WEBP-foto's lees. Tik PDF-strokies self in.", "The app can read JPG, PNG and WEBP photos. Enter PDF receipts yourself."));
  }
  const Tesseract = await loadTesseract();
  if (typeof Tesseract.recognize !== "function") {
    throw new Error(say("Die strokieleser het nie reg gelaai nie. Herlaai die bladsy en probeer weer.", "The receipt reader did not load properly. Reload the page and try again."));
  }

  // Use the supported one-shot API. It manages its worker internally and avoids
  // relying on a possibly incompatible worker object from an older cached CDN build.
  const result = await Tesseract.recognize(file, "eng", {
    logger: (message) => {
      if (message.status === "recognizing text") {
        onProgress(Math.round((message.progress || 0) * 100));
      }
    },
  });
  return result?.data?.text || "";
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
  return [...String(line || "").matchAll(/(?:R\s*)?(\d{1,3}(?:[ ,]\d{3})+[.,]\d{2}|\d+[.,]\d{2})(?!\d)/gi)].map((match) => Math.abs(parseAmount(match[1])));
}
export function suggestReceiptFields(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const isTotal = (line) => /\b(total|totaal|amount\s*due|balance\s*due)\b/i.test(line) && !/sub\s*-?\s*tot|subtot|saving|discount|items|vat|btw|tax/i.test(line);
  // The amount can stand on the line after the word "Total".
  const totals = lines.flatMap((line, i) => isTotal(line) ? (amountsIn(line).length ? amountsIn(line) : amountsIn(lines[i + 1])) : []);
  const every = lines.filter((line) => !/\b(change|tendered|cash|kleingeld)\b/i.test(line)).flatMap(amountsIn);
  const vatLine = lines.find((line) => /\b(vat|btw|tax)\b/i.test(line) && amountsIn(line).length);
  const vat = amountsIn(vatLine);
  return {
    supplier: shopName(lines),
    date: parseReceiptDate(text, lines),
    subtotal: 0,
    vat: vat[vat.length - 1] || 0,
    total: totals.length ? Math.max(...totals) : every.length ? Math.max(...every) : 0,
    items: lines.slice(0, 40),
  };
}
