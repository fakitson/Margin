// A website changes under your notes: a section closes (there are many ways to), a tab goes, a feed drops
// what you scrolled past, a page draws itself anew. A note shows when its line does, beside it, and
// never at a line that isn't its own. (Offline.) Run: node test/e2e-changes.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-changes-ext-"));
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

const LINES = ["Rent control keeps rents down for people who already have a flat.", "Builders put up fewer new flats when they earn less from them.", "The queue for a flat in the city is now nine years long."];
const LATER = "This line comes after the section and is always here to read.";
const SITE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Rent</title><style>body{font:18px/1.6 system-ui;margin:40px 0 0 100px;width:640px}</style><h1>Rent control</h1><p>First some words about flats that are always here.</p><details open><summary>The story</summary><div id="in"><div id="x">${LINES.map((l) => `<p>${l}</p>`).join("")}</div></div></details><p>${LATER}</p>${Array.from({ length: 40 }, (_, i) => `<p>Some more text, number ${i}, about flats and their rents in the city.</p>`).join("")}</html>`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-changes-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
let served = (html) => html; // (the page as the site sends it)
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => (res.writeHead(200, { "content-type": "text/html; charset=utf-8" }), res.end(served(SITE))));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-changes-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP news.example:443 127.0.0.1:${server.address().port},MAP * ~NOTFOUND`],
});
try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const url = "https://news.example/rent";
  const note = (id, quote, a) => ({ id, url, at: "", quote, before: "", title: id, created: Date.now(), turns: [{ q: "Why?", a }] });
  await sw.evaluate(([k, v]) => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, summaryChip: false, syncOn: false, dblUses: 9, [k]: v }), [`margin-web:${url}`, { title: "Rent", url, updated: Date.now(), notes: [note("INSIDE", LINES[1], "They earn less from it."), note("AFTER", LATER, "So it is.")] }]);
  await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "margin-page")));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector("margin-page", { state: "attached", timeout: 8000 });
  await page.evaluate(() => (window.x = document.getElementById("x")));
  // both notes, as you see them, and how far each is below the top of its line (null: that isn't there)
  const see = () =>
    page.evaluate(([inside, after]) => {
      const r = document.querySelector("margin-page").shadowRoot;
      const out = { wires: r.querySelectorAll(".wires g > path").length };
      for (const [name, text] of [["INSIDE", inside], ["AFTER", after]]) {
        const card = [...r.querySelectorAll(".card")].find((c) => c.textContent.includes(name));
        if (!card) continue;
        const b = card.getBoundingClientRect();
        const s = getComputedStyle(card);
        const line = [...document.querySelectorAll("p")].find((p) => p.textContent === text);
        out[name] = { seen: s.visibility !== "hidden" && s.display !== "none" && b.width > 0, x: Math.round(b.left), y: Math.round(b.top), by: line ? Math.round(b.top - line.getBoundingClientRect().top) : null };
      }
      return out;
    }, [LINES[1], LATER]);
  const beside = (n) => n && n.seen && n.x > 640 && n.x < 900 && Math.abs(n.by) < 40;
  await until(async () => (await see()).AFTER);
  const since = Date.now();
  await page.evaluate(() => document.querySelector("margin-page").shadowRoot.querySelectorAll(".dot").forEach((d) => d.click()));
  let [s, a, b] = [];
  s = await until(async () => ((s = await see()), beside(s.INSIDE) && beside(s.AFTER) && s));
  ok(s, "two notes, each beside its line", await see());

  // ---------- its text is shut away ----------
  const WAYS = {
    "a closed section": ["document.querySelector('details').open = false", "document.querySelector('details').open = true"],
    "a tab that's put away": ["x.style.display = 'none'", "x.style.display = ''"],
    "an accordion (no height)": ["x.style.cssText = 'overflow:hidden;height:0'", "x.style.cssText = ''"],
    "one that fades, too": ["x.style.cssText = 'overflow:hidden;max-height:0;opacity:0'", "x.style.cssText = ''"],
    "Show less": ["x.style.cssText = 'overflow:hidden;height:50px'", "x.style.cssText = ''"],
    "a slide that moved out sideways": ["x.parentNode.style.overflow = 'hidden'; x.style.transform = 'translateX(-900px)'", "x.parentNode.style.overflow = x.style.transform = ''"],
    "text made invisible": ["x.style.visibility = 'hidden'", "x.style.visibility = ''"],
  };
  for (const [name, [close, open]] of Object.entries(WAYS)) {
    await page.evaluate(close);
    a = await until(async () => ((a = await see()), !a.INSIDE.seen && a.wires === 1 && beside(a.AFTER) && a), 3000);
    const then = a || (await see());
    await page.evaluate(open);
    b = await until(async () => ((b = await see()), beside(b.INSIDE) && beside(b.AFTER) && b.wires === 2 && b), 3000);
    ok(a && b, `${name}: the note goes with its line, and comes back with it`, { then, back: b || (await see()) });
  }
  await page.evaluate("x.style.cssText = 'height:70px;overflow:auto'; x.parentNode.style.overflow = 'hidden'; x.scrollTop = 0");
  await pause(1500);
  s = await see();
  ok(s.INSIDE.seen && s.AFTER.seen, "a box you can scroll, in a frame that cuts it off: not closed, its note shows", s);
  await page.evaluate("x.style.cssText = x.parentNode.style.cssText = ''");
  await page.evaluate("x.style.cssText = 'position:absolute;width:640px;top:900px;left:100px'; x.parentNode.style.cssText = 'height:0;overflow:hidden'");
  await pause(1500);
  s = await see();
  ok(s.INSIDE.seen && Math.abs(s.INSIDE.by) < 40, "text the site placed elsewhere isn't cut off by the box around it: its note shows", s);
  await page.evaluate("x.style.cssText = x.parentNode.style.cssText = ''");

  // ---------- its text goes, and comes again ----------
  await pause(Math.max(0, 5500 - (Date.now() - since))); // (a page that has just opened gets more time)
  await until(async () => beside((await see()).INSIDE));
  const at = (await see()).INSIDE;
  await page.evaluate(() => {
    const html = x.innerHTML;
    window.moves = [];
    const card = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].find((c) => c.textContent.includes("INSIDE"));
    const t0 = performance.now();
    (function look() {
      const b = card.getBoundingClientRect();
      window.moves.push([Math.round(b.left), Math.round(b.top), getComputedStyle(card).visibility]);
      if (performance.now() - t0 < 1600) requestAnimationFrame(look);
    })();
    x.style.minHeight = `${x.offsetHeight}px`;
    x.innerHTML = "";
    setTimeout(() => (x.innerHTML = html), 700);
  });
  await pause(1900);
  const moves = [...new Set((await page.evaluate("moves")).map(String))];
  ok(moves.length === 1 && beside((await see()).INSIDE), "the page draws itself anew, with a gap: the note doesn't move or blink", { at, moves });

  await page.evaluate("scrollTo(0, 1200)");
  await pause(300);
  await page.evaluate("window.html = x.innerHTML; x.innerHTML = ''");
  await pause(4000);
  s = await see();
  ok(!s.INSIDE.seen || s.INSIDE.y < -40, "a feed drops what you scrolled past: its note doesn't come up in front of you", s);
  await page.evaluate("x.innerHTML = html; scrollTo(0, 0)");
  s = await until(async () => ((s = await see()), beside(s.INSIDE) && s), 1500);
  ok(s, "...you scroll back up: it's beside its line", s || (await see()));

  await page.evaluate("window.html = x.innerHTML; x.innerHTML = '<p>Something else for now.</p>'");
  s = await until(async () => ((s = await see()), s.INSIDE.seen && s.INSIDE.x > 1000 && s), 5000);
  ok(s && s.INSIDE.y > 0 && s.INSIDE.y < 200, "its text is gone for good: the note is at the top right, not lost", s || (await see()));
  await pause(7000);
  await page.evaluate("x.innerHTML = html");
  s = await until(async () => ((s = await see()), beside(s.INSIDE) && s), 1500);
  ok(s, "...and beside its line again as soon as that is back, however long it took", s || (await see()));

  // ---------- "Show in page", and its line is in a closed section ----------
  const show = async (how) => {
    served = how;
    await sw.evaluate(([key]) => chrome.storage.local.set({ jumpOnOpen: { key, id: "INSIDE", at: Date.now() } }), [`margin-web:${url}`]);
    await page.reload();
    const t0 = Date.now();
    s = await until(async () => ((s = await see()), s.INSIDE && s.INSIDE.seen && s), 5000);
    return { ...(s || (await see())).INSIDE, ms: Date.now() - t0 };
  };
  s = await show((html) => html.replace("<details open>", "<details>"));
  ok(beside(s) && s.ms < 1500, "Show in page: the closed section opens, the note is beside its line", s);
  s = await show((html) => html.replace('<div id="x">', '<div id="x" style="overflow:hidden;height:0">'));
  ok(s.seen && s.x > 1000 && s.y > 0 && s.y < 300 && s.ms < 3500, "...one only the site can open: the note shows at the top right", s);
  ok(/closed part/.test(await page.evaluate(() => document.querySelector("margin-page").shadowRoot.textContent)), "...and says why");
  await page.evaluate("document.getElementById('x').style.cssText = ''");
  s = await until(async () => ((s = await see()), beside(s.INSIDE) && s), 3000);
  ok(s, "...it opens: the note goes beside its line", s || (await see()));
  ok(!errors.length, "no errors on the page", errors);
} catch (e) {
  ok(false, "the test ran to its end", String((e && e.stack) || e));
} finally {
  await ctx.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : "\nall good");
process.exit(failed ? 1 : 0);
