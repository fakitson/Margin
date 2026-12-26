// A chat you've used all semester: 120 notes, each with a few answers full of formulas. The question
// box, typing and scrolling stay as quick as in a new chat. Two things once made it stutter:
//  - every formula had a scroll effect of its own (the fade where it goes on), and the browser goes
//    through all of those each time a place on the page is measured: only what doesn't fit has one;
//  - the caret stayed behind in the closed question box, and the browser looked for a place to draw it
//    through all the hidden notes, in every frame.
// Run: node test/e2e-many-notes.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const CONV = "11111111-2222-4333-8444-555555555555";
const NOTES = 120;
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${JSON.stringify(detail).slice(0, 600)}`);
  if (!c) process.exitCode = 1;
};
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-many-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1500, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
await ctx.route("https://claude.ai/**", (route) => {
  const p = new URL(route.request().url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
  if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude.html"), "utf8") });
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const lineOf = (i) => `Point ${i}: the ${["load", "shear", "moment", "slope"][i % 4]} number ${(i * 37) % 997} grows with length ${i}.`;
const F = ["$E = mc^2$", "$\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}$", "$\\delta = \\dfrac{PL^3}{3EI}$"];
const WIDE = `$$${Array.from({ length: 14 }, (_, k) => `\\frac{a_{${k}}}{b_{${k}}}`).join("\\cdot ")}$$`;
const notes = Array.from({ length: NOTES }, (_, j) => ({
  id: `n${j}`,
  title: `Note ${j}`,
  quote: lineOf(j * 10 + 3),
  createdAt: 1.7e12 + j * 1e5,
  turns: j === 0 ? [{ q: "Wide?", a: `A table:\n\n| ${"a long heading | ".repeat(9)}\n|${"---|".repeat(9)}\n| ${"some words here | ".repeat(9)}` }] : [0, 1, 2].map((t) => ({ q: `Why ${t}?`, a: `Because of ${F[(j + t) % 3]}. ${"It adds up along the beam. ".repeat(12)}\n\n- one ${F[t]}\n- two\n\n$$n(n+1)$$` })),
}));
await sw.evaluate((v) => chrome.storage.local.set(v), { syncOn: false, welcomed: true, [`margin:claude:${CONV}`]: { chatTitle: "Semester", updated: Date.now(), notes } });
const page = ctx.pages()[0] || (await ctx.newPage());
await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector(".katex-display");
await page.evaluate((html) => (document.querySelector(".font-claude-response").innerHTML = html), Array.from({ length: NOTES * 10 + 10 }, (_, i) => `<p>${lineOf(i)}</p>`).join(""));
await page.waitForFunction((n) => (document.querySelector("margin-notes")?.shadowRoot?.querySelectorAll(".card").length || 0) === n, NOTES, { timeout: 20000 });
await page.waitForTimeout(1500);

const at = (i) =>
  page.evaluate((i) => {
    const p = [...document.querySelectorAll("p")].find((p) => p.textContent.startsWith(`Point ${i}:`));
    p.scrollIntoView({ block: "center" });
    const b = p.getBoundingClientRect();
    return [b.x + 60, b.y + b.height / 2];
  }, i);
const scroll = () =>
  page.evaluate(async () => {
    const box = document.querySelector(".scroll");
    box.scrollTop = 0;
    const times = [];
    let last = performance.now();
    for (let k = 0; k < 80; k++) {
      box.scrollTop += 120;
      await new Promise(requestAnimationFrame);
      times.push(performance.now() - last);
      last = performance.now();
    }
    return Math.round(times.sort((a, b) => a - b)[40]);
  });

// 1) Only what doesn't fit fades where it goes on
const effects = () =>
  page.evaluate(() => {
    const sr = document.querySelector("margin-notes").shadowRoot;
    const on = sr.getAnimations().filter((a) => /^goes-/.test(a.animationName)).map((a) => a.effect.target);
    return { idle: on.filter((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1).length, all: on.length };
  });
await at(203);
await page.waitForTimeout(400);
const some = await effects();
ok(some.idle === 0, "a formula that fits its note has no scroll effect", some);
await at(3);
await page.waitForTimeout(400);
const table = await page.evaluate(() => {
  const t = document.querySelector("margin-notes").shadowRoot.querySelector('.card[data-id="n0"] table');
  return { wide: t.scrollWidth > t.clientWidth + 1, fades: getComputedStyle(t).maskImage !== "none" };
});
ok(table.wide && table.fades, "...a table wider than its note does: it fades where it goes on", table);

// 2) Scrolling after you've used the question box
const before = await scroll();
const [x, y] = await at(407);
await page.waitForTimeout(400);
await page.mouse.dblclick(x, y);
await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.activeElement?.tagName === "TEXTAREA", null, { timeout: 3000 }).catch(() => {});
const typing = await page.evaluate(() => performance.now());
await page.keyboard.type("why does this hold?");
const typed = Math.round((await page.evaluate(() => performance.now())) - typing);
ok((await page.evaluate(() => document.querySelector("margin-notes").shadowRoot.querySelector(".composer textarea")?.value)) === "why does this hold?", "what you type is all there");
ok(typed < 900, `typing in the question box isn't slowed down (${typed} ms for 19 letters)`);
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
const after = await scroll();
ok(before < 60 && after < 60, `scrolling through ${NOTES} notes stays smooth, also after the question box (${before} and ${after} ms a frame)`);

// 3) A click in a note, then it's scrolled out of sight: the same. Words you selected stay selected.
await at(203);
await page.waitForTimeout(400);
const wordsAt = () =>
  page.evaluate(() => {
    const p = document.querySelector("margin-notes").shadowRoot.querySelector('.card[data-id="n20"] .a:last-child p'); // (the answer in sight)
    const r = p.getBoundingClientRect();
    const b = p.closest(".body").getBoundingClientRect(); // (how far it's scrolled differs with a computer's fonts)
    const y = (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2;
    return [r.x + 10, y, r.x + 90];
  });
let inNote = await wordsAt();
await page.mouse.click(inNote[0], inNote[1]);
await page.waitForTimeout(400);
const clicked = await scroll();
ok(clicked < 60, `...also after a click in a note (${clicked} ms a frame)`);
await at(203);
await page.waitForTimeout(400);
inNote = await wordsAt();
await page.mouse.move(inNote[0], inNote[1]);
await page.mouse.down();
await page.mouse.move(inNote[2], inNote[1], { steps: 4 });
await page.mouse.up();
const picked = () =>
  page.evaluate(() => {
    const sr = document.querySelector("margin-notes").shadowRoot;
    const [r] = getSelection().getComposedRanges({ shadowRoots: [sr] });
    const range = document.createRange();
    range.setStart(r.startContainer, r.startOffset);
    range.setEnd(r.endContainer, r.endOffset);
    return String(range);
  });
const words = await picked();
await at(903);
await page.waitForTimeout(400);
await at(203);
await page.waitForTimeout(400);
ok(words.length > 3 && (await picked()) === words, "words you selected in a note stay selected", [words, await picked()]);

// 4) You're writing to the AI and press a note's title: your cursor stays where you were
await page.click(".ProseMirror");
await page.keyboard.type("a");
await at(203);
await page.waitForTimeout(400);
const title = await page.evaluate(() => {
  const b = document.querySelector("margin-notes").shadowRoot.querySelector('.card[data-id="n20"] .title b').getBoundingClientRect();
  return [b.x + 10, b.y + b.height / 2];
});
await page.mouse.click(...title);
await page.waitForTimeout(300);
await at(903);
await page.waitForTimeout(400);
await page.keyboard.type("b");
const own = await page.evaluate(() => document.querySelector(".ProseMirror").textContent);
ok(own === "ab", "pressing a note while you write to the AI leaves your cursor where it was", own);
await ctx.close();
