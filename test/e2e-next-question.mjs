// Your next question while an answer is still coming (mocked, offline), in a chat and on a website: you
// ask, the cursor stays in the note, and you type on. Enter: the question waits above the field and goes
// out by itself once the answer is here. What you're typing is never touched, and where you read stays.
// Run: node test/e2e-next-question.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-next-ext-"));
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-next-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const read = (f) => fs.readFileSync(path.join(here, f));
const asked = []; // every question that got to Claude, oldest first
let seen = 0; // how many of them this test has dealt with
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  const send = (type, body, code = 200) => (res.writeHead(code, { "content-type": type }), res.end(body));
  const json = (obj, code) => send("application/json", JSON.stringify(obj), code);
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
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
      fail: () => res.destroy(),
      limit: () => json({ type: "error", error: { type: "rate_limit_error", message: "You've reached your message limit." } }, 429),
    });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
let ctx, sw;
async function start(more) {
  ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-next-")), {
    ...(process.env.MARGIN_BROWSER ? { executablePath: process.env.MARGIN_BROWSER } : { channel: "chromium" }),
    headless: true,
    ...more,
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP * ~NOTFOUND`],
  });
  sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true }));
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
  for (let i = 0; i < 40 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await new Promise((r) => setTimeout(r, 100));
}
await start();

const errors = [];
let page = null;
async function tab() {
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const wait = (ms) => page.waitForTimeout(ms);
const until = async (test, ms = 6000) => {
  const t0 = Date.now();
  let v = await test();
  while (!v && Date.now() - t0 < ms) await wait(30), (v = await test());
  return v;
};
// The next question that gets to Claude (null: none did)
async function next(ms = 6000) {
  await until(() => asked.length > seen, ms);
  return asked[seen] ? asked[seen++] : null;
}
let host = "margin-notes"; // (on a website: margin-page)
const S = (sel, o) => page.locator(host).locator(sel, o);
const where = { "margin-notes": { url: "https://claude.ai/chat/66666666-2222-4333-8444-555555555555", lines: ".font-claude-response > p", name: "chat" }, "margin-page": { url: "https://wiki.example/wiki/Tide_pool", lines: "p", name: "website" } };

// The note you're on, as you see it
const look = (n = 0, on = page) =>
  on.evaluate(
    ([host, n]) => {
      const r = document.querySelector(host).shadowRoot;
      const c = [...r.querySelectorAll(".card:has(.turns)")].filter((c) => !c.matches(".stand"))[n];
      if (!c) return null;
      const field = c.querySelector(".foot textarea");
      const seen = (e) => !!e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      const site = document.querySelector("[contenteditable]");
      return {
        turns: [...c.querySelectorAll(".turns > .a")].map((a) => [(a.previousElementSibling && a.previousElementSibling.matches(".q") ? a.previousElementSibling : c.querySelector(".title")).textContent.trim(), a.querySelector(".skel") ? "…" : a.textContent.trim()]),
        waits: [...c.querySelectorAll(".queue > *")].filter(seen).map((e) => e.textContent.trim()),
        field: field.value,
        here: r.activeElement === field, // the cursor is in it
        busy: c.classList.contains("busy"),
        err: seen(c.querySelector(".err")) ? c.querySelector(".err").innerText.replace(/\s+/g, " ").trim() : "",
        buttons: [...c.querySelectorAll(".hbs .hb")].filter(seen).length,
        site: site ? site.textContent : "",
      };
    },
    [host, n]
  );
const until2 = async (test, ms) => ((await until(async () => ((await look()) || 0) && test(await look()), ms)), look());
// Double-click the n-th paragraph, type a question, Enter
const lineAt = (n, on = page) =>
  on.evaluate(
    ([sel, n]) => {
      const p = [...document.querySelectorAll(sel)].filter((p) => p.innerText.length > 60)[n];
      const r = document.createRange();
      r.selectNodeContents(p);
      const b = r.getClientRects()[0];
      return { x: b.left + 60, y: b.top + b.height / 2 };
    },
    [where[host].lines, n]
  );
async function askLine(n, q, on = page) {
  const at = await lineAt(n, on);
  await on.mouse.move(at.x, at.y, { steps: 3 });
  await wait(120);
  await on.mouse.dblclick(at.x, at.y);
  await wait(250);
  if (q === null) return; // (only the question box)
  await on.keyboard.type(q);
  await on.keyboard.press("Enter");
  await on.mouse.move(700, 880); // (out of the way: what a note shows by itself)
}
async function open(h) {
  host = h;
  const { url, name } = where[h];
  await page.goto("about:blank");
  await sw.evaluate(() => chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => /^margin(:|-web:)/.test(k)))));
  await page.goto(url);
  await page.waitForFunction((h) => !!document.querySelector(h), h);
  if (h === "margin-notes") await page.waitForSelector(".font-claude-response .katex");
  await wait(700);
  await page.bringToFront();
  return name;
}
const has = (it, q) => !!it && it.prompt.includes(q);

page = await tab();
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  // 1) You ask, and type on: it's the note you're writing in
  await askLine(0, "Why one?");
  const a1 = await next();
  await page.keyboard.type("and the slope");
  let l = await look();
  ok(l.busy && l.field === "and the slope" && l.here && l.site === "", `${name}: you've asked; what you type now lands in the note, while its answer is on the way`, l);
  ok(!l.buttons, `${name}: ...and the note stays calm: its buttons come when you point at it, not because the cursor is in it`, l.buttons);

  // 2) The answer arrives and ends while you're in the middle of typing: nothing happens to that
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  a1.say("Because the wall ");
  await until2((l) => /Because the wall/.test(l.turns[0][1]));
  a1.done("holds the beam.");
  await until2((l) => !l.busy);
  await page.keyboard.type("whole ");
  l = await look();
  ok(!l.busy && l.field === "and the whole slope" && l.here, `${name}: the answer ends while you type: your words and your place in them stay`, l);
  await page.keyboard.press("Enter");
  const a2 = await next();
  l = await look();
  ok(has(a2, "and the whole slope") && l.field === "" && l.here && l.turns.length === 2, `${name}: ...Enter asks it, and the cursor is there for the next one`, l);

  // 3) Enter while an answer is on its way: the question waits its turn
  await page.evaluate((h) => (document.querySelector(h).shadowRoot.querySelector(".card.busy .turns .skel").mine = true), h);
  await page.keyboard.type("first next?");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second next?");
  await page.keyboard.press("Enter");
  await wait(400);
  l = await look();
  ok(l.waits.join("|") === "first next?|second next?" && l.field === "" && l.here && l.turns.length === 2 && asked.length === seen, `${name}: Enter during an answer: the questions wait above the field, and nothing is sent yet`, { l, sent: asked.length - seen });
  const kept = await page.evaluate((h) => {
    const c = document.querySelector(h).shadowRoot.querySelector(".card.busy");
    const q = c.querySelector(".queue");
    const [a, b, f] = [c, q, c.querySelector(".field")].map((e) => e && e.getBoundingClientRect());
    return { same: !!(c.querySelector(".turns .skel") || {}).mine, inside: !!q && b.left >= a.left && b.right <= a.right && b.bottom <= f.top + 1 && f.bottom <= a.bottom, faint: !!q && getComputedStyle(q.firstElementChild).opacity < 0.8, at: [a, b, f].map((r) => r && [r.left, r.top, r.right, r.bottom].map(Math.round)), css: c.className };
  }, h);
  ok(kept.same && kept.inside && kept.faint, `${name}: ...faint, just above the field, and the three dots go on turning`, kept);

  // 4) Press one to change it
  await S(".queue > *").nth(1).click().catch(() => {});
  l = await look();
  ok(l.waits.join("|") === "first next?" && l.field === "second next?" && l.here, `${name}: press one that waits: it's back in the field`, l);
  await page.keyboard.press("End");
  await page.keyboard.type(" (changed)");
  await page.keyboard.press("Enter");
  await page.mouse.move(700, 880);

  // 5) The answer is here: the next one goes out by itself, without a blink in between
  await page.evaluate((h) => {
    const r = document.querySelector(h).shadowRoot;
    window.__idle = 0;
    const each = () => ((window.__idle += r.querySelector(".card.busy") ? 0 : 1), (window.__watch = requestAnimationFrame(each)));
    each();
  }, h);
  a2.done("So is the slope.");
  const a3 = await next();
  await wait(300);
  l = await look();
  const idle = await page.evaluate(() => (cancelAnimationFrame(window.__watch), window.__idle));
  ok(has(a3, "first next?") && !has(a3, "second next?") && l.busy && l.turns.length === 3 && l.turns[1][1] === "So is the slope." && l.turns[2].join() === "first next?,…" && l.waits.join("|") === "second next? (changed)", `${name}: the answer is here: the next question goes out by itself`, { l, sent: a3 && a3.prompt.slice(-300) });
  ok(idle === 0, `${name}: ...straight on, without the note looking finished in between`, idle);
  if (a3) a3.done("Third answer.");
  const a4 = await next();
  if (a4) a4.done("Fourth answer.");
  l = await until2((l) => !l.busy);
  ok(has(a4, "second next? (changed)") && !l.waits.length && !l.err && l.here && l.turns.slice(2).map((t) => t.join(": ")).join(" / ") === "first next?: Third answer. / second next? (changed): Fourth answer.", `${name}: ...one after the other, each with its own answer`, l);

  // 6) The answer doesn't come: what waits stays, and goes on once it's there after all
  await page.keyboard.type("third?");
  await page.keyboard.press("Enter");
  const a5 = await next();
  await page.keyboard.type("after that?");
  await page.keyboard.press("Enter");
  if (a5) a5.limit();
  l = await until2((l) => l.err);
  await wait(500);
  ok(/limit/i.test(l.err) && l.waits.join() === "after that?" && asked.length === seen, `${name}: no answer (your limit): the question behind it waits on`, { l, sent: asked.length - seen });
  await S('.err [data-act="retry"]').click().catch(() => {});
  const a6 = await next();
  if (a6) a6.done("Sixth answer.");
  const a7 = await next();
  if (a7) a7.done("Seventh answer.");
  l = await until2((l) => !l.busy && l.turns.length === 6);
  ok(has(a6, "third?") && has(a7, "after that?") && !l.err && !l.waits.length && l.turns.at(-1).join(": ") === "after that?: Seventh answer.", `${name}: ...Try again, and it goes on from there`, l);

  // 7) You reload the page: both still come
  await wait(400); // (the note is done growing: Playwright scrolls the page to reach a field that moves)
  await S(".foot textarea").first().click();
  await page.keyboard.type("before the reload?");
  await page.keyboard.press("Enter");
  let a8 = await next();
  await page.keyboard.type("and behind it?");
  await page.keyboard.press("Enter");
  await wait(100);
  await page.reload();
  await page.waitForFunction((h) => !!document.querySelector(h)?.shadowRoot.querySelector(".card.busy"), h).catch(() => {});
  await page.bringToFront();
  if (h === "margin-notes") a8 = await next(12000); // (on a website, Margin's background is still at it)
  l = await until2((l) => l.waits.length);
  ok(has(a8, "before the reload?") && l && l.busy && l.waits.join() === "and behind it?", `${name}: after a reload the answer still comes, and the question behind it waits`, l);
  if (a8) a8.done("Eighth answer.");
  const a9 = await next();
  if (a9) a9.done("Ninth answer.");
  l = await until2((l) => !l.busy && !l.waits.length);
  ok(has(a9, "and behind it?") && l.turns.slice(-2).map((t) => t.join(": ")).join(" / ") === "before the reload?: Eighth answer. / and behind it?: Ninth answer.", `${name}: ...and then goes out`, l && l.turns.slice(-2));

  // 8) The cursor in an empty field never keeps you from reading on: Page Down scrolls the page
  await askLine(1, "Why two?");
  const b1 = await next();
  const far = () => page.evaluate(() => Math.round([...document.querySelectorAll("*")].reduce((n, e) => n + e.scrollTop, 0)));
  const was = await far();
  const cursor = await page.evaluate((h) => ((a) => !!a && a.matches(".card.busy .foot textarea"))(document.querySelector(h).shadowRoot.activeElement), h);
  await page.keyboard.press("PageDown");
  await wait(600);
  const down = await far();
  ok(cursor && down > was + 100, `${name}: the cursor is in the note, and Page Down still scrolls the page (${was} → ${down})`, { cursor });
  if (b1) b1.done("Because of two.");
  await wait(600);
}

// ---------- only in chats ----------
await open("margin-notes");
{
  // A long answer: where you read stays where it is when it ends
  await askLine(0, "Tell me all of it");
  const a = await next();
  const long = Array.from({ length: 24 }, (_, i) => `Point ${i + 1}: the moment is largest at the wall, and it falls to zero at the free end.`).join("\n\n");
  a.say(long);
  await until2((l) => /Point 24/.test(l.turns[0][1]));
  await wait(400);
  const body = S(".card.busy .body");
  const b = await body.boundingBox();
  await page.mouse.move(b.x + 100, b.y + 80);
  await page.mouse.wheel(0, -4000);
  await wait(200);
  await page.mouse.wheel(0, 120);
  await wait(300);
  const top = () => S(".card .body").first().evaluate((e) => Math.round(e.scrollTop));
  const was = await top();
  a.done("\n\nThat's all.");
  await until2((l) => !l.busy);
  await wait(500);
  const now = await top();
  ok(was > 20 && was < 300 && Math.abs(now - was) < 3, `chat: you're reading the start of a long answer: it ends, and you stay where you are (${was} → ${now})`);
  // ...and so do you when the question behind it goes out
  await S(".foot textarea").first().click();
  await page.keyboard.type("one more?");
  await page.keyboard.press("Enter");
  const c = await next();
  c.say(long);
  await until2((l) => l.turns.length === 2 && /Point 24/.test(l.turns[1][1]));
  await page.keyboard.type("and then?");
  await page.keyboard.press("Enter");
  await page.mouse.move(b.x + 100, b.y + 80);
  await page.mouse.wheel(0, -200);
  await wait(300);
  const mid = await top();
  c.done("");
  const d = await next();
  await wait(500);
  const then = await top();
  ok(has(d, "and then?") && mid > 300 && Math.abs(then - mid) < 3, `chat: ...also when the next question goes out by itself (${mid} → ${then})`);
  if (d) d.done("Then nothing.");
  await wait(400);
}
{
  // Off to another chat and back: it goes on there
  await open("margin-notes");
  await askLine(0, "Why here?");
  const a = await next();
  await page.keyboard.type("and next?");
  await page.keyboard.press("Enter");
  await wait(100);
  const [from, off] = [where[host].url, "/chat/77777777-2222-4333-8444-555555555555"];
  await page.evaluate((u) => { history.pushState({}, "", u); }, off); // prettier-ignore
  await wait(1500);
  a.done("Because it's here.");
  await wait(800);
  const sent = asked.length - seen;
  await page.evaluate((u) => { history.pushState({}, "", u); }, from); // prettier-ignore
  const b = await next(9000);
  if (b) b.done("Next answer.");
  const l = await until2((l) => l && !l.busy && l.turns.length === 2, 9000);
  ok(sent === 0 && has(b, "and next?") && l && !l.waits.length && l.turns.map((t) => t.join(": ")).join(" / ") === "Why here?: Because it's here. / and next?: Next answer.", "chat: you go to another chat and come back: the question behind it goes out then", { sent, l });
}
for (const h of ["margin-notes", "margin-page"]) {
  // The same page in a second tab: the question goes out once
  const name = await open(h);
  await askLine(0, "Why twice?");
  const a = await next();
  await page.keyboard.type("only once?");
  await page.keyboard.press("Enter");
  await wait(500);
  const two = await tab();
  await two.goto(where[h].url);
  await two.waitForFunction((h) => !!document.querySelector(h)?.shadowRoot.querySelector(".card"), h).catch(() => {});
  await two.waitForTimeout(600);
  a.done("Because of the test.");
  const b = await next();
  if (b) b.done("Once.");
  await wait(2500);
  const [l, m] = [await look(), await look(0, two)];
  const good = (l) => l && !l.busy && !l.err && !l.waits.length && l.turns.map((t) => t.join(": ")).join(" / ") === "Why twice?: Because of the test. / only once?: Once.";
  ok(has(b, "only once?") && asked.length === seen && good(l) && good(m), `${name}: open in two tabs: it's asked once, and both have the answers`, { sent: asked.length - seen, l, m });
  await two.close();
}
{
  // Writing Japanese: the answer ends while a word is still being put together
  await open("margin-notes");
  await askLine(0, "Why now?");
  const a = await next();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "に", selectionStart: 1, selectionEnd: 1 });
  a.done("Because.");
  await until2((l) => !l.busy);
  await wait(300);
  await cdp.send("Input.imeSetComposition", { text: "にほ", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "日本" });
  const l = await look();
  ok(l.field === "日本" && l.here, "chat: the answer ends in the middle of a Japanese word: the word goes on", l);
}
{
  // "Test me": what you type while the test question is on its way is for that question
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
  await open("margin-notes");
  await askLine(0, "Why test?");
  const a = await next();
  a.done("Because the wall holds the beam, so there is no deflection and no slope there, and both constants of integration have to vanish.");
  await until2((l) => !l.busy);
  await wait(500);
  await S('[data-act="quiz"]').first().click();
  const q = await next();
  await page.keyboard.type("zero");
  await page.keyboard.press("Enter");
  await wait(300);
  const l = await look();
  ok(l.busy && l.field === "zero" && l.here && !l.waits.length && asked.length === seen, "chat: Test me: the cursor is ready for your answer, and Enter waits until the question is there", { l, sent: asked.length - seen });
  if (q) q.done("What is the slope at the wall?");
  await until2((l) => !l.busy);
  await page.keyboard.press("Enter");
  const c = await next();
  ok(has(c, "zero"), "chat: ...then it's your answer", c && c.prompt.slice(-300));
  if (c) c.done("Right. The wall holds it.");
  await wait(400);
  await sw.evaluate(() => chrome.storage.local.remove("studyMode"));
}
// Near the foot of the window, one question after the other: the note makes room for each answer by
// gliding up, never by a leap, and never up and back down again
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  const at = await page.evaluate((sel) => {
    const b = [...document.querySelectorAll(sel)].map((p) => p.getBoundingClientRect()).find((b) => b.width > 200 && b.top > 540 && b.top < 700);
    return { x: b.left + 60, y: b.top + 12 };
  }, where[h].lines);
  await page.mouse.dblclick(at.x, at.y);
  await wait(300);
  await page.keyboard.type("Why there?");
  await page.keyboard.press("Enter");
  await page.mouse.move(700, 880);
  const ANSWERS = [
    "Because the wall holds the beam there: it can't turn, so the moment is largest at the wall, and it falls to zero at the free end.",
    "Yes. Take two metres and one kilonewton:\n\n- the moment is minus two\n- twice the length, twice the moment\n\nThat's all there is to it, for a load at the tip.",
    "- **Hogging:** the beam bends like a frown.\n- **Sagging:** it bends like a smile.\n\nA cantilever only ever frowns, whatever hangs on it.",
    "Then the wall has nothing to hold.",
  ];
  const trips = [];
  for (const [i, answer] of ANSWERS.entries()) {
    const a = await next();
    if (a) a.done(answer);
    await until2((l) => !l.busy);
    await wait(700);
    if (i === ANSWERS.length - 1) break;
    await page.evaluate((h) => {
      const c = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns)");
      const tops = (window.__tops = []);
      const go = () => {
        tops.push(Math.round(c.getBoundingClientRect().top));
        if (window.__tops === tops) setTimeout(() => requestAnimationFrame(go));
      };
      go();
    }, h);
    await page.keyboard.type(["with numbers?", "what's hogging again?", "and with no load at all, is the moment still there, or does it go away?"][i]);
    await page.keyboard.press("Enter");
    await wait(550);
    trips.push(await page.evaluate(() => [window.__tops, (window.__tops = null)][0].filter((t, i, all) => t !== all[i - 1])));
  }
  const back = trips.map((t) => t.at(-1) - Math.min(...t));
  const leaps = trips.filter((t) => t[0] - t.at(-1) > 25 && t.length < 5);
  ok(trips.length === 3 && trips.some((t) => t[0] - t.at(-1) > 25), `${name}: near the foot of the window a note makes room for the next answer`, trips);
  ok(!leaps.length && Math.max(...back) <= 3, `${name}: ...it glides there, and never goes up and back again`, trips);
}
// An answer longer than its note: the last line in sight fades (there's more), at its end it doesn't.
// A short one never fades, not even for a moment while it grows.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why long?");
  const a = await next();
  const fade = () =>
    page.evaluate((h) => {
      const b = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns) .body");
      const { maskImage, maskSize, maskPosition } = getComputedStyle(b);
      const past = +(maskSize.match(/\+ ([\d.]+)px/) || [0, 0])[1]; // (how far the fade is moved out of sight)
      const above = maskImage !== "none" && Math.abs(parseFloat(maskPosition.split(",").pop().trim().split(" ").pop())) < 4;
      return { above, fades: maskImage !== "none" && past < 20, left: Math.round(b.scrollHeight - b.clientHeight - b.scrollTop) };
    }, h);
  let early = 0;
  for (const line of ["Because the wall holds the beam there. ", "It can't turn, so the moment is largest at the wall. ", "And it falls to zero at the free end."]) {
    a.say(line);
    for (let i = 0; i < 10; i++) (early += (await fade()).fades), await wait(30);
  }
  ok(!early, `${name}: a short answer never fades, not while it grows either`, early);
  a.done(`\n\n${"Twice the length, twice the moment. Twice the load, twice the moment too.\n\n".repeat(12)}`);
  await until2((l) => !l.busy);
  await wait(600);
  await page.evaluate((h) => (document.querySelector(h).shadowRoot.querySelector(".card:has(.turns) .body").scrollTop = 0), h);
  await wait(200);
  const top = await fade();
  await page.evaluate((h) => (document.querySelector(h).shadowRoot.querySelector(".card:has(.turns) .body").scrollTop = 1e6), h);
  await wait(200);
  const bottom = await fade();
  ok(top.left > 100 && top.fades && !bottom.left && !bottom.fades, `${name}: a long one fades where it goes on, until you're at its end`, { top, bottom });
  ok(!top.above && bottom.above, `${name}: and at the top, once you've scrolled down`, { top, bottom });
}
// Asking the next question leaves the answer you're reading where it is: your first question
// isn't put above it then (the note's title says what it's about).
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  const a = await next();
  a.say("Because the wall holds the beam there.");
  a.done("");
  await until2((l) => !l.busy);
  await wait(700);
  const first = () =>
    page.evaluate((h) => {
      const c = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns)");
      return Math.round(c.querySelector(".turns .a").getBoundingClientRect().top - c.getBoundingClientRect().top + c.querySelector(".body").scrollTop);
    }, h);
  const before = await first();
  await page.locator(h).locator(".card:has(.turns) .foot textarea").click();
  await page.keyboard.type("And at the tip?");
  await page.keyboard.press("Enter");
  const b = await next();
  await wait(300);
  const asked = await first();
  b.say("None at all.");
  b.done("");
  await wait(700);
  const shown = await page.evaluate((h) => [...document.querySelector(h).shadowRoot.querySelectorAll(".card .turns > .q")].filter((q) => q.offsetHeight).map((q) => q.textContent), h);
  ok(Math.abs(asked - before) <= 1 && Math.abs((await first()) - before) <= 1 && shown.join() === "And at the tip?", `${name}: a follow-up doesn't push down the answer above it`, { before, asked, shown });
}
// A longer question: the field grows with it, so you see all you typed; sent, it's one line again.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  const a = await next();
  a.say("Because the wall holds the beam there.");
  a.done("");
  await until2((l) => !l.busy);
  await wait(500);
  const field = S(".card:has(.turns) .foot :is(input, textarea)").first();
  const size = () =>
    field.evaluate((e) => {
      const [f, c] = [e.closest(".field"), e.closest(".card")].map((x) => x.getBoundingClientRect());
      return { high: Math.round(f.height), all: e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight, inside: f.bottom < c.bottom && c.bottom <= innerHeight, text: e.value };
    });
  await field.click();
  const empty = await size();
  await page.keyboard.type("Why?");
  const short = await size();
  await page.keyboard.type(" And what happens to it once the beam is twice as long, say?");
  const long = await size();
  ok(empty.high === 34 && short.high === 34 && long.high > 60 && long.all && long.inside, `${name}: you see all of a longer question as you type it, and a short one takes no more room`, { empty, short, long });
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Thanks");
  await wait(200);
  ok(asked.length === seen && (await size()).text.endsWith("say?\nThanks"), `${name}: Shift+Enter starts a new line, as everywhere`, await size());
  await field.fill("one line after another ".repeat(30));
  const most = await size();
  ok(most.high === 106 && most.inside, `${name}: a very long one scrolls in its field`, most);
  await field.fill("And if the beam is twice as long, does it still hold there, or not?");
  await page.keyboard.press("Enter");
  const b = await next();
  const after = await size();
  ok(has(b, "twice as long") && after.high === 34 && !after.text, `${name}: Enter sends it, and the field is one line again`, after);
  if (b) b.say("Yes."), b.done("");
  await until2((l) => !l.busy);
}
// Code or a list in your question: its lines reach the AI as they are, now and when it's asked again with
// everything; the note's title stays one line.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  const CODE = "for x in beam:\n    if x > 0:\n        print(x)";
  const paste = (text) => page.evaluate((t) => document.execCommand("insertText", false, t), text);
  const at = await page.evaluate((sel) => {
    const b = [...document.querySelectorAll(sel)].map((p) => p.getBoundingClientRect()).find((b) => b.width > 200 && b.top > 60);
    return { x: b.left + 60, y: b.top + 12 };
  }, where[h].lines);
  await page.mouse.dblclick(at.x, at.y);
  await wait(300);
  await paste(`Is this the same?\n\n${CODE}  \n\n`);
  await page.keyboard.press("Enter");
  const a = await next();
  const title = await S(".card:has(.turns) .title").first().evaluate((e) => ({ text: e.textContent.trim(), high: e.offsetHeight }));
  ok(has(a, `Is this the same?\n\n${CODE}\n`) && !title.text.includes("\n"), `${name}: code you paste into your question reaches the AI line by line`, { title, prompt: a && a.prompt.slice(-900) });
  a.done("Yes, but only right of the wall.");
  await until2((l) => !l.busy);
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  await paste(`And this?\n${CODE}`);
  await page.keyboard.press("Enter");
  const b = await next();
  await wait(300);
  const q = await S(".card .turns > .q").last().evaluate((e) => ({ lines: Math.round((e.offsetHeight - parseFloat(getComputedStyle(e).paddingTop)) / 18), text: e.innerText }));
  ok(has(b, `And this?\n${CODE}\n`) && q.lines === 4 && q.text === `And this?\n${CODE}`, `${name}: ...in a follow-up too, and you see it as you pasted it`, { q, prompt: b && b.prompt.slice(-500) });
  if (b) b.done("Yes.");
  await until2((l) => !l.busy);
}
// The internet drops, and you ask on: both questions wait, and go out in turn once you're back.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  await ctx.setOffline(true);
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  await page.keyboard.type("Is that sure?");
  await page.keyboard.press("Enter");
  await until2((l) => l.err);
  await page.keyboard.type("And without a wall?");
  await page.keyboard.press("Enter");
  await wait(500);
  const off = await look();
  await ctx.setOffline(false);
  const one = await next(8000);
  if (one) one.done("Quite sure.");
  const two = await next(8000);
  if (two) two.done("Then it falls.");
  const l = await until2((l) => !l.busy && l.turns.length === 3 && l.turns.every((t) => t[1]));
  ok(/offline/.test(off.err) && off.waits.length === 1 && has(one, "Is that sure?") && has(two, "And without a wall?") && l.turns.map((t) => t[1]).join("|") === "Because the wall holds it.|Quite sure.|Then it falls." && !l.waits.length, `${name}: offline, you ask twice: both are answered, in turn, once you're back`, { off, l }); // prettier-ignore
}
// ...with the page open in two tabs: each question is asked once, and what you ask in the other tab then too.
for (const [h, qs] of ["margin-notes", "margin-page"].flatMap((h) => [[h, ["Is that sure?"]], [h, ["Is that sure?", "And without a wall?"]]])) {
  const name = await open(h);
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  const [one, two] = [page, await tab()];
  await two.goto(where[h].url);
  await two.waitForTimeout(1500);
  await one.bringToFront();
  await ctx.setOffline(true);
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  for (const q of qs) {
    await page.keyboard.type(q);
    await page.keyboard.press("Enter");
    await until2((l) => l.err);
  }
  await wait(2500); // (the other tab knows by now)
  const calm = [];
  for (let i = 0; i < 20; i++) calm.push((await look(0, one)).busy), await wait(100);
  ok(!calm.includes(true), `${name}: offline in two tabs, ${qs.length} waiting: the note says so, and doesn't blink`, calm);
  const from = asked.length;
  await ctx.setOffline(false);
  const answerAll = async (ms) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      const it = await next(300);
      if (it) await wait(200), it.done(`Answer ${asked.length - from}.`);
    }
  };
  await answerAll(6000);
  const l1 = [await look(0, one), await look(0, two)];
  page = two;
  await page.bringToFront();
  if (!(await S(".card:has(.turns) .foot :is(input, textarea)").first().isVisible())) await S(".card:has(.turns) .title").first().click(), await wait(500); // (on a website it opens folded)
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  await page.keyboard.type("Third thing?");
  await page.keyboard.press("Enter");
  await answerAll(4000);
  const l2 = [await look(0, one), await look(0, two)];
  const says = (l) => l && l.turns.map((t) => t[1]).join("|");
  const right = ["Because the wall holds it.", ...qs.map((_, i) => `Answer ${i + 1}.`)].join("|");
  ok(l1.every((l) => says(l) === right && !l.err && !l.waits.length) && l2.every((l) => says(l) === `${right}|Answer ${qs.length + 1}.`) && asked.length - from === qs.length + 1, `${name}: offline in two tabs, ${qs.length} waiting: every question is asked once, and both tabs have its answer`, { asked: asked.length - from, l1: l1.map(says), l2: l2.map(says) }); // prettier-ignore
  page = one;
  await two.close();
}
// ...and when both are loaded again while the answer is on its way (the browser restarts, Margin is updated).
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  const [one, two] = [page, await tab()];
  await two.goto(where[h].url);
  await two.waitForTimeout(1500);
  await one.bringToFront();
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  await page.keyboard.type("Is that sure?");
  await page.keyboard.press("Enter");
  const first = await next();
  await wait(300);
  const from = asked.length;
  await Promise.all([one, two].map((p) => p.reload()));
  let n = 0;
  for (const end = Date.now() + 9000; Date.now() < end; ) {
    const it = await next(300);
    if (it) it.done(`Answer ${++n}.`);
  }
  if (!n) first.done("Quite sure."), await until(async () => !(await look(0, one)).busy && !(await look(0, two)).busy, 5000); // (the background still had the question)
  const l = [await look(0, one), await look(0, two)];
  ok(asked.length - from <= 1 && l.every((x) => x && !x.busy && !x.err && x.turns.length === 2 && x.turns[1][1]) && l[0].turns[1][1] === l[1].turns[1][1], `${name}: two tabs loaded again mid-answer: asked again once at most, both have the answer`, { again: asked.length - from, l }); // prettier-ignore
  await two.close();
}
// Dark Reader (an extension many people have) paints every page dark, and what's in it. Margin's notes are dark by
// themselves then, so they keep its paint out: this does to the page what it does.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  const looks = () =>
    page.evaluate((h) => {
      const c = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns)");
      return { note: getComputedStyle(c).backgroundColor, field: c.querySelector(".foot textarea").getBoundingClientRect().height };
    }, h);
  const light = await looks();
  await page.evaluate((h) => {
    const d = document.documentElement;
    d.setAttribute("data-darkreader-mode", "dynamic");
    d.setAttribute("data-darkreader-scheme", "dark");
    const dark = document.head.appendChild(document.createElement("style"));
    dark.id = "dr";
    dark.textContent = "* { background-color: rgb(24, 26, 27) !important; color: rgb(232, 230, 227) !important; }";
    const root = document.querySelector(h).shadowRoot;
    // (it copies the styles it finds, except those with its own marks; and adds a few of its own)
    const own = [...root.querySelectorAll("style:not(.stylus)")].length + [...root.adoptedStyleSheets].filter((s) => !(s.cssRules[0].selectorText || "").startsWith("#__darkreader")).length;
    const css = ["", own ? ".card { background: rgb(49, 40, 15) !important; }" : "", "textarea { height: 9px !important; }"];
    // (on a site it paints over a whole sheet with one of its own, and that one it doesn't put in a <style>)
    if (own && root.adoptedStyleSheets.length) {
      const over = new CSSStyleSheet();
      over.replaceSync(".card { background: rgb(49, 40, 15) !important; }");
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, over];
    }
    window.__unmarked = own;
    for (const text of css) root.insertBefore(Object.assign(document.createElement("style"), { className: "darkreader darkreader--inline", textContent: text }), root.firstChild);
  }, h);
  await wait(600);
  const dark = await looks();
  await page.evaluate(() => (document.querySelector("#dr").remove(), ["mode", "scheme"].forEach((k) => document.documentElement.removeAttribute(`data-darkreader-${k}`))));
  await wait(600);
  const unmarked = await page.evaluate(() => window.__unmarked);
  const back = await looks();
  const lum = (l) => Math.max(...l.note.match(/\d+/g).slice(0, 3).map(Number)), grey = (l) => { const v = l.note.match(/\d+/g).slice(0, 3).map(Number); return Math.max(...v) - Math.min(...v) < 12; }; // prettier-ignore
  ok(!unmarked && lum(light) > 200 && lum(dark) < 80 && grey(dark) && dark.field === light.field && back.note === light.note, `${name}: with Dark Reader on, a note is Margin's own dark, its field as it was; off again, light again`, { light, dark, back, unmarked });
}
// You delete a note while you're writing in it, and Undo: it's back as it was, with what you had typed.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  const a = await next();
  a.done("- **Hogging:** the beam bends like a frown, and it does so over its whole length.\n- **Sagging:** it bends like a smile.\n\n".repeat(5));
  await until2((l) => !l.busy);
  await wait(500);
  const typed = "and with no load at all, is the moment still there, or does it go away, and what about the slope?";
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  await page.keyboard.type(typed);
  await wait(300);
  const now = () => S(".card:has(.turns)").first().evaluate((c) => ({ text: c.querySelector(".foot :is(input, textarea)").value, high: c.offsetHeight, field: c.querySelector(".field").offsetHeight }));
  const was = await now();
  await S('.card:has(.turns) [data-act="del"]').first().click();
  await S(".toast button", { hasText: "Undo" }).click();
  await S(".card:has(.turns)").first().waitFor();
  await page.mouse.move(700, 880);
  await S(".card:has(.turns) .title").first().click();
  await wait(600);
  let back = await now();
  if (!back.field) await S(".card:has(.turns) .title").first().click(), await wait(600), (back = await now()); // (it was open: the press folded it)
  ok(back.text === typed && back.field === was.field && Math.abs(back.high - was.high) <= 1, `${name}: deleted by mistake while you write in it: Undo brings your words back too`, { was, back });
}
// On a dark page the white arrow of the send button stays easy to see.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await page.addStyleTag({ content: "html, body, body * { background-color: #1f1e1d !important; color: #eee !important }" });
  await page.evaluate(() => (document.documentElement.dataset.mode = "dark"));
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds the beam there.");
  await until2((l) => !l.busy);
  await wait(1200);
  await S(".card:has(.turns) .foot :is(input, textarea)").first().click();
  await page.keyboard.type("and here?");
  await wait(300);
  const seen = await S(".card:has(.turns) .go").first().evaluate((b) => {
    const light = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => ((v /= 255), v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const s = getComputedStyle(b), [lo, hi] = [light(s.color), light(s.backgroundColor)].sort((x, y) => x - y);
    return { dark: !!b.closest(".root.dark"), contrast: +((hi + 0.05) / (lo + 0.05)).toFixed(2), on: s.backgroundColor };
  });
  ok(seen.dark && seen.contrast >= 3, `${name}: on a dark page the send button's arrow is easy to see`, seen);
}
// The quiet words in an empty field ("Follow up...") can be read: in the question box and in a note, light and dark, with the cursor in it or not.
for (const h of ["margin-notes", "margin-page"]) for (const dark of [false, true]) {
  const name = await open(h);
  if (dark) {
    await page.addStyleTag({ content: "html, body, body * { background-color: #1f1e1d !important; color: #eee !important }" });
    await page.evaluate(() => (document.documentElement.dataset.mode = "dark"));
    await wait(800);
  }
  const hint = (sel) => S(sel).first().evaluate((f) => {
    const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgb = (...layers) => { cv.clearRect(0, 0, 1, 1); for (const c of layers) (cv.fillStyle = c), cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const light = (c) => c.map((v) => ((v /= 255), v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const under = [];
    for (let e = f; e; e = e.parentElement) under.unshift(getComputedStyle(e).backgroundColor);
    const [lo, hi] = [light(rgb(...under)), light(rgb(...under, getComputedStyle(f, "::placeholder").color))].sort((x, y) => x - y);
    return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
  });
  await askLine(0, null);
  await wait(400);
  const seen = { box: await hint(h === "margin-notes" ? ".composer textarea" : ".asking textarea") };
  await page.keyboard.type("Why there?");
  await page.keyboard.press("Enter");
  (await next()).done("Because the wall holds the beam there.");
  await until2((x) => !x.busy);
  await wait(500);
  await S(".card:has(.turns) .foot textarea").first().click();
  await wait(300);
  seen.on = await hint(".card:has(.turns) .foot textarea");
  await S(".card:has(.turns) .foot textarea").first().evaluate((f) => f.blur());
  await wait(300);
  seen.off = await hint(".card:has(.turns) .foot textarea");
  ok(Object.values(seen).every((c) => c >= 3), `${name}, ${dark ? "dark" : "light"}: the hint in an empty field can be read`, seen);
}
// You've begun a follow-up, and double-click another line: its question box opens at once; your words wait in their note.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds the beam there.");
  await until2((l) => !l.busy);
  await wait(500);
  await S(".card:has(.turns) .foot textarea").first().click();
  await page.keyboard.type("and with no");
  await askLine(1, "Why here?");
  const it = await next(3000);
  ok(has(it, "Why here?"), `${name}: with a half-written follow-up in a note, a double-click on another line asks about that line`, it && it.prompt.slice(-200));
  if (it) it.done("Because of the load.");
  await wait(900);
  const left = await S(".card:has(.turns) .foot textarea").evaluateAll((f) => f.map((e) => e.value));
  ok(left.filter((v) => v === "and with no").length === 1 && left.length === 2, `${name}: ...and what you had begun waits in its note`, left);
}
// What you type is always in sight: in a small window (a 1366 × 768 laptop at 125 %) the field was behind the
// chat's own message box, and past the end of the window once you scrolled on
page = await tab();
await page.setViewportSize({ width: 1093, height: 496 });
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  const field = () => page.evaluate((h) => {
    const t = document.querySelector(h).shadowRoot.activeElement;
    const b = t.getBoundingClientRect();
    return { shows: [b.top + 2, b.bottom - 2].every((y) => y > 0 && !!document.elementFromPoint(b.x + 30, y)?.matches(h)), note: Math.round(t.closest(".card").getBoundingClientRect().top) };
  }, h); // prettier-ignore
  seen = asked.length;
  await askLine(0, "Why one?");
  (await next()).done("It bends down. The moment falls to zero at the tip, and so on, all the way. ".repeat(9) + "\n\n$$M = PL$$\n\n- one\n- two\n- three");
  await until2((l) => !l.busy);
  await wait(900);
  if (h === "margin-notes") {
    const rest = await field();
    await page.keyboard.type("And");
    await wait(600);
    const typing = await field();
    ok(!rest.shows && typing.shows, `${name}: a small window: you type a follow-up, and you see what you type`, { rest, typing });
    await page.keyboard.press("Enter"); // (and the one after that, while a long answer comes in and pushes the field down)
    const more = await next();
    await open(h);
    await askLine(1, "Why two?");
    const long = await next();
    await wait(300);
    await page.keyboard.type("And the ne");
    long.done("It bends down. The moment falls to zero at the tip, and so on, all the way. ".repeat(9) + "\n\n$$M = PL$$\n\n- one\n- two\n- three");
    await until2((l) => !l.busy);
    await wait(1200);
    const pushed = await field();
    ok(pushed.shows, `${name}: ...also when an answer comes in above it while you type`, pushed);
    if (more) more.done("Short.");
    await wait(300);
  }
  await page.mouse.move(h === "margin-page" ? 300 : 240, 200);
  await page.mouse.wheel(0, 800);
  await wait(600);
  const gone = await field();
  await page.keyboard.type("then");
  await wait(700);
  const back = await field();
  ok(!gone.shows && back.shows && back.note >= 0, `${name}: you scrolled on, and type: the note is back, all of it`, { gone, back });
}

// You press into a note while its answer is still coming: the note stays under your mouse, but its end
// grew out of the window (behind the message box). Once there's no room below, it grows upwards.
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  await wait(300);
  const spot = await page.evaluate((sel) => {
    for (const p of document.querySelectorAll(sel)) {
      const r = document.createRange();
      r.selectNodeContents(p);
      const b = r.getClientRects()[0];
      if (p.innerText.length > 30 && b.top > 420 && b.top < 720) return { x: b.left + 60, y: b.top + b.height / 2 };
    }
  }, where[h].lines);
  await page.mouse.dblclick(spot.x, spot.y);
  await wait(300);
  await page.keyboard.type("Why there?\n");
  (await next()).done("Short.");
  await until2((l) => !l.busy);
  await wait(700);
  await page.keyboard.type("More\n");
  const long = await next();
  await wait(400);
  const f = S(".card:has(.foot textarea)").first().locator(".foot textarea");
  const box = await f.boundingBox();
  await page.mouse.click(box.x + 30, box.y + 10);
  const at = () => page.evaluate((h) => {
    const b = document.querySelector(h).shadowRoot.activeElement.getBoundingClientRect();
    const foot = document.querySelector(h === "margin-notes" ? ".scroll" : "nothing")?.getBoundingClientRect().bottom ?? innerHeight;
    return { shows: b.top > 0 && b.bottom <= foot, bottom: Math.round(b.bottom), foot: Math.round(foot), scrolled: Math.round(scrollY + (document.querySelector(".scroll")?.scrollTop || 0)) };
  }, h);
  const before = await at();
  const text = "It bends down. The moment falls to zero at the tip, and so on, all the way. ".repeat(20);
  long.say(text.slice(0, 700));
  await wait(900);
  const coming = await at();
  long.done(text.slice(700));
  await until2((l) => !l.busy);
  await wait(1200);
  const after = await at();
  ok(before.shows && coming.shows && after.shows && after.scrolled === before.scrolled, `${name}: you press into a note while its answer comes: all of it stays in sight, and the page stands still`, { before, coming, after });
}
// You go for a button of a note and its answer comes in: the note grew upwards, and you pressed another
// button, or another note. It holds still till you've pressed, then makes room.
for (const h of ["margin-notes", "margin-page"]) for (const what of ["button", "title"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  await wait(300);
  const spot = await page.evaluate((sel) => {
    for (const p of document.querySelectorAll(sel)) {
      const r = document.createRange();
      r.selectNodeContents(p);
      const b = r.getClientRects()[0];
      if (p.innerText.length > 30 && b.top > 420 && b.top < 720) return { x: b.left + 60, y: b.top + b.height / 2 };
    }
  }, where[h].lines);
  const text = "It bends down. The moment falls to zero at the tip, and so on, all the way. ";
  await page.mouse.dblclick(spot.x, spot.y);
  await wait(300);
  await page.keyboard.type("Why there?\n");
  (await next()).done(text.repeat(2));
  await until2((l) => !l.busy);
  await wait(700);
  await page.keyboard.type("More\n");
  const long = await next();
  await page.mouse.move(420, 20);
  await wait(700);
  const button = S(`.card:has(.foot textarea) ${what === "title" ? ".title" : '.hbs [data-act="pin"]'}`).first();
  const top = async () => Math.round((await button.boundingBox()).y);
  const b = await button.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  long.say(text.repeat(10));
  await wait(500);
  const held = await top();
  await wait(1200);
  const later = await top();
  ok(held === Math.round(b.y) && later < held - 20, `${name}: your mouse gets to a note's ${what} as its answer comes: it holds still, and the note makes room a moment later`, { was: Math.round(b.y), held, later });
  await page.mouse.move(420, 20);
  if (what === "title") {
    long.done("");
    await wait(300);
    continue;
  }
  await wait(500);
  const c = await button.boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 4 });
  const t0 = Date.now();
  await page.mouse.down();
  await page.mouse.up();
  const pinned = await until(() => S(".card.pinned").count(), 1000);
  ok(!!pinned && Date.now() - t0 < 700, `${name}: ...and a press pins it at once`, Date.now() - t0);
  long.done("");
  await wait(300);
}
// You go for the field to type your next question, and the answer above it grows: the field holds still.
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  await wait(300);
  await askLine(0, "Why there?");
  const long = await next();
  await page.mouse.move(420, 20);
  const text = "It bends down. The moment falls to zero at the tip, and so on, all the way. ";
  long.say(text);
  await wait(700);
  const field = S(".card:has(.foot textarea) .foot textarea").first();
  const b = await field.boundingBox();
  await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 4 });
  long.say(text.repeat(2));
  await wait(400);
  const held = await field.boundingBox();
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.type("And");
  await wait(900);
  const later = await field.boundingBox();
  ok(Math.abs(held.y - b.y) < 1 && (await field.inputValue()) === "And" && later.y > held.y + 20, `${name}: you go for the field while the answer grows: it holds still, you click and type, and the note grows on`, { was: Math.round(b.y), held: Math.round(held.y), later: Math.round(later.y), typed: await field.inputValue() });
  long.done("");
  await wait(300);
}
// ...and when you scrolled a bit while waiting: only as far as what you type needs it.
{
  const h = "margin-page";
  await page.setViewportSize({ width: 720, height: 560 });
  await open(h);
  await wait(300);
  const line = await page.evaluate((sel) => {
    for (const p of document.querySelectorAll(sel)) {
      const r = document.createRange();
      r.selectNodeContents(p);
      const b = r.getClientRects()[0];
      if (p.innerText.length > 60 && b.top > 400) return { x: b.left + 60, y: b.top + b.height / 2 + scrollY };
    }
  }, where[h].lines);
  await page.evaluate((y) => scrollTo(0, y - 151), line.y);
  await wait(300);
  await page.mouse.dblclick(line.x, line.y - (await page.evaluate(() => scrollY)));
  await wait(300);
  await page.keyboard.type("Why there?\n");
  (await next()).done("Short.");
  await until2((l) => !l.busy);
  await wait(700);
  await page.keyboard.type("More\n");
  const long = await next();
  await wait(300);
  await page.mouse.move(240, 40);
  await page.mouse.wheel(0, -110);
  await wait(500);
  const at = () => page.evaluate((h) => {
    const b = document.querySelector(h).shadowRoot.activeElement.getBoundingClientRect();
    return { shows: b.top > 0 && b.bottom <= innerHeight, bottom: Math.round(b.bottom), scrolled: Math.round(scrollY) };
  }, h);
  await page.keyboard.type("And the ne");
  await wait(400);
  const before = await at();
  long.done("It bends down. The moment falls to zero at the tip, and so on, all the way. ".repeat(9) + "\n\n- one\n- two\n- three");
  await until2((l) => !l.busy);
  await wait(1200);
  const after = await at();
  ok(before.shows && after.shows, "website: you scrolled while waiting, and you still see what you type when the answer comes", { before, after });
}
// Half a follow-up typed, and the page loads again (the browser put the tab to sleep): your words are still there.
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  await wait(300);
  await sw.evaluate(() => chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("typing:"))))); // (the checks before this one)
  const stored = () => sw.evaluate(() => chrome.storage.local.get(null).then((all) => Object.entries(all).filter(([k]) => k.startsWith("typing:")).map(([, v]) => v.text)));
  const field = () => S(".card:has(.foot textarea) .foot textarea").first();
  const again = async () => {
    await page.reload();
    await page.waitForFunction((h) => document.querySelector(h)?.shadowRoot?.querySelector(".card .foot textarea"), h, { timeout: 8000 }).catch(() => {});
    await wait(900);
    return (await field().count()) ? field().inputValue() : null;
  };
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds it.");
  await wait(900);
  await field().click();
  await page.keyboard.type("And what if the wall");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("gives way");
  await wait(600);
  const half = "And what if the wall\ngives way";
  const got = await again();
  ok(got === half, `${name}: half a follow-up typed, the page loads again: your words are still there`, got);
  const grown = await field().evaluate((t) => t.closest(".field").offsetHeight).catch(() => 0);
  ok(grown > 45, `${name}: ...both lines in sight`, grown);
  await field().click();
  await page.keyboard.press("End");
  await page.keyboard.type("?");
  const got2 = await again(); // (at once: nothing had time to be saved but at the last moment)
  ok(got2 === `${half}?`, `${name}: ...also when it loads again right after a key`, got2);
  await field().click();
  await page.keyboard.press("Enter");
  const a = await next();
  ok(/gives way\?/.test(a.prompt), `${name}: ...Enter asks it`, a.prompt.slice(-160));
  a.done("Then it falls.");
  await wait(900);
  const got3 = await again();
  if (await S(".card.folded").count()) await S(".card.folded .title").first().click(), await wait(600); // (websites: notes come back folded)
  ok(got3 === "" && !(await stored()).length, `${name}: ...and once asked it's gone from the field, and from storage`, { field: got3, stored: await stored() });
  await field().click();
  await page.keyboard.type("Never mind");
  await wait(600);
  const had = await stored();
  await S(".card .title").first().hover();
  await S('.card [data-act="del"]').first().click();
  await wait(500);
  const left = await stored();
  ok(had.join() === "Never mind" && !left.length, `${name}: delete the note, and what you typed in it isn't kept either`, { had, left });
}
// A first question half typed, not asked yet: the box is back at its line, with your words.
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  await wait(300);
  const forget = () => sw.evaluate(() => chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("typing:")))));
  await forget();
  const stored = () => sw.evaluate(() => chrome.storage.local.get(null).then((all) => Object.entries(all).filter(([k]) => k.startsWith("typing:box:")).map(([, v]) => v.text)));
  const box = () => S(".card.composer, .card.asking").first();
  const look = async (p = page) => {
    await p.waitForFunction((h) => document.querySelector(h)?.shadowRoot?.querySelector(".card.composer, .card.asking"), h, { timeout: 6000 }).catch(() => {});
    await wait(500);
    const b = p.locator(h).locator(".card.composer, .card.asking").first();
    return (await b.count()) ? { said: await b.locator("textarea").inputValue(), quote: await b.locator(".quote").first().innerText(), y: Math.round((await b.boundingBox()).y), n: await p.locator(h).locator(".card.composer, .card.asking").count() } : null;
  };
  await open1();
  async function open1() {
    const { x, y } = await lineAt(1);
    await page.mouse.dblclick(x, y);
    await box().waitFor({ timeout: 4000 });
    await wait(200);
  }
  await page.keyboard.type("Why is it that the");
  await wait(600);
  const was = await look();
  await page.reload();
  const got = await look();
  ok(got && got.said === "Why is it that the" && got.quote === was.quote && got.n === 1, `${name}: half a first question typed, the page loads again: the box is back at its line, with your words`, { was, got });
  ok(got && Math.abs(got.y - was.y) < 3, `${name}: ...in its place`, { was, got });
  const two = await ctx.newPage();
  await two.goto(page.url());
  await wait(2500);
  ok(!(await two.locator(h).locator(".card.composer, .card.asking").count()), `${name}: ...and not in another tab`);
  await two.close();
  await box().locator("textarea").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" wall");
  await page.reload(); // (at once)
  const got2 = await look();
  ok(got2 && got2.said === "Why is it that the wall", `${name}: ...also when it loads again right after a key`, got2);
  await box().locator("textarea").click();
  await page.keyboard.press("Enter");
  const a = await next();
  ok(/Why is it that the wall/.test(a.prompt), `${name}: ...Enter asks it`, a.prompt.slice(-160));
  a.done("Because it holds.");
  await wait(900);
  ok(!(await stored()).length, `${name}: ...then it's gone from storage`, await stored());
  await S('.card [data-act="del"]').first().click({ force: true });
  await wait(400);
  await open1();
  await page.keyboard.type("Never mind");
  await wait(600);
  const had = await stored();
  await box().locator(h === "margin-notes" ? '[data-act="cancel"]' : '[data-act="del"]').click();
  await wait(400);
  const left = await stored();
  await page.reload();
  await wait(2000);
  ok(had.join() === "Never mind" && !left.length && !(await box().count()), `${name}: a box you closed stays closed, and isn't kept`, { had, left });
  await open1();
  await page.keyboard.type("Left behind");
  await wait(600);
  const url = page.url();
  await page.goto("about:blank");
  await page.goto(url);
  await wait(2500); // (a new visit)
  const fresh = await box().count();
  await page.reload();
  await wait(2500);
  ok(!fresh && !(await box().count()), `${name}: words you left behind on an earlier visit don't come up when the page loads again`, { fresh });
}
// Two questions half typed on a website, at two lines: both are back, the last one with the cursor.
{
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("margin-page");
  await askLine(0, null);
  await page.keyboard.type("What is the first");
  await askLine(1, null);
  await page.keyboard.type("And the second");
  await wait(600);
  const boxes = () => page.evaluate(() => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card.asking")].map((c) => [c.querySelector("textarea").value, c.querySelector(".quote").textContent.trim().slice(0, 12), Math.round(c.getBoundingClientRect().top)]));
  const was = await boxes();
  await page.reload();
  await S(".card.asking").nth(1).waitFor({ timeout: 6000 }).catch(() => {});
  await wait(700);
  const got = await boxes();
  ok(got.length === 2 && JSON.stringify(got) === JSON.stringify(was), "website: two questions half typed, the page loads again: both are back in their places", { was, got });
  await page.keyboard.type("!");
  const now = await boxes();
  ok(now.some(([t]) => t === "And the second!"), "...the last one with the cursor in it", now);
  await page.reload(); // (at once, once more)
  await S(".card.asking").nth(1).waitFor({ timeout: 6000 }).catch(() => {});
  await wait(700);
  const again = await boxes();
  ok(again.map(([t]) => t).sort().join() === "And the second!,What is the first", "...and again, right after a key", again);
}
// The browser really puts the tab to sleep (the page isn't told), and wakes it when you're back.
// (a fresh browser, without a switch only test browsers get: with it, Chrome 153 crashes on every tab put to sleep)
await ctx.close();
await start({ ignoreDefaultArgs: ["--disable-field-trial-config"] });
page = await tab();
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  await askLine(0, "Why there?");
  (await next()).done("Because the wall holds it.");
  await wait(900);
  await S(".card .foot textarea").first().click({ force: true });
  await page.keyboard.type("one more th");
  await askLine(1, "Still coming?");
  const first = await next(); // (its answer is on its way)
  await askLine(2, null);
  await page.keyboard.type("half a quest");
  await wait(500);
  const url = page.url();
  const state = (p) => p.evaluate((h) => document.wasDiscarded && [...document.querySelector(h).shadowRoot.querySelectorAll(".card")].filter((c) => !c.matches(".stand")).map((c) => [(c.querySelector(".turns > .a:not(:has(.skel))") || {}).textContent?.trim() || "", c.querySelector("textarea")?.value || ""]), h);
  const rest = (ms) => new Promise((r) => setTimeout(r, ms)); // (wait() goes by the page, which is asleep)
  const front = await ctx.newPage();
  await front.bringToFront();
  const slept = await sw.evaluate(async (url) => {
    const t = (await chrome.tabs.query({})).find((t) => t.url === url);
    const s = await chrome.tabs.discard(t.id);
    await new Promise((r) => setTimeout(r, 700));
    await chrome.tabs.update(s.id, { active: true });
    return s.discarded;
  }, url);
  first.done("It comes with the tide.");
  let got;
  for (const end = Date.now() + 14000; Date.now() < end; await rest(200)) {
    for (const it of asked.filter((x) => x !== first && !x.over && has(x, "Still coming?"))) (it.over = true), it.done("It comes with the tide."); // (asked again, if it is)
    for (const p of ctx.pages()) if (p.url() === url) { const g = await Promise.race([state(p).catch(() => null), rest(1500)]); if (g) (got = g), (page = p); }
    if (got && got.length === 3 && got.some(([a]) => /tide/.test(a))) break;
  }
  const there = (a, t) => (got || []).some((c) => a.test(c[0]) && c[1] === t);
  ok(slept && there(/wall holds/, "one more th"), `${name}: put to sleep by the browser and woken up: your answer is there, and the follow-up you were typing`, { slept, got });
  ok(there(/^$/, "half a quest"), `${name}: ...the question you were typing`, got);
  ok(there(/tide/, ""), `${name}: ...and the answer that was on its way`, got);
  seen = asked.length;
  await front.close();
}
await ctx.close();
await start();
page = await tab();
// A follow-up in a short note: what you've read stays where it is while the note grows (websites: it hopped up and slid back)
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 900, height: 700 });
  const name = await open(h);
  await askLine(1, "Why?");
  (await next()).done("The rock forms a bowl. The water stays there for a while.");
  await wait(1200);
  await S(".foot textarea").click();
  await page.keyboard.type("and then?");
  await wait(400);
  await page.evaluate((h) => {
    const c = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns)");
    window.__tops = [];
    const tick = () => { const p = c.querySelector(".turns > .a p"); p && window.__tops.push(p.getBoundingClientRect().top - c.getBoundingClientRect().top); window.__tops.length < 60 && requestAnimationFrame(tick); };
    tick();
  }, h);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__tops.length >= 60);
  const tops = await page.evaluate(() => window.__tops);
  ok(Math.max(...tops) - Math.min(...tops) < 1.5, `${name}: a follow-up in a short note: the answer above it holds still`, tops.map(Math.round));
  (await next()).done("It dries.");
  await wait(300);
}

// Double-click a line inside a note: it sits above the note's own field, and the answer comes in the same note.
for (const h of ["margin-notes", "margin-page"]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = await open(h);
  const box = () => page.evaluate((h) => {
    const c = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns)");
    const f = c.querySelector(".foot textarea");
    return {
      line: c.querySelector(".asks-on .about")?.textContent || "", here: c.getRootNode().activeElement === f, field: f.value, says: f.placeholder,
      chips: !!c.querySelector(".more button:not(.icon)"), lit: [...(CSS.highlights.get("margin-within") || [])].map(String),
      turns: [...c.querySelectorAll(".turns > .q")].map((q) => [q.querySelector(".about")?.textContent || "", [...q.childNodes].filter((n) => !n.matches?.(".about")).map((n) => n.textContent).join("")]),
      queue: [...c.querySelectorAll(".queue > button")].map((b) => b.textContent), cards: document.querySelector(h).shadowRoot.querySelectorAll(".card:not(.stand)").length,
      sel: String(getSelection()),
    };
  }, h);
  const at = (text, n = 0) => page.evaluate(([h, text, n]) => {
    const c = document.querySelector(h).shadowRoot.querySelector(".card:has(.turns)");
    const w = document.createTreeWalker(c.querySelectorAll(".turns > .a")[n], NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const i = t.data.indexOf(text);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(t, i), r.setEnd(t, i + text.length);
      const b = r.getClientRects()[0];
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }
  }, [h, text, n]);
  const dbl = async (text, n) => { const p = await at(text, n); await page.mouse.dblclick(p.x, p.y); await wait(350); return box(); };
  await askLine(1, "Why there?");
  (await next()).done("The rock forms a **bowl**. The sun makes the water saltier, since $E = mc^2$ holds. It cools at night.\n\n- One point. With two sentences.\n- Two point");
  await wait(900);
  const sun = "The sun makes the water saltier, since $E = mc^2$ holds.";
  let b = await dbl("water");
  ok(b.line.startsWith("The sun makes the water saltier") && b.line.endsWith("holds.") && b.here && !b.chips && b.cards === 1 && !b.sel, `${name}: double-click a line in a note: it's above that note's own field, with the cursor there`, b);
  ok(/^Ask, or (just )?press Enter$/.test(b.says) && b.lit.length === 1 && b.lit[0].startsWith("The sun") && b.lit[0].endsWith("holds."), `${name}: ...lit up in the answer, and Enter is enough`, b);
  await page.keyboard.press("Escape");
  await wait(350);
  b = await box();
  ok(!b.line && b.here && b.chips && !b.lit.length && b.cards === 1, `${name}: ...Esc takes the line away, and only that`, b);
  await dbl("water");
  b = await dbl("cools");
  ok(b.line === "It cools at night." && b.lit.length === 1, `${name}: ...another line takes its place`, b);
  await S('.asks-on [data-within="off"]').click();
  await wait(350);
  b = await box();
  ok(!b.line && b.here, `${name}: ...so does its ✕`, b);
  await dbl("cools");
  await page.mouse.click(700, 890);
  await wait(400);
  ok(!(await box()).line, `${name}: ...and going on with something else`, await box());
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await dbl("saltier");
  await page.keyboard.press("Control+c");
  await wait(350);
  ok((await page.evaluate(() => navigator.clipboard.readText())) === "saltier" && !(await box()).line, `${name}: ...Ctrl+C right after it still copies the word`, await box());
  await S('.hb[data-act="expand"]').first().click({ force: true });
  await wait(700);
  await dbl("cools");
  await page.keyboard.press("Escape");
  await wait(400);
  b = await box();
  ok(!b.line && (await S(".card.big").count()) === 1, `${name}: ...in the big note, Esc takes the line away first`, b);
  await page.keyboard.press("Escape");
  await wait(800);
  ok((await S(".card.big").count()) === 0, `${name}: ...and then closes it`);
  const w3 = await at("water");
  await page.mouse.click(w3.x, w3.y, { clickCount: 3 });
  await wait(400);
  b = await box();
  ok(!b.line && b.chips && (await page.evaluate((h) => String(document.querySelector(h).shadowRoot.getSelection()), h)).includes("It cools at night"), `${name}: ...a third click selects the paragraph, to copy: no line then`, b);
  await dbl("cools");
  await page.evaluate((h) => document.querySelector(h).shadowRoot.activeElement?.blur(), h);
  await page.keyboard.press("Escape");
  await wait(350);
  ok(!(await box()).line, `${name}: ...Esc takes the line away, also when the cursor isn't in the note any more`, await box());
  await dbl("water");
  await page.keyboard.press("Enter");
  let it = await next();
  ok(it.prompt.includes(`About this part of your answer: "${sun}"`) && /Explain this\./.test(it.prompt), `${name}: ...Enter explains it: the AI gets that very line, formula and all`, it.prompt.slice(0, 400));
  b = await box();
  ok(b.turns.length === 2 && b.turns[1][0].startsWith("The sun makes") && !b.turns[1][1].trim() && !b.line && !b.lit.length, `${name}: ...it stands above its answer, in the same note`, b);
  it.say("Half an");
  await wait(300);
  it.fail();
  it = await next(15000);
  ok(it && it.prompt.includes(`About this part of your answer: "${sun}"`), `${name}: ...its answer breaks off: asked again with its line`, it && it.prompt.slice(0, 300));
  // (while that answer is on its way: another one waits its turn)
  b = await dbl("cools");
  ok(b.line === "It cools at night.", `${name}: ...a line can be picked while an answer is on its way`, b);
  await page.keyboard.type("Why at night?");
  await page.keyboard.press("Enter");
  await wait(300);
  b = await box();
  ok(b.queue.length === 1 && b.queue[0] === "“It cools at night.” Why at night?" && !b.line, `${name}: ...and its question waits`, b);
  await S(".queue > button").click();
  await wait(300);
  b = await box();
  ok(!b.queue.length && b.line === "It cools at night." && b.field === "Why at night?", `${name}: ...pressed, it's back with its line`, b);
  await page.keyboard.press("Enter");
  it.done("Salt stays behind.");
  it = await next();
  ok(/About this part of your answer: "It cools at night\."\n\nWhy at night\?/.test(it.prompt), `${name}: ...then it goes out by itself, with its line`, it.prompt.slice(0, 300));
  it.done("No sun then.");
  await wait(900);
  b = await dbl("two sentences");
  ok(b.line === "With two sentences.", `${name}: ...also in a list`, b);
  await page.keyboard.type("Which on");
  await wait(600);
  await page.reload();
  await page.waitForFunction((h) => document.querySelector(h)?.shadowRoot?.querySelector(".card:has(.turns) .asks-on"), h, { timeout: 8000 }).catch(() => {});
  await wait(500);
  b = await box();
  ok(b.line === "With two sentences." && b.field === "Which on" && b.turns.length === 3 && b.turns[2][0] === "It cools at night." && b.turns[2][1] === "Why at night?", `${name}: the page loads again: line, words and answers are all there`, b);
}
// Deleted by mistake: Undo doesn't go away under your mouse, and leaves softly once you've moved on.
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  await askLine(1, "Why there?");
  (await next()).done("Because the wall holds it.");
  await wait(900);
  await S(".card .title").first().hover();
  await S('.card [data-act="del"]').first().click();
  const toast = S(".toast");
  await toast.waitFor({ timeout: 3000 });
  await wait(400);
  await toast.hover();
  await wait(8500); // (longer than any of them stays by itself)
  const held = await toast.count();
  await page.mouse.move(5, 500);
  const seen = [];
  for (let i = 0; i < 120 && (await toast.count()); i++) seen.push(await toast.evaluate((t) => Number(getComputedStyle(t).opacity)).catch(() => 0)), await wait(16);
  ok(held === 1 && !(await toast.count()), `${name}: Undo stays while your mouse is on it, and goes when you move on`, { held, left: await toast.count() });
  ok(seen.some((o) => o > 0.05 && o < 0.95), `${name}: ...it fades, it doesn't just vanish`, seen.slice(-8));
}
// ---------- a dark page, however its colour is written ----------
// (new sites write oklch() and the like; the computer itself is set to light here)
for (const h of ["margin-notes", "margin-page"]) {
  const name = await open(h);
  const got = await page.evaluate(async (h) => {
    const html = document.documentElement;
    html.removeAttribute("data-mode");
    for (const e of [document.querySelector(".scroll"), document.querySelector("main")]) if (e) e.style.background = "transparent";
    const root = document.querySelector(h).shadowRoot.querySelector(".root");
    const out = {};
    for (const bg of ["oklch(0.2 0 0)", "oklch(0.98 0 0)", "lab(8 0 0)", "white", "color(srgb 0.1 0.1 0.1)", "lab(96 0 0)", "color-mix(in oklab, black 90%, white)", "oklch(0.2 0 0 / 0)"]) {
      for (const e of [document.body, html]) e.style.background = bg;
      await new Promise((r) => setTimeout(r, 250));
      out[bg] = root.classList.contains("dark");
    }
    return out;
  }, h);
  ok(Object.values(got).join() === "true,false,true,false,true,false,true,false", `${name}: a dark page gets dark notes, a light one light ones, however the page writes its colour`, got);
}

// ---------- the page turns dark while you're on it ----------
// Margin's notes turn with it, at once: no glaring white note on a dark page, no dark one on a white page.
for (const h of ["margin-notes", "margin-page"]) {
  await open(h);
  const flip = (night, fade) =>
    page.evaluate(async ([h, night, fade]) => {
      const root = document.querySelector(h).shadowRoot.querySelector(".root");
      const [html, body] = [document.documentElement, document.body];
      // (a site of its own kind: Margin goes by what's behind the line, not by a name it knows)
      if (h === "margin-notes" && !fade) html.dataset.mode = night ? "dark" : "light";
      else {
        delete html.dataset.mode;
        body.style.transition = fade ? "background-color .3s" : "none";
        for (const e of [document.querySelector(".scroll"), document.querySelector("main")]) if (e) e.style.background = "transparent";
        body.style.backgroundColor = night ? "rgb(24, 24, 24)" : "rgb(255, 255, 255)";
      }
      const t0 = performance.now();
      while (root.classList.contains("dark") !== night && performance.now() - t0 < 3000) await new Promise((r) => requestAnimationFrame(r));
      return Math.round(performance.now() - t0);
    }, [h, night, fade]);
  if (h === "margin-page") {
    const none = [await flip(true), (await wait(150), await flip(false))];
    ok(none.every((ms) => ms < 120), "website, no note yet: Margin turns dark with the page, and light again", none);
  }
  await askLine(0, "Why?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  const at = [];
  for (const n of [true, false, true, false]) at.push(await flip(n)), await wait(330);
  ok(Math.max(...at) < 120, `${where[h].name}: the notes turn dark with the page, and light again, at once`, at);
  const slow = [await flip(true, true), (await wait(400), await flip(false, true))];
  ok(Math.max(...slow) < 480, "...also on a page that fades to its new colour", slow);
}
// ---------- a note you made big ----------
// Just start typing: that's your next question. And close it: the cursor is where it was.
for (const h of ["margin-notes", "margin-page"]) {
  await open(h);
  const { name } = where[h];
  await page.evaluate(() => ((window.keys = []), addEventListener("keydown", (e) => keys.push(e.key))));
  await askLine(1, "Why?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  await wait(500);
  const grow = () => S(".card:has(.turns):not(.big):not(.stand) [data-act=expand]").click().then(() => wait(600));
  const shrink = () => S(".card.big [data-act=expand]").click().then(() => wait(600));
  await grow();
  await shrink();
  ok((await look()).here, `${name}: a note made big and small again: the cursor is still in its field`);
  await grow();
  await page.keyboard.type("so what");
  const typed = await S(".card.big .foot textarea").inputValue();
  ok(typed === "so what" && !(await page.evaluate(() => keys.length)), `${name}: just start typing in a big note: it's your next question`, typed);
  await page.keyboard.press("Escape");
  await wait(600);
  await page.keyboard.type(" now?");
  ok((await look()).field === "so what now?", `${name}: ...and you type on once it's small again`, (await look()).field);
  await page.keyboard.press("Enter");
  const q = await next();
  ok(!!q, `${name}: ...and Enter asks it`);
  if (q) q.done("So it stays put."), await until2((l) => !l.busy);
  // reading only: the cursor was nowhere near, so it isn't put there
  await page.evaluate((h) => document.querySelector(h).shadowRoot.activeElement?.blur(), h);
  await grow();
  await shrink();
  ok(!(await look()).here, `${name}: only reading: no cursor that wasn't there before`);
}
// ---------- a button never takes the cursor away ----------
// Press Simpler, the pin or Copy, or Try again, and type on: your words are in the note, not lost on the page.
for (const h of ["margin-notes", "margin-page"]) {
  await open(h);
  const { name } = where[h];
  await page.evaluate(() => ((window.keys = []), addEventListener("keydown", (e) => keys.push(e.key))));
  await askLine(1, "Why?");
  (await next()).done("Because the wall holds it.");
  await until2((l) => !l.busy);
  await wait(500);
  const card = S(".card:has(.turns)").first();
  const typeOn = async (what) => {
    await page.keyboard.type("so");
    const { field } = await look();
    const lost = await page.evaluate(() => keys.splice(0).join(""));
    ok(field === "so" && !lost, `${name}: you press ${what} and type on`, { field, lost });
    for (let i = 0; i < field.length; i++) await page.keyboard.press("Backspace");
    await page.evaluate(() => keys.splice(0));
  };
  await card.hover();
  await card.locator(".more button").first().click();
  (await next()).limit();
  await until2((l) => l.err);
  await typeOn("a quick question");
  await card.locator("[data-act=retry]").first().click();
  (await next()).done("Simple: it can't turn.");
  await until2((l) => !l.busy);
  await typeOn("Try again");
  await card.hover();
  await card.locator("[data-act=copy]").first().click();
  await typeOn("Copy");
  await card.locator("[data-act=pin]").first().click();
  await wait(300);
  await typeOn("the pin");
}
// ---------- the quick questions in the box ----------
// Press "Explain simply" and type on: it's your next question. What you had begun to type isn't thrown away either.
for (const h of ["margin-notes", "margin-page"]) {
  const { name } = where[h];
  const quick = () => S(".card:is(.composer, .asking) button", { hasText: "Explain simply" });
  await open(h);
  await page.evaluate(() => ((window.keys = []), addEventListener("keydown", (e) => keys.push(e.key))));
  await askLine(1, null);
  await quick().click();
  const q = await next();
  await page.keyboard.type("so");
  let l = await look();
  const lost = await page.evaluate(() => keys.join(""));
  ok(l && l.busy && l.field === "so" && !lost, `${name}: you press a quick question in the box and type on`, { field: l && l.field, lost });
  if (q) q.done("The wall holds it.");
  await until2((l) => !l.busy);
  await open(h);
  await askLine(1, null);
  await page.keyboard.type("and then what");
  await quick().click();
  const q2 = await next();
  l = await look();
  ok(q2 && !has(q2, "and then what") && l && l.field === "and then what" && l.here, `${name}: ...what you had begun to type waits in the note`, l && l.field);
  if (q2) q2.done("The wall holds it.");
  await until2((l) => !l.busy);
  ok((await look()).field === "and then what", `${name}: ...also once the answer is in`);
}
// ---------- Escape in the question box ----------
// It closes the box. What you had begun to type isn't gone: double-click that line again.
for (const h of ["margin-notes", "margin-page"]) {
  const { name } = where[h];
  await open(h);
  const box = () => page.evaluate((h) => { const t = document.querySelector(h).shadowRoot.querySelector(".card:is(.composer, .asking) textarea"); return t && t.value; }, h);
  await askLine(1, null);
  await page.keyboard.type("why does it bend");
  await page.keyboard.press("Escape");
  await wait(300);
  const shut = (await box()) === null;
  await askLine(2, null);
  const other = await box();
  await page.keyboard.press("Escape");
  await wait(300);
  await askLine(1, null);
  const back = await box();
  await page.keyboard.type(" there?");
  ok(shut && other === "" && back === "why does it bend" && (await box()) === "why does it bend there?", `${name}: Escape closes the question box; the same line again brings your words back, another line doesn't`, { shut, other, back });
  await page.keyboard.press("Enter");
  const q = await next();
  if (q) q.done("The wall holds it.");
  await until2((l) => !l.busy);
  await askLine(1, null);
  ok(has(q, "why does it bend there?") && !(await box()), `${name}: ...once asked, they don't come back`, await box());
  await page.keyboard.type("and here");
  await S(".card:is(.composer, .asking) [aria-label=Close]").click();
  await wait(300);
  const gone = (await box()) === null;
  await askLine(1, null);
  ok(gone && (await box()) === "and here", `${name}: ...and the same with its X`, { gone, box: await box() });
}
// ---------- a small window ----------
// You make the window small while you're in a note: it's still there.
for (const h of ["margin-notes", "margin-page"]) {
  const { name, lines } = where[h];
  await open(h);
  await page.evaluate((s) => [...document.querySelectorAll(s)].filter((p) => p.innerText.length > 40).at(-2).scrollIntoView({ block: "center" }), lines);
  await wait(400);
  const at = await page.evaluate((s) => { const b = [...document.querySelectorAll(s)].filter((p) => p.innerText.length > 40).at(-2).getBoundingClientRect(); return { x: b.left + 60, y: b.top + 12 }; }, lines);
  await page.mouse.dblclick(at.x, at.y);
  await wait(300);
  await page.keyboard.type("why");
  await page.keyboard.press("Enter");
  const q = await next();
  if (q) q.done("The wall holds it. ".repeat(6));
  await until2((l) => !l.busy);
  const note = () => page.evaluate((h) => { const b = document.querySelector(h).shadowRoot.querySelector(".card:not(.stand)").getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), high: innerHeight }; }, h);
  const size = page.viewportSize();
  await page.setViewportSize({ width: 640, height: 450 });
  await wait(700);
  const small = await note();
  ok(small.top >= 0 && small.bottom <= small.high, `${name}: you make the window small: the note you're in is still there, all of it`, small);
  await page.setViewportSize(size);
  await wait(500);
}
// ---------- a formula in your question ----------
// It looks like one, in the note's title and in the question itself; the rest stays as you typed it.
for (const h of ["margin-notes", "margin-page"]) {
  const { name } = where[h];
  await open(h);
  await askLine(1, "why is $x^2$ never negative, for 5$?");
  const q = await next();
  const title = await page.evaluate((h) => document.querySelector(h).shadowRoot.querySelector(".card.busy .title").textContent.trim(), h);
  if (q) q.done("A square has no sign.");
  await until2((l) => !l.busy);
  await page.keyboard.type("and $\\frac{a}{b}$ or a_b?");
  await page.keyboard.press("Enter");
  const q2 = await next();
  if (q2) q2.done("It can be.");
  await until2((l) => !l.busy);
  const l = await page.evaluate((h) => {
    const c = [...document.querySelector(h).shadowRoot.querySelectorAll(".card")].find((c) => /sign/.test(c.textContent));
    const q = [...c.querySelectorAll(".turns > .q")].pop();
    return { drawn: q.querySelectorAll(".katex .mfrac").length, rest: / or a_b\?$/.test(q.textContent), raw: /\$/.test(q.textContent) };
  }, h);
  ok(/^why is x² never negative, for 5\$\?$/i.test(title) && l.drawn === 1 && l.rest && !l.raw, `${name}: a formula in your question looks like one`, { title, ...l });
  ok(has(q2, "$\\frac{a}{b}$ or a_b?"), `${name}: ...and goes to the AI as you typed it`);
}
ok(!errors.length, "no errors on any page", errors);

await ctx.close();
server.close();
for (const d of [ext, tmp]) fs.rmSync(d, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
