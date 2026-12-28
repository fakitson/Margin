// A private (incognito) window, with Margin allowed in it: you ask and read as always, but nothing of it is
// written down. Notes on websites live in the open page only. (Offline.) Run: node test/e2e-private.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.join(here, ".."); // MARGIN_EXT: test another build of the extension
// (a copy of Margin with "every website" already allowed: a test can't click the browser's own prompt)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-private-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

let bad = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 900) : ""}`);
  if (!cond) bad++;
};

// ---------- claude.ai and a website, both from this computer. Claude answers when the test says so ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-private-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const read = (f) => fs.readFileSync(path.join(here, f));
const asked = []; // every question that got to Claude, oldest first
let seen = 0; // how many of them this test has dealt with
const PAPER = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj
trailer<</Root 1 0 R>>`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  const send = (type, body, code = 200) => (res.writeHead(code, { "content-type": type }), res.end(body));
  const json = (obj, code) => send("application/json", JSON.stringify(obj), code);
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (p === "/paper.pdf") return send("application/pdf", PAPER);
    if (!(req.headers.host || "").startsWith("claude.ai")) return send("text/html; charset=utf-8", read("mock-wiki.html"));
    if (p.startsWith("/__mock/")) return send(p.endsWith(".css") ? "text/css" : "text/javascript", fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name, is_temporary: true });
    if (!p.endsWith("/completion")) return p.startsWith("/api/") ? json({}) : send("text/html; charset=utf-8", read("mock-claude.html"));
    const { prompt } = JSON.parse(raw);
    let begun = false;
    const say = (text) => {
      if (!begun) {
        begun = true;
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(event("message_start", { message: { uuid: `a-${Date.now()}-${asked.length}`, model: "claude-haiku-5-5" } }));
      }
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text } }));
    };
    asked.push({
      prompt,
      say,
      done: (text = "") => (say(`${text}\n\nSubject: Beams\nNote title: The wall`), res.end(event("message_stop", {}))),
      limit: () => json({ type: "error", error: { type: "rate_limit_error", message: "You've reached your message limit." } }, 429),
    });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-private-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP * ~NOTFOUND`],
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => {
  for (const end = Date.now() + ms; ; await pause(50)) {
    const v = await Promise.resolve(f()).catch(() => null);
    if (v || Date.now() > end) return v;
  }
};
const URL1 = "https://wiki.example/wiki/Secret";
const ANSWER = "Because the tide is high only twice a month.";
try {
  // what you do in Edge's or Chrome's extension settings: "Allow in Incognito" (Margin starts anew then, and a
  // browser that isn't in developer mode leaves it off)
  const id = (ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"))).url().split("/")[2];
  const ex = await ctx.newPage();
  await ex.goto("chrome://extensions");
  await ex.evaluate((extensionId) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId, incognitoAccess: true }), id);
  const on = () => ex.evaluate(async (id) => (await chrome.developerPrivate.getExtensionInfo(id)).state === "ENABLED", id);
  await pause(1000);
  if (!(await on())) await ex.evaluate((id) => chrome.management.setEnabled(id, true), id);
  await until(on);
  const own = await ctx.newPage();
  await own.goto(`chrome-extension://${id}/src/popup.html`);
  await own.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, pageEngine: "claude", syncOn: true }));
  await until(() => own.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "margin-page")));
  ok(await own.evaluate(() => chrome.extension.isAllowedIncognitoAccess()), "Margin is allowed in private windows");

  const open = async (incognito) => {
    const had = new Set(ctx.pages());
    await own.evaluate(([url, incognito]) => chrome.windows.create({ incognito, url, width: 1300, height: 850 }), [URL1, incognito]);
    const page = await until(() => ctx.pages().find((p) => !had.has(p) && p.url() === URL1));
    await page.waitForSelector("margin-page", { state: "attached" });
    await page.bringToFront();
    await pause(700);
    return page;
  };
  const look = (page) =>
    page.evaluate(() => {
      const r = document.querySelector("margin-page").shadowRoot;
      return { cards: [...r.querySelectorAll(".card, .dot")].map((c) => c.textContent.replace(/\s+/g, " ").slice(0, 300)).filter(Boolean), toast: (r.querySelector(".toast") || {}).textContent || "" };
    });
  const spot = (page) =>
    page.evaluate(() => {
      const p = [...document.querySelectorAll("p")].filter((p) => p.textContent.length > 150)[1];
      p.scrollIntoView({ block: "center", behavior: "instant" });
      const r = document.createRange();
      r.selectNodeContents(p);
      const b = r.getClientRects()[0];
      return [b.x + 60, b.y + b.height / 2];
    });
  const ask = async (page) => {
    const [x, y] = await spot(page);
    const n = asked.length;
    await page.mouse.move(x - 3, y);
    await page.mouse.dblclick(x, y);
    await page.locator("margin-page").locator(".card.asking").waitFor({ timeout: 3000 });
    await page.keyboard.type("Why?");
    await page.keyboard.press("Enter");
    await until(() => asked.length > n, 12000);
    asked.at(-1).done(ANSWER);
    return until(async () => (await look(page)).cards.some((c) => c.includes(ANSWER)));
  };
  // everything Margin has written down, anywhere
  const written = () => own.evaluate(async () => JSON.stringify(await Promise.all([chrome.storage.local.get(null), chrome.storage.sync.get(null)])));
  let all = "";
  const traces = () => ["Secret", "wiki.example", "Pools near the top", ANSWER].filter((t) => all.includes(t));

  await own.evaluate(() => chrome.runtime.sendMessage({ type: "session-start", name: "Exam" })); // (a study session is on)
  const page = await open(true);
  {
    const [x, y] = await spot(page);
    await page.mouse.dblclick(x, y);
    await page.locator("margin-page").locator(".card.asking").waitFor({ timeout: 3000 });
    await page.keyboard.type("Secret first");
    await pause(800);
    all = await written();
    ok(!traces().length && !all.includes("typing:"), "a question half typed in a private window isn't written down", traces());
    await page.keyboard.press("Escape");
    await pause(300);
  }
  ok(await ask(page), "you ask in a private window: the answer is beside the line");
  ok(/Private window/.test((await until(async () => ((await look(page)).toast ? look(page) : null), 2000) || {}).toast || ""), "...and Margin says that it isn't kept", await look(page));
  // (half a follow-up isn't either)
  await page.locator("margin-page").locator(".card .foot textarea").first().click();
  await page.keyboard.type("Secret half");
  await pause(1500);
  all = await written();
  ok(!traces().length && !all.includes("typing:"), "nothing of it is written down, or synced", traces());
  // "not on this site" isn't either
  const at = await spot(page);
  await page.mouse.move(at[0], at[1] + 48);
  await page.mouse.down();
  await page.mouse.move(at[0] + 160, at[1] + 48, { steps: 5 });
  await page.mouse.up();
  await page.locator("margin-page").locator(".pill .no").click({ timeout: 2000 }).catch((e) => ok(false, "the button for words you picked", String(e).slice(0, 200)));
  await pause(500);
  all = await written();
  ok(!traces().length, "...nor that you don't want Margin on that site", traces());
  // the site goes to another page without loading one, and you go back
  await page.evaluate(() => {
    const main = [...document.querySelectorAll("p")].filter((p) => p.textContent.length > 150)[1].parentElement;
    const [was, title] = [[...main.childNodes], document.title];
    addEventListener("popstate", () => (main.replaceChildren(...was), (document.title = title)), { once: true });
    history.pushState({}, "", "/wiki/Other");
    main.innerHTML = "<h1>Other</h1><p>Something else altogether is written here.</p>";
    document.title = "Other";
  });
  ok(await until(async () => !(await look(page)).cards.length, 4000), "another page of the site: the note stays with its own", await look(page));
  await page.evaluate(() => history.back());
  ok(await until(async () => (await look(page)).cards.some((c) => c.includes("Pools near")), 4000), "...and is there when you come back", await look(page));

  // the same page in a normal window: notes as always, and the private window doesn't mix with them
  const normal = await open(false);
  ok(!(await look(normal)).cards.length, "a normal window doesn't know of it", await look(normal));
  ok(await ask(normal), "you ask there");
  await until(async () => ((all = await written()), all.includes(ANSWER)), 3000);
  ok(all.includes(ANSWER) && !/Private/.test((await look(normal)).toast), "...and that note is kept, as always");
  ok((await look(page)).cards.length === 1, "...the private window goes on as it was", await look(page));

  // ---------- Margin's own pages: none can be in a private window ----------
  const CHAT = "11111111-2222-4333-8444-555555555555";
  const key = `margin:claude:${CHAT}`;
  await own.evaluate((key) => chrome.storage.local.set({ [key]: { chatTitle: "Beams", updated: Date.now(), notes: [{ id: "a", title: "T", quote: "Some line", createdAt: 1, turns: [{ q: "Why?", a: "Because." }] }] } }), key);
  const tabOf = async (url) => {
    const id = await own.evaluate(async (url) => (await chrome.windows.create({ incognito: true, url })).tabs[0].id, url);
    await pause(1500);
    return id;
  };
  const says = (tabId, msg) => own.evaluate(([tabId, msg]) => chrome.scripting.executeScript({ target: { tabId }, args: [msg], func: (m) => void chrome.runtime.sendMessage(m).catch(() => {}) }), [tabId, msg]);
  const chat = await tabOf(`https://claude.ai/chat/${CHAT}`);
  for (const [type, file, name] of [["open-sheet", "sheet.html", "the study sheet"], ["open-share", "share.html", "the page for a link to your notes"]]) {
    await says(chat, { type, key });
    // (by what Margin knows of its own pages: a browser may hide their address in the list of tabs)
    const there = await until(() => own.evaluate(async (file) => (await chrome.runtime.getContexts({ contextTypes: ["TAB"] })).find((c) => (c.documentUrl || "").includes(file)), file), 3000);
    ok(there && !there.incognito, `${name} opens, in a normal window`, there || (await own.evaluate(async () => (await chrome.runtime.getContexts({})).map((c) => [c.contextType, c.incognito, c.windowId, c.documentUrl]))));
  }
  const pdf = await tabOf("https://wiki.example/paper.pdf");
  await says(pdf, { type: "pdf-open" });
  const said = await until(() => own.evaluate(async (tabId) => (await chrome.scripting.executeScript({ target: { tabId }, func: () => (document.querySelector("margin-says") || {}).textContent }))[0].result, pdf), 3000);
  const still = await own.evaluate(async (id) => (await chrome.tabs.get(id)).url, pdf);
  ok(/private window/.test(said) && still === "https://wiki.example/paper.pdf", "a PDF there stays as it is, and Margin says why it can't open it", { said, still });
  // the toolbar menu: nothing in it that can't work there
  await own.evaluate(() => chrome.storage.local.set({ studyMode: true, "margin-web:https://wiki.example/menu": { updated: Date.now(), notes: [{ id: "m", title: "T", quote: "Some line", createdAt: 1, turns: [{ q: "Why?", a: "Because." }] }] } }));
  const site = await tabOf("https://wiki.example/menu");
  for (const [tabId, name, what] of [[pdf, "a PDF", "#withMargin"], [site, "a website", "#sheetHere"]]) {
    const tab = await own.evaluate((id) => chrome.tabs.get(id), tabId);
    const menu = async (incognito) => {
      const m = await ctx.newPage();
      await m.setViewportSize({ width: 380, height: 600 }); // (as the toolbar shows it)
      await m.addInitScript((t) => (chrome.tabs.query = async () => [t]), { ...tab, incognito });
      await m.goto(own.url());
      await pause(900);
      const shows = await m.locator(what).isVisible();
      await m.close();
      return shows;
    };
    ok((await menu(false)) && !(await menu(true)), `the toolbar menu on ${name} there: without ${what}, which can't open`);
  }
} catch (e) {
  ok(false, "the test ran to its end", String((e && e.stack) || e));
} finally {
  await ctx.close();
  server.close();
}
console.log(bad ? `\n${bad} failed` : "\nall good");
process.exit(bad ? 1 : 0);
