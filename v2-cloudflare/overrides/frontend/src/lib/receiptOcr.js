// Browser-side OCR helper. Receipt pixels are processed in the browser by Tesseract.js.
// The library and English language data are downloaded from the public CDN on first use;
// no receipt image is uploaded to an OCR provider. PDF files use manual entry for now.
let tesseractPromise;
export async function readReceiptImage(file, onProgress = () => {}) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
    throw new Error("OCR currently supports JPG, PNG and WEBP images. For PDF receipts, enter the details manually.");
  }
  if (!tesseractPromise) {
    tesseractPromise = import(/* @vite-ignore */ "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js");
  }
  const TesseractModule = await tesseractPromise;
  const Tesseract = TesseractModule.default || TesseractModule;
  let worker;
  try {
    worker = await Tesseract.createWorker("eng", 1, {
      logger: (message) => {
        if (message.status === "recognizing text") onProgress(Math.round((message.progress || 0) * 100));
      },
    });
    const result = await worker.recognize(file);
    return result.data.text || "";
  } finally {
    if (worker) await worker.terminate();
  }
}

export function suggestReceiptFields(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const money = [];
  for (const line of lines) {
    const match = line.match(/(?:R\s*)?([0-9]{1,3}(?:[, ]?[0-9]{3})*(?:\.[0-9]{2})|[0-9]+\.[0-9]{2})\s*$/i);
    if (match) money.push(Number(match[1].replace(/[, ]/g, "")));
  }
  const totalLine = lines.find((line) => /\\b(total|amount due|grand total)\\b/i.test(line));
  const vatLine = lines.find((line) => /\\b(vat|tax)\\b/i.test(line));
  const parseAmount = (line, preferFirst = false) => {
    const matches = [...String(line || "").matchAll(/(?:R\\s*)?([0-9]{1,3}(?:[, ]?[0-9]{3})*(?:\\.[0-9]{2})|[0-9]+\\.[0-9]{2})/gi)];
    if (!matches.length) return 0;
    const selected = preferFirst ? matches[0] : matches[matches.length - 1];
    return Number(selected[1].replace(/[, ]/g, ""));
  };
  const dateMatch = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  let date = "";
  if (dateMatch) {
    date = dateMatch[1]
      ? `${dateMatch[1]}-${String(dateMatch[2]).padStart(2,"0")}-${String(dateMatch[3]).padStart(2,"0")}`
      : `${dateMatch[6]}-${String(dateMatch[5]).padStart(2,"0")}-${String(dateMatch[4]).padStart(2,"0")}`;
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
