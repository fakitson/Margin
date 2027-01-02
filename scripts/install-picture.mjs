// docs/install.png: the two buttons you press to install Margin, on the browser's own extensions page.
// Run: node scripts/install-picture.mjs (needs Playwright's Chromium)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [W, H] = [860, 124];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-install-")), { channel: "chromium", headless: true, viewport: { width: W, height: 500 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto("chrome://extensions");
await page.waitForTimeout(800);
const at = await page.evaluate(async () => {
  const bar = document.querySelector("extensions-manager").shadowRoot.querySelector("extensions-toolbar").shadowRoot;
  const dev = bar.querySelector("#devMode");
  if (!dev.checked) dev.click();
  await new Promise((r) => setTimeout(r, 800));
  const logo = bar.querySelector("cr-toolbar").shadowRoot.querySelector("picture, #product-logo, img");
  if (logo) logo.style.visibility = "hidden"; // (a test browser's logo)
  document.activeElement.blur();
  return ["#devMode", "#loadUnpacked"].map((s) => {
    const b = bar.querySelector(s).getBoundingClientRect();
    return [b.x, b.y, b.width, b.height];
  });
});
await page.waitForTimeout(300);
const shot = (await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H } })).toString("base64");
const [[dx, dy, dw, dh], [lx, ly, lw, lh]] = at;
const ring = (x, y, w, h) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border:3px solid #c8461b;border-radius:999px;box-sizing:border-box"></div>`;
const n = (t, x, y) => `<div style="position:absolute;left:${x}px;top:${y}px;width:26px;height:26px;border-radius:50%;background:#c8461b;color:#fff;font:700 15px/26px Inter,system-ui,sans-serif;text-align:center">${t}</div>`;
const card = await ctx.newPage();
await card.setViewportSize({ width: W, height: H });
await card.setContent(`<body style="margin:0;background:#fff url(data:image/png;base64,${shot}) 0 0/${W}px ${H}px no-repeat;position:relative;height:${H}px;overflow:hidden">
${ring(dx - 124, dy - 11, dw + 134, dh + 22)}${n(1, dx - 158, dy - 5)}
${ring(lx - 5, ly - 5, lw + 10, lh + 10)}${n(2, lx + lw - 8, ly - 17)}</body>`);
await card.waitForTimeout(200);
await card.screenshot({ path: path.join(root, "docs/install.png") });
await ctx.close();
