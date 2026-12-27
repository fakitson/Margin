// Nothing jumps, from the double-click to the end of the answer and on to the next line (mocked,
// offline). What's around a note stays put while you type and wait, the note grows line by line as
// its answer arrives, the text makes room in one smooth move, and no scrollbar flashes by.
// In a chat with room beside it, in a narrow one (notes right under their line), and on a website.
// Every place in here is one that was painted: they're noted after each frame.
// Run: node test/e2e-smooth.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "..");
// (a copy of Margin with "every website" already allowed: a test can't click the browser's own prompt)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-smooth-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-smooth-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const BRIEF = "Because the two ends are held still, the slope there has to be zero. That's why the first constant drops out when you integrate, and the second one follows from the deflection being zero at the wall.";
const LONG = Array.from({ length: 16 }, (_, i) => `- Step ${i + 1}: the moment falls off in a straight line towards the free end, so the slope changes less and less.`).join("\n");
let how = "stream"; // how the next answers come: "stream" (a few words at a time), "once" (all of it together) or "long"
const calls = []; // what Margin asks claude.ai, and when
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  if (p.startsWith("/api/")) calls.push({ t: Date.now(), what: p === "/api/organizations" ? "account" : req.method === "GET" && /chat_conversations\/./.test(p) ? "chat" : "other" });
  const json = (obj) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (p.startsWith("/__mock/")) {
    const f = path.join(src, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (!p.startsWith("/api/")) return res.writeHead(200, { "content-type": "text/html" }), res.end(fs.readFileSync(path.join(here, (req.headers.host || "").startsWith("claude.ai") ? "mock-claude.html" : "mock-wiki.html")));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (req.method === "POST" && p.endsWith("/chat_conversations")) return json({ uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name });
    if (!p.endsWith("/completion")) return json({});
    const text = `${how === "long" ? LONG : BRIEF}\n\nSubject: Mechanics\nNote title: Why the constants are zero`;
    const parts = how === "once" ? [text] : text.match(how === "long" ? /[\s\S]{1,40}/g : /[\s\S]{1,16}/g);
    await pause(700);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(event("message_start", { message: { uuid: `a-${Date.now()}`, model: "claude-haiku-5-5" } }));
    for (const t of parts) {
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } }));
      await pause(40);
    }
    res.end(event("message_stop", {}));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-smooth-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  ignoreDefaultArgs: ["--hide-scrollbars"], // (real ones, that take room: as on Windows, or on a Mac with a mouse)
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP * ~NOTFOUND`],
});
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${c || extra === undefined ? "" : ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})`}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await pause(1000);
await sw.evaluate(() => chrome.storage.local.set({ web: true, pageEngine: "claude", welcomed: true, onboarded: true }));
for (let i = 0; i < 40 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await pause(100);

// ---------- a chat's first question ----------
// Before it can go out, Margin needs your account and the chat's text. It has them by the time you
// press Enter, also when you do that right after the double-click: the account is looked up when the
// chat opens, the chat is read as soon as you point at a line.
{
  const page = await ctx.newPage();
  let best = { account: null, chat: Infinity };
  for (let i = 0; i < 3 && best.chat > 200; i++) {
    calls.length = 0;
    await page.goto("https://claude.ai/chat/11111111-2222-4333-8444-555555555555");
    await page.bringToFront();
    await pause(2500);
    const account = calls.some((c) => c.what === "account");
    const b = await page.locator(".font-claude-response p").nth(1).boundingBox();
    await page.mouse.move(900, 4);
    const at = Date.now();
    await page.mouse.move(b.x + 60, b.y + 10, { steps: 4 });
    await pause(900);
    const chat = (calls.find((c) => c.what === "chat") || { t: Infinity }).t - at;
    if (chat < best.chat || !i) best = { account, chat };
  }
  ok(best.account, "a chat's first question: your account is looked up before you point at anything");
  ok(best.chat < 260, `...and the chat is read as soon as you point at a line (${best.chat} ms)`);
  await page.close();
}

// ---------- one page, and what was painted on it ----------
const errors = [];
async function open({ web, width, chat = "11111111" }) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width, height: 940 });
  await page.goto(web ? "https://wiki.example/wiki/Tide_pool" : `https://claude.ai/chat/${chat}-2222-4333-8444-555555555555`);
  await page.waitForFunction((h) => !!document.querySelector(h), web ? "margin-page" : "margin-notes", { timeout: 10000 });
  await page.waitForTimeout(700);
  await page.bringToFront();
  await page.evaluate(
    ([HOST, watch]) => {
      const root = document.querySelector(HOST).shadowRoot;
      const ids = new WeakMap();
      let n = 0;
      const name = (c) => (ids.has(c) || ids.set(c, `n${++n}`), ids.get(c));
      const text = watch.map((s) => (s.nth ? document.querySelectorAll(s.css)[s.nth] : document.querySelector(s.css)));
      const seen = (window.__seen = { frames: [] });
      const after = new MessageChannel(); // (its message comes in once the frame is painted)
      after.port1.onmessage = () => {
        const cards = [...root.querySelectorAll(".card")]
          .filter((c) => c.style.display !== "none" && getComputedStyle(c).visibility !== "hidden")
          .map((c) => {
            const r = c.getBoundingClientRect();
            const b = c.querySelector(".body");
            const t = c.querySelector(".turns");
            return {
              id: name(c),
              asking: c.matches(".composer, .asking"),
              busy: c.classList.contains("busy"),
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
              bar: b && b.clientWidth ? b.offsetWidth - b.clientWidth : 0,
              wide: t ? t.getBoundingClientRect().width : 0,
              inside: !!b && b.getClientRects().length > 0, // (more than its title is there)
              left2: b ? b.scrollHeight - b.clientHeight - b.scrollTop : 0,
              asked: ((q) => (q && b ? { at: q.getBoundingClientRect().top - b.getBoundingClientRect().top } : null))([...c.querySelectorAll(".turns > .q")].pop()), // (your last question, below the top of the text you see)
              read: b ? b.scrollTop : 0,
            };
          });
        seen.frames.push({ t: document.timeline.currentTime, at: performance.now(), cards, text: text.map((e) => (e ? e.getBoundingClientRect().top : 0)) });
      };
      const tick = () => (after.port2.postMessage(0), requestAnimationFrame(tick));
      requestAnimationFrame(tick);
      addEventListener("mousedown", (e) => e.detail === 2 && (seen.second = e.timeStamp), true); // (when the mouse went down, not when the page heard of it)
    },
    [web ? "margin-page" : "margin-notes", web ? [] : [0, 1, 2, 3, 4, 5].map((nth) => ({ css: ".font-claude-response p", nth }))]
  );
  const S = (sel) => page.locator(web ? "margin-page" : "margin-notes").locator(sel);
  // what's painted while `act` runs
  const film = async (act, ms = 0) => {
    await page.evaluate(() => new Promise((r) => ((window.__seen.frames = []), requestAnimationFrame(() => setTimeout(r, 20))))); // (it starts with a frame from before)
    await act();
    if (ms) await page.waitForTimeout(ms);
    return page.evaluate(() => window.__seen.frames);
  };
  const line = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    return { x: b.x + 60, y: b.y + 10 };
  };
  const dbl = async (sel) => {
    const { x, y } = await line(sel);
    await page.mouse.move(x, y, { steps: 4 });
    await page.waitForTimeout(200);
    await page.mouse.dblclick(x, y, { delay: 30 });
    await page.waitForTimeout(600);
  };
  const done = async () => {
    await page.waitForFunction((h) => [...document.querySelector(h).shadowRoot.querySelectorAll(".card:not(.composer):not(.asking)")].every((c) => !c.classList.contains("busy")), web ? "margin-page" : "margin-notes", { timeout: 20000 });
    await page.waitForTimeout(700);
  };
  const box = async () => (await S(".card.composer, .card.asking").count()) > 0;
  return { page, S, film, line, dbl, done, box };
}

// ---------- reading the film ----------
// The steps one thing takes from frame to frame. A frame that took long moves things further, so
// only frames at the usual pace are judged (a jump is there in any of them). A frame's time is the
// one the page had when its places were read: on a busy computer that can be the frame after.
const steps = (frames, of) => {
  const all = [];
  for (let i = 1; i < frames.length; i++) {
    const [a, b] = [of(frames[i - 1]), of(frames[i])];
    if (a == null || b == null) continue;
    all.push({ by: b - a, ms: frames[i].t - frames[i - 1].t });
  }
  return { most: Math.max(0, ...all.filter((s) => s.ms < 26).map((s) => Math.abs(s.by))), way: all.reduce((n, s) => n + s.by, 0), up: Math.min(0, ...all.map((s) => s.by)), any: Math.max(0, ...all.map((s) => Math.abs(s.by))) };
};
const r1 = (n) => Math.round(n * 10) / 10;
const card = (id) => (f) => f.cards.find((c) => c.id === id);
const topOf = (id) => (f) => (card(id)(f) || {}).top;
// A note that closes to its title: how high it was and is, and in how many frames it was an empty box.
const closing = (frames) => {
  const high = (c) => c.bottom - c.top;
  const way = (id) => steps(frames, (f) => (card(id)(f) ? high(card(id)(f)) : null)).way;
  const [{ id }] = [...frames[0].cards].sort((a, b) => way(a.id) - way(b.id));
  const all = frames.map(card(id)).filter(Boolean);
  const last = all[all.length - 1];
  const k = { from: r1(high(all[0])), to: r1(high(last)), empty: all.filter((c) => high(c) > 110 && !c.inside).length, left: last.inside };
  return { ...k, calm: k.from > 150 && k.to < 60 && !k.empty && !k.left };
};
const overlap = (frames) => {
  let most = 0;
  for (const { cards } of frames) for (const a of cards) for (const b of cards) if (a !== b && a.top <= b.top && a.left < b.right && b.left < a.right) most = Math.max(most, a.bottom - b.top);
  return most;
};

for (const { name, web, width, lower, upper, other } of [
  { name: "in a chat", web: false, width: 1680, lower: ".font-claude-response p >> nth=1", upper: ".font-claude-response p >> nth=0", other: ".font-claude-response p >> nth=3" },
  { name: "on a website", web: true, width: 1440, lower: "#second", upper: "#lead", other: "#life1" },
]) {
  const m = await open({ web, width });
  const { page, S, film, dbl, done } = m;
  how = "stream";
  // a note on the lower line, and then a question about the one above it
  await dbl(lower);
  await page.keyboard.type("Why?");
  await page.keyboard.press("Enter");
  await done();
  await dbl(upper);
  ok(await S(".chips button, .asking .more button").evaluateAll((bs) => bs.length > 1 && bs[0].offsetWidth > 0 && bs.filter((b) => b.offsetTop - bs[0].offsetTop < 10).every((b) => b.getBoundingClientRect().right <= b.parentElement.getBoundingClientRect().right + 1)), `${name}: no quick question is cut in half`);
  // (the box has come in and all is at rest: a slow computer takes longer)
  const lie = () => S(".card").evaluateAll((cs) => cs.map((c) => c.getBoundingClientRect().top).join());
  for (let was = null, n = 0; n < 20 && was !== (was = await lie()); n++) await page.waitForTimeout(150);
  const typing = await film(() => page.keyboard.type("Where is that from?", { delay: 30 }), 300);
  let box = typing[0].cards.find((c) => c.asking);
  const below = typing[0].cards.find((c) => !c.asking);
  ok(!!box && !!below && below.top > box.bottom && below.top - box.bottom < 60, `${name}: the question box is above another note`, typing[0].cards);
  ok(steps(typing, topOf(below.id)).any <= 1 && steps(typing, (f) => f.cards.find((c) => c.asking).bottom).any <= 1, `${name}: nothing moves while you type your question`, steps(typing, topOf(below.id)));
  // a longer one takes another line: you see all of it, and what's below makes room by just that
  const longer = await film(() => page.keyboard.type(" And who found it out?", { delay: 15 }), 300);
  const asks = longer.map((f) => f.cards.find((c) => c.asking));
  const room = steps(longer, topOf(below.id));
  box = asks[asks.length - 1];
  const more = box.bottom - asks[0].bottom;
  ok(more >= 19 && more <= 21 && asks.every((c) => c.top === box.top) && room.any <= 21 && !room.up && overlap(longer) <= 0, `${name}: a longer question gets the line it needs`, { more, room, overlap: overlap(longer) });

  const enter = await film(() => page.keyboard.press("Enter"), 450); // (the answer isn't on its way yet)
  const first = enter.find((f) => f.cards.some((c) => c.busy)).cards.find((c) => c.busy);
  const last = enter[enter.length - 1].cards.find((c) => c.busy);
  ok(Math.abs(first.top - box.top) <= 1 && Math.abs(first.bottom - box.bottom) <= 1 && Math.abs(last.bottom - box.bottom) <= 1, `${name}: on Enter the question box becomes the note, the same place and size`, { box, first, last });
  ok(steps(enter, topOf(below.id)).any <= 1, `${name}: ...so nothing below it moves while you wait`, steps(enter, topOf(below.id)));

  const stream = await film(done);
  const s = steps(stream, topOf(below.id));
  const note = stream[stream.length - 1].cards.find((c) => c.id === last.id);
  ok(s.way > 30 && s.most <= 24, `${name}: as the answer arrives the note grows smoothly, line by line, and its suggestions open the same way (the one below moves ${Math.round(s.way)} px, at most ${r1(s.most)} at a time)`, s);
  ok(s.up >= -2, `${name}: ...and the one below only ever makes room, it never comes back up`, s);
  ok(overlap([...typing, ...enter, ...stream]) <= 1, `${name}: no note covers another one on the way`, r1(overlap([...typing, ...enter, ...stream])));
  const widths = new Set(stream.map((f) => card(last.id)(f)).filter((c) => c && c.wide).map((c) => Math.round(c.wide)));
  ok(stream.every((f) => f.cards.every((c) => !c.bar)) && widths.size === 1, `${name}: no scrollbar flashes by, and the text keeps its width`, { bars: stream.filter((f) => f.cards.some((c) => c.bar)).length, widths: [...widths] });
  ok(note.bottom - note.top < 340 && (await S(".card.focus .more button, .card.on .more button").first().isVisible()), `${name}: the answer is there, whole, with its suggestions`, note);

  // the answer comes in one piece
  how = "once";
  await dbl(other);
  await page.keyboard.press("Enter");
  const id = (await film(async () => {}, 300)).pop().cards.find((c) => c.busy).id;
  const once = await film(done);
  const b = steps(once, (f) => (card(id)(f) ? card(id)(f).bottom - card(id)(f).top : null));
  ok(b.way > 30 && b.most <= b.way * 0.45, `${name}: an answer that comes all at once opens in one smooth move (${Math.round(b.way)} px, at most ${r1(b.most)} at a time)`, b);

  // folded and opened again: the same
  await page.mouse.move(20, 500);
  await page.waitForTimeout(400);
  const title = S(".card.focus .title, .card.on .title").first();
  await title.hover();
  await page.waitForTimeout(400);
  const shut = closing(await film(() => title.click(), 700));
  ok(shut.calm, `${name}: a note you close keeps its text until it has closed over it`, shut);
  const back = await film(() => title.click(), 700);
  ok(back.every((f) => f.cards.every((c) => !c.bar)), `${name}: opening a folded note: no scrollbar while it opens`, back.filter((f) => f.cards.some((c) => c.bar)).length);

  // a long one scrolls inside its note: you read it from its start, or stay where you scroll to
  how = "long";
  const field = S(".card.focus .foot textarea, .card.on .foot textarea").first();
  await field.click();
  await page.keyboard.type("All of it, please");
  const long = await film(async () => {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    await done();
  });
  const busy = long.map((f) => f.cards.find((c) => c.busy)).filter(Boolean);
  const wide = new Set(busy.filter((c) => c.wide).map((c) => Math.round(c.wide)));
  ok(busy.some((c) => c.bar) && wide.size === 1, `${name}: a long answer gets a scrollbar beside its text, which doesn't wrap anew`, { bar: busy.some((c) => c.bar), widths: [...wide] });
  const read = busy.filter((c) => c.bar && c.asked && c.left2 > 60); // (as high as it gets, with more below)
  ok(read.length > 10 && read.every((c) => Math.abs(c.asked.at) < 12), `${name}: your question stays at the top while its answer fills in below, so you read from the start`, [read.length, read.map((c) => Math.round(c.asked.at)).filter((v) => Math.abs(v) >= 12).slice(0, 20)]);

  // the cursor is back in the note's empty field after a follow-up: the next line is still a double-click away
  await dbl(upper);
  ok(await m.box(), `${name}: after a follow-up you typed, a double-click on another line asks about it at once`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // with less motion everything is simply in its place
  how = "stream";
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dbl(upper);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  const grows = await page.evaluate((h) => [...document.querySelector(h).shadowRoot.querySelectorAll(".card")].flatMap((c) => [...c.getAnimations().filter((a) => !a.animationName), ...c.getAnimations({ subtree: true }).filter((a) => a.animationName === "breathe")]).length, web ? "margin-page" : "margin-notes");
  await done();
  ok(grows === 0 && overlap(await film(async () => {}, 100)) <= 1, `${name}: with "reduce motion" on, notes don't glide and nothing blinks, and each has its place`, grows);
  await page.close();

  // you come back another day (a website's notes are folded then): the first press on a title is as smooth as any
  const later = await open({ web, width });
  const heading = later.S(".card .title").first();
  await heading.hover();
  await later.page.waitForTimeout(600);
  const folds = await later.film(() => heading.click(), 700);
  const z = folds[0].cards.map((c) => steps(folds, (f) => (card(c.id)(f) ? card(c.id)(f).bottom - card(c.id)(f).top : null))).sort((a, b) => Math.abs(b.way) - Math.abs(a.way))[0];
  ok(z && Math.abs(z.way) > 60 && z.most <= Math.abs(z.way) * 0.45, `${name}: when you come back later, ${web ? "opening" : "folding"} a note is smooth the first time too`, z);
  await later.page.close();
}

// ---------- a narrow chat: notes right under their line ----------
for (const width of [900]) {
  const m = await open({ web: false, width, chat: "22222222" }); // (a chat without notes)
  const { page, S, film, dbl, line, done, box } = m;
  how = "stream";
  const P = (i) => `.font-claude-response p >> nth=${i}`;
  const chat = (top) =>
    page.evaluate((top) => {
      const s = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || document.scrollingElement;
      if (top != null) s.scrollTop = top;
      return s.scrollTop;
    }, top);
  // two presses by hand, on a spot of the window
  const press = async ({ x, y }, twice) => {
    await page.mouse.move(x, y, { steps: 3 });
    await page.waitForTimeout(250);
    return film(async () => {
      for (const clickCount of twice ? [1, 2] : [1]) {
        await page.mouse.down({ clickCount });
        await page.waitForTimeout(40);
        await page.mouse.up({ clickCount });
        if (twice && clickCount === 1) await page.waitForTimeout(130);
      }
    }, 900);
  };
  const boxUnder = (i) =>
    page.evaluate((i) => {
      const c = document.querySelector("margin-notes").shadowRoot.querySelector(".card.composer");
      const p = document.querySelectorAll(".font-claude-response p")[i];
      const bar = document.querySelector(".ProseMirror").getBoundingClientRect();
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { gap: Math.round(r.top - p.getBoundingClientRect().bottom), inView: r.top > 0 && r.bottom <= bar.top };
    }, i);

  const start = (await film(async () => {}, 100)).pop().text;
  const opens = await film(() => dbl(P(0)));
  const o = steps(opens, (f) => f.text[1]);
  ok(o.way > 100 && o.most <= o.way * 0.45, `narrow: the text moves aside for the question box in one smooth move (${Math.round(o.way)} px, at most ${r1(o.most)} at a time)`, o);
  const closes = await film(() => page.keyboard.press("Escape"), 500);
  const c = steps(closes, (f) => f.text[1]);
  const end = closes[closes.length - 1].text;
  ok(c.way < -100 && c.most <= -c.way * 0.45 && end.every((y, i) => Math.abs(y - start[i]) <= 1), `narrow: ...and closes up again the same way, to where it was`, { ...c, start, end });

  // you change your mind: a double-click on a line further down, while the first box is still open and empty
  for (const [what, top, a, b] of [["at the top of the chat", 0, 0, 2], ["further down in the chat", 400, 2, 3], ["at the end of the chat", 9999, 3, 5]]) {
    await chat(top);
    await page.waitForTimeout(300);
    await dbl(P(a));
    const frames = await press(await line(P(b)), true);
    const second = await page.evaluate(() => window.__seen.second);
    const between = frames.filter((f) => f.at <= second);
    const still = between.length > 5 ? steps(between, (f) => f.text[b]).any : "no frames";
    const under = await boxUnder(b);
    ok(under && under.gap >= 0 && under.gap < 30 && still <= 1, `narrow, ${what}: with an empty question box open, a double-click on another line opens its box (the line stays under your mouse between the two presses)`, { under, still });
    ok(under && under.inView, `narrow, ${what}: ...where you can see it`, under);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  }

  // from the question to the end of its answer
  await chat(0);
  await page.waitForTimeout(300);
  await dbl(P(0));
  await page.keyboard.type("Why?");
  const answer = await film(async () => {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    await done();
  });
  const t = steps(answer, (f) => f.text[1]);
  ok(t.way > 40 && t.most <= 18 && t.up >= -2, `narrow: as the answer arrives the text below makes room line by line (${Math.round(t.way)} px, at most ${r1(t.most)} at a time)`, t);
  ok(answer.every((f) => f.cards.every((x) => !x.bar)), "narrow: no scrollbar flashes by");
  // deleting it closes the text up again, smoothly
  await S(".card").first().hover();
  const gone = await film(() => S('.card [data-act="del"]').first().click(), 700);
  const g = steps(gone, (f) => f.text[1]);
  ok(g.way < -100 && g.most <= -g.way * 0.45 && Math.abs(gone[gone.length - 1].text[1] - start[1]) <= 1, `narrow: deleting a note closes the text up the same way`, { ...g, start: start[1], end: gone[gone.length - 1].text[1] });
  const again = await film(() => S(".toast-act").first().click(), 700);
  const u = steps(again, (f) => f.text[1]);
  ok(u.way > 100 && u.most <= u.way * 0.45, "narrow: ...and *Undo* makes room for it again, as smoothly", u);
  const shut = await film(() => S(".card .title").first().click(), 700);
  const v = steps(shut, (f) => f.text[1]);
  ok(closing(shut).calm && v.way < -60 && v.most <= -v.way * 0.45, "narrow: closing it to its title: its text stays until it's closed, and the text below comes up smoothly", { ...closing(shut), ...v });
  await film(() => S(".card .title").first().click(), 700);
  const hid = await film(() => S('.card [data-act="min"]').first().click(), 700);
  const h = steps(hid, (f) => f.text[1]);
  ok(h.way < -100 && h.most <= -h.way * 0.45, "narrow: so does hiding it", h);
  ok((await box()) === false, "narrow: and nothing is left open");
  await page.close();
}

// ---------- a laptop: a note still has its place beside its line ----------
// (In 1.3.0 a chat needed 284 px of room for that, a website 236: with the sidebar open, a note in a
// chat went under its line on many laptop screens.)
{
  const { page, S, dbl, done } = await open({ web: false, width: 1440, chat: "33333333" });
  how = "stream";
  const first = '.font-claude-response p:has-text("Cut the beam")';
  const tall = '.font-claude-response p:has-text("So the tip moves down")'; // (its formula reaches into the row below)
  // where a line, its note and what joins them are
  const look = (sel, title) =>
    page.evaluate(
      ([sel, title]) => {
        const root = document.querySelector("margin-notes").shadowRoot;
        const line = [...document.querySelectorAll(".font-claude-response p")].find((p) => p.textContent.includes(sel));
        const c = [...root.querySelectorAll(".card")].find((c) => (title ? c.textContent.includes(title) : c.matches(".composer")));
        const rows = (e) => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter((r) => r.width > 1); };
        const mid = (r) => r.top + r.height / 2;
        const r = c.getBoundingClientRect();
        const t = c.querySelector(".title");
        const copy = c.querySelector('[data-act="copy"]');
        const more = c.querySelector("[data-more]");
        const chat = [...document.querySelectorAll(".font-claude-response p, [data-margin-user]")].reduce((m, e) => Math.max(m, e.getBoundingClientRect().right), 0);
        const s = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY));
        return {
          under: c.classList.contains("inline"),
          gap: Math.round(r.left - chat),
          wide: Math.round(r.width),
          free: Math.round(s.getBoundingClientRect().left + s.clientWidth - r.right), // (what's left before the chat's own scrollbar)
          level: t ? Math.round(mid(rows(t)[0]) - mid(rows(line)[0])) : null,
          bend: [...root.querySelectorAll("svg.wires path.w")].map((p) => p.getAttribute("d").match(/-?[\d.]+/g).map(Number)).map((n) => Math.abs(n[1] - n[n.length - 1])),
          copy: copy && more ? Math.round(mid(copy.getBoundingClientRect()) - mid(more.getBoundingClientRect())) : null,
        };
      },
      [sel, title]
    );
  await dbl(first);
  const box = await look("Cut the beam");
  ok(!box.under && box.gap >= 20 && box.free > 0 && box.wide >= 208, `laptop (1440 px): the question box opens beside its line, not over the text (${box.wide} px wide)`, box);
  await page.keyboard.type("Why?");
  await page.keyboard.press("Enter");
  await done();
  const note = await look("Cut the beam", "Why the constants");
  ok(!note.under && note.gap === box.gap && note.wide === box.wide, "laptop: ...and so is its answer", note);
  ok(Math.abs(note.level) <= 3 && note.bend.length === 1 && note.bend[0] <= 1, "laptop: the note's title is level with its line, and what joins them runs straight", note);

  // the smallest window with room for it, and one a little smaller
  await page.setViewportSize({ width: 1373, height: 940 });
  await page.waitForTimeout(700);
  await S(".card .title").first().hover({ position: { x: 16, y: 10 } });
  await page.waitForTimeout(500);
  const slim = await look("Cut the beam", "Why the constants");
  ok(!slim.under && slim.wide === 208 && slim.gap >= 20 && slim.free > 0, "a smaller laptop (1373 px): still beside it, in a slimmer note", slim);
  ok(Math.abs(slim.copy) <= 4, "...with its copy button in the row of its suggestions, not on a row of its own", slim);
  await page.setViewportSize({ width: 1340, height: 940 });
  await page.waitForTimeout(700);
  const low = await look("Cut the beam", "Why the constants");
  ok(low.under && low.wide > 500, "with no room for that, it goes under its line, as wide as the text", low);

  // the marks of a line's rows stay apart, also where a tall formula reaches into the next row
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.waitForTimeout(500);
  await page.locator(tall).scrollIntoViewIfNeeded();
  await dbl(tall);
  const marks = await page.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg.wires g:last-of-type rect.t, svg.wires rect.t")].map((e) => ({ y: +e.getAttribute("y"), h: +e.getAttribute("height"), x: +e.getAttribute("x") })).filter((r, i, all) => all.findIndex((q) => q.y === r.y && q.x === r.x) === i).sort((a, b) => a.y - b.y));
  const over = Math.max(...marks.slice(1).map((r, i) => marks[i].y + marks[i].h - r.y));
  ok(marks.length >= 2 && over <= 0.6, "the marks of a line's rows don't run into each other, tall formula or not", { marks, over });
  await page.close();
}

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(" | ")})`);
await ctx.close();
server.close();
console.log(process.exitCode ? "some checks FAILED" : "all checks passed");
