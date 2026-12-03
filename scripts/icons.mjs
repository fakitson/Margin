// Draws the Margin icon and exports every PNG size from one place.
// Usage: node scripts/icons.mjs   (needs Playwright's Chromium)
//
// The 128 geometry is the master (art/margin.svg). Small sizes get their own
// pixel-snapped geometry so lines land on whole pixels and stay sharp.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ORANGE_TOP = "#D77655";
const ORANGE_BOTTOM = "#C4613E";
const CREAM = "#FFF9F4";

// Continuous-corner rounded square (superellipse), like an app icon.
function squircle(x, y, s, n = 5, steps = 360) {
  const r = s / 2, cx = x + r, cy = y + r, pts = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * 2 * Math.PI, c = Math.cos(t), si = Math.sin(t);
    pts.push([
      cx + r * Math.sign(c) * Math.abs(c) ** (2 / n),
      cy + r * Math.sign(si) * Math.abs(si) ** (2 / n),
    ]);
  }
  return "M" + pts.map(([a, b]) => `${a.toFixed(3)} ${b.toFixed(3)}`).join("L") + "Z";
}

// One spec per pixel size. All numbers are in that size's own pixels.
// lines: [y-top, x-end] for top, middle, bottom; t = line thickness;
// bubble: [x, y, w, h, radius]; neck = radius of the soft curve where the
// middle line flows into the bubble (0 = plain join).
const SPECS = {
  16: { x0: 2, t: 2, lines: [[3, 7], [7, 10], [11, 6]], bubble: [9, 5, 5, 6, 1.5], neck: 0 },
  32: { x0: 5, t: 2, lines: [[8, 15], [15, 20], [22, 14]], bubble: [19, 12, 8, 8, 2], neck: 1 },
  48: { x0: 8, t: 3, lines: [[13, 23], [22, 29], [31, 21]], bubble: [28, 17, 12, 13, 3.5], neck: 1.5 },
  128: { x0: 20, t: 8, lines: [[36, 62], [60, 78], [84, 58]], bubble: [76, 47, 32, 34, 9], neck: 4 },
};

function glyph(spec, k = 1) {
  const { x0, t, lines, bubble } = spec;
  const out = lines.map(([y, xe]) => {
    const h = t * k;
    return `<rect x="${x0 * k}" y="${y * k}" width="${(xe - x0) * k}" height="${h}" rx="${h / 2}"/>`;
  });
  const [bx, by, bw, bh, br] = bubble;
  out.push(`<rect x="${bx * k}" y="${by * k}" width="${bw * k}" height="${bh * k}" rx="${br * k}"/>`);
  const n = spec.neck, cy = by + bh / 2, f = (v) => +(v * k).toFixed(3);
  if (n) {
    // Concave fillets above and below the join, so line and bubble read as one shape.
    const a = cy - t / 2, b = cy + t / 2;
    out.push(`<path d="M${f(bx - n)} ${f(a)}Q${f(bx)} ${f(a)} ${f(bx)} ${f(a - n)}L${f(bx + 1)} ${f(a - n)}L${f(bx + 1)} ${f(b + n)}` +
      `L${f(bx)} ${f(b + n)}Q${f(bx)} ${f(b)} ${f(bx - n)} ${f(b)}Z"/>`);
  }
  return out.join("");
}

// size = output pixels; spec drawn on a box of `grid` px, scaled by k.
function svg(size, { pad = 0, shadow = false } = {}) {
  const grid = SPECS[size] ? size : 128;
  const spec = SPECS[grid];
  const inner = size - 2 * pad, k = inner / grid;
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${ORANGE_TOP}"/><stop offset="1" stop-color="${ORANGE_BOTTOM}"/></linearGradient>` +
    (shadow ? `<filter id="s" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="${size / 64}" stdDeviation="${size / 48}" flood-color="#000" flood-opacity=".22"/></filter>` : "") +
    `</defs>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${defs}` +
    `<g${shadow ? ' filter="url(#s)"' : ""}><path d="${squircle(pad, pad, inner, grid <= 16 ? 4 : 5)}" fill="url(#g)"/></g>` +
    `<g transform="translate(${pad} ${pad})" fill="${CREAM}">${glyph(spec, k)}</g></svg>`;
}

const outputs = [
  // Extension icons (toolbar, extensions page, store listing from the manifest).
  ["icons/16.png", svg(16)],
  ["icons/32.png", svg(32)],
  ["icons/48.png", svg(48)],
  ["icons/128.png", svg(128)],
  // Store artwork: Chrome Web Store wants 96px art inside 128 with room for a shadow.
  ["art/store/chrome-128.png", svg(128, { pad: 16, shadow: true })],
  ["art/store/edge-300.png", svg(300)],
  ["art/store/512.png", svg(512)],
  // Landing page favicon / header.
  ["docs/icon.png", svg(128)],
];

fs.mkdirSync(path.join(root, "art/store"), { recursive: true });
fs.writeFileSync(path.join(root, "art/margin.svg"), svg(128).replace(/(\d+\.\d{2})\d+/g, "$1") + "\n");

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, markup] of outputs) {
  const size = Number(markup.match(/width="(\d+)"/)[1]);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
  await page.locator("svg").screenshot({ path: path.join(root, file), omitBackground: true });
  console.log("wrote", file);
}
await browser.close();
