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
  // {"lock":300}: this window's word "I'm on it" comes a moment after its note is saved
  const lock = navigator.locks.request.bind(navigator.locks);
  navigator.locks.request = async (...x) => (await new Promise((r) => setTimeout(r, +JSON.parse(document.documentElement.dataset.fault || "{}").lock || 0)), lock(...x));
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
// Claude's own way of asking: every answer takes 2.5 seconds, and what was asked is counted
let claude = null;
const went = [];
let soon = null;
const answers = (req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    const p = new URL(req.url, "https://claude.ai").pathname;
    const json = (o) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
    if (!p.startsWith("/api/")) return res.writeHead(200, { "content-type": "text/html" }), res.end('<!doctype html><title>Claude</title><div class="ProseMirror" contenteditable="true" data-testid="chat-input" style="width:600px;height:60px"></div>');
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (!p.endsWith("/completion")) return json(req.method === "POST" ? { uuid: JSON.parse(body || "{}").uuid || "side" } : {});
    const q = (JSON.parse(body).prompt.match(/WORD\d/g) || []).pop();
    went.push(q);
    const ev = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    res.writeHead(200, { "content-type": "text/event-stream" });
    ev({ type: "message_start", message: { uuid: `a-${went.length}` } });
    await pause(2450);
    if (soon) await soon(); // (what you do right before the answer is there)
    await pause(50);
    ev({ type: "content_block_delta", delta: { type: "text_delta", text: `Because of ${q}.` } });
    ev({ type: "message_stop" });
    res.end();
  });
};
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  if (host === "claude.ai" && claude) return void claude(req, res);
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
    return r ? { text: r.textContent, notes: [...r.querySelectorAll(".card")].filter((c) => c.querySelector(".q, .title, .a")).length, says: [...r.querySelectorAll(".toast")].map((t) => t.innerText.replace(/\s+/g, " ")).join(" | "), box: !!r.querySelector("textarea") } : { notes: 0, says: "", box: false };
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
claude = answers;
const stopBg = async (p) => {
  const c = await ctx.newCDPSession(p);
  const bgPart = (await c.send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker");
  await c.send("Target.closeTarget", { targetId: bgPart.targetId });
  await pause(300);
};
const answered = (v, q) => (v.notes || []).some((n) => n.turns.some((t) => t.q.startsWith(q) && t.a.includes(`Because of ${q}`)));
{
  // the page in two windows: one gets the answer, you type your next question in the other and close that
  const p = await open(5);
  const o = await open(5);
  await p.bringToFront();
  await ask(p, 0, "WORD1 why?");
  await o.bringToFront();
  await until(o, (l) => l.notes === 1);
  await o.locator("margin-page").locator(".card .field textarea").fill("WORD2 and then?");
  await o.locator("margin-page").locator(".card .field textarea").press("Enter");
  await pause(400);
  await o.close();
  const v = await stored(5, (v) => answered(v, "WORD2"), 12000);
  ok(answered(v, "WORD1") && answered(v, "WORD2") && went.join() === "WORD1,WORD2", "two windows: a next question typed in the one that isn't answering is asked, once, though you close it", { went, v: v.notes });
  await p.close();
}
{
  // the other window sees your question a moment before this one says it's on it: it mustn't take it over
  const p = await open(9, { lock: 300 });
  const o = await open(9);
  await p.bringToFront();
  await ask(p, 0, "WORD9 why?");
  await o.bringToFront();
  await until(o, (l) => l.notes === 1);
  await pause(1500);
  await o.close();
  await p.bringToFront();
  const l = await until(p, (l) => l.text.includes("Because of WORD9"), 7000);
  ok(l.text.includes("Because of WORD9") && went.filter((q) => q === "WORD9").length === 1, "two windows, you close the one that didn't ask: the answer comes right away", { went, l });
  await p.close();
}
{
  // you leave while the answer comes; by the time you're back the browser has stopped Margin's background part
  const p = await open(6);
  await ask(p, 0, "WORD3 why?");
  await until(p, () => went.includes("WORD3"));
  await p.goto("https://news.example/elsewhere");
  await pause(3500);
  await stopBg(p);
  await p.goto(url(6));
  const l = await until(p, (l) => l.text.includes("Because of WORD3"), 8000);
  ok(l.text.includes("Because of WORD3") && went.filter((q) => q === "WORD3").length === 1, "you left, and come back later: the answer is there, without asking again", { went, l });
  await p.close();
}
{
  // an answer finished while you were away, and you only come back the next day, with another question
  const p = await open(8);
  await ask(p, 0, "WORD6 why?");
  await until(p, () => went.includes("WORD6"));
  await p.goto("https://news.example/elsewhere");
  await pause(3500);
  const v = await get(8);
  v.notes[0].unfinished -= 24 * 3600e3;
  await put(8, v.notes);
  const o = await open(8);
  const card = o.locator("margin-page").locator(".card").first();
  await card.locator(".head").click();
  await card.locator(".field textarea").fill("WORD7 something else?");
  await card.locator(".field textarea").press("Enter");
  const w = await stored(8, (w) => w.notes[0].turns.some((t) => t.q.startsWith("WORD7") && t.a), 8000);
  ok(answered(w, "WORD7") && went.includes("WORD7"), "a new question in a note that was cut off gets its own answer, not the old one", { went, turns: w.notes[0].turns });
  await o.close();
  await p.close();
}
{
  // the browser stops Margin's background part while the answer comes
  const p = await open(7);
  await ask(p, 0, "WORD4 why?");
  await until(p, () => went.includes("WORD4"));
  await stopBg(p);
  const l = await until(p, (l) => l.text.includes("Because of WORD4"), 9000);
  ok(l.text.includes("Because of WORD4") && went.filter((q) => q === "WORD4").length === 1, "Margin's background part is stopped meanwhile: the answer still arrives, asked once", { went, l });
  // ...and while claude.ai's tab goes with it: it's asked again by itself
  await ask(p, 1, "WORD5 why?");
  await until(p, () => went.includes("WORD5"));
  await stopBg(p); // (first: else it already asks in its other way)
  await Promise.all(ctx.pages().filter((t) => t.url().startsWith("https://claude.ai")).map((t) => t.close()));
  const m = await until(p, (l) => l.text.includes("Because of WORD5"), 45000);
  ok(m.text.includes("Because of WORD5"), "...and with it claude.ai's tab: it's asked again by itself", { went, m });
  // ...or only that tab is closed
  await ask(p, 2, "WORD8 why?");
  await until(p, () => went.includes("WORD8"));
  await Promise.all(ctx.pages().filter((t) => t.url().startsWith("https://claude.ai")).map((t) => t.close()));
  const n = await until(p, (l) => l.text.includes("Because of WORD8"), 15000);
  ok(n.text.includes("Because of WORD8"), "...or only that tab, by you: it's asked again right away", { went, n });
  await p.close();
}
{
  // you delete a note the moment its answer comes in
  const p = await open(12);
  soon = () => p.evaluate(() => document.querySelector("margin-page").shadowRoot.querySelector('.card [data-act="del"]').click());
  await ask(p, 0, "WORD9 why?");
  await until(p, (l) => l.says.includes("Note deleted"), 9000);
  soon = null;
  await pause(1500);
  const l = await look(p);
  const v = await get(12);
  ok(!l.text.includes("WORD9") && !(v.notes || []).length, "a note deleted right as its answer comes in stays deleted", { l, v });
  await p.close();
}
ok(!errors.length, "no errors on the pages", errors);
await ctx.close();
server.close();
process.exit(process.exitCode || 0);
