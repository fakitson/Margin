// The chats as they are now (mocked, offline): only the messages near the screen are in the page. The others go
// while you scroll, and come back as new elements (test/mock-live.html). On Claude, ChatGPT and Gemini:
//  - what you're typing stays, in the question box and in a note's own field: the site draws the answer anew, you
//    scroll away, look at another chat, turn Margin off and on. One box, beside its own line or beside none
//  - Enter asks about that line, also while it isn't in the page
// Run: node test/e2e-live.mjs [claude] [chatgpt] [gemini]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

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
  await ctx.route(/^https:\/\/(claude\.ai|chatgpt\.com|gemini\.google\.com)\//, async (route) => {
    const req = route.request();
    const { pathname: p, hostname } = new URL(req.url());
    if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(here, "../vendor/katex", path.basename(p)) });
    if (hostname === "claude.ai" && p.startsWith("/api/")) {
      if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
      if (/\/chat_conversations$/.test(p) && req.method() === "POST") return route.fulfill({ json: { uuid: req.postDataJSON().uuid, name: "", is_temporary: true } });
      if (!/\/completion$/.test(p)) return route.fulfill({ json: {} });
      asked.push(req.postDataJSON());
      return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse("It follows from the step before it.\n\nNote title: The step before") });
    }
    // (a tab Margin opens itself, to ask in: a site as it was, that answers)
    const own = /^\/(chat|c|app)\/[\w-]{8,}/.test(p);
    const page = own ? "mock-live.html" : { "claude.ai": "mock-claude.html", "chatgpt.com": "mock-chatgpt.html", "gemini.google.com": "mock-gemini.html" }[hostname];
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
          boxes: asking.length,
          ...(asking[0] ? { text: asking[0].querySelector("textarea").value, seen: shown(asking[0]), typing: root.activeElement === asking[0].querySelector("textarea"), beside: beside(asking[0]), gap: at && Math.round(box(asking[0]).top - at.bottom), quote: asking[0].querySelector(".quote").textContent } : {}),
          notes: cards.filter(shown).length,
          ...(mine ? { note: { shown: shown(mine), beside: beside(mine), answer: [...mine.querySelectorAll(".turns > .a")].map((a) => a.textContent.trim()).at(-1), field: mine.querySelector(".foot input").value } } : {}),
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
  return {
    site, ctx, page, asked, errors, until, ok, look, go, inPage, spot, dbl, start,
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
  await S(".card .foot input").click();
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

const only = process.argv.slice(2).filter((a) => CHAT[a]);
const LIVE = { claude: {}, chatgpt: { kind: "response" }, gemini: { keep: 12 } };
await Promise.all(
  (only.length ? only : Object.keys(CHAT)).map(async (site) => {
    const L = await open(site, LIVE[site]);
    try {
      await typing(L);
    } catch (e) {
      L.ok(false, `stopped: ${String(e.stack || e).slice(0, 600)}`);
    }
    L.ok(!L.errors.length, "no errors on the page", L.errors);
    await L.ctx.close();
  })
);
console.log(process.exitCode ? "\nsome FAILED" : "\nall fine");
process.exit(process.exitCode || 0);
