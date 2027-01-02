import { unzip } from "@/lib/unzip";

// Reads .xlsx and .csv into plain sheets: { name, rows, money }.
// A date cell becomes "2026-03-05". "money" remembers cells shown as dollars, euros or pounds: "row,column" -> "USD".
const MAX_ROWS = 20000;
const all = (node, tag) => Array.from(node.getElementsByTagNameNS("*", tag));
const xml = (text) => new DOMParser().parseFromString(text, "application/xml");
const colIndex = (ref) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };
const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const isDateFormat = (code) => /[ymd]/i.test(String(code).replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "")) && !/general/i.test(code);

export function foreignMoney(text) {
  const clean = String(text).replace(/\[\$(R|ZAR|-)[^\]]*\]/gi, "");
  const sign = clean.match(/\[\$(US\$|USD|\$|€|EUR|£|GBP)/i)?.[1] || clean.replace(/\[\$[^\]]*\]/g, "").match(/US\$|USD|\$|€|EUR|£|GBP/i)?.[0];
  return !sign ? "" : /€|EUR/i.test(sign) ? "EUR" : /£|GBP/i.test(sign) ? "GBP" : "USD";
}

export function splitCsv(text, delimiter) {
  const lines = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (ch === delimiter && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell.trim()); cell = ""; lines.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell.trim()); lines.push(row);
  return lines;
}

function readXlsx(bytes) {
  let zip;
  try { zip = unzip(bytes); } catch { throw new Error("damaged"); }
  if (!zip.has("xl/workbook.xml")) throw new Error("type");
  const book = xml(zip.text("xl/workbook.xml"));
  const early = /^(1|true)$/.test(all(book, "workbookPr")[0]?.getAttribute("date1904") || "");
  const links = new Map(all(xml(zip.text("xl/_rels/workbook.xml.rels")), "Relationship").map((link) => [link.getAttribute("Id"), link.getAttribute("Target")]));
  const plain = (node) => all(node, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("");
  const shared = zip.has("xl/sharedStrings.xml") ? all(xml(zip.text("xl/sharedStrings.xml")), "si").map(plain) : [];
  const styles = zip.has("xl/styles.xml") ? xml(zip.text("xl/styles.xml")) : null;
  const codes = new Map(styles ? all(styles, "numFmt").map((item) => [item.getAttribute("numFmtId"), item.getAttribute("formatCode") || ""]) : []);
  const formats = styles ? all(all(styles, "cellXfs")[0] || styles, "xf").map((xf) => {
    const id = xf.getAttribute("numFmtId") || "0", code = codes.get(id);
    return { date: code === undefined ? DATE_IDS.has(Number(id)) : isDateFormat(code), money: code === undefined ? "" : foreignMoney(code) };
  }) : [];
  const day = (serial) => new Date(Math.round((Math.floor(serial) + (early ? 1462 : 0) - 25569) * 86400000)).toISOString().slice(0, 10);

  return all(book, "sheet").filter((sheet) => !/hidden/i.test(sheet.getAttribute("state") || "")).map((sheet) => {
    const id = Array.from(sheet.attributes).find((item) => item.localName === "id" && item.name !== "id")?.value;
    const target = String(links.get(id) || "").replace(/^\/?(xl\/)?/, "xl/");
    const rows = [], money = {};
    if (zip.has(target)) {
      let next = 0;
      for (const line of all(xml(zip.text(target)), "row")) {
        const r = Number(line.getAttribute("r") || next + 1) - 1; next = r + 1;
        if (r >= MAX_ROWS) break;
        const cells = []; let following = 0;
        for (const cell of Array.from(line.childNodes).filter((node) => node.localName === "c")) {
          const ref = cell.getAttribute("r"), c = ref ? colIndex(ref) : following; following = c + 1;
          const type = cell.getAttribute("t"), raw = all(cell, "v")[0]?.textContent ?? "", format = formats[Number(cell.getAttribute("s") || 0)] || {};
          let value = "";
          if (type === "s") value = shared[Number(raw)] ?? "";
          else if (type === "inlineStr") value = plain(cell);
          else if (type === "str") value = raw;
          else if (type === "d") value = raw.slice(0, 10);
          else if (type === "e" || type === "b" || raw === "") value = "";
          else { const number = Number(raw); value = format.date && number >= 1 && number < 2958466 ? day(number) : number; }
          if (typeof value === "string") value = value.replace(/\s+/g, " ").trim();
          if (value !== "") { const sign = typeof value === "number" ? format.money : /\d/.test(value) ? foreignMoney(value) : ""; if (sign) money[`${r},${c}`] = sign; }
          cells[c] = value;
        }
        rows[r] = Array.from(cells, (value) => value ?? "");
      }
    }
    return { name: sheet.getAttribute("name") || "", rows: Array.from(rows, (row) => row || []), money };
  });
}

export async function readSpreadsheet(file) {
  if (file.size > 25e6) throw new Error("big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new Error("empty");
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error("old");
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (/\.(pdf|jpe?g|png|webp|heic|docx?|numbers|ods|gif)$/i.test(file.name) || (bytes[0] === 0x25 && bytes[1] === 0x50)) throw new Error("type");
  let text;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder("utf-16le").decode(bytes);
  else { try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); } }
  text = text.replace(/^\uFEFF/, "");
  const sample = text.split(/\r?\n/).slice(0, 20).join("\n");
  const delimiter = [";", "\t", ","].map((ch) => [ch, sample.split(ch).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = splitCsv(text, delimiter).slice(0, MAX_ROWS), money = {};
  rows.forEach((row, r) => row.forEach((value, c) => { const sign = /\d/.test(value) ? foreignMoney(value) : ""; if (sign) money[`${r},${c}`] = sign; }));
  return [{ name: file.name.replace(/\.[^.]+$/, ""), rows, money }];
}
