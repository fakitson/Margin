// Double-click a line on any website, as in the chats (mocked, offline): which line you get, the
// question box beside it, the thin line that joins a note to its text, notes that make room for
// each other, narrow windows, boxes that scroll on their own, dark pages, coming back later, what
// you copy (out of a note, and off a page with notes on it), and Summarise on a PDF (it can't yet).
// The page is a stand-in encyclopedia article laid out like Wikipedia's (mock-wiki.html).
// Run: node test/e2e-web-lines.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "..");
// (a copy of Margin with "every website" already allowed: a test can't click the browser's own prompt)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-lines-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-lines-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const LONG = Array.from({ length: 14 }, (_, i) => `- Point ${i + 1}: the pools higher up are refilled less often, so fewer species last there.`).join("\n");
const SOURCE = "From the [tide tables](https://wiki.example/Tide_tables):\n\n| Zone | Covered |\n|---|---|\n| Low | mostly |\n\n1. **Low**\n   - always wet";
const MATHS = "The pool loses $E = \\frac{V}{2t}$ litres an hour, **twice** as much at noon.\n\n1. Measure $V$.\n2. Wait.";
const bodies = []; // what claude.ai was asked
const calls = []; // everything asked of its web API
let wait = 150; // ms before an answer starts
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 49>>stream
BT /F1 18 Tf 72 700 Td (Tides and the moon) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;
// a page with a note on every few words of it
const POOLS = Array.from({ length: 70 }, (_, i) => `Pool number ${i + 1} sits ${i * 3 + 4} cm above low water.`);
const MANY = `<!doctype html><title>Many pools</title><style>body{font:16px/1.6 Georgia,serif;margin:0}main{width:640px;margin:40px 0 80px 180px}</style><main><h1>Many pools</h1>${POOLS.map((t) => `<p>${t}</p>`).join("")}</main>`;
// formulas the two usual ways: pictures, as on Wikipedia, and typeset with KaTeX
const katex = createRequire(import.meta.url)("../vendor/katex/katex.min.js");
const K = (tex, displayMode) => katex.renderToString(tex, { displayMode, output: "htmlAndMathml" });
const W = (tex) => `<span class="mwe-math-element"><span style="display:none"><math alttext="{\\displaystyle ${tex}}"><mi>x</mi></math></span><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="180" height="60" alt="{\\displaystyle ${tex}}"></span>`;
const MATHS_PAGE = `<!doctype html><title>Pool maths</title><style>${fs.readFileSync(path.join(src, "vendor/katex/katex.min.css"), "utf8")}body{font:16px/1.6 Georgia,serif;margin:0}main{width:640px;margin:40px 0 80px 180px}</style><main><h1>Pool maths</h1><p>What a pool loses in an hour is found from its size and how long the sea stays away.</p><dl><dd>${W("E={\\frac {V}{2t}}")}</dd></dl><p>Here ${W("V")} is the water in it, and ${W("t")} the hours it lies dry.</p>${Array.from({ length: 6 }, (_, i) => `<p>Pool ${i + 1} was measured twice a day for a month, in all weathers.</p>`).join("")}<p>The salt left is ${K("S_0 = m/V")}, and after a day:</p>${K("S = \\frac{m}{V - Et}", true)}<p><svg width="20" height="20"><title>An icon nobody reads</title><rect width="9" height="9"/></svg><video width="40" height="20">Your browser can't play this.</video>With ${K("z")} litres.</p><div class="MathJax_Display"><span class="MathJax">d = 4 m</span></div><script type="math/tex; mode=display">d = 4m</script><div>Loose words <br>on two lines with ${K("q")} in them<ul><li>first ${K("r")}</li><li>second</li></ul></div><p>Above the cliff the rate r is low. Call ${K("S_9")} the last.</p><table><tr><td>rate</td><td>${K("k_r")}</td></tr></table><dl>${["a=1", "b=2", "c=3"].map((t) => `<dd>${W(t)}</dd>`).join("")}</dl><pre>def pool(n):
    return n</pre><p>Nobody has counted what lives in them.</p><p id="alone">${K("S_9")}</p><p id="end">So the last pools of summer hold ${K("S_9")}</p></main>`;
// each word in a box of its own: a transcript that lights up as it's read, a title that moves
const SAID = ["The wall holds the beam, so nothing turns there.", "Doubling the length makes the tip move eight times as far."];
const NEAR = ["A longer beam bends more.", "Its tip moves eight times as far when you double it."];
const boxed = (tag, css, said = SAID) => said.join(" ").split(" ").map((w) => `<${tag} style="${css}">${w}</${tag}>`).join("");
let edited = ""; // a page whose author changes it
const ALOUD = `<!doctype html><title>Read along</title><style>body{font:17px/1.6 Georgia,serif;margin:0}main{width:640px;margin:40px 0 900px 180px}</style><main><h1>Read along</h1><p>Press a word to hear it. The text lights up while it is read to you.</p>
<p id="row" style="display:flex;flex-wrap:wrap;gap:0 5px">${boxed("span", "")}</p><div id="near" style="margin:30px 0">${boxed("div", "display:inline-block;margin-right:5px", NEAR)}</div>
<h2 id="moves" style="display:flex;gap:9px">${["Why", "beams", "bend", "down"].map((w) => `<span>${[...w].map((c) => `<i style="display:inline-block;font-style:normal">${c}</i>`).join("")}</span>`).join("")}</h2>
<div id="facts" style="display:flex;gap:40px"><div>Length of the beam</div><div>Load at the tip</div><div>Stiffness of steel</div><div>Width at the wall</div></div>
<h3 id="copy">Why it bends <button>Copy link</button></h3><p id="more">The wall holds one end of it. <button>See more</button></p><p id="term">All of this is what we call a <button>cantilever</button></p>
<div style="user-select:none"><p id="locked">Nobody may select this text here, but you can still ask about it.</p><p id="label">Zoom the map</p><p id="drag" style="cursor:grab">Hold this card and drag it to another list on the board.</p></div></main>`;
// text from edge to edge, under a bar that stays: no room beside it in a small window
const FULL = `<!doctype html><title>Edge to edge</title><style>body{font:17px/26px sans-serif;margin:0}header{position:sticky;top:0;height:60px;background:#fff;border-bottom:1px solid #999;z-index:5}main{padding:20px 24px 40px}p{margin:0 0 16px}</style><header>A site</header><main>${Array.from({ length: 24 }, (_, i) => `<p id="e${i + 1}">Pool ${i + 1} was half empty by noon. Two crabs had moved into the shade under the overhang, and the anemones on the sunny side were shut.</p>`).join("")}</main>`;
// a tip in a box of its own between the paragraphs
const TIP = `<!doctype html><title>Tips</title><body style="font:17px/26px sans-serif;margin:0"><main style="width:640px;margin:40px auto 0 300px"><p id="t1">Some pools hold only a cupful, others are deep enough to swim in.</p><div style="padding:4px 18px;border-left:3px solid #27c"><p>Tip</p><p id="t2">Go at low tide, and never turn your back on the sea.</p></div><p>Take a hand lens, and put every stone back the way it lay.</p></main>`;
// two columns: what's beside the left one is over the right one
const COLUMNS = `<!doctype html><title>Columns</title><body style="font:16px/24px sans-serif;margin:0"><main style="position:relative;width:1130px;height:1400px;margin:0 24px"><section style="position:absolute;left:0;top:120px;width:530px"><p id="c1">Barnacles glue themselves to the rock head first and never let go of it again, whatever the waves throw at them for years.</p><p id="c2">Limpets wander off at night to graze, then find their way back to the very same spot before the tide goes out in the morning.</p></section><section style="position:absolute;left:580px;top:440px;width:530px"><p id="c3">Gulls drop mussels on the stones to crack them open, and the young ones learn the trick by watching the old ones do it.</p></section></main>`;
// a site that tells its pages apart by "?v=…" alone, as many video sites, forums and course sites do
const TALKS = { crab: ["How crabs count", "Fiddler crabs know how many steps they are from home, even when they can't see the burrow.", "They were made to walk over sandpaper, and came home just as straight."], kelp: ["Why kelp is not a plant", "Kelp has no roots at all, only a claw that holds on to the rock while the blades do the eating.", "It can grow half a metre in a single day."] };
const talk = (v) => `<div id="talk"><h1>${TALKS[v][0]}</h1>${TALKS[v].slice(1).map((t, i) => `<p id="t${i + 1}">${t}</p>`).join("")}<p>${"Subscribe for a new talk every week, and tell us what you'd like to hear about next. ".repeat(3)}</p></div>`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p, searchParams } = new URL(req.url, "https://x");
  const json = (obj) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    if (p.endsWith(".pdf")) return res.writeHead(200, { "content-type": "application/pdf" }), res.end(PDF);
    if (p === "/watch") return res.writeHead(200, { "content-type": "text/html" }), res.end(`<!doctype html><title>${TALKS[searchParams.get("v")][0]} - Talks</title><style>body{font:17px/1.6 sans-serif;margin:0}#talk{width:660px;margin:30px 0 900px 200px}</style>${talk(searchParams.get("v"))}`);
    if (p.endsWith("/Columns")) return res.writeHead(200, { "content-type": "text/html" }), res.end(COLUMNS);
    if (p.endsWith("/Tips")) return res.writeHead(200, { "content-type": "text/html" }), res.end(TIP);
    if (p.endsWith("/Edge_to_edge")) return res.writeHead(200, { "content-type": "text/html" }), res.end(FULL);
    if (p.endsWith("/Edited")) return res.writeHead(200, { "content-type": "text/html" }), res.end(edited);
    if (p.endsWith("/Read_along")) return res.writeHead(200, { "content-type": "text/html" }), res.end(ALOUD);
    if (p.endsWith("/Pool_maths")) return res.writeHead(200, { "content-type": "text/html" }), res.end(MATHS_PAGE);
    if (p.endsWith("/Many_pools")) return res.writeHead(200, { "content-type": "text/html" }), res.end(MANY);
    if (!(req.headers.host || "").startsWith("claude.ai")) return res.writeHead(200, { "content-type": "text/html" }), res.end(fs.readFileSync(path.join(here, "mock-wiki.html")));
    if (p.startsWith("/api/")) calls.push(`${req.method} ${p}`);
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name, is_temporary: true });
    if (!p.endsWith("/completion")) return p.startsWith("/api/") ? json({}) : (res.writeHead(200, { "content-type": "text/html" }), res.end(fs.readFileSync(path.join(here, "mock-claude.html"))));
    const b = JSON.parse(raw);
    bodies.push(b.prompt);
    const n = bodies.length;
    const text = /LONG/.test(b.prompt) ? LONG : /SOURCE/.test(b.prompt) ? SOURCE : /MATHS/.test(b.prompt) ? MATHS : /why is that\?/.test(b.prompt) ? `Because of the tide.\n\n${LONG}` : "The higher a pool sits, the longer it waits for the **next high tide**. By then its water has warmed, cooled or thinned with rain, so what lives there has to cope with all of it.\n\nLower pools are topped up twice a day.";
    await new Promise((r) => setTimeout(r, wait));
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(event("message_start", { message: { uuid: `a-${n}`, model: "claude-haiku-5-5" } }));
    if (/LOOKUP/.test(b.prompt)) {
      // (it searches the web first)
      await new Promise((r) => setTimeout(r, 400));
      res.write(event("content_block_start", { index: 0, content_block: { type: "tool_use", name: "web_search", input: {} } }));
      await new Promise((r) => setTimeout(r, 2600));
    }
    for (const t of `${text}\n\nSubject: Biology\nNote title: Answer ${n}`.match(/[\s\S]{1,60}/g)) {
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } }));
      await new Promise((r) => setTimeout(r, 12));
    }
    if (/HOLD/.test(b.prompt)) await new Promise((r) => setTimeout(r, 1800)); // (all there, and not done yet)
    res.end(event("message_stop", {}));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
// (the same article on a page that isn't https: there a page can't write to the clipboard the new way)
const plain = http.createServer((req, res) => (res.writeHead(200, { "content-type": "text/html" }), res.end(fs.readFileSync(path.join(here, "mock-wiki.html")))));
await new Promise((r) => plain.listen(0, "127.0.0.1", r));
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-lines-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  permissions: ["clipboard-read", "clipboard-write"],
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP plain.example:80 127.0.0.1:${plain.address().port},MAP * ~NOTFOUND`],
});
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${c || extra === undefined ? "" : ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})`}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await new Promise((r) => setTimeout(r, 1000));
await sw.evaluate(() => chrome.storage.local.set({ web: true, onboarded: true }));
for (let i = 0; i < 40 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await new Promise((r) => setTimeout(r, 100));
const page = await ctx.newPage();
page.on("pageerror", (e) => ok(false, "no errors on the page", e.message));
const URL1 = "https://wiki.example/wiki/Tide_pool";
const open = async () => {
  await page.goto(URL1);
  await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
  await page.waitForTimeout(500);
};
await open();
await page.bringToFront();

// ---------- helpers ----------
const HEAD = 24; // a note's first line of text, this far below its top (HEAD_Y in page.js)
const pause = (ms) => page.waitForTimeout(ms);
// the middle of a word on the page (scrolled into view first, unless told not to)
const at = (sel, text, scroll = true) =>
  page.evaluate(
    ([s, t, scroll]) => {
      const el = document.querySelector(s);
      if (scroll) el.scrollIntoView({ block: "center" });
      const r = document.createRange();
      if (!t) r.selectNode(el);
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = t && w.nextNode(); n; n = w.nextNode()) {
        const i = n.data.indexOf(t);
        if (i < 0) continue;
        r.setStart(n, i);
        r.setEnd(n, i + t.length);
        break;
      }
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    },
    [sel, text, scroll]
  );
const dbl = async (sel, text, scroll) => {
  const pt = await at(sel, text, scroll);
  await page.mouse.dblclick(pt.x, pt.y);
  await pause(140);
};
// everything of Margin's on the page, as you'd see it
const look = () =>
  page.evaluate(() => {
    const s = document.querySelector("margin-page").shadowRoot;
    const box = (el) => (({ left, top, right, bottom, width, height }) => ({ left, top, right, bottom, width, height }))(el.getBoundingClientRect());
    const notes = [...s.querySelectorAll(".card")].map((c) => ({
      ...box(c),
      shown: getComputedStyle(c).visibility === "visible",
      asking: c.classList.contains("asking"),
      tight: c.classList.contains("tight"),
      quote: (c.querySelector(".quote") || {}).textContent || "",
      title: (c.querySelector(".title") || {}).textContent || "",
      chips: [...c.querySelectorAll(".more button")].filter((b) => b.getClientRects().length).map((b) => b.textContent),
      typing: !!s.activeElement && c.contains(s.activeElement),
    }));
    // the lines, piece by piece, in window coordinates
    const wires = [...s.querySelectorAll(".wires g")].map((g) => {
      const p = g.querySelector("path");
      const o = p.ownerSVGElement.getBoundingClientRect();
      const at = (i) => ((q) => ({ x: q.x + o.left, y: q.y + o.top }))(p.getPointAtLength(i));
      const len = p.getTotalLength();
      const dot = g.querySelector("circle");
      return { from: at(0), to: at(len), points: Array.from({ length: Math.ceil(len / 4) }, (_, i) => at(i * 4)), dot: dot ? box(dot) : null, strong: g.classList.contains("on"), seen: +getComputedStyle(p).opacity > 0.3 && getComputedStyle(p).stroke !== "none" };
    });
    return { notes, wires, pill: !!s.querySelector(".pill"), dots: [...s.querySelectorAll(".dot")].map(box), dark: s.querySelector(".root").classList.contains("dark") };
  });
const rectOf = (sel) => page.evaluate((s) => (({ left, top, right, bottom }) => ({ left, top, right, bottom }))(document.querySelector(s).getBoundingClientRect()), sel);
const S = (sel) => page.locator("margin-page").locator(sel);
const answered = () => page.waitForFunction(() => !document.querySelector("margin-page").shadowRoot.querySelector(".card.busy"), null, { timeout: 15000 });
const ask = async (q = "") => {
  if (q) await page.keyboard.type(q);
  await page.keyboard.press("Enter");
  await pause(60);
  await answered();
  await pause(420); // (settled)
};
const clearAll = async () => {
  await sw.evaluate(async () => {
    await chrome.storage.sync.clear(); // (else the browser's sync brings them back, as on a new computer)
    await chrome.storage.local.remove(Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("margin-web:")));
  });
  await open();
};
const near = (a, b, d = 2) => Math.abs(a - b) <= d;

// ---------- which line ----------
{
  const wrong = [];
  const cases = [
    ["#lead", "cupful", "Some pools hold only a cupful, others are deep enough to swim in, and each is cut off from the sea for hours at a time."],
    ["#lead", "tide pool", "A tide pool is a pocket of seawater left behind on a rocky shore when the tide goes out.[1]"],
    ["#abbr", "mapped", "Dr. Ines Marsh mapped the first full set of zones c. 1931, working near St. Ives with a rope, a level and a notebook."],
    ["#abbr", "method", "The U.S. Coast Survey copied her method a decade later."],
    ["#short", "band", "Each band has its own name."],
    ["#li2", "covered", "High zone: covered only at high tide"],
    ["#li2a", "limpets", "barnacles and limpets hold on here"],
    ["#li3", "beds", "Most of the famous residents live here, from ochre stars to beds of mussels that can be a metre deep."],
    ["#life", "Life", "Life"],
    ["#row1", "Splash", "Rough periwinkle | Splash | Several weeks"],
    ["#fact", "Rocky", "Found on | Rocky shores"],
    ["#br", "Surveyed", "Surveyed at low tide"],
    ["#code", "volume - loss", "left = volume - loss * hours"],
    ["#scroller #in1", "crabs", "Pool 14 was half empty by noon. Two crabs had moved into the shade under the overhang, and the anemones on the sunny side were shut."],
  ];
  for (const [sel, word, want] of cases) {
    await dbl(sel, word);
    const { notes, pill } = await look();
    const [n] = notes;
    if (notes.length !== 1 || n.quote !== want || !n.typing || pill || n.left < 0 || n.right > 1440 || n.top < 0 || n.bottom > 900) wrong.push([sel, word, n ? n.quote : "no box", n && !n.typing ? "not ready to type" : ""].join(" "));
    await page.keyboard.press("Escape");
    await pause(30);
    if ((await look()).notes.length) wrong.push(`${sel}: Esc didn't close it`);
  }
  ok(!wrong.length, `double-click a line: a sentence, a short paragraph, a list item, a heading, a table's row, a line of code… (${cases.length} spots); the box opens inside the window, ready to type, and Esc closes it`, wrong);
}
{
  const opened = [];
  for (const [what, sel, word] of [["a link", "#lead", "salinity"], ["a button", "#plus", ""], ["something else you click", "#fakebtn", "map"]]) {
    await dbl(sel, word);
    const now = await look();
    if (now.notes.length || (what === "a button" && now.pill)) opened.push(what);
    await page.mouse.click(700, 6);
  }
  await open();
  ok(!opened.length, "not on a link, a button or anything else you click", opened);
  await dbl("#plus", "");
  ok((await page.evaluate(() => document.getElementById("count").textContent)) === "5", "...pressing a button twice still does its own job, twice");
  await page.evaluate(() => document.querySelector("#short").scrollIntoView({ block: "center" }));
  const r = await rectOf("#short");
  await page.mouse.dblclick(r.right - 60, (r.top + r.bottom) / 2);
  await pause(140);
  ok(!(await look()).notes.length, "nor on a blank spot beside a short line");
  // (many docs sites put a "#" or "¶" that links to the heading right behind it)
  await page.evaluate(() => (document.querySelector("#zones").innerHTML = 'Zones <a href="#zones">#</a>'));
  await dbl("#zones", "Zones");
  const signed = (await look()).notes[0];
  ok(signed && signed.quote === "Zones", "a heading's link sign (\"#\") isn't part of the line", signed && signed.quote);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.querySelector("#zones").textContent = "Zones"));
  await pause(300);
  // words only a screen reader gets, in the middle of a sentence; and a big first letter, as in magazines
  {
    const was = await page.evaluate(() => {
      const [a, b, c, d] = ["#short", "#tail", "#second", "#br"].map((x) => document.querySelector(x));
      const old = [a, b, c, d].map((x) => x.innerHTML);
      c.innerHTML = "これは<ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>の test です。";
      d.innerHTML = '<span role="table" style="display:block"><span role="row" style="display:flex"><span role="cell" style="width:200px">Osmosis</span><span role="cell">Moves water</span></span></span>';
      a.innerHTML = 'The price fell<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)"> (opens a chart)</span> sharply in spring.';
      b.innerHTML = '<span style="float:left;font-size:50px;line-height:44px">T</span>he pools are easy to visit at low tide.';
      return old;
    });
    const got = [];
    for (const [sel, word] of [["#short", "sharply"], ["#tail", "visit"], ["#second", "test"], ["#br", "water"]]) {
      if (sel === "#br") await page.evaluate(() => scrollTo(0, 0));
      await dbl(sel, word);
      got.push(((await look()).notes[0] || {}).quote);
      await page.keyboard.press("Escape");
      await pause(60);
    }
    await page.evaluate((o) => ["#short", "#tail", "#second", "#br"].forEach((x, i) => (document.querySelector(x).innerHTML = o[i])), was);
    await page.evaluate(() => document.querySelector("#short").scrollIntoView({ block: "center" }));
    await pause(300);
    ok(got[0] === "The price fell sharply in spring.", "words nobody sees (for screen readers) don't cut a sentence in two", got[0]);
    ok(got[2] === "これは漢字の test です。", "Japanese: the small reading aids aren't mixed into the words", got[2]);
    ok(got[3] === "Osmosis | Moves water", "a table a site builds without table tags: its row", got[3]);
    ok(got[1] === "The pools are easy to visit at low tide.", "a big first letter is part of the line", got[1]);
  }
  // words a site shows through a component of its own (a glossary term, a post); one that's a button stays one
  {
    const was = await page.evaluate(() => {
      const make = (name, html) => customElements.define(name, class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: "open" }).innerHTML = html; } }); // prettier-ignore
      make("my-term", "<b><slot></slot></b>");
      make("my-button", "<button><slot></slot></button>");
      const p = document.querySelector("#short");
      const old = p.innerHTML;
      p.innerHTML = "Each <my-term>zone</my-term> has its own name. <my-button>Remember</my-button>";
      return old;
    });
    await dbl("#short", "zone");
    const term = ((await look()).notes[0] || {}).quote;
    await page.keyboard.press("Escape");
    await dbl("#short", "Remember");
    const pressed = await look();
    await page.keyboard.press("Escape");
    await page.evaluate((o) => (document.querySelector("#short").innerHTML = o), was);
    await pause(300);
    ok(/^Each zone has its own name\./.test(term || "") && !pressed.notes.length && !pressed.pill, "words in a site's own component are a line too, its buttons aren't", { term, pressed });
  }
  await page.evaluate(() => (window.__ownDbl = true));
  await dbl("#short", "band");
  ok(!(await look()).notes.length, "a page that uses the double-click itself keeps it");
  await page.evaluate(() => (window.__ownDbl = false));
}

// ---------- ready by the time you've typed ----------
{
  const tabs = () => ctx.pages().filter((p) => p.url().startsWith("https://claude.ai/")).length;
  await dbl("#short", "band");
  const box = await S(".asking").boundingBox();
  await page.mouse.move(box.x + 30, box.y + 10);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 40, { steps: 6 });
  await pause(500);
  ok(!tabs() && !calls.length, "a double-click alone (it can be to copy a word), or your mouse passing over the box, opens no Claude tab", calls);
  await page.keyboard.type("Why");
  for (let i = 0; i < 60 && !calls.some((c) => /^POST .*chat_conversations$/.test(c)); i++) await pause(100);
  ok(tabs() === 1 && calls.some((c) => /^POST .*chat_conversations$/.test(c)) && !bodies.length, "...but as you type, Claude gets ready, so the answer starts the moment you press Enter", { tabs: tabs(), calls });
  await page.keyboard.press("Escape");
}

// ---------- the question box ----------
await clearAll();
{
  // in its place in the very next frame (no button in between, no jump)
  await page.evaluate(() => {
    window.__box = [];
    addEventListener("dblclick", () => {
      const t = performance.now();
      const frame = () => {
        const c = document.querySelector("margin-page").shadowRoot.querySelector(".card");
        const r = c && c.getBoundingClientRect();
        window.__box.push(c ? { left: Math.round(r.left), top: Math.round(r.top), ms: Math.round(performance.now() - t) } : null);
        if (window.__box.length < 12) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, true);
  });
  await dbl("#second", "anemones", false);
  await pause(300);
  const f = (await page.evaluate(() => window.__box)).filter((_, i) => i < 12);
  ok(f[0] && f.every((x) => x && x.left === f[0].left && Math.abs(x.top - f[0].top) <= 2), `the box is there in the next frame, already in its place (${f[0] && f[0].ms} ms)`, f);
  const { notes: [n], wires } = await look();
  const text = await rectOf("#second");
  const mid = (await at("#second", "Lower down", false)).y;
  ok(n.left > text.right && n.top < mid && n.bottom > mid && near(n.top + HEAD, mid, 4), "the box sits beside its line, level with it, and never over the text", { box: n, mid });
  ok(n.chips.join("|") === "What does “anemones” mean?|Explain simply|Is that true?", "its first button asks about the word you double-clicked", n.chips);
  // the thin line that joins them
  const [w] = wires;
  ok(wires.length === 1 && w.seen && w.strong && w.dot && near(w.to.x, n.left, 1.5) && w.to.y > n.top && w.to.y < n.bottom && near(w.from.y, mid, 4) && w.from.x < text.right, "a thin line joins the box to the text", w && { from: w.from, to: w.to, dot: w.dot });
  const fact = await rectOf(".infobox");
  ok(w.points.length > 5 && !w.points.some((q) => q.x > fact.left + 2 && q.x < fact.right - 2), "...and passes behind a fact box, never through its words");
  await page.mouse.click(700, 6);
  await pause(60);
  ok(!(await look()).notes.length, "an empty box closes when you click elsewhere");
  await dbl("#second", "anemones", false);
  await page.keyboard.type("half a question");
  await page.mouse.click(700, 6);
  await pause(60);
  ok((await look()).notes.length === 1, "...one you've typed in stays");
  await dbl("#lead", "cupful", false);
  ok((await look()).notes.length === 2 && (await S(".card .field textarea").first().inputValue()) === "half a question", "...even when you double-click another line");
  await clearAll();
  await dbl("#lead", "cupful", false);
  const y0 = await page.evaluate(() => scrollY);
  await page.keyboard.press("PageDown");
  await pause(400);
  ok(!(await look()).notes.length && (await page.evaluate(() => scrollY)) > y0 + 200, "Page Down (or the arrows, or the space bar) in an empty box closes it and scrolls the page");
  await page.evaluate(() => scrollTo(0, 0));
  await dbl("#lead", "cupful", false);
  await page.keyboard.press("ControlOrMeta+c");
  await pause(80);
  ok((await page.evaluate(() => navigator.clipboard.readText())) === "cupful" && !(await look()).notes.length, "copying right after a double-click still copies the word");
}

// ---------- asking ----------
{
  bodies.length = 0;
  await dbl("#lead", "cupful", false);
  wait = 700;
  await page.keyboard.press("Enter");
  await pause(350);
  const dots = await S(".turns .skel").evaluate((el) => ({ n: [...el.querySelectorAll(".swirl i")].slice(-3).filter((d) => /rgb\(217, 119, 87\)/.test(getComputedStyle(d).backgroundImage) && getComputedStyle(d).animationName === "swirl" && d.getBoundingClientRect().width > 2).length, said: el.querySelector(".say").innerText.trim() }));
  ok(dots.n === 3 && dots.said === "On it", "while it answers, three orange dots swirl where the answer will be, as in the chats", dots);
  await answered();
  wait = 150;
  ok(/<the_part_i_mean>\nSome pools hold only a cupful,[^\n]* at a time\.\n<\/the_part_i_mean>/.test(bodies[0]) && /My question about that part: Explain this\./.test(bodies[0]) && /goes out\.\[1\] ⟦Some pools hold only a cupful,[^⟧]*⟧ Because/.test(bodies[0]), "Enter on its own asks to explain that line, marked where it is on the page", bodies[0] && bodies[0].slice(0, 300));
  await pause(420);
  // the word instead of its line
  await dbl("#second", "mussels", false);
  await S('.card.asking [data-word="1"]').click();
  await pause(60);
  await answered();
  ok(/<the_part_i_mean>\nmussels\n<\/the_part_i_mean>/.test(bodies[1]) && /My question about that part: What does this mean here\?/.test(bodies[1]), "the word's button asks what that word means here", bodies[1] && bodies[1].slice(0, 200));
  ok((await page.evaluate(() => [...CSS.highlights.get("margin-note")].map(String).sort().join("|").replace(/\s+/g, " "))).endsWith("|mussels"), "...and the note is about the word: only that is tinted");
  // a formula
  await dbl("#m2", "Written");
  await S(".card.asking .quote .katex").waitFor({ timeout: 5000 }).catch(() => {});
  ok((await S(".card.asking .quote .katex").count()) === 1, "a line with a formula: the box shows it typeset");
  await ask();
  ok(bodies[2].includes("the salinity is $S=S_{0}{\\frac {V}{V-Et}}$ for as long as") && /⟦Written as one line, the salinity is \$S=S_\{0\}/.test(bodies[2]), "...and the formula itself is sent, not a gap where its picture was", bodies[2] && bodies[2].slice(0, 300));
  // what Claude is really doing meanwhile (it comes a longer way than in a chat: from claude.ai's tab through Margin's background)
  await dbl("#second", "highest tides");
  await page.keyboard.type("LOOKUP is that so?");
  await page.keyboard.press("Enter");
  const said = [];
  for (const end = Date.now() + 9000; Date.now() < end; await pause(40)) {
    const now = await S(".card").evaluateAll((cs) => cs.map((c) => c.querySelector(".say > span:not(.out)")).filter(Boolean).map((e) => e.textContent)[0] || "");
    if (now ? now !== said.at(-1) : said.length) {
      if (!now) break;
      said.push(now);
    }
  }
  ok(said.join(" → ") === "On it → Searching the web", "a note on a website says what's really being done, too", said);
  await answered();
  await pause(420);
  await page.mouse.click(700, 6);
  await pause(80);
}

// ---------- with a finger ----------
{
  await clearAll();
  await dbl("#short", "band");
  await ask("why?");
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const tap = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await tap(600, 850);
  await pause(400);
  const buttons = () => S(".card .hbs").evaluateAll((all) => all.map((h) => +getComputedStyle(h).opacity));
  const x = await S(".card .hb").last().boundingBox();
  const [px, py] = [x.x + x.width / 2, x.y + x.height / 2];
  const rest = await buttons();
  await tap(px, py);
  await pause(500);
  const first = await buttons();
  await tap(px, py);
  await pause(700);
  const second = await S(".card").count();
  ok(rest[0] === 0 && first.length === 1 && first[0] === 1 && !second, "a finger on a note's corner: its buttons come up; only the next tap presses one", { rest, first, second });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await cdp.detach();
  await clearAll();
}

// ---------- something set aside in the middle of a sentence: a hover tip, a side note ----------
{
  const add = () => page.evaluate(() => {
    const p = document.createElement("div");
    p.id = "aside";
    p.innerHTML = `<p style="position:relative;width:520px">Anemones close when the water drains away and trap a little of it inside their bodies. Mussels do much the same with their <span style="position:relative">shells<span id="tip" style="position:absolute;top:22px;left:0;opacity:0">A tip you see on hover</span></span> until the sea<span id="side" style="float:right;width:130px;margin-right:-150px;font-size:12px">A side note about tides.</span> returns to them at last. Limpets clamp down on the rock instead of closing up like that.</p>`;
    document.querySelector("#short").after(p);
  });
  await add();
  const quote = () => S(".card.asking .quote").innerText();
  await dbl("#aside", "Mussels");
  const q1 = await quote();
  await page.keyboard.press("Escape");
  await pause(200);
  await dbl("#aside", "returns");
  const q2 = await quote();
  const whole = "Mussels do much the same with their shells until the sea returns to them at last.";
  ok(q1.trim() === whole && q2.trim() === whole, "a hover tip and a side note don't cut the sentence they stand in", [q1, q2]);
  await ask("why?");
  const tinted = () => page.evaluate(() => {
    const rs = [...CSS.highlights.get("margin-note")];
    return { text: rs.map(String).join("").replace(/\s+/g, " "), side: rs.some((r) => r.intersectsNode(document.querySelector("#side").firstChild)) };
  });
  const tint = await tinted();
  ok(tint.text === whole && !tint.side, "only the sentence is tinted, not what stands in it", tint);
  await page.reload();
  await add();
  await pause(1500);
  const again = await tinted();
  ok(again.text === whole && !again.side, "and the note finds it again after a reload", again);
  await clearAll();
  await page.evaluate(() => document.querySelector("#aside")?.remove());
}

// ---------- a page with a very big block of code, every word in a colour of its own ----------
{
  await page.evaluate(() => {
    const pre = document.createElement("pre");
    pre.id = "bigpre";
    pre.innerHTML = Array.from({ length: 12000 }, (_, i) => `<span>word${i}</span> = ${i}${i % 6 ? " " : "\n"}`).join("");
    document.querySelector("#short").parentElement.append(pre);
  });
  await pause(500);
  const took = [];
  for (const [sel, word] of [["#short", "band"], ["#bigpre", "word6003"]]) {
    const t = Date.now();
    await dbl(sel, word);
    await S(".card.asking").waitFor({ timeout: 15000 }).catch(() => {});
    took.push(Date.now() - t);
    if (sel === "#bigpre") ok(/^word6001 .*word6006 = 6006$/.test((await S(".card.asking .quote").innerText()).trim()), "in a very big block of code: that line", await S(".card.asking .quote").innerText());
    await page.keyboard.press("Escape");
    await pause(200);
  }
  ok(Math.max(...took) < 2500, "a page with a very big block of code doesn't stand still when you ask", took);
  await page.evaluate(() => document.querySelector("#bigpre").remove());
  await clearAll();
}

// ---------- a pop-up window of the site's, full screen, a page zoomed by its own code ----------
{
  await dbl("#short", "band");
  await ask("why?");
  await page.evaluate(() => {
    const d = document.createElement("dialog");
    d.id = "win";
    d.style.width = "480px";
    d.innerHTML = "<h2>Terms</h2><p id=\"inwin\">A limpet returns to its own scar.</p>";
    document.body.append(d);
    d.showModal();
  });
  const w1 = await at("#inwin", "limpet");
  const w2 = await at("#inwin", "scar");
  await page.mouse.move(w1.x, w1.y);
  await page.mouse.down();
  await page.mouse.move(w2.x, w2.y, { steps: 5 });
  await page.mouse.up();
  await pause(700);
  const pill = (await S(".pill .ask").count()) ? await S(".pill .ask").boundingBox() : null;
  const on = pill && (await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.localName, [pill.x + 20, pill.y + 12]));
  ok(on === "margin-page", "in a site's pop-up window: highlight something, and its Ask Margin can be pressed", { on });
  await dbl("#inwin", "limpet");
  await page.keyboard.type("LONG which?");
  const box = await page.evaluate(() => {
    const cards = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => getComputedStyle(c).visibility + ":" + c.querySelector("textarea").value);
    return { cards, win: document.querySelector("#win").open };
  });
  ok(box.cards.join() === "hidden:,visible:LONG which?", "in a site's pop-up window: you can type in the question box, the page's own notes wait behind it", box);
  await page.keyboard.press("Enter");
  await pause(1500);
  const read = await S(".card").last().locator(".turns .a").innerText();
  await S(".card textarea").last().focus();
  await page.keyboard.press("Escape");
  await pause(200);
  ok(/Point 1/.test(read) && (await page.evaluate(() => document.querySelector("#win").open)), "the answer comes there, and Esc in the note leaves the site's window open", read.slice(0, 60));
  await page.evaluate(() => document.querySelector("#win").close());
  await pause(400);
  const back = await page.evaluate(() => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => getComputedStyle(c).visibility).join());
  ok(back === "visible,hidden", "once it's closed, the page's notes are back", back);
  await clearAll();

  const seen = () => page.evaluate(() => {
    const c = document.querySelector("margin-page").shadowRoot.querySelector(".card");
    const b = c.getBoundingClientRect();
    const l = document.querySelector("#short").getBoundingClientRect();
    return { on: document.elementFromPoint(b.left + b.width / 2, b.top + 20)?.localName, off: Math.round(b.top - l.top), wide: Math.round(b.width) };
  });
  await page.evaluate(() => {
    const m = document.querySelector("#short").parentElement;
    m.style.cssText += ";background:#fff;overflow:auto";
    return m.requestFullscreen();
  });
  await pause(400);
  await dbl("#short", "band");
  const full = await seen();
  ok(full.on === "margin-page" && Math.abs(full.off) < 60, "in full screen the question box shows, beside its line", full);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const m = document.querySelector("#short").parentElement;
    m.style.background = m.style.overflow = "";
    return document.fullscreenElement && document.exitFullscreen();
  });
  await pause(400);
  await clearAll();
  await page.evaluate(() => (document.documentElement.style.zoom = 0.8));
  await pause(300);
  await dbl("#short", "band");
  const zoomed = await seen();
  ok(Math.abs(zoomed.off) < 40 && zoomed.wide >= 240, "a page zoomed by its own code: the box is beside its line, at its own size", zoomed);
  await page.evaluate(() => (document.documentElement.style.zoom = ""));
  await clearAll();
}

// ---------- a site with keyboard shortcuts of its own, that hears every key first ----------
{
  await page.evaluate(() => {
    window.__taken = [];
    const inField = (e) => /^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable;
    window.__off = new AbortController();
    for (const t of ["keydown", "keypress", "keyup"])
      document.addEventListener(t, (e) => inField(e) || !(e.key.length === 1 || e.key === "Enter") || (window.__taken.push(e.key), e.preventDefault(), e.stopImmediatePropagation()), { capture: true, signal: window.__off.signal });
  });
  await dbl("#short", "band");
  await page.keyboard.type("Why jk?");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("so");
  await page.keyboard.press("Backspace");
  const typed = await S(".card textarea").last().inputValue();
  ok(typed === "Why jk?\ns", "a site with shortcuts of its own: every letter you type is in the box", typed);
  await page.keyboard.press("Enter");
  await pause(1500);
  const read = (await S(".card .turns .a").count()) ? await S(".card .turns .a").last().innerText() : "";
  const taken = await page.evaluate(() => window.__taken.join(""));
  ok(/higher a pool/i.test(read) && !taken, "...Enter asks, and the site's shortcuts heard none of it", { read: read.slice(0, 40), taken });
  await S(".card textarea").last().blur();
  await page.keyboard.press("j");
  ok((await page.evaluate(() => window.__taken.join(""))).endsWith("j"), "...outside Margin's boxes its shortcuts work as ever");
  await page.evaluate(() => window.__off.abort());
  await clearAll();
}

// ---------- a site that forbids selecting, copying and pasting, everywhere ----------
{
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const clip = () => page.evaluate(() => navigator.clipboard.readText());
  await dbl("#short", "band");
  await ask("why?");
  await pause(900);
  await page.evaluate(() => {
    window.__off = new AbortController();
    for (const t of ["mousedown", "selectstart", "copy", "cut", "paste", "contextmenu"])
      document.addEventListener(t, (e) => /^(INPUT|TEXTAREA)$/.test(e.target.tagName) || (e.preventDefault(), e.stopPropagation()), { capture: true, signal: window.__off.signal });
    return navigator.clipboard.writeText("old");
  });
  const b = await S(".card .turns .a").last().boundingBox();
  await page.mouse.move(b.x + 4, b.y + 12);
  await page.mouse.down();
  await page.mouse.move(b.x + 150, b.y + 14, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("Control+c");
  await pause(200);
  const copied = await clip();
  await page.evaluate(() => navigator.clipboard.writeText("pasted words"));
  await S(".card textarea").last().click();
  await page.keyboard.press("Control+v");
  await pause(200);
  const field = await S(".card textarea").last().inputValue();
  ok(/^The higher a pool/.test(copied) && field === "pasted words", "a site that forbids copying: in your note you can select, copy and paste", { copied, field });
  await S(".card textarea").last().fill("");
  await page.evaluate(() => window.__off.abort());
  await clearAll();
}

// ---------- a site that swallows every click, and scrolls by its own code ----------
{
  await dbl("#short", "band");
  await ask("LONG why?");
  await pause(1500);
  await page.evaluate(() => {
    window.__off = new AbortController();
    const how = { capture: true, passive: false, signal: window.__off.signal };
    document.addEventListener("click", (e) => (e.preventDefault(), e.stopImmediatePropagation()), how);
    document.addEventListener("wheel", (e) => (e.preventDefault(), scrollBy(0, e.deltaY)), how);
  });
  const body = S(".card .body").last();
  const b = await body.boundingBox();
  await page.mouse.move(b.x + 60, b.y + 60);
  const was = [await body.evaluate((e) => e.scrollTop), await page.evaluate(() => scrollY)];
  await page.mouse.wheel(0, 90);
  await pause(350);
  const now = [await body.evaluate((e) => e.scrollTop), await page.evaluate(() => scrollY)];
  ok(now[0] - was[0] > 60 && now[1] === was[1], "a site that scrolls by its own code: the wheel over a note scrolls the note, not the page", { was, now });
  const count = () => S(".card .turns .a").count();
  const n = await count();
  await S('.card .more button:has-text("Simpler")').last().click();
  await pause(1300);
  ok((await count()) === n + 1, "a site that swallows every click: the note's buttons work, once per press", { n, now: await count() });
  await page.evaluate(() => window.__off.abort());
  await S('.card .more button:has-text("Simpler"), .card .more button:has-text("More detail")').last().click();
  await pause(1300);
  ok((await count()) === n + 2, "...and once per press on any other site", { n, now: await count() });
  await clearAll();
}

// ---------- a site sets its own style sheets and highlights anew (another theme, its own search) ----------
{
  await dbl("#short", "band");
  await ask("why?");
  await pause(600);
  await page.evaluate(() => ((document.adoptedStyleSheets = [new CSSStyleSheet()]), CSS.highlights.clear()));
  await pause(1700);
  const tint = await page.evaluate(() => ({ line: [...(CSS.highlights.get("margin-note") || []), ...(CSS.highlights.get("margin-note-on") || [])].map(String)[0], css: document.adoptedStyleSheets.filter((s) => [...s.cssRules].some((r) => /margin-note/.test(r.cssText))).length, all: document.adoptedStyleSheets.length }));
  ok(/band/.test(tint.line) && tint.css === 1 && tint.all === 2, "a site sets its own styles and highlights anew: your line's tint is back by itself", tint);
  await clearAll();
}

// ---------- a pop-up window a site built itself: most of them keep the cursor inside ----------
// (the ways Bootstrap, Radix and focus-trap do it)
for (const kit of ["bootstrap", "radix", "trap"]) {
  await dbl("#short", "band");
  await ask("why?");
  await page.evaluate((kit) => {
    const w = document.createElement("div");
    w.id = "made";
    w.innerHTML = `<div style="position:fixed;inset:0;background:#0006;z-index:1000"></div><div id="win" role="dialog" tabindex="-1" style="position:fixed;z-index:1001;left:50%;top:80px;transform:translateX(-50%);width:460px;height:300px;overflow:auto;background:#fff;padding:20px"><input id="fld"><p id="inwin">A limpet returns to its own scar.</p></div>`;
    document.body.append(w);
    const d = w.querySelector("#win");
    let last = w.querySelector("#fld");
    const gone = new AbortController();
    const on = (t, f, capture) => document.addEventListener(t, f, { capture, signal: gone.signal });
    window.__close = () => (gone.abort(), (document.body.style.pointerEvents = ""), kit === "bootstrap" ? (d.removeAttribute("aria-modal"), (w.style.display = d.style.display = "none")) : w.remove());
    if (kit !== "radix") d.setAttribute("aria-modal", "true");
    if (kit === "bootstrap") on("focusin", (e) => e.target !== d && !d.contains(e.target) && d.focus());
    if (kit === "radix") {
      document.body.style.pointerEvents = "none";
      d.style.pointerEvents = "auto";
      on("focusin", (e) => (d.contains(e.target) ? (last = e.target) : last.focus()));
      on("focusout", (e) => e.relatedTarget && !d.contains(e.relatedTarget) && last.focus());
      on("pointerdown", (e) => d.contains(e.target) || window.__close());
      on("keydown", (e) => e.key === "Escape" && !e.defaultPrevented && window.__close(), true);
    }
    if (kit === "trap") {
      on("focusin", (e) => (d.contains(e.target) ? (last = e.target) : (e.stopImmediatePropagation(), last.focus())), true);
      on("click", (e) => d.contains(e.target) || (e.preventDefault(), e.stopImmediatePropagation()), true);
    }
    last.focus();
  }, kit);
  await dbl("#inwin", "limpet");
  await page.keyboard.type("LONG which?");
  const box = await page.evaluate(() => {
    const cards = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")];
    const [c, l] = [cards.at(-1).getBoundingClientRect(), document.querySelector("#inwin").getBoundingClientRect()];
    return { cards: cards.map((c) => getComputedStyle(c).visibility + ":" + c.querySelector("textarea").value).join(), off: Math.round(c.top - l.top), gap: Math.round(c.left - document.querySelector("#win").getBoundingClientRect().right), whole: document.elementFromPoint(c.right - 20, c.top + 20)?.localName };
  });
  ok(box.cards === "hidden:,visible:LONG which?" && Math.abs(box.off) < 60 && Math.abs(box.gap) < 40 && box.whole === "margin-page", `a pop-up window a site built itself (${kit}): you can type in the question box, beside its line`, box);
  await page.keyboard.press("Enter");
  await pause(1500);
  await S(".card").last().locator('.more button:has-text("Simpler")').click({ timeout: 3000 }).catch(() => {});
  await pause(1200);
  const turns = await S(".card").last().locator(".turns .a").allInnerTexts();
  ok(turns.length === 2 && /Point 1/.test(turns[0]) && (await page.locator("#win").isVisible()), `...its answer comes there, its buttons work, and the window stays open (${kit})`, turns.map((t) => t.slice(0, 40)));
  await S(".card textarea").last().focus();
  await page.keyboard.press("Escape");
  await pause(300);
  ok((await page.locator("#win").count()) && (await page.locator("#win").isVisible()), `...Esc in the note is about the note: the window stays (${kit})`);
  await page.evaluate(() => window.__close());
  await pause(500);
  const back = await page.evaluate(() => ({ vis: [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => (c.checkVisibility({ visibilityProperty: true }) ? "yes" : "no")).join(), home: document.querySelector("margin-page").parentElement.localName }));
  ok(/^yes/.test(back.vis) && back.home === "html", `...once it's closed, the page's own note is back (${kit})`, back);
  await page.evaluate(() => document.querySelector("#made")?.remove());
  await clearAll();
}

// ---------- a picture in a site's pop-up window (how many sites show one large) ----------
{
  await page.evaluate(() => {
    const d = document.createElement("dialog");
    d.innerHTML = `<img id="large" width="420" height="260" src="${[...document.images].find((i) => i.width > 100).src}">`;
    document.body.append(d);
    d.showModal();
  });
  await pause(400);
  const b = await page.locator("#large").boundingBox();
  await page.mouse.move(b.x + 150, b.y + 120, { steps: 4 });
  await pause(700);
  const q = (await S(".askpic .ask").count()) ? await S(".askpic .ask").boundingBox() : null;
  if (q) await page.mouse.click(q.x + q.width / 2, q.y + q.height / 2);
  await pause(500);
  await page.keyboard.type("what?");
  const typed = await page.evaluate(() => document.querySelector("margin-page").shadowRoot.querySelector(".card.asking textarea")?.value);
  ok(!!q && typed === "what?", "a picture shown large in a site's window: its Ask works there", { q, typed });
  await clearAll();
}

// ---------- with the keyboard: a note's buttons don't lose your place ----------
{
  await dbl("#short", "band");
  await ask("why?");
  const on = () => page.evaluate(() => ((a) => (a ? a.dataset.act || (a.matches("textarea") ? "field" : a.textContent) : "page"))(document.querySelector("margin-page").shadowRoot.activeElement));
  await page.keyboard.press("Tab");
  const next = await on();
  await S('.card [data-act="pin"]').focus();
  await page.keyboard.press("Enter");
  await pause(400);
  const pinned = await on();
  await page.keyboard.press("Enter");
  await pause(400);
  await S('.card .more button:has-text("Simpler")').focus();
  await page.keyboard.press("Enter");
  await pause(1500);
  const asked = await on();
  ok(next === "Simpler", "Tab after the field goes to a button you can see", { next });
  ok(pinned === "pin" && asked === "field", "pressing a note's button with the keyboard keeps you in that note", { pinned, asked });
  await clearAll();
}

// ---------- Windows' high contrast: no shadows, no tints ----------
{
  await page.emulateMedia({ forcedColors: "active" });
  await dbl("#short", "band");
  const edge = (sel) => S(sel).first().evaluate((el) => ((c) => c.outlineStyle === "solid" && parseFloat(c.outlineWidth) >= 1)(getComputedStyle(el)));
  const edges = {};
  for (const sel of [".card", ".field", ".more button"]) edges[sel] = await edge(sel);
  await ask("why?");
  edges.note = await edge(".card");
  await page.emulateMedia({ forcedColors: "none" });
  const plain = await S(".card").first().evaluate((el) => getComputedStyle(el).outlineStyle);
  ok(Object.values(edges).every(Boolean) && plain === "none", "in Windows' high contrast the box, its field, its buttons and the note have an edge", { edges, plain });
  await clearAll();
}

// ---------- copying ----------
await clearAll();
{
  const clipboard = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const get = async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : "");
      return { text: await get("text/plain"), html: await get("text/html") };
    });
  const forget = () => page.evaluate(() => navigator.clipboard.writeText("(nothing)"));
  const copied = async (act) => {
    await forget();
    await act();
    await pause(150);
    return clipboard();
  };
  const press = (keys) => page.keyboard.press(keys);
  const WORDS = "The pool loses E = V/(2t) litres an hour, twice as much at noon.";
  await dbl("#lead", "cupful", false);
  await ask("MATHS please");
  const line = await S(".card .a p").first().boundingBox();
  const drag = async () => {
    await page.mouse.move(line.x + 1, line.y + 8);
    await page.mouse.down();
    await page.mouse.move(line.x + 60, line.y + 10, { steps: 4 });
    await page.mouse.move(line.x + line.width - 2, line.y + line.height - 6, { steps: 8 });
    await page.mouse.up();
    await press("ControlOrMeta+c");
  };
  const dragged = await copied(drag);
  ok(dragged.text === WORDS && dragged.html.includes("<strong>twice</strong>") && !/style=|class=|katex/.test(dragged.html), "select a line of a note and copy it: its formula as you'd type it, bold kept, none of the note's font and colours", dragged);
  // the same while an answer is still coming: what you selected stays selected when it ends
  await clearAll();
  await dbl("#lead", "cupful", false);
  await page.keyboard.type("HOLD MATHS please");
  await page.keyboard.press("Enter");
  await S(".card.busy .a .katex").first().waitFor({ timeout: 8000 });
  await pause(400);
  const early = await S(".card .a p").first().boundingBox();
  await page.mouse.move(early.x + 1, early.y + 8);
  await page.mouse.down();
  await page.mouse.move(early.x + early.width - 2, early.y + early.height - 6, { steps: 8 });
  await page.mouse.up();
  const picked = () => page.evaluate(() => { const r = document.querySelector("margin-page").shadowRoot; return (r.getSelection ? r.getSelection() : getSelection()).toString().trim(); }); // prettier-ignore
  const [during, coming] = [await picked(), await S(".card.busy").count()];
  await S(".card.busy").waitFor({ state: "detached", timeout: 8000 });
  await pause(300);
  ok(coming === 1 && during.length > 20 && (await picked()) === during, "select words while the answer is still coming: they stay selected when it's done", [coming, during, await picked()]);
  await clearAll();
  await dbl("#lead", "cupful", false);
  await ask("MATHS please");
  const inNote = await copied(async () => {
    await page.mouse.click(line.x + 30, line.y + 8);
    await press("ControlOrMeta+a");
    await press("ControlOrMeta+c");
  });
  ok(inNote.text === `${WORDS}\n\n1. Measure V.\n2. Wait.`, "select all in a note: that note's text", inNote.text);
  const whole = await copied(async () => {
    await page.mouse.click(700, 6);
    await press("ControlOrMeta+a");
    await press("ControlOrMeta+c");
  });
  ok(/A tide pool is a pocket/.test(whole.text) && !/The pool loses|Follow up|Simpler/.test(whole.text + whole.html), "select all on the page: the page's own text, not Margin's notes and buttons", whole.text.slice(-300));
  await page.mouse.click(700, 6);
  const button = async () => {
    await S(".card .head").first().hover();
    await S('.card [data-act="copy"]').first().click();
  };
  const NOTE = `> Some pools hold only a cupful, others are deep enough to swim in, and each is cut off from the sea for hours at a time.\n\nMATHS please\n\n${WORDS}\n\n1. Measure V.\n2. Wait.\n\n`;
  const all = await copied(button);
  ok(all.text.startsWith(NOTE) && all.text.endsWith(` (${URL1})`) && /^<blockquote>Some pools.*<\/blockquote><p><strong>MATHS please<\/strong><\/p>.*<ol><li>Measure V\.<\/li>/.test(all.html), "Copy this note: the line, your question, the answer and where it's from", all);
  await page.emulateMedia({ media: "print" });
  ok((await S(".root").evaluate((el) => getComputedStyle(el).display)) === "none", "printing the page prints the page: no notes across its text");
  // (what a noted line looks like: its colour, under any highlight there is)
  const tinted = () => page.evaluate(() => [...CSS.highlights].flatMap(([name, h]) => [...h].map((r) => getComputedStyle(r.startContainer.parentElement, `::highlight(${name})`).backgroundColor)).filter((c) => !/, 0\)$|transparent/.test(c)).length);
  const onPaper = await tinted();
  await page.emulateMedia({ media: "screen" });
  const onScreen = await tinted();
  await page.emulateMedia({ media: "print" });
  ok(onScreen > 0 && onPaper === 0, "...and no tint on the lines with a note", { onScreen, onPaper });
  await page.emulateMedia({ media: null });
  // on a page that isn't https (read back on one that is)
  await forget();
  await page.goto("http://plain.example/wiki/Tide_pool");
  await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
  await pause(500);
  await dbl("#lead", "cupful", false);
  await ask("MATHS please");
  await button();
  await pause(200);
  const said = await S(".toast").innerText({ timeout: 2000 }).catch(() => "");
  await open();
  const there = await clipboard();
  ok(said === "Copied" && there.text.startsWith(NOTE) && there.html.startsWith("<blockquote>"), "...on a page that isn't https too (nothing happened there)", { said, ...there });
}

// ---------- notes make room for each other, and stay joined to their lines ----------
await clearAll();
{
  const lines = [["#lead", "pocket"], ["#lead", "cupful"], ["#second", "anemones"], ["#abbr", "bands"]];
  for (const [sel, word] of lines) {
    await dbl(sel, word, false);
    await ask();
  }
  const check = async (which) => {
    const { notes, wires } = await look();
    const mids = [];
    for (const [sel, word] of [["#lead", "A "], ["#lead", "Some pools"], ["#second", "Lower down"], ["#abbr", "She split"]]) mids.push((await at(sel, word, false)).y);
    const sorted = [...notes].sort((a, b) => a.top - b.top);
    const overlap = sorted.some((n, i) => i && n.top < sorted[i - 1].bottom - 1);
    const n = notes[which];
    // (level: beside its line, or as low as a tall note fits in the window)
    const joined = wires.length === 4 && wires.every((w) => notes.some((c) => near(w.to.x, c.left, 1.5) && w.to.y >= c.top && w.to.y <= c.bottom) && mids.some((m) => near(w.from.y, m, 4)));
    return { overlap, joined, level: (near(n.top + HEAD, mids[which], 4) || (n.top + HEAD < mids[which] && near(n.bottom, 888, 2))) && !n.tight, tight: notes.map((c) => c.tight), onPage: sorted[0].top >= 0, tops: notes.map((c) => Math.round(c.top)), mids: mids.map(Math.round), n };
  };
  const last = await check(3);
  ok(!last.overlap && last.joined && last.level && last.onPage, "four notes: none overlap, each is joined to its line, and the one you just asked is right beside its line", last);
  ok(last.tight.join() === "true,true,false,false", "...near the top of the page, the ones there's no room for fold to their title", last.tight);
  const c = await at("#lead", "swim", false);
  await page.mouse.click(c.x, c.y);
  await pause(300);
  // while the others glide to their new places, their lines stay with them
  const loose = await page.evaluate(async () => {
    const s = document.querySelector("margin-page").shadowRoot;
    let worst = 0;
    let moved = 0;
    const y0 = new Map();
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      const cards = [...s.querySelectorAll(".card")].map((c) => c.getBoundingClientRect());
      cards.forEach((r, k) => (y0.has(k) ? (moved = Math.max(moved, Math.abs(r.top - y0.get(k)))) : y0.set(k, r.top)));
      for (const p of s.querySelectorAll(".wires g path")) {
        const q = p.getPointAtLength(p.getTotalLength());
        const y = q.y - scrollY;
        worst = Math.max(worst, Math.min(...cards.map((r) => (y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0))));
      }
    }
    return { worst, moved };
  });
  ok(loose.moved > 20 && loose.worst < 3, `clicking a line you asked about: the notes glide to make room, and their lines stay attached (moved ${Math.round(loose.moved)} px)`, loose);
  await pause(200);
  const second = await check(1);
  ok(!second.overlap && second.joined && second.level, "...and that line's note is now right beside it", second);
  ok(second.n.chips.length === 3 && (await look()).notes.filter((n) => n.chips.length).length === 1, "only the note you're on shows its suggestions");
  // scrolling: notes are part of the page
  const rel = async () => (await look()).notes[1].top - (await at("#lead", "swim", false)).y;
  const r0 = await rel();
  await page.mouse.move(500, 500);
  await page.mouse.wheel(0, 137);
  await pause(300);
  ok(near(await rel(), r0, 0.6), "scrolling: a note moves with its text, exactly");
  await page.evaluate(() => scrollTo(0, 0));
  // back later
  await page.reload();
  await page.waitForFunction(() => (document.querySelector("margin-page")?.shadowRoot.querySelectorAll(".card").length || 0) === 4, null, { timeout: 8000 });
  await pause(500);
  const back = await look();
  const tinted = await page.evaluate(() => [...CSS.highlights.get("margin-note")].map((r) => String(r).replace(/\s+/g, " ").trim().slice(0, 12)));
  ok(back.wires.length === 4 && tinted.join("|") === "A tide pool |Some pools h|Lower down, |She split th", "after a reload the notes are back at their lines, joined again", tinted);
}

// ---------- a press lasts a moment: what you press stays under your mouse until you let go ----------
await clearAll();
{
  const press = async (loc) => {
    for (let i = 0; i < 2; i++) {
      const b = await loc.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
      await pause(200);
    }
    await page.mouse.down();
    await pause(110); // (about as long as a person's)
    await page.mouse.up();
    await pause(450);
  };
  for (const [sel, word] of [["#lead", "pocket"], ["#lead", "cupful"], ["#second", "anemones"], ["#abbr", "bands"]]) {
    await dbl(sel, word, false);
    await ask();
  }
  const had = (await look()).notes[0];
  await press(S(".card .title").first());
  const [n] = (await look()).notes;
  ok(had.tight && !n.tight && n.height > 100, "press a note that shows only its title: it opens, and stays open", { had: had.tight, now: n.tight, height: n.height });
  await press(S(".card").nth(1).locator('[data-act="del"]'));
  const { notes } = await look();
  ok(notes.length === 3 && !notes.some((c) => /^Some pools/.test(c.quote)), "press the ✕ of a note you're not on: it closes the first time", notes.map((c) => c.quote.slice(0, 20)));
  // reading on from note to note: the one you press doesn't move, its suggestions open below it
  await clearAll();
  for (const [sel, word] of [["#second", "anemones"], ["#abbr", "bands"], ["#short", "band"]]) {
    await dbl(sel, word, false);
    await ask();
  }
  const moved = [];
  for (const i of [1, 2, 1, 2]) {
    const b = await S(".card .a").nth(i).boundingBox();
    await page.mouse.move(b.x + 60, b.y + 8, { steps: 6 });
    await pause(350);
    const track = page.evaluate(async (i) => {
      const card = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")][i];
      const top = () => card.getBoundingClientRect().top;
      const was = top();
      let off = 0;
      for (const t0 = performance.now(); performance.now() - t0 < 800; ) {
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        off = Math.max(off, Math.abs(top() - was));
      }
      return { off, on: card.classList.contains("on"), more: [...card.querySelectorAll(".more button")].some((b) => b.getClientRects().length) };
    }, i);
    await pause(120);
    await page.mouse.down();
    await pause(110);
    await page.mouse.up();
    moved.push(await track);
  }
  const { notes: three } = await look();
  const apart = [...three].sort((a, b) => a.top - b.top).every((n, i, all) => !i || n.top >= all[i - 1].bottom + 5);
  ok(apart && moved.every((m) => m.on && m.more && m.off <= 1.5), "press a note you're not on: it stays exactly where it is under your mouse, and the others make room", moved);
}

// ---------- question after question about one line at the top of the page ----------
await clearAll();
{
  await page.evaluate(() => scrollTo(0, 0));
  for (let i = 0; i < 8; i++) {
    await dbl("#lead", "pocket", false);
    await ask();
  }
  const stack = await page.evaluate(() => {
    const line = document.querySelector("#lead").getClientRects()[0].top + 13;
    const cards = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].filter((c) => getComputedStyle(c).visibility !== "hidden").map((c) => ({ top: Math.round(c.getBoundingClientRect().top), on: c.classList.contains("on"), title: c.offsetHeight < 60 })).sort((a, b) => a.top - b.top);
    return { line, cards };
  });
  const last = stack.cards[stack.cards.length - 1];
  ok(last.on && !last.title && near(last.top + 24, stack.line, 6), "eight questions about the page's first line: the last answer is level with it", stack);
  ok(stack.cards.length >= 4 && stack.cards.slice(0, -1).every((c, i) => c.title && c.top >= 8 && stack.cards[i + 1].top - c.top >= 33), "...and the ones above it are a small stack of titles you can read", stack.cards);
  await S(".card.tight .title").last().click(); // (the one right above it)
  await pause(450);
  const opened = await page.evaluate(() => ((c) => ({ top: Math.round(c.getBoundingClientRect().top), height: c.offsetHeight }))(document.querySelector("margin-page").shadowRoot.querySelector(".card.on")));
  ok(near(opened.top + 24, stack.line, 6) && opened.height > 100, "...one click on a title there: that note is beside the line instead", opened);
}

// ---------- a table's row, a list item and code are found again too ----------
await clearAll();
{
  for (const [sel, word] of [["#row1", "Splash"], ["#fact", "Rocky"], ["#m2", "Written"], ["#code", "volume - loss"], ["#li2", "covered"]]) {
    await dbl(sel, word);
    await ask();
  }
  await page.reload();
  await page.waitForFunction(() => (document.querySelector("margin-page")?.shadowRoot.querySelectorAll(".card").length || 0) === 5, null, { timeout: 8000 });
  await pause(500);
  const inside = await page.evaluate(() => [...CSS.highlights.get("margin-note")].map((r) => ["row1", "fact", "m2", "code", "li2"].find((id) => document.getElementById(id).contains(r.startContainer) && document.getElementById(id).contains(r.endContainer)) || String(r)));
  const formula = await page.evaluate(() => {
    const f = document.querySelector("#m2 .mwe-math-element img").getBoundingClientRect();
    return [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".wires .sum:not(.foot)")].filter((e) => ((b) => b.left <= f.left + 2 && b.right >= f.right - 2 && b.top <= f.top + 2 && b.bottom >= f.bottom - 2)(e.getBoundingClientRect())).length;
  });
  // (the line with a formula: the words before it, the words after it, and the formula in one piece)
  ok(inside.join() === "row1,fact,m2,m2,code,li2" && formula === 1, "after a reload: a table's row, a line with a formula, a line of code and a list item are found again", { inside, formula });
}

// ---------- a long answer ----------
await clearAll();
{
  await dbl("#abbr", "bands", false);
  await ask("LONG please");
  const body = S(".card .body");
  const m = await body.evaluate((b) => ({ top: b.scrollTop, more: b.scrollHeight - b.clientHeight }));
  ok(m.more > 60 && m.top === 0, "a long answer stays at its start when it's done (it used to jump to its end)", m);
  await S(".card .field textarea").click();
  await ask("why is that?");
  const q = await body.evaluate((b) => ({ q: [...b.querySelectorAll(".turns .q")].pop().getBoundingClientRect().top - b.getBoundingClientRect().top, scrolled: b.scrollTop }));
  ok(q.scrolled > 60 && q.q >= -1 && q.q < 30, "after a follow-up, its question is at the top, with the answer below it", q);
  // near the foot of the window it grows upwards
  await clearAll();
  await page.evaluate(() => document.querySelector("#life1").scrollIntoView({ block: "end" }));
  await dbl("#life1", "clamps", false);
  await ask("LONG please");
  const { notes: [n], wires: [w] } = await look();
  ok(n.bottom <= 900 && n.top >= 0 && w.to.y > n.top && w.to.y < n.bottom && near(w.to.y, w.from.y, 1), "near the foot of the window the note grows upwards, all of it in view, and its line stays level", { n, w: w && { from: w.from, to: w.to } });
  // moved: it says which line it's about, and stays joined to it
  const h = { x: n.left + 80, y: n.top + 20 };
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  await page.mouse.move(h.x - 420, h.y - 180, { steps: 6 });
  await page.mouse.up();
  await pause(350);
  const moved = await look();
  const [mv] = moved.notes;
  const [mw] = moved.wires;
  ok(near(mv.left, n.left - 420, 3) && (await S(".card .body .quote").isVisible()) && mw && mw.to.x > mv.left - 3 && mw.to.x < mv.right + 3 && mw.to.y > mv.top - 3 && mw.to.y < mv.bottom + 3, "a note you move shows the line it's about and stays joined to it", { mv, to: mw && mw.to });
  await page.mouse.dblclick(mv.left + 80, mv.top + 20);
  await pause(400);
  ok(near((await look()).notes[0].left, n.left, 3), "...and a double-click on its title puts it back", (await look()).notes[0]);
}

// ---------- a box that scrolls on its own ----------
await clearAll();
{
  await dbl("#scroller #in1", "crabs");
  await ask();
  const gap = async () => (await look()).notes[0].top - (await at("#in1", "crabs", false)).y;
  const g0 = await gap();
  const lag = await page.evaluate(async () => {
    const s = document.querySelector("margin-page").shadowRoot;
    const box = document.getElementById("scroller");
    const rel = () => s.querySelector(".card").getBoundingClientRect().top - document.getElementById("in1").getBoundingClientRect().top;
    const r0 = rel();
    let worst = 0;
    for (let i = 0; i < 8; i++) {
      box.scrollTop += 6;
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      worst = Math.max(worst, Math.abs(rel() - r0));
    }
    return worst;
  });
  ok(near(await gap(), g0, 1) && lag <= 1, `inside a box that scrolls, the note keeps up in the same frame (at most ${lag.toFixed(1)} px off)`);
  await page.evaluate(() => (document.getElementById("scroller").scrollTop = 1000));
  await pause(200);
  const gone = await look();
  ok(!gone.notes[0].shown && !gone.wires.length, "...and leaves with its line when that scrolls out of the box", { shown: gone.notes[0].shown, wires: gone.wires.length, line: await rectOf("#in1"), box: await rectOf("#scroller") });
}

// ---------- little room beside the text: a slim note, and its grey words still fit ----------
await clearAll();
{
  const slim = await page.addStyleTag({ content: ".panel { display: none; } .body { grid-template-columns: minmax(0, 948px); } .page { max-width: 1240px; margin-left: 0; padding-right: 0; }" });
  await page.setViewportSize({ width: 1240 + 14, height: 900 });
  await page.evaluate(() => (document.querySelector(".body").style.marginRight = "230px"));
  await pause(300);
  const words = () =>
    page.evaluate(() => {
      const card = document.querySelector("margin-page").shadowRoot.querySelector(".card");
      const field = card.querySelector(".field textarea");
      const cs = getComputedStyle(field);
      const g = document.createElement("canvas").getContext("2d");
      g.font = cs.font;
      return { note: card.offsetWidth, words: field.placeholder, needs: Math.ceil(g.measureText(field.placeholder).width), has: field.clientWidth };
    });
  await dbl("#lead", "pocket");
  const asking = await words();
  ok(asking.note < 232 && asking.needs <= asking.has && /Enter/.test(asking.words), "a slim note: the grey words in the question box fit, and still say to press Enter", asking);
  await ask();
  const after = await words();
  ok(after.needs <= after.has && /Follow up/.test(after.words), "...and so do the ones under the answer", after);
  await slim.evaluate((el) => el.remove());
  await page.evaluate(() => (document.querySelector(".body").style.marginRight = ""));
  await page.setViewportSize({ width: 1440, height: 900 });
}

// ---------- a narrow window: no room beside the text ----------
await clearAll();
{
  await page.setViewportSize({ width: 720, height: 900 });
  await pause(300);
  await dbl("#lead", "pocket", false);
  await ask();
  await dbl("#second", "refilled", false);
  await ask();
  const two = await look();
  ok(two.notes.filter((n) => n.shown).length === 1 && two.dots.length === 1 && two.notes[1].shown, "a narrow window: only the note you're on is open, the other waits as a small ✎ at its line", { shown: two.notes.map((n) => n.shown), dots: two.dots.length });
  const first = await at("#lead", "A ", false);
  ok(near(two.dots[0].top + two.dots[0].height / 2, first.y, 4) && two.notes[1].left >= 0 && two.notes[1].right <= 720, "...level with its line, and the note is inside the window", two.dots);
  const p = await at("#short", "band", false);
  await page.mouse.click(p.x, p.y);
  await pause(250);
  ok((await look()).notes.every((n) => !n.shown) && (await look()).dots.length === 2, "...click anywhere else and it's out of your way");
  await S(".dot").first().click();
  await pause(300);
  ok((await look()).notes[0].shown, "...click it to open its note again");
  await page.setViewportSize({ width: 1440, height: 900 });
  await pause(400);
  const wide = await look();
  ok(wide.notes.every((n) => n.shown) && !wide.dots.length, "...and in a wide window they're all back beside the text");
}

// ---------- a dark page ----------
await clearAll();
{
  await page.evaluate(() => document.documentElement.classList.add("night"));
  await dbl("#short", "band");
  ok((await look()).dark, "a dark page gets dark notes");
  await page.keyboard.press("Escape");
}

// ---------- more notes than there's room for: press a title and that note opens, where you can see it ----------
{
  const url = "https://wiki.example/wiki/Many_pools";
  const notes = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, quote: POOLS[i >> 1].split(" sits ")[i % 2].replace(/^(\d+ cm).*/, "sits $1"), before: "", turns: [{ q: `Question ${i + 1}?`, a: `Answer ${i + 1}: the sea comes back later the higher a pool sits, so it warms up and dries out more before the next high tide.` }] }));
  await sw.evaluate(([k, v]) => chrome.storage.local.set({ [k]: v }), [`margin-web:${url}`, { title: "Many pools", url, updated: 1, notes }]);
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("margin-page")?.shadowRoot?.querySelectorAll(".card").length === 40, null, { timeout: 8000 });
  await pause(500);
  // (notes come back folded: open them all)
  for (let i = 0; i < 40; i++) await S(".card").nth(i).evaluate((c) => c.querySelector("[data-act=fold]").click());
  await pause(500);
  // go to a line in the middle: its note opens beside it, those above it show only their title
  const p = await page.evaluate(() => {
    const words = [...document.querySelectorAll("main p")][18];
    words.scrollIntoView({ block: "center" });
    const r = document.createRange();
    r.setStart(words.firstChild, 2);
    r.setEnd(words.firstChild, 14);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.mouse.click(p.x, p.y);
  await pause(900);
  const titles = () =>
    page.evaluate(() =>
      [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c, i) => {
        const r = c.getBoundingClientRect();
        return { i, tight: c.classList.contains("tight") && c.style.visibility !== "hidden", x: r.left + 60, y: r.top, bottom: r.bottom, high: r.height, line: document.querySelectorAll("main p")[i >> 1].getBoundingClientRect().top };
      }),
    );
  // (up the page, until there's a title whose line is still below the window)
  let one = null;
  for (let y = await page.evaluate(() => scrollY); y >= 0 && !one; y -= 60) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y);
    await pause(60);
    one = (await titles()).find((c) => c.tight && c.y > 60 && c.y < 540 && c.line > 604);
  }
  await page.mouse.click(one.x, one.y + 22);
  await pause(700);
  const opened = (await titles())[one.i];
  ok(near(opened.y, one.y) && opened.high > 120, "more notes than there's room for: press a title and it opens right there, also when its line is further down the page", { was: one, is: opened });
  await page.mouse.move(30, 300);
  await pause(600);
  const rest = (await titles())[one.i];
  ok(rest.y > 0 && rest.bottom <= 600 && rest.high > 120, "...and once your mouse leaves it, all of it is in the window", rest);
  await page.setViewportSize({ width: 1440, height: 900 });
}

// ---------- an answer with a link, a table and points under a number ----------
{
  await clearAll();
  await dbl("#lead", "cupful");
  await ask("SOURCE please");
  const drawn = (await S(".card .a").innerHTML()).replace(/<\/?tbody>/g, "");
  ok(/<table><tr><th>Zone<\/th><th>Covered<\/th><\/tr><tr><td>Low<\/td><td>mostly<\/td><\/tr><\/table><ol><li><strong>Low<\/strong><ul><li>always wet<\/li><\/ul><\/li><\/ol>/.test(drawn), "an answer with a table and points under a number is drawn as that, as in the chats", drawn);
  const was = (await look()).notes[0];
  const other = ctx.waitForEvent("page", { timeout: 6000 }).catch(() => null);
  await S(".card .a a").click({ timeout: 3000 }).catch(() => {});
  const tab = await other;
  if (tab) await tab.waitForLoadState().catch(() => {});
  ok(tab && tab.url() === "https://wiki.example/Tide_tables" && page.url().includes("Tide_pool"), "...a link in it opens in a new tab", tab && tab.url());
  if (tab) await tab.close();
  await page.bringToFront();
  await pause(300);
  const { notes } = await look();
  ok(notes.length === 1 && near(notes[0].top, was.top) && near(notes[0].height, was.height) && notes[0].shown, "...and the note is still there as you left it", { was, is: notes[0] });
}

// ---------- a note you deleted stays deleted ----------
{
  await clearAll();
  const sync = () => sw.evaluate(() => self.__marginVault.push()); // (what it does by itself a moment after every change)
  const kept = () => sw.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith("margin-web:")).flatMap(([, v]) => v.notes.map((n) => n.title)));
  await dbl("#lead", "cupful");
  await ask("which ones?");
  await pause(300);
  await sync();
  const had = await kept();
  const note = await S(".card").boundingBox();
  await page.mouse.move(note.x + 60, note.y + 12);
  await S(".card [data-act=del]").click();
  await pause(500);
  await sync();
  const left = await kept();
  await open();
  await pause(300);
  const { notes } = await look();
  ok(had.length === 1 && !left.length && !notes.length, "delete a page's only note: it doesn't come back with your browser's sync", { had, left, notes: notes.map((n) => n.title) });
}

// ---------- a site that goes on to another page without loading one (most big sites do) ----------
{
  await clearAll();
  const STAR = `<h1 id="top">Sea star</h1><p id="lead">A sea star has no brain and no blood. Seawater runs through it instead, pumped by hundreds of tiny tube feet.</p><p id="second">Most kinds have five arms. One that loses an arm grows it back within a year.</p><p id="short">Each arm ends in a small red eye.</p><p style="height:1400px"></p>`;
  // the address changes at once, the text a moment later
  const goOn = (to, ms = 300) =>
    page.evaluate(
      ([to, star, ms]) => {
        const main = document.querySelector("main.body > div");
        window.pool = window.pool || main.innerHTML;
        history.pushState(null, "", to);
        setTimeout(() => (main.innerHTML = to.includes("star") ? star : window.pool), ms);
      },
      [to, STAR, ms]
    );
  const saved = () =>
    sw.evaluate(async () => {
      const all = Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith("margin-web:"));
      return Object.fromEntries(all.map(([k, v]) => [k.split("/wiki/")[1], v.notes.map((n) => n.turns.map((t) => `${t.q}${t.a ? "" : " (no answer)"}`).join()).join(" | ")]));
    });

  await goOn("/wiki/Sea_star");
  await pause(600);
  await dbl("#lead", "brain");
  await page.keyboard.type("how does it", { delay: 10 });
  await pause(2600);
  const box = (await look()).notes;
  ok(box.length === 1 && box[0].typing, "a page you got to without the site loading one: the question box stays while you think", box);
  await ask(" move then?");
  const first = await saved();
  ok(first["Sea_star"] === "how does it move then?" && !first["Tide_pool"], "...and your note is saved with the page it's on", first);

  wait = 1500;
  await dbl("#second", "arms");
  await page.keyboard.type("only five?");
  await page.keyboard.press("Enter");
  await pause(400);
  await goOn("/wiki/Tide_pool");
  await pause(500);
  const left = (await look()).notes;
  ok(!left.length, "you go on while an answer is on its way: its note goes with its line, at once", left);
  await pause(1700);
  wait = 0;
  await dbl("#short", "band");
  await ask("which ones?");
  const both = await saved();
  ok(both["Sea_star"] === "how does it move then? | only five?" && both["Tide_pool"] === "which ones?", "...the answer is saved with its own page, and what you ask next with the one you're on", both);

  await page.evaluate(() => {
    // (every note in sight whose line isn't on the page, as painted: two frames in a row, because
    // between two frames a change is seen here before Margin has had its turn)
    window.early = [];
    const until = performance.now() + 2200;
    let last = [];
    const look = () => {
      const text = document.querySelector("main.body > div").textContent;
      const now = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].filter((c) => getComputedStyle(c).visibility === "visible" && !c.classList.contains("away")).map((c) => c.querySelector(".quote").textContent).filter((q) => !text.includes(q));
      window.early.push(...now.filter((q) => last.includes(q)));
      last = now;
      if (performance.now() < until) requestAnimationFrame(() => setTimeout(look));
    };
    requestAnimationFrame(() => setTimeout(look));
  });
  await goOn("/wiki/Sea_star", 900);
  await pause(2600);
  const back = await look();
  ok(back.notes.length === 2 && back.notes.every((n) => n.shown) && back.wires.length === 2, "back again: that page's notes come up by themselves, beside their lines", back.notes);
  const early = await page.evaluate(() => [...new Set(window.early)]);
  ok(!early.length, "...and not before their lines are there", early);
  await dbl("#short", "eye");
  await ask("can it see?");
  const all = await saved();
  ok(all["Sea_star"] === "how does it move then? | only five? | can it see?" && all["Tide_pool"] === "which ones?", "...and asking there keeps them", all);

  // back before the answer is there: it goes on where it was
  wait = 1500;
  await goOn("/wiki/Tide_pool", 0);
  await pause(300);
  await dbl("#second", "anemones");
  await page.keyboard.type("who wins?");
  await page.keyboard.press("Enter");
  await pause(300);
  await goOn("/wiki/Sea_star", 0);
  await pause(300);
  const n0 = bodies.length;
  await goOn("/wiki/Tide_pool", 0);
  await pause(400);
  const mid = await S(".card.busy:has(.turns)").count();
  await pause(1500);
  wait = 0;
  const done = (await look()).notes;
  ok(mid === 1 && done.length === 2 && done.some((n) => /^Answer/.test(n.title) && /^Lower down/.test(n.quote)) && bodies.length === n0, "come back before the answer is there: the note is there, still waiting, and its answer comes", { mid, done: done.map((n) => [n.title, n.quote.slice(0, 20)]), asked: bodies.length - n0 });
  await goOn("/wiki/Sea_star", 0);
  await pause(500);

  // the address changes while you read (the next article as you scroll, a photo you open)
  await dbl("#top", "star");
  await page.keyboard.type("is it");
  await page.evaluate(() => history.replaceState(null, "", "/wiki/Sea_star/photo"));
  await pause(1600);
  const still = (await look()).notes;
  ok(still.length === 4 && still.some((n) => n.typing), "the address changes while your line is still there: the box stays, and so do the notes", still.map((n) => n.quote));
  // some sites draw the same text anew when their address changes
  await page.evaluate(() => {
    const main = document.querySelector("main.body > div");
    history.replaceState(null, "", "/wiki/Sea_star/photo/2");
    main.innerHTML = main.innerHTML;
  });
  await pause(500);
  const anew = (await look()).notes;
  ok(anew.some((n) => n.typing && n.shown), "...also when the site draws the same text anew", anew.map((n) => n.quote));
  await ask(" a fish?");
  const end = await saved();
  ok(end["Sea_star"] === "how does it move then? | only five? | can it see? | is it a fish?" && !end["Sea_star/photo"], "...the note is saved with the page you opened it on", end);
}

// ---------- a site that tells its pages apart by "?…" alone: each page has its own notes ----------
{
  await clearAll();
  const go = async (q) => {
    await page.goto(`https://wiki.example/watch?${q}`);
    await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
    await pause(500);
  };
  const quotes = async () => (await look()).notes.filter((n) => n.shown).map((n) => n.quote.slice(0, 13)).sort();
  await go("v=crab");
  await dbl("#t1", "steps");
  await ask("how?");
  await sw.evaluate(async () => intoTab((await chrome.tabs.query({ active: true, currentWindow: true }))[0].id, 0, { type: "page-summary" }));
  await pause(300);
  await answered();
  await pause(700);
  const first = (await look()).notes.length;
  await go("v=kelp");
  await pause(6500); // (a note whose line is gone from its page shows at the side by then)
  const other = await quotes();
  ok(first === 2 && !other.length, "another video, thread or lesson at the same address: the first one's notes aren't there", { first, other });
  await dbl("#t1", "roots");
  await ask("what then?");
  await sw.evaluate(async () => intoTab((await chrome.tabs.query({ active: true, currentWindow: true }))[0].id, 0, { type: "page-summary" }));
  await pause(300);
  await answered();
  await pause(700);
  const kelp = (await look()).notes;
  ok(kelp.length === 2 && /Why kelp is not a plant/.test(bodies.at(-1)), "...it can be summarised too (that used to open the first one's summary)", { notes: kelp.map((n) => n.title), asked: bodies.at(-1).slice(0, 80) });
  await go("utm_source=letter&v=crab&fbclid=1");
  const back = (await look()).notes;
  ok(back.length === 2 && back.every((n) => n.shown) && back.some((n) => /^Fiddler crabs/.test(n.quote)), "...and the first one's notes are there when you're back", back.map((n) => n.quote));
  // the same site, going on without loading a page
  await page.evaluate((html) => {
    history.pushState(null, "", "/watch?v=kelp");
    document.title = "Why kelp is not a plant - Talks";
    setTimeout(() => (document.querySelector("#talk").outerHTML = html), 200);
  }, `${talk("kelp")}`);
  await pause(900);
  const on = (await look()).notes;
  ok(on.length === 2 && on.every((n) => n.shown) && on.some((n) => /^Kelp has/.test(n.quote)), "...also when the site goes on without loading a page", on.map((n) => n.quote));
  // the same page, sorted another way
  await go("v=kelp&order=new");
  await pause(500);
  const sorted = await quotes();
  ok(sorted.includes("Kelp has no r"), "the same text at another ?…: the note is beside its line", sorted);
  const { notes: list } = await sw.evaluate(async () => (await chrome.storage.local.get("margin-web:https://wiki.example/watch"))["margin-web:https://wiki.example/watch"]);
  ok(list.length === 4 && list.filter((n) => n.at === "?v=crab").length === 2, "none of them is lost on the way", list.map((n) => [n.at, n.title]));
  // on your notes page: each has its own page's title, and the way back to it
  const book = await ctx.newPage();
  await book.goto(`chrome-extension://${sw.url().split("/")[2]}/src/notebook.html`);
  await book.waitForSelector(".note .from .ct");
  const from = await book.evaluate(() => [...document.querySelectorAll(".note")].map((n) => [n.querySelector(".from .ct").textContent, (n.querySelector(".q") || { textContent: "" }).textContent.slice(0, 13)]).sort());
  const mine = (q) => from.find((f) => f[1] === q) || [""];
  ok(from.length === 4 && /^How crabs count/.test(mine("Fiddler crabs")[0]) && /^Why kelp/.test(mine("Kelp has no r")[0]), "your notes page says for each which page it's from", from);
  const [there] = await Promise.all([ctx.waitForEvent("page"), book.locator(".note", { hasText: "Fiddler crabs" }).getByRole("button", { name: "Show in page" }).click()]);
  await there.waitForLoadState();
  ok(/\/watch\?v=crab$/.test(there.url()), "...and Show in page opens that one", there.url());
  await there.close();
  await book.close();
}

// ---------- the same page in two tabs ----------
{
  await clearAll();
  const two = await ctx.newPage();
  await two.goto(URL1);
  await two.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
  await two.waitForTimeout(500);
  const there = () => two.evaluate(() => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => ({ quote: c.querySelector(".quote").textContent.slice(0, 13), a: (c.querySelector(".a") || {}).textContent || "" })));
  const saved = () => sw.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith("margin-web:")).flatMap(([, v]) => v.notes.map((n) => n.quote.slice(0, 13))).sort());
  await page.bringToFront();
  await dbl("#lead", "cupful");
  await ask("which?");
  await pause(500);
  const seen = await there();
  ok(seen.length === 1 && seen[0].quote === "Some pools ho" && /^The higher/.test(seen[0].a), "the same page in two tabs: a note you make in one is in the other", seen);
  await two.bringToFront();
  const pt = await two.evaluate(() => {
    const el = document.querySelector("#short");
    el.scrollIntoView({ block: "center" });
    const b = el.getBoundingClientRect();
    return { x: b.left + 40, y: b.top + b.height / 2 };
  });
  await two.mouse.dblclick(pt.x, pt.y);
  await two.waitForTimeout(150);
  await two.keyboard.type("why?");
  await two.keyboard.press("Enter");
  await two.waitForTimeout(1200);
  const both = await saved();
  const here = (await look()).notes.map((n) => n.quote.slice(0, 13)).sort();
  ok(both.join() === "Each band has,Some pools ho" && here.join() === both.join(), "...asking in the other one too: both are kept, and both tabs have them", { both, here });
  await page.bringToFront();
  const old = await S(".card").filter({ hasText: "Some pools hold" }).boundingBox();
  await page.mouse.move(old.x + 60, old.y + 12);
  await S(".card").filter({ hasText: "Some pools hold" }).locator("[data-act=del]").click();
  await pause(700);
  const after = await there();
  await two.close();
  await pause(300);
  const end = await saved();
  ok(after.length === 1 && after[0].quote === "Each band has" && end.join() === "Each band has", "...a note you delete in one goes from both, and stays gone", { after, end });
}
{
  // your notes page changes a note while its page is open: the page doesn't change it back
  const KEY = `margin-web:${URL1}`;
  const stored = () => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], KEY);
  const [first] = (await stored()).notes;
  await sw.evaluate(async ([k, n]) => {
    const r = (await chrome.storage.local.get(k))[k];
    r.notes[0] = { ...n, folder: "Coast", title: "Bands on the shore" };
    await chrome.storage.local.set({ [k]: r });
  }, [KEY, first]);
  await pause(400);
  const renamed = (await look()).notes.map((n) => n.title);
  await dbl("#lead", "cupful");
  await ask("which?");
  await pause(700);
  const now = (await stored()).notes;
  ok(renamed.includes("Bands on the shore") && now.length === 2 && now[0].folder === "Coast" && now[0].title === "Bands on the shore", "changed on your notes page while the page is open: it follows, and keeps the change", { renamed, now: now.map((n) => [n.title, n.folder]) });
  // two tabs save at the same moment: the second one's save doesn't have the first one's note yet
  await dbl("#second", "anemones");
  await ask("and now?");
  await pause(260);
  await sw.evaluate(async ([k, old]) => {
    const r = (await chrome.storage.local.get(k))[k];
    await chrome.storage.local.set({ [k]: { ...r, updated: r.updated + 1, notes: old } });
  }, [KEY, now]);
  await pause(900);
  const kept = (await stored()).notes.length;
  ok(kept === 3 && (await look()).notes.length === 3, "two tabs saving at the same moment: neither undoes the other", { kept, here: (await look()).notes.length });
}

// ---------- "Show in page" on your notes page ----------
{
  await clearAll();
  await dbl("#life1", "clamps");
  await ask("how hard?");
  await dbl("#lead", "cupful");
  await ask("why?");
  await S(".card", { hasText: "Some pools hold" }).first().waitFor();
  await page.reload();
  await page.waitForFunction(() => document.querySelector("margin-page")?.shadowRoot.querySelectorAll(".card.folded").length === 2, null, { timeout: 8000 });
  await page.evaluate(() => scrollTo(0, 0));
  const book = await ctx.newPage();
  await book.goto(`chrome-extension://${sw.url().split("/")[2]}/src/notebook.html`);
  const show = () => book.locator(".note", { hasText: "how hard?" }).getByRole("button", { name: "Show in page" }).click();
  await book.locator(".note", { hasText: "how hard?" }).waitFor();
  // where you are on a page: is that note open, and its line in view?
  const seen = (p) =>
    p.evaluate(() => {
      const r = document.querySelector("#life1").getBoundingClientRect();
      const open = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card:not(.folded)")].map((c) => ({ q: c.querySelector(".quote").textContent.slice(0, 40), top: c.getBoundingClientRect().top }));
      return { line: Math.round(r.top), h: innerHeight, open, front: document.visibilityState };
    });
  const right = (v) => v.line > 60 && v.line < v.h * 0.6 && v.open.length === 1 && v.open[0].top > 0 && v.open[0].top < v.h - 80;
  const tabs = ctx.pages().length;
  await show();
  await pause(900);
  const inTab = await seen(page);
  ok(right(inTab) && ctx.pages().length === tabs, "Show in page: the tab that has the page open goes to that line, its note open beside it", { inTab, tabs: [tabs, ctx.pages().length] });
  await page.goto("https://wiki.example/wiki/Elsewhere").catch(() => {});
  await book.bringToFront();
  const [there] = await Promise.all([ctx.waitForEvent("page"), show()]);
  await there.waitForFunction(() => document.querySelector("margin-page")?.shadowRoot.querySelector(".card:not(.folded)"), null, { timeout: 8000 }).catch(() => {});
  await there.waitForTimeout(500);
  const inNew = await seen(there);
  ok(right(inNew), "...not open anywhere: a new tab does", inNew);
  await there.close();
  await book.close();
}

// ---------- a page with formulas: the assistant gets each of them, once ----------
{
  await page.goto("https://wiki.example/wiki/Pool_maths");
  await pause(700);
  await dbl("#end", "summer");
  await ask("why?");
  const whole = (/<the_page>\n([^]*?)\n<\/the_page>/.exec(bodies.at(-1)) || [])[1] || "";
  ok(whole.includes("stays away.\n$E={\\frac {V}{2t}}$\n") && whole.includes("Here $V$ is the water in it, and $t$ the hours"), "a page whose formulas are pictures (Wikipedia): they're in what the assistant reads, in their place", whole);
  ok(whole.includes("The salt left is $S_0 = m/V$, and after a day:") && whole.includes("$S = \\frac{m}{V - Et}$") && !/S0|m\/V\s*S|V−Et/.test(whole) && whole.endsWith("⟦So the last pools of summer hold $S_9$⟧"), "...typeset ones too, once each, not in bits, also in the line you ask about", whole);
  ok(whole.includes("Loose words\non two lines with $q$ in them\nfirst $r$\nsecond\n") && whole.includes("Above the cliff the rate r is low. Call $S_9$ the last.") && /rate\s+\$k_r\$/.test(whole) && whole.includes("$a=1$\n$b=2$\n$c=3$\n") && whole.includes("def pool(n):\n    return n") && whole.includes("With $z$ litres.\n\n$d = 4m$\n"), "...and the rest of the page stays as it was, line by line", whole);
  // the same formula twice: the one you asked about is marked
  const f = await page.locator("#alone .katex-html").boundingBox();
  await page.mouse.move(f.x + 4, f.y + f.height / 2);
  await page.mouse.dblclick(f.x + 6, f.y + f.height / 2);
  await pause(140);
  await ask("what is it?");
  const alone = (/<the_page>\n([^]*?)\n<\/the_page>/.exec(bodies.at(-1)) || [])[1] || "";
  ok(alone.includes("lives in them.\n\n⟦$S_9$⟧\n\nSo the last") && alone.split("⟦").length === 2, "...and a formula on a line of its own is marked where you asked", alone.slice(-300));
}

// ---------- each word in a box of its own ----------
{
  await page.goto("https://wiki.example/wiki/Read_along");
  await pause(700);
  const picks = async (sel, word) => {
    await dbl(sel, word);
    const q = (await look()).notes.find((n) => n.asking)?.quote;
    await page.keyboard.press("Escape");
    await pause(200);
    return q;
  };
  const all = SAID.join(" ");
  const row = await picks("#row", "holds");
  ok(row === all, "each word in a box of its own (a transcript that's read aloud): you get the line, not one word", row);
  const title = await page.locator("#moves span").nth(1).boundingBox();
  await page.mouse.dblclick(title.x + 6, title.y + title.height / 2);
  await pause(140);
  const moves = (await look()).notes.find((n) => n.asking)?.quote;
  await page.keyboard.press("Escape");
  await pause(200);
  ok(moves === "Why beams bend down", "...a title with a box for every letter too", moves);
  const fact = await picks("#facts", "tip");
  ok(fact === "Load at the tip", "...but things side by side stay apart", fact);
  await dbl("#near", "eight");
  const glued = (await look()).notes.find((n) => n.asking)?.quote;
  await ask("why eight?");
  ok(glued === NEAR.join(" ") && bodies.at(-1).includes(`⟦${glued}⟧`), "...with only a gap between them: its words don't run together, also not in what the assistant reads", { glued, sent: (bodies.at(-1).match(/⟦[^⟧]*⟧/) || [])[0] });
  await page.reload();
  await pause(1500);
  const back = (await look()).notes;
  const line = await page.locator("#near").boundingBox();
  ok(back.length === 1 && back[0].shown && back[0].top < line.y + line.height && back[0].bottom > line.y, "...and after a reload the note is back beside it", { back, line });
}

// ---------- buttons at the end of a line, and a site that lets nobody select its text ----------
{
  const pick = async (sel, word) => {
    await dbl(sel, word);
    const q = (await look()).notes.find((n) => n.asking)?.quote || "";
    await page.keyboard.press("Escape");
    await pause(200);
    return q;
  };
  const got = [await pick("#copy", "bends"), await pick("#more", "wall"), await pick("#term", "call")];
  ok(got.join("|") === "Why it bends|The wall holds one end of it.|All of this is what we call a cantilever", "a button after a line isn't part of it; one that's a word of the sentence is", got);
  const locked = await pick("#locked", "select");
  ok(locked === "Nobody may select this text here, but you can still ask about it.", "a site that lets nobody select its text: a double-click still asks about the line", locked);
  // (the same, done by a script: song texts, some newspapers)
  for (const how of ["mousedown", "selectstart"]) {
    await page.evaluate((how) => ((window.__stop = (e) => e.preventDefault()), document.addEventListener(how, window.__stop), document.querySelector("#locked").parentElement.style.removeProperty("user-select")), how);
    const got = [await pick("#locked", "select"), await pick("#label", "Zoom"), await pick("#drag", "card")];
    await page.evaluate((how) => (document.removeEventListener(how, window.__stop), (document.querySelector("#locked").parentElement.style.userSelect = "none")), how);
    ok(got[0] === locked && !got[1] && !got[2], `...also when a script stops it (${how}): the line, not a label or a card you drag`, got);
  }
  const apps = [await pick("#label", "Zoom"), await pick("#drag", "card")];
  ok(!apps.join(""), "...but not on a label, or on something you drag", apps);
}

// ---------- a tip in a box: its note lines up with the others ----------
{
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("https://wiki.example/wiki/Tips");
  await pause(700);
  for (const [sel, word] of [["#t1", "cupful"], ["#t2", "tide"]]) await dbl(sel, word, false), await ask("why?");
  const at = (await look()).notes.map((n) => n.left);
  ok(at.length === 2 && near(at[0], at[1], 1), "a tip in a box: its note lines up with the note above", at);
}

// ---------- two columns: a note from before never hides the line you ask about now ----------
{
  await page.setViewportSize({ width: 1180, height: 800 });
  await page.goto("https://wiki.example/wiki/Columns");
  await pause(700);
  const hidden = () =>
    page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelector("#c3"));
      const rows = [...r.getClientRects()];
      const cards = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].filter((c) => getComputedStyle(c).visibility === "visible").map((c) => c.getBoundingClientRect());
      return cards.filter((c) => rows.some((q) => Math.min(c.right, q.right) - Math.max(c.left, q.left) > 6 && Math.min(c.bottom, q.bottom) - Math.max(c.top, q.top) > 4)).length;
    });
  const dots = () => page.evaluate(() => document.querySelector("margin-page").shadowRoot.querySelectorAll(".dot").length);
  await dbl("#c1", "Barnacles", false), await ask("one?");
  await dbl("#c2", "Limpets", false), await ask("two?");
  await dbl("#c3", "Gulls", false), await pause(400);
  const typing = await hidden();
  await ask("three?");
  const reading = [await hidden(), await dots(), (await look()).notes.filter((n) => n.shown).length];
  ok(typing === 0 && reading.join() === "0,1,2", "two columns: a note from before doesn't hide the line you ask about, it waits as a dot", [typing, reading]);
  await page.evaluate(() => document.querySelector("margin-page").shadowRoot.querySelector(".dot")?.click());
  await pause(500);
  const back = (await look()).notes.map((n) => n.shown);
  ok(back.join() === "true,true,true" && !(await dots()), "...and one click on the dot brings it back", back);
}

// ---------- a small window full of text: the page scrolls along with the note, your line stays in sight ----------
{
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto("https://wiki.example/wiki/Edge_to_edge");
  await pause(700);
  const put = async (sel, y) => (await page.evaluate(([sel, y]) => scrollBy({ top: document.querySelector(sel).getBoundingClientRect().top - y, behavior: "instant" }), [sel, y]), await pause(250));
  const see = async (sel) => {
    const n = (await look()).notes.find((n) => n.shown && !n.tight && n.quote.startsWith(sel)) || {};
    const l = await page.locator(`#e${/\d+/.exec(sel)[0]}`).boundingBox();
    return { note: [n.top, n.bottom].map(Math.round), line: [l.y, l.y + l.height].map(Math.round), up: n.bottom < l.y };
  };
  const whole = (v) => v.note[0] >= 60 && v.note[1] <= 600 && v.line[0] >= 60 && v.line[1] <= 600;
  const got = [];
  for (const [n, y] of [[6, 180], [9, 300], [12, 420], [15, 530]]) {
    await put(`#e${n}`, y);
    await dbl(`#e${n}`, "overhang", false);
    const asking = await see(`Pool ${n} `);
    await ask("LONG?");
    await pause(500);
    got.push({ asking, then: await see(`Pool ${n} `) });
  }
  ok(got.every((g) => whole(g.then)), "a small window full of text: the long answer is in sight, with its line, wherever that was", got);
  ok(got.every((g) => g.asking.up === g.then.up), "...on the side where you asked", got);
  await put("#e18", 180);
  await dbl("#e18", "overhang", false);
  await page.keyboard.type("LONG?");
  await page.keyboard.press("Enter");
  await pause(60);
  await page.mouse.move(700, 560);
  await page.mouse.wheel(0, -40);
  await pause(120);
  const y0 = await page.evaluate(() => scrollY);
  await answered();
  await pause(900);
  const y1 = await page.evaluate(() => scrollY);
  ok(near(y0, y1, 1), "...and once you scroll yourself, the page stays where you put it", [y0, y1]);
  // the same text in a box that scrolls, close to its end: it can't go any further
  await page.goto("https://wiki.example/wiki/Edge_to_edge?box");
  await pause(700);
  await page.evaluate(() => {
    const m = document.querySelector("main");
    m.style.cssText = "height: 540px; box-sizing: border-box; overflow: auto";
    m.scrollTop = 1e6;
  });
  await pause(300);
  await dbl("#e20", "overhang", false);
  await ask("LONG?");
  await pause(500);
  const end = await see("Pool 20 ");
  ok(whole(end), "...also near the end of a box that scrolls", end);
  await page.setViewportSize({ width: 1440, height: 900 });
}

// ---------- a PDF: Margin's own viewer opens (e2e-pdf checks the rest); it can't summarise yet ----------
{
  await page.goto("https://wiki.example/tides.pdf").catch(() => {});
  await page.waitForFunction(() => document.contentType === "application/pdf" && !!document.querySelector("margin-pdf-button"), null, { timeout: 8000 });
  const before = bodies.length;
  await sw.evaluate(async () => intoTab((await chrome.tabs.query({ url: "https://wiki.example/*" }))[0].id, 0, { type: "page-summary" }));
  await page.waitForURL(/src\/pdf\.html/, { timeout: 8000 }).catch(() => {});
  const says = await S(".toast").innerText({ timeout: 10000 }).catch(() => "");
  ok(/can't summarise PDFs yet/.test(says) && bodies.length === before && !(await S(".card").count()), "Summarise on a PDF: Margin's viewer says it can't yet (no question about an empty page)", { says, asked: bodies.length - before });
  await pause(400);
  const msg = await S(".toast").boundingBox();
  ok(msg && near(msg.x + msg.width / 2, 720, 1), "...in the middle of the window, at the bottom", msg);
}

// ---------- the page's author changed a word in your line ----------
{
  const page0 = (lines) => `<!doctype html><title>Edited</title><style>body{font:17px/1.6 Georgia,serif;margin:0}main{width:640px;margin:40px 0 900px 180px}</style><main><h1>Edited</h1>${lines.map((l, i) => `<p id="l${i}">${l}</p>`).join("")}</main>`;
  const LINES = [
    "Limpets cling to the rock with a strong foot when the waves come in.",
    "Mussels close their shells to keep water inside. Barnacles do the same with small plates.",
    "Press the red button for 2 seconds to start the pump.",
    "Press the red button for 9 seconds to stop the pump.",
    "The highest tides of the year come close to the equinox in March and September, when the sun is over the equator.",
  ];
  await clearAll();
  edited = page0(LINES);
  await page.goto("https://wiki.example/wiki/Edited");
  await pause(700);
  for (const [i, w] of [[0, "cling"], [2, "button"], [4, "highest"]]) await dbl(`#l${i}`, w), await ask("why?");
  await pause(600);
  edited = page0([
    "Limpets hold to the rock with a strong foot when the waves come in.",
    "Mussels close their shells to keep water inside. Most barnacles do the same with small plates.",
    LINES[3], // (its line is gone, only the one like it is left)
    "Something new about the shore.",
    "Highest of all are the tides that come close to the equinox in March and September, when the sun is over the equator.",
  ]);
  await page.goto("https://wiki.example/wiki/Edited");
  await pause(1500);
  const lit = await page.evaluate(() => [...CSS.highlights.values()].flatMap((h) => [...h].map((q) => q.toString())));
  const has = (t) => lit.some((x) => x.replace(/\s+/g, " ").trim() === t);
  ok(has("Limpets hold to the rock with a strong foot when the waves come in."), "a page's author changed a word in your line: the note is still beside it", lit);
  ok(has("Highest of all are the tides that come close to the equinox in March and September, when the sun is over the equator."), "...or its start was written anew", lit);
  ok(!lit.some((x) => /9 seconds/.test(x)), "...but a line with another number is another line", lit);
  await clearAll();
}

// ---------- the same line again, with a question half-typed ----------
{
  await clearAll();
  const boxes = () => page.evaluate(() => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card.asking textarea")].map((t) => t.value));
  await dbl("p", "pocket");
  await page.keyboard.type("why is");
  await page.mouse.click(5, 300);
  await dbl("p", "pocket");
  await page.keyboard.type(" that");
  const same = await boxes();
  ok(same.length === 1 && same[0] === "why is that", "double-click a line again: the question you were writing is back, ready to go on", same);
  await dbl("p + p", "highest");
  await page.keyboard.type("and here");
  const other = await boxes();
  ok(other.length === 2 && other.includes("why is that") && other.includes("and here"), "...and another line gets its own box, beside it", other);
  await clearAll();
}

// ---------- a huge page, and thirty notes whose lines are gone from it ----------
// Looking for lines that say nearly the same doesn't hold the page up. (Compared with short ones, which aren't looked for that way.)
{
  await clearAll();
  const words = "tide pool shore rock water wave salt crab limpet mussel weed storm sand moon pull high low zone spray band".split(" ");
  let seed = 5;
  const some = (n) => Array.from({ length: n }, () => words[(seed = (seed * 48271) % 2147483647) % words.length]).join(" ") + ".";
  edited = `<!doctype html><title>Huge</title><main>${Array.from({ length: 4000 }, () => `<p>${some(14)} ${some(14)} ${some(14)}</p>`).join("")}</main>`;
  await page.goto("https://wiki.example/wiki/Edited");
  await pause(1500);
  await dbl("p", "e");
  await ask("why?");
  await pause(600);
  const busiest = async (length) => {
    await sw.evaluate(async (quotes) => {
      const all = await chrome.storage.local.get(null);
      const k = Object.keys(all).find((k) => /^margin-web:/.test(k) && /Edited/.test(k));
      const n = all[k].notes[0];
      await chrome.storage.local.set({ [k]: { ...all[k], notes: quotes.map((quote, i) => ({ ...n, id: `x${i}`, quote, before: "" })) } });
    }, Array.from({ length: 30 }, () => (length < 3 ? `${some(length).slice(0, 14)} qz` : some(length))));
    await page.goto("https://wiki.example/wiki/Edited");
    await page.waitForFunction(() => document.querySelector("margin-page")?.shadowRoot.querySelectorAll(".card").length >= 30, null, { timeout: 8000 });
    return page.evaluate(
      () =>
        new Promise((done) => {
          const long = [0];
          new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(e.duration))).observe({ type: "longtask" });
          setTimeout(() => done(Math.round(Math.max(...long))), 3200);
        })
    );
  };
  const easy = await busiest(2);
  const lost = await busiest(14);
  ok(lost < Math.max(easy, 60) * 2 + 60, `thirty lost notes on a huge page don't hold it up (${lost} ms at most, ${easy} with easy ones)`);
  await clearAll();
}

// ---------- beside a fact box, in a small window ----------
// The note lies over the fact box, there's nowhere else. It never lies over the words of its own paragraph.
for (const width of [800, 1000]) {
  await page.setViewportSize({ width, height: 800 });
  await open();
  await dbl("#lead ~ p", "highest");
  const { over, w } = await page.evaluate(() => {
    const c = document.querySelector("margin-page").shadowRoot.querySelector(".card.asking").getBoundingClientRect();
    const r = document.createRange();
    r.selectNodeContents([...document.querySelectorAll("#lead ~ p")][0]);
    return { over: [...r.getClientRects()].filter((q) => q.right > c.left + 1 && q.left < c.right && q.bottom > c.top && q.top < c.bottom).length, w: c.width };
  });
  ok(!over && w >= 260, `${width} px wide, beside a fact box: the note leaves the words of its paragraph free`, { over, w });
  await page.keyboard.press("Escape");
}
{
  await dbl("#lead ~ p", "near");
  const chips = await S(".card.asking .more button").allInnerTexts();
  ok(chips.length > 1 && !chips.some((c) => /near/.test(c)), "an everyday word isn't offered as one to explain", chips);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
}

await ctx.close();
server.close();
plain.close();
console.log(process.exitCode ? "\nSOME CHECKS FAILED" : "\nALL PASS");
