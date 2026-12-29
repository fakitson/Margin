// End-to-end test + demo recorder for Margin.
// Loads the real extension into Chromium, serves a stand-in chat page at
// https://claude.ai (intercepted, nothing goes to the internet) and fakes the
// claude.ai endpoints the extension calls. Run: node test/e2e.mjs [--record]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const record = process.argv.includes("--record");
// --markup=unknown: no known class names (like a claude.ai redesign); --markup=bare: user messages unmarked too
const markup = (process.argv.find((a) => a.startsWith("--markup=")) || "=known").split("=")[1];
// (that last one in a slightly smaller window, where a note has no room beside its line and goes under it)
const under = markup === "bare";
const rewrite = (html) => {
  if (markup === "known") return html;
  html = html.replaceAll("font-claude-response", "prose-x").replace('<div data-is-streaming="false">', "<div>");
  return markup === "bare" ? html.replaceAll("data-margin-user", "data-bubble") : html.replaceAll("data-margin-user", 'data-testid="user-message"');
};
const CONV = "11111111-2222-4333-8444-555555555555";

const ANSWERS = [
  [/still don'?t get it/i, "Picture the wall as a vice: it holds the beam's end flat and still, so both the height and the slope there are zero."],
  [/come from|minus|negative|sign/i, "It's the **sign convention**: sagging-positive moment. The piece right of the cut is pulled down by $P$, which bends the beam so its top is in tension (hogging), so the moment is negative.\n\nThe lever arm is $(L - x)$ because that's how far the cut is from the load.\n\nTopic: Bending moment\n**Note title:** Why the moment is negative"],
  [/why.*zero|C_?1|constants|why\?/i, "Because the wall clamps the beam. At $x = 0$ it can't move ($v(0)=0$) and can't rotate ($v'(0)=0$).\n\nPlug $x=0$ into the slope equation: every term with $x$ vanishes, leaving $C_1 = 0$. Same trick on $v$ gives $C_2 = 0$.\n\nImportance: key\nTopic: Boundary conditions"],
  [/simpl|intuit/i, "Think of it as: **bending stiffness resists curvature**. $EI$ large → the beam barely curves. The moment $M(x)$ is how hard the load is trying to bend the beam at each point, biggest at the wall.\n\nNote title: Sign of the bending moment, simply"],
  [/8|eight|double/i, "Since $\\delta \\propto L^3$: $(2L)^3 = 8L^3$. Length enters three times: once in the lever arm, twice through integrating curvature into deflection.\n\nSubject: Mechanics\nNote title: Why the length enters three times"],
];
const answerFor = (prompt) => {
  if (/^Give each of these study notes a title/.test(prompt)) return "1. Why both integration constants vanish";
  // Test me: a multiple-choice question (answer and why on the last lines), or a check of a typed answer
  // after a test: you asked for another one in your own words, and the AI wrote it as a test question
  if (/We were just doing test questions/.test(prompt) && /different scenario/.test(prompt)) return "A cantilever with the same load but **twice** as stiff ($2EI$): the tip deflection is?\n\nA) Doubled\nB) Halved\nC) The same\nD) A quarter\n\nAnswer: B\nWhy: $\\delta = PL^3/3EI$, so doubling $EI$ halves it.";
  if (/Test me on this part/.test(prompt)) return "If the beam were **half** as long, what would happen to the tip deflection?\n\nA) It halves\nB) It drops to an eighth\nC) It stays the same\nD) It doubles\n\nAnswer: B\nWhy: $\\delta \\propto L^3$, so half the length gives $(1/2)^3 = 1/8$.";
  const mine = prompt.match(/My answer: (.*)/);
  if (mine) return /eighth|1\/8/i.test(mine[1]) ? "✓ Right. Since $\\delta \\propto L^3$, halving $L$ gives $(1/2)^3 = 1/8$ of the deflection." : "✗ Not quite. It drops to an **eighth**, not a half: $\\delta \\propto L^3$, so $(1/2)^3 = 1/8$.";
  const q = (prompt.match(/My question about that part: (.*)/) || [null, prompt])[1];
  for (const [re, a] of ANSWERS) if (re.test(q)) return a;
  return "Short version: this line follows from the one above it by integrating once with respect to $x$.";
};

const sse = (text, model) => {
  const parts = text.match(/.{1,18}/gs) || [];
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}`, model: `${model || "claude-sonnet-5-5"}-20261001` } })}\n\n`;
  for (const p of parts) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};

const calls = [];
const bodies = []; // every completion request, to check what context was sent
const refusedFiles = []; // the one question claude.ai refuses to take the pictures along with
let fileTries = 0;
const t0 = Date.now();
let demoEnd = 0;
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-e2e-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  viewport: record ? { width: 1680, height: 940 } : { width: under ? 1340 : 1440, height: 860 },
  deviceScaleFactor: record ? 1 : 2,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  ...(record ? { recordVideo: { dir: out, size: { width: 1680, height: 940 } } } : {}),
});

await ctx.route("https://claude.ai/**", async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const p = url.pathname;
  if (p.startsWith("/__mock/")) {
    return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
  }
  if (p === "/api/organizations") {
    calls.push("orgs");
    return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  }
  if (/\/chat_conversations$/.test(p) && req.method() === "POST") {
    const body = req.postDataJSON();
    calls.push(`create:${body.name}`);
    return route.fulfill({ json: { uuid: body.uuid, name: body.name } });
  }
  if (p.endsWith(`/chat_conversations/${CONV}`) && req.method() === "GET") {
    // claude.ai's own copy of the main chat, including the text of an attached file
    return route.fulfill({
      json: {
        uuid: CONV,
        current_leaf_message_uuid: "m2",
        chat_messages: [
          { uuid: "m1", parent_message_uuid: "00000000-0000-4000-8000-000000000000", sender: "human", content: [{ type: "text", text: "Derive the tip deflection of a cantilever beam (length L, stiffness EI) with a point load P at the free end." }], attachments: [{ file_name: "hw4.pdf", extracted_content: "Problem 3: cantilever with tip load" }], files_v2: [{ file_kind: "image", file_uuid: "img-1", file_name: "beam-sketch.png" }] },
          {
            uuid: "m2",
            parent_message_uuid: "m1",
            sender: "assistant",
            content: [
              { type: "text", text: "Setup: put the fixed support at x = 0 ... v(L) = -PL^3/(3EI)" },
              { type: "tool_use", name: "artifacts", input: { id: "deriv", command: "create", type: "text/markdown", title: "Deflection derivation", content: "Step 1: M(x) = -P(L - x)\nStep 2: integrate twice" } },
              { type: "tool_use", name: "artifacts", input: { id: "deriv", command: "update", old_str: "integrate twice", new_str: "integrate twice, using $v(0) = 0$" } },
            ],
          },
        ],
      },
    });
  }
  if (/\/completion$/.test(p)) {
    const body = req.postDataJSON();
    if ((body.files || []).length && ++fileTries === 2) {
      // claude.ai won't take the pictures along this once: Margin asks again without them
      refusedFiles.push(body);
      return route.fulfill({ status: 400, json: { error: { type: "invalid_request_error", message: "Invalid file" } } });
    }
    bodies.push(body);
    calls.push(/^Give each of these study notes a title/.test(body.prompt || "") ? "titles" : `completion parent=${body.parent_message_uuid.slice(0, 8)}`);
    await new Promise((r) => setTimeout(r, 900));
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(answerFor(body.prompt), body.model) });
  }
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: rewrite(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8")) });
});

// Remove a chat's notes this test made up, here and from sync (else the next sync brings it back)
const forget = (sw, key) =>
  sw.evaluate(async (key) => {
    await chrome.storage.local.remove(key);
    const all = await chrome.storage.sync.get(null);
    const ids = Object.keys(all).filter((k) => all[k] && all[k].k === key);
    await chrome.storage.sync.remove(ids.flatMap((id) => [id, ...Array.from({ length: all[id].c || 1 }, (_, i) => `${id}_${i}`)]));
    await chrome.storage.local.remove(key);
  }, key);
const ok = (cond, msg, detail) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond && detail !== undefined) console.log(`      ${String(detail).slice(0, 400)}`);
  if (!cond) process.exitCode = 1;
};
// a fresh install opens a welcome tab; check it, then close it so the test page is in front
{
  const sw0 = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await new Promise((r) => setTimeout(r, 800));
  // memory: notes from another chat, one you found hard, one you got; the notes here should know
  const tu = (q) => ({ q, a: "An answer." });
  await sw0.evaluate((notes) => chrome.storage.local.set({ "margin:chatgpt:other-chat": { notes, chatTitle: "Mechanics revision", updated: Date.now() } }), [
    { id: "o1", title: "Integration by parts", subject: "Calculus", turns: [tu("why the minus"), tu("I still don't get it"), tu("which part is u?")] },
    { id: "o2", title: "Easy thing I got", subject: "Calculus", level: "got", turns: [tu("what is dx")] },
  ]);
}
const welcomeTab = ctx.pages().find((p) => p.url().includes("popup.html#welcome"));
ok(!!welcomeTab, "installing opens Margin's first page");
if (welcomeTab) {
  // it's Margin itself, to try: double-click a line, press Enter, read the note beside it
  const w = welcomeTab;
  const T = (s) => w.locator("margin-try").locator(s);
  const out2 = [];
  w.on("request", (r) => /^https?:/.test(r.url()) && out2.push(r.url()));
  w.setDefaultTimeout(6000);
  await w.bringToFront();
  await w.setViewportSize({ width: 1280, height: 800 });
  ok((await w.locator("#firstTitle").innerText()) === "Double-click a line." && (await w.locator(".ln").count()) === 3 && !(await w.locator("main").isVisible()), "...one thing to do on it: double-click a line (no choices, no settings)");
  // (the very first double-click, before the page is ready for it)
  const quick = await ctx.newPage();
  await quick.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.querySelectorAll(".ln")[1].dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))));
  await quick.goto(w.url());
  ok(await quick.locator("margin-try textarea").waitFor({ timeout: 4000 }).then(() => true, () => false), "...a double-click before it's ready isn't lost: the question box opens then");
  await quick.close();
  await w.bringToFront();
  await w.locator(".ln").nth(1).dblclick({ position: { x: 60, y: 8 } });
  await T("textarea").waitFor().catch(() => {}); // (a slow computer: it opens once the page is ready)
  ok((await T("textarea").isVisible()) && (await T("textarea").evaluate((e) => e.getRootNode().activeElement === e)), "...a double-click opens the question box, ready to type in");
  const demo = () =>
    w.evaluate(() => {
      const css = (q, p) => ((e) => (e ? getComputedStyle(e)[p] : ""))(document.querySelector("margin-try").shadowRoot.querySelector(q));
      return { ring: css(".compose .field", "boxShadow"), send: css(".compose .send", "backgroundColor"), wait: css(".swirl i:last-child", "backgroundImage"), words: ((e) => (e ? e.innerText.trim() : ""))(document.querySelector("margin-try").shadowRoot.querySelector(".say")), there: +css(".card", "opacity"), line: document.querySelectorAll(".ln")[1].getBoundingClientRect().top };
    });
  const boxed = await demo();
  await w.keyboard.press("Enter");
  const waits = await demo();
  ok(boxed.ring !== "none" && !/, 0\)$|transparent/.test(boxed.send) && /rgb\(217, 119, 87\)/.test(waits.wait) && waits.words === "On it", "...the field, its button and the loading dots have their colour, and it says \"On it\"", JSON.stringify({ ...boxed, wait: waits.wait, words: waits.words }));
  await T('.more button:has-text("More detail")').waitFor().catch(() => {});
  const near = await w.evaluate(() => {
    const ln = document.querySelectorAll(".ln")[1].getClientRects()[0];
    const card = document.querySelector("margin-try").shadowRoot.querySelector(".card").getBoundingClientRect();
    return { beside: card.left > ln.right, level: Math.abs(card.top + 24 - (ln.top + ln.height / 2)), wire: !!document.querySelector("margin-try").shadowRoot.querySelector("path.w") };
  });
  const answer = await T(".card .a").first().innerText();
  ok(near.beside && near.level < 4 && near.wire && answer.length > 40 && answer.length < 220, `...Enter answers it: a short note beside the line, with a line to it (${answer.length} characters)`, JSON.stringify(near));
  ok(waits.there === 1 && (await demo()).line === boxed.line, "...as in a chat: the box becomes the note without a blink, and nothing on the page moves", JSON.stringify([boxed, waits, await demo()]));
  // a line of the answer itself, as everywhere (src/within.js)
  ok(/Double-click a line in the answer/.test(await w.locator("#firstSays").innerText()), "...then it says once: a line in the answer can be double-clicked too");
  await T(".card .a p").first().dblclick({ position: { x: 40, y: 8 } });
  await w.waitForTimeout(350);
  const lineIn = await T(".asks-on .about").innerText().catch(() => "");
  ok(lineIn.length > 10 && !(await T(".more button").first().isVisible().catch(() => false)) && (await T(".foot textarea").evaluate((e) => e.getRootNode().activeElement === e && e.placeholder)) === "Ask, or just press Enter", "...try it: that line sits above the note's own field", lineIn);
  if (process.env.SHOT) await w.screenshot({ path: `${process.env.SHOT}/welcome-1.png` });
  await w.keyboard.press("Escape");
  await w.waitForTimeout(350);
  ok(!(await T(".asks-on").count()) && (await T(".more button").first().isVisible()), "...Esc takes it away");
  await T(".card .a p").first().dblclick({ position: { x: 40, y: 8 } });
  await w.keyboard.press("Enter");
  await T(".more button").first().waitFor().catch(() => {});
  ok((await T(".card").count()) === 1 && (await T(".turns > .q .about").innerText().catch(() => "")) === lineIn && !(await T(".asks-on").count()) && (await T(".card .a").last().innerText()).length > 20, "...Enter: the answer comes in the same note, under that line");
  if (process.env.SHOT) await w.screenshot({ path: `${process.env.SHOT}/welcome-2.png` });
  await T('.more button:has-text("More detail")').click();
  await T(".more button").first().waitFor().catch(() => {});
  ok((await T(".card .a").last().innerText()).length > answer.length * 1.5, "...More detail says more");
  await w.locator(".ln").nth(0).dblclick({ position: { x: 60, y: 8 } });
  await w.keyboard.type("what about the moon?");
  await w.keyboard.press("Enter");
  await T('.card.focus .more button').first().waitFor().catch(() => {});
  ok(/In a chat, your AI answers exactly what you ask/.test(await T(".card").last().innerText()), "...a question of your own: it says this page is only a taste");
  ok(!out2.length, "...and nothing is sent anywhere", out2.join(" "));
  await w.locator("#showSettings").click();
  ok((await w.locator("#length").isVisible()) && !(await w.locator("#first").isVisible()), "...Settings is one click away");
}
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });

// fake cursor so the recording shows where the mouse is
const cursor = () =>
  page.evaluate(() => {
    if (document.getElementById("fake-cursor")) return;
    const c = document.createElement("div");
    c.id = "fake-cursor";
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: 2147483647, pointerEvents: "none", transform: "translate(-3px,-2px)" });
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
  });

await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector((markup === "known" ? ".font-claude-response" : ".prose-x") + " .katex-display");
await cursor();
await page.mouse.move(700, 120);
await page.waitForTimeout(1200);
const hostOk = await page.evaluate(() => !!document.querySelector("margin-notes"));
ok(hostOk, "extension injected its UI on claude.ai");
ok(await page.locator("margin-notes").locator(".welcome").isVisible(), "a first-time explanation says what to do");

const S = (sel) => page.locator("margin-notes").locator(sel);
const glide = async (loc, opts = {}) => {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + (opts.dx ?? b.width / 2), b.y + b.height / 2, { steps: 25 });
};

const dbl = async () => {
  const p = await page.evaluate(() => [window.__mx || 0, window.__my || 0]);
  await page.mouse.dblclick(p[0], p[1]);
};
await page.evaluate(() => addEventListener("mousemove", (e) => ((window.__mx = e.clientX), (window.__my = e.clientY)), true));

// scroll the chat, as you would, until this part of a note is clear of the site's own chat box
const reach = async (loc) => {
  for (let i = 0; i < 12; i++) {
    const b = await loc.boundingBox();
    const foot = await page.locator(".composer").first().evaluate((e) => e.getBoundingClientRect().top);
    if (b && b.y > 8 && b.y + b.height < foot - 8) return;
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, b && b.y <= 8 ? -140 : 140);
    await page.waitForTimeout(200);
  }
};

// ⋯ in the notes list: open the list if it's closed, then ⋯, then pick something
const openMore = async () => {
  if (!(await S(".mb-bar.mb-open").count())) await S(".mb-pill").click();
  if (!(await S(".mb-bar.mb-more-open").count())) await S(".mb-more").click();
  await page.waitForTimeout(250);
};
const pick = async (cls) => {
  await S(".mb-pop .mb-done").waitFor({ state: "hidden" }); // (it says Saved for a second, then closes)
  await openMore();
  await S(`.mb-pop ${cls}`).click();
};

// 1) hover the moment equation, double-click it, ask a question
const momentEq = page.locator((markup === "known" ? ".font-claude-response" : ".prose-x") + " .katex-display").first();
await momentEq.scrollIntoViewIfNeeded();
await glide(momentEq, { dx: 120 });
await page.waitForTimeout(500);
await page.waitForTimeout(800);
ok((await S(".hover-mark.on").count()) === 1, "hovering a line highlights it");
await shot("1-hover");
await dbl();
await page.waitForTimeout(400);
ok(await S(".compose textarea").isVisible(), "double-clicking the line opens the composer");
ok((await S(".welcome").count()) === 0, "and it goes away once you've found the trick");
ok(await page.evaluate(() => getSelection().toString() === ""), "no word left selected by the double-click");
ok(await S(".sel-chip").isHidden(), "no '✎ Ask Margin' chip from the double-click");
await page.keyboard.type("Where does the minus sign come from?", { delay: record ? 45 : 0 });
await page.waitForTimeout(300);
await shot("2-compose");
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
await shot("3-thinking");
await S('.card .a:has-text("sign convention")').waitFor();
await page.waitForTimeout(150);
ok((await S(".card .title").first().innerText()).trim() === "Why the moment is negative", "the note is titled with what it answers, not what was typed");
ok(!/Note title/i.test(await S(".card .a").first().innerText()), "the title line is not shown in the answer");
ok(/"Note title:"/.test((bodies[0] || {}).prompt || ""), "the title is asked for with the answer (no extra request)");
await page.waitForTimeout(600);
ok(true, "answer streamed into a margin note");
if (!record) {
  // as you download it: a short answer beside the line, and nothing else to deal with
  const p0 = (bodies[0] || {}).prompt || "";
  ok(/one or two short sentences/.test(p0) && !/"Importance:"/.test(p0) && !/"Topic:"/.test(p0), "as you download it: answers are asked to be brief, and nothing for studying is asked for");
  await page.mouse.move(700, 830);
  await page.waitForTimeout(400);
  const rest = await S(".card").first().evaluate((c) => {
    const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    return [...c.querySelectorAll("button, a, .meta, .dot, .lv-ask, .star, .quote")].filter(seen).map((e) => e.textContent.trim() || e.className);
  });
  ok(JSON.stringify(rest) === '["Simpler","More detail"]', "as you download it: a note is its title, the answer and a place to ask more", JSON.stringify(rest));
  await glide(S(".card .title").first());
  await page.waitForTimeout(300);
  ok((await S('.card [data-act="copy"]').first().evaluate((e) => getComputedStyle(e.closest(".tail")).opacity)) === "1" && (await S('.card [data-act="quiz"]').count()) === 0, "...copy and the rest of its buttons show when you point at it; no Test me");
  await openMore();
  ok(JSON.stringify(await S(".mb-pop .mb-tool:not([hidden])").allInnerTexts()) === '["Fold","Hide","Copy","Delete…","Notes from all chats","Settings"]', `...the notes list's ⋯ has six things (${(await S(".mb-pop .mb-tool:not([hidden])").allInnerTexts()).join(", ")})`);
  await page.keyboard.press("Escape");
  await S(".mb-shut").click();
}
// From here on in Study mode, with its parts off at first
await ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url())).evaluate(() => chrome.storage.local.set({ studyMode: true, studyPick: { colors: false, quiz: false, cards: false } }));

// 2) second note on the boundary-condition line via a quick chip
const bc = page.locator((markup === "known" ? ".font-claude-response" : ".prose-x") + " p", { hasText: "no deflection and no slope" });
await glide(bc, { dx: 200 });
await page.waitForTimeout(400);
await dbl();
await page.waitForTimeout(500);
await glide(S('.chips button:has-text("Why?")'));
await page.waitForTimeout(300);
{
  // the quick questions that show can be read whole (one there's no room for in a slim box isn't
  // there at all, rather than cut in half), and the two most useful always show
  const chips = await page.evaluate(() => {
    const row = document.querySelector("margin-notes").shadowRoot.querySelector(".chips");
    const at = row.getBoundingClientRect();
    return [...row.children].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, whole: r.left >= at.left - 1 && r.right <= at.right + 1 && r.bottom <= at.bottom + 1 && r.width > 0, away: r.top >= at.bottom - 1 }; });
  });
  ok(chips.length === 3 && chips.every((c) => c.whole || c.away) && chips.filter((c) => c.whole).map((c) => c.t).join("|").startsWith("Why?|Explain simply"), "the question box's quick questions: none cut off, and Why? and Explain simply always show", JSON.stringify(chips));
}
await S('.chips button:has-text("Why?")').click();
await S('.card .a:has-text("clamps")').waitFor();
await page.waitForTimeout(700);

const sent0 = bodies[0] || {};
const doc0 = ((sent0.attachments || [])[0] || {}).extracted_content || "";
ok(((sent0.attachments || [])[0] || {}).file_name === "conversation.md", "the whole conversation goes along as conversation.md");
ok(/Derive the tip deflection/.test(doc0) && /THE ANSWER MY QUESTION IS ABOUT/.test(doc0) && /Problem 3: cantilever/.test(doc0), "it has your question, the marked answer and the text of files you attached");
ok(/\[Artifact: Deflection derivation\]/.test(doc0) && /integrate twice, using \$v\(0\) = 0\$/.test(doc0) && !/edited:/.test(doc0), "Claude's artifacts go along too, as they stood after the last edit");
ok(/\[picture I attached: beam-sketch\.png\]/.test(doc0) && JSON.stringify(sent0.files) === '["img-1"]' && /attached to this message too/.test(sent0.prompt), "pictures you uploaded go along with the note, so it can see them");
ok(refusedFiles.length === 1 && JSON.stringify((bodies[1] || {}).files || []) === "[]" && /you can't see that picture or file here/.test((bodies[1] || {}).prompt || ""), "claude.ai won't take a picture along: the note asks without it, and knows it can't see it");
{
  const p1 = String((bodies[1] || {}).prompt || "");
  const where = (p1.match(/<where_it_is>([\s\S]*?)<\/where_it_is>/) || [])[1] || "";
  ok(/Under the heading: 4\. Boundary conditions/.test(where) && /Just before it:[\s\S]*Integrate twice|Just before it:[\s\S]*EI/.test(where) && /Just after it:\n5\. Tip deflection/.test(where), "the note knows where the line sits: its heading and the lines around it");
  ok(/replying to my message: "Derive the tip deflection/.test(where), "and what you asked that produced the answer");
  ok(/<my_earlier_notes>[\s\S]*Why the moment is negative[\s\S]*minus sign/.test(p1), "and the notes you already made in this chat (so it builds on them)");
  const hard = (String(sent0.prompt || "").match(/<what_i_have_found_hard>([\s\S]*?)<\/what_i_have_found_hard>/) || [])[1] || "";
  ok(/Integration by parts \(Calculus\): I said I didn't get it, I asked 2 more questions/.test(hard) && !/Easy thing/.test(hard) && /otherwise ignore this list/.test(hard), "memory: the note knows what you found hard in your other chats (not what you got)", hard);
  await forget(ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url())), "margin:chatgpt:other-chat");
  ok(/Start with the answer/.test(p1) && /language my question is in/.test(sent0.prompt) && /never mention being an AI/.test(p1) && /don't say you can't verify it/.test(p1) && /no hedging/.test(p1), "answers first, in your language, without hedging or AI talk");
  ok(/Check the part I'm asking about yourself/.test(p1) && /actually wrong[^.]*start by saying so[^.]*correction/.test(p1) && /don't invent problems/.test(p1) && !/Stand by that answer/.test(p1), "the note checks the step you asked about: a real mistake is corrected first, a right answer isn't doubted");
  ok(/the language of our conversation, even though these instructions are in English/.test(p1) && !/even though/.test(sent0.prompt), "a question you only tapped is in English: its answer is in the language of your chat all the same");
  ok(p1.trimEnd().split("\n").slice(-1)[0].includes('"Note title:"') && !/<my_earlier_notes>/.test(String(sent0.prompt)), "the title request stays last; the first note has no earlier notes");
}

// 3) follow-up on the first note (meanwhile the main chat has moved on)
if (!record)
  await page.evaluate(
    (html) => {
      const col = document.getElementById("answer").parentElement.parentElement;
      const t = document.createElement("template");
      t.innerHTML = html;
      col.append(...t.content.childNodes);
    },
    rewrite('<div data-margin-user>What about a distributed load w?</div><div data-is-streaming="false"><div class="font-claude-response"><p>For a uniform load w the tip deflection is wL^4/(8EI).</p></div></div>')
  );
const first = S(".card").first();
await momentEq.evaluate((e) => e.scrollIntoView({ block: "center" }));
await page.waitForTimeout(300);
await glide(first.locator(".foot textarea"));
await first.locator(".foot textarea").click();
await page.keyboard.type("Explain more simply", { delay: record ? 40 : 0 });
await page.keyboard.press("Enter");
await S('.card .a:has-text("bending stiffness")').waitFor();
await page.waitForTimeout(150);
ok((await first.locator(".title").innerText()).trim() === "Sign of the bending moment, simply", "a follow-up updates the title to cover the whole note");
ok(!/Note title/i.test(await first.locator(".body").innerText()), "no title lines in the note's answers");
if (!record) ok(/<new_messages>[\s\S]*distributed load/.test((bodies[2] || {}).prompt || ""), "a follow-up also gets what was added to the main chat since");
if (!record) ok(!/<new_messages>[\s\S]*Bernoulli/.test((bodies[2] || {}).prompt || ""), "...and not the answer it's about once more");
ok(/^a-/.test((bodies[2] || {}).parent_message_uuid || "") && !((bodies[2] || {}).attachments || []).length && (bodies[2] || {}).prompt.length < 2000, "a follow-up continues the note's branch (small prompt, no conversation resent)");
await page.waitForTimeout(900);
await shot("4-notes");

// 4) arrange the notes like a notebook: colour one, drag one, open the notes bar
const second = S(".card").nth(1);
// Send to chat, with no colours: Margin sees where you got stuck from what you did
if (!record) {
  ok(/write "Topic:"/.test((bodies[1] || {}).prompt || "") && !/Topic/.test(await S(".card").first().locator(".body").innerText()) && !/Topic/.test(await second.locator(".body").innerText()), "Study mode: each note asks for its topic, and the Topic line never shows in the note");
  await S(".mb-pill").click();
  await page.waitForTimeout(400);
  ok((await S(".mb-item").count()) === 2 && !(await S(".mb-topic").count()) && !(await S(".mb-next").isVisible()), `notes list: two notes on two topics, so no labels; nothing stuck yet, so nothing to press (${await S(".mb-topic-name").allInnerTexts()})`);
  await S(".mb-pill").click();
  await bc.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await reach(second.locator(".foot"));
  await second.locator(".foot textarea").click();
  await page.keyboard.type("I still don't get it");
  await page.keyboard.press("Enter");
  await second.locator('.a:has-text("as a vice")').waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  await S(".mb-pill").click();
  await page.waitForTimeout(400);
  ok((await S(".mb-send").isVisible()) && /stuck on 1/.test(await S(".mb-prog-stuck").innerText()) && !(await S(".mb-prog-txt").isVisible()), "you said you didn't get it: Send to chat appears, with no colours on", await S(".mb-sub").innerText());
  const sent = bodies.length;
  await S(".mb-send").click();
  await page.waitForTimeout(300);
  const box = await page.locator(".ProseMirror").innerText();
  ok(/^Here's what I got stuck on/.test(box) && /1\. Why both integration constants vanish|1\. Why/.test(box) && /Why it's hard for me: I said I didn't get it/.test(box) && /What I was told:/.test(box) && /Finish with one quick question/.test(box) && bodies.length === sent, "Send to chat: what you got stuck on, and why, lands in the chat box as one prompt (not sent)", box.slice(0, 400));
  await page.locator(".ProseMirror").evaluate((e) => (e.textContent = ""));
}
// 🔥 your streak and, at a proud moment, a card to share (counted on this device only)
if (!record) {
  const sw = ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url()));
  const got = await sw.evaluate(() => chrome.storage.local.get("usage").then((r) => r.usage));
  ok(got && got.asked >= 3 && got.words > 5 && got.days.length === 1 && Number.isFinite(got.screens), "usage: each question beside the line is counted (questions, words quoted, scrolling), on this device", JSON.stringify(got));
  const day = (ago) => {
    const d = new Date(Date.now() - ago * 864e5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  await sw.evaluate((u) => chrome.storage.local.set({ usage: u }), { ...got, days: [day(1), day(0)] });
  await S(".mb-pill").click();
  await S(".mb-streak").waitFor({ timeout: 3000 }).catch(() => {});
  ok((await S(".mb-streak").innerText()) === "🔥 2" && !(await S(".mb-notice").isVisible()), "🔥 2 days in a row, top right of your notes (and nothing to share yet)");
  await sw.evaluate((u) => chrome.storage.local.set({ usage: u }), { ...got, days: [day(2), day(1), day(0)], reached: { "streak-3": day(0) } });
  await S(".mb-notice").waitFor({ timeout: 3000 }).catch(() => {});
  ok(/3 days in a row/.test(await S(".mb-notice").innerText()) && !(await S(".mb-badge").isVisible()), "a proud moment: one quiet line in your notes, no badge on the pill", await S(".mb-notice").innerText().catch(() => ""));
  await S(".mb-notice-act").click();
  await S(".mcard canvas").waitFor({ timeout: 3000 }).catch(() => {});
  await shot("12-share-card");
  const seen = await sw.evaluate(() => chrome.storage.local.get("usage").then((r) => r.usage.seen || []));
  ok((await S(".mcard canvas").count()) === 1 && /🔥 3 days in a row with Margin/.test(await S(".mcard canvas").getAttribute("aria-label")) && seen.includes("streak-3"), "Share: the card shows, and that moment is never brought up again");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  ok(!(await S(".mcard-wrap").count()) && !(await S(".mb-notice").isVisible().catch(() => false)), "Esc puts the card away");
  await sw.evaluate((u) => chrome.storage.local.set({ usage: u }), got);
}
// Study mode's parts can be turned on and off by themselves: the colours appear at once.
// Test me is offered under an answer in Study mode (never started by itself), except on a detail.
{
  const swS = ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url()));
  ok(!(await second.locator(".lv-ask").isVisible()) && (await S('.card [data-act="quiz"]').count()) === 2 && (await S('.card [data-act="examples"]').count()) === 0, "Study mode without its parts: no colours, just the notes, each with a Test me to tap");
  await swS.evaluate(() => chrome.storage.local.set({ studyPick: { colors: true } }));
  await second.locator(".lv-ask").waitFor({ timeout: 3000 }).catch(() => {});
  ok(await second.locator(".lv-ask").isVisible(), "Study mode → Colours on: the colours appear at once");
  await swS.evaluate(() => chrome.storage.local.set({ studyPick: { colors: true, quiz: true, cards: true } }));
}
ok((await S(".card .dot.plain").count()) === 2 && (await S(".card.tinted").count()) === 0, "notes start unsorted: plain, in Margin's colour");
ok(await second.locator(".lv-ask").isVisible(), "under the answer: How well do you get this?");
if (!record) await bc.evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.waitForTimeout(300);
const review = second.locator('.lv button[data-lv="review"]');
await glide(review);
await page.waitForTimeout(200);
await review.click();
await page.waitForTimeout(400);
ok((await second.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#e09a14" && (await S(".card.tinted").count()) === 1, "one tap on Review: the note turns amber, tinted like a sticky note");
ok(!(await second.locator(".lv-ask").isVisible()), "and stops asking");
await second.locator(".dot").click();
await page.waitForTimeout(300);
ok(await S(".palette.levels").isVisible(), "its dot opens the levels menu");
await S('.palette.levels [data-lv="focus"]').click();
await page.waitForTimeout(400);
ok((await second.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#d6443a", "Focus: red");
{
  const fills = await page.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg.wires rect")].map((r) => r.getAttribute("fill")));
  ok(fills.includes("#d6443a"), "its line is tinted in the same colour");
}
if (!record) {
  await momentEq.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);
  await momentEq.locator(".base").first().click(); // (the note you were on kept its place beside its own line, and this one made room for it: a click on its line brings it back)
}
await page.waitForTimeout(400);
const head = first.locator(".title");
const hb = await head.boundingBox();
await glide(head);
await page.mouse.down();
// into the empty space left of the answer, like a sticky note beside the page
const cardX = (await first.boundingBox()).x;
await page.mouse.move(hb.x + hb.width / 2 - (cardX - (record ? 250 : 40)), hb.y + 60, { steps: record ? 30 : 6 });
await page.mouse.up();
await page.waitForTimeout(500);
ok(await first.evaluate((c) => c.classList.contains("free")), "dragging a note by its title moves it");
ok((await first.locator('[data-act="dock"]').count()) === 1, "a moved note offers ↺ to put it back");
await glide(S(".mb-pill"));
await page.waitForTimeout(250);
await S(".mb-pill").click();
await page.waitForTimeout(1200);
ok((await S(".mb-item").count()) === 2, "the notes bar lists both notes");
await shot("4b-arranged");
if (!record) {
  ok((await S(".mb-item .mb-q").allInnerTexts()).some((t) => t.startsWith("Sign of the bending moment")), "the notes list shows the clean title");
  const [dl2] = await Promise.all([page.waitForEvent("download"), pick(".mb-cards")]);
  const deck = fs.readFileSync(await dl2.path(), "utf8").split("\n");
  const cards = deck.filter((l) => !l.startsWith("#"));
  const sign = cards.find((l) => l.startsWith("<b>Sign of the bending moment, simply</b>")) || "";
  ok(/^Margin flashcards \d{4}-\d\d-\d\d\.txt$/.test(dl2.suggestedFilename()) && cards.length === 2, `Flashcards: an Anki deck, one card per note (${cards.length} cards)`);
  {
    // the header lines answer everything Anki's import would ask: File → Import → Import
    const head = deck.filter((l) => l.startsWith("#"));
    const want = ["#separator:tab", "#html:true", "#notetype:Basic", "#deck:Margin", "#tags column:3", "#deck column:4"];
    ok(JSON.stringify(head) === JSON.stringify(want) && deck.slice(0, head.length).every((l) => l.startsWith("#")), `...its header sets tabs, HTML, Basic cards, the Margin deck and the tag and deck columns (${head.join(" ")})`);
    ok(cards.every((l) => l.split("\t").length === 4 && /^Margin(::[^\t:]+)?$/.test(l.split("\t")[3])), "...every card in the Margin deck (a sub-deck per subject)");
  }
  ok(sign.split("\t").length === 4 && /\\\(M\(x\)\\\)/.test(sign) && /<b>sign convention<\/b>/.test(sign) && !/Note title/.test(sign) && /\bMargin\b/.test(sign.split("\t")[2]), "...front: the note's title and line; back: the answer, formulas as Anki math, tagged");
  {
    // what now: the notes list shows what Anki is and three steps, naming the file
    const help = S(".mb-ch");
    await help.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
    const txt = await help.innerText().catch(() => "");
    const steps = await help.locator(".mb-ch-steps li").allInnerTexts();
    ok(/^2 flashcards saved/.test(txt) && /free flashcard app/.test(txt) && steps.length === 3 && steps[1].includes(dl2.suggestedFilename()) && (await help.locator('a[href="https://apps.ankiweb.net"]').count()) === 1, "...then the notes list says what Anki is and what to do with the file, in three steps");
    ok(await help.locator(".mb-ch-alt").isVisible(), "...and, with Test me on, that Revise works right here");
    await help.locator(".mb-ch-ok").click();
    await page.waitForTimeout(300);
    const seen = await ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url())).evaluate(() => chrome.storage.local.get("toastSeen").then((r) => r.toastSeen || {}));
    ok(!(await help.isVisible()) && seen.cardsHelp === 1, "Got it puts the steps away, remembered");
    const [dl3] = await Promise.all([page.waitForEvent("download"), pick(".mb-cards")]);
    await page.waitForTimeout(300);
    const t = await S(".toast").innerText().catch(() => "");
    ok(dl3 && !(await help.isVisible()) && /2 flashcards saved to Downloads/.test(t) && /How\?/.test(t), `...so the next time it's just a short message, with How? (${t.replace(/\n/g, " ")})`);
    await S(".toast-act").click();
    await page.waitForTimeout(300);
    ok(await help.isVisible(), "...which shows the steps again");
    await S(".mb-ch-x").click();
  }
  {
    const [sheet] = await Promise.all([ctx.waitForEvent("page"), pick(".mb-sheet")]);
    await sheet.waitForLoadState();
    await sheet.locator(".note").first().waitFor({ timeout: 5000 }).catch(() => {});
    const heads = await sheet.locator("h2").allInnerTexts();
    const firstNote = await sheet.locator(".note .t").first().innerText().catch(() => "");
    await sheet.setViewportSize({ width: 1000, height: 1100 });
    await sheet.screenshot({ path: path.join(out, "11-study-sheet.png") });
    ok(/sheet\.html#margin%3Aclaude%3A/.test(sheet.url()) && /^Study sheet · /.test(await sheet.locator("h1").innerText()), "Study sheet: opens next to the chat");
    const why = await sheet.locator(".why").allInnerTexts();
    ok(/^Where you got stuck/i.test(heads[0] || "") && /\b1\b/.test(heads[0]) && (await sheet.locator(".note").count()) === 2, `Study sheet: where you got stuck comes first (${heads.join(" | ").replace(/\n/g, " ")})`);
    ok(why.length === 1 && /you marked it red/.test(why[0]), `Study sheet: a note you marked red is "stuck"; tapping Explain more simply alone isn't ("${why.join(" / ")}")`);
    ok((await sheet.locator(".a .katex").count()) > 0 && !/\$/.test(await sheet.locator(".a").first().innerText()) && (await sheet.locator(".q .katex").count()) > 0, "Study sheet: formulas typeset, not raw $…$ (the quoted lines too)");
    await sheet.close();
    await page.bringToFront();
  }
}
if (!record) {
  await S(".mb-send").click();
  await page.waitForTimeout(300);
  const box = await page.locator(".ProseMirror").innerText();
  ok(/^Here's what I got stuck on/.test(box) && box.includes("1. ") && /Why it's hard for me: I marked it red, I said I didn't get it/.test(box) && box.includes("Finish with one quick question"), "Send to chat with Colours on: the red note, and every reason it's hard", box.slice(-700));
  await page.locator(".ProseMirror").evaluate((e) => (e.textContent = ""));
  await S(".mb-pill").click();
  await page.waitForTimeout(400);
  {
    const [dl] = await Promise.all([page.waitForEvent("download"), pick(".mb-stuck")]);
    const md = fs.readFileSync(await dl.path(), "utf8");
    ok(/^What I'm stuck on/.test(dl.suggestedFilename()) && /^# What I'm stuck on/.test(md) && /\*\*I asked:\*\*/.test(md) && /## Please help me with these/.test(md), "What I'm stuck on: one .md with every Focus note and a ready-made prompt");
  }
  await S(".mb-sec-act.mb-settle").click();
  await page.waitForTimeout(800);
  ok((await second.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#2e9c5a" && (await second.evaluate((c) => c.classList.contains("folded"))), "then one tap ticks them off: green, folded");
  await S(".toast button").first().click(); // Undo
  await page.waitForTimeout(300);
  ok((await second.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#d6443a", "and Undo puts them back");
}
await S(".mb-pill").click();
await page.mouse.move(1000, 820, { steps: 20 });
await page.waitForTimeout(800);
await first.locator('[data-act="dock"]').click();
demoEnd = (Date.now() - t0) / 1000;

ok(calls.filter((c) => c.startsWith("create:")).length === 1, `one side chat created in your account (${calls.find((c) => c.startsWith("create:"))})`);
const completions = calls.filter((c) => c.startsWith("completion"));
ok(calls.filter((c) => c === "titles").length === 1 && /^★?\s*Why both integration constants vanish\s*★?$/.test((await S(".card").nth(1).locator(".title").innerText()).trim()), "notes without a title get one in a single request when the list opens");
ok(completions.length === 4, `4 questions sent through claude.ai (${completions.join(", ")})`);
{
  const keyCard = S(".card").filter({ hasText: "Why both integration constants vanish" });
  ok(/Importance:/.test(bodies[1].prompt) && /"key" \(foundational/.test(bodies[1].prompt), "importance: in Study mode the AI is asked how important the idea is, from the conversation (the study sheet uses it)");
  ok((await keyCard.locator(".title .star").innerText().catch(() => "")) === "★" && !/Importance/.test(await keyCard.locator(".a").first().innerText().catch(() => "?")), "importance: a ★ beside the note's title (and the answer doesn't show the Importance line)");
  ok((await S(".mb-item .mb-key").count()) === 1, "importance: a star in the notes list");
}
ok(completions[0].includes("00000000") && completions[1].includes("00000000") && !completions[2].includes("00000000"), "each line is its own branch, follow-up continues its branch");

// 4c) dragging over a few words still offers "✎ Ask Margin"
const tipP = page.locator((markup === "known" ? ".font-claude-response" : ".prose-x") + " p", { hasText: "8 times larger" });
await tipP.evaluate((e) => e.scrollIntoView({ block: "center" }));
await page.waitForTimeout(300);
const box = await tipP.boundingBox();
await page.mouse.move(box.x + 40, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + 300, box.y + box.height / 2, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
ok((await S(".sel-chip").isVisible()) && /Ask Margin/.test(await S(".sel-chip").textContent()), "drag-selecting words shows Margin's own '✎ Ask Margin'");
await page.mouse.click(box.x + 5, box.y - 40);
await page.waitForTimeout(200);

// 4c2) one character, or one math symbol, is enough to ask about
for (const [what, find] of [
  ["one character", () => { const p = [...document.querySelectorAll("p")].find((e) => e.textContent.includes("8 times larger")); const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode()) && !n.data.includes("8 times")); const r = document.createRange(); const i = n.data.indexOf("8 times"); r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect().toJSON(); }],
  ["one math symbol", () => { const p = [...document.querySelectorAll("p")].find((e) => e.textContent.includes("acts downward at the tip")); const k = [...p.querySelectorAll(".katex-html")].find((e) => e.textContent.trim() === "P"); return k.getBoundingClientRect().toJSON(); }],
]) {
  await page.evaluate((f) => { const p = [...document.querySelectorAll("p")].find((e) => e.textContent.includes(f)); p.scrollIntoView({ block: "center" }); getSelection().removeAllRanges(); }, what === "one character" ? "8 times larger" : "acts downward at the tip");
  await page.waitForTimeout(250);
  const r = await page.evaluate(find);
  await page.mouse.move(r.x - 1, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width + 1, r.y + r.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const picked = await page.evaluate(() => getSelection().toString().trim());
  ok(picked.length >= 1 && picked.length <= 6 && (await S(".sel-chip").isVisible()), `selecting ${what} (${JSON.stringify(picked)}) shows '✎ Ask Margin'`);
  await S(".sel-chip").click();
  await page.waitForTimeout(300);
  ok(await S(".compose textarea").isVisible(), `...and tapping it opens the question box for ${what}`);
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 300);
  await page.waitForTimeout(250);
}

// 4d) a calm page: the highlight waits for you, stays off noted lines, and stays out of the way while you write
if (!record) {
  const ansSel = markup === "known" ? ".font-claude-response" : ".prose-x";
  const lit = () => S(".hover-mark.on").count();
  const rest = async (loc, dx = 60) => {
    const b = await loc.boundingBox();
    await page.mouse.move(b.x + dx, b.y + b.height / 2, { steps: 3 });
    await page.waitForTimeout(450);
  };
  await tipP.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  // count every time the highlight lights up while the mouse sweeps quickly down the answer
  await page.evaluate(() => {
    const m = document.querySelector("margin-notes").shadowRoot.querySelector(".hover-mark");
    window.__lit = 0;
    window.__litObs = new MutationObserver(() => m.classList.contains("on") && window.__lit++);
    window.__litObs.observe(m, { attributes: true, attributeFilter: ["class"] });
  });
  {
    const tb = await tipP.boundingBox();
    const ab = await page.locator(ansSel).first().boundingBox();
    await page.mouse.move(ab.x + 60, Math.max(20, tb.y - 320));
    await page.mouse.move(ab.x + 60, tb.y + tb.height + 30, { steps: 14 });
    await page.mouse.move(5, tb.y + 40, { steps: 2 });
    await page.waitForTimeout(400);
  }
  ok((await page.evaluate(() => (window.__litObs.disconnect(), window.__lit))) === 0 && (await lit()) === 0, "a quick pass over the answer lights nothing up");
  await rest(tipP);
  ok((await lit()) === 1, "resting on a line lights it up");
  await page.mouse.move(5, 300, { steps: 2 });
  await page.waitForTimeout(150);
  ok((await lit()) === 0, "and the highlight goes as soon as the mouse leaves the text");
  {
    // a slow, reading mouse gets the highlight right away (no waiting)
    const b = await tipP.boundingBox();
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + 40, y);
    await page.waitForTimeout(30);
    for (let i = 1; i <= 3; i++) {
      await page.mouse.move(b.x + 40 + i * 2, y);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(20);
    ok((await lit()) === 1, "moving slowly onto a line lights it up at once");
    await page.mouse.move(5, 300, { steps: 2 });
    await page.waitForTimeout(150);
  }

  // a line with a note is tinted already: no highlight on top of it
  await bc.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await rest(bc, 30);
  const onLine = await page.evaluate(() => {
    const el = document.elementFromPoint(window.__mx, window.__my);
    return !!el && el.tagName !== "MARGIN-NOTES" && /no deflection/.test(el.closest("p") ? el.closest("p").textContent : "");
  });
  ok(onLine && (await lit()) === 0, "no highlight on a line that already has a note");

  // writing in a note: no highlight; a double-click on another line still asks about it, and your words wait in the note
  const firstNote = S(".card").first();
  await momentEq.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await firstNote.locator(".foot textarea").click();
  await page.keyboard.type("half a thought");
  await tipP.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  await rest(tipP);
  ok((await lit()) === 0, "while you write in a note, the page isn't highlighted");
  {
    const tb = await tipP.boundingBox();
    await page.mouse.dblclick(tb.x + 60, tb.y + tb.height / 2);
  }
  await page.waitForTimeout(400);
  ok(await S(".compose textarea").isVisible(), "a double-click on another line asks about it, also while you were writing in a note");
  ok(await S(".sel-chip").isHidden(), "and no chip");
  ok((await firstNote.locator(".foot textarea").inputValue()) === "half a thought", "...and your words wait in that note");

  // a question box with text in it is never thrown away by a double-click elsewhere
  await page.keyboard.type("keep this");
  await page.mouse.click(5, 300);
  await page.waitForTimeout(700);
  {
    const ev = page.locator(`${ansSel} p`, { hasText: "Evaluate at" });
    const eb = await ev.boundingBox();
    await page.mouse.dblclick(eb.x + 40, eb.y + eb.height / 2);
  }
  await page.waitForTimeout(250);
  ok(
    (await S(".compose").count()) === 1 && (await S(".compose textarea").inputValue()) === "keep this" && (await S(".card.composer.flash").count()) === 1,
    "a double-click elsewhere keeps your half-written question and nudges it instead"
  );
  await shot("4d-nudged");
  await S(".compose textarea").fill(""); // (emptied, a click anywhere else puts it away)
  await page.mouse.click(5, 300);
  await page.waitForTimeout(200);
  ok((await S(".compose").count()) === 0, "emptied, a click elsewhere puts the question box away");
  await momentEq.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await firstNote.locator(".foot textarea").fill("");
  await page.mouse.click(5, 300);
  await page.waitForTimeout(300);

  // dragged backwards (right to left): Ask Margin shows up by the mouse, not at the far end
  await tipP.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  {
    const tb = await tipP.boundingBox();
    const end = { x: tb.x + 40, y: tb.y + tb.height / 2 };
    await page.mouse.move(tb.x + 300, end.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const c = await S(".sel-chip").boundingBox();
    const gap = c ? Math.hypot(Math.max(c.x - end.x, end.x - (c.x + c.width), 0), Math.max(c.y - end.y, end.y - (c.y + c.height), 0)) : 1e9;
    ok(gap < 40, `dragging backwards: '✎ Ask Margin' shows up right by your mouse (${Math.round(gap)}px away)`);
    await page.mouse.click(5, 300);
    await page.waitForTimeout(200);
  }
  // the site's own floating button ("Reply" on claude.ai) by your mouse: ours sits right beside it, same line, same height
  await page.evaluate(() => {
    window.__fakeReply = (e) =>
      setTimeout(() => {
        const s = getSelection();
        if (!s.rangeCount || s.isCollapsed) return;
        const r = { left: e.clientX - 60, top: e.clientY - 8 };
        const b = document.createElement("button");
        b.id = "fake-reply";
        b.textContent = "Reply";
        Object.assign(b.style, { position: "fixed", left: `${r.left + 20}px`, top: `${r.top - 42}px`, height: "32px", padding: "0 12px", borderRadius: "8px", border: "1px solid #ddd", background: "#fff", font: "13px system-ui" });
        document.body.appendChild(b);
      }, 120); // (it turns up a moment after the selection, like the real one)
    document.addEventListener("mouseup", window.__fakeReply);
  });
  await tipP.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  {
    const tb = await tipP.boundingBox();
    await page.mouse.move(tb.x + 40, tb.y + tb.height / 2);
    await page.mouse.down();
    await page.mouse.move(tb.x + 300, tb.y + tb.height / 2, { steps: 8 });
    await page.mouse.up();
  }
  await page.waitForTimeout(800);
  {
    const chip = await S(".sel-chip").boundingBox();
    const btn = await page.locator("#fake-reply").boundingBox();
    const sel = await page.evaluate(() => [...getSelection().getRangeAt(0).getClientRects()].map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom })));
    const gap = chip.x - (btn.x + btn.width);
    const covers = sel.some((r) => chip.x < r.r && chip.x + chip.width > r.l && chip.y < r.b && chip.y + chip.height > r.t);
    ok(
      Math.abs(chip.y + chip.height / 2 - (btn.y + btn.height / 2)) <= 1.5 && Math.abs(chip.height - btn.height) <= 1 && gap >= 5.5 && gap <= 8.5 && !covers,
      `with the site's own "Reply" button, '✎ Ask Margin' lines up right beside it (gap ${gap.toFixed(1)}px, heights ${chip.height}/${btn.height})`
    );
  }
  await shot("4c-chip-beside-reply");
  await page.evaluate(() => {
    document.removeEventListener("mouseup", window.__fakeReply);
    document.getElementById("fake-reply").remove();
  });
  await page.mouse.click(5, 300);
  await page.waitForTimeout(200);
  ok(await S(".sel-chip").isHidden(), "clicking away puts the chip away");
}

// 5) every note is saved automatically and comes back after a reload
await page.waitForTimeout(600);
await page.reload();
await page.waitForSelector((markup === "known" ? ".font-claude-response" : ".prose-x") + " .katex-display");
await page.waitForTimeout(1500);
ok((await S(".card").count()) === 2, "notes are restored after reload");

// 6) inline mode shows numbered pins; a wide window moves notes into the margin
if (!record) ok((await S(".card").first().isVisible()) && !(await S(".pin").first().isVisible()), "inline mode: notes sit under their lines, no extra markers");
await page.setViewportSize({ width: 1920, height: 1000 });
await page.waitForTimeout(800);
ok(!(await S(".pin").first().isVisible()), "wide window puts notes in the margin");
await shot("5-wide");

// 7) dark mode
await page.evaluate(() => {
  document.documentElement.dataset.mode = "dark";
  document.body.style.background = "#262624";
  document.body.style.color = "#ece8df";
  document.querySelectorAll(".side,.composer,[data-margin-user]").forEach((e) => (e.style.background = "#1f1e1d"));
});
await page.waitForTimeout(600);
await shot("6-dark");

// 8) the round ✎: point at it for Turn off / Settings; off keeps every note; drag it anywhere
if (!record) {
  ok((await S(".meta .model").first().textContent()).includes("Sonnet 5.5"), "each note says which model answered");
  await page.mouse.move(700, 400);
  await page.waitForTimeout(2800);
  ok((await S(".mb-bar.mb-idle").count()) === 1, "✎ fades back when you're not using it");
  await glide(S(".mb-power"));
  await page.waitForTimeout(450);
  ok((await S(".mb-bar.mb-idle").count()) === 0 && (await S(".mb-mi-power").isVisible()) && (await S(".mb-mi-set").isVisible()), "pointing at ✎ wakes it and shows Turn off and Settings");
  const cardsBefore = await S(".card:visible").count();
  await glide(S(".mb-mi-power"));
  await S(".mb-mi-power").click();
  await page.waitForTimeout(500);
  ok((await S(".mb-bar.mb-off").count()) === 1, "Turn off turns Margin off on this site");
  ok((await S(".card:visible").count()) === cardsBefore && cardsBefore >= 1 && (await S(".mb-pill").isVisible()), `off keeps every note on screen, and the notes list (${cardsBefore} notes)`);
  await glide(momentEq, { dx: 120 });
  await page.waitForTimeout(600);
  ok((await S(".hover-mark.on").count()) === 0, "off: no highlight while you move over the answer");
  {
    const mb = await momentEq.boundingBox();
    await page.mouse.dblclick(mb.x + 120, mb.y + mb.height / 2);
  }
  await page.waitForTimeout(400);
  ok((await S(".compose").count()) === 0, "off: double-click does nothing");
  await page.mouse.click(5, 5);
  await glide(S(".mb-power"));
  await page.waitForTimeout(450);
  ok((await S(".mb-mi-power").textContent()).includes("Turn on"), "the menu offers Turn on");
  await S(".mb-mi-power").click();
  await page.waitForTimeout(500);
  ok((await S(".mb-bar.mb-off").count()) === 0 && (await S(".card:visible").count()) === cardsBefore, "Turn on: back on, same notes, nothing pops up");

  // quick settings: model for new notes
  await glide(S(".mb-power"));
  await page.waitForTimeout(450);
  await S(".mb-mi-set").click();
  await page.waitForTimeout(500);
  ok(await S(".mb-quick").isVisible(), "Settings opens quick settings right there");
  ok((await S('.mb-qkey button[aria-checked="true"]').textContent()) === "Shift", "quick settings: the on/off shortcut is double-tap Shift");
  ok(/^One or two sentences/.test(await S(".mb-qsays").innerText()) && (await S('.mb-qlen button[aria-checked="true"]').textContent()) === "Brief" && (await S(".mb-qswitch").getAttribute("aria-checked")) === "true", "quick settings: Answer length starts on Brief, and Study mode is one switch");
  await shot("7-quick-settings");
  await S('.mb-qmodel button:has-text("Haiku")').click();
  await S('.mb-qlen button:has-text("Brief")').click();
  await page.waitForTimeout(300);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(300);
  ok(!(await S(".mb-quick").isVisible()), "clicking anywhere else closes quick settings");
  // double-tap Shift (the default) turns Margin off and on; notes stay
  const tap2 = async (k) => {
    await page.keyboard.press(k);
    await page.waitForTimeout(120);
    await page.keyboard.press(k);
    await page.waitForTimeout(500);
  };
  const cardsNow = await S(".card:visible").count();
  await tap2("Shift");
  ok((await S(".mb-bar.mb-off").count()) === 1 && (await S(".card:visible").count()) === cardsNow, "double-tap Shift turns Margin off, notes stay");
  await tap2("Shift");
  ok((await S(".mb-bar.mb-off").count()) === 0, "double-tap Shift again turns it back on");
  await page.keyboard.press("Shift+A");
  await page.keyboard.press("Shift+B");
  await page.waitForTimeout(400);
  ok((await S(".mb-bar.mb-off").count()) === 0, "typing capitals (Shift with a letter) doesn't count as a double tap");
  // a Chinese keyboard switches language with Shift: with a letter in between, that isn't meant for Margin
  await page.waitForTimeout(500);
  for (const k of ["Shift", "x", "Shift"]) await page.keyboard.press(k);
  await page.waitForTimeout(500);
  ok((await S(".mb-bar.mb-off").count()) === 0, "Shift, a letter, Shift (switching language as you type) doesn't turn Margin off");
  // the next new note uses Haiku
  const nBodies = bodies.length;
  const fourth = page.locator((markup === "known" ? ".font-claude-response" : ".prose-x") + " p", { hasText: "8 times larger" });
  await fourth.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await glide(fourth, { dx: 60 });
  await page.waitForTimeout(500);
  {
    const fb = await fourth.boundingBox();
    await page.mouse.dblclick(fb.x + 60, fb.y + fb.height / 2);
  }
  await page.waitForTimeout(400);
  await S(".compose textarea").fill("Why 8?");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2600);
  ok(bodies.length > nBodies && bodies[bodies.length - 1].model === "claude-haiku-5-5", `a new note asks with the model picked in quick settings (${bodies[bodies.length - 1] && bodies[bodies.length - 1].model})`);
  const newCard = S(".card").filter({ hasText: "Why 8?" });
  await newCard.locator(".meta").waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
  ok(/Haiku 5\.5\W*· Brief/.test(await newCard.locator(".meta").textContent()), "and says so: Haiku 5.5 · Brief");
  // (the third note stacks below the others: make room to see it)
  await page.setViewportSize({ width: 1920, height: 1500 });
  await page.waitForTimeout(600);

  // switch the model on the note itself
  await newCard.locator(".meta .model").click();
  await page.waitForTimeout(300);
  ok(await S(".palette.menu").isVisible(), "clicking the model's name opens a model menu");
  await shot("8-model-menu");
  await S('.palette.menu [data-m="claude-opus-5-6"]').click();
  await page.waitForTimeout(300);
  ok((await newCard.locator(".meta").textContent()).includes("→ Opus"), "the note shows its next answer will come from Opus");
  await newCard.locator(".foot textarea").fill("And for 3L?");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2600);
  ok(bodies[bodies.length - 1].model === "claude-opus-5-6", `the follow-up goes to Opus (${bodies[bodies.length - 1].model})`);
  ok((await newCard.locator(".meta").textContent()).includes("Opus 5.6"), "and the note now says Opus 5.6");

  // Test me: one multiple-choice question about the note; tap an answer, the note's colour follows at once
  {
    // you've been getting Mechanics right in another chat: this note's first question starts a step harder
    const sw = ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url()));
    const right = (n) => Array.from({ length: n }, (_, i) => ({ at: Date.now() - 864e5 + i * 1000, ok: true }));
    await sw.evaluate((notes) => chrome.storage.local.set({ "margin:chatgpt:level-chat": { notes, chatTitle: "Statics", updated: Date.now() } }), [
      { id: "l1", title: "Moments about a point", subject: "mechanics", turns: [{ q: "why", a: "An answer." }], tests: right(3) },
    ]);
    await page.waitForTimeout(3400); // (Margin re-reads your other notes 3 s after a change)
    await newCard.locator(".foot textarea").click();
    await newCard.locator('[data-act="quiz"]').click();
    await newCard.locator(".mc-opt").first().waitFor({ timeout: 8000 });
    const qp = bodies[bodies.length - 1].prompt;
    await forget(sw, "margin:chatgpt:level-chat");
    await page.waitForTimeout(3400); // (so Margin forgets it again)
    ok(/Make it a step harder than typical course questions/.test(qp), "Test me starts at your level: right answers on the subject in another chat make a new note's first question a step harder", (qp.match(/Make it [^.(]*/) || [""])[0]);
    const qText = await newCard.locator(".a.quiz").innerText();
    ok(/Test me on this part/.test(qp) && /multiple-choice/.test(qp) && !/fresh "Note title:"/.test(qp) && qText.includes("half"), "Test me: the note asks you one multiple-choice question about this part");
    ok((await newCard.locator(".mc-opt").count()) === 4 && !/Answer:|Why:|propto/.test(qText), "...with four answers to tap, and the right one isn't given away", qText);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://claude.ai" });
    await newCard.hover();
    await newCard.locator('[data-act="copy"]').click();
    const pasted = await page.waitForTimeout(200).then(() => page.evaluate(() => navigator.clipboard.readText()));
    ok(/half/.test(pasted) && /eighth/.test(pasted) && !/Answer:|Why:|propto/.test(pasted), "...nor by copying the note", pasted.slice(-300));
    const field = newCard.locator(".foot textarea");
    ok((await field.getAttribute("placeholder")) === "Tap an answer, or type your own…" && (await newCard.locator('[data-act="quiz"]').count()) === 0, "...and the box under it takes a typed answer too");
    const sent = bodies.length;
    await newCard.locator('.mc-opt[data-pick="A"]').click();
    await newCard.locator(".a.check.no").waitFor({ timeout: 3000 }).catch(() => {});
    ok(bodies.length === sent && (await newCard.locator(".a.check.no").count()) === 1 && /eighth/.test(await newCard.locator(".a.check.no").innerText()), "Test me: a wrong tap is marked Not quite at once (no waiting), with the right one and why");
    ok((await newCard.locator(".mc-opt.wrong").count()) === 1 && (await newCard.locator(".mc-opt.right").count()) === 1 && (await newCard.locator(".mc-opt[data-pick]").count()) === 0, "...the options show your pick and the right one, and can't be tapped again");
    ok((await newCard.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#d6443a", "...and the note turns red (Focus)");
    ok((await field.getAttribute("placeholder")) === "Follow up…", "...then the box is for follow-ups again");
    await newCard.locator('[data-act="quiz"]').click();
    await newCard.locator('.mc-opt[data-pick="B"]').waitFor({ timeout: 8000 });
    ok((await newCard.locator(".a.quiz").count()) === 1 && (await newCard.locator(".tested").innerText().catch(() => "")) === "Tested 1× · 0 right", "Test me again: the last round folds into one line (Tested 1× · 0 right)");
    await shot("9-test-me-question");
    await field.fill("b");
    await page.keyboard.press("Enter");
    await newCard.locator(".a.check.ok").waitFor({ timeout: 3000 }).catch(() => {});
    ok((await newCard.locator(".a.check.ok").count()) === 1 && (await newCard.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#2e9c5a" && !(await newCard.evaluate((c) => c.classList.contains("folded"))), "Test me: the right answer (typing the letter works too) turns it green (Got it) and leaves it open to read");
    await shot("9-test-me");
    // saying it works too: "quiz me" in the box starts a question
    await field.fill("quiz me");
    await page.keyboard.press("Enter");
    await newCard.locator('.mc-opt[data-pick="B"]').waitFor({ timeout: 8000 }).catch(() => {});
    ok((await newCard.locator(".mc-opt[data-pick]").count()) === 4 && /Test me on this part/.test(bodies[bodies.length - 1].prompt) && /I picked B: right\./.test(bodies[bodies.length - 1].prompt) && !/A: wrong/.test(bodies[bodies.length - 1].prompt), "typing \"quiz me\" starts Test me (and the AI hears which answers you tapped)", bodies[bodies.length - 1].prompt.slice(0, 300));
    await newCard.locator('.mc-opt[data-pick="B"]').click();
    await newCard.locator(".a.check.ok").waitFor({ timeout: 3000 }).catch(() => {});
    // right after a test, "give me another one" means another test question, not an explanation
    await field.fill("give me another one");
    await page.keyboard.press("Enter");
    await newCard.locator(".mc-opt[data-pick]").first().waitFor({ timeout: 8000 }).catch(() => {});
    let p = bodies[bodies.length - 1].prompt;
    ok((await newCard.locator(".mc-opt[data-pick]").count()) === 4 && /Test me on this part/.test(p) && /another round: ask a NEW question/.test(p) && (await newCard.locator(".q.quiz").last().innerText()) === "give me another one", "after a test, \"give me another one\" asks a new test question (with options to tap)", p.slice(0, 300));
    await newCard.locator('.mc-opt[data-pick="A"]').click();
    await newCard.locator(".a.check.no").waitFor({ timeout: 3000 }).catch(() => {});
    await field.fill("a harder one please");
    await page.keyboard.press("Enter");
    await newCard.locator(".mc-opt[data-pick]").first().waitFor({ timeout: 8000 }).catch(() => {});
    p = bodies[bodies.length - 1].prompt;
    ok(/Make it (a step harder than typical|hard: combine|exam-hard)/.test(p) && /the point I got wrong last time/.test(p) && /I picked A: wrong/.test(p), "...\"a harder one\" asks for a harder one, aimed at what you got wrong", p.slice(0, 400));
    await newCard.locator('.mc-opt[data-pick="B"]').click();
    await newCard.locator(".a.check.ok").waitFor({ timeout: 3000 }).catch(() => {});
    // asked another way: the AI knows you were testing yourself, and its test question shows as one
    await field.fill("hmm, can you try me on that with a different scenario");
    await page.keyboard.press("Enter");
    await newCard.locator(".mc-opt[data-pick]").first().waitFor({ timeout: 8000 }).catch(() => {});
    p = bodies[bodies.length - 1].prompt;
    const shown = await newCard.locator(".a").last().innerText();
    ok(/We were just doing test questions/.test(p) && (await newCard.locator(".mc-opt[data-pick]").count()) === 4 && !/Answer:|Why:/.test(shown), "...asked in your own words, the AI knows you were testing yourself, and its question shows with options to tap", shown.slice(0, 200));
    await newCard.locator('.mc-opt[data-pick="B"]').click();
    await newCard.locator(".a.check.ok").waitFor({ timeout: 3000 }).catch(() => {});
    // Test me is optional: "Not now" puts a question aside, and nothing turns red or amber
    const accent = () => newCard.evaluate((c) => c.style.getPropertyValue("--accent"));
    const askTest = async () => {
      await field.fill("quiz me");
      await page.keyboard.press("Enter");
      await newCard.locator(".mc-opt[data-pick]").first().waitFor({ timeout: 8000 }).catch(() => {});
    };
    await askTest();
    const levels = await newCard.locator(".mc-foot .tlv button").allInnerTexts();
    ok(levels.join(",") === "Easy,Course,Exam" && (await newCard.locator(".mc-foot .tlv button.on").count()) === 1 && (await newCard.locator(".mc-foot .mc-skip").innerText()) === "Not now", "Test me: under the question, the level in one tap (Easy, Course, Exam) and Not now", levels.join(","));
    await shot("9-test-me-levels");
    let colour = await accent();
    let asked = bodies.length;
    await newCard.locator(".mc-skip").click();
    await newCard.locator(".a.check.skip").waitFor({ timeout: 3000 }).catch(() => {});
    ok((await newCard.locator(".a.check.skip").count()) === 1 && /Skipped\. It was B\)/.test(await newCard.locator(".a.check.skip").innerText()) && bodies.length === asked, "Not now: the question is put aside with its answer shown, and nothing is sent to the AI");
    ok((await accent()) === colour && (await newCard.locator(".mc-opt[data-pick], .mc-foot").count()) === 0 && (await field.getAttribute("placeholder")) === "Follow up…", "...the note keeps its colour (skipping isn't struggling), and the box is for follow-ups again", `${colour} -> ${await accent()}`);
    await askTest();
    colour = await accent();
    asked = bodies.length;
    for (const said of ["no thanks"]) {
      await field.fill(said);
      await page.keyboard.press("Enter");
    }
    await newCard.locator(".a.check.skip").last().waitFor({ timeout: 3000 }).catch(() => {});
    ok(bodies.length === asked && (await newCard.locator(".a").last().getAttribute("class")).includes("skip") && (await accent()) === colour && !(await newCard.locator(".a.check.no").count()), "...typing \"no thanks\" under a question skips it too, never marked Not quite", await newCard.locator(".a").last().innerText());
    // the level in one tap: a new question at that level replaces the waiting one, and later ones carry on from it
    await askTest();
    ok(/I picked nothing \(I skipped it\)/.test(bodies[bodies.length - 1].prompt) && !/I picked -/.test(bodies[bodies.length - 1].prompt), "...and the AI hears you skipped it, not that you got it wrong", bodies[bodies.length - 1].prompt.slice(0, 200));
    const on = await newCard.locator(".tlv button.on").innerText();
    const pick = on === "Exam" ? "Easy" : "Exam";
    asked = bodies.length;
    await newCard.locator(".tlv button", { hasText: pick }).click();
    await newCard.locator(".tlv button.on", { hasText: pick }).waitFor({ timeout: 8000 }).catch(() => {});
    p = bodies[bodies.length - 1].prompt;
    ok(bodies.length === asked + 1 && (pick === "Exam" ? /Make it exam-hard/ : /Make it a little easier/).test(p) && (await newCard.locator(".q.quiz").last().innerText()) === `Test me · ${pick}`, `Tap ${pick}: a new question at that level`, (p.match(/Make it [^.(]*/) || [""])[0]);
    ok((await newCard.locator(".mc-opt[data-pick]").count()) === 4 && (await newCard.locator(".a.quiz").count()) === 1 && (await newCard.locator(".tlv button.on").innerText()) === pick, "...it takes the waiting question's place, and shows as the level you're at");
    await newCard.locator('.mc-opt[data-pick="B"]').click();
    await newCard.locator(".a.check.ok").waitFor({ timeout: 3000 }).catch(() => {});
    await askTest();
    p = bodies[bodies.length - 1].prompt;
    ok((pick === "Exam" ? /Make it exam-hard/ : /Make it (a little easier|at the level of my course)/).test(p), "...and the next question carries on from the level you picked", (p.match(/Make it [^.(]*/) || [""])[0]);
    await newCard.locator('.mc-opt[data-pick="B"]').click();
    await newCard.locator(".a.check.ok").waitFor({ timeout: 3000 }).catch(() => {});
    // Make it bigger: the note opens in the middle of the screen in bigger type, Esc puts it back
    // (more on it in e2e-big.mjs; here it's a practice question, with what goes with it)
    {
      await page.waitForTimeout(300);
      await newCard.hover();
      await page.waitForTimeout(300);
      const small = await newCard.boundingBox();
      const bigger = newCard.locator('.hb[data-act="expand"]');
      ok((await bigger.getAttribute("title")) === "Make it bigger" && (await bigger.isVisible()), "Make it bigger: the button is at the note's top right");
      await bigger.click();
      await page.waitForTimeout(600);
      const big = await newCard.boundingBox();
      const vw = page.viewportSize().width;
      const fs = await newCard.locator(".a").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      ok((await newCard.evaluate((c) => c.classList.contains("big"))) && big.width > small.width + 200 && Math.abs(big.x + big.width / 2 - vw / 2) < 4 && fs >= 16 && (await newCard.locator(".foot textarea").isVisible()), `...it opens in the middle of the screen, wide, in bigger type, and still takes follow-ups (${Math.round(big.width)}px, ${fs}px text)`);
      const onTop = await newCard.evaluate((c) => {
        const r = c.getBoundingClientRect();
        const hit = c.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + 40);
        return !!hit && c.contains(hit);
      });
      ok(onTop, "...over the shade, not under it");
      await shot("9b-bigger");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      const back = await newCard.boundingBox();
      ok(!(await newCard.evaluate((c) => c.classList.contains("big"))) && !(await S(".big-shade").count()) && back && Math.abs(back.width - small.width) < 4, "...Esc puts it back beside its line, the same size as before");
      await newCard.locator('.hb[data-act="expand"]').evaluate((b) => b.click());
      await page.waitForTimeout(600);
      await S(".big-shade").click({ position: { x: 10, y: 10 } });
      await page.waitForTimeout(500);
      ok(!(await newCard.evaluate((c) => c.classList.contains("big"))), "...and so does a press beside it");
    }
  }

  // Revise: one tap in the notes list tests you on every note that's due, one after another
  {
    await S(".mb-pill").click();
    await page.waitForTimeout(500);
    const rev = S(".mb-revise");
    const label = (await rev.isVisible()) ? await rev.innerText() : "";
    const n = +(label.match(/Revise (\d+)/) || [0, 0])[1];
    ok(n >= 1, `Revise: the notes list offers to revise the notes that are due ("${label}")`);
    await rev.click();
    let right = 0;
    for (let i = 0; i < n; i++) {
      const asking = S('.card:has(.mc-opt[data-pick])');
      await asking.waitFor({ timeout: 10000 });
      const card = S(`.card[data-id="${await asking.getAttribute("data-id")}"]`);
      await card.locator('.mc-opt[data-pick="B"]').click();
      await card.locator(".a.check.ok").last().waitFor({ timeout: 10000 });
      right++;
      const next = card.locator('[data-act="rev-next"]');
      const nt = await next.innerText();
      if (i === 0) ok(n === 1 ? /Finish/.test(nt) : nt.includes(`Next (2 of ${n})`), `Revise: after each answer, on to the next note ("${nt}")`);
      await next.click();
    }
    await S('.toast:has-text("Revision done")').waitFor({ timeout: 5000 }).catch(() => {});
    ok(/Revision done: \d+ of \d+ right/.test(await S(".toast").last().innerText().catch(() => "")) && right === n, `Revise: a score at the end (${await S(".toast").last().innerText().catch(() => "")})`);
    await S(".mb-pill").click();
    await page.waitForTimeout(500);
    ok(!(await S(".mb-revise").isVisible()), "Revise: nothing left to revise until the green notes are due again");
    await page.mouse.click(700, 500);
    await page.waitForTimeout(400);
  }

  // To revise: the count on Margin's icon, and the popup's list opens the chat and starts Revise
  {
    const sw = ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url()));
    const badge = () => sw.evaluate(() => chrome.action.getBadgeText({}));
    // the count updates a moment after a change: wait (up to 6 s) for the expected count, then check
    const badgeIs = async (want) => {
      for (let i = 0; i < 60 && (await badge()) !== want; i++) await page.waitForTimeout(100);
      return badge();
    };
    await page.waitForTimeout(2500);
    ok((await badgeIs("")) === "", `icon: no count when nothing is due ("${await badge()}")`);
    if (await newCard.evaluate((c) => c.classList.contains("folded"))) await newCard.locator('[data-act="fold"]').click();
    await page.waitForTimeout(300);
    await newCard.locator('.lv [data-lv="focus"]').evaluate((b) => b.click()); // (it sits below this window's edge)
    ok((await badgeIs("1")) === "1", `icon: a red note shows as 1 to revise ("${await badge()}")`, await sw.evaluate(async () => JSON.stringify(Object.entries(await chrome.storage.local.get(null)).map(([k, v]) => [k, v && v.notes ? v.notes.map((n) => n.level || "-") : typeof v === "object" ? JSON.stringify(v).slice(0, 80) : v]).filter(([k]) => /margin:|studyPick|dueBadge/.test(k)))) + " after updateBadge: " + await sw.evaluate(async () => (await updateBadge(), chrome.action.getBadgeText({}))).catch((e) => e.message));
    const extId = sw.url().split("/")[2];
    const was = await sw.evaluate(() => chrome.storage.local.get("usage").then((r) => r.usage));
    const today = new Date();
    const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    await sw.evaluate((u) => chrome.storage.local.set({ usage: u }), { ...was, days: [dk(new Date(Date.now() - 864e5)), dk(today)] });
    const pop = await ctx.newPage();
    await pop.goto(`chrome-extension://${extId}/src/popup.html`);
    await pop.locator("#streak:not(.hide)").waitFor({ timeout: 3000 }).catch(() => {});
    const streakText = await pop.locator("#streak").innerText().catch(() => "");
    await pop.locator("#streak").click().catch(() => {});
    ok(streakText === "🔥 2" && (await pop.locator("#share:not(.hide) canvas").count()) === 1, `popup: 🔥 2 top right; tap it for the card to share (${streakText})`);
    await pop.locator("#streak").click().catch(() => {});
    await sw.evaluate((u) => chrome.storage.local.set({ usage: u }), was);
    await pop.locator("#revise:not(.hide) button.row").first().waitFor({ timeout: 5000 }).catch(() => {});
    const rowText = await pop.locator("#revise button.row").first().innerText().catch(() => "");
    await pop.screenshot({ path: path.join(out, "10-popup-revise.png") });
    ok(/Claude · tap to revise/.test(rowText) && /\b1\b/.test(rowText) && /To revise · 1 note/.test(await pop.locator("#reviseHead").innerText()), `popup: the chat with a note to revise (${rowText.replace(/\n/g, " | ")})`);
    const quizzes = await S(".a.quiz").count();
    await pop.locator("#revise button.row").first().click();
    await page.bringToFront();
    await newCard.locator('.foot textarea[placeholder="Tap an answer, or type your own…"]').waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
    void quizzes;
    ok((await newCard.locator(".foot textarea").getAttribute("placeholder")) === "Tap an answer, or type your own…", "popup: one tap opens that chat and starts revising it");
    await pop.close().catch(() => {});
    await newCard.locator(".foot textarea").fill("an eighth");
    await page.keyboard.press("Enter");
    await newCard.locator('[data-act="rev-next"]').waitFor({ state: "attached", timeout: 10000 });
    await newCard.locator('[data-act="rev-next"]').evaluate((b) => b.click());
    ok((await badgeIs("")) === "", "icon: and the count clears once it's revised");
  }

  // drag ✎ to the top-left; it stays there after a reload
  await page.mouse.move(700, 400);
  const pb = await S(".mb-power").boundingBox();
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2, { steps: 8 });
  await page.mouse.down();
  await page.mouse.move(160, 120, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const moved = await S(".mb-power").boundingBox();
  ok(moved.y < 200 && moved.x < 300 && (await S(".mb-bar.mb-off").count()) === 0 && !(await S(".mb-mi-power").isVisible()), `dragging ✎ moves it (no click, no menu) (${Math.round(moved.x)},${Math.round(moved.y)})`);
  await S(".mb-pill").click();
  await page.waitForTimeout(500);
  const tb = await S(".mb-tray").boundingBox();
  ok(tb && tb.y > moved.y, "near the top, the notes list opens downwards");
  await page.mouse.click(700, 500);
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForTimeout(2000);
  const after = await S(".mb-power").boundingBox();
  ok(after && Math.abs(after.x - moved.x) < 3 && Math.abs(after.y - moved.y) < 3, "✎ stays where you put it after a reload");
  // split screen (a half-width window): ✎ dropped over the answer stays there, even after a reload
  await page.setViewportSize({ width: 720, height: 800 });
  await page.waitForTimeout(600);
  const pb2 = await S(".mb-power").boundingBox();
  await page.mouse.move(pb2.x + pb2.width / 2, pb2.y + pb2.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.mouse.move(360, 420, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(1200);
  const half = await S(".mb-power").boundingBox();
  ok(half && Math.abs(half.x + half.width / 2 - 360) < 30 && Math.abs(half.y + half.height / 2 - 420) < 30, `split screen: ✎ stays where you drop it, even over the answer (${Math.round(half.x)},${Math.round(half.y)})`);
  await page.reload();
  await page.waitForTimeout(2000);
  const half2 = await S(".mb-power").boundingBox();
  ok(half2 && Math.abs(half2.x - half.x) < 3 && Math.abs(half2.y - half.y) < 3, "split screen: ...and after a reload");
  // in its own corner, ✎ waits just above the message box (its model menu and Send are there)
  await page.evaluate(() => {}); // (storage is reset from the background below)
  await ctx.serviceWorkers().find((w) => /\/src\/background\.js$/.test(w.url())).evaluate(() => chrome.storage.local.remove("barPos"));
  await page.waitForTimeout(1500);
  const corner = await S(".mb-power").boundingBox();
  const boxTop = await page.evaluate(() => document.querySelector(".composer div[contenteditable]").getBoundingClientRect().top);
  ok(corner && corner.y + corner.height <= boxTop && corner.x > 360, `split screen: in its corner, ✎ sits just above the message box, not on it (✎ at x ${Math.round(corner.x)}, ends at ${Math.round(corner.y + corner.height)}, box starts at ${Math.round(boxTop)})`);
}

const video = page.video();
await ctx.close();
if (video) {
  const v = await video.path();
  fs.renameSync(v, path.join(out, "demo.webm"));
  fs.writeFileSync(path.join(out, "demo-end.txt"), String(demoEnd));
  console.log("video:", path.join(out, "demo.webm"));
}
console.log("screenshots in", out);
