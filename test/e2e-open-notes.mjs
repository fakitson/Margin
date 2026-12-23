// Reading your notes (mocked, offline): "Unfold all notes" opens every one of them, also where the
// chat is shorter than its notes are together, and pressing one shows it whole.
// Run: node test/e2e-open-notes.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = process.env.MARGIN_EXT || path.join(here, ".."); // MARGIN_EXT: test another build of the extension
let bad = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 700) : ""}`);
  if (!cond) bad++;
};

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-open-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
const html = fs.readFileSync(path.join(here, "mock-claude.html"));
const katex = path.join(here, "../vendor/katex");
await ctx.route("https://claude.ai/**", (route) => {
  const p = new URL(route.request().url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ contentType: p.endsWith(".css") ? "text/css" : "text/javascript", body: fs.readFileSync(path.join(katex, path.basename(p))) });
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true }));
await new Promise((r) => setTimeout(r, 700));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const S = (q, o) => page.locator("margin-notes").locator(q, o);
const wait = (ms) => page.waitForTimeout(ms);

// A chat with a note beside each of these lines: near its top, so there's no room above the first ones,
// and more of them than the chat is long.
const CHAT = "44444444-2222-4333-8444-555555555555";
const KEY = `margin:claude:${CHAT}`;
const LINES = ["Setup", "Put the fixed support at", "1. Bending moment", "Cut the beam at a distance", "2. Euler", "For small deflections", "3. Integrate twice"];
const ANSWER = "It's the **sign convention**: hogging moments count as negative here, and the load bends the beam downwards, so $M(x) = -P(L-x)$. If you took sagging as negative instead, the minus would go, and the deflection would come out the same in the end.";
await page.goto(`https://claude.ai/chat/${CHAT}`);
await page.waitForSelector(".font-claude-response .katex");
const lines = await page.evaluate((starts) => starts.map((s) => [...document.querySelectorAll(".font-claude-response > *")].map((e) => e.innerText.replace(/\s+/g, " ").trim()).find((t) => t.startsWith(s))), LINES);
const noteOf = (line, i, a = ANSWER) => ({ id: `open${String(i).padStart(2, "0")}`, msgIndex: 0, lineText: line, quote: line, title: `Question ${i + 1} about this`, turns: [{ q: `Question ${i + 1} about this`, a }], state: "open", mode: "dock", createdAt: 1000 + i });
async function open(notes, [width, height]) {
  await page.setViewportSize({ width, height });
  await page.goto("about:blank");
  await sw.evaluate(([k, notes]) => chrome.storage.local.set({ [k]: { sideConvId: null, chatTitle: "Beam", notes, updated: Date.now() } }), [KEY, notes]);
  await page.goto(`https://claude.ai/chat/${CHAT}`);
  await page.waitForFunction((n) => document.querySelector("margin-notes")?.shadowRoot.querySelectorAll(".card[data-id]").length === n, notes.length);
  await wait(700);
}
// what you see of each note, from the top down
const look = () =>
  page.evaluate(() =>
    [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card[data-id]")]
      .filter((c) => c.checkVisibility())
      .map((c) => {
        const r = c.getBoundingClientRect();
        const body = c.querySelector(".body");
        const shown = body.checkVisibility() ? body.getBoundingClientRect() : null;
        return {
          id: c.dataset.id,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          text: shown ? Math.round(shown.height) : 0, // (how much of its answer)
          all: shown ? body.scrollHeight <= body.clientHeight + 1 : false,
          field: c.querySelector(".foot").checkVisibility(),
          x: r.left + 60,
        };
      })
      .sort((a, b) => a.top - b.top)
  );
const apart = (l) => l.every((c, i) => !i || c.top >= l[i - 1].bottom + 6);
const shut = (l) => l.filter((c) => c.text < 40).map((c) => c.id);
async function menu(name) {
  if (!(await S(".mb-bar.mb-open").count())) {
    await S(".mb-pill").click();
    await wait(300);
  }
  if (!(await S(".mb-bar.mb-more-open").count())) await S(".mb-more").click();
  await wait(200);
  await S(".mb-pop .mb-tool:not([hidden])", { hasText: name }).first().click();
}
async function foldAndUnfold(pauseMs) {
  await menu("Fold all notes");
  await wait(pauseMs);
  const folded = await look();
  await menu("Unfold all notes");
  await wait(900);
  return folded;
}

// ---------------------------------------------------------------- 1. Unfold all notes: every note is open
for (const [size, name] of [
  [[1440, 900], "a laptop"],
  [[1760, 980], "a big window"],
  [[960, 1000], "half a screen"],
]) {
  const notes = lines.map((l, i) => noteOf(l, i));
  await open(notes, size);
  const first = await look();
  ok(first.length === notes.length && !shut(first).length && apart(first), `${name}: the notes you left open are open when you come back`, { shut: shut(first), first });
  const folded = await foldAndUnfold(600);
  ok(folded.length === notes.length && folded.every((c) => !c.text), `${name}: Fold all notes closes every note to its title`, folded);
  const l = await look();
  ok(l.length === notes.length && !shut(l).length && apart(l), `${name}: Unfold all notes opens every one of them, none over another`, { shut: shut(l), l });

  // the same when you were in one of them: pressed its line, so it stood right beside it
  const line = page.locator(".font-claude-response > *", { hasText: LINES[3] }).first();
  await S(".mb-pill").click(); // (closes the list)
  await wait(300);
  const b = await line.boundingBox();
  await page.mouse.click(b.x + 40, b.y + 12);
  await wait(700);
  await foldAndUnfold(60); // (and quickly)
  const again = await look();
  ok(!shut(again).length && apart(again), `${name}: ...also when you were in one of them, and press it quickly`, { shut: shut(again), again });
  await S(".mb-pill").click();
  await wait(300);
}

// ---------------------------------------------------------------- 2. more notes than room: they share it, and the one you press is whole
{
  await open(lines.map((l, i) => noteOf(l, i)), [1440, 900]);
  const before = await look();
  const n = before[2];
  ok(!n.field && before.every((c) => c.text >= 40), "a laptop: with more notes than room, each shows its answer, and the follow-up fields wait", before);
  const at = { x: n.x, y: Math.round((n.top + n.bottom) / 2) };
  await page.mouse.move(at.x, at.y);
  await page.mouse.click(at.x, at.y);
  await wait(700);
  const after = await look();
  const o = after.find((c) => c.id === n.id);
  ok(o.all && o.field && o.top <= at.y && o.bottom >= at.y, "press one: it opens whole, with its follow-up field, under your mouse", { was: n, now: o, at });
  ok(!shut(after).length && apart(after), "...and the others stay open around it", after);
  const next = after[after.indexOf(o) + 1]; // (the one right under it: its title is in view)
  const press = await S(`.card[data-id="${next.id}"] .title`).boundingBox();
  await page.mouse.click(press.x + 20, press.y + 8);
  await wait(700);
  const one = (await look()).find((c) => c.id === next.id);
  ok(one && !one.text, "press another one's title: that one folds, as always", one);
}

// ---------------------------------------------------------------- 3. a chat far too short for all of them
{
  const many = Array.from({ length: 14 }, (_, i) => noteOf(lines[i % lines.length], i));
  await open(many, [1440, 900]);
  await foldAndUnfold(600);
  await S(".mb-pill").click();
  await wait(300);
  await page.evaluate(() => ((s) => (s.scrollTop = s.scrollHeight))(document.querySelector(".scroll")));
  await wait(400);
  const l = await look();
  ok(l.length && l[l.length - 1].text >= 40 && apart(l), "far more notes than room: the last ones are open, and none lies over another", l);
  await menu("Fold all notes");
  await wait(300);
  await menu("Unfold all notes");
  await S(".toast", { hasText: "There isn't room for all of them" }).waitFor({ timeout: 3000 }).then(
    () => ok(true, "...and Margin says so, once, after Unfold all notes"),
    () => ok(false, "...and Margin says so, once, after Unfold all notes")
  );
}

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(" | ")})`);
await ctx.close();
console.log(bad ? `${bad} check(s) FAILED` : "all checks passed");
process.exit(bad ? 1 : 0);
