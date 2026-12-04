// Records the README demo video: Margin's best moves, fast. Part A on a stand-in claude.ai
// (a study problem): double-click a line, a one-tap "Why?", select words and ask, red to
// green, the notes list. Part G: the same on a stand-in ChatGPT. Part B on a stand-in news
// site: highlight and ask, then the one-tap Summarise by the headline. Part K: your notes
// sync and back up. Everything is offline; nothing goes online.
// Run: node test/demo.mjs   -> test/out/demo-raw.webm + demo-marks.json (then: sh scripts/demo-video.sh)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const CONV = "11111111-2222-4333-8444-555555555555";
const W = 1600, H = 900;

// A copy of Margin with "every website" already allowed (a test can't click the browser's prompt).
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-demo-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const ANSWERS = [
  [/minus/i, "It's a **sign convention**. Cut the beam and look right: $P$ pulls the tip *down*, so the beam curves like a frown. Engineers call that negative bending.\n\nNote title: Where the minus sign comes from"],
  [/why\?/i, "The wall **clamps** the beam: at $x = 0$ it can't move, $v(0)=0$, and can't tilt, $v'(0)=0$. Put $x=0$ in and every $C$ drops out.\n\nNote title: Why the constants are zero"],
  [/8|eight/i, "Because $\\delta \\propto L^3$, and $(2L)^3 = 8L^3$. Length sneaks in three times: lever arm, slope, deflection.\n\nNote title: Why doubling L gives 8 times"],
  [/cold/i, "Cold makes the battery's liquid **thicker**, so the ions crawl. The phone sees the voltage dip and *thinks* it's empty. Warm it up and the charge is still there.\n\nNote title: Why cold drains a phone"],
];
const SUMMARY = "- Cold doesn't drain the battery; it slows the ions inside it.\n- The voltage dips, so the phone shuts down early.\n- Warm it up and most of the charge comes back.\n\nWhy it matters: an inside pocket saves your battery.";
const answerFor = (prompt) => {
  if (prompt.includes("<page>")) return SUMMARY;
  const q = (prompt.match(/My question about that part: (.*)/) || [null, prompt])[1];
  for (const [re, a] of ANSWERS) if (re.test(q)) return a;
  return "It follows from the line above by integrating once with respect to $x$.\n\nNote title: Where this line comes from";
};
const sse = (text, model) => {
  const parts = text.match(/.{1,12}/gs) || [];
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, model: `${model || "claude-sonnet-5-5"}-20261001` } })}\n\n`;
  for (const p of parts) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-demo-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  recordVideo: { dir: out, size: { width: W, height: H } },
});
const tLaunch = Date.now(); // the video starts as the browser comes up
await ctx.route("https://claude.ai/**", async (route) => {
  const req = route.request(), p = new URL(req.url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(src, "vendor/katex", path.basename(p)) });
  if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  if (/\/chat_conversations$/.test(p) && req.method() === "POST") { const b = req.postDataJSON(); return route.fulfill({ json: { uuid: b.uuid, name: b.name } }); }
  if (p.endsWith(`/chat_conversations/${CONV}`) && req.method() === "GET")
    return route.fulfill({ json: { uuid: CONV, current_leaf_message_uuid: "m2", chat_messages: [
      { uuid: "m1", parent_message_uuid: "00000000-0000-4000-8000-000000000000", sender: "human", content: [{ type: "text", text: "Derive the tip deflection of a cantilever beam." }] },
      { uuid: "m2", parent_message_uuid: "m1", sender: "assistant", content: [{ type: "text", text: "Setup ... v(L) = -PL^3/(3EI)" }] },
    ] } });
  if (/\/completion$/.test(p)) {
    const b = req.postDataJSON();
    await new Promise((r) => setTimeout(r, 450));
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(answerFor(b.prompt), b.model) });
  }
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude.html"), "utf8") });
});
// a stand-in ChatGPT (Margin types into a background tab of it, as on the real site)
await ctx.route("https://chatgpt.com/**", (route) => {
  const p = new URL(route.request().url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(src, "vendor/katex", path.basename(p)) });
  const html = fs.readFileSync(path.join(here, "mock-chatgpt.html"), "utf8")
    .replace("<p>STATISTICS</p><p>No chats</p><div>Solve T25 T26</div>", '<p style="font:600 15px system-ui;margin:6px 8px 18px">ChatGPT</p><p style="font:14px system-ui;color:#555;margin:8px">Fourier series</p><p style="font:14px system-ui;color:#555;margin:8px">Signals homework</p><p style="font:14px system-ui;color:#555;margin:8px">Exam revision plan</p>')
    // every question gets the "why only odd n" answer
    .replace("/odd/i.test(q.split('My question about that part:').pop()) && !/simpl/i.test(q.split('Now:').pop())", "true");
  return route.fulfill({ contentType: "text/html", body: html });
});
await ctx.route("https://news.example/**", (route) => route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "demo-article.html"), "utf8") }));
await ctx.route("https://api.github.com/**", (route) => route.fulfill({ status: 404, json: {} }));

let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate(() => chrome.storage.local.set({ studyPick: { colors: true, quiz: true, cards: true }, welcomed: true, pageEngine: "claude", helperExplained: true }));
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
const marks = [];
const mark = (name) => marks.push([name, (Date.now() - tLaunch) / 1000]); // seconds into the video
// The video is made of these stretches, in order (anything between them is cut).
const cut = (name) => mark(name);
const wait = (ms) => page.waitForTimeout(ms);

// A soft cursor and a caption pill, drawn into the page so the video shows them.
async function overlay(capLeft, extraCss = "") {
  await page.evaluate(([capLeft, extraCss]) => {
    const st = document.createElement("style");
    st.textContent = extraCss;
    document.head.appendChild(st);
    const c = document.createElement("div");
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#1f1d1a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "-40px", top: "0", zIndex: 2147483647, pointerEvents: "none", transform: "translate(-3px,-2px)", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.25))" });
    document.documentElement.appendChild(c); // (not body: a scaled body would carry them along)
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; window.__mx = e.clientX; window.__my = e.clientY; }, true);
    const cap = document.createElement("div");
    Object.assign(cap.style, {
      position: "fixed", left: capLeft, bottom: "96px", transform: "translate(-50%, 10px) scale(.98)", zIndex: 2147483646, pointerEvents: "none",
      background: "rgba(29,29,31,.94)", color: "#fff", font: "650 24px/1.2 Inter, -apple-system, system-ui, sans-serif", letterSpacing: "-.015em",
      padding: "14px 26px", borderRadius: "999px", boxShadow: "0 10px 34px rgba(0,0,0,.2)", opacity: "0", transition: "opacity .28s ease, transform .28s cubic-bezier(.2,.8,.2,1)", whiteSpace: "nowrap",
    });
    document.documentElement.appendChild(cap);
    window.__cap = (t) => {
      if (!t) { cap.style.opacity = "0"; cap.style.transform = "translate(-50%, 10px) scale(.98)"; return; }
      cap.innerHTML = t; cap.style.opacity = "1"; cap.style.transform = "translate(-50%, 0) scale(1)";
    };
  }, [capLeft, extraCss]);
}
const hl = (t) => `<span style='color:#f6a37c'>${t}</span>`;
const caption = (t) => page.evaluate((t) => window.__cap(t), t);
const glide = async (loc, opts = {}) => {
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + (opts.dx ?? b.width / 2), b.y + (opts.dy ?? b.height / 2), { steps: opts.steps ?? 16 });
};
const dbl = async () => { const p = await page.evaluate(() => [window.__mx, window.__my]); await page.mouse.dblclick(p[0], p[1]); };
const type = (t) => page.keyboard.type(t, { delay: 26 });
// drag over exactly these words inside an element
async function dragOver(el, from, to) {
  const r = await el.evaluate((p, [from, to]) => {
    const tn = [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent.includes(from));
    const i = tn.textContent.indexOf(from), j = tn.textContent.indexOf(to) + to.length;
    const range = document.createRange();
    range.setStart(tn, i); range.setEnd(tn, i + 1); const a = range.getBoundingClientRect();
    range.setStart(tn, j - 1); range.setEnd(tn, j); const z = range.getBoundingClientRect();
    return { x0: a.left + 1, y0: a.top + a.height / 2, x1: z.right - 1, y1: z.top + z.height / 2 };
  }, [from, to]);
  await page.mouse.move(r.x0, r.y0, { steps: 14 });
  await wait(120);
  await page.mouse.down();
  await page.mouse.move(r.x1, r.y1, { steps: 20 });
  await page.mouse.up();
}

// ================= A: a study chat on claude.ai =================
await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector(".font-claude-response .katex-display");
await overlay("calc(50% + 110px)", ".composer button { visibility: hidden; }");
const S = (sel) => page.locator("margin-notes").locator(sel);
const ans = ".font-claude-response";
await page.mouse.move(980, 140);
await wait(900);
cut("a-start");
await wait(300);

// 1. the hero move: double-click the line you're stuck on
await caption(`Stuck on one line? ${hl("Double-click it.")}`);
const moment = page.locator(`${ans} .katex-display`).first();
await glide(moment, { dx: 150, steps: 22 });
await wait(350);
await dbl();
await wait(250);
await type("where does the minus come from?");
await page.keyboard.press("Enter");
await caption("A short answer, right beside that line");
await S('.card .a:has-text("sign convention")').waitFor();
await wait(1500);

// 2. many notes at once: a one-tap Why? on another line
const bc = page.locator(`${ans} p`, { hasText: "no deflection and no slope" });
await caption(`Many notes at once. One tap: ${hl("Why?")}`);
await glide(bc, { dx: 240, steps: 18 });
await wait(250);
await dbl();
await wait(300);
const why = S('.chips button:has-text("Why?")');
await glide(why, { steps: 10 });
await why.click();
await S('.card .a:has-text("clamps")').waitFor();
await wait(1300);

// 3. select a few words anywhere
const tip = page.locator(`${ans} p`, { hasText: "8 times larger" });
await caption(`Or select any words → ${hl("✎ Ask Margin")}`);
await tip.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
await wait(600);
await dragOver(tip, "Doubling", "larger");
await wait(250);
await glide(S(".sel-chip"), { steps: 10 });
await S(".sel-chip").click();
await wait(200);
await type("why 8 and not 2?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("sneaks in")').waitFor();
await page.evaluate(() => { const r = document.querySelector("margin-notes").shadowRoot; r.activeElement && r.activeElement.blur(); });
await wait(1400);

// 4. red to green
await caption(`Track what you get: ${hl("red → green")}`);
const tipCard = S(".card").filter({ hasText: "sneaks in" });
const got = tipCard.locator('[data-act="level"][data-lv="got"]');
await glide(got, { steps: 12 });
await wait(200);
await got.click();
await wait(700);
await moment.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
await wait(700);
const focus = S(".card").filter({ hasText: "clamps" }).locator('[data-act="level"][data-lv="focus"]');
await glide(focus, { steps: 14 });
await wait(200);
await focus.click();
await wait(900);

// 5. every note in one list, sorted by what's left
await caption("Every note, titled and sorted");
await glide(S(".mb-pill"), { steps: 16 });
await S(".mb-pill").click();
await wait(2000);
await caption("");
await wait(300);
cut("a-end");

// ================= G: the same on ChatGPT =================
await page.goto("https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890");
await page.waitForSelector("div[data-chatgpt-assistant-response] .katex-display");
await page.waitForTimeout(900);
await overlay("calc(50% + 130px)");
const G = (sel) => page.locator("margin-notes").locator(sel);
await page.mouse.move(1200, 200);
await wait(500);
cut("g-start");
await caption(`Same on ${hl("ChatGPT")} and Gemini`);
const odd = page.locator("div[data-response-body] p", { hasText: "only odd" });
await glide(odd, { dx: 120, steps: 16 });
await wait(250);
await dbl();
await G(".compose textarea").waitFor();
await wait(200);
await type("why only odd n?");
await page.keyboard.press("Enter");
await wait(700);
cut("g-wait"); // (the wait for ChatGPT's answer is cut out)
await G('.card .a:has-text("for even")').waitFor({ timeout: 30000 });
await G(".card .lv-row").first().waitFor({ timeout: 10000 }).catch(() => {}); // finished, not still arriving
await wait(250);
cut("g-answer");
await wait(1700);
await caption("");
await wait(250);
cut("g-end");

// ================= B: any website =================
// (a claude.ai tab in the background answers website questions, as on a real computer)
const bg = await ctx.newPage();
await bg.goto("https://claude.ai/new");
await page.bringToFront();
await page.goto("https://news.example/tech/phone-cold");
await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
await overlay("50%");
const P = (sel) => page.locator("margin-page").locator(sel);
await page.mouse.move(1180, 300);
await wait(1000);
cut("b-start");
await wait(300);

// 6. highlight anything on any page
await caption(`Now on ${hl("any website")}. Highlight and ask.`);
await dragOver(page.locator("article p").nth(1), "lithium ions", "cold");
await wait(300);
await glide(P(".pill .ask"), { steps: 10 });
await P(".pill .ask").click();
await P(".card .field input").waitFor();
await wait(150);
await type("why does cold matter?");
await page.keyboard.press("Enter");
await P('.card .a:has-text("thicker")').waitFor({ timeout: 20000 });
await wait(1600);

// 7. summarise the whole article in one tap: the button beside the headline
await caption(`Summarise any article in ${hl("one tap")}`);
await P(".sumchip .ask").waitFor();
await glide(P(".sumchip .ask"), { steps: 18 });
await wait(250);
await P(".sumchip .ask").click();
await P('.card .a:has-text("Why it matters")').waitFor({ timeout: 20000 });
await wait(2200);
await caption("");
await wait(300);
cut("b-end");

// ================= K: your notes come with you =================
const extId = sw.url().split("/")[2];
await page.goto(`chrome-extension://${extId}/src/popup.html#keep`);
// bigger, so it reads in the README (a transform, so the cursor still finds the buttons)
await page.evaluate(() => Object.assign(document.body.style, { transform: "scale(1.45)", transformOrigin: "top center" }));
await page.evaluate(() => document.getElementById("keep").scrollIntoView({ block: "center" }));
await overlay("50%");
await page.mouse.move(1300, 700);
await wait(500);
cut("k-start");
await caption(`Notes ${hl("sync")} to your other computers`);
await glide(page.locator("#syncOn"), { steps: 16 });
await wait(1900);
await caption(`…and back up to ${hl("a folder")}, as text files`);
await glide(page.locator("#pickFolder"), { steps: 16 });
await wait(1800);
await caption("");
await wait(250);
cut("k-end");
await page.mouse.move(1310, 720, { steps: 20 }); // (keeps the recording going past the last mark)
await wait(1000);

const video = page.video();
await ctx.close();
fs.renameSync(await video.path(), path.join(out, "demo-raw.webm"));
// stretches to keep: a, g (minus the wait for its answer), b, k
const at = Object.fromEntries(marks);
// (each part is one or more stretches joined with a hard cut; parts are joined with crossfades)
const parts = [[["a-start", "a-end"]], [["g-start", "g-wait"], ["g-answer", "g-end"]], [["b-start", "b-end"]], [["k-start", "k-end"]]].map((p) => p.map(([x, y]) => [at[x], at[y]]));
fs.writeFileSync(path.join(out, "demo-marks.json"), JSON.stringify({ marks, parts }));

// title and end cards, same size as the video
{
  const logo = "data:image/png;base64," + fs.readFileSync(path.join(src, "icons/128.png")).toString("base64");
  const card = (size, title, sub, foot) => `<html><body style="margin:0;width:${W}px;height:${H}px;background:#f8f6f0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Inter,-apple-system,system-ui,sans-serif">
<img src="${logo}" style="width:${size}px;height:${size}px;image-rendering:pixelated">
<div style="font:700 84px/1.08 Georgia,'Times New Roman',serif;color:#1d1d1f;letter-spacing:-.02em;margin-top:40px;text-align:center">${title}</div>
<div style="font-size:33px;color:#6b665b;margin-top:22px;text-align:center">${sub}</div>
${foot ? `<div style="font-size:25px;color:#9a9488;margin-top:50px">${foot}</div>` : ""}</body></html>`;
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: H } });
  await p.setContent(card(176, "Margin", 'Stuck on one line? Ask about <i style="color:#C8461B">just</i> that line.'));
  await p.screenshot({ path: path.join(out, "demo-intro.png") });
  await p.setContent(card(144, "Many notes at once.<br>Any chatbot. Any page.", "Claude, ChatGPT, Gemini and the whole web, with your own login.", "Free &amp; open source · github.com/fakitson/margin"));
  await p.screenshot({ path: path.join(out, "demo-outro.png") });
  await b.close();
}
console.log("video:", path.join(out, "demo-raw.webm"), JSON.stringify(marks));
