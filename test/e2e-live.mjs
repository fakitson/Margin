// The chats as they are now (mocked, offline): only the messages near the screen are in the page. The others go
// while you scroll, and come back as new elements (test/mock-live.html). On Claude, ChatGPT and Gemini:
//  - what you're typing stays, in the question box and in a note's own field: the site draws the answer anew, you
//    scroll away, look at another chat, turn Margin off and on. One box, beside its own line or beside none
//  - Enter asks about that line, also while it isn't in the page
//  - notes all over the chat, old ones and new ones: each beside its own line or beside none, never at another
//    answer's that says the same; a click in the list brings it
// Run: node test/e2e-live.mjs [claude] [chatgpt] [gemini]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = process.env.MARGIN_EXT || path.join(here, ".."); // MARGIN_EXT: test another build of the extension
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const CHAT = {
  claude: ["https://claude.ai/chat/11111111-2222-4333-8444-555555555555", "https://claude.ai/chat/99999999-2222-4333-8444-555555555555", "margin:claude:11111111-2222-4333-8444-555555555555"],
  chatgpt: ["https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890", "https://chatgpt.com/c/99999999-3456-7890-abcd-ef1234567890", "margin:chatgpt:abcdef12-3456-7890-abcd-ef1234567890"],
  gemini: ["https://gemini.google.com/app/abcdef1234567890", "https://gemini.google.com/app/9999991234567890", "margin:gemini:abcdef1234567890"],
};
const sse = (text) => {
  const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const bits = text.match(/[\s\S]{1,18}/g).map((t) => event("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } }));
  return event("message_start", { message: { uuid: `a-${Date.now()}-${Math.random()}`, model: "claude-sonnet-5-5" } }) + bits.join("") + event("message_stop", {});
};

// ---------- one site: a browser with Margin, on a long chat ----------
async function open(site, live = {}) {
  const [HOME, OTHER, KEY] = CHAT[site];
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-live-")), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 860 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  const asked = []; // what claude.ai was asked
  const own = { copy: null }; // the site's own copy of the chat, once a check says it has one: [{ q, a }]
  await ctx.route(/^https:\/\/(claude\.ai|chatgpt\.com|gemini\.google\.com)\//, async (route) => {
    const req = route.request();
    const { pathname: p, hostname } = new URL(req.url());
    if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(here, "../vendor/katex", path.basename(p)) });
    if (own.copy && req.method() === "GET" && /^\/(api|backend-api)\//.test(p)) {
      const said = own.copy.flatMap(({ q, a }, i) => [[`t${i}-u`, "user", q], [`t${i}-a`, "assistant", a]]);
      if (/\/chat_conversations\/[\w-]+$/.test(p)) return route.fulfill({ json: { uuid: "c", name: "", current_leaf_message_uuid: said.at(-1)[0], chat_messages: said.map(([uuid, role, text], i) => ({ uuid, index: i, sender: role === "user" ? "human" : role, parent_message_uuid: i ? said[i - 1][0] : "root", content: [{ type: "text", text }] })) } });
      if (p === "/api/auth/session") return route.fulfill({ json: { accessToken: "key" } });
      if (/^\/backend-api\/conversations\/[\w-]+$/.test(p)) return route.fulfill({ json: { messages: said.map(([id, role, text]) => ({ id, author: { role }, content: { content_type: "text", parts: [text] } })), page_info: { has_previous_page: false } } });
    }
    if (hostname === "claude.ai" && p.startsWith("/api/")) {
      if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
      if (/\/chat_conversations$/.test(p) && req.method() === "POST") return route.fulfill({ json: { uuid: req.postDataJSON().uuid, name: "", is_temporary: true } });
      if (!/\/completion$/.test(p)) return route.fulfill({ json: {} });
      asked.push(req.postDataJSON());
      return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse("It follows from the step before it.\n\nNote title: The step before") });
    }
    // (a tab Margin opens itself, to ask in: a site as it was, that answers)
    const page = /^\/(chat|c|app)\/[\w-]{8,}/.test(p) ? "mock-live.html" : { "claude.ai": "mock-claude.html", "chatgpt.com": "mock-chatgpt.html", "gemini.google.com": "mock-gemini.html" }[hostname];
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, page), "utf8") });
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, helperExplained: true, dblUses: 9 }));
  await pause(700);
  const page = ctx.pages()[0] || (await ctx.newPage());
  for (const p of ctx.pages()) if (p !== page && p.url().includes("popup.html")) await p.close();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.stack || e).slice(0, 400)));
  await page.addInitScript(`window.__live = ${JSON.stringify(live)};`);
  const start = async () => {
    await page.goto(HOME);
    await page.waitForSelector("margin-notes", { state: "attached" });
    await page.waitForFunction(() => window.live && live.ready, null, { timeout: 20000 });
    await pause(500);
  };
  await start();
  const until = async (test, ms = 5000) => {
    for (const end = Date.now() + ms; ; await pause(40)) {
      const v = await test();
      if (v || Date.now() > end) return v;
    }
  };
  const ok = (c, m, x) => {
    console.log(`${c ? "PASS" : "FAIL"}  ${site}: ${m}${c || x === undefined ? "" : `  -> ${JSON.stringify(x).slice(0, 700)}`}`);
    if (!c) process.exitCode = 1;
  };
  // What you see around the line with these words in answer i: the question box, the note about it (words in it), and what's tinted
  const look = (i, words, note) =>
    page.evaluate(
      ({ i, words, note }) => {
        const root = document.querySelector("margin-notes").shadowRoot;
        const LINE = "p, li, h3, tr, pre, .katex-display, .cm-line";
        const answer = live.answer(i);
        const line = answer && [...answer.querySelectorAll(LINE)].filter((e) => e.textContent.includes(words) && ![...e.querySelectorAll(LINE)].some((x) => x.textContent.includes(words)))[0];
        const at = line && line.getBoundingClientRect();
        const box = (e) => e.getBoundingClientRect();
        const shown = (c) => c.checkVisibility() && box(c).height > 0 && box(c).bottom > 0 && box(c).top < innerHeight;
        const beside = (c) => !!at && shown(c) && Math.abs(box(c).top - (at.top + Math.min(at.height, 26) / 2 - 24)) < 14;
        const asking = [...root.querySelectorAll(".card.composer")];
        const cards = [...root.querySelectorAll(".card[data-id]")].filter((c) => c.querySelector(".turns"));
        const mine = note && cards.find((c) => c.textContent.includes(note));
        const tints = [...root.querySelectorAll("svg g.mk")].filter((g) => box(g).height && box(g).bottom > 0 && box(g).top < innerHeight);
        return {
          line: !!line,
          inSight: !!at && at.top > 60 && at.bottom < innerHeight - 130,
          boxes: asking.length,
          ...(asking[0] ? { text: asking[0].querySelector("textarea").value, seen: shown(asking[0]), typing: root.activeElement === asking[0].querySelector("textarea"), beside: beside(asking[0]), gap: at && Math.round(box(asking[0]).top - at.bottom), quote: asking[0].querySelector(".quote").textContent } : {}),
          notes: cards.filter(shown).length,
          ...(mine ? { note: { shown: shown(mine), beside: beside(mine), answer: [...mine.querySelectorAll(".turns > .a")].map((a) => a.textContent.trim()).at(-1), field: mine.querySelector(".foot textarea").value } } : {}),
          tints: tints.length,
          tinted: !!at && tints.some((g) => box(g).top < at.bottom && box(g).bottom > at.top),
        };
      },
      { i, words, note }
    );
  const go = (i, words) => page.evaluate(({ i, words }) => live.go(i, words), { i, words });
  const inPage = (i) => page.evaluate((i) => live.here().includes(i), i);
  // the middle of the first word or two of that line
  const spot = (i, words) =>
    page.evaluate(
      ({ i, words }) => {
        const w = document.createTreeWalker(live.answer(i), NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          if (!n.data.includes(words)) continue;
          const r = document.createRange();
          r.setStart(n, n.data.indexOf(words));
          r.setEnd(n, n.data.indexOf(words) + words.length);
          const b = r.getClientRects()[0];
          return { x: b.left + Math.min(30, b.width / 2), y: b.top + b.height / 2 };
        }
        return null;
      },
      { i, words }
    );
  const dbl = async (i, words) => {
    const p = await spot(i, words);
    await page.mouse.move(p.x - 6, p.y, { steps: 2 });
    await page.mouse.dblclick(p.x, p.y);
  };
  const chat = await page.evaluate(() => live.chat.map(({ q, a, did }) => ({ q, a, did })));
  // The lines with a note's tint that you see ("7: So in case 8 the…": answer 7's), and the notes you see
  const tinted = () =>
    page.evaluate(() => {
      const root = document.querySelector("margin-notes").shadowRoot;
      const box = (e) => e.getBoundingClientRect();
      const inView = (r) => r.height > 0 && r.bottom > 0 && r.top < innerHeight - 90;
      const tints = [...root.querySelectorAll("svg g.mk")].map(box).filter(inView);
      const lines = [];
      for (const i of live.here())
        for (const e of live.answer(i).querySelectorAll("p, li, h3, tr, pre, .box, .katex-display")) {
          const r = box(e);
          const on = tints.some((t) => t.top + t.height / 2 > r.top && t.top + t.height / 2 < r.bottom);
          if (on && ![...e.querySelectorAll("p, li, tr, pre")].some((x) => tints.some((t) => t.top + t.height / 2 > box(x).top && t.top + t.height / 2 < box(x).bottom))) lines.push(`${i}: ${e.textContent}`);
        }
      return { lines, notes: [...root.querySelectorAll(".card[data-id]")].filter((c) => c.checkVisibility() && inView(box(c))).map((c) => c.dataset.id) };
    });
  return {
    site, ctx, page, asked, own, chat, errors, until, ok, look, go, inPage, spot, dbl, start, tinted,
    // the chat opened anew, with these notes in it (live: other options for the stand-in)
    anew: async (notes, live) => {
      await page.goto("about:blank");
      await sw.evaluate(([k, notes]) => chrome.storage.local.set({ [k]: { sideConvId: null, notes, chatTitle: "Beams and series", updated: Date.now() } }), [KEY, notes]);
      if (live) await page.addInitScript(`window.__live = ${JSON.stringify(live)};`);
      await start();
    },
    // …and again, with the notes that are in it, and all that was said since
    reopen: async (live = {}) => {
      const said = await page.evaluate(() => live.chat.map(({ q, a }) => ({ q, a })));
      await page.goto("about:blank");
      await page.addInitScript(`window.__live = ${JSON.stringify({ ...live, chat: said })};`);
      await start();
    },
    type: (t) => page.keyboard.type(t),
    press: (k) => page.keyboard.press(k),
    S: (sel) => page.locator("margin-notes").locator(sel),
    other: (list) => page.evaluate(([url, list]) => live.other(url, list), [OTHER, list]),
    back: () => page.evaluate(([url, list]) => live.other(url, list), [HOME, chat]),
    stored: () => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => (r[k] || {}).notes || []), KEY),
  };
}

const LAST = "Let me know if you'd like me to go through any step in more detail."; // (every answer ends with it)
// another chat, whose answers end like that too
const ELSEWHERE = Array.from({ length: 9 }, (_, i) => ({ q: `And the integral of number ${i + 1}?`, a: `Substitute once for integral ${i + 1}.\n\n${LAST}` }));

// ---------- what you're typing ----------
async function typing({ page, ok, until, look, go, inPage, dbl, type, press, S, other, back, stored, asked, site }) {
  const at = [33, LAST];
  const same = (l, text) => l.boxes === 1 && l.text === text;
  const placed = (l, text) => same(l, text) && l.beside && l.tinted && l.tints === 1;
  await go(...at);
  await dbl(...at);
  await until(async () => (await look(...at)).typing);
  await type("Which step is ");
  await page.evaluate(() => live.redraw(33));
  await pause(250);
  let l = await until(async () => placed(await look(...at), "Which step is ") && look(...at), 2500);
  ok(l && l.typing, "the site draws the answer anew while you type: your question is there, beside its line, and the cursor in it", l || (await look(...at)));
  if (!l) await dbl(...at), await until(async () => (await look(...at)).typing), await type("Which step is ");

  await go(18);
  ok(!(await inPage(33)), "(you scroll away: the answer isn't in the page any more)");
  await type("the ");
  await pause(400);
  l = await look(18, LAST);
  ok(same(l, "Which step is the ") && l.typing && !l.tints, "you scroll away while you type: it goes on, and no other line that says the same is taken for its line", l);
  await go(...at);
  l = await until(async () => placed(await look(...at), "Which step is the ") && look(...at), 2500);
  ok(!!l, "you scroll back: the question is beside its line again", l || (await look(...at)));

  const shifts = async () => (await press("Shift"), await press("Shift"));
  await shifts();
  ok(await until(async () => ((l = await look(...at)), !l.seen && !l.tints), 2000), "Shift twice (Margin off): the question box is out of sight", l);
  await shifts();
  l = await until(async () => placed(await look(...at), "Which step is the ") && look(...at), 2500);
  ok(l && l.typing, "Shift twice again (on): your question is there, with the cursor in it", l || (await look(...at)));

  await other(ELSEWHERE);
  await pause(900);
  l = await look(8, LAST);
  ok(l.line && !l.boxes && !l.tints, "another chat: no question box, no tint", l);
  await back();
  l = await until(async () => same(await look(...at), "Which step is the ") && look(...at), 2500);
  ok(l && l.seen, "back in the first chat: your question is there", l || (await look(...at)));
  await go(...at);
  l = await until(async () => placed(await look(...at), "Which step is the ") && look(...at), 2500);
  ok(!!l, "...and beside its line", l || (await look(...at)));

  // Enter while its line isn't in the page
  if ((await look(...at)).boxes) await S(".composer textarea").click();
  else await dbl(...at), await type("Which step is the ");
  await press("End");
  await type("hard one?");
  await go(18);
  await press("Enter");
  const n = await until(async () => (await stored())[0], 4000);
  ok(n && n.lineText === LAST && n.turns[0].q === "Which step is the hard one?", "Enter while the answer isn't in the page: it asks, about that line", n);
  if (site === "claude") {
    await until(() => asked.length);
    ok(asked.length === 1 && /As table 34 shows/.test(asked[0].prompt), "...and the AI is told where that line is", asked.map((b) => String(b.prompt).slice(-600)));
  }
  await pause(400);
  l = await look(18, LAST, "hard one");
  ok(!l.boxes && !l.notes && !l.tints, "...with nothing beside another line that says the same", l);
  await go(...at);
  const note = async (test, ms) => (await until(async () => ((l = await look(...at, "hard one")).note || {}).beside && test(l), ms)) && l;
  ok(await note((l) => l.tinted && l.tints === 1 && (site !== "claude" || /step before/.test(l.note.answer))), "you scroll back: the note stands beside its line", l);

  // a follow-up, half typed, in the note's own field
  await S(".card .foot textarea").click();
  await type("and if it's lon");
  await other(ELSEWHERE);
  await pause(700);
  await back();
  await go(...at);
  ok(await note((l) => l.note.field === "and if it's lon", 2500), "a follow-up you're typing is still in the note after a look at another chat", l);
  if (site !== "claude") return;

  // a small window: the box is in a gap under its line, as long as that's in the page
  await page.setViewportSize({ width: 900, height: 860 });
  const line = [24, "For part 25"];
  await go(...line);
  await dbl(...line);
  await type("which load ");
  await page.evaluate(() => live.redraw(24));
  const under = async () => ((l = await look(...line)), l.text === "which load " && l.typing && l.tinted && l.gap > 0 && l.gap < 30);
  ok(await until(under, 2500), "a small window: the site draws the answer anew, your question is there, under its line", l);
  await go(10);
  await type("is it?");
  await pause(300);
  l = await look(10, LAST);
  ok(l.text === "which load is it?" && l.typing && !l.seen && !l.tints, "...you scroll away: it's out of the way, and what you type goes on", l);
  await press("Escape");
}

// ---------- notes all over the chat ----------
// A note from before: it knows its line's words, and its answer's place among the ones in the page back then (all of them)
const before = (id, i, lineText, says = lineText) => ({ id, msgIndex: i, lineText, quote: lineText, turns: [{ q: `What of ${id}?`, a: `Because of ${id}.` }], title: `Note ${id}`, state: "open", mode: "dock", createdAt: 1e12 + i, says });
const BEFORE = [
  before("case", 7, "So in case 8 the length matters most by far."), // (case 38 says nearly the same)
  before("part", 6, "For part 7, take the beam with load $P_{7}$ at its free end.", "For part 7, take"),
  // these words are in more answers than one
  before("end", 13, LAST),
  before("step", 12, "Step 1"),
  before("row", 21, "Free end | 0 | largest", "Free end"),
  before("item", 5, "For even $n$ the two halves cancel.", "For even"),
];
const saved = (list) => list.map(({ says, ...n }) => n);
const its = (n) => (l) => l.startsWith(`${n.msgIndex}: `) && l.includes(n.says);

async function placing({ page, ok, until, look, go, S, stored, tinted, anew, own, chat, dbl, type, press, site }) {
  // (Gemini has no copy of its own to ask: while only one answer with such a line has been in the page, nobody can tell)
  const notes = BEFORE.filter((n) => site !== "gemini" || n.id !== "item");
  const told = notes.slice(0, 2);
  const list = async (id) => {
    if (!(await S(".mb-tray").isVisible())) await S(".mb-pill").click();
    await S(".mb-tray").waitFor(); // (it slides in)
    return S(`.mb-item[data-id="${id}"]`);
  };
  const status = async (id) => (await list(id)).locator(".mb-status").innerText();
  if (site !== "gemini") own.copy = chat;
  await page.setViewportSize({ width: 1440, height: 860 });
  await anew(saved(notes), site === "gemini" && { keep: 20 });
  const kept = saved(notes);

  // the list, a few seconds after the chat opened at its end
  await pause(3300);
  await list("case"); // (open from here on)
  let was = await Promise.all(told.map((n) => status(n.id)));
  ok(was.every((s) => !s), "notes further up, not in the page yet: the list says nothing alarming", was);
  // a click on one brings its line
  await (await list("case")).locator(".mb-main").click();
  let l;
  ok(await until(async () => ((l = await look(7, "So in case 8", "Because of case")), l.note && l.note.beside && l.tinted), 4000), "a click in the list on a note whose line isn't in the page goes to its line", { look: l, tinted: await tinted() });
  await press("Escape");

  // up through the whole chat
  await go(39);
  await pause(400);
  const wrong = new Set();
  const without = new Set();
  const seen = new Set();
  for (let n = 0, end = false; n < 300 && !end; n++) {
    const { lines, notes: cards } = await tinted();
    for (const x of lines) if (!notes.some((n) => its(n)(x))) wrong.add(x.slice(0, 60));
    for (const n of told) {
      // (only of a line that's on the screen: just above it, the foot of its note still shows. Both looks aren't of the same moment, and the page may still be drawing: then it gets a second)
      const right = async (now) => {
        const at = await look(n.msgIndex, n.says, `Because of ${n.id}`);
        if (at.tinted && now.notes.includes(n.id)) seen.add(n.id);
        else if (at.inSight && now.lines.some(its(n)) !== now.notes.includes(n.id)) return false;
        return true;
      };
      if (!(await right({ lines, notes: cards })) && !(await until(async () => right(await tinted()), 1000))) without.add(n.id);
    }
    end = await page.evaluate(() => {
      const y = live.sc.scrollTop;
      live.sc.scrollBy(0, -600);
      return live.sc.scrollTop === y && live.here()[0] === 0;
    });
    await pause(120);
  }
  ok(!wrong.size, "up through a long chat: no note stands beside another answer's line that says the same, or nearly", [...wrong]);
  ok(seen.size === told.length && !without.size, "...each one is beside its own line when that's in the page", { seen: [...seen], without: [...without] });

  // the ones nobody can tell
  await list("end");
  was = await Promise.all(notes.slice(2).map((n) => status(n.id)));
  ok(was.every((s) => /^which line\?$/i.test(s)), "a note whose words are in several answers: the list asks which line", was);
  await (await list("end")).locator(".mb-main").click();
  l = await until(async () => ((l = await tinted()), l.notes.includes("end") && l), 2000);
  ok(l && !l.lines.some((x) => x.includes(LAST)), "...and a click shows the note, beside no line", l || (await tinted()));
  const looked = (list) => list.filter((n) => n.id !== "end" && n.id !== "case");
  l = looked(await stored());
  ok(isDeepStrictEqual(l, looked(kept)), "what's saved of the notes you only looked at is as it was", l);

  // a new note, on a line that other answers say too, none of them in the page
  own.copy = null;
  await anew([]);
  await go(35, "For even");
  await dbl(35, "For even");
  await until(async () => (await look(35, "For even")).typing);
  await type("why do they?");
  await press("Enter");
  await until(async () => (await stored())[0]);
  for (const i of [29, 23]) {
    await go(i, "For even");
    await pause(300);
    l = await tinted();
    ok(!l.lines.length && !l.notes.length, `a note you make on a line that answer ${i + 1} says too isn't beside that one`, l);
  }
  await go(35, "For even");
  ok(await until(async () => ((l = await look(35, "For even", "why do they")), l.tinted && l.note && l.note.beside), 3000), "...but beside its own", l);

  // a page that holds the whole chat, as they all did: every one is beside its line
  if (site === "gemini") return;
  await anew(saved(notes), { over: 1e6 });
  const gone = [];
  for (const n of notes) {
    await go(n.msgIndex, n.says);
    if (!(await until(async () => ((l = await tinted()), l.lines.some(its(n)) && l.notes.includes(n.id)), 1500))) gone.push(n.id, l);
  }
  ok(!gone.length, "a page that holds the whole chat: every note is beside its own line", gone);
}

// ---------- the same answer more than once ----------
async function twins({ page, ok, until, look, go, stored, tinted, anew, reopen, dbl, type, press }) {
  let l;
  const ask = async (i, words, q) => {
    await go(i, words);
    await dbl(i, words);
    await until(async () => (await look(i, words)).typing);
    await type(q);
    await press("Enter");
    await until(async () => ((await stored())[0] || { turns: [{}] }).turns[0].a);
    await pause(400); // (it's saved)
  };
  const beside = async (i, words, q) => (await go(i, words), until(async () => ((l = await look(i, words, q)), l.note && l.note.shown && l.tinted && l.tints === 1), 2500)); // (one near the foot of the screen stands a little higher than its line)

  // a short chat, all of it in the page
  const short = [{ q: "Go on.", a: "Done." }, { q: "What next?", a: "Here is the plan.\n\nFirst this." }, { q: "Go on.", a: "Done." }, { q: "Go on.", a: "Done." }];
  await anew([], { chat: short });
  await ask(3, "Done.", "is it?");
  await reopen();
  ok(await beside(3, "Done.", "is it?"), "a short chat with three answers that are the same: opened again, the note is at the one you asked about", l);
  await anew([], { chat: short });
  await go(3, "Done.");
  await dbl(3, "Done.");
  await until(async () => (await look(3, "Done.")).typing);
  await type("is it");
  await page.evaluate(() => live.redraw(3));
  await pause(300);
  ok(await until(async () => ((l = await look(3, "Done.")), l.text === "is it" && l.seen && l.tinted && l.tints === 1), 2500), "...the site draws that one anew while you type: the question box stays at it", l);

  // a long one, a part of it in the page
  const long = Array.from({ length: 30 }, (_, i) => ({ q: `Please do task number ${i + 1} for me.`, a: i % 4 === 2 ? "Done." : `Task ${i + 1} takes a while. ${"It has a few steps, one after the other. ".repeat(12)}` }));
  await anew([], { chat: long });
  await ask(26, "Done.", "all of it?");
  await reopen();
  ok(await beside(26, "Done.", "all of it?"), "a long chat with many answers that are the same: the note is at the one you asked about", l);
  await go(14, "Done.");
  await pause(400);
  l = await tinted();
  ok(!l.lines.length && !l.notes.length, "...and at none of the others", l);

  // asked while the answer is still coming, and another one starts the same
  const last = long.length;
  await anew([], { chat: long.map((x, i) => (i === last - 2 ? { ...x, a: "The limit exists here, since f is continuous." } : x)) });
  await page.evaluate(() => void live.say("And here?", "The limit exists here too, by the same rule as in the first one.\n\nSo that's all there is to it.", { ms: 700 }));
  await until(() => page.evaluate(() => /The limit exists/.test((live.answer(30) || {}).textContent)), 9000);
  await dbl(30, "The limit");
  await until(async () => (await look(30, "The limit")).typing);
  await type("why?");
  await press("Enter");
  await until(() => page.evaluate(() => /there is to it\.$/.test(live.answer(30).textContent)), 15000);
  await until(async () => ((await stored())[0] || { turns: [{}] }).turns[0].a);
  await pause(400);
  await reopen();
  ok(await beside(30, "The limit exists here", "why?"), "a first line you asked about while it was being written, and another answer starts the same: opened again, the note is beside it", l);
}

// ---------- Enter, and its answer is gone for good (you changed your message in the site) ----------
async function gone({ page, ok, until, look, go, stored, tinted, anew, dbl, type, press, S }) {
  const talk = (n) => Array.from({ length: n }, (_, i) => ({ q: `Please do task number ${i + 1} for me.`, a: `Task ${i + 1} takes a while. ${"It has a few steps, one after the other. ".repeat(12)}\n\nThat was number ${i + 1} of them all.` }));
  for (const [what, n] of [["a short chat", 3], ["a long chat", 30]]) {
    await anew([], { chat: talk(n) });
    await go(n - 1, "That was number");
    await dbl(n - 1, "That was number");
    await until(async () => (await look(n - 1, "That was number")).typing);
    await type("and now?");
    await page.evaluate((i) => live.edit(i, "Something else.", "Here's another answer.\n\nIt says other things."), n - 1);
    await until(() => page.evaluate((i) => /other things/.test((live.answer(i) || {}).textContent), n - 1), 9000);
    await pause(500);
    let l = await look(n - 1, "other things");
    ok(l.text === "and now?", `${what}, the answer you're asking about is gone: what you typed is still there`, l);
    await press("Enter");
    const { width: wide, height: high } = page.viewportSize();
    const told = await S(".toast").innerText({ timeout: 1500 }).catch(() => "");
    const seen = await until(async () => {
      const [note] = await stored();
      const r = note && (await S(`.card[data-id="${note.id}"]`).boundingBox());
      return (l = { note, r }), r && r.y >= 0 && r.y + r.height <= high && r.x >= 0 && r.x + r.width <= wide;
    }, 9000);
    const t = await tinted();
    ok(seen && !t.lines.length, "...Enter asks, and the note is on the screen, at no other line", { ...l, t });
    ok(/^Its line is gone\. The note is pinned here\.$/.test(told), "...it says so in one short line", told);
  }
}

const only = process.argv.slice(2).filter((a) => CHAT[a]);
const LIVE = { claude: {}, chatgpt: {}, gemini: { keep: 12 } };
await Promise.all(
  (only.length ? only : Object.keys(CHAT)).map(async (site) => {
    const L = await open(site, LIVE[site]);
    try {
      await typing(L);
      await placing(L);
      await gone(L);
      if (site === "claude") await twins(L);
    } catch (e) {
      L.ok(false, `stopped: ${String(e.stack || e).slice(0, 1600)}`);
    }
    L.ok(!L.errors.length, "no errors on the page", L.errors);
    await L.ctx.close();
  })
);
console.log(process.exitCode ? "\nsome FAILED" : "\nall fine");
process.exit(process.exitCode || 0);
