// End-to-end test for Margin on chatgpt.com (mocked, offline). Run: node test/e2e-chatgpt.mjs
// --markup=unknown: as if ChatGPT renamed everything Margin knows (see unknown-markup.mjs)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { markup, rewrite } from "./unknown-markup.mjs";

const R = rewrite("chatgpt");
const here = path.dirname(fileURLToPath(import.meta.url));
const ext = process.env.MARGIN_EXT || path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
// Serve the stand-in page as https://chatgpt.com from a local server. (Playwright's
// request interception can miss tabs that the extension opens itself.)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-gpt-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=chatgpt.com"], { stdio: "ignore" });
const frames = [];
let gitHub = 200; // what GitHub answers when Margin asks for the newest version
let asked = 0;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const p = new URL(req.url, "https://chatgpt.com").pathname;
  if (p === "/repos/fakitson/margin/releases/latest") {
    // stand-in for GitHub: pretend a newer version exists
    asked++;
    if (gitHub !== 200) return res.writeHead(gitHub, { "access-control-allow-origin": "*" }), res.end("{}");
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    return res.end(JSON.stringify({ tag_name: "v9.9.9", html_url: "https://github.com/fakitson/margin/releases/tag/v9.9.9" }));
  }
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  frames.push("https://chatgpt.com" + req.url);
  res.writeHead(200, { "content-type": "text/html" });
  res.end(R(fs.readFileSync(path.join(here, "mock-chatgpt.html"), "utf8")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-gpt-")), {
  channel: "chromium",
  headless: !process.env.HEADFUL, // HEADFUL=1 (under xvfb-run): a real window, so the helper tab is a real background tab
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
// a fresh install opens a welcome tab: close it so the test page is the one in front
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
await page.goto("https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890?float=1");
await page.waitForSelector(R('div[data-chatgpt-assistant-response] div[data-response-body] .katex-display'));
await page.waitForTimeout(1200);
const S = (sel) => page.locator("margin-notes").locator(sel);
const line = page.locator(R('div[data-chatgpt-assistant-response] div[data-response-body] p'), { hasText: "cosine coefficient" });
const b = await line.boundingBox();
await page.mouse.move(b.x + 100, b.y + b.height / 2, { steps: 5 });
// wait for the highlight, not a fixed 400 ms: on a busy CI machine it can come a little later
await S(".hover-mark.on").first().waitFor({ timeout: 3000 }).catch(() => {});
ok((await S(".hover-mark.on").count()) === 1, "hovering a ChatGPT line highlights it");
const markBox = await S(".hover-mark").boundingBox();
ok(markBox.x > 260, `highlight sits on the answer, not the sidebar (x=${Math.round(markBox.x)})`);
await page.mouse.dblclick(b.x + 100, b.y + b.height / 2);
await S(".compose textarea").waitFor();
await page.keyboard.type("Why do only odd n survive?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("for even")').waitFor({ timeout: 60000 }).catch(async (e) => {
  // print what we can see, so a failure on CI is diagnosable
  console.log("DIAG bubble:", await S(".card").first().innerText().catch(() => "(none)"));
  console.log("DIAG composer open:", await S(".compose textarea").count());
  for (const p of ctx.pages()) console.log("DIAG tab:", p.url(), (await p.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => "?")).replace(/\s+/g, " "));
  throw e;
});
ok(true, "answer came back from the hidden temporary chat");
ok(frames.some((u) => u.includes("temporary-chat=true")), "asked in a temporary chat (not saved to history)");
ok((await S(".card a.icon").count()) === 0, "no link to a temporary chat (it isn't saved anywhere)");
const helper = ctx.pages().find((p) => p.url().includes("temporary-chat"));
ok(!!helper && (await page.evaluate(() => document.visibilityState)) === "visible", "helper is a background tab; your chat tab stays in front");
ok((await helper.evaluate(() => !!document.querySelector("margin-notes"))) === false, "no Margin UI inside the helper tab");
const sentQ = await helper.evaluate(() => window.__lastQ || "");
ok(/What is the Fourier series/.test(sentQ) && /THE ANSWER MY QUESTION IS ABOUT/.test(sentQ), "ChatGPT gets the whole conversation too, with the answer marked");
ok(/\[a picture I attached\]/.test(sentQ) && /you can't see that picture or file here/.test(sentQ), "a picture in your message: ChatGPT is told it was there and that it can't see it (so it doesn't guess)");
ok((await page.locator(R('div[data-user-message-bubble]')).count()) === 1, "main chat untouched");
const focused = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
ok(focused !== "IFRAME", `keyboard focus came back to the page (${focused})`);
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy):has(.turns)"), null, { timeout: 90000 }).catch(() => console.log("FAIL  bubble never finished"));
await S(".card .foot textarea").click();
await page.keyboard.type("Explain more simply");
await page.keyboard.press("Enter");
await S('.card .a:has-text("Simply")').waitFor({ timeout: 30000 }).catch(async (e) => {
  console.log("DIAG bubble:", await S(".card").first().innerText().catch(() => "(none)"));
  for (const p of ctx.pages()) console.log("DIAG tab:", p.url(), (await p.evaluate(() => document.body.innerText.slice(0, 600)).catch(() => "?")).replace(/\s+/g, " "));
  const sw = ctx.serviceWorkers()[0];
  console.log("DIAG sw:", await sw.evaluate(() => JSON.stringify({ state, jobs: [...active.values()].map((j) => j.data.reqId), pending: [...pending] })).catch((x) => x.message));
  throw e;
});
ok(true, "follow-up answered in the same bubble");
// code pasted into a question keeps its lines and its indentation on the way into the AI's own box
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy)"));
await S(".card .foot textarea").first().click();
await page.evaluate(() => document.execCommand("insertText", false, "And this?\nfor x in beam:\n    if x > 0:\n        print(x)"));
await page.keyboard.press("Enter");
const typedIn = await helper.waitForFunction(() => /print\(x\)/.test(window.__lastTyped || "") && window.__lastTyped, null, { timeout: 30000 }).then((h) => h.jsonValue(), () => "");
ok(/And this\?\n+for x in beam:\n+ {4}if x > 0:\n+ {8}print\(x\)/.test(typedIn.replace(/\u00a0/g, " ")), "pasted code reaches ChatGPT line by line", typedIn.slice(0, 200));
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy)"), null, { timeout: 30000 });
await page.mouse.move(1500, 900);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(out, "chatgpt.png") });
const cardBox = await S(".card").boundingBox();
ok(cardBox.x > 600, `bubble sits beside the answer, not over the sidebar (x=${Math.round(cardBox.x)})`);
await S('[data-act="del"]').click();
await page.waitForTimeout(300);
ok((await S(".card").count()) === 0, "closing the bubble removes it");
// the notes bar says when a newer version is on GitHub
ok(/update/.test(await S(".mb-pill").textContent()), "notes bar shows 'update' when a newer release exists");
// the toolbar popup can switch Margin off for this site
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${extId}/src/popup.html`);
await pop.waitForTimeout(500);
ok(/v9\.9\.9 is out/.test(await pop.locator("#upd").innerText()), "popup shows the update notice");
// GitHub turns Margin away (it counts per address, and a whole campus can share one): asked once, not with every page
gitHub = 403;
asked = 0;
await sw.evaluate(async () => {
  const { upd } = await chrome.storage.local.get("upd");
  await chrome.storage.local.set({ upd: { ...upd, checkedAt: Date.now() - 13 * 3600e3, triedAt: 0 } });
});
for (let i = 0; i < 4; i++) await pop.reload(), await pop.waitForTimeout(300);
ok(asked === 1 && /v9\.9\.9 is out/.test(await pop.locator("#upd").innerText()), `GitHub turns Margin away: it asks once, and still knows the newest version (asked ${asked} times)`);
// (the clock was a year ahead for a moment: Margin doesn't wait a year)
asked = 0;
await sw.evaluate(async () => {
  const { upd } = await chrome.storage.local.get("upd");
  await chrome.storage.local.set({ upd: { ...upd, triedAt: Date.now() + 365 * 24 * 3600e3 } });
});
await pop.reload();
await pop.waitForTimeout(400);
ok(asked === 1, `a clock that was ahead once doesn't stop the update check (asked ${asked} times)`);
gitHub = 200;
await pop.locator("#more > summary").click(); // (More settings)
await pop.locator("#chatgpt").click();
await page.bringToFront();
await page.waitForTimeout(500);
ok((await S(".mb-bar.mb-off").count()) === 1, "switching ChatGPT off in the popup turns Margin off on the page");
await pop.locator("#chatgpt").click();
await pop.close();
await page.waitForTimeout(500);
ok(!/off/.test(await S(".mb-pill").textContent()), "and back on");
// a ChatGPT-side error is reported with the step and ChatGPT's own message, and can be peeked at
const line2 = page.locator(R('div[data-chatgpt-assistant-response] div[data-response-body] p'), { hasText: "only odd" });
const b2 = await line2.boundingBox();
await page.mouse.move(b2.x + 60, b2.y + b2.height / 2, { steps: 5 });
await page.waitForTimeout(400);
await page.mouse.dblclick(b2.x + 60, b2.y + b2.height / 2);
await S(".compose textarea").waitFor();
await page.waitForTimeout(200);
await page.keyboard.type("FAILME please");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
await S(".card .err").waitFor({ state: "attached", timeout: 40000 });
const err = await S(".card .err").innerText();
ok(/^ChatGPT says: "Something went wrong/.test(err), `clear error, in ChatGPT's own words: ${err.split("\n")[0].slice(0, 110)}`);
await S('[data-act="peek"]').click();
await page.waitForTimeout(800);
const h2 = ctx.pages().find((p) => p.url().includes("temporary-chat"));
ok(!!h2 && (await h2.evaluate(() => document.visibilityState)) === "visible", "Show me switches to the ChatGPT tab");
// the info pop-up of a temporary chat is closed, not reported as an error (see the first answer above);
// and if ChatGPT's chat box won't send at all, a clear error says so. There's no chatgpt.com/?q=
// link any more: ChatGPT only fills its chat box from one now (when you're logged in), so that
// way out reloaded the tab and left the question sitting there unsent.
await page.bringToFront();
await page.waitForTimeout(500);
const line3 = page.locator(R('div[data-chatgpt-assistant-response] div[data-response-body] p'), { hasText: "cosine coefficient" });
const b3 = await line3.boundingBox();
await page.mouse.move(b3.x + 80, b3.y + b3.height / 2, { steps: 5 });
await page.waitForTimeout(300);
{
  const n = await S(".card:not(.composer)").count();
  await page.mouse.dblclick(b3.x + 80, b3.y + b3.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type("STUCKSEND why do only odd n survive?");
  const loads = frames.length;
  await page.keyboard.press("Enter");
  const card = S(".card:not(.composer)").nth(n);
  const stuck = await card.locator(".err").waitFor({ state: "attached", timeout: 60000 }).then(() => card.locator(".err").innerText(), () => "");
  if (!stuck) console.log("DIAG bubble:", await card.innerText().catch(() => "(none)"));
  ok(stuck.split("\n")[0] === "Margin couldn't ask ChatGPT. Try again, or ask in the main chat.", `a chat box that won't send: one short line: ${stuck.split("\n")[0].slice(0, 160)}`);
  ok(!frames.slice(loads).some((u) => /[?&]q=/.test(u)), "...and no ?q= link (it would only fill the box, after reloading the tab)");
}
// Late-2026 ChatGPT: a Send made by a script does nothing, and a ?q= link only fills the
// chat box. Margin presses Enter for real (through the browser), and the answer arrives.
{
  const n0 = await S(".card:not(.composer)").count();
  const qFrames = frames.filter((u) => /[?&]q=/.test(u)).length;
  await page.mouse.dblclick(b3.x + 80, b3.y + b3.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type("REALKEYS why do only odd n survive?");
  await page.keyboard.press("Enter");
  const got = await S(".card:not(.composer)").nth(n0).locator('.a:has-text("for even")').waitFor({ timeout: 60000 }).then(() => true, () => false);
  if (!got) console.log("DIAG bubble:", await S(".card").last().innerText().catch(() => "(none)"));
  let realEnter = false;
  for (const p of ctx.pages()) if (p !== page && /chatgpt\.com/.test(p.url())) realEnter = realEnter || (await p.evaluate(() => !!window.__realEnter).catch(() => false));
  ok(got, "ChatGPT that only takes real key presses: the answer still arrives");
  if (process.env.HEADFUL) {
    const states = [];
    for (const p of ctx.pages()) if (p !== page && /chatgpt\.com/.test(p.url())) states.push(await p.evaluate(() => document.visibilityState).catch(() => "?"));
    ok(states.length && states.every((v) => v === "hidden"), `...in a real background tab (${states.join(", ")})`);
  }
  ok(realEnter && frames.filter((u) => /[?&]q=/.test(u)).length === qFrames, "...sent by a real Enter press, with no ?q= link needed");
  const t0 = Date.now();
  const n1 = await S(".card:not(.composer)").count();
  await page.mouse.dblclick(b3.x + 80, b3.y + b3.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type("REALKEYS and why sine waves?");
  await page.keyboard.press("Enter");
  const got2 = await S(".card:not(.composer)").nth(n1).locator(".a").filter({ hasText: /\w/ }).first().waitFor({ timeout: 60000 }).then(() => true, () => false);
  ok(got2 && Date.now() - t0 < 12000, `...and the next question goes straight to real keys (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
// a question box opened by accident goes away with a click elsewhere; one you've typed in stays
await page.mouse.dblclick(b3.x + 80, b3.y + b3.height / 2);
await S(".compose textarea").waitFor();
await page.mouse.click(30, 500);
await page.waitForTimeout(300);
ok((await S(".compose").count()) === 0, "clicking outside an empty question box closes it");
await page.mouse.dblclick(b3.x + 80, b3.y + b3.height / 2);
await S(".compose textarea").waitFor();
await page.keyboard.type("half a thought");
await page.mouse.click(30, 500);
await page.waitForTimeout(300);
ok((await S(".compose").count()) === 1, "but stays open once you've typed something");
// The site floats its chat box over the conversation: the text under it is
// hidden, so Margin must neither highlight it nor paint over the chat box.
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
ok((await S(".compose").count()) === 0, "the question box is closed before the chat-box checks");
await page.evaluate(() => { document.querySelector(".thread").scrollTop = 99999; });
await page.waitForTimeout(400);
const under = await page.evaluate((P) => {
  const form = document.querySelector("form").getBoundingClientRect();
  for (const p of document.querySelectorAll(P)) {
    const r = p.getBoundingClientRect();
    // a line that runs under the chat box, and stays under it for a while
    if (r.top < form.top - 4 && r.bottom > form.top + 24) {
      return {
        x: Math.round(r.left + 30),
        visible: Math.round(r.top + 5), // on the part of the line you can see
        hidden: Math.round(form.top + 10), // on the part the chat box covers
        formTop: form.top,
      };
    }
  }
  return null;
}, R('div[data-chatgpt-assistant-response] div[data-response-body] p'));
ok(!!under, "a line runs under the chat box");
if (under) {
  await page.mouse.move(under.x, under.hidden, { steps: 5 });
  await page.waitForTimeout(400);
  ok((await S(".hover-mark.on").count()) === 0, "hovering the chat box highlights nothing behind it");
  await page.mouse.dblclick(under.x, under.hidden);
  await page.waitForTimeout(400);
  ok((await S(".compose").count()) === 0, "double-clicking the chat box does not hijack it");
  await page.mouse.move(under.x, under.visible, { steps: 5 });
  await page.waitForTimeout(400);
  const mark = await S(".hover-mark").boundingBox();
  ok(!!mark && mark.y + mark.height <= under.formTop + 1, `the highlight stops at the chat box (bottom=${mark ? Math.round(mark.y + mark.height) : "?"}, chat box=${Math.round(under.formTop)})`);
}
await ctx.close();
server.close();
