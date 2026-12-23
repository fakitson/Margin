// While a note waits for its answer: one small circle turning where the answer will be, and no
// words (the Product Owner, Dec 8: words like "Thinking it through…" were distracting; "a loading
// circle, small and pretty, like Claude Code's"). The notes list shows a small circle too.
// Serves a stand-in claude.ai over local HTTPS whose answer starts only after a few seconds.
// Run: node test/e2e-waiting.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-wait-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const CONV = "aaaaaaaa-3333-4333-8333-333333333333";
const DELAY = 6500; // the stand-in Claude takes this long to start answering
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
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
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name });
      if (p.endsWith("/completion")) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }));
        const text = "Because the wall holds the beam still, so both constants are zero.\n\nNote title: Why the constants vanish";
        setTimeout(() => {
          for (const part of text.match(/.{1,16}/gs)) res.write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: part } }));
          res.end(ev({ type: "message_stop" }));
        }, DELAY);
        return;
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return json(200, { uuid: m[1], name: "Beam bending" });
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-wait-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}`);
  if (!c) process.exitCode = 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const S = (sel) => page.locator("margin-notes").locator(sel);
await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector(".font-claude-response .katex-display");
await page.waitForTimeout(1000);

const line = page.locator(".font-claude-response p", { hasText: "no deflection and no slope" });
await line.scrollIntoViewIfNeeded();
const b = await line.boundingBox();
await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 5 });
await page.waitForTimeout(300);
await page.mouse.dblclick(b.x + 80, b.y + b.height / 2);
await S(".compose textarea").waitFor();
await page.keyboard.type("Why are the constants zero?");
await page.keyboard.press("Enter");

// 1) While it waits: a small circle, turning, and no words, in the note and in the notes list
const looks = [];
const t0 = Date.now();
let opened = false;
while (Date.now() - t0 < DELAY + 4000) {
  const l = await S(".card .a").last().evaluate((a) => {
    if (!a.isConnected) return null; // (the note was drawn again between finding it and looking: not on the page any more)
    const sk = a.querySelector(".skel");
    const spin = sk && sk.querySelector("svg.spin");
    return { waiting: !!sk, spin: !!spin, turning: !!spin && getComputedStyle(spin).animationName.includes("spin-turn"), size: spin ? parseFloat(getComputedStyle(spin).width) : 0, shown: !!spin && spin.getClientRects().length > 0, words: sk ? sk.innerText.trim() : "", answer: !sk && a.innerText.includes("wall") };
  }).catch(() => null);
  if (l && opened) l.list = await S(".mb-item .mb-st-busy").evaluateAll((els) => els.map((e) => ({ spin: !!e.querySelector(".mb-spin"), words: e.innerText.trim() })));
  if (l) looks.push({ at: Date.now() - t0, ...l });
  if (l && l.answer) break;
  if (!opened && Date.now() - t0 > 2500) {
    opened = true;
    await S(".mb-pill").click();
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(150);
}
const waiting = looks.filter((x) => x.waiting);
ok(waiting.length > 10 && waiting.every((x) => x.spin && x.turning), `while it waits, the note shows a small circle, turning (${waiting.length} looks)`, waiting.filter((x) => !(x.spin && x.turning)).slice(0, 3));
ok(waiting.every((x) => x.size >= 12 && x.size <= 20), `...a small one (${[...new Set(waiting.map((x) => x.size))].join(", ")} px)`);
ok(waiting.every((x) => !x.words), "...and no words", waiting.filter((x) => x.words).map((x) => x.words));
const listed = waiting.filter((x) => x.list && x.list.length);
ok(listed.length > 3 && listed.every((x) => x.list.every((i) => i.spin && !i.words)), `the notes list shows a small circle too, and no words (${listed.length} looks)`, listed.slice(0, 2));

// 2) The answer replaces the circle, here and in the notes list
await S('.card .a:has-text("wall holds")').waitFor({ timeout: 8000 });
await page.waitForTimeout(800);
ok((await S(".card .skel, .card svg.spin").count()) === 0, "the answer replaces the circle");
ok((await S(".mb-item .mb-st-busy").count()) === 0, "the notes list stops showing it too");

await ctx.close();
server.close();
