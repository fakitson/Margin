// Isolated test for the notes bar (src/notes-bar.js). No extension, no network:
// opens test/bar-harness.html over file:// and drives the bar with fake notes.
// Run: node test/e2e-bar.mjs   (screenshots land in test/out/)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const url = pathToFileURL(path.join(here, "bar-harness.html")).href;

const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) process.exitCode = 1;
};

const C = ["#c96442", "#2f7d6d", "#5b5bd6", "#b5832a", "#b8487a", "#3b7bbf"];
const SAMPLE = [
  { id: "n1", color: C[0], title: "Where does the minus sign come from?", quote: "$M(x) = -P(L - x)$" },
  { id: "n2", color: C[1], title: "Why are both constants zero?", quote: "At the wall: $v(0) = 0$ and $v'(0) = 0$, so $C_1 = C_2 = 0$", pinned: true },
  { id: "n3", color: C[2], title: "Can you explain this more simply, like I'm reviewing for the exam tomorrow morning?", quote: "$EI\\,v''(x) = M(x)$", focused: true },
  { id: "n4", color: C[0], title: "What is EI physically?", quote: "where $E$ is Young's modulus and $I$ the second moment of area" },
  { id: "n5", color: C[3], title: "Why does doubling L make it 8× bigger?", quote: "$\\delta_{max} = \\frac{PL^3}{3EI}$", busy: true },
  { id: "n6", color: C[4], title: "Is this the same as the slope?", quote: "Integrate once: $EI\\,v'(x) = -P(Lx - \\tfrac{x^2}{2}) + C_1$", hidden: true },
  { id: "n7", color: C[1], title: "Units check?", quote: "So the tip deflection is $PL^3/3EI$ downward.", error: "Claude didn't answer. Try again." },
  { id: "n8", color: C[2], title: "Where did the 1/2 come from?", quote: "$\\int x\\,dx = \\frac{x^2}{2}$" },
];
const sample = () => SAMPLE.map((n) => ({ busy: false, error: null, pinned: false, hidden: false, focused: false, ...n }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  window.copied = null;
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => void (window.copied = t) } });
});
const page = await ctx.newPage();
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(url);

// Playwright CSS locators pierce the open shadow root.
const pill = page.locator(".mb-pill");
const tray = page.locator(".mb-tray");
const items = page.locator(".mb-item:not([hidden])");
const calls = () => page.evaluate(() => window.calls.splice(0));
const setNotes = (list) => page.evaluate((l) => window.setNotes(l), list);
const isOpen = () => page.evaluate(() => window.bar.isOpen());
// ⋯: what's in it, by its whole name (a tile shows one word of it); press(name) opens it and picks one
const more = page.locator(".mb-more");
const pop = page.locator(".mb-pop");
const tools = page.locator(".mb-pop .mb-tool:not([hidden])");
const popOn = () => page.evaluate(() => window.shadowRootEl.querySelector(".mb-bar").classList.contains("mb-more-open"));
const openMore = async () => {
  if (!(await popOn())) await more.click();
  await page.waitForTimeout(180);
};
const whole = () => tools.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label") || b.innerText.trim()));
const press = async (name) => {
  await openMore();
  const i = (await whole()).indexOf(name);
  if (i < 0) throw new Error(`⋯ has no "${name}": ${(await whole()).join(", ")}`);
  await tools.nth(i).click();
  await page.waitForTimeout(60);
};
const word = (cls) => page.locator(cls).innerText(); // what's written on it
const popShut = () => page.waitForFunction(() => !window.shadowRootEl.querySelector(".mb-bar").classList.contains("mb-more-open"), null, { timeout: 4000 });
// the buttons between the top of the panel and the first note
const above = (p = page) =>
  p.evaluate(() => {
    const tray = window.shadowRootEl.querySelector(".mb-tray");
    const first = tray.querySelector(".mb-item:not([hidden])");
    return [...tray.querySelectorAll("button")].filter((b) => b.checkVisibility() && b.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).map((b) => b.textContent.trim() || b.getAttribute("aria-label"));
  });

// ---- empty state ----
ok((await pill.innerText()).trim() === "Margin", "empty: the pill just says Margin (the welcome card and the line hint teach the double-click)");
await pill.click();
ok(await tray.isVisible(), "empty: tray opens on click");
ok(await page.locator(".mb-empty").isVisible(), "empty: empty state shown");
ok((await page.locator(".mb-empty").innerText()).includes("Double-click any line of an answer to ask about it"), "empty: says how to start");
await openMore();
ok(JSON.stringify(await tools.allInnerTexts()) === '["Notes from all chats","Settings"]', `empty: ⋯ has only what works without notes (${(await tools.allInnerTexts()).join(", ")})`);
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
ok(!(await pop.isVisible()) && (await isOpen()), "Esc closes ⋯ first, the list stays");
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
ok(!(await isOpen()) && !(await tray.isVisible()), "Esc closes the tray (focus inside the bar)");

// ---- counts ----
await setNotes(sample().slice(0, 1));
ok(/Margin\s*·\s*1 note\b/.test(await pill.innerText()), "pill: '1 note' singular");
await setNotes(sample());
ok(/Margin\s*·\s*8 notes/.test(await pill.innerText()), "pill: '8 notes'");
ok((await pill.innerText()).includes("▴"), "pill: has the ▴ caret");
ok(await page.locator(".mb-bar.mb-busy").count() === 1, "pill: busy pulse while a note is thinking");

// ---- open / close ----
await pill.click();
await page.waitForTimeout(250);
ok(await tray.isVisible(), "tray opens on pill click");
ok((await pill.getAttribute("aria-expanded")) === "true", "pill aria-expanded=true when open");
await page.locator(".mb-shut").click();
await page.waitForTimeout(250);
ok(!(await tray.isVisible()), "close (▾) button closes");
await pill.click();
await pill.click();
await page.waitForTimeout(250);
ok(!(await isOpen()), "pill click toggles closed again");
await pill.click();
await page.mouse.click(300, 300);
await page.waitForTimeout(250);
ok(!(await isOpen()), "click on the page outside closes the tray");
await page.evaluate(() => window.bar.open());
await page.evaluate(() => document.body.focus());
await page.keyboard.press("Escape");
ok(!(await isOpen()), "Esc closes the tray (focus on the page)");
await page.evaluate(() => window.bar.open());
ok(await isOpen(), "bar.open() opens");

// ---- list ----
const titles = await page.locator(".mb-item .mb-q").allInnerTexts();
ok(JSON.stringify(titles) === JSON.stringify(SAMPLE.map((n) => n.title)), "list: reading order and titles");
const q5 = await page.locator('.mb-item[data-id="n5"] .mb-quote').innerText();
ok(!q5.includes("$") && q5.includes("PL³") && !q5.includes("\\frac"), `list: math quote shown as plain text (${q5})`);
const qStyle = await page.locator('.mb-item[data-id="n3"] .mb-q').evaluate((e) => [getComputedStyle(e).webkitLineClamp, e.scrollHeight > e.clientHeight, e.clientHeight]);
ok(qStyle[0] === "2" && qStyle[2] > 20 && qStyle[2] <= 40, `list: long title wraps to at most two lines (${qStyle.join(", ")})`);
ok(await page.locator('.mb-item[data-id="n3"]').evaluate((e) => e.classList.contains("mb-focused")), "list: focused note highlighted");
ok(await page.locator(".mb-count").innerText() === "8 notes", "under the title: how many notes");
{
  // "2 questions" and the like stay on one line, and maths reads as maths
  await page.evaluate(() => {
    window.notes[0].questions = 2;
    window.notes[7].quote = "$\\int_{-\\sqrt n}^\\infty e^{g_n(x)}dx \\longrightarrow \\int_{-\\infty}^\\infty e^{-x^2/2}dx$";
    window.bar.update();
  });
  const qs = page.locator('.mb-item[data-id="n1"] .mb-qs');
  const box = await qs.boundingBox();
  ok((await qs.innerText()) === "2 questions" && box.height < 22, `a note with a follow-up says "2 questions", on one line (${Math.round(box.height)}px)`);
  const q8 = await page.locator('.mb-item[data-id="n8"] .mb-quote').innerText();
  ok(q8.includes("√n") && q8.includes("→") && !/sqrt|longrightarrow/.test(q8), `maths in the list reads as maths (${q8})`);
  await page.evaluate(() => {
    window.notes[0].questions = 1;
    window.bar.update();
  });
}

// ---- indicators ----
ok((await page.locator('.mb-item[data-id="n5"] .mb-status .swirl').count()) === 1 && (await page.locator('.mb-item[data-id="n5"] .mb-status').innerText()).trim() === "", "status: busy shows the small swirling dots, no words");
ok((await page.locator('.mb-item[data-id="n7"] .mb-st-err').innerText()) === "!", "status: error shows !");
ok((await page.locator('.mb-item[data-id="n7"] .mb-st-err').getAttribute("title")).includes("didn't answer"), "status: error message in tooltip");
ok((await page.locator('.mb-item[data-id="n2"] .mb-status').innerText()).includes("📌"), "status: pinned shows 📌");
ok((await page.locator('.mb-item[data-id="n6"] .mb-status').innerText()).includes("hidden"), "status: hidden shows 'hidden'");
ok((await page.locator('.mb-item[data-id="n1"] .mb-status').innerText()) === "", "status: plain note has no status");

// ---- levels: sections, progress, tick, ask ----
const ids = () => items.evaluateAll((els) => els.map((e) => e.dataset.id));
ok(!(await page.locator(".mb-prog").isVisible()) && !(await page.locator(".mb-sec-h").first().isVisible()), "nothing sorted: a plain list, no sections or progress");
await page.evaluate(() => {
  const lv = { n1: "focus", n4: "focus", n2: "review", n8: "got" };
  window.notes.forEach((n) => (n.level = lv[n.id]));
  window.bar.update();
});
ok(JSON.stringify(await ids()) === '["n1","n4","n2","n3","n5","n6","n7","n8"]', "sections in order: Focus, Review, not sorted, Got it");
ok(JSON.stringify(await page.locator(".mb-sec:not([hidden]) .mb-sec-name").allInnerTexts()) === '["Focus","Review","Not sorted","Got it"]', "section headers name each level");
ok((await page.locator(".mb-prog-txt").innerText()).includes("1 of 8"), `progress: 1 of 8 got it (${await page.locator(".mb-prog-txt").innerText()})`);
ok(!(await page.locator(".mb-send").isVisible()) && !(await page.locator(".mb-sec-act.mb-ask").count()), "nothing stuck: no Send to chat (and the Focus section has no separate Ask)");
await page.evaluate(() => {
  window.notes.forEach((n) => (n.stuck = n.level === "focus"));
  window.bar.update();
});
ok((await page.locator(".mb-send").innerText()) === "Send to chat" && /stuck on 2/.test(await page.locator(".mb-sub").innerText()), "stuck notes: Send to chat at the top, and how many");
await openMore();
ok(await page.locator(".mb-stuck").isVisible(), "...and ⋯ has what you're stuck on, as a file");
await page.keyboard.press("Escape");
await calls();
await page.locator(".mb-send").click();
ok(JSON.stringify(await calls()) === '[["sendToChat"]]', "Send to chat fires sendToChat");
ok(await page.locator(".mb-sec-act.mb-settle").isVisible() && (await page.locator(".mb-send").innerText()) === "Send to chat again" && (await page.locator(".mb-settle").innerText()) === "Mark all got it", "after sending: Send to chat again, and Mark all got it in one tap");
await page.locator('.mb-item[data-id="n3"]').hover();
await page.locator('.mb-item[data-id="n3"] .mb-tick').click();
ok(JSON.stringify(await calls()) === '[["setLevel","n3","got"]]', "the row's ✓ ticks a note off");
ok(JSON.stringify(await ids()).endsWith('"n3","n8"]'), "and it moves to Got it, in reading order");
await page.evaluate(() => {
  window.notes.forEach((n) => ((n.level = "got"), (n.stuck = false)));
  window.bar.update();
});
ok(/All 8 green/.test(await page.locator(".mb-prog-txt").innerText()) && !(await page.locator(".mb-next").isVisible()), "all green: says so, and there's nothing left to press");
await page.evaluate(() => {
  window.notes.forEach((n) => (n.level = undefined, n.askedAt = 0));
  window.trash = [{ id: "t1", title: "Old note about torque", quote: "x" }];
  window.bar.update();
});
// ---- topics: notes on the same thing sit together; Send to chat works without colours ----
ok(!(await page.locator(".mb-topic").count()), "no topics yet: no topic labels");
await page.evaluate(() => {
  window.notes.forEach((n, i) => (n.topic = `Topic ${i}`));
  window.bar.update();
});
ok(!(await page.locator(".mb-topic").count()) && JSON.stringify(await ids()) === '["n1","n2","n3","n4","n5","n6","n7","n8"]', "a topic for every single note: no labels, a plain list");
await page.evaluate(() => {
  const t = { n1: "Bending moment", n2: "Boundary conditions", n4: "Bending moment", n8: "Boundary conditions" };
  window.notes.forEach((n) => (n.topic = t[n.id] || ""));
  window.bar.update();
});
ok(JSON.stringify(await ids()) === '["n1","n4","n2","n8","n3","n5","n6","n7"]' && JSON.stringify(await page.locator(".mb-topic:not([hidden]) .mb-topic-name").allInnerTexts()) === '["Bending moment","Boundary conditions","Other"]', `two topics: notes on the same topic sit together, in the order they came up, then Other (${(await ids()).join(",")})`);
ok(!(await page.locator(".mb-next").isVisible()) && !(await page.locator(".mb-prog").isVisible()), "nothing sorted and nothing stuck: no buttons and no bar at the top");
await page.evaluate(() => {
  window.notes.forEach((n) => (n.stuck = n.id === "n4" || n.id === "n2"));
  window.bar.update();
});
ok((await page.locator(".mb-send").isVisible()) && /stuck on 2/.test(await page.locator(".mb-prog-stuck").innerText()) && !(await page.locator(".mb-prog-bar").isVisible()) && !(await page.locator(".mb-prog-txt").isVisible()), `nothing sorted: Send to chat still shows, with how many you got stuck on (${await page.locator(".mb-prog").innerText()})`);
await page.screenshot({ path: path.join(out, "bar-topics.png") });
await calls();
await page.locator(".mb-topic", { hasText: "Bending moment" }).hover();
await page.locator(".mb-topic", { hasText: "Bending moment" }).locator(".mb-topic-send").click();
ok(JSON.stringify(await calls()) === '[["sendToChat","Bending moment"]]' && !(await page.locator(".mb-topic", { hasText: "Other" }).locator(".mb-topic-send").isVisible()), "a topic with stuck notes: Send on its label sends just that topic");
await page.locator(".mb-search input").fill("constants");
await page.waitForTimeout(250);
ok(JSON.stringify(await page.locator(".mb-topic:not([hidden]) .mb-topic-name").allInnerTexts()) === '["Boundary conditions"]', "search: a topic's label goes when none of its notes match");
await page.locator(".mb-search input").fill("");
await page.waitForTimeout(250);
await page.evaluate(() => {
  window.notes.forEach((n) => ((n.topic = ""), (n.stuck = false), (n.askedAt = 0)));
  window.bar.update();
});
ok(!(await page.locator(".mb-topic").count()), "topics gone: the labels go too");
// ---- recently deleted ----
ok((await page.locator(".mb-trash-t").innerText()).includes("Recently deleted · 1"), "Recently deleted shows at the bottom");
await page.locator(".mb-trash-t").click();
await page.locator(".mb-restore").click();
{ const rc = await calls(); const vis = await page.locator(".mb-trash").isVisible(); ok(JSON.stringify(rc) === `[["restore","t1"]]` && !vis, `Restore brings a note back (${JSON.stringify(rc)} ${vis})`); }

// ---- actions ----
await calls();
await page.locator('.mb-item[data-id="n4"] .mb-main').click();
let c = await calls();
ok(JSON.stringify(c) === '[["jump","n4"]]', "jump fires with the clicked id");
ok(await page.locator('.mb-item[data-id="n4"]').evaluate((e) => e.classList.contains("mb-focused")), "focus highlight follows the host's focused note");
ok(await isOpen(), "tray stays open after a jump on a wide screen");
await page.locator('.mb-item[data-id="n2"]').hover();
await page.waitForTimeout(200);
ok((await page.locator('.mb-item[data-id="n2"] .mb-acts').evaluate((e) => getComputedStyle(e).opacity)) === "1", "hover reveals the row actions");
await page.locator('.mb-item[data-id="n8"]').hover();
await page.locator('.mb-item[data-id="n8"] .mb-del').click();
c = await calls();
ok(JSON.stringify(c) === '[["remove","n8"]]', "one click deletes (it goes to Recently deleted)");
ok((await page.locator('.mb-item[data-id="n8"]').count()) === 0 && /7 notes/.test(await pill.innerText()), "removed note leaves the list and the count");
// ---- ⋯: everything else, each named by what happens ----
await openMore();
const NAMES = ["Fold all notes", "Hide all notes", "Copy all notes", "Delete notes…", "Share a summary", "Study sheet to print", "Notes from all chats", "Settings"];
ok(JSON.stringify(await whole()) === JSON.stringify(NAMES), `⋯ in Study mode (${(await whole()).join(", ")})`);
{
  const inside = await page.evaluate(() => {
    const r = window.shadowRootEl.querySelector(".mb-pop").getBoundingClientRect();
    const all = [...window.shadowRootEl.querySelectorAll(".mb-pop .mb-tool:not([hidden])")];
    const box = (e) => e.getBoundingClientRect();
    const tiles = all.filter((e) => e.closest(".mb-tiles"));
    const cut = all.filter((e) => e.lastChild.scrollWidth > e.clientWidth + 1).map((e) => e.innerText);
    return { in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, words: tiles.map((e) => e.innerText.trim()), beside: new Set(tiles.map((e) => Math.round(box(e).top))).size, wide: tiles.map((e) => Math.round(box(e).width)), rows: [...new Set(all.filter((e) => !tiles.includes(e)).map((e) => Math.round(box(e).height)))], cut };
  });
  ok(inside.in && inside.rows.length === 1 && !inside.cut.length, `the menu is inside the window, every other thing on a line of its own (${JSON.stringify(inside)})`);
  ok(inside.words.join() === "Fold,Hide,Copy,Delete…" && inside.beside === 1 && Math.min(...inside.wide) >= 56, `what you do with all your notes is on top, side by side: ${inside.words.join(" · ")}`);
}
await page.keyboard.press("Escape");
await calls();
await page.evaluate(() => {
  window.notes[1].moved = true;
  window.bar.update();
});
await press("Put notes back");
ok(JSON.stringify(await calls()) === '[["tidy"]]' && !(await popOn()), "Put notes back: only there once you've moved one, and the menu closes");
await page.evaluate(() => {
  window.notes[1].moved = false;
  window.bar.update();
});
await press("Fold all notes");
await openMore();
ok(!(await whole()).includes("Put notes back") && (await word(".mb-fold")) === "Unfold", "Fold becomes Unfold");
await press("Unfold all notes");
await openMore();
ok((await word(".mb-fold")) === "Fold", "and back");
await press("Hide all notes");
await openMore();
ok((await word(".mb-hide")) === "Show", "Hide becomes Show");
await press("Show all notes");
c = await calls();
ok(JSON.stringify(c) === '[["foldAll"],["unfoldAll"],["setAllHidden",true],["setAllHidden",false]]', "foldAll / unfoldAll / setAllHidden(true, false) fire");
for (const [name, call] of [["Share a summary", "shareFindings"], ["Study sheet to print", "studySheet"], ["Notes from all chats", "allNotes"]]) {
  await press(name);
  ok(JSON.stringify(await calls()) === `[["${call}"]]`, `${name}: ${call}`);
}
await page.evaluate(() => window.bar.setAllHidden(true));
await openMore();
ok((await word(".mb-hide")) === "Show", "bar.setAllHidden(true) reflected in the menu");
await page.evaluate(() => window.bar.setAllHidden(false));
// Every note hidden: folding would change nothing you can see, so it rests.
await page.evaluate(() => window.bar.setFoldable(false));
ok((await page.locator(".mb-fold").isDisabled()) && /hidden/i.test(await page.locator(".mb-fold").getAttribute("title")), "Fold rests while every note is hidden, and says why");
{
  const fill = (cls) => page.locator(cls).evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b.lastChild).opacity].join(" "));
  ok((await fill(".mb-fold")) !== (await fill(".mb-copy")), `...and looks it (${await fill(".mb-fold")}, the others ${await fill(".mb-copy")})`);
}
await page.evaluate(() => window.bar.setFoldable(true));
ok(!(await page.locator(".mb-fold").isDisabled()), "...and comes back when notes are shown");
await page.keyboard.press("Escape");
// by keyboard: Enter opens it on the first tile, ← → go along the tiles, ↓ below them and ↑ back,
// End goes last, Esc goes back to ⋯
{
  const on = () => page.evaluate(() => window.shadowRootEl.activeElement?.getAttribute("aria-label") || window.shadowRootEl.activeElement?.textContent.trim());
  await more.focus();
  const seen = [];
  for (const key of ["Enter", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp", "ArrowLeft", "End"]) {
    await page.keyboard.press(key);
    seen.push(await on());
  }
  await page.keyboard.press("Escape");
  const want = [NAMES[0], NAMES[1], NAMES[4], NAMES[5], NAMES[4], NAMES[0], "Settings", "Settings"];
  ok(JSON.stringify(seen) === JSON.stringify(want) && /^More/.test(await on()) && !(await popOn()) && (await isOpen()), `⋯ by keyboard: ${[...seen, await on()].join(" → ")}`);
}

// ---- deleting several at once: pick them, or all, and off they go to Recently deleted ----
{
  await page.evaluate(() => (window.trash = []));
  await setNotes(sample());
  await calls();
  const bar = page.locator(".mb-bar");
  const picking = () => bar.evaluate((e) => e.classList.contains("mb-picking"));
  const asks = () => page.locator(".mb-pick-yes").isVisible();
  const said = () => page.locator(".mb-count").innerText();
  const go = page.locator(".mb-pick-go");
  const all = page.locator(".mb-pick-all");
  const main = (id) => page.locator(`.mb-item[data-id="${id}"] .mb-main`);
  const chosen = () => page.locator(".mb-item.mb-picked").evaluateAll((l) => l.map((e) => e.dataset.id).join(" "));
  const tops = () => page.locator(".mb-item").evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)).join(" "));
  await page.waitForTimeout(300);
  const before = await tops();
  await press("Delete notes…");
  await page.waitForTimeout(320);
  ok((await picking()) && (await page.locator(".mb-title").innerText()) === "Select notes" && (await said()) === "None selected", `Delete notes… lets you pick (${await said()})`);
  ok((await tops()) === before, "...and nothing in the list moves");
  ok((await go.isDisabled()) && (await go.innerText()) === "Delete" && !(await more.isVisible()) && !(await page.locator(".mb-del, .mb-hide-one").evaluateAll((l) => l.some((e) => e.checkVisibility()))), "...with nothing picked there's nothing to delete, and no other buttons in the way");
  ok((await page.locator('.mb-main[role="checkbox"][aria-checked="false"]').count()) === 8, "...every note is a checkbox now");
  await main("n1").click();
  await main("n4").click();
  ok((await chosen()) === "n1 n4" && (await said()) === "2 of 8 selected" && (await go.innerText()) === "Delete 2 notes", `a click picks a note (${await chosen()}: ${await said()}, "${await go.innerText()}")`);
  ok(!(await calls()).length && (await main("n4").getAttribute("aria-checked")) === "true", "...and doesn't jump to it");
  await main("n1").click();
  await main("n3").click();
  await go.click();
  c = await calls();
  ok(JSON.stringify(c) === '[["removeMany",["n3","n4"]]]' && !(await asks()), `a few notes go at once, without a question (${JSON.stringify(c)})`);
  ok(!(await picking()) && (await items.count()) === 6 && (await page.locator(".mb-title").innerText()) === "Notes in this chat" && !(await page.locator(".mb-main[role]").count()) && (await more.isVisible()), "...and the list is the usual one again");
  await main("n2").click();
  ok(JSON.stringify(await calls()) === '[["jump","n2"]]', "...where a click goes to the note");

  // like files on your computer: Ctrl (⌘) or Shift and a click
  await main("n2").click({ modifiers: ["ControlOrMeta"] });
  ok((await picking()) && (await chosen()) === "n2" && !(await calls()).length, "Ctrl (⌘) and a click on a note picks it, right from the list");
  await main("n7").click({ modifiers: ["Shift"] });
  ok((await chosen()) === "n2 n5 n6 n7", `Shift and a click picks all the way there (${await chosen()})`);
  await main("n5").click();
  ok((await chosen()) === "n2 n6 n7", "a click on a picked one takes it back");

  // all of them: it asks, once
  await all.click();
  ok((await said()) === "All 6 selected" && (await all.innerText()) === "Select none", `Select all (${await said()})`);
  await all.click();
  ok((await said()) === "None selected" && (await go.isDisabled()), "...and none");
  await all.click();
  const at = await go.boundingBox();
  const double = async (x) => {
    await page.mouse.click(at.x + x, at.y + at.height / 2, { clickCount: 2, delay: 5 });
    await page.waitForTimeout(80);
  };
  await double(at.width - 30);
  ok((await asks()) && !(await calls()).length && (await page.locator(".mb-pick-ask").innerText()) === "Delete all 6 notes?", "every note of the chat: it asks first, and a double-click is no yes");
  await page.waitForTimeout(400);
  await page.locator(".mb-pick-no").click();
  ok(!(await asks()) && (await picking()) && (await said()) === "All 6 selected", "Keep them: back to picking, nothing lost");
  const no = await go.boundingBox().then((b) => b.width - 130);
  await double(no);
  ok((await asks()) && (await page.locator(".mb-pick-no").boundingBox()).x < at.x + no, "...nor is a double-click a no");
  await page.waitForTimeout(400);
  await main("n5").click();
  ok(!(await asks()) && (await go.innerText()) === "Delete 5 notes", "keep one after all, and there's no question any more");
  await main("n5").click();
  await go.click();
  await page.waitForTimeout(400);
  await page.locator(".mb-pick-yes").click();
  c = await calls();
  ok(JSON.stringify(c) === '[["removeMany",["n1","n2","n5","n6","n7","n8"]]]' && !(await items.count()) && !(await picking()), `Delete all: they're gone (${JSON.stringify(c)})`);

  // Recently deleted: all back at once, and "for good" asks
  const openTrash = async () => (await page.locator(".mb-trow").first().isVisible()) || page.locator(".mb-trash-t").click();
  await openTrash();
  ok((await page.locator(".mb-trow").count()) === 8 && (await page.locator(".mb-trow").first().isVisible()), "...into Recently deleted, all of them");
  await page.locator(".mb-trash-empty").click();
  await page.waitForTimeout(400);
  ok(!(await calls()).length && (await page.locator(".mb-trash-empty").innerText()) === "Delete for good?", "Empty asks first, on the button itself");
  await page.locator(".mb-restore-all").click();
  ok(JSON.stringify(await calls()) === '[["restoreAll"]]' && (await items.count()) === 8, "Restore all puts them back");
  await page.evaluate(() => {
    window.trash = [{ id: "t9", title: "An old one" }];
    window.bar.update();
  });
  await openTrash();
  ok(!(await page.locator(".mb-restore-all").count()), "(one deleted note: Restore is enough)");
  await page.locator(".mb-trash-empty").dblclick();
  ok(!(await calls()).length, "...a double-click on Empty doesn't empty it");
  await page.waitForTimeout(400);
  await page.locator(".mb-trash-empty").click();
  ok(JSON.stringify(await calls()) === '[["emptyTrash"]]', "...the second click does");

  // "all about X": search, then all you see
  await setNotes(sample());
  await press("Delete notes…");
  await main("n7").click();
  await page.locator(".mb-search input").fill("minus");
  await all.click();
  ok((await said()) === "2 of 8 selected" && (await all.innerText()) === "Select none", `with a search, Select all takes what you see, and what you'd picked stays picked (${await said()})`);
  await page.locator(".mb-search input").focus();
  await page.keyboard.press("Backspace");
  ok((await page.locator(".mb-search input").inputValue()) === "minu" && !(await calls()).length, "...⌫ in the search is for the search");
  await page.keyboard.press("Escape");
  ok((await chosen()) === "n1 n7" && (await picking()), "...Esc clears the search first");
  await page.evaluate(() => window.setNotes(window.notes.filter((n) => n.id !== "n1")));
  ok((await said()) === "1 of 7 selected", "a note deleted elsewhere meanwhile isn't counted");

  // by keyboard
  await main("n2").focus();
  await page.keyboard.press("Space");
  ok((await chosen()) === "n2 n7", "Space picks the note you're on");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  ok((await asks()) && !(await calls()).length, "Ctrl+A and Delete: it asks");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Enter");
  ok(!(await calls()).length, "...and Enter right after doesn't delete anything");
  await page.waitForTimeout(400);
  if (await asks()) await page.keyboard.press("Escape");
  ok(!(await asks()) && (await picking()), "Esc: back to picking");
  await page.keyboard.press("Escape");
  ok(!(await picking()) && (await isOpen()), "...Esc: back to the list");
  await page.keyboard.press("Escape");
  ok(!(await isOpen()), "...Esc: the list closes");
  await pill.click();
  await press("Delete notes…");
  await main("n2").click();
  await page.mouse.click(300, 300);
  await pill.click();
  ok(!(await picking()) && (await isOpen()), "closed and opened again, the list is the usual one");
  await setNotes([]);
  await openMore();
  ok((await whole()).join() === "Notes from all chats,Settings", `no notes: nothing to fold, copy or delete in ⋯ (${(await whole()).join(", ")})`);
  const line = await tools.first().evaluate((b) => getComputedStyle(b.parentElement).borderTopWidth);
  ok(line === "0px", `...and no line left over at the top of it (${line})`);
  await page.keyboard.press("Escape");

  // in a small window everything is still on one line
  await setNotes(sample());
  await page.setViewportSize({ width: 320, height: 600 });
  await press("Delete notes…");
  await all.click();
  const row = await page.evaluate(() => {
    const at = (q) => window.shadowRootEl.querySelector(q).getBoundingClientRect();
    const [t, a, b, box] = [".mb-title", ".mb-pick-all", ".mb-pick-off", ".mb-tray"].map(at);
    return { line: Math.abs(t.top + t.height / 2 - a.top - a.height / 2) < 4 && t.height < 26, order: t.right <= a.left && a.right <= b.left && b.right <= box.right, title: window.shadowRootEl.querySelector(".mb-title").scrollWidth <= Math.ceil(t.width) + 1 };
  });
  ok(row.line && row.order && row.title && /^none$/i.test(await all.innerText()), `320 px: title, None and Cancel fit side by side (${JSON.stringify(row)})`);
  await go.click();
  const foot = await page.locator(".mb-pick-row").evaluate((e) => {
    const [ask, no, yes] = [".mb-pick-ask", ".mb-pick-no", ".mb-pick-yes"].map((q) => e.querySelector(q).getBoundingClientRect());
    return { over: e.scrollWidth - e.clientWidth, ask: Math.round(ask.height), above: ask.bottom <= no.top, side: no.top === yes.top && no.right < yes.left };
  });
  ok(foot.over <= 0 && foot.ask < 22 && foot.above && foot.side, `...and the question is on one line, above its two buttons (${JSON.stringify(foot)})`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 800 });
  await setNotes(sample().filter((n) => n.id !== "n8"));
  await calls();
}
if (!(await isOpen())) await pill.click();

// ---- search (shows from 8 notes: with fewer you see them all) ----
const search = page.locator(".mb-search input");
ok(!(await search.isVisible()), "7 notes: no search field, you see them all");
await setNotes(sample());
ok(await search.isVisible(), "8 notes: a search field");
await search.fill("constants");
ok(JSON.stringify(await page.locator(".mb-item:not([hidden])").evaluateAll((r) => r.map((x) => x.dataset.id))) === '["n2"]', "search finds a note by its title");
await search.fill("young modulus");
ok(JSON.stringify(await page.locator(".mb-item:not([hidden])").evaluateAll((r) => r.map((x) => x.dataset.id))) === '["n4"]', "search matches every word, in the quote too");
await search.fill("photosynthesis");
ok((await items.count()) === 0 && (await page.locator(".mb-nomatch").isVisible()), "no match: says so");
await search.press("Escape");
ok((await search.inputValue()) === "" && (await isOpen()) && (await items.count()) === 8, "first Esc clears the search and keeps the list open");
await search.fill("slope");
await search.press("ArrowDown");
ok(await page.evaluate(() => window.shadowRootEl.activeElement?.closest(".mb-item")?.dataset.id === "n6"), "ArrowDown from search goes to the first match");
await search.fill("");
await calls();
await press("Copy all notes");
c = await calls();
const copied = await page.evaluate(() => window.copied);
ok(JSON.stringify(c) === '[["exportMarkdown"]]' && copied && copied.includes("**Q:** Where does the minus sign come from?"), "Copy all notes puts them on the clipboard");
ok((await word(".mb-copy")) === "Copied" && (await whole()).includes("Copied"), "...and says Copied, also to who can't see it");
await popShut();
await openMore();
ok((await word(".mb-copy")) === "Copy", "...then the menu closes, and its word is back");
// closed and opened again right after: it stays open (the "Copied" from before doesn't close it)
await press("Copy all notes");
await more.click();
await openMore();
await page.waitForTimeout(1300);
ok((await popOn()) && (await word(".mb-copy")) === "Copy", "opened again right after Copied: the menu stays open, with its own words");
await page.keyboard.press("Escape");
await calls();
// Clipboard API blocked: quiet fallback, no exception.
await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"))));
await press("Copy all notes");
await popShut();
ok(errors.length === 0, "clipboard fallback throws nothing");
await calls();

// ---- keyboard ----
await page.locator('.mb-item[data-id="n1"] .mb-main').focus();
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
c = await calls();
ok(JSON.stringify(c) === '[["jump","n2"]]', "keyboard: ArrowDown + Enter jumps to the next note");

// ---- notice + badge ----
await page.evaluate(() => window.bar.setNotice({ text: "Update available", badge: "update", action: { label: "v0.9.0", run: () => window.calls.push(["notice"]) } }));
ok(await page.locator(".mb-notice").isVisible(), "notice shows in the tray");
ok((await page.locator(".mb-notice").innerText()).includes("Update available"), "notice text");
ok(await page.locator(".mb-badge").isVisible() && (await page.locator(".mb-badge").innerText()) === "update", "notice badge on the pill");
await page.locator(".mb-notice-act").click();
ok(JSON.stringify(await calls()) === '[["notice"]]', "notice action runs");
ok(!(await page.locator(".mb-notice-x").isVisible()), "what needs you can't be waved away");
await page.evaluate(() => window.bar.setNotice(null));
ok(!(await page.locator(".mb-notice").isVisible()) && !(await page.locator(".mb-badge").isVisible()), "setNotice(null) clears notice and badge");
await page.evaluate(() => window.bar.setNotice({ text: "25 questions asked beside the line", quiet: true, action: { label: "Share", run() {} }, close: () => window.calls.push(["seen"]) }));
{
  const n = await page.locator(".mb-notice").boundingBox();
  const l = await page.locator(".mb-list").boundingBox();
  ok(n.y >= l.y + l.height - 1 && !(await page.locator(".mb-badge").isVisible()), "good news waits quietly at the foot of the list, no badge");
  await page.locator(".mb-notice-x").click();
  ok(!(await page.locator(".mb-notice").isVisible()) && JSON.stringify(await calls()) === '[["seen"]]', "...and ✕ puts it away for good");
}

// ---- screenshots: light ----
await page.evaluate(() => window.bar.close());
await setNotes(sample());
await page.evaluate(() => window.bar.setNotice({ text: "Margin v0.9.0 is out.", badge: "update", action: { label: "Update", run() {} } }));
await page.evaluate(() => window.bar.open());
await page.waitForTimeout(300);
await page.locator('.mb-item[data-id="n4"]').hover();
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(out, "bar-light.png") });
await page.evaluate(() => window.bar.setNotice(null));
await page.mouse.move(10, 10);

// ---- dark ----
await page.evaluate(() => window.setDark(true));
const darkBg = await tray.evaluate((e) => getComputedStyle(e).backgroundColor);
ok(darkBg === "rgba(42, 41, 39, 0.95)", `dark: tray uses the dark glass colour (${darkBg})`);
await page.locator('.mb-item[data-id="n2"]').hover();
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(out, "bar-dark.png") });
await page.evaluate(() => window.setDark(false));
ok((await tray.evaluate((e) => getComputedStyle(e).backgroundColor)) === "rgba(255, 254, 251, 0.94)", "light: tray uses the light glass colour");

// ---- 200 notes: cheap updates, list scrolls ----
const many = Array.from({ length: 200 }, (_, i) => ({
  id: `m${i}`, color: C[i % C.length], title: `Question number ${i + 1} about this line?`, quote: `Line ${i + 1}: $x_{${i}} = ${i}$`,
  busy: false, error: null, pinned: i % 17 === 0, hidden: i % 23 === 0, focused: i === 150,
}));
await setNotes(many);
ok((await page.locator(".mb-item").count()) === 200, "200 notes listed");
const perf = await page.evaluate(() => {
  const first = window.shadowRootEl.querySelector(".mb-item");
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) window.bar.update();
  const per = (performance.now() - t0) / 100;
  return { per, same: window.shadowRootEl.querySelector(".mb-item") === first };
});
ok(perf.per < 50, `update() with 200 unchanged notes: ${perf.per.toFixed(3)} ms (< 50ms)`);
ok(perf.same, "update() with no changes keeps the same DOM rows");
const perf2 = await page.evaluate(() => {
  const row = window.shadowRootEl.querySelector('.mb-item[data-id="m10"]');
  window.notes = window.notes.map((n) => (n.id === "m5" ? { ...n, busy: true } : n));
  const t0 = performance.now();
  window.bar.update();
  return { ms: performance.now() - t0, kept: window.shadowRootEl.querySelector('.mb-item[data-id="m10"]') === row };
});
ok(perf2.ms < 50 && perf2.kept, `update() with one changed note: ${perf2.ms.toFixed(2)} ms, other rows untouched`);
const scroll = await page.locator(".mb-list").evaluate((e) => {
  const can = e.scrollHeight > e.clientHeight + 100;
  const before = e.scrollTop;
  e.scrollTop = before + 400;
  return { can, moved: e.scrollTop !== before };
});
ok(scroll.can && scroll.moved, "list scrolls internally with 200 notes");
const trayBox = await tray.boundingBox();
ok(trayBox.height <= 800 * 0.6 + 2 && trayBox.y >= 0, `tray height capped at ~60vh (${Math.round(trayBox.height)}px)`);
// Reorder: reverse the notes, rows should follow.
await page.evaluate(() => window.setNotes([...window.notes].reverse()));
const firstId = await page.locator(".mb-item").first().getAttribute("data-id");
ok(firstId === "m199", "list follows a new reading order");

// ---- narrow window ----
await page.setViewportSize({ width: 360, height: 640 });
await setNotes(sample());
await page.waitForTimeout(100);
const nb = await tray.boundingBox();
ok(nb.x >= 0 && nb.x + nb.width <= 360 && nb.width >= 300, `narrow (360px): tray fits on screen (${Math.round(nb.x)}..${Math.round(nb.x + nb.width)})`);
const hasHScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
ok(!hasHScroll, "narrow: no horizontal page scroll");
await page.screenshot({ path: path.join(out, "bar-narrow.png") });
await page.locator('.mb-item[data-id="n1"] .mb-main').click();
ok(!(await isOpen()), "narrow: jumping closes the tray so the bubble is visible");
await page.setViewportSize({ width: 1280, height: 800 });

// ---- visible / destroy ----
await page.evaluate(() => window.bar.setVisible(false));
ok(!(await pill.isVisible()), "setVisible(false) hides the whole bar");
await page.evaluate(() => window.bar.setVisible(true));
ok(await pill.isVisible(), "setVisible(true) shows it again");
await page.evaluate(() => window.bar.destroy());
ok((await page.locator(".mb-bar").count()) === 0, "destroy() removes the bar");

// ---- reduced motion: no transition on the tray ----
const rm = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
const p2 = await rm.newPage();
await p2.goto(url);
const dur = await p2.locator(".mb-tray").evaluate((e) => getComputedStyle(e).transitionDuration);
ok(/^0s(, 0s)*$/.test(dur), `prefers-reduced-motion: no tray animation (${dur})`);
await rm.close();

// ---- flashcards: after the file is saved, three short steps say what Anki is and what to do ----
{
  const fc = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const p3 = await fc.newPage();
  p3.on("pageerror", (e) => errors.push(e.message));
  await p3.goto(url + "?cards");
  await p3.evaluate((l) => window.setNotes(l), sample());
  await p3.evaluate(() => window.bar.open());
  await p3.waitForTimeout(300);
  const help = p3.locator(".mb-ch");
  const flash = async () => {
    await p3.locator(".mb-more").click();
    await p3.locator(".mb-cards").click();
    await p3.waitForTimeout(200);
  };
  await p3.locator(".mb-more").click();
  ok(await p3.locator(".mb-cards").isVisible() && (await p3.locator(".mb-cards").innerText()) === "Flashcards for Anki" && (await p3.locator(".mb-cards").getAttribute("title")).includes("Anki, the free flashcard app"), "⋯ → Flashcards for Anki says in plain words what it's for");
  ok(!(await help.isVisible()), "flashcards: no steps before you ask");
  await p3.locator(".mb-more").click();
  await flash();
  ok(await help.isVisible(), "flashcards: once the file is saved, the steps show in the notes list");
  const txt = await help.innerText();
  ok(/8 flashcards saved/.test(txt) && /Anki, a free flashcard app that shows each card again just before you'd forget it/.test(txt), "...saying how many, and what Anki is, in one line");
  const steps = await help.locator(".mb-ch-steps li").allInnerTexts();
  ok(steps.length === 3 && /^Get Anki, free/.test(steps[0]) && /File → Import/.test(steps[1]) && steps[1].includes("Margin flashcards 2026-12-05.txt") && /Downloads/.test(steps[1]) && /Import.*Margin.*Study Now/.test(steps[2]), `...in three steps, naming the file (${steps.map((s) => s.slice(0, 24)).join(" | ")})`);
  const a = help.locator("a");
  ok((await a.count()) === 1 && (await a.getAttribute("href")) === "https://apps.ankiweb.net" && (await a.getAttribute("target")) === "_blank" && /noopener/.test(await a.getAttribute("rel")), "...with a link to get Anki (new tab)");
  ok(/AnkiDroid \(free\).*AnkiMobile.*\(paid\).*AnkiWeb.*\(free\)/.test(txt), "...and what to use on a phone");
  ok(await help.locator(".mb-ch-alt").isVisible() && /No Anki\? Revise/.test(txt), "...and, with Revise on, that Revise does it right here");
  await p3.evaluate(() => (window.bar.setStudy({ on: true, colors: true, quiz: false, cards: true }), window.bar.showCardsHelp()));
  ok(!(await help.locator(".mb-ch-alt").isVisible()), "...but not with Test me off");
  await p3.evaluate(() => (window.bar.setStudy({ on: true, colors: true, quiz: true, cards: true }), window.bar.showCardsHelp()));
  ok(!(await help.locator(".mb-ch-save").isVisible()), "...no second save button once it's saved");
  const tb = await p3.locator(".mb-tray").boundingBox();
  const hb = await help.boundingBox();
  ok(hb.y >= tb.y && hb.y + hb.height <= tb.y + tb.height + 1, "the steps fit inside the notes list");
  ok(!(await p3.locator(".mb-list").isVisible()), "while they show, they have the list to themselves");
  await p3.locator(".mb-tray").screenshot({ path: path.join(out, "flashcards-help-light.png") });
  await p3.evaluate(() => window.setDark(true));
  await p3.waitForTimeout(250);
  await p3.locator(".mb-tray").screenshot({ path: path.join(out, "flashcards-help-dark.png") });
  await p3.evaluate(() => window.setDark(false));
  await p3.evaluate(() => window.calls.splice(0));
  await p3.locator(".mb-ch-ok").click();
  ok(!(await help.isVisible()) && JSON.stringify(await p3.evaluate(() => window.calls.splice(0))) === '[["cardsHelpDone"]]', "Got it: the steps go, and Margin remembers");
  ok(await p3.locator(".mb-list").isVisible(), "...and your notes are back");
  await flash();
  ok(!(await help.isVisible()) && (await p3.locator(".mb-cards").innerText()) === "Saved", "after Got it, saving again just says Saved");
  await p3.waitForTimeout(1200);
  await p3.evaluate(() => window.bar.showCardsHelp());
  ok(await help.isVisible() && /8 flashcards saved/.test(await help.innerText()) && (await help.innerText()).includes("Margin flashcards 2026-12-05.txt"), "How? brings them back, for the file just saved");
  await p3.locator(".mb-ch-x").click();
  ok(!(await help.isVisible()), "✕ closes them too");
  await p3.evaluate(() => window.bar.close());
  await p3.waitForTimeout(250);
  await p3.evaluate(() => window.bar.showCardsHelp());
  await p3.waitForTimeout(250);
  ok((await p3.evaluate(() => window.bar.isOpen())) && (await help.isVisible()), "bar.showCardsHelp() (a toast's How?) opens the list on the steps");
  await p3.evaluate(() => window.bar.close());
  await p3.waitForTimeout(250);
  await p3.evaluate(() => window.bar.open());
  ok(!(await help.isVisible()), "closing the list puts the steps away");
  await fc.close();
  // before any file: the steps explain, and offer to save
  const fc2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p4 = await fc2.newPage();
  p4.on("pageerror", (e) => errors.push(e.message));
  await p4.goto(url + "?cards");
  await p4.evaluate((l) => window.setNotes(l), sample());
  await p4.evaluate(() => window.bar.open());
  await p4.evaluate(() => window.bar.showCardsHelp());
  const t4 = await p4.locator(".mb-ch").innerText();
  ok(/Flashcards for Anki/.test(t4) && /^Anki is a free flashcard app/m.test(t4) && /Margin flashcards/.test(t4) && (await p4.locator(".mb-ch-save").isVisible()), "before saving, the steps explain Anki and offer Save flashcards ↓");
  await p4.locator(".mb-ch-save").click();
  await p4.waitForTimeout(150);
  ok((await p4.locator(".mb-ch").innerText()).includes("Margin flashcards 2026-12-05.txt") && !(await p4.locator(".mb-ch-save").isVisible()), "...which saves the file and names it");
  await fc2.close();
}

// ---- roomy: few buttons before your first note (it had 17) ----
{
  const rc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p5 = await rc.newPage();
  p5.on("pageerror", (e) => errors.push(e.message));
  await p5.goto(url + "?cards&session");
  // the state you're in while revising: some notes red, one green, some due
  await p5.evaluate((l) => {
    const lv = ["focus", "focus", "focus", "got"];
    window.setNotes(l.slice(0, 4).map((n, i) => ({ ...n, focused: false, level: lv[i], stuck: i < 3, due: i < 3, key: i === 0, questions: i === 0 ? 2 : 1 })));
    window.bar.setStreak(3);
    window.bar.open();
  }, sample());
  await p5.waitForTimeout(300);
  const study = await above(p5);
  ok(study.length <= 5, `Study mode: ${study.length} buttons above the first note (${study.join(", ")})`);
  ok((await p5.locator(".mb-revise").innerText()) === "Revise 3 notes" && /^1 of 4 got it · stuck on 3$/.test((await p5.locator(".mb-sub").innerText()).trim()), `the next step, and where you are, in words (${(await p5.locator(".mb-sub").innerText()).trim()})`);
  ok(await p5.locator(".mb-streak").isVisible(), "Study mode: 🔥 with a streak");
  // a session is started from ⋯, by name; while it's on, the list says so
  await p5.evaluate(() => window.calls.splice(0));
  await p5.locator(".mb-more").click();
  await p5.locator(".mb-sess-start").click();
  await p5.keyboard.type("Thermo Chapter 5");
  await p5.keyboard.press("Enter");
  await p5.waitForTimeout(100);
  ok(JSON.stringify(await p5.evaluate(() => window.calls.splice(0))) === '[["startSession","Thermo Chapter 5"]]' && /Thermo Chapter 5/.test(await p5.locator(".mb-sess").innerText()), "⋯ → Start a study session: name it, Enter, and it's on");
  await p5.locator(".mb-sess-act", { hasText: "End" }).click();
  ok(!(await p5.locator(".mb-sess").isVisible()), "End: the row goes");

  // as you download it
  await p5.goto(url + "?simple&cards&session");
  await p5.evaluate((l) => {
    window.setNotes(l.slice(0, 4).map((n, i) => ({ ...n, focused: false, level: "focus", stuck: true, due: true, key: true, topic: i < 2 ? "A" : "B" })));
    window.bar.setStreak(9);
    window.bar.open();
  }, sample());
  await p5.waitForTimeout(300);
  const plain = await above(p5);
  ok(plain.length === 2 && /^More/.test(plain[0]) && /^Close/.test(plain[1]), `the simple version: 2 buttons above the first note (${plain.join(", ")})`);
  const extras = await p5.evaluate(() => [".mb-prog", ".mb-next", ".mb-streak", ".mb-tick", ".mb-topic", ".mb-key", ".mb-sec-h", ".mb-sess"].filter((s) => [...window.shadowRootEl.querySelectorAll(s)].some((e) => e.checkVisibility())));
  ok(!extras.length && (await p5.locator(".mb-sub").innerText()).trim() === "4 notes", `the simple version: just your notes, no study parts (${extras.join(", ") || "none"})`);
  await p5.locator(".mb-more").click();
  await p5.waitForTimeout(180);
  const names = await p5.locator(".mb-pop .mb-tool:not([hidden])").allInnerTexts();
  ok(JSON.stringify(names) === '["Fold","Hide","Copy","Delete…","Notes from all chats","Settings"]', `the simple version: ⋯ has four tiles and two lines (${names.join(", ")})`);
  // quick settings: what each choice means is written under it, and Study mode is one switch
  await p5.locator(".mb-pop .mb-set").click();
  await p5.waitForTimeout(250);
  const says = () => p5.locator(".mb-qsays").innerText();
  const brief = await says();
  await p5.locator('.mb-qlen button:has-text("Detailed")').click();
  ok(/^One or two sentences/.test(brief) && /^Step by step/.test(await says()), `quick settings: Answer length says what you get (${brief} → ${await says()})`);
  await p5.evaluate(() => window.calls.splice(0));
  await p5.locator(".mb-qswitch").click();
  ok(JSON.stringify(await p5.evaluate(() => window.calls.splice(0))) === '[["setPref","studyMode",true]]' && (await p5.locator(".mb-qswitch").getAttribute("aria-checked")) === "true", "quick settings: Study mode is one switch");
  await p5.evaluate(() => window.bar.setStudy({ on: true, colors: true, quiz: true, cards: true }));
  await p5.keyboard.press("Escape");
  await p5.evaluate(() => window.bar.open());
  await p5.waitForTimeout(250);
  ok((await p5.locator(".mb-prog").isVisible()) && (await p5.locator(".mb-revise").isVisible()), "...and its parts are there at once");
  // half a screen, and a low window: the menu stays inside it
  for (const [w, h] of [[360, 640], [1280, 430]]) {
    await p5.setViewportSize({ width: w, height: h });
    await p5.waitForTimeout(120);
    await p5.evaluate(() => window.bar.open());
    await p5.locator(".mb-more").click();
    await p5.waitForTimeout(180);
    const r = await p5.evaluate(() => {
      const b = window.shadowRootEl.querySelector(".mb-pop").getBoundingClientRect();
      return { l: b.left, t: b.top, r: innerWidth - b.right, b: innerHeight - b.bottom };
    });
    ok(Math.min(r.l, r.t, r.r, r.b) >= 0, `${w}×${h}: ⋯ stays inside the window (${JSON.stringify(r)})`);
    await p5.keyboard.press("Escape");
  }
  await rc.close();
}

ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.join("; ") : ""}`);
console.log(`Screenshots: ${path.join(out, "bar-light.png")}, ${path.join(out, "bar-dark.png")}, ${path.join(out, "bar-narrow.png")}`);
await browser.close();
