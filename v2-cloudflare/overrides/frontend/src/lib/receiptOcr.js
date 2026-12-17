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
  const dateMatch = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  let date = "";
  if (dateMatch) {
    date = dateMatch[1]
      ? `${dateMatch[1]}-${String(dateMatch[2]).padStart(2, "0")}-${String(dateMatch[3]).padStart(2, "0")}`
      : `${dateMatch[6]}-${String(dateMatch[5]).padStart(2, "0")}-${String(dateMatch[4]).padStart(2, "0")}`;
  }
  return {
    supplier: lines.slice(0, 3).join(" ").slice(0, 120),
    date,
    subtotal: 0,
    vat: parseAmount(vatLine),
    total: parseAmount(totalLine, true) || (money.length ? money[money.length - 1] : 0),
    items: lines.slice(0, 40),
  };
}
