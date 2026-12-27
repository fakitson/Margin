// You follow a link and press Back: the browser brings the page back as you left it, from its memory
// (Playwright turns that off, this suite turns it on). Your notes are there, you can ask on, and an
// answer that was on its way when you left is there at once, asked only once.
// On a website and in a Claude chat (mocked, offline). Run: node test/e2e-back.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-back-ext-"));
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

const TEXT = ["empties", "fills", "warms", "cools", "freezes"].map((w, i) => `<p>Pool number ${i} slowly ${w} when the tide goes out in the evening.</p>`).join("");
const SITE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Pools</title><style>body{font:17px/27px serif}main{width:640px;margin:40px 0 300px 80px}</style><main><h1>Rock pools</h1>${TEXT}</main></html>`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-back-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const asked = [];
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, "https://x").pathname;
  const html = (t) => (res.writeHead(200, { "content-type": "text/html; charset=utf-8" }), res.end(t));
  const json = (o) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
  if (host === "pools.example") return html(SITE);
  if (host === "other.example") return html("<!doctype html><title>Elsewhere</title><p>Another page.</p>");
  if (host !== "claude.ai") return res.writeHead(404), res.end();
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    return res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" }), res.end(fs.readFileSync(f));
  }
  if (!p.startsWith("/api/")) return html(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8"));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (req.method === "POST" && p.endsWith("/chat_conversations")) return json({ uuid: JSON.parse(raw).uuid });
    if (!p.endsWith("/completion")) return json({});
    const no = asked.push(JSON.parse(raw).prompt);
    const ev = (o) => res.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
    res.writeHead(200, { "content-type": "text/event-stream" });
    ev({ type: "message_start", message: { uuid: `a-${no}` } });
    for (const text of `Because the pool is shallow, and the sun is on it for most of the day. End of answer ${no}.`.match(/\S+\s*/g)) {
      ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });
      await pause(/SLOW/.test(raw) ? 110 : 5); // (SLOW: about two seconds)
    }
    ev({ type: "message_stop" });
    res.end();
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-back-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 900 },
  ignoreHTTPSErrors: true,
  ignoreDefaultArgs: ["--disable-back-forward-cache"],
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP pools.example:443 ${to},MAP other.example:443 ${to},MAP claude.ai:443 ${to},MAP * ~NOTFOUND`],
});
try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, summaryChip: false, dblUses: 9 }));
  await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "margin-page")));
  for (const [where, url, host] of [
    ["website", "https://pools.example/", "margin-page"],
    ["chat", "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", "margin-notes"],
  ]) {
    const page = await ctx.newPage();
    await page.goto(url);
    if (where === "chat")
      await page.evaluate((t) => {
        document.querySelector(".font-claude-response").innerHTML = t;
        document.querySelectorAll(".font-claude-response:not(#answer)").forEach((e) => e.remove());
      }, TEXT);
    await page.waitForSelector(host, { state: "attached", timeout: 8000 });
    await pause(900);
    const says = () => page.evaluate((h) => document.querySelector(h).shadowRoot.textContent, host);
    const ask = async (n, q) => {
      const before = asked.length;
      const at = await page.evaluate((n) => {
        const t = [...document.querySelectorAll("p")].find((e) => e.textContent.startsWith(`Pool number ${n}`)).firstChild;
        const r = document.createRange();
        r.setStart(t, 5), r.setEnd(t, 11);
        const b = r.getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
      }, n);
      await page.mouse.dblclick(...at);
      await pause(500);
      await page.keyboard.type(q);
      await page.keyboard.press("Enter");
      await until(() => asked.length > before);
      return before + 1;
    };
    const away = async (ms) => {
      await page.evaluate(() => addEventListener("pageshow", (e) => (window.fromMemory = e.persisted), { once: true }));
      await page.goto("https://other.example/");
      await pause(ms);
      await page.goBack({ waitUntil: "commit" }).catch(() => {});
      return until(() => page.evaluate(() => window.fromMemory === true), 3000);
    };

    const one = await ask(0, "Why?");
    await until(async () => (await says()).includes(`answer ${one}.`));
    // (you leave in the very moment an answer lands: Chrome may load the page anew then, and the note is there all the same.
    // Not for the chat: its lines here are put in by this test, so a page loaded anew doesn't have them)
    if (where === "website") {
      const how = await away(300);
      ok(await until(async () => (await says().catch(() => "")).includes(`answer ${one}.`), 4000), `${where}: you leave the moment an answer lands: its note is there when you're back`, { how });
    }
    await pause(1200);
    const kept = await away(300);
    ok(kept && (await says()).includes(`answer ${one}.`), `${where}: Back brings the page from memory, with its note`, { kept });
    const two = await ask(4, "Why?");
    ok(await until(async () => (await says()).includes(`answer ${two}.`)), "...and you can ask on");

    for (const [n, ms, name] of [[1, 100, "still on its way"], [2, 3500, "finished meanwhile"]]) {
      const no = await ask(n, "Why so SLOW?");
      await pause(500);
      const back = await away(ms);
      const got = await until(async () => (await says()).includes(`End of answer ${no}.`), 4000);
      ok(back && got && asked.length === no, `...you leave in the middle of an answer, it's ${name} when you're back: it's all there, asked once`, { back, got, no, asked: asked.length, says: (await says()).slice(-300) });
    }
    await page.close();
  }
} catch (e) {
  ok(false, "the test ran to its end", String(e && e.stack));
} finally {
  await ctx.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : "\nall good");
process.exit(failed ? 1 : 0);
