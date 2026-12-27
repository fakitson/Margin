// End-to-end test for Margin on gemini.google.com (mocked, offline). Run: node test/e2e-gemini.mjs
// --markup=unknown: as if Gemini renamed everything Margin knows (see unknown-markup.mjs)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { markup, rewrite } from "./unknown-markup.mjs";

const R = rewrite("gemini");
const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
// Serve the stand-in page as https://gemini.google.com from a local server. (Playwright's
// request interception can miss tabs that the extension opens itself.)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-gem-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=gemini.google.com"], { stdio: "ignore" });
const frames = [];
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, "https://gemini.google.com").pathname;
  if (host === "api.github.com") {
    res.writeHead(404, { "content-type": "application/json" });
    return res.end("{}");
  }
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  frames.push("https://gemini.google.com" + req.url);
  // gemini.google.com enforces Trusted Types and a strict CSP; Margin must work under it
  res.writeHead(200, { "content-type": "text/html", "content-security-policy": "require-trusted-types-for 'script'; trusted-types mock-gemini; style-src 'self' 'nonce-abc'; script-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'" });
  res.end(R(fs.readFileSync(path.join(here, "mock-gemini.html"), "utf8")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-gem-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP gemini.google.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const ANSWER = R("model-response");
// a fresh install opens a welcome tab: close it so the test page is the one in front
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
await page.goto("https://gemini.google.com/app/1a2b3c4d5e6f7a8b");
await page.waitForSelector(`${ANSWER} .katex-display`);
await page.waitForTimeout(1200);
const S = (sel) => page.locator("margin-notes").locator(sel);
const nAnswers = await page.locator("[data-margin-answer]").count();
if (nAnswers !== 1) console.log(await page.evaluate(() => [...document.querySelectorAll("[data-margin-answer]")].map((e) => e.outerHTML.slice(0, 120))));
ok(nAnswers === 1, `finds Gemini's answer (message-content), not your question (${nAnswers})`);
// (a main point with points under it: its words have to go along too)
await page.locator(ANSWER).evaluate((a) => {
  const el = (tag, ...in_) => (tag = document.createElement(tag), tag.append(...in_), tag);
  a.querySelector("p").before(el("ul", el("li", "Sort the loads first", el("ul", el("li", "Dead load of the slab")))));
});
await page.waitForTimeout(600);
const line = page.locator(`${ANSWER} p`, { hasText: "cosine coefficient" });
const b = await line.boundingBox();
await page.mouse.move(b.x + 100, b.y + b.height / 2, { steps: 5 });
await page.waitForTimeout(400);
ok((await S(".hover-mark.on").count()) === 1, "hovering a Gemini line highlights it");
const markBox = await S(".hover-mark").boundingBox();
ok(markBox.x > 272, `highlight sits on the answer, not the sidebar (x=${Math.round(markBox.x)})`);
// hovering your own question highlights nothing
const qb = await page.locator(R("user-query .query-text-line")).boundingBox();
await page.mouse.move(qb.x + 20, qb.y + qb.height / 2, { steps: 3 });
await page.waitForTimeout(300);
ok((await S(".hover-mark.on").count()) === 0, "your own question is not an answer line");
await page.mouse.move(b.x + 100, b.y + b.height / 2, { steps: 3 });
await page.waitForTimeout(300);
await page.mouse.dblclick(b.x + 100, b.y + b.height / 2);
await S(".compose textarea").waitFor();
ok(true, "double-click opens the question box");
await page.keyboard.type("Why do only odd n survive?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("for even")').waitFor({ timeout: 60000 }).catch(async (e) => {
  console.log("DIAG bubble:", await S(".card").first().innerText().catch(() => "(none)"));
  for (const p of ctx.pages()) console.log("DIAG tab:", p.url(), (await p.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => "?")).replace(/\s+/g, " "));
  throw e;
});
ok(true, "answer came back from the background Gemini tab");
ok(frames.some((u) => /^https:\/\/gemini\.google\.com\/app\/?$/.test(u)), "asked in a new chat at gemini.google.com/app");
const helper = ctx.pages().find((p) => p !== page && p.url().startsWith("https://gemini.google.com/app"));
ok(!!helper && (await page.evaluate(() => document.visibilityState)) === "visible", "helper is a background tab; your chat tab stays in front");
ok(!!helper && (await helper.evaluate(() => !!document.querySelector("margin-notes"))) === false, "no Margin UI inside the helper tab");
const sentQ = helper ? await helper.evaluate(() => window.__lastQ || "") : "";
ok(/What is the Fourier series/.test(sentQ) && /THE ANSWER MY QUESTION IS ABOUT/.test(sentQ) && /cosine coefficient/.test(sentQ), "Gemini gets the whole conversation, with the answer marked");
ok(/- Sort the loads first\s+- Dead load of the slab/.test(sentQ), "a main point goes along, not just what's under it", sentQ.slice(0, 900));
ok(/\$\$b_n = \\frac/.test(sentQ), "math goes along as TeX, not as rendered symbols");
ok((await page.locator(R("user-query")).count()) === 1, "main chat untouched");
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy):has(.turns)"), null, { timeout: 90000 }).catch(() => console.log("FAIL  bubble never finished"));
const link = await S(".card a.icon").getAttribute("href").catch(() => null);
ok(/^https:\/\/gemini\.google\.com\/app\/[0-9a-f]{8,}$/.test(link || ""), `↗ opens the saved Gemini side chat (${link})`);
await S(".card .foot textarea").click();
await page.keyboard.type("Explain more simply");
await page.keyboard.press("Enter");
await S('.card .a:has-text("Simply")').waitFor({ timeout: 30000 });
ok(true, "follow-up answered in the same note");
ok((await helper.evaluate(() => window.__lastQ || "")).startsWith("Explain more simply"), "follow-up continues the same Gemini chat (only the new question is typed)");
// code pasted into a question keeps its lines and its indentation on the way into the AI's own box
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy)"));
await S(".card .foot textarea").first().click();
await page.evaluate(() => document.execCommand("insertText", false, "And this?\nfor x in beam:\n    if x > 0:\n        print(x)"));
await page.keyboard.press("Enter");
const typedIn = await helper.waitForFunction(() => /print\(x\)/.test(window.__lastTyped || "") && window.__lastTyped, null, { timeout: 30000 }).then((h) => h.jsonValue(), () => "");
ok(/And this\?\n+for x in beam:\n+ {4}if x > 0:\n+ {8}print\(x\)/.test(typedIn.replace(/\u00a0/g, " ")), "pasted code reaches Gemini line by line", typedIn.slice(0, 200));
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy)"), null, { timeout: 30000 });
await page.mouse.move(1500, 900);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(out, "gemini.png") });
const cardBox = await S(".card").boundingBox();
const textBox = await line.boundingBox();
ok(cardBox.x >= textBox.x + textBox.width, `note sits beside the text, not over it (note x=${Math.round(cardBox.x)}, text ends ${Math.round(textBox.x + textBox.width)})`);
// dark mode follows Gemini's body class
await page.evaluate(() => document.body.classList.replace("light-theme", "dark-theme"));
await page.waitForTimeout(1000);
ok(await page.evaluate(() => document.querySelector("margin-notes").shadowRoot.querySelector(".root.dark") !== null), "notes turn dark with Gemini's dark theme");
await page.evaluate(() => document.body.classList.replace("dark-theme", "light-theme"));
await S('[data-act="del"]').click();
await page.waitForTimeout(300);
ok((await S(".card").count()) === 0, "closing the note removes it");
// the toolbar popup can switch Margin off for Gemini
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${extId}/src/popup.html`);
await pop.waitForTimeout(500);
await pop.locator("#more > summary").click(); // (More settings)
ok(await pop.locator("#gemini").isChecked(), "popup has a gemini.google.com switch, on by default");
await pop.locator("#gemini").click();
await page.bringToFront();
await page.waitForTimeout(500);
ok((await S(".mb-bar.mb-off").count()) === 1, "switching Gemini off in the popup turns Margin off on the page");
await pop.locator("#gemini").click();
await pop.close();
await page.waitForTimeout(500);
ok(!/off/.test(await S(".mb-pill").textContent()), "and back on");
// if Gemini's chat box won't send, there is no ?q= fallback: a clear error says which step failed
const line2 = page.locator(`${ANSWER} p`, { hasText: "only odd" });
const b2 = await line2.boundingBox();
await page.mouse.move(b2.x + 60, b2.y + b2.height / 2, { steps: 5 });
await page.waitForTimeout(400);
await page.mouse.dblclick(b2.x + 60, b2.y + b2.height / 2);
await S(".compose textarea").waitFor();
await page.keyboard.type("STUCKSEND why?");
await page.keyboard.press("Enter");
await S(".card .err").waitFor({ state: "attached", timeout: 60000 });
const err = await S(".card .err").innerText();
ok(err.split("\n")[0] === "Margin couldn't ask Gemini. Try again, or ask in the main chat.", `one short line says it couldn't be sent: ${err.split("\n")[0].slice(0, 120)}`);
ok(!frames.some((u) => /[?&]q=/.test(u)), "no ?q= link on Gemini");
await S('[data-act="peek"]').click();
await page.waitForTimeout(800);
const h2 = ctx.pages().find((p) => p !== page && p.url().startsWith("https://gemini.google.com/app"));
ok(!!h2 && (await h2.evaluate(() => document.visibilityState)) === "visible", "Show me switches to the Gemini tab");

// You switched to the helper tab: it's yours now. Margin turns on there like in any chat
// (it used to stay off in that tab for good), and the next question opens a new helper.
await h2.waitForFunction(() => !!document.querySelector("margin-notes"), null, { timeout: 8000 }).catch(() => {});
ok(await h2.evaluate(() => !!document.querySelector("margin-notes")), "a helper tab you switch to becomes a normal tab: Margin turns on there");
await h2.evaluate(() => history.pushState(null, "", "/app/0f0f0f0f0f0f0f0f"));
await h2.waitForTimeout(1500);
ok(await h2.evaluate(() => !!document.querySelector("margin-notes")), "...and keeps working when you open another chat in it");

// While you type a question, a fresh chat is already loading in the helper tab: pressing
// Enter doesn't wait for a page load.
await page.bringToFront();
await page.waitForTimeout(500);
const tabsBefore = ctx.pages().length;
const appLoads = () => frames.filter((u) => /\/app/.test(u)).length;
const loadsBefore = appLoads();
await page.mouse.move(b.x + 100, b.y + b.height / 2, { steps: 5 });
await page.waitForTimeout(300);
await page.mouse.dblclick(b.x + 100, b.y + b.height / 2);
await S(".compose textarea").waitFor();
await page.waitForTimeout(2500); // (you're typing)
const warmLoads = appLoads() - loadsBefore;
ok(warmLoads === 1 && ctx.pages().length === tabsBefore + 1, `opening the question box loads one fresh helper chat right away (${warmLoads} load, ${ctx.pages().length - tabsBefore} new tab)`);
ok(!ctx.pages().includes(h2) || h2.url().includes("0f0f0f0f"), "your own (taken over) tab is left alone");
const t0 = Date.now();
await page.keyboard.type("Why do only odd n survive?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("for even")').waitFor({ timeout: 30000 });
ok(appLoads() - loadsBefore === 1, `the question used the chat loaded ahead: no second page load (${appLoads() - loadsBefore})`);
console.log(`      (answer shown ${Date.now() - t0} ms after typing started)`);

// Where your next question reaches further right than the answer's text (Gemini puts your
// questions on the right), a note beside the answer covers neither the text nor your question.
await page.evaluate(() => localStorage.setItem("narrowAnswers", "1"));
await page.reload();
await page.waitForSelector(`${ANSWER} .katex-display`);
await page.waitForTimeout(1200);
const last = page.locator(`${ANSWER} p`, { hasText: "only odd" }).first();
const lb = await last.boundingBox();
await page.mouse.move(lb.x + 60, lb.y + lb.height / 2, { steps: 5 });
await page.waitForTimeout(300);
await page.mouse.dblclick(lb.x + 60, lb.y + lb.height / 2);
await S(".compose textarea").waitFor();
await page.keyboard.type("Why do only odd n survive?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("for even")').last().waitFor({ timeout: 30000 });
await page.mouse.move(5, 5);
await page.waitForTimeout(1200);
const hit = await page.evaluate(() => {
  const cards = [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card:not(.composer)")].map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.top < innerHeight);
  const over = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const out = [];
  for (const e of document.querySelectorAll(".user-query-bubble-with-background, model-response p, model-response .math-block"))
    for (const r of cards) if (over(r, e.getBoundingClientRect())) out.push((e.innerText || e.className).slice(0, 40));
  return { cards: cards.length, out };
});
ok(hit.cards >= 1 && hit.out.length === 0, `a note beside the answer covers none of the chat, your question on the right included (${hit.cards} notes; covers: ${hit.out.join(" | ") || "nothing"})`);
await page.evaluate(() => localStorage.removeItem("narrowAnswers"));

// Several lines asked at once in a long chat (reported Dec 22). The chat goes along with every
// question: typed line by line, with two events for each line and the page busy after every one,
// it kept each Gemini tab from answering Margin for longer than Margin waits. Margin took the
// questions for lost, started them again the same slow way, and gave up: "The Gemini tab stopped
// answering…". Now a long question goes in all at once; and a tab that's only busy (the third one
// here, for 22 s) is waited for.
await page.evaluate(() => localStorage.setItem("longChat", "1"));
await page.goto("https://gemini.google.com/app/2b3c4d5e6f7a8b9c"); // (another chat: no notes yet)
await page.waitForSelector(`${ANSWER} .katex-display`);
await page.waitForTimeout(1500);
const loadsThen = appLoads();
const askedAt = Date.now();
const asks = [["cosine coefficient", "Why do only odd n survive?"], ["only odd", "ALSO why do only odd n survive?"], ["odd square wave", "BUSYME why do only odd n survive?"]];
for (const [on, q] of asks) {
  const r = await page.locator(`${ANSWER} p`, { hasText: on }).first().boundingBox();
  await page.mouse.move(r.x + 60, r.y + r.height / 2, { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.dblclick(r.x + 60, r.y + r.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type(q);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
}
const notes = () =>
  S(".card:not(.composer)").evaluateAll((cs) => cs.map((c) => ({ err: ((c.querySelector(".err") || {}).innerText || "").split("\n")[0], text: ((c.querySelector(".a:not(.wait)") || {}).innerText || "").trim(), done: c.matches(":not(.busy):has(.turns)") })));
const settled = (n) => n.err || (n.done && n.text);
let two = 0;
let all = [];
for (const end = Date.now() + 100000; Date.now() < end; await page.waitForTimeout(100)) {
  all = await notes();
  if (!two && all.filter(settled).length >= 2) two = Date.now() - askedAt;
  if (all.length === 3 && all.every(settled)) break;
}
console.log(`      (long chat, three lines at once: two answered in ${two} ms, all three in ${Date.now() - askedAt} ms)`);
ok(all.length === 3 && all.every((n) => !n.err && /for even/.test(n.text)), `three lines asked at once in a long chat are all answered (${all.map((n) => n.err || "answered").join(" | ")})`);
ok(two > 0 && two < 15000, `...without the tabs being held up by the long question (two of them in ${two} ms)`);
ok(appLoads() - loadsThen <= 3, `...and none was started over: a busy tab isn't taken for a lost one (${appLoads() - loadsThen} fresh chats for 3 questions)`);
const longQs = [];
for (const p of ctx.pages()) if (p !== page) longQs.push(await p.evaluate(() => window.__lastQ || "").catch(() => ""));
const longOnes = longQs.filter((q) => q.length > 40000);
ok(longOnes.length === 3 && longOnes.every((q) => /What is the Fourier series/.test(q) && /Point 42\.14/.test(q) && /only odd n survive\?\s*$|My question about that part/.test(q)), `...with the whole chat in each question (${longQs.map((q) => q.length).join(", ")} characters)`);
await page.evaluate(() => localStorage.removeItem("longChat"));
await ctx.close();
server.close();
