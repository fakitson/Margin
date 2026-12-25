// Your notes on a website stay, whatever goes wrong: storage that can't be read or written for a
// moment, and a note this version can't read. (For chats: e2e-kept.mjs.) Margin runs from a copy
// whose storage the test can make fail. Run: node test/e2e-web-kept.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-kept-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions; // ("every website", as if you'd said yes)
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
// <html data-fault='{"get":2,"set":"all"}'>: the next two reads of notes fail, and every save
fs.writeFileSync(path.join(ext, "src/fault.js"), `(() => {
  const area = chrome.storage.local;
  const notes = (x) => (typeof x === "string" ? [x] : Array.isArray(x) ? x : Object.keys(x || {})).some((k) => k.startsWith("margin-web:"));
  for (const op of ["get", "set", "remove"]) {
    const real = area[op].bind(area);
    area[op] = (x, ...rest) => {
      const f = JSON.parse(document.documentElement.dataset.fault || "{}");
      if (!notes(x) || !f[op]) return real(x, ...rest);
      if (f[op] !== "all") document.documentElement.dataset.fault = JSON.stringify({ ...f, [op]: f[op] - 1 });
      return Promise.reject(new Error("IO error"));
    };
  }
})();`);
const bg = fs.readFileSync(path.join(ext, "src/background.js"), "utf8");
fs.writeFileSync(path.join(ext, "src/background.js"), bg.replace('"src/page.js"]', '"src/fault.js", "src/page.js"]'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-kept-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const LINES = ["Rent control keeps rents down for people who already have a flat.", "Builders put up fewer new flats when they earn less from them.", "The queue for a flat in the city is now nine years long."];
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  if (host !== "news.example") return res.writeHead(404), res.end();
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<!doctype html><meta charset="utf-8"><title>Rent control</title><body style="font:18px/1.6 system-ui;margin:60px auto;width:640px"><article><h1>Rent control</h1>${LINES.map((l) => `<p>${l}</p>`).join("")}</article>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-kept-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1500, height: 900 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=${["news.example", "claude.ai", "api.github.com"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(",")},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, more) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && more !== undefined ? ` (${JSON.stringify(more).slice(0, 500)})` : ""}`);
  if (!c) process.exitCode = 1;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true }));
for (let i = 0; i < 50 && !(await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts().then((r) => r.length))); i++) await pause(100);
await pause(500);
for (const p of ctx.pages()) if (/popup\.html/.test(p.url())) await p.close();

const errors = [];
const url = (n) => `https://news.example/rent-${n}`;
const key = (n) => `margin-web:${url(n)}`;
const note = (n, id, i, more = {}) => ({ id, url: url(n), at: "", quote: LINES[i], before: "", title: `About ${id}`, turns: [{ q: `Why ${id}?`, a: `Because of ${id}.` }], created: 1e12 + i, ...more });
const put = (n, notes) => sw.evaluate((x) => chrome.storage.local.set(x), { [key(n)]: { title: "Rent control", url: url(n), updated: Date.now() - 5000, notes } });
const get = (n) => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k] || {}), key(n));
const open = async (n, fault) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  if (fault) await p.addInitScript((x) => new MutationObserver((_, o) => document.documentElement && ((document.documentElement.dataset.fault = x), o.disconnect())).observe(document, { childList: true }), JSON.stringify(fault));
  await p.goto(url(n));
  await p.bringToFront();
  await p.waitForTimeout(400);
  return p;
};
const look = (p) =>
  p.evaluate(() => {
    const el = document.querySelector("margin-page");
    const r = el && el.shadowRoot;
    return r ? { notes: [...r.querySelectorAll(".card")].filter((c) => c.querySelector(".q, .title, .a")).length, says: [...r.querySelectorAll(".toast")].map((t) => t.innerText.replace(/\s+/g, " ")).join(" | "), box: !!r.querySelector("textarea") } : { notes: 0, says: "", box: false };
  });
const until = async (p, test, ms = 6000) => {
  const t0 = Date.now();
  let l = await look(p);
  while (!test(l) && Date.now() - t0 < ms) await pause(50), (l = await look(p));
  return l;
};
const ask = async (p, i, q) => {
  const b = await p.locator("article p").nth(i).boundingBox();
  await p.mouse.move(b.x + 60, b.y + 14, { steps: 3 });
  await p.waitForTimeout(150);
  await p.mouse.dblclick(b.x + 60, b.y + 14);
  await until(p, (l) => l.box, 2000);
  await p.keyboard.type(q);
  await p.keyboard.press("Enter");
};
const stored = async (n, test, ms = 5000) => {
  const t0 = Date.now();
  let v = await get(n);
  while (!test(v) && Date.now() - t0 < ms) await pause(50), (v = await get(n));
  return v;
};
const ids = (v) => (v.notes || []).map((n) => n && n.id);
const both = (v) => ["a", "b"].every((id) => ids(v).includes(id));
const asked = (v, q) => (v.notes || []).some((n) => n && n.turns && n.turns.some((t) => t && t.q === q));

{
  await put(1, [note(1, "a", 0), note(1, "b", 1)]);
  const p = await open(1, { get: 1 });
  const l = await until(p, (l) => l.notes === 2);
  ok(l.notes === 2 && !l.says, "a page's notes can't be read at the first try: they're there all the same", l);
  await p.close();
}
{
  await put(2, [note(2, "a", 0), note(2, "b", 1)]);
  const p = await open(2, { get: "all" });
  const l = await until(p, (l) => l.says);
  ok(/Couldn't open this page's notes\. ?Try again/.test(l.says), "...nor at the next ones: it says so, with a way to try again", l);
  await ask(p, 2, "Why nine years?");
  await pause(700);
  const v = await get(2);
  ok(both(v), "...and a question asked meanwhile takes nothing away", ids(v));
  await p.evaluate(() => (document.documentElement.dataset.fault = "{}"));
  await p.locator("margin-page").locator(".toast button").first().click({ timeout: 1500 }).catch(() => {});
  const back = await until(p, (l) => l.notes === 3);
  const all = await stored(2, (v) => both(v) && asked(v, "Why nine years?"));
  ok(back.notes === 3 && both(all) && asked(all, "Why nine years?"), "...once they can be read, they're all there, and the new one is saved with them", { back, ids: ids(all) });
  await p.close();
}
{
  await put(3, [null, { id: "odd", from: "a version to come" }, note(3, "a", 0), note(3, "b", 1)]);
  const p = await open(3);
  const l = await until(p, (l) => l.notes === 2);
  await ask(p, 2, "Why nine years?");
  const v = await stored(3, (v) => asked(v, "Why nine years?"));
  ok(l.notes === 2 && both(v) && ids(v).includes("odd") && asked(v, "Why nine years?"), "a note this version can't read stays as it is, and the others work", { l, ids: ids(v) });
  await p.close();
}
{
  await put(4, [note(4, "a", 0)]);
  const p = await open(4);
  await until(p, (l) => l.notes === 1);
  await p.evaluate(() => (document.documentElement.dataset.fault = '{"set":2}'));
  await ask(p, 2, "Why nine years?");
  const v = await stored(4, (v) => asked(v, "Why nine years?"), 8000);
  ok(ids(v).includes("a") && asked(v, "Why nine years?"), "a save that fails is tried again", ids(v));
  await p.close();
}
ok(!errors.length, "no errors on the pages", errors);
await ctx.close();
server.close();
process.exit(process.exitCode || 0);
