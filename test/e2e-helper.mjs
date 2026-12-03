// The helper tab (ChatGPT and Gemini) under stress: how fast answers arrive, the answer
// text read back (code, lists, tables; none of the site's UI), and recovery: a one-off
// "Something went wrong", a long pause mid-answer, the helper tab reloading mid-answer,
// Margin's background part being restarted mid-answer, a login wall, a helper page that
// never opens.
// Run: node test/e2e-helper.mjs        (--timing-only: just the timings, e.g. to compare
// with an older build: MARGIN_EXT=/path/to/old/margin node test/e2e-helper.mjs --timing-only)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = process.env.MARGIN_EXT || path.resolve(here, "..");
const timingOnly = process.argv.includes("--timing-only");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-helper-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

// what the helper's fresh-chat address gets: the chat, a login wall, or a trip to another site
let helperPage = "chat";
const LOGIN = `<!doctype html><html><body><h1>Welcome back</h1><p>Log in or sign up to get smarter responses.</p><button>Log in</button> <button>Sign up for free</button></body></html>`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const u = new URL(req.url, `https://${host}`);
  if (host === "api.github.com") return res.writeHead(404, { "content-type": "application/json" }), res.end("{}");
  if (u.pathname.startsWith("/__mock/")) {
    const f = path.join(here, "..", "vendor/katex", path.basename(u.pathname));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  const helperUrl = (host === "chatgpt.com" && u.pathname === "/" && u.searchParams.has("temporary-chat")) || (host === "gemini.google.com" && u.pathname === "/app");
  if (helperUrl && helperPage === "login") return res.writeHead(200, { "content-type": "text/html" }), res.end(LOGIN);
  if (helperUrl && helperPage === "away") return res.writeHead(302, { location: "https://login.margin-test.invalid/signin" }), res.end();
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, host === "gemini.google.com" ? "mock-gemini.html" : "mock-chatgpt.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-helper-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP gemini.google.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port}`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();

const SITES = {
  chatgpt: { url: "https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890", answer: "div[data-chatgpt-assistant-response] div[data-response-body]", helper: (u) => u.includes("temporary-chat") },
  gemini: { url: "https://gemini.google.com/app/1a2b3c4d5e6f7a8b", answer: "model-response", helper: (u) => /gemini\.google\.com\/app(\/[0-9a-f]{16})?$/.test(u) && !u.includes("1a2b3c4d") },
};

async function open(name) {
  const site = SITES[name];
  const page = await ctx.newPage();
  await page.bringToFront();
  await page.goto(site.url);
  await page.waitForSelector(`${site.answer} .katex-display`);
  await page.waitForTimeout(1000);
  const S = (sel) => page.locator("margin-notes").locator(sel);
  const line = page.locator(`${site.answer} p`, { hasText: "cosine coefficient" }).first();
  // Ask a new question about the line. Resolves with timings (ms from Enter) and the note's end state.
  async function ask(q, { typeMs = 0, onFirst } = {}) {
    const n = await S(".card:not(.composer)").count();
    const b = await line.boundingBox();
    await page.mouse.move(b.x + 100, b.y + b.height / 2, { steps: 3 });
    await page.waitForTimeout(200);
    await page.mouse.dblclick(b.x + 100, b.y + b.height / 2);
    await S(".compose textarea").waitFor();
    if (typeMs) await page.waitForTimeout(typeMs); // you, typing
    await page.keyboard.type(q, { delay: 0 });
    if (process.env.DBG) await ctx.serviceWorkers()[0].evaluate(() => { if (globalThis.__hooked) return; globalThis.__hooked = 1; globalThis.__log = []; const r = relay; relay = (id, m) => { __log.push([Date.now(), m.text ? m.text.length : m.type, !!m.done || m.sent || m.alive || m.error]); r(id, m); }; }).catch((e) => console.log(e.message));
    const t0 = Date.now();
    await page.keyboard.press("Enter");
    const card = S(".card:not(.composer)").nth(n);
    await card.waitFor();
    let first = 0;
    let done = 0;
    let error = "";
    const end = Date.now() + 60000;
    while (Date.now() < end) {
      const st = await card
        .evaluate((c) => ({ text: (c.querySelector(".a") || {}).innerText || "", err: (c.querySelector(".err") || {}).innerText || "", open: !!c.querySelector(".foot input") && !c.querySelector(".foot input").disabled }))
        .catch(() => ({}));
      if (!first && st.text && st.text.trim()) {
        first = Date.now() - t0;
        if (onFirst) await onFirst();
      }
      if (st.err) {
        error = st.err;
        done = Date.now() - t0;
        break;
      }
      if (st.open && first) {
        done = Date.now() - t0;
        break;
      }
      await page.waitForTimeout(20);
    }
    const text = await card.locator(".a").innerText().catch(() => "");
    if (process.env.DBG) console.log("DBG", await ctx.serviceWorkers()[0].evaluate((t0) => { const l = (globalThis.__log || []).filter((x) => x[0] >= t0).map((x) => [x[0] - t0, x[1], x[2]]); globalThis.__log = []; return JSON.stringify(l); }, t0).catch((e) => e.message));
    return { first, done, error, text, card };
  }
  const helperTab = () => ctx.pages().find((p) => p !== page && site.helper(p.url()));
  return { page, S, ask, helperTab };
}

// ---------------- timings ----------------
for (const name of ["chatgpt", "gemini"]) {
  const { page, ask } = await open(name);
  // first question: the helper tab doesn't exist yet; you take ~1.5 s to type
  const a = await ask("Why do only odd n survive?", { typeMs: 1500 });
  // second question: a fresh chat loads while you type
  const b = await ask("Why do only odd n survive, again?", { typeMs: 1500 });
  console.log(`      ${name}: first question: text after ${a.first} ms, done after ${a.done} ms; next question: ${b.first} / ${b.done} ms`);
  ok(!a.error && !b.error && /for even/.test(a.text) && /for even/.test(b.text), `${name}: both answers arrive`);
  await page.close();
}
if (timingOnly) {
  await ctx.close();
  server.close();
  process.exit();
}

// ---------------- the answer read back ----------------
{
  const { page, ask, helperTab } = await open("chatgpt");
  const r = await ask("RICH show me some code");
  ok(!r.error, `ChatGPT: rich answer arrives ${r.error}`);
  const html = await r.card.locator(".a").innerHTML();
  ok(/print\(1\)/.test(r.text) && /<pre|<code/.test(html), "the code block survives");
  ok(/one/.test(r.text) && /two/.test(r.text) && /<li/.test(html), "the list survives");
  ok(/<table/.test(html) && /\b1\b/.test(r.text), "the table survives");
  ok(/Done here/.test(r.text), "nothing after the code block is lost");
  ok(!/Copy code|Thought for|Secret reasoning|ChatGPT said|wikipedia/i.test(r.text), `none of ChatGPT's own UI (Copy, thinking, "ChatGPT said:", source chips): ${JSON.stringify(r.text.slice(0, 160))}`);

  // a long pause in the middle (the Stop button stays up): the answer is not cut short
  const p = await ask("PAUSE why do only odd n survive?");
  ok(!p.error && /b_n|4\/|nπ|giving/.test(p.text) && p.done > 2400, `an answer that pauses for 2.5 s mid-way is read to its end (${p.done} ms)`);

  // "Something went wrong" once: Margin tries again in a fresh chat by itself
  const f = await ask("FAILONCE why do only odd n survive?");
  ok(!f.error && /for even/.test(f.text), `a one-off "Something went wrong" is retried in a fresh chat (${f.done} ms) ${f.error}`);

  // the helper tab reloads mid-answer: a clear error, quickly
  {
    let reloadedAt = 0;
    const r2 = await ask("SLOWLY why do only odd n survive?", {
      onFirst: async () => {
        const h = helperTab();
        reloadedAt = Date.now();
        await h.reload().catch(() => {});
      },
    });
    const after = Date.now() - reloadedAt;
    ok(/stopped answering|reloaded/i.test(r2.error) && after < 9000, `the helper tab reloading mid-answer gives a clear error in ${after} ms: ${r2.error.split("\n")[0].slice(0, 100)}`);
  }

  // Margin's background part is restarted mid-answer: the answer still arrives, whole
  {
    let killed = false;
    const r3 = await ask("SLOWLY why do only odd n survive?", {
      onFirst: async () => {
        const cdp = await ctx.newCDPSession(page);
        const { targetInfos } = await cdp.send("Target.getTargets");
        const sw = targetInfos.find((t) => t.type === "service_worker" && t.url.includes("background.js"));
        if (sw) killed = (await cdp.send("Target.closeTarget", { targetId: sw.targetId }).catch(() => ({}))).success !== false;
        await cdp.detach().catch(() => {});
      },
    });
    ok(killed, "(the background part was stopped mid-answer)");
    ok(!r3.error && /giving/.test(r3.text), `after a restart of Margin's background part, the answer still arrives whole (${r3.done} ms) ${r3.error}`);
  }

  // a login wall in the helper tab: said plainly, quickly
  helperPage = "login";
  const l = await ask("Why do only odd n survive?");
  ok(/log in/i.test(l.error) && l.done < 12000, `a login wall says "log in" in ${l.done} ms: ${l.error.split("\n")[0].slice(0, 100)}`);
  // the helper page goes to another site (a sign-in page elsewhere, no connection)
  helperPage = "away";
  const w = await ask("Why do only odd n survive?");
  ok(/didn.t open|log/i.test(w.error) && w.done < 15000, `a helper page that never opens is reported in ${w.done} ms: ${w.error.split("\n")[0].slice(0, 100)}`);
  helperPage = "chat";
  const back = await ask("Why do only odd n survive?");
  ok(!back.error && /for even/.test(back.text), "and once it's fixed, the next question works");
  await page.close();
}
{
  const { page, ask } = await open("gemini");
  const r = await ask("RICH show me some code");
  const html = await r.card.locator(".a").innerHTML();
  ok(!r.error && /print\(1\)/.test(r.text) && /<pre|<code/.test(html) && /<ol|<li/.test(html) && /Done here/.test(r.text), "Gemini: code block and list survive");
  ok(!/Copy|Show thinking|Secret reasoning|wikipedia|Python\s*\n\s*print/i.test(r.text), `none of Gemini's own UI (code header, Show thinking, sources): ${JSON.stringify(r.text.slice(0, 160))}`);
  await page.close();
}
await ctx.close();
server.close();
