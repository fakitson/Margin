// A small laptop, with claude.ai, chatgpt.com and gemini.google.com: a note goes under its line there,
// and Margin's own button is close to the site's message box.
//  - a note about a point in a list: its line goes to the note, nothing sticks out under it (the room for
//    the note is part of the point, and the line once started at the end of that);
//  - the button never lies on the message box (Send is there), also once it says how many notes there are.
// Run: node test/e2e-small-screen.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-small-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (host === "claude.ai" && p.startsWith("/api/")) {
    if (p.endsWith("/completion")) {
      req.resume();
      res.writeHead(200, { "content-type": "text/event-stream" });
      const ev = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      ev({ type: "message_start", message: { uuid: "a-1" } });
      return setTimeout(() => (ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Because the wall holds it." } }), ev({ type: "message_stop" }), res.end()), 1500);
    }
    if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: "side-1", name: "" });
    return json(200, p === "/api/organizations" ? [{ uuid: "org-1", capabilities: ["chat"] }] : {});
  }
  res.writeHead(200, { "content-type": "text/html" });
  const mock = { "claude.ai": "mock-claude.html", "gemini.google.com": "mock-gemini.html" }[host] || "mock-chatgpt.html";
  res.end(fs.readFileSync(path.join(here, mock)));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-small-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1366, height: 768 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP chatgpt.com:443 127.0.0.1:${port},MAP gemini.google.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${JSON.stringify(detail).slice(0, 600)}`);
  if (!c) process.exitCode = 1;
};
const POINT = "Take the joint at the wall first.";
const SITES = {
  claude: { url: "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", answer: ".font-claude-response" },
  chatgpt: { url: "https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890", answer: "div[data-chatgpt-assistant-response] div[data-response-body]" },
  gemini: { url: "https://gemini.google.com/app/1a2b3c4d5e6f7a8b", answer: "model-response .markdown" },
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await new Promise((r) => setTimeout(r, 800));
for (const [name, { url, answer }] of Object.entries(SITES)) {
  const note = { id: "n1", title: "Why the wall first", quote: POINT, createdAt: 1.7e12, turns: [{ q: "Why?", a: "Because the wall holds the beam there." }] };
  await sw.evaluate((v) => chrome.storage.local.set(v), { syncOn: false, welcomed: true, [`margin:${name}:${url.split("/").pop()}`]: { chatTitle: "Beams", updated: Date.now(), notes: [note] } });
  const page = await ctx.newPage();
  for (const p of ctx.pages()) if (p !== page && p.url().includes("popup.html")) await p.close();
  await page.bringToFront();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(url);
  await page.waitForSelector(answer, { state: "attached" });
  await page.evaluate(([sel, point]) => {
    const ol = document.createElement("ol");
    for (const t of [point, "Then cut the beam in the middle."]) ol.append(Object.assign(document.createElement("li"), { textContent: t }));
    [...document.querySelectorAll(sel)].at(-1).append(ol);
  }, [answer, POINT]);
  const card = '.card[data-id="n1"]';
  await page.waitForFunction((card) => document.querySelector("margin-notes")?.shadowRoot?.querySelector(card), card, { timeout: 10000 });
  await page.evaluate((point) => [...document.querySelectorAll("li")].find((li) => li.textContent.startsWith(point)).scrollIntoView({ block: "center" }), POINT);
  await page.evaluate(() => { for (const el of [document.documentElement, document.body]) el.scrollTop = 0; }); // (only the chat scrolls)
  await page.waitForFunction((card) => document.querySelector("margin-notes").shadowRoot.querySelector(card).offsetHeight > 60, card, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(700);
  const wire = await page.evaluate((card) => {
    const sr = document.querySelector("margin-notes").shadowRoot;
    const c = sr.querySelector(card).getBoundingClientRect();
    const w = [...sr.querySelectorAll(".wires path.w")].map((p) => p.getBoundingClientRect()).map((r) => [Math.round(r.top), Math.round(r.bottom)]);
    return { inline: sr.querySelector(card).matches(".inline"), note: [Math.round(c.top), Math.round(c.bottom)], wires: w };
  }, card);
  ok(wire.inline && wire.wires.length > 0 && wire.wires.every(([, b]) => b < wire.note[1]), `${name}: a note under a point of a list, no line sticks out below it`, wire);

  const on = [];
  for (const width of [1366, 1280, 1180, 1024, 900]) {
    await page.setViewportSize({ width, height: 768 });
    await page.waitForTimeout(1300); // (it looks once a second)
    const r = await page.evaluate(() => {
      const sr = document.querySelector("margin-notes").shadowRoot;
      const b = sr.querySelector(".mb-row").getBoundingClientRect();
      const text = document.querySelector('[contenteditable="true"], #prompt-textarea, textarea');
      let el = text; // the box you see around it: the first thing with a border
      while (el.parentElement && !(parseFloat(getComputedStyle(el).borderTopWidth) > 0)) el = el.parentElement;
      const box = el.getBoundingClientRect();
      return { says: sr.querySelector(".mb-pill").textContent.trim(), over: Math.min(b.right, box.right) > Math.max(b.left, box.left) && Math.min(b.bottom, box.bottom) > Math.max(b.top, box.top), bar: [b.left, b.top, b.right, b.bottom].map(Math.round), box: [box.left, box.top, box.right, box.bottom].map(Math.round) };
    });
    if (r.over || !/1/.test(r.says)) on.push([width, r]);
  }
  ok(!on.length, `${name}: Margin's button never lies on the message box, in any window`, on);

  // The first note makes the button wider: it's off the box at once (not a second later, when it looks again)
  await page.setViewportSize({ width: { claude: 1230, chatgpt: 1300, gemini: 1400 }[name], height: 768 });
  await page.waitForTimeout(1300);
  const key = `margin:${name}:${url.split("/").pop()}`;
  const store = (notes) => sw.evaluate(([k, notes]) => chrome.storage.local.set({ [k]: { chatTitle: "Beams", updated: Date.now(), notes } }), [key, notes]);
  await page.evaluate(() => {
    const sr = document.querySelector("margin-notes").shadowRoot;
    window.__seen = [];
    const look = () => {
      const pill = sr.querySelector(".mb-pill").textContent;
      window.__seen.push([/\d/.test(pill), Math.round(innerHeight - sr.querySelector(".mb-row").getBoundingClientRect().bottom)]);
      window.__raf = requestAnimationFrame(look);
    };
    look();
  });
  await store([]);
  await page.waitForFunction(() => !window.__seen.at(-1)[0], null, { timeout: 5000 });
  await page.waitForTimeout(1200);
  const from = await page.evaluate(() => window.__seen.length);
  await store([{ ...note, id: "n2", createdAt: Date.now() }]);
  await page.waitForFunction(() => window.__seen.at(-1)[0], null, { timeout: 5000 });
  await page.waitForTimeout(1200);
  const seen = await page.evaluate((from) => window.__seen.slice(from), from);
  const [none, one] = [false, true].map((n) => [...new Set(seen.filter((s) => s[0] === n).map((s) => s[1]))]);
  ok(none.length === 1 && one.length === 1 && one[0] > none[0], `${name}: with the first note, the button is above the box at once`, { none, one });

  // While an answer comes it has a dot, so it's a little wider: it stays where it is
  if (name === "claude") {
    const hops = [];
    for (const width of [1270, 1280, 1290, 1300]) {
      await page.setViewportSize({ width, height: 768 });
      await page.waitForTimeout(1300);
      const start = await page.evaluate(() => window.__seen.length);
      const b = await page.evaluate(() => {
        const r = [...document.querySelectorAll("li")].at(-1).getBoundingClientRect();
        return [r.x + 30, r.y + 10]; // (its words: the notes under it are part of it)
      });
      await page.mouse.dblclick(...b);
      await page.keyboard.type("Why?");
      await page.keyboard.press("Enter");
      const busy = await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".mb-bar").classList.contains("mb-busy"), null, { timeout: 4000 }).then(() => true, () => false);
      await page.waitForFunction(() => !document.querySelector("margin-notes").shadowRoot.querySelector(".mb-bar").classList.contains("mb-busy"), null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1100);
      const at = await page.evaluate((start) => [...new Set(window.__seen.slice(start).map((s) => s[1]))], start);
      if (!busy || at.length !== 1) hops.push([width, { busy, at }]);
    }
    ok(!hops.length, `${name}: ...and it doesn't hop up and down while an answer comes`, hops);
  }
  await page.close();
}
await ctx.close();
server.close();
