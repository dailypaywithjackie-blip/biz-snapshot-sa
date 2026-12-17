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
          reject(new Error("Tesseract.js het gelaai, maar createWorker ontbreek."));
        }
      };
      script.onerror = () => reject(new Error("Tesseract.js kon nie vanaf die CDN gelaai word nie. Kontroleer jou internetverbinding en probeer weer."));
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

export async function readReceiptImage(file, onProgress = () => {}) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
    throw new Error("OCR ondersteun tans JPG-, PNG- en WEBP-beelde. Tik PDF-strokies se besonderhede handmatig in.");
  }
  const Tesseract = await loadTesseract();
  if (typeof Tesseract.recognize !== "function") {
    throw new Error("Die OCR-program het nie korrek gelaai nie. Herlaai die bladsy en probeer weer.");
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
    let match = line.match(/\b(20\d{2}|\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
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

export function suggestReceiptFields(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const money = [];
  for (const line of lines) {
    const matches = [...line.matchAll(/(?:R\s*)?([0-9]{1,3}(?:[, ]?[0-9]{3})*(?:[.,][0-9]{2})|[0-9]+[.,][0-9]{2})/gi)];
    if (matches.length) {
      const match = matches[matches.length - 1];
      money.push(Number(match[1].replace(/[, ]/g, "").replace(",", ".")));
    }
  }
  const totalLine = lines.find((line) => /\b(total|amount due|grand total)\b/i.test(line));
  const vatLine = lines.find((line) => /\b(vat|tax)\b/i.test(line));
  const parseAmount = (line, preferFirst = false) => {
    const matches = [...String(line || "").matchAll(/(?:R\s*)?([0-9]{1,3}(?:[, ]?[0-9]{3})*(?:[.,][0-9]{2})|[0-9]+[.,][0-9]{2})/gi)];
    if (!matches.length) return 0;
    const selected = preferFirst ? matches[0] : matches[matches.length - 1];
    return Number(selected[1].replace(/[, ]/g, "").replace(",", "."));
  };
  const date = parseReceiptDate(text, lines);
  return {
    supplier: lines.slice(0, 3).join(" ").slice(0, 120),
    date,
    subtotal: 0,
    vat: parseAmount(vatLine),
    total: parseAmount(totalLine, true) || (money.length ? money[money.length - 1] : 0),
    items: lines.slice(0, 40),
  };
}
