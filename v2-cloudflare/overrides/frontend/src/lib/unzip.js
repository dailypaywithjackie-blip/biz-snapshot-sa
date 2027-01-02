// Opens a ZIP file (an .xlsx is one) in the browser, without a library.
const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_X = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function table(lengths) {
  const count = new Uint16Array(16), start = new Uint16Array(16), symbols = new Uint16Array(lengths.length);
  for (const n of lengths) count[n]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) start[i] = start[i - 1] + count[i - 1];
  lengths.forEach((n, symbol) => { if (n) symbols[start[n]++] = symbol; });
  return { count, symbols };
}
const FIXED = [table([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]), table(Array(30).fill(5))];

export function inflate(input, size) {
  const out = new Uint8Array(size);
  let at = 0, buffer = 0, held = 0, pos = 0;
  const bits = (n) => {
    while (held < n) { if (pos >= input.length) throw new Error("zip"); buffer |= input[pos++] << held; held += 8; }
    const value = buffer & ((1 << n) - 1); buffer >>>= n; held -= n; return value;
  };
  const symbol = ({ count, symbols }) => {
    let code = 0, first = 0, index = 0;
    for (let n = 1; n < 16; n++) {
      code |= bits(1);
      if (code - first < count[n]) return symbols[index + code - first];
      index += count[n]; first = (first + count[n]) << 1; code <<= 1;
    }
    throw new Error("zip");
  };
  for (let last = 0; !last;) {
    last = bits(1); const type = bits(2);
    if (type === 0) {
      held = 0; buffer = 0;
      const n = input[pos] | (input[pos + 1] << 8); pos += 4;
      out.set(input.subarray(pos, pos + n), at); pos += n; at += n;
      continue;
    }
    if (type === 3) throw new Error("zip");
    let [literal, distance] = FIXED;
    if (type === 2) {
      const a = bits(5) + 257, b = bits(5) + 1, c = bits(4) + 4, first = Array(19).fill(0), all = [];
      for (let i = 0; i < c; i++) first[ORDER[i]] = bits(3);
      const code = table(first);
      while (all.length < a + b) {
        const s = symbol(code);
        if (s < 16) all.push(s);
        else { const value = s === 16 ? all[all.length - 1] : 0; for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n > 0; n--) all.push(value); }
      }
      literal = table(all.slice(0, a)); distance = table(all.slice(a, a + b));
    }
    for (let s = symbol(literal); s !== 256; s = symbol(literal)) {
      if (s < 256) { out[at++] = s; continue; }
      const n = LEN[s - 257] + bits(LEN_X[s - 257]), d = symbol(distance), back = DIST[d] + bits(d < 4 ? 0 : (d >> 1) - 1);
      for (let i = 0; i < n; i++, at++) out[at] = out[at - back];
    }
  }
  return out;
}

export function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("zip");
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), size = view.getUint32(at + 24, true);
    const n = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + n));
    files.set(name, () => {
      if (size > 150e6) throw new Error("big");
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.subarray(from, from + packed);
      return method === 0 ? data : inflate(data, size);
    });
    at += 46 + n + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return { has: (name) => files.has(name), text: (name) => (files.has(name) ? new TextDecoder().decode(files.get(name)()) : "") };
}
