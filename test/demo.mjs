// Records the README demo video: Margin's best moves on a study problem.
// Same offline stand-in for claude.ai as test/e2e.mjs, nothing goes online.
// Run: node test/demo.mjs   -> test/out/demo-raw.webm (then: sh scripts/demo-video.sh)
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
const CONV = "11111111-2222-4333-8444-555555555555";
const W = 1600, H = 900;

const ANSWERS = [
  [/minus/i, "It's a **sign convention**. Cut the beam and look right: $P$ pulls the tip *down*, so the beam curves like a frown (top stretched, bottom squashed). Engineers call that negative bending.\n\nThe lever arm is just how far the cut is from the load: $(L - x)$."],
  [/why\?/i, "The wall **clamps** the beam. At $x = 0$ it can't move, $v(0)=0$, and can't tilt, $v'(0)=0$.\n\nPut $x=0$ into the slope equation: every term with $x$ disappears, leaving $C_1 = 0$. Same trick on $v$ gives $C_2 = 0$."],
  [/simpl|like i'm|five/i, "Imagine holding a ruler flat off a table edge and pressing its tip. It bends most near the table, where the push has the most leverage. $M(x)$ is that leverage at each point; it's biggest at the wall."],
  [/8|eight/i, "Because $\\delta \\propto L^3$, and $(2L)^3 = 8L^3$.\n\nLength sneaks in three times: once in the lever arm, then twice more as curvature adds up into slope, then deflection."],
];
const answerFor = (prompt) => {
  const q = (prompt.match(/My question about that part: (.*)/) || [null, prompt])[1];
  for (const [re, a] of ANSWERS) if (re.test(q)) return a;
  return "It follows from the line above by integrating once with respect to $x$.";
};
const sse = (text, model) => {
  const parts = text.match(/.{1,10}/gs) || [];
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}`, model: `${model || "claude-sonnet-5-5"}-20261001` } })}\n\n`;
  for (const p of parts) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-demo-"));
const tLaunch = Date.now();
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  recordVideo: { dir: out, size: { width: W, height: H } },
});
await ctx.route("https://claude.ai/**", async (route) => {
  const req = route.request(), p = new URL(req.url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
  if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  if (/\/chat_conversations$/.test(p) && req.method() === "POST") { const b = req.postDataJSON(); return route.fulfill({ json: { uuid: b.uuid, name: b.name } }); }
  if (p.endsWith(`/chat_conversations/${CONV}`) && req.method() === "GET")
    return route.fulfill({ json: { uuid: CONV, current_leaf_message_uuid: "m2", chat_messages: [
      { uuid: "m1", parent_message_uuid: "00000000-0000-4000-8000-000000000000", sender: "human", content: [{ type: "text", text: "Derive the tip deflection of a cantilever beam." }] },
      { uuid: "m2", parent_message_uuid: "m1", sender: "assistant", content: [{ type: "text", text: "Setup ... v(L) = -PL^3/(3EI)" }] },
    ] } });
  if (/\/completion$/.test(p)) {
    const b = req.postDataJSON();
    await new Promise((r) => setTimeout(r, 700));
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(answerFor(b.prompt), b.model) });
  }
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude.html"), "utf8") });
});

await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
const marks = [];
const mark = (name) => marks.push([name, (Date.now() - tLaunch) / 1000]); // seconds into the video
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector(".font-claude-response .katex-display");
// a soft cursor and a caption pill, drawn into the page so the video shows them
await page.evaluate(() => {
  const c = document.createElement("div");
  c.id = "fake-cursor";
  c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#1f1d1a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: 2147483647, pointerEvents: "none", transform: "translate(-3px,-2px)", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.25))" });
  document.body.appendChild(c);
  addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; window.__mx = e.clientX; window.__my = e.clientY; }, true);
  const cap = document.createElement("div");
  cap.id = "demo-cap";
  Object.assign(cap.style, {
    position: "fixed", left: "calc(50% + 110px)", bottom: "92px", transform: "translate(-50%, 8px)", zIndex: 2147483646, pointerEvents: "none",
    background: "rgba(31,29,26,.92)", color: "#fff", font: "600 21px/1.2 Inter, -apple-system, system-ui, sans-serif", letterSpacing: "-.01em",
    padding: "13px 22px", borderRadius: "999px", boxShadow: "0 8px 30px rgba(0,0,0,.18)", opacity: "0", transition: "opacity .35s, transform .35s", whiteSpace: "nowrap",
  });
  document.body.appendChild(cap);
  window.__cap = (t) => {
    if (!t) { cap.style.opacity = "0"; cap.style.transform = "translate(-50%, 8px)"; return; }
    cap.innerHTML = t; cap.style.opacity = "1"; cap.style.transform = "translate(-50%, 0)";
  };
});
const caption = (t) => page.evaluate((t) => window.__cap(t), t);
const S = (sel) => page.locator("margin-notes").locator(sel);
const glide = async (loc, opts = {}) => {
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + (opts.dx ?? b.width / 2), b.y + (opts.dy ?? b.height / 2), { steps: opts.steps ?? 18 });
};
const dbl = async () => { const p = await page.evaluate(() => [window.__mx, window.__my]); await page.mouse.dblclick(p[0], p[1]); };
const blur = () => page.evaluate(() => { const r = document.querySelector("margin-notes").shadowRoot; r.activeElement && r.activeElement.blur(); document.activeElement && document.activeElement.blur(); });
const type = (t) => page.keyboard.type(t, { delay: 38 });
const ans = ".font-claude-response";
const scrollTo = (loc, block = "center") => loc.evaluate((e, block) => e.scrollIntoView({ block, behavior: "smooth" }), block);

await page.mouse.move(900, 160);
mark("start");
await wait(700);

// 1. the hero move
await caption("Stuck on one line? <span style='color:#f3a27a'>Double-click it.</span>");
const moment = page.locator(`${ans} .katex-display`).first();
await glide(moment, { dx: 140, steps: 30 });
await wait(650);
await dbl();
await wait(350);
await type("Where does the minus sign come from?");
await wait(250);
await page.keyboard.press("Enter");
await caption("A short, tutor-style answer, right beside the line");
await S('.card .a:has-text("sign convention")').waitFor();
await wait(2600);

// 2. a one-tap question on another line
const bc = page.locator(`${ans} p`, { hasText: "no deflection and no slope" });
await caption("One tap for the classic: <span style='color:#f3a27a'>Why?</span>");
await glide(bc, { dx: 220, steps: 26 });
await wait(450);
await dbl();
await wait(450);
const why = S('.chips button:has-text("Why?")');
await glide(why, { steps: 14 });
await wait(250);
await why.click();
await S('.card .a:has-text("clamps")').waitFor();
await wait(2300);

// 3. follow up inside the note
const first = S(".card").first();
await caption("Still fuzzy? Follow up inside the note");
await scrollTo(moment);
await wait(500);
await glide(first.locator(".foot input"), { steps: 20 });
await first.locator(".foot input").click();
await type("Explain it like I'm five");
await page.keyboard.press("Enter");
await S('.card .a:has-text("ruler")').waitFor();
await blur();
await wait(2600);

// 4. select a few words anywhere
const tip = page.locator(`${ans} p`, { hasText: "8 times larger" });
await caption("Or select any words and <span style='color:#f3a27a'>✎ Ask Margin</span>");
await scrollTo(tip);
await wait(700);
{
  const b = await tip.boundingBox();
  const range = await tip.evaluate((p) => {
    const r = document.createRange(), tn = [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent.includes("8 times"));
    const i = tn.textContent.indexOf("Doubling"), j = tn.textContent.indexOf("larger") + 6;
    r.setStart(tn, i); const a = r.getBoundingClientRect(); r.setEnd(tn, j); const z = r.getBoundingClientRect();
    return { x0: a.left, x1: z.right, y: z.top + z.height / 2 };
  }).catch(() => ({ x0: b.x + 330, x1: b.x + 620, y: b.y + b.height / 2 }));
  await page.mouse.move(range.x0 + 1, range.y, { steps: 18 });
  await wait(200);
  await page.mouse.down();
  await page.mouse.move(range.x1, range.y, { steps: 22 });
  await page.mouse.up();
}
await wait(500);
await glide(S(".sel-chip"), { steps: 14 });
await wait(250);
await S(".sel-chip").click();
await wait(350);
await type("Why 8 and not 2?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("sneaks in")').waitFor();
await blur();
await wait(2500);

// 5. pin a note: it stays on screen while you scroll
const bcCard = S(".card").nth(1);
await caption("Pin a note. It stays put while you scroll.");
await scrollTo(bc);
await wait(700);
await glide(bcCard.locator(".title"), { steps: 16 });
await wait(350);
await glide(bcCard.locator('[data-act="pin"]'), { steps: 10 });
await wait(250);
await bcCard.locator('[data-act="pin"]').click();
await wait(600);
await page.mouse.move(820, 450, { steps: 16 });
for (const y of [-260, -260, -200]) { await page.mouse.wheel(0, y); await wait(420); }
await wait(900);
for (const y of [240, 240, 240]) { await page.mouse.wheel(0, y); await wait(380); }
await wait(900);

// 6. sticky notes: colour and drag
await caption("Colour them. Drag them. It's your notebook.");
await scrollTo(moment, "start");
await wait(700);
await glide(first.locator(".dot"), { steps: 16 });
await wait(200);
await first.locator(".dot").click();
await wait(350);
const sw = S('.palette .sw[data-c="#2f7d6d"]');
await glide(sw, { steps: 10 });
await sw.click();
await wait(700);
{
  const hb = await first.locator(".title").boundingBox();
  const cardX = (await first.boundingBox()).x;
  await glide(first.locator(".title"), { steps: 12 });
  await page.mouse.down();
  await page.mouse.move(hb.x + hb.width / 2 - (cardX - 250), hb.y + 70, { steps: 36 });
  await page.mouse.up();
}
await wait(1200);

// 7. everything in one list
await caption("Every note, one click away");
await glide(S(".mb-pill"), { steps: 22 });
await wait(250);
await S(".mb-pill").click();
await wait(2600);
await caption("");
await page.mouse.move(1200, 820, { steps: 16 });
await wait(700);
mark("end");

const video = page.video();
await ctx.close();
fs.renameSync(await video.path(), path.join(out, "demo-raw.webm"));
fs.writeFileSync(path.join(out, "demo-marks.json"), JSON.stringify(marks));

// title and end cards, same size as the video
{
  const logo = "data:image/png;base64," + fs.readFileSync(path.join(ext, "icons/32.png")).toString("base64");
  const card = (size, title, sub, foot) => `<html><body style="margin:0;width:${W}px;height:${H}px;background:#f8f6f0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Inter,-apple-system,system-ui,sans-serif">
<img src="${logo}" style="width:${size}px;height:${size}px;image-rendering:pixelated">
<div style="font:700 88px/1.05 Georgia,'Times New Roman',serif;color:#1f1d1a;letter-spacing:-.02em;margin-top:42px">${title}</div>
<div style="font-size:34px;color:#6b665b;margin-top:22px">${sub}</div>
${foot ? `<div style="font-size:26px;color:#9a9488;margin-top:52px">${foot}</div>` : ""}</body></html>`;
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: H } });
  await p.setContent(card(192, "Margin", 'Double-click any line. Ask about <i style="color:#C8461B">just</i> that line.'));
  await p.screenshot({ path: path.join(out, "demo-intro.png") });
  await p.setContent(card(160, "Margin notes that answer back.", "For Claude, ChatGPT and Gemini. No API key, uses your own login.", "Free &amp; open source · github.com/fakitson/margin"));
  await p.screenshot({ path: path.join(out, "demo-outro.png") });
  await b.close();
}
console.log("video:", path.join(out, "demo-raw.webm"), JSON.stringify(marks));
