// Records the README demo video: Margin's best moves, at a pace you can follow. Part A on a
// stand-in claude.ai (a study problem): double-click a line and ask, then Test me (a wrong tap,
// "give me another one", a right tap). Part B on a stand-in news site: highlight and ask,
// double-click a word, double-click a picture, and the one-tap Summarise by the headline.
// Everything is offline; nothing goes online.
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
const TEST_1 = "Which way does the tip of the beam bend under $P$?\n\nA) Up\nB) Down\nC) It doesn't bend\nD) Sideways\n\nAnswer: B\nWhy: $P$ pulls the tip down, so the beam curves like a frown: negative bending.";
const TEST_2 = "If you doubled the load $P$, what would happen to the tip deflection?\n\nA) It halves\nB) It stays the same\nC) It doubles\nD) It grows 8 times\n\nAnswer: C\nWhy: $\\delta = PL^3/3EI$ grows in step with $P$.";
const PICTURE = "A phone lying in the snow, its battery icon at **1 percent** and glowing red. It's the article's point in one image: in the cold the phone *shows* empty, though the charge is still inside.\n\nNote title: A phone that looks empty in the snow";
const MEANS = "Here, the **electrolyte** is the liquid inside the battery that the lithium ions swim through. Cold makes it thick, like syrup, so they move slowly.\n\nNote title: What the electrolyte is";
const answerFor = (prompt, files) => {
  if (prompt.includes("<page>")) return SUMMARY;
  if (files && files.length) return PICTURE;
  if (/another round/.test(prompt)) return TEST_2;
  if (/Test me on this part/.test(prompt)) return TEST_1;
  if (/My question about that part: What does this mean here/.test(prompt)) return MEANS;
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
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(answerFor(b.prompt, b.files), b.model) });
  }
  // a picture you ask about is uploaded first; the message points to it
  if (/\/upload$/.test(p) && req.method() === "POST") return route.fulfill({ json: { file_uuid: `f-${Date.now()}`, file_kind: "image" } });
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
// the article's photo (a phone at 1 percent in the snow), drawn here: no picture files to keep
const photo = await (async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 760, height: 330 } });
  await p.setContent(`<body style="margin:0"><svg width="760" height="330" viewBox="0 0 760 330" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fb7cf"/><stop offset="1" stop-color="#dfe8f1"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ff4d3a" stop-opacity=".5"/><stop offset="1" stop-color="#ff4d3a" stop-opacity="0"/></radialGradient></defs>
<rect width="760" height="330" fill="url(#sky)"/><path d="M0 210 Q190 170 380 200 T760 190 V330 H0Z" fill="#f4f7fa"/><path d="M0 250 Q240 225 470 245 T760 240 V330 H0Z" fill="#fff"/>
<g transform="rotate(-14 380 215)"><rect x="318" y="120" width="124" height="196" rx="20" fill="#1d1d1f"/><rect x="327" y="132" width="106" height="172" rx="13" fill="#2b2f36"/>
<circle cx="380" cy="205" r="62" fill="url(#glow)"/><rect x="350" y="190" width="54" height="28" rx="6" fill="none" stroke="#ff5a46" stroke-width="4"/><rect x="404" y="198" width="5" height="12" rx="2" fill="#ff5a46"/><rect x="355" y="195" width="5" height="18" rx="2" fill="#ff5a46"/>
<text x="380" y="252" font-family="system-ui" font-size="20" font-weight="700" fill="#ff7a6a" text-anchor="middle">1%</text></g>
${Array.from({ length: 70 }, (_, i) => `<circle cx="${(i * 97) % 760}" cy="${(i * 53) % 300}" r="${1.5 + (i % 3)}" fill="#fff" opacity=".85"/>`).join("")}</svg></body>`);
  const png = await p.screenshot();
  await b.close();
  return png;
})();
await ctx.route("https://news.example/**", (route) =>
  new URL(route.request().url()).pathname.endsWith("/phone-snow.png")
    ? route.fulfill({ contentType: "image/png", body: photo })
    : route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "demo-article.html"), "utf8") })
);
await ctx.route("https://api.github.com/**", (route) => route.fulfill({ status: 404, json: {} }));

let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate(() => chrome.storage.local.set({ studyPick: { colors: true, quiz: true, cards: true }, welcomed: true, pageEngine: "claude", helperExplained: true, web: true, everywhereActive: true }));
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

// 2. Test me: a wrong tap, "give me another one", a right tap
const minus = S(".card").filter({ hasText: "sign convention" });
await caption(`Check yourself: ${hl("Test me")}`);
await minus.locator(".foot input").click();
const tm = minus.locator('[data-act="quiz"]');
await glide(tm, { steps: 14 });
await wait(250);
await tm.click();
await minus.locator(".mc-opt[data-pick]").first().waitFor();
await minus.locator(".foot input:not([disabled])").waitFor();
await wait(1500);
await caption("Tap an answer");
const optA = minus.locator('.mc-opt[data-pick="A"]');
await glide(optA, { steps: 14 });
await wait(300);
await optA.click();
await wait(1700);
await caption(`Missed it? Just say ${hl("“give me another one”")}`);
await glide(minus.locator(".foot input"), { steps: 12 });
await minus.locator(".foot input").click();
await type("give me another one");
await page.keyboard.press("Enter");
await minus.locator('.mc-opt[data-pick="C"]').waitFor();
await minus.locator(".foot input:not([disabled])").waitFor();
await page.evaluate(() => { const r = document.querySelector("margin-notes").shadowRoot; r.activeElement && r.activeElement.blur(); });
await wait(1500);
const optC = minus.locator('.mc-opt[data-pick="C"]');
await glide(optC, { steps: 14 });
await wait(300);
await optC.click();
await caption(`Got it right: the note turns ${hl("green")}`);
await wait(2200);
await caption("");
await wait(300);
cut("a-end");

// ================= B: any website =================
// (a claude.ai tab in the background answers website questions, as on a real computer)
const bg = await ctx.newPage();
await bg.goto("https://claude.ai/new");
await page.bringToFront();
await page.goto("https://news.example/tech/phone-cold");
await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
await overlay("470px"); // (under the article: the notes sit on the right)
const P = (sel) => page.locator("margin-page").locator(sel);
await page.mouse.move(1180, 300);
await wait(1000);
cut("b-start");
await wait(300);

// 3. highlight anything on any page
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

// 4. a word you don't know: double-click it
await caption(`A word you don't know? ${hl("Double-click it.")}`);
const word = await page.locator("article p").nth(1).evaluate((p) => {
  const n = [...p.childNodes].find((x) => x.nodeType === 3 && x.data.includes("electrolyte"));
  const r = document.createRange();
  const i = n.data.indexOf("electrolyte");
  r.setStart(n, i);
  r.setEnd(n, i + 11);
  const b = r.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.mouse.move(word.x, word.y, { steps: 16 });
await wait(300);
await page.mouse.dblclick(word.x, word.y);
await P(".pill .ask").waitFor();
await wait(250);
await glide(P(".pill .ask"), { steps: 8 });
await P(".pill .ask").click();
const means = P(".card").last().locator('.more button:has-text("What does it mean?")');
await means.waitFor();
await wait(300);
await glide(means, { steps: 12 });
await means.click();
await P('.card .a:has-text("swim through")').waitFor({ timeout: 20000 });
await wait(1700);

// 5. a picture: double-click it and ask
await caption(`Or ${hl("double-click a picture")} to ask about it`);
const pic = page.locator("#photo");
await pic.evaluate((e) => scrollTo({ top: e.getBoundingClientRect().top + scrollY - 90, behavior: "smooth" })); // (room below for its note)
await wait(800);
await glide(pic, { steps: 18 });
await wait(300);
await dbl();
await P(".pill .ask").waitFor();
await wait(250);
await glide(P(".pill .ask"), { steps: 8 });
await P(".pill .ask").click();
await P(".card").last().locator(".field input").waitFor();
await wait(250);
await page.keyboard.press("Enter");
await P('.card .a:has-text("1 percent")').waitFor({ timeout: 20000 });
await wait(2000);

// 6. summarise the whole article in one tap: the button beside the headline
await page.evaluate(() => scrollTo({ top: 0, behavior: "smooth" }));
await wait(700);
await caption(`${hl("Summarise this article")}, in one tap`);
await P(".sumchip .ask").waitFor();
await glide(P(".sumchip .ask"), { steps: 18 });
await wait(250);
await P(".sumchip .ask").click();
await P('.card .a:has-text("Why it matters")').waitFor({ timeout: 20000 });
await wait(2200);
await caption("");
await wait(300);
cut("b-end");

await page.mouse.move(1190, 320, { steps: 20 }); // (keeps the recording going past the last mark)
await wait(1000);

const video = page.video();
await ctx.close();
fs.renameSync(await video.path(), path.join(out, "demo-raw.webm"));
// stretches to keep: a, b
const at = Object.fromEntries(marks);
// (each part is one or more stretches joined with a hard cut; parts are joined with crossfades)
const parts = [[["a-start", "a-end"]], [["b-start", "b-end"]]].map((p) => p.map(([x, y]) => [at[x], at[y]]));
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
  await p.setContent(card(144, "Less prompting.<br>More focus.", "Claude, ChatGPT, Gemini and any website, with your own login.", "Free &amp; open source · github.com/fakitson/margin"));
  await p.screenshot({ path: path.join(out, "demo-outro.png") });
  await b.close();
}
console.log("video:", path.join(out, "demo-raw.webm"), JSON.stringify(marks));
