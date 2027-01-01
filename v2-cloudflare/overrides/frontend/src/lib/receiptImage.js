// Gets a phone photo ready for reading: turns it upright, finds the slip on the table, removes shadows and
// makes the print dark on white. Everything happens on her own device.
async function decode(file) {
  if (typeof createImageBitmap === "function") { try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* older browsers: try an <img> */ } }
  const url = URL.createObjectURL(file);
  try { return await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("decode")); img.src = url; }); }
  finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
const canvasOf = (w, h) => { const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h)); return canvas; };
const sizeOf = (picture) => [picture.naturalWidth || picture.width, picture.naturalHeight || picture.height];
function draw(picture, [x, y, w, h], outW, outH) {
  const canvas = canvasOf(outW, outH), pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height); pen.imageSmoothingQuality = "high";
  pen.drawImage(picture, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return canvas;
}
function greyOf(canvas) {
  const { width: w, height: h } = canvas, data = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data, grey = new Float32Array(w * h);
  for (let i = 0, p = 0; i < grey.length; i++, p += 4) grey[i] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
  return { grey, w, h };
}
// Average of the square around every pixel, in one pass whatever its size.
function blur({ grey, w, h }, r) {
  const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += grey[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  for (let y = 0; y < h; y++) { const t = Math.max(0, y - r), b = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const l = Math.max(0, x - r), q = Math.min(w, x + r + 1); out[y * w + x] = (sum[b * (w + 1) + q] - sum[t * (w + 1) + q] - sum[b * (w + 1) + l] + sum[t * (w + 1) + l]) / ((b - t) * (q - l)); } }
  return out;
}
// The slip is normally the largest pale, smooth patch near the middle.
function findSlip(picture) {
  const [W, H] = sizeOf(picture), s = 360 / Math.max(W, H), small = greyOf(draw(picture, [0, 0, W, H], W * s, H * s)), { w, h } = small, soft = blur(small, 4);
  const hist = new Array(256).fill(0); for (const v of soft) hist[Math.min(255, Math.max(0, Math.round(v)))]++;
  let total = 0, all = soft.length, back = 0, part = 0, best = 0, cut = 128; for (let i = 0; i < 256; i++) total += i * hist[i];
  for (let i = 0; i < 256; i++) { back += hist[i]; if (!back || back === all) continue; part += i * hist[i]; const a = part / back, b = (total - part) / (all - back), gap = back * (all - back) * (a - b) ** 2; if (gap > best) { best = gap; cut = i; } }
  const seen = new Int32Array(w * h); let win = null, id = 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || soft[start] <= cut) continue;
    id++; const stack = [start]; seen[start] = id; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (stack.length) { const i = stack.pop(), x = i % w, y = (i - x) / w; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < seen.length && !seen[j] && soft[j] > cut) { seen[j] = id; stack.push(j); } }
    if (!win || n > win.n) win = { n, x0, x1, y0, y1, id };
  }
  const area = win && (win.x1 - win.x0 + 1) * (win.y1 - win.y0 + 1);
  if (!win || win.n < w * h * 0.06 || win.n < area * 0.5) return { box: [0, 0, W, H], edge: null };
  const x = win.x0 / s, y = win.y0 / s, box = [x, y, Math.min(W, (win.x1 + 1) / s) - x, Math.min(H, (win.y1 + 1) / s) - y];
  // Left and right edge of the slip on every row, so the table around a slanted slip can be wiped out.
  const left = [], right = [];
  for (let row = win.y0; row <= win.y1; row++) { let a = -1, b = -1; for (let col = win.x0; col <= win.x1; col++) if (seen[row * w + col] === win.id) { if (a < 0) a = col; b = col; } left.push(a < 0 ? null : (a - win.x0) / (win.x1 - win.x0 + 1)); right.push(a < 0 ? null : (b + 1 - win.x0) / (win.x1 - win.x0 + 1)); }
  return { box, edge: { left, right } };
}
// even = print against the light around it, so shadows and dark corners disappear.
function clean(canvas, edge, hard) {
  const g = greyOf(canvas), rows = edge?.left.length || 0;
  const spans = edge && Array.from({ length: g.h }, (_, y) => { const at = Math.min(rows - 1, Math.floor(y / g.h * rows)), near = [at - 1, at, at + 1].filter((i) => i >= 0 && i < rows && edge.left[i] !== null); return near.length ? [Math.max(...near.map((i) => edge.left[i])) * g.w + g.w * 0.008, Math.min(...near.map((i) => edge.right[i])) * g.w - g.w * 0.008] : [1, 0]; });
  // Outside the slip: take the paper's own shade, so its edge does not look like print.
  if (spans) for (let y = 0; y < g.h; y++) { const [a, b] = spans[y].map(Math.round); if (b <= a) { for (let x = 0; x < g.w; x++) g.grey[y * g.w + x] = y ? g.grey[(y - 1) * g.w + x] : 255; continue; } const shade = (from, way) => { let m = 0; for (let k = 0; k < 14; k++) m = Math.max(m, g.grey[y * g.w + Math.min(g.w - 1, Math.max(0, from + way * k))]); return m; }; const L = shade(a, 1), R = shade(b - 1, -1); for (let x = 0; x < a; x++) g.grey[y * g.w + x] = L; for (let x = b; x < g.w; x++) g.grey[y * g.w + x] = R; }
  const light = blur(g, Math.max(12, Math.round(g.w / 28))), out = canvasOf(g.w, g.h), pen = out.getContext("2d"), image = pen.createImageData(g.w, g.h);
  for (let i = 0, p = 0; i < g.grey.length; i++, p += 4) {
    const ratio = g.grey[i] / Math.max(12, light[i]), v = hard ? (ratio < 0.84 ? 0 : 255) : Math.max(0, Math.min(255, (ratio - 0.5) * 255 / 0.42));
    image.data[p] = image.data[p + 1] = image.data[p + 2] = v; image.data[p + 3] = 255;
  }
  pen.putImageData(image, 0, 0);
  return out;
}
export function turn(canvas, quarter) {
  const out = quarter % 2 ? canvasOf(canvas.height, canvas.width) : canvasOf(canvas.width, canvas.height), pen = out.getContext("2d");
  pen.translate(out.width / 2, out.height / 2); pen.rotate(quarter * Math.PI / 2); pen.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}
// Several versions of the same photo, made only when they are needed.
// "slip" cuts the slip out; "whole" keeps the full photo, for when a shadow makes the slip hard to find.
export async function prepareReceipt(file) {
  const picture = await decode(file), [W, H] = sizeOf(picture), found = findSlip(picture), made = {};
  const fit = ([x, y, w, h], wide) => { const scale = Math.min(2.5, wide / w, 3600 / h, Math.sqrt(5e6 / (w * h))); return draw(picture, [x, y, w, h], w * scale, h * scale); };
  const slip = () => (made.slip ||= fit(found.box, 1500)), whole = () => (made.whole ||= fit([0, 0, W, H], 1900));
  return { cut: Boolean(found.edge), slipSoft: () => clean(slip(), found.edge, false), slipHard: () => clean(slip(), found.edge, true), wholeSoft: () => clean(whole(), null, false), wholeHard: () => clean(whole(), null, true) };
}
// What is kept with the transaction: upright, clear, and small enough to upload on mobile data. iPhone HEIC photos become JPG.
export async function smallerPhoto(file) {
  if (file.type === "application/pdf" || (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size < 1500000)) return file;
  try {
    const picture = await decode(file), [W, H] = sizeOf(picture), s = Math.min(1, 2200 / Math.max(W, H)), canvas = draw(picture, [0, 0, W, H], W * s, H * s);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], `${String(file.name || "strokie").replace(/\.[a-z0-9]+$/i, "")}.jpg`, { type: "image/jpeg" }) : file;
  } catch { return file; }
}
