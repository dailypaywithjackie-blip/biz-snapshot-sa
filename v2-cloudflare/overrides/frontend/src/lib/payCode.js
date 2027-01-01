// The Scan to Pay picture (SnapScan, Zapper, her bank...) made small enough to keep with her settings and to fit in a PDF.
export async function readPayCode(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file?.type || "")) throw new Error("type");
  const url = URL.createObjectURL(file);
  try {
    const picture = await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("type")); img.src = url; });
    const scale = Math.min(1, 720 / Math.max(picture.naturalWidth, picture.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
    const draw = canvas.getContext("2d");
    draw.fillStyle = "#fff"; draw.fillRect(0, 0, canvas.width, canvas.height); draw.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return { image: canvas.toDataURL("image/jpeg", 0.88), w: canvas.width, h: canvas.height };
  } finally { URL.revokeObjectURL(url); }
}
// Only ordinary web links are ever put on an invoice.
export function cleanPayLink(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  try { const link = new URL(/^[a-z]+:/i.test(text) ? text : `https://${text}`); if (link.protocol === "https:" && link.hostname.includes(".")) return link.href; } catch { /* not a link */ }
  return null;
}
