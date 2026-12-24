// Margin stays light on long chats. A stand-in claude.ai page with 200 messages (100 of
// your questions, 100 answers of 20 lines with math), with Claude's known markup and with
// all of it renamed (answers and your messages found from the layout alone). Checks:
//  - hover: the work Margin does for one mouse move, on a still page and while an answer
//    streams in (every move then follows a change to the page);
//  - streaming: Margin's script time per frame while the newest answer grows, with notes on
//    the page, against the same page without Margin;
//  - double-click: how soon the question box is on screen and focused after the second press;
//  - looking around: typing in the site's own box, scrolling and the second after a double-click
//    never wait for Margin to look what of the site lies over its notes.
// Budgets are generous (CI machines are slow and vary); they catch work that grows with the
// length of the chat, not small regressions. Run: node test/e2e-perf.mjs [--markup=known|bare]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const CONV = "11111111-2222-4333-8444-555555555555";
const only = (process.argv.find((a) => a.startsWith("--markup=")) || "").split("=")[1];
const modes = only ? [only] : ["known", "bare"];
const PAIRS = 100; // 100 questions + 100 answers = 200 messages
const LINES = 20;
// per-mode budgets in ms (a fast laptop is ~10x under these)
const BUDGET = {
  known: { hoverP95: 8, hoverStreamP95: 16, streamPerFrame: 4, dblScriptP95: 50, dblShownP95: 100 },
  bare: { hoverP95: 8, hoverStreamP95: 25, streamPerFrame: 8, dblScriptP95: 50, dblShownP95: 100 },
};

const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const rewrite = (mode, html) => (mode === "known" ? html : html.replaceAll("font-claude-response", "prose-x").replace('<div data-is-streaming="false">', "<div>").replaceAll("data-margin-user", "data-bubble"));

async function open(mode, withExt) {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-perf-")), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 860 },
    args: [...(withExt ? [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] : []), "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  await ctx.route("https://claude.ai/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
    if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
    if (p.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.fulfill({ contentType: "text/html", body: rewrite(mode, fs.readFileSync(path.join(here, "mock-claude.html"), "utf8")) });
  });
  // Timing hooks for the double-click: registered before Margin's own listeners (first in
  // capture) and after them (last in bubble), so the time between is the work done for the event.
  await ctx.addInitScript(() => {
    const d = (window.__dbl = { spans: [], down2: 0, selAtUp: false, boxAtUp: false });
    for (const type of ["mousedown", "mouseup", "click", "dblclick"]) {
      let t0 = 0;
      addEventListener(
        type,
        (e) => {
          if (e.detail !== 2) return;
          t0 = performance.now();
          if (type === "mousedown") d.down2 = e.timeStamp;
          // the question box is already there while the button is still down
          if (type === "mouseup") d.boxAtUp = !!document.querySelector("margin-notes")?.shadowRoot?.querySelector(".card.composer");
        },
        true
      );
      addEventListener(type, (e) => {
        if (e.detail !== 2 || !t0) return;
        d.spans.push(performance.now() - t0);
        // the browser's own word selection, showing while the button is down
        if (type === "mouseup") d.selAtUp = !getSelection().isCollapsed;
        t0 = 0;
      });
    }
  });
  let sw = null;
  if (withExt) {
    sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
    await new Promise((r) => setTimeout(r, 800));
    for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
    // a few notes on the page, so layout has real work to do
    const notes = ["For small deflections, curvature is proportional to moment:", "Evaluate at $x = L$:", "Line 3 of answer 50: the term follows from step 2.", "Line 7 of answer 98: the term follows from step 6.", "A line that is no longer on the page (regenerated answer)."].map((lineText, i) => ({ id: `n${i}`, msgIndex: 0, lineText, quote: lineText, color: "#c96442", turns: [{ q: "Why?", a: "Because." }], state: "open", mode: "dock", createdAt: 1 }));
    await sw.evaluate((v) => chrome.storage.local.set(v), { [`margin:claude:${CONV}`]: { sideConvId: "side-1", notes }, welcomed: true });
  }
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto(`https://claude.ai/chat/${CONV}`);
  await page.waitForSelector(".katex-display");
  // a long chat: the first answer is the mock's own, then PAIRS-1 more pairs
  await page.evaluate(
    ([n, m, cls, userAttr]) => {
      const col = document.getElementById("col");
      for (let i = 1; i < n; i++) {
        const u = document.createElement("div");
        u.setAttribute(userAttr, "");
        u.textContent = `Follow-up question number ${i}: what about case ${i}?`;
        const w = document.createElement("div");
        const a = document.createElement("div");
        a.className = cls;
        let html = "";
        for (let j = 0; j < m; j++) html += j % 7 === 3 ? `<h3>Part ${j}</h3>` : `<p>Line ${j} of answer ${i}: the term ${katex.renderToString(`x_{${j}}^2`)} follows from step ${j - 1}.</p>`;
        a.innerHTML = html;
        w.appendChild(a);
        col.append(u, w);
      }
    },
    [PAIRS, LINES, mode === "known" ? "font-claude-response" : "prose-x", mode === "known" ? "data-margin-user" : "data-bubble"]
  );
  await page.waitForTimeout(1500);
  return { ctx, page };
}

// One synthetic mouse move per visible line (dispatched like the browser does, on the element
// under the pointer), timed around the dispatch: that is exactly Margin's listener work.
// stream=true changes the page before each move, so Margin's caches are cold every time.
const hoverTimes = (page, stream) =>
  page.evaluate(async (stream) => {
    const sc = document.querySelector(".scroll");
    sc.scrollTop = sc.scrollHeight / 2;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const lines = [...document.querySelectorAll("#col p")].filter((p) => {
      const r = p.getBoundingClientRect();
      return r.top > 0 && r.bottom < innerHeight - 120;
    });
    const tick = document.createElement("p");
    document.getElementById("col").lastElementChild.firstElementChild.appendChild(tick);
    const times = [];
    for (let k = 0; k < 4; k++)
      for (const p of lines) {
        if (stream) {
          tick.textContent += "token ";
          await null; // let the page's MutationObservers see the change
          void document.body.offsetHeight; // the page's own relayout is not Margin's cost
        }
        const r = p.getBoundingClientRect();
        const x = r.left + 40, y = r.top + r.height / 2;
        const target = document.elementFromPoint(x, y);
        const t0 = performance.now();
        target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y, view: window }));
        times.push(performance.now() - t0);
        await new Promise((r) => setTimeout(r, 4));
      }
    times.sort((a, b) => a - b);
    return { n: times.length, p50: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)], max: times[times.length - 1] };
  }, stream);

// A mouse moving slowly from line to line, as when you read along: each new line lights up at
// once, so that's the work timed here. It's set against one look at what's at a point of this
// page (the browser's own work, slow in a long chat full of formulas): Margin may only do that
// a few times for a line.
const litTimes = (page) =>
  page.evaluate(async () => {
    const lines = [...document.querySelectorAll("#col p")].filter((p) => {
      const r = p.getBoundingClientRect();
      return r.top > 0 && r.bottom < innerHeight - 120;
    });
    const times = [];
    const looks = [];
    for (let k = 0; k < 2; k++)
      for (const p of lines) {
        await new Promise((r) => setTimeout(r, 150));
        const r = p.getBoundingClientRect();
        const x = r.left + 40, y = r.top + r.height / 2;
        let t0 = performance.now();
        const target = document.elementFromPoint(x + 7, y); // (another point than Margin's)
        looks.push(performance.now() - t0);
        t0 = performance.now();
        target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y, view: window }));
        times.push(performance.now() - t0);
      }
    const mid = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)];
    return { n: times.length, p50: mid(times), look: mid(looks) };
  });

// The newest answer streams for `ms`: a few words every frame, a new paragraph now and then.
// turns: every 40 frames a new question and answer arrive (the page changes outside the
// answers, so Margin has to look for answers again).
async function streamCost(page, ms, turns, mode) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const a = await metric();
  const frames = await page.evaluate(
    ([ms, turns, cls, userAttr]) =>
      new Promise((done) => {
        let last = document.getElementById("col").lastElementChild.firstElementChild;
        let p = document.createElement("p");
        last.appendChild(p);
        const end = performance.now() + ms;
        let s = "";
        let n = 0;
        const tick = () => {
          n++;
          if (turns && n % 40 === 0) {
            const col = document.getElementById("col");
            const u = document.createElement("div");
            u.setAttribute(userAttr, "");
            u.textContent = `Another question ${n}?`;
            const w = document.createElement("div");
            last = document.createElement("div");
            last.className = cls;
            w.appendChild(last);
            col.append(u, w);
            p = document.createElement("p");
            last.appendChild(p);
            s = "";
          }
          s += "lorem ipsum ";
          p.textContent = s;
          if (s.length > 240) {
            p = document.createElement("p");
            last.appendChild(p);
            s = "";
          }
          if (performance.now() < end) requestAnimationFrame(tick);
          else done(n);
        };
        requestAnimationFrame(tick);
      }),
    [ms, !!turns, mode === "known" ? "font-claude-response" : "prose-x", mode === "known" ? "data-margin-user" : "data-bubble"]
  );
  const b = await metric();
  await cdp.detach();
  return { frames, scriptMs: (b.ScriptDuration - a.ScriptDuration) * 1000 };
}

// Double-click a line: how soon the question box is there, focused, with its line marked.
// A real double-click (each press held 50 ms, like a hand does), on lines all over the
// visible chat. Measured: the script work done for the second press, its release, click and
// dblclick together; and, from the second press, the first frame with the box in place and
// focused, and when it is fully opaque (an entrance animation still fading counts). Before
// this was measured the box came ~180 ms after the second press (on the button's release,
// then a frame late, then a 320 ms fade-in), with the browser's word selection flashing first.
async function dblTimes(page) {
  await page.evaluate(async () => {
    const sc = document.querySelector(".scroll");
    sc.scrollTop = sc.scrollHeight / 3;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  const lines = await page.evaluate(() => {
    const seen = ({ top, bottom }) => top > 40 && bottom < innerHeight - 160;
    window.__lines = [...document.querySelectorAll("#col p")].filter((p) => seen(p.getBoundingClientRect())).slice(0, 16);
    return window.__lines.length;
  });
  const out = { script: [], shown: [], opaque: [], sel: 0, early: 0, n: 0 };
  for (let i = 0; i < lines; i++) {
    // (where it is now: near the foot of a small window the chat scrolls along to show the question box)
    const { x, y } = await page.evaluate((i) => ((r) => ({ x: r.left + 50, y: r.top + r.height / 2 }))(window.__lines[i].getBoundingClientRect()), i);
    await page.mouse.move(x - 30, y, { steps: 3 });
    await page.mouse.move(x, y, { steps: 3 });
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const d = window.__dbl;
      d.spans = [];
      d.down2 = 0;
      d.selAtUp = d.boxAtUp = false;
      // every frame from now: is the box there, placed, focused, its line marked? fully opaque?
      d.res = new Promise((done) => {
        let shown = 0;
        const end = performance.now() + 2000;
        const tick = (now) => {
          const root = document.querySelector("margin-notes").shadowRoot;
          const card = root.querySelector(".card.composer");
          const ta = card && card.querySelector("textarea");
          if (d.down2 && ta && card.style.top && card.style.display !== "none" && root.activeElement === ta && root.querySelector("svg rect")) {
            if (!shown) shown = now;
            const op = parseFloat(getComputedStyle(card).opacity);
            // (an entrance animation: a keyframe animation on the card itself)
            if (op >= 0.99 && !card.getAnimations().some((a) => a.playState === "running" && a.animationName)) return done({ shown: shown - d.down2, opaque: now - d.down2 });
          }
          if (now > end) return done(null);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    });
    await page.mouse.dblclick(x, y, { delay: 50 });
    const r = await page.evaluate(() => window.__dbl.res.then((res) => ({ res, spans: window.__dbl.spans, sel: window.__dbl.selAtUp, early: window.__dbl.boxAtUp })));
    out.n++;
    if (r.res) {
      out.shown.push(r.res.shown);
      out.opaque.push(r.res.opaque);
    }
    out.script.push(r.spans.reduce((a, b) => a + b, 0));
    if (r.sel) out.sel++;
    if (r.early) out.early++;
    await page.keyboard.press("Escape");
    await page.mouse.move(x + 600, y, { steps: 2 });
    await page.waitForTimeout(350);
  }
  const st = (a) => {
    a = [...a].sort((p, q) => p - q);
    return a.length ? { p50: a[Math.floor(a.length / 2)], p95: a[Math.min(a.length - 1, Math.floor(a.length * 0.95))], max: a[a.length - 1] } : { p50: NaN, p95: NaN, max: NaN };
  };
  return { n: out.n, opened: out.shown.length, sel: out.sel, early: out.early, script: st(out.script), shown: st(out.shown), opaque: st(out.opaque) };
}

// Script time (ms) while something happens on the page
async function scriptDuring(page, what) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const now = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "ScriptDuration").value * 1000;
  const from = await now();
  await what();
  const took = (await now()) - from;
  await cdp.detach();
  return took;
}
// 20 letters typed in the site's own message box: script per letter
async function typingCost(page) {
  await page.click(".composer [contenteditable]");
  await page.waitForTimeout(700);
  const took = await scriptDuring(page, async () => {
    for (let i = 0; i < 20; i++) await page.keyboard.press("a"), await page.waitForTimeout(50);
  });
  return took / 20;
}

const fmt = (x) => x.toFixed(2);
for (const mode of modes) {
  const budget = BUDGET[mode];
  const per = (w, wo) => w.scriptMs / w.frames - wo.scriptMs / wo.frames;
  const tag = `[${mode} markup, ${PAIRS * 2} messages]`;
  // the same page without Margin, for the streaming baseline
  const base = await open(mode, false);
  const without = await streamCost(base.page, 2500, false, mode);
  const withoutTurns = await streamCost(base.page, 2500, true, mode);
  const typingWithout = await typingCost(base.page);
  await base.ctx.close();

  const { ctx, page } = await open(mode, true);
  const found = await page.evaluate(() => document.querySelectorAll("[data-margin-answer]").length);
  ok(found === PAIRS, `${tag} all ${PAIRS} answers are found (${found})`);
  // A single slow moment (the test machine busy with something else) can push one round over
  // budget. Over budget: measure again, up to twice, and keep the best round. Real slowness
  // fails every round, so it still fails the check.
  const bestOf = async (stream, limit) => {
    let best = await hoverTimes(page, stream);
    for (let i = 0; i < 2 && best.p95 >= limit; i++) {
      const again = await hoverTimes(page, stream);
      if (again.p95 < best.p95) best = again;
    }
    return best;
  };
  const still = await bestOf(false, budget.hoverP95);
  console.log(`      hover, still page: p50 ${fmt(still.p50)} ms, p95 ${fmt(still.p95)} ms, max ${fmt(still.max)} ms over ${still.n} moves`);
  ok(still.p95 < budget.hoverP95, `${tag} a mouse move costs little on a still page (p95 ${fmt(still.p95)} ms < ${budget.hoverP95})`);
  const streaming = await bestOf(true, budget.hoverStreamP95);
  console.log(`      hover, while streaming: p50 ${fmt(streaming.p50)} ms, p95 ${fmt(streaming.p95)} ms, max ${fmt(streaming.max)} ms`);
  ok(streaming.p95 < budget.hoverStreamP95, `${tag} ...and while an answer streams in (p95 ${fmt(streaming.p95)} ms < ${budget.hoverStreamP95})`);
  const lit = await litTimes(page);
  console.log(`      a slow mouse lights up a new line: p50 ${fmt(lit.p50)} ms over ${lit.n} lines (one look at a point of this page: ${fmt(lit.look)} ms)`);
  ok(lit.p50 < lit.look * 3.5 + 6, `${tag} ...and a slow mouse lights each line up without a hitch (p50 ${fmt(lit.p50)} ms < ${fmt(lit.look * 3.5 + 6)})`);
  // (14 double-clicks: the p95 is about the slowest one, so one pause of the browser's own can
  // miss the limit; measured twice more if so, keeping the best try)
  let dbl = await dblTimes(page);
  for (let i = 0; i < 2 && (dbl.script.p95 >= budget.dblScriptP95 || dbl.shown.p95 >= budget.dblShownP95); i++) {
    const again = await dblTimes(page);
    if (again.script.p95 + again.shown.p95 < dbl.script.p95 + dbl.shown.p95) dbl = again;
  }
  console.log(
    `      double-click → question box: script p50 ${fmt(dbl.script.p50)} ms, p95 ${fmt(dbl.script.p95)} ms; on screen and focused p50 ${fmt(dbl.shown.p50)} ms, p95 ${fmt(dbl.shown.p95)} ms after the second press; fully opaque p50 ${fmt(dbl.opaque.p50)} ms; browser word selection showing at release ${dbl.sel}/${dbl.n}`
  );
  ok(dbl.opened === dbl.n, `${tag} every double-click opens the question box, focused, with its line marked (${dbl.opened} of ${dbl.n})`);
  ok(dbl.script.p95 < budget.dblScriptP95, `${tag} a double-click costs little script work (p95 ${fmt(dbl.script.p95)} ms < ${budget.dblScriptP95})`);
  ok(dbl.shown.p95 < budget.dblShownP95, `${tag} ...and the question box is on screen soon after the second press (p95 ${fmt(dbl.shown.p95)} ms < ${budget.dblShownP95})`);
  ok(dbl.early === dbl.n, `${tag} ...already while the button is still down, not when it comes back up (${dbl.early} of ${dbl.n})`);
  ok(dbl.sel === 0, `${tag} ...and no word gets selected first (${dbl.sel} of ${dbl.n})`);
  // Margin looks what of the site lies over its notes, and one look at a point of this page takes a while. (Each
  // the lightest of up to three rounds, as above.)
  const lightly = async (limit, round) => {
    let best = Infinity;
    for (let i = 0; i < 3 && best >= limit; i++) best = Math.min(best, await round());
    return best;
  };
  const typing = await lightly(8, async () => (await typingCost(page)) - typingWithout);
  ok(typing < 8, `${tag} typing in the site's own box stays quick (${fmt(typing)} ms of Margin's per letter < 8)`);
  const some = 12 * lit.look + 80;
  const scrolling = await lightly(some, async () => {
    await page.mouse.move(700, 400);
    return scriptDuring(page, async () => {
      for (let i = 0; i < 40; i++) await page.mouse.wheel(0, i < 20 ? 60 : -60), await page.waitForTimeout(40);
    });
  });
  ok(scrolling < some, `${tag} ...and so does scrolling (${fmt(scrolling)} ms in 1.6 s < ${fmt(some)})`);
  const asking = await lightly(some, async () => {
    const at = await page.evaluate(() => {
      const r = [...document.querySelectorAll("#col p")].map((p) => p.getBoundingClientRect()).find((r) => r.top > 250 && r.bottom < 500);
      return { x: r.left + 50, y: r.top + r.height / 2 };
    });
    await page.waitForTimeout(1500);
    await page.mouse.dblclick(at.x, at.y, { delay: 50 });
    const took = await scriptDuring(page, () => page.waitForTimeout(1000));
    await page.keyboard.press("Escape");
    return took;
  });
  ok(asking < some, `${tag} ...and what you do right after a double-click (${fmt(asking)} ms in 1 s < ${fmt(some)})`);
  // (the same for these two: over budget, measure again, up to twice, and keep the lightest round)
  const lightest = async (turns, base) => {
    let best = null;
    let added = 0;
    for (let i = 0; i < 3 && (!best || per(best, base) >= budget.streamPerFrame); i++) {
      const again = await streamCost(page, 2500, turns, mode);
      if (turns) added += Math.floor(again.frames / 40);
      if (!best || per(again, base) < per(best, base)) best = again;
    }
    return { ...best, added };
  };
  const withM = await lightest(false, without);
  console.log(`      streaming: ${fmt(withM.scriptMs / withM.frames)} ms script/frame with Margin, ${fmt(without.scriptMs / without.frames)} without (${withM.frames} frames)`);
  ok(per(withM, without) < budget.streamPerFrame, `${tag} Margin adds little work per frame while an answer streams (${fmt(per(withM, without))} ms < ${budget.streamPerFrame})`);
  const before = await page.evaluate(() => document.querySelectorAll("[data-margin-answer]").length);
  const withT = await lightest(true, withoutTurns);
  console.log(`      new turns arriving: ${fmt(withT.scriptMs / withT.frames)} ms script/frame with Margin, ${fmt(withoutTurns.scriptMs / withoutTurns.frames)} without (${withT.frames} frames)`);
  ok(per(withT, withoutTurns) < budget.streamPerFrame, `${tag} ...and while new questions and answers keep arriving (${fmt(per(withT, withoutTurns))} ms < ${budget.streamPerFrame})`);
  await page.waitForTimeout(800);
  const { added } = withT;
  const after = await page.evaluate(() => document.querySelectorAll("[data-margin-answer]").length);
  ok(after === before + added, `${tag} every new answer is found (${after - before} of ${added})`);
  // hovering still works after all that
  const line = page.locator("#col p", { hasText: "Line 5 of answer 60:" });
  await line.scrollIntoViewIfNeeded();
  const b = await line.boundingBox();
  await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 4 });
  await page.waitForTimeout(300);
  ok((await page.locator("margin-notes").locator(".hover-mark.on").count()) === 1, `${tag} and the line under the mouse lights up`);
  await ctx.close();
}

// How soon a note starts answering on claude.ai: the time from Enter to the first words, with
// claude.ai's requests slowed down like a real network. The mouse rests on the line a moment
// (as it does before a double-click), then the question goes out at once (like one click on
// "Why?"): your organization and claude.ai's copy of the chat are fetched while you point, so
// only the answer itself is waited for. The first note ever also makes the side chat; then
// looking for an old one runs alongside the other lookups instead of after them.
if (!only || only === "known") {
  const LAT = { orgs: 150, conv: 300, list: 250, create: 200, answer: 400 };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sse = (text) => {
    let s = `data: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}` } })}\n\n`;
    for (const p of text.match(/.{1,18}/gs)) s += `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
    return s + `data: {"type":"message_stop"}\n\n`;
  };
  const firstWords = async (stored) => {
    const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-ttft-")), {
      channel: "chromium",
      headless: true,
      viewport: { width: 1440, height: 860 },
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    });
    const seen = []; // [time, what]
    await ctx.route("https://claude.ai/**", async (route) => {
      const req = route.request();
      const p = new URL(req.url()).pathname;
      if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
      if (p === "/api/organizations") return wait(LAT.orgs).then(() => route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] }));
      if (/\/chat_conversations$/.test(p) && req.method() === "POST") {
        const b = req.postDataJSON();
        return wait(LAT.create).then(() => route.fulfill({ json: { uuid: b.uuid, name: b.name } }));
      }
      if (/\/chat_conversations$/.test(p)) return wait(LAT.list).then(() => route.fulfill({ json: [] }));
      if (p.endsWith(`/chat_conversations/${CONV}`)) {
        seen.push([Date.now(), "conversation"]);
        await wait(LAT.conv);
        return route.fulfill({
          json: {
            uuid: CONV,
            project_uuid: null,
            current_leaf_message_uuid: "m2",
            chat_messages: [
              { uuid: "m1", parent_message_uuid: "00000000-0000-4000-8000-000000000000", sender: "human", content: [{ type: "text", text: "Derive the tip deflection." }] },
              { uuid: "m2", parent_message_uuid: "m1", sender: "assistant", content: [{ type: "text", text: "Setup: ... v(L) = -PL^3/(3EI)" }] },
            ],
          },
        });
      }
      if (/\/completion$/.test(p)) {
        seen.push([Date.now(), "completion"]);
        await wait(LAT.answer);
        return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse("Because the wall clamps the beam.\n\nNote title: Why the moment is negative") });
      }
      if (p.startsWith("/api/")) return route.fulfill({ json: {} });
      return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude.html"), "utf8") });
    });
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
    await wait(800);
    for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
    await sw.evaluate((v) => chrome.storage.local.set(v), { welcomed: true, ...(stored ? { sideChats: { _: "side-1" } } : {}) });
    const page = ctx.pages()[0] || (await ctx.newPage());
    await page.goto(`https://claude.ai/chat/${CONV}`);
    await page.waitForSelector(".font-claude-response .katex-display");
    await page.waitForTimeout(1200);
    const eq = page.locator(".font-claude-response .katex-display").first();
    await eq.scrollIntoViewIfNeeded();
    const b = await eq.boundingBox();
    const pointAt = Date.now();
    await page.mouse.move(b.x + 120, b.y + b.height / 2, { steps: 5 });
    await page.waitForTimeout(1000);
    const clickAt = Date.now();
    await page.mouse.dblclick(b.x + 120, b.y + b.height / 2);
    await page.locator("margin-notes").locator(".compose textarea").waitFor();
    await page.keyboard.type("Why?");
    await page.evaluate(() => {
      window.__first = new Promise((res) => {
        const t0 = Date.now();
        const root = document.querySelector("margin-notes").shadowRoot;
        const check = () => {
          const a = root.querySelector(".card .turns .a");
          if (a && a.textContent.trim() && !a.querySelector(".skel")) return res(Date.now() - t0);
          requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
    });
    await page.keyboard.press("Enter");
    const ms = await page.evaluate(() => window.__first);
    await ctx.close();
    const conv = seen.find(([, w]) => w === "conversation");
    return { ms, early: !!conv && conv[0] >= pointAt && conv[0] < clickAt };
  };
  const stored = await firstWords(true);
  console.log(`      first words ${stored.ms} ms after Enter (claude.ai itself takes ${LAT.answer} ms to answer)`);
  ok(stored.early, "[claude.ai] the chat is fetched while you point at a line, before you double-click");
  ok(stored.ms < LAT.answer + 250, `[claude.ai] a quick question waits only for the answer itself (${stored.ms} ms < ${LAT.answer + 250})`);
  const fresh = await firstWords(false);
  const floor = LAT.answer + LAT.list + LAT.create;
  console.log(`      first note ever (side chat made first): ${fresh.ms} ms after Enter`);
  ok(fresh.ms < floor + 250, `[claude.ai] the first note ever looks for an old side chat alongside the other lookups (${fresh.ms} ms < ${floor + 250})`);
}
