// Makes a small, real PDF of an invoice in the browser, so it can be attached in WhatsApp or email.
// Uses the two Helvetica fonts every PDF reader has. Character widths (code 32 to 255) are needed to line figures up on the right.
const WIDTHS = { F1: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,278,222,556,333,1000,556,556,333,1000,667,333,1000,278,611,278,278,222,222,333,333,350,556,1000,333,1000,500,333,944,278,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500], F2: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,278,278,556,500,1000,556,556,333,1000,667,333,1000,278,611,278,278,278,278,500,500,350,556,1000,333,1000,556,333,944,278,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556] };
const SPECIAL = { "€": 128, "‚": 130, "„": 132, "…": 133, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "™": 153, "−": 45 };
const codes = (text) => [...String(text ?? "").normalize("NFC").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\p{Extended_Pictographic}|\ufe0f|\u200d/gu, "")].map((c) => SPECIAL[c] || (c.codePointAt(0) >= 32 && c.codePointAt(0) < 256 && !(c.codePointAt(0) > 126 && c.codePointAt(0) < 160) ? c.codePointAt(0) : c === "\t" ? 32 : 63));
const width = (text, font, size) => codes(text).reduce((sum, code) => sum + WIDTHS[font][code - 32], 0) * size / 1000;
const literal = (text) => codes(text).map((code) => code === 40 || code === 41 || code === 92 ? `\\${String.fromCharCode(code)}` : code > 126 ? `\\${code.toString(8).padStart(3, "0")}` : String.fromCharCode(code)).join("");

function wrap(text, font, size, max) {
  const out = [];
  for (const paragraph of String(text ?? "").split(/\r?\n/)) {
    let line = "";
    for (let word of paragraph.split(/\s+/)) {
      while (width(word, font, size) > max) { let n = word.length; while (n > 1 && width(word.slice(0, n), font, size) > max) n--; if (line) { out.push(line); line = ""; } out.push(word.slice(0, n)); word = word.slice(n); }
      const next = line ? `${line} ${word}` : word;
      if (width(next, font, size) > max) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

// view: every text already in the chosen language and every amount already formatted.
export function invoicePdf(view) {
  const W = 595, H = 842, M = 48, R = W - M, GREEN = "0.027 0.357 0.239", INK = "0.15 0.21 0.17", GREY = "0.37 0.43 0.39";
  const pages = [], links = []; let page, y;
  const start = () => { page = []; pages.push(page); y = H - M; };
  const put = (text, x, font = "F1", size = 10, color = INK, right = false) => page.push(`BT ${color} rg /${font} ${size} Tf ${(right ? x - width(text, font, size) : x).toFixed(2)} ${y.toFixed(2)} Td (${literal(text)}) Tj ET`);
  const rule = (at, thick = 0.6, color = "0.85 0.89 0.86") => page.push(`${color} RG ${thick} w ${M} ${at.toFixed(2)} m ${R} ${at.toFixed(2)} l S`);
  const room = (need) => { if (y - need < M) { start(); return true; } return false; };
  start();
  // Who it is from
  const top = y; y -= 14;
  for (const line of wrap(view.business, "F2", 19, 320)) { put(line, M, "F2", 19, GREEN); y -= 22; }
  for (const line of wrap(view.contact, "F1", 10, 320)) if (line) { put(line, M); y -= 14; }
  const left = y; y = top - 14; put(view.title, R, "F2", 16, INK, true); y -= 17; put(view.number, R, "F1", 11, INK, true);
  y = Math.min(left, y - 8) - 4; rule(y, 2.4, GREEN); y -= 26;
  // Who it is for
  const metaTop = y; let lowest = y;
  for (const [x, label, lines, max] of [[M, view.toLabel, [view.to, view.toContact], 230], [300, view.dateLabel, [view.date], 110], [425, view.dueLabel, [view.due], 122]]) {
    if (!lines[0]) continue;
    y = metaTop; put(label, x, "F1", 9, GREY); y -= 15;
    lines.filter(Boolean).forEach((text, i) => { for (const line of wrap(text, i ? "F1" : "F2", i ? 9 : 11, max)) { put(line, x, i ? "F1" : "F2", i ? 9 : 11); y -= 14; } });
    lowest = Math.min(lowest, y);
  }
  y = lowest - 18;
  const head = () => { put(view.heads[0], M, "F2", 9, GREY); put(view.heads[1], 345, "F2", 9, GREY, true); put(view.heads[2], 445, "F2", 9, GREY, true); put(view.heads[3], R, "F2", 9, GREY, true); y -= 8; rule(y); y -= 17; };
  head();
  for (const row of view.items) {
    const lines = wrap(row[0], "F1", 10, 235);
    if (room(lines.length * 14 + 14)) { y -= 10; head(); }
    put(row[1], 345, "F1", 10, INK, true); put(row[2], 445, "F1", 10, INK, true); put(row[3], R, "F1", 10, INK, true);
    for (const line of lines) { put(line, M); y -= 14; }
    y += 5; rule(y); y -= 17;
  }
  room(30 + view.sums.length * 22); y -= 6;
  view.sums.forEach(([label, amount], i) => {
    const last = i === view.sums.length - 1;
    if (last) { y -= 8; page.push(`0.89 0.96 0.92 rg 310 ${(y - 10).toFixed(2)} ${R - 310} 30 re f`); }
    put(label, 320, last ? "F2" : "F1", last ? 13 : 10, last ? GREEN : INK); put(amount, R - 8, "F2", last ? 13 : 10, last ? GREEN : INK, true); y -= last ? 36 : 19;
  });
  const block = (label, text) => {
    if (!text) return;
    const lines = wrap(text, "F1", 11, R - M);
    room(Math.min(lines.length, 10) * 15 + 24);
    if (label) { put(label, M, "F2", 10, GREY); y -= 17; }
    for (const line of lines) { room(15); put(line, M, "F1", 11); y -= 15; }
    y -= 12;
  };
  // Bank details on the left, the Scan to Pay code on the right.
  const code = view.code?.image ? { ...view.code, hex: [...atob(view.code.image.split(",")[1])].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("") } : null;
  if (code) {
    const fit = 135 / Math.max(code.w, code.h), cw = code.w * fit, ch = code.h * fit, lines = view.bank ? wrap(view.bank, "F1", 11, R - M - 190) : [];
    room(Math.max(ch + 24, lines.length * 15 + 24));
    const begin = y, x = lines.length ? R - 135 : M;
    put(view.codeLabel, x, "F2", 10, GREY); y -= 8 + ch;
    page.push(`q ${cw.toFixed(2)} 0 0 ${ch.toFixed(2)} ${x} ${y.toFixed(2)} cm /Im1 Do Q`);
    const end = y; y = begin;
    if (lines.length) { put(view.bankLabel, M, "F2", 10, GREY); y -= 17; for (const line of lines) { put(line, M, "F1", 11); y -= 15; } }
    y = Math.min(y, end) - 20;
  } else block(view.bankLabel, view.bank);
  if (view.payLink) {
    room(34); put(view.payLabel, M, "F2", 10, GREY); y -= 16;
    for (const line of wrap(view.payLink, "F1", 11, R - M)) { room(15); put(line, M, "F1", 11, GREEN); links.push({ page: pages.length - 1, box: [M, y - 3, M + width(line, "F1", 11), y + 11], url: view.payLink }); y -= 15; }
    y -= 12;
  }
  block("", view.notes);

  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`, ...["Helvetica", "Helvetica-Bold"].map((name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`), `<< /Title (${literal(`${view.title} ${view.number}`)}) /Producer (Biz Snapshot SA) >>`];
  const picture = code ? 6 + pages.length * 2 : 0;
  pages.forEach((body, index) => {
    const mine = links.filter((link) => link.page === index).map(({ box, url }) => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${box.map((n) => n.toFixed(1)).join(" ")}] /A << /S /URI /URI (${literal(url)}) >> >>`);
    const stream = body.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${picture ? ` /XObject << /Im1 ${picture} 0 R >>` : ""} >>${mine.length ? ` /Annots [${mine.join(" ")}]` : ""} /Contents ${objects.length + 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  if (code) objects.push(`<< /Type /XObject /Subtype /Image /Width ${code.w} /Height ${code.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${code.hex.length + 1} >>\nstream\n${code.hex}>\nendstream`);
  let out = "%PDF-1.4\n"; const offsets = [];
  objects.forEach((object, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out); // only plain ASCII above, so positions in bytes are right
}
