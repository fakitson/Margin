// Review script (not part of the test suite): screenshots of a note and of the
// question box in every state, light and dark, so their look can be judged side by side.
// Open, folded, thinking, streaming, error, expanded, pinned, free, many follow-ups,
// long math, hover, all 8 colours (tinted), the palette, the model menu, the question
// box (empty, typed), docked in a wide margin and inline under a line on a narrow window.
// Run: node test/review-cards.mjs [tag]   -> test/out/cards/<tag>/*.png
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const tag = process.argv[2] || "now";
const out = path.join(here, "out", "cards", tag);
fs.mkdirSync(out, { recursive: true });
const CONV = "11111111-2222-4333-8444-555555555555";
const KEY = `margin:claude:${CONV}`;
const COLORS = ["#c96442", "#2f7d6d", "#5b5bd6", "#b5832a", "#b8487a", "#3b7bbf", "#c2413b", "#6b7280"];

const ANSWER = "It's the **sign convention**: sagging-positive moment. The piece right of the cut is pulled down by $P$, so the top is in tension and the moment is negative.\n\nThe lever arm is $(L - x)$ because that's how far the cut is from the load.";
const MATH =
  "Integrate the curvature twice:\n\n$$EI\\,v''(x) = -P(L-x)$$\n\n$$EI\\,v'(x) = -P\\left(Lx - \\frac{x^2}{2}\\right) + C_1$$\n\n$$EI\\,v(x) = -P\\left(\\frac{Lx^2}{2} - \\frac{x^3}{6}\\right) + C_1 x + C_2$$\n\nWith $v(0)=v'(0)=0$ both constants vanish, so $v(L) = -\\dfrac{PL^3}{3EI}$.";
const sse = (text) => {
  const parts = text.match(/.{1,18}/gs) || [];
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}-${Math.random()}`, model: "claude-sonnet-5-5-20261001" } })}\n\n`;
  for (const p of parts) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};

async function run({ width, height, dark, name }) {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-cards-"));
  const ctx = await chromium.launchPersistentContext(userDir, {
    channel: "chromium",
    headless: true,
    viewport: { width, height },
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  await ctx.route("https://claude.ai/**", async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
    if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
    if (/\/chat_conversations$/.test(p) && req.method() === "POST") {
      const body = req.postDataJSON();
      return route.fulfill({ json: { uuid: body.uuid, name: body.name } });
    }
    if (/\/completion$/.test(p)) {
      const body = req.postDataJSON();
      const slow = /SLOWQ/.test(body.prompt);
      await new Promise((r) => setTimeout(r, slow ? 6000 : 250));
      return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(ANSWER) });
    }
    if (p.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude.html"), "utf8") });
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
  const page = ctx.pages()[0] || (await ctx.newPage());
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, studyPick: { colors: true, quiz: true, cards: true } }));
  const wait = (ms) => page.waitForTimeout(ms);
  const S = (sel) => page.locator("margin-notes").locator(sel);
  const setDark = (on) =>
    page.evaluate((on) => {
      document.documentElement.dataset.mode = on ? "dark" : "light";
      document.body.style.background = on ? "#262624" : "";
      document.body.style.color = on ? "#ece8df" : "";
      document.querySelectorAll(".side,.composer,[data-margin-user]").forEach((e) => (e.style.background = on ? "#1f1e1d" : ""));
    }, on);
  const th = dark ? "dark" : "light";
  const shotEl = async (loc, file, pad = 14) => {
    const b = await loc.boundingBox();
    if (!b) return console.log("no box for", file);
    const clip = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: Math.min(width - Math.max(0, b.x - pad), b.width + pad * 2), height: Math.min(height - Math.max(0, b.y - pad), b.height + pad * 2) };
    await page.screenshot({ path: path.join(out, `${name}-${th}-${file}.png`), clip });
  };
  const shot = (file) => page.screenshot({ path: path.join(out, `${name}-${th}-${file}.png`) });

  await page.goto(`https://claude.ai/chat/${CONV}`);
  await page.waitForSelector(".font-claude-response .katex-display");
  await setDark(dark);
  await wait(1000);

  // the question box: ask on a real line so the stored note has a real anchor
  const line = page.locator(".font-claude-response p", { hasText: "no deflection and no slope" });
  await line.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await wait(300);
  const lb = await line.boundingBox();
  await page.mouse.move(lb.x + 120, lb.y + lb.height / 2, { steps: 4 });
  await wait(200);
  await page.mouse.dblclick(lb.x + 120, lb.y + lb.height / 2);
  await S(".compose textarea").waitFor();
  await wait(500);
  await shotEl(S(".card.composer"), "composer-empty");
  await page.keyboard.type("Why are both constants zero here, and not just one?");
  await wait(250);
  await shotEl(S(".card.composer"), "composer-typed");
  await shot("composer-page");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card:not(.composer)")].some((c) => !c.classList.contains("busy") && c.querySelector(".meta")), null, { timeout: 10000 });
  await wait(600);
  await page.mouse.move(5, 5);
  await wait(400);
  const realCard = S(".card:not(.composer)").first();
  await shotEl(realCard, "docked-rest");
  await realCard.locator(".title").hover();
  await wait(400);
  await shotEl(realCard, "docked-hover");
  await shot("docked-page");

  if (name !== "wide") return ctx.close();

  // ---- seeded notes in every state, pinned on a grid so each can be cut out ----
  const base = (await sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), KEY)).notes[0];
  const mk = (id, extra, col, row) => ({ ...base, id, mode: "pin", scr: { x: 20 + col * 350, y: 20 + row * 440 }, w: 320, h: null, state: "open", expanded: false, createdAt: Date.now() + col + row * 10, ...extra });
  const turns1 = [{ q: "Where does the minus sign come from?", a: ANSWER }];
  const seeds = [
    mk("open", { turns: turns1, model: "claude-sonnet-5-5-20261001" }, 0, 0),
    mk("folded", { turns: turns1, state: "folded" }, 1, 0),
    mk("error", { turns: [{ q: "Why is the lever arm L minus x?", a: "" }] }, 1, 0.25),
    mk("followups", { turns: [...turns1, { q: "Simpler", a: "The load pulls the free end **down**, so the beam curves like a frown: negative moment." }, { q: "And the lever arm?", a: "It's the distance from the cut to the load: $L - x$." }, { q: "Give an example", a: "At $x = 0$ the arm is $L$, the longest, so the moment is biggest at the wall." }], model: "claude-haiku-5-5-20261001", len: 0 }, 2, 0),
    mk("math", { turns: [{ q: "Show this step in detail", a: MATH }], model: "claude-opus-5-5-20261001", len: 2 }, 3, 0),
    mk("busy", { turns: turns1 }, 0, 1),
    mk("stream", { turns: turns1 }, 1, 1),
    mk("longq", { turns: [{ q: "Why does doubling the length of the beam make the tip deflection eight times bigger and not just twice as big?", a: "Because $\\delta \\propto L^3$." }], modelPick: "claude-haiku-5-5", model: "claude-sonnet-5-5-20261001" }, 2, 1),
  ];
  const putSeeds = async (notes, colors) => {
    await sw.evaluate(([k, v, c]) => chrome.storage.local.set({ [k]: v, colors: c }), [KEY, { sideConvId: "side-1", notes }, colors]);
    await page.reload();
    await page.waitForSelector(".font-claude-response .katex-display");
    await setDark(dark);
    await wait(1400);
  };
  await putSeeds(seeds, false);
  // thinking and streaming are moments: draw them by hand on two answered notes
  await page.evaluate(() => {
    const sh = document.querySelector("margin-notes").shadowRoot;
    const busy = sh.querySelector('.card[data-id="busy"]');
    busy.classList.add("busy");
    busy.querySelector(".turns .a").innerHTML = '<div class="skel" aria-label="Thinking"><i></i><i></i><i></i></div>';
    busy.querySelectorAll(".more,.meta").forEach((e) => e.remove());
    busy.querySelector(".foot input").disabled = true;
    const st = sh.querySelector('.card[data-id="stream"]');
    st.classList.add("busy");
    st.querySelectorAll(".more,.meta").forEach((e) => e.remove());
    const ps = st.querySelectorAll(".turns .a p");
    ps[ps.length - 1].remove();
    st.querySelector(".foot input").disabled = true;
  });
  await wait(300);
  await page.mouse.move(5, 890);
  await wait(400);
  await shot("grid");
  for (const s of seeds) await shotEl(S(`.card[data-id="${s.id}"]`), `note-${s.id}`);
  await S('.card[data-id="open"] .title').hover();
  await wait(450);
  await shotEl(S('.card[data-id="open"]'), "note-open-hover");
  await S('.card[data-id="open"] .foot input').click();
  await page.keyboard.type("and if the load were in the middle?");
  await wait(300);
  await shotEl(S('.card[data-id="open"]'), "note-open-typing");
  await S('.card[data-id="open"] .meta .model').click();
  await wait(400);
  await shot("model-menu");
  await page.keyboard.press("Escape");
  await page.mouse.click(1400, 880);

  // expanded, free (dragged off its line), wide margin docked
  await putSeeds([mk("expanded", { turns: [{ q: "Show this step in detail", a: MATH }], expanded: true, w: 560 }, 0, 0), { ...base, id: "free", turns: turns1, mode: "free", off: { dx: -360, dy: 80 }, w: 300, state: "open", createdAt: Date.now() }], false);
  await page.mouse.move(5, 890);
  await wait(300);
  await shotEl(S('.card[data-id="expanded"]'), "note-expanded");
  await shotEl(S('.card[data-id="free"]'), "note-free");
  await shot("expanded-free");

  // colours: 8 tinted notes
  const tinted = COLORS.map((c, i) => mk(`c${i}`, { turns: i % 2 ? turns1 : [{ q: "Where does the minus sign come from?", a: "The load bends the beam so its top is in **tension**: negative moment." }], color: c, h: null, w: 320 }, i % 4, i < 4 ? 0 : 0.85));
  await putSeeds(tinted, true);
  await page.mouse.move(5, 890);
  await wait(300);
  await shot("tinted-grid");
  for (let i = 0; i < 8; i++) await shotEl(S(`.card[data-id="c${i}"]`), `tinted-${i}`);
  await S('.card[data-id="c2"] .title').hover();
  await wait(300);
  await S('.card[data-id="c2"] .foot input').click();
  await wait(300);
  await shotEl(S('.card[data-id="c2"]'), "tinted-2-hover-focus");
  await S('.card[data-id="c1"] .dot').click();
  await wait(400);
  await shotEl(S(".palette"), "palette", 40);
  await ctx.close();
}

for (const dark of [false, true]) {
  await run({ width: 1440, height: 900, dark, name: "wide" });
  await run({ width: 900, height: 900, dark, name: "narrow" });
  await run({ width: 1920, height: 1000, dark, name: "gutter" });
}
console.log("screenshots in", out);
