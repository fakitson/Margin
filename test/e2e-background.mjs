// ChatGPT in a real background tab (mocked, offline), the way it runs on your computer.
// Playwright makes every tab it controls act visible and focused, so this test drives a
// plain Chromium window itself: it touches only your chat tab, and Margin's ChatGPT tab is a
// real hidden background tab that nothing else pokes. The stand-in ChatGPT here only takes
// real key presses (like late-2026 chatgpt.com), so the answer only arrives if Margin's real
// Enter gets through to a background tab.
// Run: xvfb-run -a node test/e2e-background.mjs   (needs a screen; Xvfb gives it one)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the stand-in chatgpt.com
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-bg-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=chatgpt.com"], { stdio: "ignore" });
const loads = [];
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const p = new URL(req.url, "https://chatgpt.com").pathname;
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (p.startsWith("/repos/")) return res.writeHead(404), res.end("{}");
  loads.push(req.url);
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-chatgpt.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

// a plain Chromium window (Playwright's, but not driven by Playwright)
const chromePath = createRequire(import.meta.url)("playwright").chromium.executablePath();
const dbg = 9200 + Math.floor(Math.random() * 500);
const browser = spawn(chromePath, [
  `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), "margin-bg-"))}`,
  `--remote-debugging-port=${dbg}`,
  "--no-first-run",
  "--no-sandbox", // (CI and containers run as root)
  "--no-default-browser-check",
  `--disable-extensions-except=${ext}`,
  `--load-extension=${ext}`,
  "--no-proxy-server",
  `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port}`,
  "--ignore-certificate-errors",
  "--window-size=1500,900",
  "about:blank",
], { stdio: "ignore" });
const done = () => {
  browser.kill();
  server.close();
};
const json = async (p, method = "GET") => {
  for (let i = 0; i < 60; i++) {
    try {
      return await (await fetch(`http://127.0.0.1:${dbg}${p}`, { method })).json();
    } catch {
      await sleep(250);
    }
  }
  throw new Error("Chromium didn't start");
};
// one DevTools connection to one tab
async function attach(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0;
  const wait = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) wait.get(m.id)(m), wait.delete(m.id);
  };
  const send = (method, params = {}) => new Promise((r) => (wait.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const evaluate = async (fn, ...args) => {
    const r = await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { send, evaluate, close: () => ws.close() };
}

try {
  await json("/json/version");
  await sleep(1500); // the extension starts (and opens its welcome tab)
  const chat = await json(`/json/new?https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890`, "PUT");
  for (const t of await json("/json")) if (t.type === "page" && t.id !== chat.id) await fetch(`http://127.0.0.1:${dbg}/json/close/${t.id}`);
  await fetch(`http://127.0.0.1:${dbg}/json/activate/${chat.id}`);
  const page = await attach(chat.webSocketDebuggerUrl);
  const until = async (fn, ms, ...args) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await page.evaluate(fn, ...args).catch(() => null);
      if (v || Date.now() > end) return v;
      await sleep(200);
    }
  };
  await until(() => !!document.querySelector("div[data-response-body] .katex-display") && !!document.querySelector("margin-notes"), 15000);
  await sleep(1200);
  ok(await page.evaluate(() => document.visibilityState === "visible" && document.hasFocus()), "your chat tab is in front, in a real window");

  // double-click a line, ask (Margin's question box), Enter
  const at = await page.evaluate(() => {
    const p = [...document.querySelectorAll("div[data-response-body] p")].find((e) => e.textContent.includes("cosine coefficient"));
    const r = p.getBoundingClientRect();
    return { x: r.left + 80, y: r.top + r.height / 2 };
  });
  const mouse = (type, n) => page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: type === "mouseMoved" ? "none" : "left", clickCount: n });
  await mouse("mouseMoved", 0);
  await sleep(300);
  for (const n of [1, 2]) await mouse("mousePressed", n), await mouse("mouseReleased", n);
  ok(!!(await until(() => !!document.querySelector("margin-notes")?.shadowRoot?.querySelector(".compose textarea"), 5000)), "double-click opens the question box");
  await page.send("Input.insertText", { text: "REALKEYS why do only odd n survive?" });
  const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...enter });
  await page.send("Input.dispatchKeyEvent", { type: "char", ...enter, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...enter });
  const t0 = Date.now();
  const result = await until(() => {
    const r = document.querySelector("margin-notes").shadowRoot;
    const a = [...r.querySelectorAll(".card .a")].map((e) => e.innerText).find((t) => /for even/.test(t));
    const err = [...r.querySelectorAll(".card")].map((e) => e.innerText).find((t) => /got stuck|took too long|didn't/.test(t));
    return a ? { a } : err ? { err } : null;
  }, 60000);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (result && result.err) console.log("DIAG note:", result.err.split("\n").slice(0, 2).join(" "));
  ok(result && result.a, `the answer arrives from a real background ChatGPT tab that only takes real key presses (${secs} s)`);
  ok(+secs < 15, "...without waiting through the old ways first");
  ok(!loads.some((u) => /[?&]q=/.test(u)), "...and without reloading the tab with a ?q= link");

  // Margin's ChatGPT tab really was a hidden background tab, and really got a real Enter
  const helpers = (await json("/json")).filter((t) => t.type === "page" && t.id !== chat.id && /chatgpt\.com/.test(t.url));
  const seen = [];
  for (const t of helpers) {
    const h = await attach(t.webSocketDebuggerUrl);
    seen.push(await h.evaluate(() => ({ vis: document.visibilityState, real: !!window.__realEnter })));
    if (process.exitCode) {
      await h.evaluate(() => { window.__ticks = 0; setInterval(() => window.__ticks++, 80); });
      await sleep(3000);
      console.log("DIAG timer ticks in 3 s (hidden tab):", await Promise.race([h.evaluate(() => window.__ticks), sleep(3000).then(() => "no reply")]));
    }
    if (process.exitCode) console.log("DIAG tab:", JSON.stringify(await (await fetch(`http://127.0.0.1:${dbg}/json`)).json().then((l) => l.filter((x) => x.type === "page").map((x) => x.url.slice(0, 60)))));
    if (process.exitCode) console.log("DIAG helper:", JSON.stringify(await h.evaluate(() => ({ url: location.href, users: document.querySelectorAll("[data-user-message-bubble]").length, turns: [...document.querySelectorAll("div[data-chatgpt-assistant-response]")].map((t) => ({ final: t.hasAttribute("data-final-response"), text: t.innerText.slice(0, 80) })), stop: !!document.querySelector('form button[aria-label="Stop"]:not(#idle-stop)'), box: (document.querySelector("[data-composer-markdown]") || {}).textContent?.slice(0, 40) }))));
    h.close();
  }
  ok(seen.length > 0 && seen.every((s) => s.vis === "hidden"), `Margin's ChatGPT tab was a real background tab (${seen.map((s) => s.vis).join(", ") || "none"})`);
  ok(seen.some((s) => s.real), "...and the question went out with a real Enter");
  ok(await page.evaluate(() => document.visibilityState === "visible"), "your chat tab stayed in front");
  // the "Margin" tab group was open while it answered (Chrome freezes a collapsed group's
  // tabs), and folds up again once it's done
  const sw = (await json("/json")).find((t) => t.type === "service_worker" && /\/src\/background\.js$/.test(t.url));
  if (sw) {
    const w = await attach(sw.webSocketDebuggerUrl);
    // (wait for the whole answer: a background tab still runs its timers only about once a second)
    for (let i = 0; i < 60; i++) {
      const r = await w.send("Runtime.evaluate", { expression: "active.size", returnByValue: true });
      if (r.result && r.result.result && r.result.result.value === 0) break;
      await sleep(500);
    }
    await sleep(2500);
    const raw = await w.send("Runtime.evaluate", { expression: "chrome.tabGroups.query({ title: \"Margin\" }).then((g) => g.map((x) => x.collapsed))", returnByValue: true, awaitPromise: true });
    const groups = raw.result && raw.result.result && raw.result.result.value;
    if (!(groups && groups[0])) console.log("DIAG awake:", JSON.stringify((await w.send("Runtime.evaluate", { expression: "JSON.stringify({ awake: [...awake], active: [...active.keys()], workers: Object.values(state).map((s) => s.workerTabId) })", returnByValue: true })).result.result.value));
    ok(groups && groups.length === 1 && groups[0] === true, `...and the Margin tab group folds up again once it's done (${JSON.stringify(groups)})`);
    w.close();
  } else ok(false, "found Margin's background part");
  page.close();
} catch (e) {
  ok(false, String((e && e.stack) || e));
} finally {
  done();
}
