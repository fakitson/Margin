// A very long website (a law, a book on one page): Margin must not make it slow while you read, and a
// double-click at its end is as quick as at its start. (Offline.) Run: node test/e2e-long-page.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.resolve(here, "..");
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-long-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions; // ("every website", as if you'd said yes)
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => {
  for (const end = Date.now() + ms; ; await pause(50)) {
    const v = await Promise.resolve(f()).catch(() => null);
    if (v || Date.now() > end) return v;
  }
};
let failed = 0;
const ok = (c, name, info) => {
  if (!c) failed++;
  console.log(`${c ? "PASS" : "FAIL"}  ${name}${c || info === undefined ? "" : `  ${JSON.stringify(info).slice(0, 700)}`}`);
};

const BUILDERS = "Builders put up fewer new flats when they earn less from them,";
const LONG = Array.from({ length: 20000 }, (_, i) => (i % 3 === 1 ? `<p>Paragraph ${i} says that <em>rent control</em> keeps rents down for people who already have a flat. ${BUILDERS} as study ${i} found.</p>` : `<h2>Section ${i}</h2>`)).join("");
const page0 = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><style>body{font:18px/1.6 system-ui;margin:40px 0 0 100px;width:640px}</style><h1>${title}</h1>${body}`;
const PAGES = { "/law": page0("The whole law", `<article>${LONG}</article>`), "/late": page0("Rent control", "<div id=x><p>One moment.</p></div>") };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-long-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => (res.writeHead(200, { "content-type": "text/html; charset=utf-8" }), res.end(PAGES[req.url] || "")));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-long-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP news.example:443 127.0.0.1:${server.address().port},MAP * ~NOTFOUND`],
});
try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, syncOn: false, dblUses: 9 }));
  await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "margin-page")));
  const late = await ctx.newPage(); // (for the end: it opens now, and its article comes much later)
  await late.goto("https://news.example/late");
  const opened = Date.now();
  const page = await ctx.newPage();
  const errors = [];
  for (const p of [page, late]) p.on("pageerror", (e) => errors.push(e.message));
  // every time the page couldn't answer for 50 ms or more
  await page.addInitScript(() => {
    window.stuck = [];
    new PerformanceObserver((l) => stuck.push(...l.getEntries().map((x) => Math.round(x.duration)))).observe({ type: "longtask" });
  });
  await page.goto("https://news.example/law");
  await page.waitForSelector("margin-page", { state: "attached", timeout: 8000 });

  // ---------- nobody does anything ----------
  await pause(3500);
  await page.evaluate("stuck.length = 0");
  await pause(6000);
  const stuck = await page.evaluate("stuck");
  ok(stuck.reduce((a, b) => a + b, 0) < 250, "you just read: Margin keeps out of the way", stuck);

  // ---------- a double-click at its end ----------
  const at = await page.evaluate(() => {
    const p = [...document.querySelectorAll("p")].at(-20);
    p.scrollIntoView({ block: "center", behavior: "instant" });
    const b = p.getBoundingClientRect();
    return [b.x + 300, b.y + 14];
  });
  await pause(1500);
  await page.evaluate(() =>
    addEventListener("dblclick", () => {
      const from = performance.now();
      const look = () => ((document.querySelector("margin-page").shadowRoot.querySelector(".card.asking") || { offsetHeight: 0 }).offsetHeight > 20 ? (window.took = Math.round(performance.now() - from)) : requestAnimationFrame(look));
      look();
    }, { capture: true, once: true }));
  await page.mouse.move(at[0] - 60, at[1]);
  await page.mouse.dblclick(...at);
  const took = await until(() => page.evaluate("window.took"), 15000);
  ok(took && took < 600, "a double-click after thousands of headings: the question box is there at once", took);
  await page.keyboard.type("why");
  ok(await page.evaluate(() => { const f = document.querySelector("margin-page").shadowRoot.activeElement; return /why/.test(f && (f.value || f.textContent)); }), "...and takes what you type");
  console.log(`      (${took} ms)`);

  // ---------- the article comes long after the page ----------
  await pause(Math.max(0, 17000 - (Date.now() - opened)));
  const chip = () => late.evaluate(() => (document.querySelector("margin-page")?.shadowRoot.querySelector(".sumchip") || {}).textContent || "");
  await late.bringToFront();
  ok(!(await chip()), "a page with nothing to read: no Summarise button");
  await late.evaluate((words) => {
    document.getElementById("x").innerHTML = `<script type="application/ld+json">{"@type":"Recipe"}</${"script"}>` + `<p>${words} and so on, and so on, until it's enough.</p>`.repeat(6);
  }, BUILDERS);
  ok(/recipe/i.test((await until(chip, 9000)) || ""), "...what it's about comes late: the button does, too", await chip());
  ok(!errors.length, "no errors on the page", errors);
} catch (e) {
  ok(false, "the test ran to its end", String((e && e.stack) || e));
} finally {
  await ctx.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : "\nall good");
process.exit(failed ? 1 : 0);
