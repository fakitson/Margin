// Waiting words (src/waiting.js): while a note waits for its answer, a few easy words above the
// shimmer lines move on as it goes ("On it…", "Thinking it through…", "Almost there…", "Taking its
// time…"), and the notes list says the same. How long is usual is learnt from the AI's last answers.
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
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port}`, "--ignore-certificate-errors"],
});
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}`);
  if (!c) process.exitCode = 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
// Claude usually starts answering after about 2 s here, so a 6.5 s wait goes through every stretch
await sw.evaluate(() => chrome.storage.local.set({ waitTimes: { claude: [2000, 2000, 2000] } }));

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

// 1) While it waits: the words above the shimmer lines move on, and the notes list says them too
const said = [];
const listed = [];
const t0 = Date.now();
let opened = false;
while (Date.now() - t0 < DELAY + 4000) {
  const s = await S(".card .skel-say").evaluateAll((els) => els.map((e) => e.textContent));
  if (s.length && said[said.length - 1] !== s[0]) said.push(s[0]);
  if (!s.length && said.length && (await S(".card .a").last().innerText()).includes("wall")) break;
  if (!opened && Date.now() - t0 > 2500) {
    opened = true;
    await S(".mb-pill").click();
    await page.waitForTimeout(300);
  }
  const l = await S(".mb-item .mb-say").evaluateAll((els) => els.map((e) => e.textContent));
  if (l.length && listed[listed.length - 1] !== l[0]) listed.push(l[0]);
  await page.waitForTimeout(150);
}
const early = ["Reading your line…", "Doing the maths…", "On it…"];
const middle = ["Thinking it through…", "Connecting the dots…", "Untangling it…", "Making it make sense…", "Checking the algebra…"];
const late = ["Taking its time…", "A thorough one, this…", "Still on it…"];
ok(said.length >= 3, `the words move on while it waits (${said.join(" → ")})`, said);
ok(early.includes(said[0]), "it starts with what it's doing, or On it…", said);
ok(said.some((x) => middle.includes(x)), "then it's thinking it through", said);
ok(said.some((x) => late.includes(x)), "past the usual time, it says it's taking a while", said);
ok(listed.length >= 1 && listed.every((x) => x === "Writing…" || said.includes(x)), `the notes list says the same (${listed.join(" → ")})`, { listed, said });
ok(listed.includes("Writing…") || (await S(".mb-item .mb-say").count()) === 0, "then Writing… once the words come (or it's already done)", listed);

// 2) The answer shows; the waiting words are gone, and how long it took is remembered
await S('.card .a:has-text("wall holds")').waitFor({ timeout: 8000 });
await page.waitForTimeout(800);
ok((await S(".card .skel, .card .skel-say").count()) === 0, "the answer replaces the waiting words");
ok((await S(".mb-item .mb-say").count()) === 0, "the notes list stops saying it too");
const times = await sw.evaluate(() => chrome.storage.local.get("waitTimes").then((r) => r.waitTimes));
const last = times && times.claude && times.claude[times.claude.length - 1];
ok(times.claude.length === 4 && last > DELAY - 500 && last < DELAY + 5000, `how long Claude took to start answering is learnt (${last} ms)`, times);

await ctx.close();
server.close();
