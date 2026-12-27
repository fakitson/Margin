// Margin keeps out of the site's way (mocked, offline), in a chat and on a website: notes go under its header,
// its message box and whatever it opens (a dialog, a menu, a drawer), and come back after. When the chat changes
// its shape (the sidebar closes, a panel opens beside it), everything of Margin's moves along in the same frame.
// Run: node test/e2e-panels.mjs (only one half of it: --only=chat or --only=web)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.join(here, ".."); // MARGIN_EXT: test another build of the extension
// (a copy of Margin with "every website" already allowed: a test can't click the browser's own prompt)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-panels-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

let bad = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 900) : ""}`);
  if (!cond) bad++;
};

// ---------- claude.ai and a website, both from this computer ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-panels-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const read = (f) => fs.readFileSync(path.join(here, f), "utf8");
// What a site opens: a dialog over a shade, a menu, a drawer that slides in, a bar at the foot
const OPENS = `
  .shade { position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 50; display: grid; place-items: center; animation: in .2s; }
  .shade > div { background: #fff; border-radius: 14px; width: 700px; height: 420px; }
  .menu { position: fixed; z-index: 40; background: #fff; border: 1px solid #ddd; border-radius: 12px; width: 240px; height: 200px; }
  .drawer { position: fixed; right: 0; top: 0; bottom: 0; width: 440px; background: #f6f8fa; border-left: 1px solid #ccc; z-index: 45; transform: translateX(100%); transition: transform .25s ease; }
  .drawer.open { transform: none; }
  .cookies { position: fixed; left: 0; right: 0; bottom: 0; height: 180px; background: #222; z-index: 500; }
  @keyframes in { from { opacity: 0; } }`;
// The chat: its sidebar can close, and a panel can open beside it. As on the real sites its header and its message
// box can also stay on screen, with the text running under them (`over`). `one`: all of it in one layer.
const CHAT_CSS = `${OPENS}
  .side { transition: width .28s ease, padding .28s ease; overflow: hidden; white-space: nowrap; }
  .side.shut { width: 0; padding-left: 0; padding-right: 0; border: 0; }
  .beside { width: 0; transition: width .28s ease; overflow: hidden; background: #fff; }
  .beside.open { width: 480px; }`;
const OVER = `
  .scroll { position: relative; }
  .hd { position: sticky; top: 0; z-index: 10; height: 48px; background: #fff; border-bottom: 1px solid #ddd; display: flex; align-items: center; justify-content: flex-end; padding: 0 16px; }
  .composer { position: sticky; bottom: 0; z-index: 5; }
  .col { padding-top: 700px !important; padding-bottom: 900px !important; }`;
let kind = ""; // of the page that's asked for next
function chatPage() {
  let html = read("mock-claude.html").replace("</style>", `${CHAT_CSS}${kind === "over" ? OVER : ""}${kind === "one" ? ".app { isolation: isolate; }" : ""}</style>`);
  html = html.replace(/\n<\/div>\n<script>/, '\n  <div class="beside"></div>\n</div>\n<script>');
  if (kind === "over") {
    const box = html.match(/ {4}<div class="composer">.*\n/)[0];
    html = html.replace(box, "").replace('<div class="scroll">\n', '<div class="scroll">\n<div class="hd"><button id="share">Share</button></div>\n').replace(/( {6}<\/div>\n)( {4}<\/div>\n {2}<\/div>)/, `$1${box}$2`);
  }
  return html;
}
const PAGE_CSS = `${OPENS}
  body { padding-top: 60px; }
  .top { position: fixed; top: 0; left: 0; right: 0; height: 60px; background: #fff; border-bottom: 1px solid #ccc; z-index: 30; }
  .top button { position: absolute; right: 24px; top: 18px; }
  .top .drop { position: absolute; right: 24px; top: 56px; width: 320px; height: 420px; background: #fff; border: 1px solid #ccc; display: none; }
  .top.open .drop { display: block; }`;
function webPage() {
  let html = read("mock-wiki.html").replace("</style>", `${PAGE_CSS}</style>`);
  if (kind === "box") html = html.replace(/<main/, '<div id="pane" style="height: 640px; overflow: auto"><div class="own" style="position: sticky; top: 0; height: 44px; background: #fff; border-bottom: 1px solid #ccc; z-index: 5"></div><main').replace("</main>", "</main></div>");
  const top = '<div class="top"><button id="menu" onclick="this.parentElement.classList.toggle(\'open\')">Menu</button><div class="drop"></div></div><div class="drawer"></div>';
  return kind === "one" ? html.replace(/<body([^>]*)>/, `<body$1><div id="app" style="isolation: isolate">${top}`).replace("</body>", "</div></body>") : html.replace(/<body([^>]*)>/, `<body$1>${top}`);
}
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  const send = (type, body) => (res.writeHead(200, { "content-type": type }), res.end(body));
  const json = (obj) => send("application/json", JSON.stringify(obj));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (!(req.headers.host || "").startsWith("claude.ai")) return send("text/html; charset=utf-8", webPage());
    if (p.startsWith("/__mock/")) return send(p.endsWith(".css") ? "text/css" : "text/javascript", fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name, is_temporary: true });
    if (!p.endsWith("/completion")) return p.startsWith("/api/") ? json({}) : send("text/html; charset=utf-8", chatPage());
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end([event("message_start", { message: { uuid: `a-${Date.now()}`, model: "claude-haiku-5-5" } }), event("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Because the wall holds the beam there.\n\nNote title: The wall" } }), event("message_stop", {})].join(""));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-panels-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1640, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP * ~NOTFOUND`],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, summaryChip: false }));
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
for (let i = 0; i < 40 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await new Promise((r) => setTimeout(r, 100));

const page = await ctx.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const frames = (n) => page.evaluate(async (n) => { for (; n; n--) await new Promise((r) => requestAnimationFrame(r)); }, n); // prettier-ignore
let host = "margin-notes"; // (on a website: margin-page)
let CARD = ".card[data-id]"; // (there: .card)
const S = (sel, o) => page.locator(host).locator(sel, o);

// Whose is it that you see (and press) in the middle of each note, and at Margin's own button?
const seen = () =>
  page.evaluate(([host, CARD]) => {
    const el = document.querySelector(host);
    const at = (e) => {
      const b = e.getBoundingClientRect();
      const [x, y] = [(b.left + b.right) / 2, (Math.max(b.top, 0) + Math.min(b.bottom, innerHeight)) / 2];
      const h = document.elementFromPoint(x, y);
      const gone = [e, el.shadowRoot.querySelector(".root")].some((n) => +getComputedStyle(n).opacity < 0.05);
      return h === el ? "margin" : `${h ? h.className || h.id || h.localName : "none"}${gone ? " (away)" : ""}`;
    };
    const pill = el.shadowRoot.querySelector(".mb-power");
    return [...[...el.shadowRoot.querySelectorAll(CARD)].map(at), ...(pill ? [at(pill)] : [])].join(", ");
  }, [host, CARD]);
const all = (what, n) => Array(n).fill(what).join(", ");
// ...once it's that, or after a while (where all is in one layer Margin fades, and a dialog that comes by itself is only noticed at the next look)
const soon = async (want, ms = 1600) => {
  let now;
  for (const t0 = Date.now(); (now = await seen()) !== want && Date.now() - t0 < ms; ) await wait(50);
  return now;
};
const put = (html, into = "body") => page.evaluate(([h, into]) => (document.querySelector(into) || document.body).insertAdjacentHTML("beforeend", `<div id="portal">${h}</div>`), [html, into]);
const take = () => page.evaluate(() => document.getElementById("portal").remove());

const only = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7);

// ---------- in a chat ----------
if (only !== "web") {
  const CHAT = "44444444-2222-4333-8444-555555555555";
  const KEY = `margin:claude:${CHAT}`;
  const LINES = ["Setup", "For small deflections", "4. Boundary conditions"];
  await page.goto(`https://claude.ai/chat/${CHAT}`);
  await page.waitForSelector(".font-claude-response .katex");
  const lines = await page.evaluate((starts) => starts.map((s) => [...document.querySelectorAll(".font-claude-response > *")].map((e) => e.innerText.replace(/\s+/g, " ").trim()).find((t) => t.startsWith(s))), LINES);
  const SHORT = "It's the **sign convention**: hogging moments count as negative here.";
  const noteOf = (i, more = {}) => ({ id: `p${i}`, msgIndex: 0, lineText: lines[i], quote: lines[i], title: `Question ${i + 1}?`, turns: [{ q: `Question ${i + 1}?`, a: SHORT }], state: "open", mode: "dock", color: null, createdAt: 1 + i, ...more });
  async function chat(notes, { size = [1640, 900], as = "" } = {}) {
    host = "margin-notes";
    kind = as;
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.goto("about:blank");
    await sw.evaluate(([k, notes]) => chrome.storage.local.set({ [k]: { sideConvId: null, chatTitle: "Beam", notes, updated: Date.now() } }), [KEY, notes]);
    await page.goto(`https://claude.ai/chat/${CHAT}`);
    await page.waitForFunction((n) => document.querySelector("margin-notes")?.shadowRoot.querySelectorAll(".card[data-id]").length === n, notes.length);
    await wait(700);
  }
  const rowOf = (i) => page.evaluate((s) => { const b = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)).getBoundingClientRect(); return { left: b.left, top: b.top, bottom: b.bottom }; }, LINES[i]); // prettier-ignore
  // The chat changes its shape: where the notes are beside their lines, and how far anything reaches over what comes in, frame by frame
  const reshape = (sel, cls, on) =>
    page.evaluate(
      async ([sel, cls, on, start]) => {
        const r = document.querySelector("margin-notes").shadowRoot;
        const line = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(start));
        const card = r.querySelector('.card[data-id="p1"]');
        const panel = document.querySelector(".beside");
        const box = (e) => e.getBoundingClientRect();
        const look = () => ({
          dx: Math.round(box(card).left - box(line).left),
          line: Math.round(box(line).left),
          over: Math.round(Math.max(...[...r.querySelectorAll(".card[data-id]")].map((c) => box(c).right)) - box(panel).left),
          pill: Math.round(box(r.querySelector(".mb-row")).right - box(panel).left),
        });
        const list = [look()];
        // (what a frame shows: asked in that very frame, once everything in it has its place. A size that changes in
        // each of them tells us, right after Margin has heard of it.)
        const tick = document.body.appendChild(Object.assign(document.createElement("i"), { style: "position: fixed; left: 0; top: 0; height: 1px; width: 1px" }));
        const each = new ResizeObserver(() => list.push(look()));
        each.observe(tick);
        document.querySelector(sel).classList.toggle(cls, on);
        const t0 = performance.now();
        while (performance.now() - t0 < 700) {
          await new Promise((q) => requestAnimationFrame(q));
          tick.style.width = `${1 + (list.length % 2)}px`;
        }
        each.disconnect();
        tick.remove();
        return { list, moved: Math.abs(list[0].line - list[list.length - 1].line), frames: new Set(list.map((l) => l.line)).size };
      },
      [sel, cls, on, LINES[1]]
    );

  await chat([0, 1, 2].map((i) => noteOf(i)));
  for (const [on, what] of [[true, "closes"], [false, "opens"]]) {
    const { list, moved, frames: n } = await reshape(".side", "shut", on);
    const off = list.map((l) => Math.abs(l.dx - list[0].dx));
    ok(moved > 90 && n > 6 && Math.max(...off) <= 2, `chat: its sidebar ${what}, and the notes stay beside their lines in every frame (${n} of them, never more than ${Math.max(...off)} px off)`, list.map((l) => [l.line, l.dx]));
  }
  for (const [on, what] of [[true, "opens"], [false, "closes"]]) {
    const { list } = await reshape(".beside", "open", on);
    ok(Math.max(...list.map((l) => l.over)) <= 1, `chat: a panel ${what} beside it, and no note ever lies over that (${Math.max(...list.map((l) => l.over))} px)`, list.map((l) => l.over));
    ok(Math.max(...list.map((l) => l.pill)) <= 10, `chat: ...nor does Margin's own button: it keeps to the chat's corner (${Math.max(...list.map((l) => l.pill))} px)`, list.map((l) => l.pill));
    if (on) ok(list[list.length - 1].pill <= -14, "chat: ...with the usual space around it", list[list.length - 1]);
  }
  {
    // (a pinned note stays where you put it, and so does the button once you've dragged it)
    await chat([noteOf(0, { mode: "pin", scr: { x: 1180, y: 300 }, w: 300 }), noteOf(1)]);
    const at = () => S('.card[data-id="p0"]').boundingBox();
    const a = await at();
    await reshape(".side", "shut", true);
    const b = await at();
    ok(Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1, "chat: a pinned note stays where you put it", [a, b]);
  }

  {
    // (a small window, half a screen, or a page made bigger: Margin's own button lies on the note)
    await chat([0, 1, 2].map((i) => noteOf(i)), { size: [720, 450], as: "over" });
    const at = (sel) =>
      page.evaluate((sel) => {
        const r = document.querySelector("margin-notes").shadowRoot;
        const e = sel === ".mb-pill" ? r.querySelector(sel) : r.querySelector(`.card[data-id="p1"] ${sel}`);
        const b = e.getBoundingClientRect();
        const hit = r.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
        return { free: !!hit && e.contains(hit), seen: +getComputedStyle(r.querySelector(".mb-row")).opacity };
      }, sel);
    await page.evaluate(() => {
      const r = document.querySelector("margin-notes").shadowRoot;
      const [f, row] = [r.querySelector('.card[data-id="p1"] .field'), r.querySelector(".mb-row")].map((e) => e.getBoundingClientRect());
      document.querySelector(".scroll").scrollTop += (f.top + f.bottom) / 2 - (row.top + row.bottom) / 2;
    });
    await wait(500);
    const there = await at(".mb-pill");
    const f = await S('.card[data-id="p1"] .field').boundingBox();
    await page.mouse.click(f.x + 30, f.y + f.height / 2);
    await page.keyboard.type("why not the other way?");
    await wait(400);
    const go = await at(".go");
    ok(there.free && go.free && go.seen === 0, "small window: you write in a note Margin's button lies on, and it makes way: the arrow that sends is free", { there, go });
    await page.evaluate(() => document.querySelector("margin-notes").shadowRoot.activeElement.blur());
    await wait(1200);
    const back = await at(".mb-pill");
    ok(back.free && back.seen > 0.3, "...and it's back when you're done", back);
  }

  {
    // (a note you pinned lies where the next answer comes: what you just asked is in front)
    await chat([noteOf(0, { mode: "pin", scr: { x: 1240, y: 60 }, w: 340, turns: [{ q: "Question 1?", a: SHORT.repeat(5) }] })]);
    const l = await page.evaluate((s) => { const b = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)).getBoundingClientRect(); return { x: b.left + 40, y: b.top + 10 }; }, LINES[0]); // prettier-ignore
    await page.mouse.dblclick(l.x, l.y);
    await S(".composer textarea").waitFor();
    await page.keyboard.type("Which support?");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => { const c = document.querySelector("margin-notes").shadowRoot.querySelector('.card[data-id]:not([data-id="p0"])'); return c && !c.matches(".busy") && c.querySelector(".a"); }); // prettier-ignore
    await wait(700);
    const over = await page.evaluate(() => {
      const r = document.querySelector("margin-notes").shadowRoot;
      const [pin, mine] = [r.querySelector('.card[data-id="p0"]'), r.querySelector('.card[data-id]:not([data-id="p0"])')];
      const [a, b] = [pin, mine].map((c) => c.getBoundingClientRect());
      const [x, y] = [(Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2, (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2];
      return { meet: Math.min(a.right, b.right) - Math.max(a.left, b.left) > 40 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 40, front: mine.contains(r.elementFromPoint(x, y)) };
    });
    ok(over.meet && over.front, "the answer to what you just asked is in front of a note you pinned there", over);
  }

  {
    // (you pinned it at the right, then put the window on half the screen)
    await chat([noteOf(0, { mode: "pin", scr: { x: 1240, y: 200 }, w: 340 }), noteOf(1)]);
    const pinned = () => S('.card[data-id="p0"]').evaluate((c) => { const b = c.getBoundingClientRect(); return [Math.round(b.left), innerWidth - Math.round(b.right)]; });
    const wide = await pinned();
    await page.setViewportSize({ width: 720, height: 900 });
    await wait(400);
    const half = await pinned();
    await page.setViewportSize({ width: 1640, height: 900 });
    await wait(400);
    const again = await pinned();
    ok(half[0] >= 0 && half[1] >= 0 && wide[0] === 1240 && again[0] === 1240, "a pinned note stays whole when the window gets narrow, and is where you put it when it's wide again", { wide, half, again });
  }

  {
    // (in a narrow window notes stand between the lines, and the chat makes room for them)
    await chat([noteOf(0), noteOf(1)], { size: [720, 900] });
    const room = () => page.evaluate(() => [...document.querySelectorAll("[data-margin-spacer]")].map((e) => Math.round(e.getBoundingClientRect().height)));
    let screen = [];
    for (let i = 0; i < 40 && !(screen.length === 2 && screen.every((h) => h > 30)); i++) await wait(100), (screen = await room());
    await wait(400); // (all of its room)
    screen = await room();
    await page.emulateMedia({ media: "print" });
    const paper = await room();
    const notes = await S(".root").evaluate((e) => getComputedStyle(e).display);
    await page.emulateMedia({ media: "screen" });
    await wait(300);
    const after = await room();
    ok(screen.length === 2 && screen.every((h) => h > 30) && paper.every((h) => h === 0) && notes === "none" && String(after) === String(screen), "printing a chat: no notes on paper, and no empty gaps where they stood", { screen, paper, notes, after });
  }

  for (const [size, dir] of [[[820, 700], "header"], [[820, 700], "message box"], [[1440, 760], "header"]]) {
    // You were writing a question, scrolled on, and double-click another line: your words are kept, and you see them
    await chat([], { size, as: "over" });
    const at = (n) => page.evaluate((s) => { const b = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)).getBoundingClientRect(); return { x: b.left + 40, y: b.top + 10 }; }, LINES[n]); // prettier-ignore
    const scroll = (d) => page.evaluate((d) => (document.querySelector(".scroll").scrollTop += d), d);
    await scroll((await at(1)).y - 330);
    await wait(400);
    const l = await at(1);
    await page.mouse.dblclick(l.x, l.y);
    await S(".composer textarea").waitFor();
    await page.keyboard.type("Why is");
    await wait(500);
    const field = () => page.evaluate(() => { const host = document.querySelector("margin-notes"); const f = host.shadowRoot.querySelector(".composer .field").getBoundingClientRect(); const x = (f.left + f.right) / 2; return { top: Math.round(f.top), bottom: Math.round(f.bottom), seen: [f.top + 3, f.bottom - 3].every((y) => document.elementFromPoint(x, y) === host) }; }); // prettier-ignore
    const f = await field();
    const foot = await page.evaluate(() => document.querySelector(".scroll .composer").getBoundingClientRect().top);
    await page.mouse.move(400, 300);
    await page.mouse.wheel(0, dir === "header" ? f.top - 8 : f.top - foot - 8);
    await wait(500);
    const gone = await field();
    const others = await page.evaluate(() => [...document.querySelectorAll(".font-claude-response > *")].map((e) => { const b = e.getBoundingClientRect(); return { x: b.left + 40, y: b.top + 10 }; }).filter((b) => b.y > 90 && b.y < 560)); // prettier-ignore
    const other = others.at(dir === "header" ? -1 : 0);
    await page.mouse.dblclick(other.x, other.y);
    await wait(900);
    await page.keyboard.type(" that?");
    const back = await field();
    const words = await S(".composer textarea").inputValue();
    ok(!gone.seen && back.seen && words === "Why is that?", `a question you were writing is hidden by the site's ${dir} (${size[0]} px wide): double-click another line, and you see it again`, { gone, back, words });
  }
  {
    // Half a screen: the notes are under their line. It has three already, and you ask one more thing about it
    const LONG = "The wall holds the beam there, so **nothing turns** and the slope is zero. ".repeat(4);
    await chat([0, 1, 2].map((k) => noteOf(1, { id: `u${k}`, turns: [{ q: `Question ${k + 1}?`, a: LONG }], createdAt: k + 1 })), { size: [820, 700], as: "over" });
    const lineAt = () => page.evaluate((s) => { const e = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)); const b = e.getBoundingClientRect(); return { x: b.left + 40, y: b.top + 10 }; }, LINES[1]); // prettier-ignore
    await page.evaluate((s) => { const e = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)); document.querySelector(".scroll").scrollTop += e.getBoundingClientRect().top - 160; }, LINES[1]); // prettier-ignore
    await wait(500);
    const l = await lineAt();
    await page.mouse.dblclick(l.x, l.y);
    await S(".composer textarea").waitFor();
    await wait(700);
    // (can it be read, all of it, and is its line there too?)
    const seenAll = (sel) => page.evaluate((sel) => {
      const host = document.querySelector("margin-notes");
      const c = [...host.shadowRoot.querySelectorAll(sel)].pop();
      const b = c.getBoundingClientRect();
      const free = [b.top + 12, b.bottom - 12].every((y) => { const x = b.left + 30; const i = document.elementFromPoint(x, y) === host && host.shadowRoot.elementFromPoint(x, y); return !!i && c.contains(i); }); // prettier-ignore
      return { free, top: Math.round(b.top), bottom: Math.round(b.bottom), high: [...host.shadowRoot.querySelectorAll(".card[data-id]")].map((e) => e.offsetHeight) };
    }, sel);
    const box = await seenAll(".composer");
    ok(box.free, "small window: one more question about a line with three notes: its box is in sight", box);
    await page.keyboard.type("And why not?");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => { const c = [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card[data-id]")]; return c.length === 4 && !c[3].matches(".busy") && c[3].querySelector(".a"); }).catch(() => {}); // prettier-ignore
    await wait(1200);
    const answer = await seenAll(".card[data-id]");
    const line = await lineAt();
    ok(answer.free && line.y > 48 && line.y < 700, "...and so is the answer, with its line", { answer, line });
    if (answer.high[1] < 60) {
      const t = await S('.card[data-id="u1"] .title').boundingBox();
      await page.mouse.click(t.x + 20, t.y + 8);
      await wait(900);
      const again = await seenAll('.card[data-id="u1"]');
      ok(again.free && again.high[1] > 100, "...an earlier one that shows only its title opens when you press it", again);
    } else ok(false, "...the earlier ones make room", answer);
  }

  for (const [as, into] of [["", "body"], ["one", ".app"]]) {
    const where = as ? "chat, all in one layer" : "chat";
    await chat([0, 1].map((i) => noteOf(i)), { as });
    ok((await seen()) === all("margin", 3), `${where}: at rest, the notes and Margin's button are there to press`, await seen());
    const under = all(as ? "shade (away)" : "shade", 3);
    await put('<div class="shade"><div></div></div>', into);
    await frames(3);
    const list = [as ? await soon(under) : await seen()];
    await wait(400);
    list.push(await seen());
    ok(list.every((s) => s === under), `${where}: the site opens a dialog, and Margin is ${as ? "gone while it's there" : "under it at once"}`, list);
    await take();
    await frames(3);
    const back = as ? await soon(all("margin", 3)) : await seen();
    ok(back === all("margin", 3), `${where}: ...and back when it's closed`, back);
  }
  {
    await chat([0, 1].map((i) => noteOf(i)));
    const b = await S('.card[data-id="p1"]').boundingBox();
    await put(`<div class="menu" style="left: ${b.x + 20}px; top: ${b.y - 20}px"></div>`);
    // (soon: half a second at most on a computer 20 times slower; how quick it is, the dialog above checks)
    ok((await soon("margin, menu, margin", 4000)) === "margin, menu, margin", "chat: a menu opens over a note: that one is under it, the others can still be pressed", await seen());
    await take();
    await wait(300);
    await put('<div class="drawer"></div>');
    await wait(100);
    await page.evaluate(() => document.addEventListener("keydown", (e) => e.key === "F9" && document.querySelector(".drawer").classList.toggle("open")));
    await page.keyboard.press("F9");
    ok((await soon(all("drawer open", 3), 4000)) === all("drawer open", 3), "chat: a drawer slides in over the notes: they're under it", await seen());
    await page.keyboard.press("F9");
    ok((await soon(all("margin", 3), 4000)) === all("margin", 3), "chat: ...and back when it's gone", await seen());
    await take();
  }

  // Its header and its message box lie over the text, which runs under them
  const scrollTo = async (i, y) => {
    await page.evaluate(([s, y]) => { const e = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)); document.querySelector(".scroll").scrollTop += e.getBoundingClientRect().top - y; }, [LINES[i], y]); // prettier-ignore
    await wait(500);
  };
  // How far Margin draws, from top to bottom, over the header and over the message box (0: not at all)
  const over = () =>
    page.evaluate(() => {
      const r = document.querySelector("margin-notes").shadowRoot;
      const [hd, box] = [".hd", ".composer"].map((s) => document.querySelector(s).getBoundingClientRect());
      const cut = (el) => {
        const [t, , b] = (getComputedStyle(el).clipPath.match(/inset\(([^)]*)\)/) || [0, "0"])[1].split(" ").map(parseFloat);
        return { top: t || 0, bottom: innerHeight - (b === undefined ? t || 0 : b || 0) };
      };
      const [notes, marks] = [cut(r.querySelector(".clip")), cut(r.querySelector("svg.wires"))];
      const into = (from, to) => Math.round(Math.max(0, Math.min(to, hd.bottom) - Math.max(from, hd.top)) + Math.max(0, Math.min(to, box.bottom) - Math.max(from, box.top)));
      const drawn = (b, c) => into(Math.max(b.top, c.top), Math.min(b.bottom, c.bottom));
      const rects = (sel, c) => [...r.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((b) => b.height).map((b) => drawn(b, c));
      return { notes: Math.max(0, ...rects(".card[data-id]", notes)), marks: Math.max(0, ...rects("svg.wires > *", { top: Math.max(notes.top, marks.top), bottom: Math.min(notes.bottom, marks.bottom) })) };
    });
  for (const [size, where] of [[[1640, 900], "wide"], [[820, 900], "narrow"]]) {
    await chat([0, 1, 2].map((i) => noteOf(i)), { size, as: "over" });
    for (const [i, y, what] of [[1, 34, "a line half under the header"], [1, 10, "a line all under the header"], [0, -60, "a note half under the header"]]) {
      await scrollTo(i, y);
      const o = await over();
      ok(!o.notes && !o.marks, `chat, ${where}: ${what}: nothing of Margin's lies over that`, o);
    }
    const share = await page.evaluate(() => { const b = document.getElementById("share").getBoundingClientRect(); const h = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return h && h.id; }); // prettier-ignore
    ok(share === "share", `chat, ${where}: ...and the header's own button can be pressed`, share);
    const foot = await page.evaluate(() => document.querySelector(".composer").getBoundingClientRect().top);
    for (const [y, what] of [[foot - 12, "a line half under the message box"], [foot - 70, "a line just above it"]]) {
      await scrollTo(1, y);
      const o = await over();
      ok(!o.notes && !o.marks, `chat, ${where}: ${what}: nothing of Margin's lies over the message box`, o);
    }
  }
  {
    // The question box about a line right under the header is all there, and so is the answer; also when the start
    // of a longer text is under it already
    for (const [y, what] of [[52, "the line right under the header"], [10, "a text that starts under the header"]]) {
      await chat([noteOf(2)], { as: "over" });
      if (y < 48) await page.evaluate((s) => [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(s)).append(" which holds as long as the beam is long compared with its height, and that is nearly always so.".repeat(4)), LINES[1]); // prettier-ignore
      await scrollTo(1, y);
      const b = await rowOf(1);
      await page.mouse.dblclick(b.left + 60, b.bottom - 12);
      await wait(400);
      const q = await S(".composer").boundingBox();
      ok(q && q.y >= 48, `chat: ask about ${what}: the question box isn't cut off (it starts at ${q && Math.round(q.y)}, the header ends at 48)`, [b, q]);
      await page.keyboard.type("Why?");
      await page.keyboard.press("Enter");
      await S(".card.focus .a").first().waitFor();
      await wait(900);
      const n = await S(".card.focus").boundingBox();
      ok(n && Math.abs(n.y - q.y) < 1.5, `chat: ...and the note is where the box was (${n && Math.round(n.y)})`, [q, n]);
    }
  }
}

// ---------- on a website ----------
if (only !== "chat") {
  const URL_ = "https://wiki.example/tide-pool";
  const quotes = [
    ["A tide pool is a pocket of seawater left behind on a rocky shore", "What is it?"],
    ["Dr. Ines Marsh mapped the first full set of zones", "Who was that?"],
  ];
  async function web(as = "", size = [1440, 900]) {
    host = "margin-page";
    CARD = ".card";
    kind = as;
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.goto("about:blank");
    await sw.evaluate(async () => chrome.storage.local.remove(Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("margin-web:"))));
    await page.goto(URL_);
    await page.waitForFunction(() => document.querySelector("margin-page"));
    await wait(500);
    for (const [text, q] of quotes) {
      const b = await page.evaluate((t) => { const p = [...document.querySelectorAll("main p")].find((e) => e.innerText.startsWith(t.slice(0, 18))); const r = p.getBoundingClientRect(); return { x: r.left + 90, y: r.top + 12 }; }, text); // prettier-ignore
      await page.mouse.dblclick(b.x, b.y);
      await S(".card.asking textarea").waitFor();
      await page.keyboard.type(q);
      await page.keyboard.press("Enter");
      await page.waitForFunction((q) => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card:not(.busy, .asking) .a")].length === q, quotes.indexOf(quotes.find((x) => x[1] === q)) + 1);
      await wait(300);
    }
    await page.mouse.click(8, size[1] - 8);
    await page.evaluate(() => document.addEventListener("keydown", (e) => e.key === "F9" && document.querySelector(".drawer").classList.toggle("open")));
    await wait(900);
  }
  {
    // Lines in a small box that scrolls, and right after it: their notes share one margin
    await web();
    await page.evaluate(() => scrollTo(0, document.getElementById("scroller").getBoundingClientRect().top + scrollY - 200));
    await wait(300);
    const askAt = async (sel, q, dx = 90) => {
      const b = await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left, y: r.top + 12 }; }, sel);
      await page.mouse.dblclick(b.x + dx, b.y);
      await S(".card.asking textarea").waitFor();
      await page.keyboard.type(q);
      await page.keyboard.press("Enter");
      await page.waitForFunction((q) => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card:not(.busy, .asking)")].some((c) => c.textContent.includes(q) && c.querySelector(".a")), q);
    };
    await askAt("#in1", "Half empty?");
    await askAt("#tail", "Why shoes?");
    await askAt("#scroller p:nth-child(3)", "Salty below?");
    await wait(800);
    const over = () =>
      page.evaluate(() => {
        const l = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].filter((c) => getComputedStyle(c).visibility !== "hidden").map((c) => ({ t: c.querySelector(".title").textContent, b: c.getBoundingClientRect() }));
        const on = [];
        l.forEach((x, i) => l.slice(i + 1).forEach((y) => { const [w, h] = [Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left), Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top)]; if (w > 1 && h > 1) on.push(`${x.t} / ${y.t}: ${Math.round(h)}`); })); // prettier-ignore
        const away = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card, .dot")].filter((c) => getComputedStyle(c).visibility === "hidden" || !c.matches(".card")).map((c) => [c.className, c.innerText.slice(0, 40), c.style.visibility, Math.round(c.getBoundingClientRect().top)]);
        return { on, seen: l.map((x) => x.t), away, asked: l.map((x) => Math.round(x.b.top)), page: scrollY, box: [document.getElementById("scroller").scrollTop, Math.round(document.getElementById("scroller").getBoundingClientRect().top)] };
      });
    const rest = await over();
    ok(!rest.on.length && rest.seen.length === 5, "website: notes on lines in a small scrolling box and on the lines around it never lie on each other", rest);
    await page.evaluate(() => (document.getElementById("scroller").scrollTop = 130));
    await wait(700);
    const moved = await over();
    ok(!moved.on.length && moved.seen.length === 4, "...nor when you scroll in the box: a note goes with its line", moved);
    // First a note left of the panel at the side, then some beside the text, and one that reaches under both
    await page.setViewportSize({ width: 1640, height: 900 });
    await page.goto("about:blank");
    await sw.evaluate(async () => chrome.storage.local.remove(Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("margin-web:"))));
    await page.goto(URL_);
    await page.waitForFunction(() => document.querySelector("margin-page"));
    await wait(500);
    await askAt(".side.panel li", "Standard?", 30);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => scrollTo(0, document.getElementById("scroller").getBoundingClientRect().top + scrollY - 330));
    await wait(300);
    for (const [sel, q] of [["#m2", "Written how?"], ["#in1", "Half empty?"], ["#scroller p:nth-child(3)", "Salty below?"], ["#tail", "Why shoes?"]]) await askAt(sel, q);
    // (the box scrolls along with an answer, further on a slow computer: a line it took out of sight takes its note with it)
    await page.evaluate(() => (document.getElementById("scroller").scrollTop = 0));
    await wait(800);
    const cols = await over();
    ok(!cols.on.length && cols.seen.length === 5, "website: ...also where one of them reaches into two columns of notes", cols);
  }
  for (const as of ["", "one"]) {
    const where = as ? "website, all in one layer" : "website";
    const gone = as ? " (away)" : "";
    const is = async (want, what, ms) => {
      const now = await soon(want, ms);
      ok(now === want, `${where}: ${what}`, now);
    };
    await web(as);
    await is(all("margin", 2), "at rest, the notes are there to press");
    await page.click("#menu");
    await is(`drop${gone}, margin`, "a menu opens out of its header: the note there is under it, the other one can still be pressed", as ? 500 : 60);
    await page.click("#menu");
    await is(all("margin", 2), "...and back when it's closed", 500);
    await page.keyboard.press("F9");
    await is(all(`drawer open${gone}`, 2), "a drawer slides in over the notes: they're under it", 800);
    await page.keyboard.press("F9");
    await is(all("margin", 2), "...and back when it's gone", 800);
    await put('<div class="shade"><div></div></div>', as ? "#app" : "body");
    await is(all(`shade${gone}`, 2), "a dialog comes up by itself: the notes are under it");
    await take();
    await is(all("margin", 2), "...and back when it's closed");
  }
  {
    await web();
    const y = await S(CARD).first().boundingBox();
    await page.mouse.wheel(0, Math.round(y.y + y.height / 2 - 30));
    await wait(600);
    const at = await page.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelector(".card").getBoundingClientRect(); const h = document.elementFromPoint((c.left + c.right) / 2, 30); return [h.className || h.localName, Math.round(c.top)]; }); // prettier-ignore
    ok(at[0] === "top" && at[1] < 30, "website: scroll on, and a note goes under the header, like the text", at);
    await put('<div class="cookies"></div>');
    await wait(300);
    await page.mouse.wheel(0, -2000);
    const look = () => page.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")[1].getBoundingClientRect(); const h = document.elementFromPoint((c.left + c.right) / 2, 760); return [h.className || h.localName, Math.round(c.top), Math.round(c.bottom)]; }); // prettier-ignore
    await page.waitForFunction(() => scrollY === 0);
    let foot = await look();
    for (const t0 = Date.now(); foot[0] !== "cookies" && Date.now() - t0 < 2000; foot = await look()) await wait(50);
    ok(foot[0] === "cookies" && foot[1] < 720 && foot[2] > 760, "website: a bar at the foot of the window: the notes go under that too", foot);
    // (Margin looks around in small steps. Scrolling between two of them once made it stay above the bars for good)
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    for (let i = 0; i < 24; i++) {
      await page.evaluate((y) => scrollTo(0, y), i % 2 ? 0 : 260);
      await wait(150 + 23 * (i % 7));
      await page.evaluate((y) => scrollTo(0, y), i % 2 ? 330 : 40);
      await wait(20 + 11 * (i % 5));
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.evaluate(() => scrollTo(0, 0));
    for (const t0 = Date.now(); (foot = await look())[0] !== "cookies" && Date.now() - t0 < 2500; ) await wait(50);
    ok(foot[0] === "cookies", "website: ...also after a lot of scrolling on a slow computer", foot);
  }
  {
    // on a slow computer you scroll while Margin is still looking what lies over its notes
    await web();
    const y = await S(CARD).first().boundingBox();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    for (let i = 0; i < 24; i++) {
      await page.mouse.wheel(0, i % 2 ? -400 : 400);
      await wait(150 + i * 12);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.mouse.wheel(0, -2000);
    await wait(300);
    await page.mouse.wheel(0, Math.round(y.y + y.height / 2 - 30));
    await wait(900);
    const at = await page.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelector(".card").getBoundingClientRect(); const h = document.elementFromPoint((c.left + c.right) / 2, 30); return [h.className || h.localName, Math.round(c.top)]; }); // prettier-ignore
    ok(at[0] === "top" && at[1] < 30, "website: ...also after scrolling about on a slow computer", at);
  }
  {
    // the text scrolls in a box, with a bar of its own: a note is cut off where that box ends
    await web("box");
    for (let i = 0; i < 16; i++) {
      await page.mouse.move(500, 500);
      await page.mouse.wheel(0, 30);
      await wait(260);
    }
    const z = await page.evaluate(() => +getComputedStyle(document.querySelector("margin-page")).zIndex);
    ok(z < 5, "website, its text in a box that scrolls: the notes stay under the bar of that box", z);
  }
  {
    // A note made bigger lies over the header, from its first frame to its last (the shade behind it, too)
    await web();
    const card = S(CARD).nth(1);
    await card.hover({ position: { x: 40, y: 14 } });
    await wait(400);
    const b = await card.locator('[data-act="expand"]').boundingBox();
    const frames = () =>
      page.evaluate(async () => {
        const el = document.querySelector("margin-page");
        const list = [];
        for (const t0 = performance.now(); performance.now() - t0 < 1200; ) {
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
          if (el.shadowRoot.querySelector(".card.big, .big-shade")) list.push(+getComputedStyle(el).zIndex);
        }
        return { frames: list.length, under: list.filter((z) => z < 2147483646).length };
      });
    const opening = frames();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const [up, first] = [await opening, await page.evaluate(() => document.elementFromPoint(700, 20).localName)];
    ok(up.frames > 10 && !up.under && first === "margin-page", "website: a note made bigger lies over the site's header at once", [up, first]);
    const closing = frames();
    await page.keyboard.press("Escape");
    const down = await closing;
    ok(down.frames > 5 && !down.under, "website: ...and until it's back in its place", down);
    const back = await soon(all("margin", 2), 900);
    const top = await page.evaluate(() => document.elementFromPoint(700, 20).className);
    ok(back === all("margin", 2) && top === "top", "website: ...and small again, everything is as before", [back, top]);
  }
  {
    // A huge page: the browser takes a while to say what's at one point of it. Nothing happens there: Margin rests too
    await web();
    const look = await page.evaluate(async () => {
      document.querySelector("main").insertAdjacentHTML("beforeend", `<div>${'<b style="position: relative">a </b>'.repeat(40000)}</div>`);
      await new Promise((r) => setTimeout(r, 500));
      const t = performance.now();
      for (let i = 0; i < 5; i++) document.elementFromPoint(300 + i, 300);
      return (performance.now() - t) / 5;
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Performance.enable");
    const script = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "ScriptDuration").value * 1000;
    const most = 2 * look + 25;
    let least = Infinity;
    for (let i = 0; i < 6 && least > most; i++) {
      const t = await script();
      await wait(2000);
      least = Math.min(least, (await script()) - t);
    }
    await cdp.detach();
    ok(least < most, `website: on a huge page Margin does nothing while nothing happens (${least.toFixed(0)} ms of script in 2 s; one look at a point takes ${look.toFixed(1)})`);
  }
}

ok(!errors.length, `no page errors (${errors.join(" | ")})`);
await ctx.close();
server.close();
console.log(bad ? `\n${bad} failed` : "\nall good");
process.exit(bad ? 1 : 0);
