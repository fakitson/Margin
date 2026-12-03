// Draws the Margin icon as true pixel art and exports every size.
// Usage: node scripts/icons.mjs   (no dependencies)
//
// Each small size has its own hand-tuned pixel grid (16, 24, 32), so every
// pixel lands on a real screen pixel. Bigger files are those grids scaled up by
// whole numbers, which keeps the edges razor sharp.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const C = {
  body: "#C8461B",
  rim: "#EE7E40",     // top and left edge
  glint: "#FBB57C",   // top-left corner shine
  spark: "#FFEBD2",
  right: "#B03A14",
  base: "#E25E24",    // light line above the bottom edge
  edge: "#7F2611",    // bottom edge
  shadow: "#4A170C",  // drop shadow under lines and the note
  paper: "#FCE3CA",
  paperHi: "#FFF6EA",
  ink: "#8E6656",
};

// spec: grid size, corner insets per row, lines [row, xEnd], line start,
// note [x, y, w, h], scribble rows (inside the note), shine pixels.
const SPECS = {
  16: {
    n: 16, corner: [2, 1], x0: 3, t: 2,
    lines: [[4, 7], [7, 9], [10, 6]], mid: 1, shadow: false,
    note: [9, 5, 4, 6], scribbles: [], waves: [],
    shine: { glint: [[2, 1], [1, 2]], spark: [] },
    base: false,
  },
  24: {
    n: 24, corner: [2, 1], x0: 4, t: 2,
    lines: [[5, 10], [8, 11], [11, 13], [14, 10], [17, 12]], mid: 2,
    note: [14, 8, 6, 8], scribbles: [11, 14], waves: ["_^^_", "^^__"],
    shine: { glint: [[2, 1], [3, 1], [1, 2], [1, 3]], spark: [[2, 2]] },
    base: true,
  },
  32: {
    n: 32, corner: [3, 2, 1], x0: 6, t: 2,
    lines: [[7, 14], [11, 16], [15, 19], [19, 15], [23, 18]], mid: 2,
    note: [19, 10, 9, 11], scribbles: [13, 16, 19], waves: ["_^^^___", "___^^^_", "_^^^___"],
    shine: { glint: [[3, 1], [4, 1], [5, 1], [2, 2], [1, 3], [1, 4], [1, 5]], spark: [[3, 2], [2, 3], [4, 3]] },
    base: true,
  },
};

function draw(s) {
  const { n } = s, g = Array.from({ length: n }, () => Array(n).fill(null));
  const inset = (y) => s.corner[y] ?? s.corner[n - 1 - y] ?? 0;
  // Body with stepped round corners and a bevelled rim.
  for (let y = 0; y < n; y++) {
    const a = inset(y), b = n - 1 - inset(y);
    for (let x = a; x <= b; x++) g[y][x] = C.body;
  }
  for (let y = 0; y < n; y++) {
    const a = inset(y), b = n - 1 - inset(y);
    g[y][a] = C.rim; g[y][b] = C.right;
    // stair steps of the corner keep the rim colour of their side
    const prev = y > 0 ? inset(y - 1) : n, next = y < n - 1 ? inset(y + 1) : n;
    for (let x = a; x <= b; x++) {
      if (y === 0 || (y < n / 2 && x < prev && false)) g[y][x] = C.rim;
    }
    if (y < n / 2) for (let x = a; x < Math.min(prev, n / 2); x++) g[y][x] = C.rim;
    if (y < n / 2) for (let x = Math.max(n - prev, n / 2); x <= b; x++) g[y][x] = y === 0 ? C.rim : C.right;
    if (y >= n / 2) for (let x = a; x < Math.min(next, n / 2); x++) g[y][x] = C.edge;
    if (y >= n / 2) for (let x = Math.max(n - next, n / 2); x <= b; x++) g[y][x] = C.edge;
  }
  for (let x = inset(n - 1); x <= n - 1 - inset(n - 1); x++) g[n - 1][x] = C.edge;
  if (s.base) for (let x = inset(n - 2) + 1; x < n - 1 - inset(n - 2); x++) if (g[n - 2][x] === C.body) g[n - 2][x] = C.base;
  for (const [x, y] of s.shine.glint) g[y][x] = C.glint;
  for (const [x, y] of s.shine.spark) g[y][x] = C.spark;

  const put = (x, y, c) => { if (g[y] && g[y][x] !== undefined && g[y][x] !== null) g[y][x] = c; };
  // Paper mask: the lines plus the note (a card with clipped corners).
  const paper = new Map(), set = (x, y, hi) => paper.set(`${x},${y}`, hi);
  const [nx, ny, nw, nh] = s.note, midRow = s.lines[s.mid][0];
  for (const [y, xe] of s.lines) {
    const end = y === midRow ? nx : xe;
    for (let x = s.x0; x <= end; x++) for (let k = 0; k < s.t; k++) set(x, y + k, k === 0);
  }
  for (let y = ny; y < ny + nh; y++) for (let x = nx; x < nx + nw; x++) {
    const corner = (y === ny || y === ny + nh - 1) && (x === nx || x === nx + nw - 1);
    if (!corner) set(x, y, y === ny || (y === ny + 1 && (x === nx || x === nx + nw - 1)));
  }
  // Drop shadow: the same shape, one pixel down and right.
  if (s.shadow !== false) for (const k of paper.keys()) {
    const [x, y] = k.split(",").map(Number);
    if (!paper.has(`${x + 1},${y + 1}`)) put(x + 1, y + 1, C.shadow);
  }
  for (const [k, hi] of paper) { const [x, y] = k.split(",").map(Number); put(x, y, hi ? C.paperHi : C.paper); }
  // Scribbles: a small handwritten wave on each row.
  s.scribbles.forEach((r, j) => {
    const wave = s.waves[j % s.waves.length];
    for (let i = 0; i < wave.length; i++) if (wave[i] !== " ") put(nx + 1 + i, r - (wave[i] === "^" ? 1 : 0), C.ink);
  });
  return g;
}

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

// Minimal PNG writer (RGBA, no dependencies).
function png(g, scale = 1, pad = 0, shadow = false) {
  const n = g.length, size = n * scale + 2 * pad;
  const px = new Uint8Array(size * size * 4);
  if (shadow) {
    // Soft-edged pixel shadow for store artwork: one grid cell down.
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (g[y][x]) {
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const X = pad + x * scale + dx, Y = pad + (y + 1) * scale + dy;
        if (Y < size) { const i = (Y * size + X) * 4; px[i + 3] = 70; }
      }
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = g[y][x]; if (!c) continue;
    const [r, gg, b] = hex(c);
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = ((pad + y * scale + dy) * size + pad + x * scale + dx) * 4;
      px[i] = r; px[i + 1] = gg; px[i + 2] = b; px[i + 3] = 255;
    }
  }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; Buffer.from(px.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1); }
  const crcTable = Array.from({ length: 256 }, (_, k) => { let c = k; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// Vector master: the 32 grid as crisp squares.
function svg(g) {
  const n = g.length, rects = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n;) {
    const c = g[y][x]; if (!c) { x++; continue; }
    let w = 1; while (x + w < n && g[y][x + w] === c) w++;
    rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`); x += w;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="512" height="512" shape-rendering="crispEdges">\n${rects.join("\n")}\n</svg>\n`;
}

const g16 = draw(SPECS[16]), g24 = draw(SPECS[24]), g32 = draw(SPECS[32]);
const out = {
  "icons/16.png": png(g16),
  "icons/32.png": png(g32),
  "icons/48.png": png(g24, 2),
  "icons/128.png": png(g32, 4),
  "docs/icon.png": png(g32, 4),
  "art/store/chrome-128.png": png(g32, 3, 16, true), // 96px art + room, per Chrome Web Store
  "art/store/edge-300.png": png(g32, 9, 6),          // 288px art centred in 300
  "art/store/512.png": png(g32, 16),
  "art/margin.svg": svg(g32),
};
fs.mkdirSync(path.join(root, "art/store"), { recursive: true });
for (const [f, data] of Object.entries(out)) { fs.writeFileSync(path.join(root, f), data); console.log("wrote", f); }
if (process.argv.includes("--ascii")) for (const g of [g16, g24, g32]) console.log(g.map((r) => r.map((c) => c ? Object.keys(C).find((k) => C[k] === c)[0] : ".").join("")).join("\n") + "\n");
