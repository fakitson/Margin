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

// what the helper's fresh-chat address gets: the chat, a login wall, a trip to another site,
// a page with no chat box, or the chat after a long wait
let helperPage = "chat";
const helperLoads = []; // every time a helper page (a fresh chat, or any page at chatgpt.com/) is loaded
const NOBOX = `<!doctype html><html><body><h1>Something new is coming</h1><p>We're updating ChatGPT. Check back soon.</p></body></html>`;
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
  if (helperUrl || u.searchParams.has("q") || (host === "chatgpt.com" && u.pathname === "/")) helperLoads.push({ at: Date.now(), url: req.url });
  if (helperUrl && helperPage === "login") return res.writeHead(200, { "content-type": "text/html" }), res.end(LOGIN);
  if (helperUrl && helperPage === "away") return res.writeHead(302, { location: "https://login.margin-test.invalid/signin" }), res.end();
  // the site changed its page: no chat box anywhere (and no login wall either)
  if (helperUrl && helperPage === "nobox") return res.writeHead(200, { "content-type": "text/html" }), res.end(NOBOX);
  const send = () => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(fs.readFileSync(path.join(here, host === "gemini.google.com" ? "mock-gemini.html" : "mock-chatgpt.html")));
  };
  // a slow connection: the helper page takes 10 s to arrive (or 3)
  if (helperUrl && /^slow/.test(helperPage)) return void setTimeout(send, helperPage === "slow" ? 10000 : 3000);
  send();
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
    `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP gemini.google.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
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

// Before a case that needs a fresh helper page (a login wall, a slow, broken or missing page):
// close every helper tab Margin has open, warmed-up ones included. Margin warms a helper tab
// while your mouse rests on a chat line; one warmed before the test switched pages would just
// answer, and the broken page would never load (that made these checks fail about 1 run in 3).
async function closeHelpers() {
  const sw = ctx.serviceWorkers().filter((w) => w.url().includes("background.js")).at(-1);
  for (let i = 0; i < 50; i++) {
    const left = await sw
      .evaluate(async () => {
        const ids = Object.values((await chrome.storage.session.get("helpers")).helpers || {}).map((x) => x.workerTabId).filter((x) => x != null);
        const tabs = (await chrome.tabs.query({})).filter((t) => ids.includes(t.id));
        for (const t of tabs) await chrome.tabs.remove(t.id).catch(() => {});
        return tabs.length;
      })
      .catch(() => 0);
    if (!left) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}

const told = new Set(); // every error a note showed
async function open(name) {
  const site = SITES[name];
  const page = await ctx.newPage();
  await page.bringToFront();
  await page.goto(site.url);
  await page.waitForSelector(`${site.answer} .katex-display`);
  await page.waitForTimeout(1000);
  const S = (sel, o) => page.locator("margin-notes").locator(sel, o);
  const line = page.locator(`${site.answer} p`, { hasText: "cosine coefficient" }).first();
  // Ask a new question about the line. Resolves with timings (ms from Enter) and the note's end state.
  // during: run every 200 ms while waiting; wait: how long to wait for the answer (ms)
  async function ask(q, { typeMs = 0, onFirst, during, wait = 60000 } = {}) {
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
    const end = Date.now() + wait;
    let duringAt = 0;
    while (Date.now() < end) {
      if (during && Date.now() - duringAt > 200) {
        duringAt = Date.now();
        await during();
      }
      const st = await card
        // (the waiting words above the shimmer lines aren't the answer)
        .evaluate((c) => ({ text: ((a) => (a && !a.querySelector(".skel") ? a.innerText : ""))(c.querySelector(".a")), err: (c.querySelector(".err") || {}).innerText || "", open: c.matches(":not(.busy):has(.turns)") }))
        .catch(() => ({}));
      if (!first && st.text && st.text.trim()) {
        first = Date.now() - t0;
        if (onFirst) await onFirst();
      }
      if (st.err) {
        error = st.err;
        told.add(st.err.split("\n")[0]);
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
  // the helper tab that is answering: a warmed-up spare tab can sit beside it, so pick the
  // one that was sent the question (reloading the spare would leave the answer untouched)
  const helperTab = async (q) => {
    const tabs = ctx.pages().filter((p) => p !== page && (site.helper(p.url()) || (name === "chatgpt" && /chatgpt\.com\/(c\/|$)/.test(p.url())))); // (kept chats too)
    if (q) for (const t of tabs) if (await t.evaluate((q) => String(window.__lastQ || "").includes(q), q).catch(() => false)) return t;
    return tabs[0];
  };
  return { page, S, ask, helperTab };
}

// ---------------- timings ----------------
for (const name of ["gemini", "chatgpt"]) { // (Gemini first: knowing the background tab from there, you still read what ChatGPT's bar is)
  const { page, S, ask } = await open(name);
  if (!timingOnly) {
    // a laptop's window: the grey words in the question box fit
    await page.setViewportSize({ width: 1440, height: 860 });
    await page.waitForTimeout(300);
    const l = await page.locator(`${SITES[name].answer} p`, { hasText: "cosine coefficient" }).first().boundingBox();
    await page.mouse.move(l.x + 100, l.y + l.height / 2, { steps: 3 });
    await page.mouse.dblclick(l.x + 100, l.y + l.height / 2);
    await S(".compose textarea").waitFor();
    const w = await S(".compose textarea").evaluate((f) => {
      const g = document.createElement("canvas").getContext("2d");
      const cs = getComputedStyle(f);
      // (in its own letters, and in wide ones: not every computer has the same)
      const wide = [cs.font, `${cs.fontSize} "DejaVu Sans", Verdana`].map((font) => ((g.font = font), g.measureText(f.placeholder).width));
      return { words: f.placeholder, needs: Math.ceil(Math.max(...wide)), has: Math.floor(f.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) };
    });
    ok(w.needs <= w.has && /Enter/.test(w.words), `${name}: on a laptop, the grey words in the question box fit (${JSON.stringify(w)})`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
  // first question: the helper tab doesn't exist yet; you take ~1.5 s to type
  const a = await ask("Why do only odd n survive?", { typeMs: 1500 });
  // (ChatGPT: the browser shows a bar about "debugging" while Margin presses Enter for you)
  const says = await S(".toast").innerText({ timeout: 1000 }).catch(() => "");
  if (!timingOnly) ok(/background tab/.test(says) && /debugging/.test(says) === (name === "chatgpt"), `${name}: your first question says what the background tab is${name === "chatgpt" ? ", and the “debugging” bar" : ""} (${says})`);
  if (!timingOnly) await page.setViewportSize({ width: 1680, height: 940 });
  // second question: a fresh chat loads while you type
  const b = await ask("Why do only odd n survive, again?", { typeMs: 1500 });
  console.log(`      ${name}: first question: text after ${a.first} ms, done after ${a.done} ms; next question: ${b.first} / ${b.done} ms`);
  ok(!a.error && !b.error && /for even/.test(a.text) && /for even/.test(b.text), `${name}: both answers arrive`);
  // you're only reading, your mouse over the answer: Margin's tab (and its tab group) doesn't show up
  await closeHelpers();
  await page.reload();
  await page.waitForSelector(`${SITES[name].answer} .katex-display`);
  await page.waitForTimeout(1000);
  const line = await page.locator(`${SITES[name].answer} p`).first().boundingBox();
  for (let i = 0; i < 6; i++) await page.mouse.move(line.x + 60 + i * 12, line.y + line.height / 2, { steps: 2 }), await page.waitForTimeout(250);
  const marked = await page.locator("margin-notes").locator(".hover-mark.on").count();
  const shown = ctx.pages().filter((p) => p !== page && SITES[name].helper(p.url())).length;
  ok(marked === 1 && !shown, `${name}: pointing at a line, without asking, opens no Margin tab (${shown})`);
  await page.close();
}
// ---------------- Gemini reveals the end of an answer with an animation ----------------
// A background tab never runs animation frames, so the end of the answer used to be missing.
{
  const { page, ask } = await open("gemini");
  const hidden = await ctx.pages().length;
  const r = await ask("REVEAL Why do only odd n survive?");
  if (process.env.DBG2) for (const p of ctx.pages()) console.log("DBG2", p.url(), await p.evaluate(() => ({ f: !!window.__marginFrames, hidden: document.hidden, attr: document.documentElement.hasAttribute("data-margin-helper") })).catch((e) => String(e)));
  ok(!r.error && /4\/\(?n/.test(r.text.replace(/\s+/g, "")) && /giving/.test(r.text), `Gemini: the whole answer arrives even though its end is revealed by an animation (${JSON.stringify(r.text.slice(-60))})`);
  await page.close();
}

// ---------------- several questions at once ----------------
// Notes asked one right after the other are answered side by side, each in its own helper tab
// (no more than 3), and the helper tabs sit in one collapsed "Margin" group. A fourth waits for
// its turn, and its note says so until then.
{
  const { page, S } = await open("chatgpt");
  const before = await S(".card:not(.composer)").count();
  const lines = page.locator(`${SITES.chatgpt.answer} > *`);
  const t0 = Date.now();
  for (let i = 0; i < 4; i++) {
    await lines.nth(i).scrollIntoViewIfNeeded();
    const b = await lines.nth(i).boundingBox();
    const x = i === 2 ? b.x + b.width / 2 : b.x + 60; // (the third is a formula, in the middle)
    await page.mouse.move(x, b.y + b.height / 2, { steps: 3 });
    await page.waitForTimeout(150);
    await page.mouse.dblclick(x, b.y + b.height / 2);
    await S(".compose textarea").waitFor();
    await page.keyboard.type(`SLOWLY question ${i + 1}`, { delay: 0 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
  }
  let states = [];
  const said = {}; // what each note says while it waits, by its question
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    states = await S(".card:not(.composer)").evaluateAll((cs, n) => cs.slice(n).map((c) => ({ q: (c.querySelector(".title").innerText.match(/question (\d)/) || [])[1], say: (c.querySelector(".turns .say > span:not(.out)") || {}).textContent || "", text: ((c.querySelector(".a:not(:has(.skel))") || {}).innerText || "").trim(), err: (c.querySelector(".err") || {}).innerText || "", done: c.matches(":not(.busy):has(.turns)") })), before);
    for (const x of states) if (x.q && x.say && (said[x.q] ||= []).at(-1) !== x.say) said[x.q].push(x.say);
    if (states.length >= 4 && states.every((x) => x.err || (x.done && x.text))) break;
    await page.waitForTimeout(100);
  }
  const took = Date.now() - t0;
  ok(states.length === 4 && states.every((x) => !x.err && x.text), `four questions at once: all answered (${took} ms) ${JSON.stringify(states.map((x) => x.err || x.text.slice(0, 30)))}`);
  ok([1, 2, 3].every((i) => said[i] && said[i][0] === "On it" && !said[i].includes("Next in line")) && (said[4] || []).slice(0, 2).join(" → ") === "Next in line → On it", `...three of them right away; the fourth says it's next in line, until its turn comes (${JSON.stringify(said)})`);
  const helpers = ctx.pages().filter((p) => p !== page && SITES.chatgpt.helper(p.url()));
  ok(helpers.length >= 2 && helpers.length <= 3, `answered side by side in ${helpers.length} helper tabs (at most 3)`);
  const groups = await ctx.serviceWorkers()[0].evaluate(async () => {
    const st = (await chrome.storage.session.get("helpers")).helpers || {};
    const ids = Object.values(st).map((x) => x.workerTabId).filter((x) => x != null);
    const tabs = await Promise.all(ids.map((id) => chrome.tabs.get(id).catch(() => null)));
    const g = tabs.filter(Boolean).map((t) => t.groupId);
    const info = g[0] > -1 ? await chrome.tabGroups.get(g[0]) : null;
    return { n: g.length, same: g.length > 1 && g.every((x) => x === g[0] && x > -1), title: info && info.title, collapsed: info && info.collapsed };
  });
  ok(groups.same && groups.title === "Margin", `the helper tabs share one "Margin" tab group (${JSON.stringify(groups)})`);
  await page.close();
}
// ---------------- the quickest way to ask: double-click, Enter ----------------
// Opening the question box gets Margin's tab ready; Enter right after it asks. On a computer with
// a lot to do, both loaded the same tab at the same moment. The browser refused one of them, so
// Margin opened a second tab, and the question, or the one after it, waited 40 s for a tab that
// had been given up. (The background's look at a tab is slowed down here, so that it happens
// every time instead of once in fifty.)
{
  await closeHelpers();
  const { page, S, ask } = await open("chatgpt");
  const sw = ctx.serviceWorkers().filter((w) => w.url().includes("background.js")).at(-1);
  await sw.evaluate(() => {
    const get = chrome.tabs.get.bind(chrome.tabs);
    globalThis.__tabsGet = chrome.tabs.get;
    chrome.tabs.get = (id) => new Promise((r) => setTimeout(r, 150)).then(() => get(id));
  });
  const took = [];
  for (let i = 0; i < 3; i++) {
    const r = await ask("", { wait: 9000 });
    took.push(r.error || (r.done ? r.done : "no answer in 9 s"));
    await page.waitForTimeout(300);
  }
  const tabs = ctx.pages().filter((p) => p !== page && SITES.chatgpt.helper(p.url())).length;
  ok(took.every((t) => t < 4000), `double-click and Enter at once, three times: each one is answered without a wait (${took.join(", ")} ms)`);
  ok(tabs === 1, `...all in Margin's one tab (${tabs})`);
  await sw.evaluate(() => void (chrome.tabs.get = globalThis.__tabsGet));

  // You look at Margin's tab while it's still loading for your question, and go back: the
  // answer comes. (It used to wait 40 s and then say that ChatGPT took too long to open.)
  await closeHelpers();
  helperPage = "slowish";
  let looked = 0;
  const look = async () => {
    if (looked) return;
    looked = await sw.evaluate(async () => {
      const ids = Object.values((await chrome.storage.session.get("helpers")).helpers || {}).map((x) => x.workerTabId);
      const all = await chrome.tabs.query({});
      const it = all.find((t) => ids.includes(t.id) && t.status === "loading");
      const mine = all.find((t) => t.active);
      if (!it || !mine) return 0;
      await chrome.tabs.update(it.id, { active: true });
      await new Promise((r) => setTimeout(r, 400));
      await chrome.tabs.update(mine.id, { active: true });
      return 1;
    });
  };
  const r = await ask("Why do only odd n survive?", { during: look, wait: 12000 });
  helperPage = "chat";
  ok(looked === 1 && !r.error && /for even/.test(r.text) && r.done < 7000, `looking at Margin's tab while it loads doesn't lose the question (${r.done ? r.done + " ms" : "no answer in 12 s"}) ${r.error}`);

  // The browser won't load anything in Margin's tab any more: the question goes to a new one, and
  // the old one doesn't stay behind in your tab bar.
  const stuck = await sw.evaluate(async () => {
    const id = Object.values((await chrome.storage.session.get("helpers")).helpers || {}).map((x) => x.workerTabId).find((x) => x != null);
    globalThis.__tabsUpdate = chrome.tabs.update;
    const update = chrome.tabs.update.bind(chrome.tabs);
    chrome.tabs.update = (i, o) => (i === id && o && o.url ? Promise.reject(new Error("Tabs cannot be edited right now (user may be dragging a tab).")) : update(i, o));
    return id;
  });
  const next = await ask("Why do only odd n survive?", { wait: 12000 });
  await page.waitForTimeout(500);
  const left = ctx.pages().filter((p) => p !== page && SITES.chatgpt.helper(p.url())).length;
  ok(stuck != null && !next.error && /for even/.test(next.text) && left === 1, `a tab of Margin's that can't be used any more is replaced, and closed (${next.done ? next.done + " ms" : "no answer in 12 s"}, ${left} tab${left === 1 ? "" : "s"}) ${next.error}`);
  await sw.evaluate(() => void (chrome.tabs.update = globalThis.__tabsUpdate));
  await page.close();
  await closeHelpers();
}

// ---------------- two questions at the same moment ----------------
// Two answers were on their way when the browser was closed: both are asked for again at the same
// moment, as you look at that chat. Each gets its tab, and both tabs are in Margin's one group.
// (Neither saw the other's group yet, so each made one. Making a group takes a moment longer here,
// so that it happens every time instead of now and then.)
{
  const sw = ctx.serviceWorkers().filter((w) => w.url().includes("background.js")).at(-1);
  const two = await sw.evaluate(async () => {
    const group = chrome.tabs.group.bind(chrome.tabs);
    globalThis.__tabsGroup = chrome.tabs.group;
    chrome.tabs.group = (o) => new Promise((r) => setTimeout(r, 200)).then(() => group(o));
    const [key, rec] = Object.entries(await chrome.storage.local.get(null)).find(([, v]) => v && Array.isArray(v.notes) && v.notes.length > 1 && v.notes.every((n) => n.turns.length === 1 && !/PAUSE|STALL|REVEAL/.test(n.turns[0].q)) && v.notes.some((n) => /SLOWLY/.test(n.turns[0].q)));
    const ids = rec.notes.slice(-2).map((n) => n.id);
    await chrome.storage.local.set({ [key]: { ...rec, updated: Date.now(), notes: rec.notes.map((n) => (ids.includes(n.id) ? { ...n, unfinished: Date.now(), reqId: `again-${n.id}`, turns: [{ ...n.turns[0], a: "" }] } : n)) } });
    return ids;
  });
  const { page, S } = await open("chatgpt");
  const texts = () => S(".card:not(.composer)").evaluateAll((cs, ids) => cs.filter((c) => ids.includes(c.dataset.id)).map((c) => (c.querySelector(".a:not(:has(.skel))") || { innerText: "" }).innerText.trim()), two);
  let answers = [];
  for (const end = Date.now() + 30000; Date.now() < end; await page.waitForTimeout(100)) {
    answers = await texts();
    if (answers.length === 2 && answers.every((t) => /for even|Simply/.test(t))) break;
  }
  const at = await sw.evaluate(async () => {
    const groups = await chrome.tabGroups.query({ title: "Margin" });
    return { groups: groups.length, tabs: (await Promise.all(groups.map((g) => chrome.tabs.query({ groupId: g.id })))).map((t) => t.length) };
  });
  ok(answers.length === 2 && answers.every((t) => /for even|Simply/.test(t)), `two questions cut short by a restart are both answered (${JSON.stringify(answers.map((t) => t.slice(0, 20)))})`);
  ok(at.groups === 1 && at.tabs[0] === 2, `...side by side, in one "Margin" group (${JSON.stringify(at)})`);
  await sw.evaluate(() => void (chrome.tabs.group = globalThis.__tabsGroup));
  await page.close();
  await closeHelpers();
}
if (timingOnly) {
  await ctx.close();
  server.close();
  process.exit();
}

// ---------------- the answer read back ----------------
{
  const { page, S, ask, helperTab } = await open("chatgpt");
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

  // the helper tab is lost mid-answer (it reloads, or crashes): the question is asked once more by
  // itself. What had arrived stays in the note until the new answer is past it. Lost again: a clear
  // error, quickly, and you keep what had arrived.
  for (const [what, times] of [["reloading", 1], ["reloading again and again", 9], ["crashing", 1]]) {
    const Q = `SLOWLY (${what}) why do only odd n survive?`; // (its own words: a tab left from the scene before isn't taken for this one's)
    const was = await S(".card:not(.composer)").count();
    const long = []; // how much of an answer the note shows, all along
    let lost = 0;
    let lostAt = 0;
    const r2 = await ask(Q, {
      during: async () => {
        const n = await S(".card:not(.composer)").nth(was).evaluate((c) => ((a) => (a && !a.querySelector(".skel") ? a.innerText.trim().length : 0))(c.querySelector(".a"))).catch(() => 0);
        if (n || long.length) long.push(n);
        if (n < 20 || lost >= times || Date.now() - lostAt < 2500) return;
        const h = await helperTab(Q);
        if (!h || !(await h.evaluate((q) => (String(window.__lastQ || "").includes(q) && (document.querySelector("div[data-response-body]") || {}).innerText) || "", Q).catch(() => "")).trim()) return; // (not writing yet)
        lost++;
        lostAt = Date.now();
        if (what === "crashing") {
          const cdp = await ctx.newCDPSession(h);
          cdp.send("Page.crash").catch(() => {}); // (never answered)
        } else await h.reload().catch(() => {});
      },
    });
    const shrank = long.some((n, i) => i && n < long[i - 1] - 3);
    const asks = await page.evaluate((q) => (localStorage.getItem("went") || "").split("\n").filter((x) => x.includes(q)).length, `(${what})`);
    const seen = JSON.stringify({ lost, asks, ms: Date.now() - lostAt, error: r2.error.split("\n")[0].slice(0, 80), long: [long[0], long.at(-1)] });
    if (times === 1) ok(lost === 1 && Date.now() - lostAt < 28000 && !r2.error && /for odd|giving|only the odd/i.test(r2.text) && !shrank, `Margin's tab ${what} mid-answer: asked again by itself, the whole answer arrives, nothing you see goes away ${seen}`);
    else ok(lost === 2 && asks === 2 && /stopped answering/.test(r2.error) && Date.now() - lostAt < 9000 && r2.text.trim().length >= 15 && !shrank, `...${what}: one short line, and you keep what had arrived ${seen}`);
  }

  // ChatGPT breaks off half-way ("Network error"): the same
  {
    const once = await ask("BREAKSOFF why do only odd n survive?");
    ok(!once.error && /for odd|giving|line up/.test(once.text), `ChatGPT breaking off mid-answer: asked again by itself, the whole answer arrives (${once.done} ms) ${JSON.stringify([once.error, once.text.slice(-40)])}`);
    const ever = await ask("BREAKSOFFEVER why do only odd n survive?");
    ok(/part way|stopped/.test(ever.error) && /symmetric so that/.test(ever.text), `...twice: one short line, and you keep what had arrived ${JSON.stringify([ever.error.split("\n")[0], ever.text.slice(-40)])}`);
  }

  // ...but never when it's your limit or a login, nor for a note you deleted, nor in a page of yours
  {
    await closeHelpers(); // (a tab that crashed is one this test can't look into any more)
    const went = (w) => page.evaluate((w) => (localStorage.getItem("went") || "").split("\n").filter((q) => q.includes(w)).length, w);
    for (const w of ["HALFLIMIT", "HALFLOGIN"]) {
      const r = await ask(`${w} why do only odd n survive?`);
      await page.waitForTimeout(1500);
      ok((await went(w)) === 1 && !!r.error && /symmetric so that/.test(r.text), `${w === "HALFLIMIT" ? "your limit" : "a login"} half-way: not asked again, you keep what had arrived ${JSON.stringify([await went(w), r.error.split("\n")[0]])}`);
    }
    // (asks, and comes back once half of the answer is there)
    const half = async (q) => {
      const n = await S(".card:not(.composer)").count();
      const all = ask(q, { wait: 30000 }).catch(() => ({ error: "gone", text: "" }));
      const card = S(`.card[data-id="${await S(".card:not(.composer)").nth(n).getAttribute("data-id")}"]`);
      for (let i = 0; i < 150; i++, await page.waitForTimeout(100)) {
        const long = await card.evaluate((c) => ((a) => (a && !a.querySelector(".skel") ? a.innerText.trim().length : 0))(c.querySelector(".a")), null, { timeout: 500 }).catch(() => 0);
        const h = long >= 20 && (await helperTab(q));
        if (h && (await h.evaluate(() => (document.querySelector("div[data-response-body]") || {}).innerText || "").catch(() => "")).trim()) return { h, card, all };
      }
      return { card, all };
    };
    for (const undo of [false, true]) {
      const q = `HALFWAY ${undo ? "undone" : "deleted"}, why?`;
      const { h, card } = await half(q);
      await card.evaluate((c) => c.querySelector('[data-act="del"]').click());
      await page.waitForTimeout(300);
      if (undo) await page.locator("margin-notes").getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(300);
      await h.reload();
      for (let i = 0; i < 80 && (await went(q)) < 2; i++) await page.waitForTimeout(100);
      ok((await went(q)) === (undo ? 2 : 1), `Margin's tab reloads for a note you ${undo ? "deleted, and Undo: asked again" : "deleted: not asked again"} (asked ${await went(q)} times)`);
      if (undo) {
        const back = S(`.card:not(.composer)`, { hasText: q });
        const is = await back.evaluate(async (c) => {
          for (let k = 0; k < 150 && (c.querySelector(".busy, .skel") || c.matches(".busy") || !/line up with it/.test(c.textContent)); k++) await new Promise((r) => setTimeout(r, 200));
          return { n: c.className, text: (c.querySelector(".a") || {}).textContent, err: (c.querySelector(".err") || {}).textContent || "" };
        });
        ok(/^\s*Simply: a square wave .* line up with it\.\s*$/.test(is.text || "") && !is.err, `...and answered (folded or not) ${JSON.stringify(is)}`);
      }
    }
    // A next question waits, you delete the note, its answer comes, and only then you press Undo
    {
      const n = await S(".card:not(.composer)").count();
      ask("SLOWLY then gone and back, why?", { wait: 30000 }).catch(() => {});
      const note = await S(".card:not(.composer)").nth(n).getAttribute("data-id");
      const card = S(`.card[data-id="${note}"]`);
      await card.locator(".foot textarea").fill("And what waits?");
      await card.locator(".foot textarea").press("Enter");
      const waits = await card.locator(".queue > *").count();
      await card.evaluate((c) => c.querySelector('[data-act="del"]').click());
      const undo = page.locator("margin-notes").getByRole("button", { name: "Undo" });
      await undo.hover(); // (it stays while your mouse is on it)
      const sw = ctx.serviceWorkers().filter((w) => w.url().includes("background.js")).at(-1);
      const came = () => sw.evaluate(async (id) => Object.values(await chrome.storage.local.get(null)).flatMap((v) => (v && v.trash) || []).some((n) => n.id === id && /line up with it/.test(n.turns[0].a) && !n.unfinished), note);
      let there = false;
      for (let i = 0; i < 100 && !(there = await came()); i++) await page.waitForTimeout(100);
      await undo.click();
      // (attached: with this many notes it may show only its title)
      const next = await card.locator(".turns > .a", { hasText: /Simply|Because/ }).nth(1).waitFor({ state: "attached", timeout: 15000 }).then(() => true, () => false);
      ok(waits === 1 && there && next, `...its answer came while it was deleted: after Undo your next question is asked ${JSON.stringify([waits, there, next])}`);
    }
    // (Margin read the last answer of the chat you opened there, and put it in your note)
    for (const [what, url] of [["page", SITES.gemini.url], ["ChatGPT chat", SITES.chatgpt.url]]) {
      const { h, card } = await half(`HALFWAY then another ${what}, why?`);
      await h.bringToFront();
      await h.goto(url);
      await page.waitForTimeout(500);
      await page.bringToFront();
      const whole = await card.locator(".a", { hasText: /^\s*Simply: a square wave .* line up with it\.\s*$/ }).waitFor({ timeout: 30000 }).then(() => true, () => false);
      await page.waitForTimeout(600);
      ok(h.url() === url && whole, `you open another ${what} in Margin's tab: it stays, and your question is answered in a new tab ${JSON.stringify([h.url().slice(0, 34), (await card.innerText()).slice(-90)])}`);
      await h.close();
    }
    // The same with chats that are kept: another one of Margin's own (they all start with the same
    // words), and your own one, reloading, with your question shown a little differently or late.
    const sw = () => ctx.serviceWorkers().filter((w) => w.url().includes("background.js")).at(-1);
    await sw().evaluate(() => chrome.storage.local.set({ saveGptHistory: true }));
    await ask("Why a kept chat?");
    const first = (await helperTab("Why a kept chat?")).url();
    {
      const { h, card } = await half("HALFWAY then a chat of Margin's own, why?");
      const mine = h.url();
      await h.goto(first);
      const whole = await card.locator(".a", { hasText: /^\s*Simply: a square wave .* line up with it\.\s*$/ }).waitFor({ timeout: 30000 }).then(() => true, () => false);
      ok(/\/c\//.test(first) && mine !== first && h.url() === first && whole, `you open another chat of Margin's own in its tab: its answer never lands in your note ${JSON.stringify([(await card.innerText()).slice(-90)])}`);
      await h.close();
    }
    for (const what of ["in bold", "late", "late, and it's short", "never", "never, and it starts like the one before", "after a long start like the one before"]) {
      // (short: the chat's first question has the same words)
      const SAME = "Look at this part once more, with all we said about it. ".repeat(6).trim();
      const [before, q, between] = { "in bold": ["Why another kept chat?", "**Which** HALFWAY bold harmonics vanish?"], late: ["Why another kept chat?", "Which HALFWAY LATELY harmonics vanish?"], never: ["Why another kept chat?", "Which HALFWAY NOTKEPT harmonics vanish?"], "never, and it starts like the one before": ["Why another kept chat?", "Please explain this once more, HALFWAY NOTKEPT", "Please explain this once more, asked before"], "after a long start like the one before": ["Why another kept chat?", `${SAME} Why odd, SLOWLY?`, `${SAME} And before?`] }[what] || ["LATELY short, asked before?", "LATELY short"];
      const { card } = await ask(before);
      if (!(await card.locator(".foot textarea").isVisible())) await card.locator(".title").first().click();
      if (between) {
        await card.locator(".foot textarea").fill(between);
        await card.locator(".foot textarea").press("Enter");
        for (let i = 0; i < 150 && !(await card.evaluate((c) => c.querySelectorAll(".a").length === 2 && !c.matches(".busy") && !c.querySelector(".skel"))); i++) await page.waitForTimeout(100);
      }
      await card.locator(".foot textarea").fill(q);
      await card.locator(".foot textarea").press("Enter");
      let h = null;
      for (let i = 0; i < 150 && !h; i++, await page.waitForTimeout(100))
        for (const t of ctx.pages()) if (await t.evaluate((q) => String(window.__lastQ || "").trim() .startsWith(q) && !String(window.__lastQ).includes("asked before") && ([...document.querySelectorAll("div[data-response-body]")].at(-1) || {}).innerText.length > 20, q).catch(() => false)) h = t;
      await page.waitForTimeout(what === "in bold" || /^after/.test(what) ? 100 : 2500); // (at once, and a while later)
      await h.reload();
      const lost = /^never/.test(what); // (the site didn't keep it: asked again, in a new chat)
      let whole = false;
      for (let i = 0; i < 300 && !whole; i++, await page.waitForTimeout(100)) {
        const t = await card.locator(".a").last().textContent().catch(() => "");
        whole = (await card.locator(".a").count()) === (between ? 3 : 2) && (lost ? /^\s*(Simply: .* line up with it\.|Because [^]*giving [^]*)\s*$/ : between ? /Kept answer number 3 of this chat, all of it\./ : /Kept answer number 2 of this chat, all of it\./).test(t) && !(await card.evaluate((c) => c.matches(".busy")));
      }
      const times = await page.evaluate((q) => localStorage.getItem("went").split("\n").filter((x) => x.startsWith(q.slice(0, 40)) && !x.includes("asked before")).length, q);
      ok(whole && (times === 1 || q.startsWith(SAME)), `a follow-up, its chat reloads half-way and shows your question ${what}: ${lost ? "asked again in a new chat, never the answer before it" : "asked once, the whole answer"} (asked ${times} times) ${JSON.stringify((await card.locator(".a").last().innerText()).slice(-60))}`);
    }
    // ...and one that gets its address with a full page load, before Margin knows it
    for (const [what, q] of [["as you typed it", "LANDSplain, which vanish?"], ["with its formula typeset", "Why is $x^2+alpha$ odd, LANDSmath?"], ["cut short", "LANDScut, which vanish?"]]) {
      const r = await ask(q, { wait: 30000 });
      await page.waitForTimeout(500);
      const w = q.match(/LANDS\w+/)[0];
      ok((await went(w)) === 1 && !r.error && /Kept answer number 1/.test(r.text), `a new chat's page loads again, your question shown ${what}: asked once, answered (asked ${await went(w)} times, ${r.done} ms) ${r.error}`);
    }
    await sw().evaluate(() => chrome.storage.local.set({ saveGptHistory: false }));
    await closeHelpers();
    {
      // the site shows another chat of yours without loading a page
      const { h, card } = await half("HALFWAY then a chat about dinner, why?");
      await h.evaluate(() => {
        history.pushState(null, "", "/c/99999999-3456-7890-abcd-ef1234567890");
        for (const m of document.querySelectorAll("[data-user-message-bubble], [data-chatgpt-assistant-response]")) m.remove();
        addUser("What should I cook tonight?");
        const { turn, body } = addTurn();
        body.innerHTML = "<p>Lasagne, with a green salad and some bread on the side.</p>";
        turn.setAttribute("data-final-response", "");
      });
      let dinner = false;
      let whole = false;
      for (let i = 0; i < 300 && !whole; i++, await page.waitForTimeout(100)) {
        const t = await card.locator(".a").textContent().catch(() => "");
        dinner = dinner || /Lasagne/.test(t);
        whole = /^\s*Simply: a square wave .* line up with it\.\s*$/.test(t);
      }
      ok(whole && !dinner && /99999999/.test(h.url()), `...also without a page load: not for a moment ${JSON.stringify({ whole, dinner })}`);
      await h.close();
    }
    const temp = await ask("TEMPID, why?", { wait: 30000 });
    ok((await went("TEMPID")) === 1 && !temp.error && /line up with it/.test(temp.text), `a temporary chat with an address of its own: asked once, answered (asked ${await went("TEMPID")} times) ${temp.error}`);
    await closeHelpers();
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
  await closeHelpers();
  const l = await ask("Why do only odd n survive?");
  ok(/log in/i.test(l.error) && l.done < 12000, `a login wall says "log in" in ${l.done} ms: ${l.error.split("\n")[0].slice(0, 100)}`);
  // the helper page goes to another site (a sign-in page elsewhere, no connection)
  helperPage = "away";
  await closeHelpers();
  const w = await ask("Why do only odd n survive?");
  ok(/didn.t open|log/i.test(w.error) && w.done < 15000, `a helper page that never opens is reported in ${w.done} ms: ${w.error.split("\n")[0].slice(0, 100)}`);
  helperPage = "chat";
  const back = await ask("Why do only odd n survive?");
  ok(!back.error && /for even/.test(back.text), "and once it's fixed, the next question works");
  await page.close();
}
// ---------------- more that can go wrong in the helper tab: said plainly, and soon ----------------
{
  const { page, ask } = await open("chatgpt");
  const sw = () => ctx.serviceWorkers().filter((w) => w.url().includes("background.js")).at(-1);

  // You've used up your ChatGPT messages: its own words, at once (this used to wait 90 s for
  // an answer, then say only "got stuck waiting for the answer").
  const lim = await ask("LIMITME why do only odd n survive?");
  ok(/hit a limit/.test(lim.error) && !/STATISTICS|studying/.test(lim.error) && /reached our limit of messages per hour/.test(lim.error) && lim.done < 12000, `a "you've reached our limit" notice is said in ${lim.done} ms: ${lim.error.split("\n")[0].slice(0, 140)}`);
  // ChatGPT's "responses will use another model" notice is not a problem: it still answers
  const soft = await ask("SOFTLIMIT why do only odd n survive?");
  ok(!soft.error && /for even/.test(soft.text), `ChatGPT's "will use another model" notice doesn't stop the answer ${soft.error}`);

  // The same in another language: soon, in the site's words; and a notice that another model answers stops nothing
  const limES = await ask("LIMITES why do only odd n survive?", { wait: 20000 });
  ok(/hit a limit/.test(limES.error) && /Has alcanzado el límite de mensajes/.test(limES.error) && limES.done < 15000, `ChatGPT in Spanish: your limit is said too, in ${limES.done} ms: ${limES.error.split("\n")[0].slice(0, 140)}`);
  const softES = await ask("SUAVE why do only odd n survive?");
  ok(!softES.error && /for even/.test(softES.text), `...and “another model answers” doesn't stop the answer ${softES.error}`);
  const slow = await ask("NUEVO why do only odd n survive?", { wait: 30000 });
  ok(!slow.error && /for even/.test(slow.text), `...not even when it thinks for 9 s and the site has made its chat box anew ${slow.error}`);
  await closeHelpers();
  const title = await ask("TITLEONCE why do only odd n survive?", { wait: 30000 });
  ok(!title.error && /for even/.test(title.text), `a hiccup in a chat about limits is still only a hiccup: asked again by itself ${title.error}`);
  await closeHelpers();

  // You close the helper tab while its page is still loading: said at once (this used to
  // wait 40 s, then say "took too long to open").
  helperPage = "slow";
  await closeHelpers();
  let closed = 0;
  const closeLoading = async () => {
    const n = await sw()
      .evaluate(async () => {
        // (Margin's helper tabs, from its own records: it can't read the tabs' addresses)
        const ids = Object.values((await chrome.storage.session.get("helpers")).helpers || {}).map((x) => x.workerTabId);
        const tabs = (await chrome.tabs.query({})).filter((t) => ids.includes(t.id) && t.status === "loading");
        for (const t of tabs) await chrome.tabs.remove(t.id).catch(() => {});
        return tabs.length;
      })
      .catch(() => 0);
    closed += n;
  };
  const c = await ask("Why do only odd n survive?", { during: closeLoading });
  ok(closed > 0 && /was closed/.test(c.error) && c.done < 12000, `closing the helper tab while it loads is said in ${c.done} ms: ${c.error.split("\n")[0].slice(0, 120)}`);

  // ChatGPT changed its page: no chat box anywhere. Said plainly (this used to take 35 s and
  // ask whether you're logged in).
  helperPage = "nobox";
  await closeHelpers();
  const nb = await ask("Why do only odd n survive?", { wait: 60000 });
  ok(/couldn.t find the chat box/.test(nb.error) && !/logged in/.test(nb.error) && nb.done < 20000, `a helper page with no chat box is said in ${nb.done} ms: ${nb.error.split("\n")[0].slice(0, 120)}`);
  helperPage = "chat";

  // (an answer that stops half-way for good: see "slow" in e2e-new-pages.mjs)
  const back = await ask("Why do only odd n survive?");
  ok(!back.error && /for even/.test(back.text), `and the next question works ${back.error}`);
  await page.close();
}
// ---------------- ChatGPT slow to send, still starting up, or busy: sent once, never reloaded ----------------
// What made ChatGPT notes slow and unreliable: Margin gave up on a send after 2.5 s and tried
// other ways (so a slow ChatGPT could get the question twice), took an emptied chat box for a
// sent question (a page still starting up swaps its box for an empty one: nothing was sent, and
// the note waited 30 s for nothing), called a busy tab lost after 4 s and reloaded it, and in the
// end reloaded the tab with a ?q= link, which only fills the box now.
{
  const { page, ask, helperTab } = await open("chatgpt");
  // ask, giving the fresh chat time to load first (you typing), and count the ChatGPT pages
  // loaded after Enter
  const askIt = async (q) => {
    const r = await ask(q, { typeMs: 1500 });
    const enter = Date.now() - r.done - 50;
    r.loads = helperLoads.filter((l) => l.at > enter).length;
    const h = await helperTab(q.split(" ")[0]);
    r.sent = h ? await h.evaluate(() => ({ sends: window.__sends || 0, shown: document.querySelectorAll("[data-user-message-bubble]").length })).catch(() => null) : null;
    return r;
  };

  // the question shows up only 3 s after Enter: Margin waits for it instead of sending it again
  const slow = await askIt("SLOWSEND why do only odd n survive?");
  ok(!slow.error && /for even/.test(slow.text) && slow.sent && slow.sent.sends === 1 && slow.sent.shown === 1, `ChatGPT slow to take a question: it's sent once and answered (${slow.done} ms, ${JSON.stringify(slow.sent)}) ${slow.error}`);
  ok(slow.loads === 0, `...without reloading the ChatGPT tab (${slow.loads})`);

  // the first send only swaps the chat box for an empty one (a page still starting up): Margin
  // sees nothing was sent, types the question again, and it's answered
  const swap = await askIt("SWAPBOX why do only odd n survive?");
  ok(!swap.error && /for even/.test(swap.text) && swap.sent && swap.sent.sends === 1 && swap.sent.shown === 1 && swap.done < 20000, `a chat box swapped mid-send: typed again, sent once, answered (${swap.done} ms, ${JSON.stringify(swap.sent)}) ${swap.error}`);
  ok(swap.loads === 0, `...without reloading the ChatGPT tab (${swap.loads})`);

  // the same chat box empties at once, but the question only shows up 10 s later: Margin takes
  // it as sent and never types it a second time
  const late = await askIt("LATESHOW why do only odd n survive?");
  ok(!late.error && /for even/.test(late.text) && late.sent && late.sent.sends === 1 && late.sent.shown === 1, `a question that shows up only 10 s after it's sent: sent once, answered (${late.done} ms, ${JSON.stringify(late.sent)}) ${late.error}`);
  ok(late.loads === 0, `...without reloading the ChatGPT tab (${late.loads})`);

  // the page is busy for 6 s while it takes the question in: Margin waits for it (it used to
  // call the tab lost after 4 s and reload it, losing the question, and then give up)
  const busy = await askIt("BUSYPAGE why do only odd n survive?");
  ok(!busy.error && /for even/.test(busy.text), `a ChatGPT tab busy for 6 s still answers (${busy.done} ms) ${busy.error}`);
  ok(busy.loads === 0, `...without being reloaded (${busy.loads})`);
  // Enter does nothing, but a real click on Send works: Margin clicks it, for real
  const click = await askIt("CLICKONLY why do only odd n survive?");
  const clicked = await (await helperTab("CLICKONLY")).evaluate(() => !!window.__realClick).catch(() => false);
  ok(!click.error && /for even/.test(click.text) && clicked && click.sent && click.sent.sends === 1, `ChatGPT that ignores Enter: a real click on Send sends it (${click.done} ms) ${click.error}`);
  // A page still starting up takes nothing for 7 s, and leaves its form to the browser. Margin's
  // real click on Send then made the browser submit the form, which loaded the page again: the
  // question sat unsent, Margin lost it, reloaded the tab, and the note failed (the ChatGPT bug
  // as it came back in Dec). Now the page stays put, and a real Enter once it's ready sends it.
  await page.evaluate(() => localStorage.setItem("nativeForm", "1"));
  await closeHelpers();
  const nat = await askIt("REALKEYS why do only odd n survive?");
  await page.evaluate(() => localStorage.removeItem("nativeForm"));
  await closeHelpers();
  ok(!nat.error && /for even/.test(nat.text) && nat.sent && nat.sent.sends === 1 && nat.sent.shown === 1, `ChatGPT still starting up, its form left to the browser: sent once, answered (${nat.done} ms, ${JSON.stringify(nat.sent)}) ${nat.error.split("\n")[0].slice(0, 160)}`);
  ok(nat.loads === 0, `...without the ChatGPT tab ever loading another page (${nat.loads})`);
  ok(!helperLoads.some((l) => /[?&]q=/.test(l.url)), "no ?q= link, ever");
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
// What a note says when it fails: one short line, in plain words. (The site's own words can make it a bit longer.)
if (!timingOnly) {
  const wordy = [...told].filter((t) => t.replace(/".*"/, "").length > 75 || /[()]|got stuck|helper tab/.test(t));
  ok(told.size >= 5 && !wordy.length, `every error is one short line (${told.size} of them${wordy.length ? `; too much: ${wordy.join(" | ")}` : ""})`);
}
await ctx.close();
server.close();
