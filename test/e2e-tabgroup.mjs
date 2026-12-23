// The "Margin" tab group in a real window: it never opens while Margin isn't in use.
// A friend's feedback (Dec 16): "Randomly opens tab group when it's not in use". Checked here:
// - it stays folded while you point at lines, ask, read, open a tab beside your chat, or open a
//   link from it (looked at every 30 ms);
// - closing the last of your own tabs closes the window, as it would without Margin (the browser
//   used to unfold the group and put Margin's ChatGPT tab in front instead);
// - after the browser restarts, the tabs Margin had open (brought back by the browser in their
//   "Margin" group, though Margin has forgotten them) are closed; your own tabs stay.
// Run: xvfb-run -a node test/e2e-tabgroup.mjs   (needs a screen; Xvfb gives it one)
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
const within = (ms, p) => Promise.race([p, sleep(ms).then(() => null)]);

// the stand-in chatgpt.com (only takes real key presses, like the real one)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-tg-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=chatgpt.com"], { stdio: "ignore" });
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const p = new URL(req.url, "https://chatgpt.com").pathname;
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (p.startsWith("/repos/")) return res.writeHead(404), res.end("{}");
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-chatgpt.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const chromePath = createRequire(import.meta.url)("playwright").chromium.executablePath();

// one DevTools connection to one tab (or the browser, or Margin's background part)
async function attach(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0;
  const wait = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) wait.get(m.id)(m), wait.delete(m.id);
  };
  ws.onclose = () => [...wait.values()].forEach((r) => r({})); // (the browser went away)
  const send = (method, params = {}) => new Promise((r) => (wait.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const evaluate = async (expr) => {
    const r = await within(3000, send("Runtime.evaluate", { expression: typeof expr === "function" ? `(${expr})()` : expr, returnByValue: true, awaitPromise: true }));
    return r && r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { send, evaluate, close: () => ws.close() };
}

// a plain Chromium window, not driven by Playwright (so Margin's tabs are real background tabs)
async function launch(profile, restore) {
  const dbg = 9200 + Math.floor(Math.random() * 500);
  const proc = spawn(chromePath, [
    `--user-data-dir=${profile}`,
    ...(restore ? ["--restore-last-session"] : []),
    `--remote-debugging-port=${dbg}`,
    "--no-first-run",
    "--no-sandbox",
    "--no-default-browser-check",
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
    "--window-size=1500,900",
    ...(restore ? [] : ["about:blank"]),
  ], { stdio: "ignore" });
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
  await json("/json/version");
  await sleep(2500); // the extension starts
  const background = async () => {
    for (let i = 0; i < 20; i++) {
      const sw = (await json("/json")).find((t) => t.type === "service_worker" && /\/src\/background\.js$/.test(t.url));
      if (sw) return attach(sw.webSocketDebuggerUrl);
      await sleep(250);
    }
    throw new Error("no background part");
  };
  return { proc, json, background, alive: () => proc.exitCode === null && !proc.killed, kill: () => proc.kill() };
}

const GROUPS = `chrome.tabGroups.query({}).then(async (gs) => ({ groups: gs.map((g) => ({ id: g.id, folded: g.collapsed, title: g.title })), tabs: (await chrome.tabs.query({})).map((t) => ({ id: t.id, group: t.groupId, active: t.active })) }))`;
// one look (null: the browser answered with an error, as it can while its window closes, so look
// again; undefined: it's gone)
const look = async (w) => {
  const v = await w.evaluate(GROUPS);
  return v && (v.groups ? v : null);
};

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "margin-tg-"));
let b = null;
try {
  // ---------------- 1. the group stays folded while you use Margin and your tabs ----------------
  b = await launch(profile, false);
  const chat = await b.json(`/json/new?https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890`, "PUT");
  for (const t of await b.json("/json")) if (t.type === "page" && t.id !== chat.id) await fetch(`http://127.0.0.1:${(new URL(chat.webSocketDebuggerUrl)).port}/json/close/${t.id}`);
  const page = await attach(chat.webSocketDebuggerUrl);
  const until = async (fn, ms) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await page.evaluate(fn).catch(() => null);
      if (v || Date.now() > end) return v;
      await sleep(200);
    }
  };
  await until(() => !!document.querySelector("div[data-response-body] .katex-display") && !!document.querySelector("margin-notes"), 15000);
  await sleep(1200);
  const w = await b.background();
  const looks = [];
  let phase = "start";
  let watching = true;
  const watch = (async () => {
    while (watching) {
      const v = await look(w);
      if (v) looks.push({ phase, at: Date.now(), ...v });
      else if (!b.alive() || (v === undefined && phase === "close-last")) break;
      await sleep(30);
    }
  })();
  const lineAt = (txt) => page.evaluate(`(() => { const p = [...document.querySelectorAll("div[data-response-body] p")].find((e) => e.textContent.includes(${JSON.stringify(txt)})); const r = p.getBoundingClientRect(); return { x: r.left + 80, y: r.top + r.height / 2 }; })()`);
  const mouse = (at, type, n) => page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: type === "mouseMoved" ? "none" : "left", clickCount: n });
  const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  async function ask(txt, q) {
    const at = await lineAt(txt);
    await mouse(at, "mouseMoved", 0);
    await sleep(300);
    for (const n of [1, 2]) await mouse(at, "mousePressed", n), await mouse(at, "mouseReleased", n);
    await until(() => !!document.querySelector("margin-notes")?.shadowRoot?.querySelector(".compose textarea"), 5000);
    await sleep(800);
    await page.send("Input.insertText", { text: q });
    for (const type of ["rawKeyDown", "char", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, ...enter, ...(type === "char" ? { text: "\r" } : {}) });
    return until(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card .a")].filter((e) => /for even|Simply/.test(e.innerText)).length, 60000);
  }
  phase = "point";
  const at = await lineAt("cosine coefficient");
  for (let i = 0; i < 5; i++) await mouse({ x: at.x + i * 10, y: at.y }, "mouseMoved", 0), await sleep(300);
  phase = "ask";
  ok(await ask("cosine coefficient", "REALKEYS why do only odd n survive?"), "a question is answered from Margin's ChatGPT tab");
  phase = "read";
  await sleep(3000);
  const chatId = await w.evaluate(`chrome.tabs.query({ active: true }).then((t) => t[0].id)`);
  phase = "tab beside"; // Share, Study sheet and All notes open next to your chat like this
  const beside = await w.evaluate(`chrome.tabs.get(${chatId}).then((c) => chrome.tabs.create({ url: "about:blank#beside", index: c.index + 1, openerTabId: c.id })).then((t) => t.id)`);
  await sleep(1500);
  await w.evaluate(`chrome.tabs.remove(${beside}).then(() => chrome.tabs.update(${chatId}, { active: true })).then(() => 1)`);
  phase = "link"; // a link you open from your chat, in the background
  const link = await w.evaluate(`chrome.tabs.create({ url: "about:blank#link", openerTabId: ${chatId}, active: false }).then((t) => t.id)`);
  await sleep(1500);
  await w.evaluate(`chrome.tabs.remove(${link}).then(() => 1)`);
  await sleep(1000);
  const before = looks.filter((x) => x.groups.length);
  // (the browser makes every group unfolded and Margin folds it in the next call: on a slow computer
  // a look can land in between. That's a look or two before the group was ever folded, no more)
  const folded = new Set();
  const open = [];
  let justMade = 0;
  for (const x of before)
    for (const g of x.groups) {
      if (g.folded) folded.add(g.id);
      else if (folded.has(g.id)) open.push(x);
      else justMade++;
    }
  ok(before.length > 50 && open.length === 0 && justMade <= 2, `the Margin group stays folded while you point, ask, read and open tabs (${before.length} looks, ${open.length} open${open.length ? `: ${[...new Set(open.map((x) => x.phase))].join(", ")}` : ""}, ${justMade} as it was made)`);
  ok(before.every((x) => x.groups.length <= 1), "...and there's only ever one Margin group");

  // ---------------- 2. closing the last of your own tabs closes the window ----------------
  phase = "close-last";
  const n = looks.length;
  const shut = Date.now();
  await w.evaluate(`chrome.tabs.remove(${chatId}).then(() => 1)`);
  for (let i = 0; i < 40 && b.alive(); i++) await sleep(150);
  watching = false;
  await within(2000, watch);
  const after = looks.slice(n);
  // (the browser itself unfolds the group as it moves to Margin's tab, before Margin hears of it:
  // a flash, then the window closes. How long a flash is up to the browser and the computer: a
  // look or two here, five on a busy one. Margin leaving it open would be seconds, or for good.)
  const unfolded = after.filter((x) => x.groups.some((g) => !g.folded));
  const openAfter = unfolded.length;
  const flash = openAfter ? unfolded[openAfter - 1].at - shut : 0;
  ok(!b.alive() && (openAfter <= 2 || flash < 1500), `closing your last tab closes the window, as without Margin, instead of leaving the Margin group open with its ChatGPT tab in front (${after.length} looks after, ${openAfter} open, for ${flash} ms; browser ${b.alive() ? "still open" : "closed"})`);
  page.close();
  w.close();
  b.kill();
  await sleep(1500);

  // ---------------- 3. after a restart, the tabs Margin had open are closed ----------------
  // Again, with a question asked and a tab of your own beside it; then the browser quits.
  b = await launch(profile, false);
  const chat2 = await b.json(`/json/new?https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890`, "PUT");
  await b.json(`/json/new?about:blank#mine`, "PUT");
  await fetch(`http://127.0.0.1:${(new URL(chat2.webSocketDebuggerUrl)).port}/json/activate/${chat2.id}`);
  const page2 = await attach(chat2.webSocketDebuggerUrl);
  const until2 = async (fn, ms) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await page2.evaluate(fn).catch(() => null);
      if (v || Date.now() > end) return v;
      await sleep(200);
    }
  };
  await until2(() => !!document.querySelector("div[data-response-body] .katex-display") && !!document.querySelector("margin-notes"), 15000);
  await sleep(1200);
  const at2 = await page2.evaluate(`(() => { const p = [...document.querySelectorAll("div[data-response-body] p")].find((e) => e.textContent.includes("cosine coefficient")); const r = p.getBoundingClientRect(); return { x: r.left + 80, y: r.top + r.height / 2 }; })()`);
  const mouse2 = (type, n) => page2.send("Input.dispatchMouseEvent", { type, x: at2.x, y: at2.y, button: type === "mouseMoved" ? "none" : "left", clickCount: n });
  await mouse2("mouseMoved", 0);
  await sleep(300);
  for (const k of [1, 2]) await mouse2("mousePressed", k), await mouse2("mouseReleased", k);
  await until2(() => !!document.querySelector("margin-notes")?.shadowRoot?.querySelector(".compose textarea"), 5000);
  await sleep(800);
  await page2.send("Input.insertText", { text: "REALKEYS why do only odd n survive?" });
  for (const type of ["rawKeyDown", "char", "keyUp"]) await page2.send("Input.dispatchKeyEvent", { type, ...enter, ...(type === "char" ? { text: "\r" } : {}) });
  await until2(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card .a")].some((e) => /for even/.test(e.innerText)), 60000);
  const w2 = await b.background();
  const had = await look(w2);
  ok(had && had.groups.length === 1, `before the restart: one Margin group (${JSON.stringify(had && had.groups.map((g) => g.title))})`);
  await sleep(1500);
  const bw = await attach((await b.json("/json/version")).webSocketDebuggerUrl);
  await within(3000, bw.send("Browser.close"));
  for (let i = 0; i < 40 && b.alive(); i++) await sleep(150);
  b.kill();
  await sleep(1000);
  b = await launch(profile, true);
  const w3 = await b.background();
  let back = null;
  for (let i = 0; i < 20; i++) {
    back = await look(w3);
    if (back && !back.groups.length) break;
    await sleep(250);
  }
  ok(back && back.groups.length === 0, `after the restart, the tab Margin had open (and its group) is gone (${JSON.stringify(back && back.groups)})`);
  // The browser was closed before your last question was answered. It's asked again, but only once
  // you look at that chat: until then Margin opens nothing.
  await sleep(3000);
  const quiet = await look(w3);
  const chatTab = (await b.json("/json")).find((t) => t.type === "page" && /chatgpt\.com\/c\//.test(t.url));
  const p3 = chatTab && (await attach(chatTab.webSocketDebuggerUrl));
  const answers = () => p3.evaluate(`[...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card .a")].filter((e) => /for even/.test(e.innerText)).length`).catch(() => 0);
  const beforeYouLook = p3 ? await answers() : -1;
  await w3.evaluate(`chrome.tabs.query({ url: "https://chatgpt.com/c/*" }).then(([t]) => chrome.tabs.update(t.id, { active: true })).then(() => 1)`);
  let came = 0;
  for (let i = 0; i < 100 && came < 2 && p3; i++) (came = await answers()), await sleep(200);
  const then = await look(w3);
  ok(quiet && !quiet.groups.length && beforeYouLook < 2 && came === 2 && then && then.groups.length === 1 && then.groups[0].folded, `...a question the restart cut short is answered once you look at that chat, and not before (${JSON.stringify({ groups: quiet && quiet.groups.length, beforeYouLook, came, then: then && then.groups })})`);
  ok(back && back.tabs.length >= 2, `...and your own tabs came back (${back && back.tabs.length} tabs)`);
  w3.close();
} catch (e) {
  ok(false, String((e && e.stack) || e));
} finally {
  if (b) b.kill();
  server.close();
}
