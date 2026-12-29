// Your notes in Margin's PDF viewer (offline): ask a few lines and a graph, and a small list sits in the corner,
// as in the chats. ↑ ↓ go from note to note, page by page. "Create your notes" puts all you asked on one page.
// Run: node test/e2e-pdf-notes.mjs   (--shots: screenshots into test/out)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.resolve(here, "..");
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdfnotes-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = [...(manifest.host_permissions || []), ...manifest.optional_host_permissions];
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
const shots = process.argv.includes("--shots") ? path.join(here, "out") : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && extra !== undefined ? `  ${JSON.stringify(extra)}` : ""}`);
  if (!c) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, by) => Math.abs(a - b) <= by;
const waitFor = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; ; await wait(40)) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
  }
};

// ---------- a lecture's slides, a paper and a scan, made here by the browser ----------
const ROWS = [["1", "1", "1"], ["3", "1", "2"], ["4", "1", "3"], ["6", "3", "6"], ["7", "1", "7"], ["8", "3", "10"], ["9", "2", "12"]];
const bars = [43, 24, 25, 44, 35, 18, 45, 28];
const graph = `<svg id="graph" width="560" height="330" viewBox="0 0 560 330" font-family="sans-serif" font-size="17">${[0, 1, 2, 3, 4, 5].map((v) => `<path d="M50 ${270 - v * 50}H540" stroke="#bbb"/><text x="22" y="${276 - v * 50}">${v}</text>`).join("")}${bars.map((v, i) => `<rect x="${72 + Math.floor(i / 2) * 118 + (i % 2) * 34}" y="${270 - v * 5}" width="32" height="${v * 5}" fill="${i % 2 ? "#c0504d" : "#4f81bd"}"/>`).join("")}${["2021", "2022", "2023", "2024"].map((y, i) => `<text x="${84 + i * 118}" y="296">${y}</text>`).join("")}<rect x="190" y="310" width="12" height="12" fill="#4f81bd"/><text x="208" y="322">Sales</text><rect x="290" y="310" width="12" height="12" fill="#c0504d"/><text x="308" y="322">Costs</text></svg>`;
const photo = (id, w, h) => `<canvas id="${id}" width="${w}" height="${h}"></canvas><script>{const g=document.getElementById("${id}").getContext("2d");const d=g.createImageData(${w},${h});for(let i=0;i<d.data.length;i+=4){const x=(i/4)%${w},y=(i/4/${w})|0;d.data[i]=128+90*Math.sin(x/37);d.data[i+1]=120+80*Math.cos(y/29);d.data[i+2]=(x*y/90)%256;d.data[i+3]=255}g.putImageData(d,0,0)}</script>`;
const page_ = (title, body) => `<section><h1>${title}</h1>${body}<footer>Data course</footer></section>`;
const SLIDES_HTML = `<html><head><title>Week 2: Describing data</title><style>body{margin:0;font:26px/1.45 sans-serif}section{position:relative;width:1280px;height:720px;padding:48px 64px;box-sizing:border-box;break-after:page;overflow:hidden}h1{font-size:44px;margin:0 0 26px;color:#06c}footer{position:absolute;left:64px;bottom:26px;font-size:17px;font-weight:700}
.left{width:600px;margin:0}td,th{border:1px solid #fff;padding:5px 22px;text-align:left;font-size:21px}tr:nth-child(even) td{background:#e9edf4}tr:nth-child(odd) td{background:#d0d8e8}th{background:#4f81bd;color:#fff}.over{position:absolute;left:0;top:0;pointer-events:none}</style></head><body>
${page_("Week 2: Describing data", "<p>The mean, the median and the mode, and when to trust which.</p>")}
${page_("Mean, median and mode", `<p class="left">Twelve observations, from small to large.</p><p class="left">The median is the average of the two in the middle: (6+7)/2 = 6.5</p>
<div style="position:absolute;left:790px;top:150px;text-align:center;font-size:21px">Frequency table<table style="border-collapse:collapse"><tr><th>x</th><th>Frequency</th><th>Cumulative</th></tr>${ROWS.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table></div>
<svg class="over" width="1280" height="720"><path d="M560 480L786 374M770 372l16 2l-8 15" stroke="#ed7d31" stroke-width="3" fill="none"/><circle cx="892" cy="341" r="17" fill="none" stroke="#c00" stroke-width="2.5" stroke-dasharray="6 5"/></svg>`)}
${page_("Sales and costs", `<div style="position:absolute;left:90px;top:170px">${graph}</div><p style="position:absolute;left:740px;top:220px;width:420px;margin:0">Sales went up again in 2024, while the costs stayed below their peak.</p>`)}
${page_("Under the microscope", `<div style="position:absolute;left:90px;top:180px">${photo("cells", 480, 300)}</div><p style="position:absolute;left:660px;top:220px;width:480px;margin:0">Red blood cells, a thousand times enlarged.</p>`)}
${page_("What to remember", "<p>The mean follows outliers. The median doesn't.</p>")}
</body></html>`;
const PAPER_HTML = `<html><head><title>A small study</title><style>body{font:15px/1.6 Georgia;margin:48px}</style></head><body><h1>A small study</h1><p>We asked four groups the same question in four years, and wrote down what they sold and what it cost them to sell it.</p><figure style="margin:20px 0">${graph}<figcaption>Figure 1: sales and costs per year, in thousands.</figcaption></figure><p>As the figure shows, the costs reached their peak in the second year and never came back to it, whatever the sales did.</p></body></html>`;
const maker = await chromium.launch();
const mk = await maker.newPage();
await mk.setContent(SLIDES_HTML);
const SLIDES = await mk.pdf({ width: "1280px", height: "720px", printBackground: true });
await mk.setContent(PAPER_HTML);
const UNNAMED = await (await mk.setContent(SLIDES_HTML.replace(/<title>[^<]*/, "<title>untitled")), mk.pdf({ width: "1280px", height: "720px", printBackground: true }));
await mk.setContent(PAPER_HTML);
const PAPER = await mk.pdf({ format: "A4", printBackground: true });
await mk.setContent(`<body style="margin:0"><canvas id="c" width="800" height="1100"></canvas><script>const g=c.getContext("2d");g.fillStyle="#eee";g.fillRect(0,0,800,1100);g.fillStyle="#333";g.font="28px serif";for(let i=0;i<20;i++)g.fillText("A page of a book, photographed",80,90+i*48)</script></body>`);
const pointOf = (i) => `Point ${i}: this load grows with the length of beam ${i}.`; // (eight lines a slide: many notes close together)
const LINES = await (async () => {
  const m = await maker.newPage();
  await m.setContent(`<title>Points</title><style>body{margin:0;font:24px/1.5 sans-serif}section{width:1280px;height:720px;padding:40px 60px;box-sizing:border-box;break-after:page}</style>${[0, 1, 2, 3].map((s) => `<section><h1>Slide ${s + 1}</h1>${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `<p>${pointOf(s * 8 + k)}</p>`).join("")}</section>`).join("")}`);
  return m.pdf({ width: "1280px", height: "720px", printBackground: true });
})();
const SCAN = await mk.pdf({ width: "800px", height: "1100px", printBackground: true });

// ---------- a course site, and a stand-in claude.ai ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdfnotes-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const sse = (text) => {
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Math.random().toString(36).slice(2, 8)}`, model: "claude-haiku-5-5-20261001" } })}\n\n`;
  for (const p of text.match(/.{1,16}/gs)) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};
const bodies = []; // every question claude.ai got
const uploads = []; // every picture: { type, bytes }
let uploadsWork = true;
const FILES = { "/files/week2.pdf": SLIDES, "/files/Week_3.pdf": SLIDES, "/files/8412.pdf": UNNAMED, "/files/Mean%20and%20median.pdf": UNNAMED, "/files/paper.pdf": PAPER, "/files/scan.pdf": SCAN, "/files/points.pdf": LINES, "/files/again.pdf": LINES, "/files/within.pdf": LINES, "/files/asleep.pdf": LINES, "/files/pinned.pdf": LINES };
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const p = new URL(req.url, "https://x").pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  const parts = [];
  req.on("data", (c) => parts.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(parts);
    if (!(req.headers.host || "").startsWith("claude.ai")) {
      if (!FILES[p]) return res.writeHead(200, { "content-type": "text/html" }), res.end("<!doctype html><title>Data course</title><h1>Data course</h1>");
      return res.writeHead(200, { "content-type": "application/pdf", "cache-control": "no-store" }), res.end(FILES[p]);
    }
    if (/\/upload(-file)?$/.test(p) && req.method === "POST") {
      if (!uploadsWork) return json(500, { error: { message: "no" } });
      const type = (raw.toString("latin1").match(/Content-Type: (image\/[\w+.-]+)/i) || [])[1] || "";
      const from = raw.indexOf("\r\n\r\n") + 4;
      uploads.push({ type, bytes: raw.subarray(from, raw.lastIndexOf("\r\n--")) });
      return json(200, { success: true, file_uuid: `f1e5a7e0-0000-4000-8000-${String(uploads.length).padStart(12, "0")}`, file_kind: "image", file_name: "picture" });
    }
    if (p.startsWith("/__mock/")) {
      res.writeHead(200, { "content-type": p.endsWith(".css") ? "text/css" : "text/javascript" });
      return res.end(fs.readFileSync(path.join(path.resolve(here, ".."), "vendor/katex", path.basename(p))));
    }
    if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations") && req.method === "GET") return json(200, []);
    if (p.endsWith("/chat_conversations") && req.method === "POST") {
      const b = JSON.parse(raw.toString());
      return json(200, { uuid: b.uuid, name: b.name, ...(b.is_temporary ? { is_temporary: true } : {}) });
    }
    if (p.endsWith("/completion")) {
      const b = JSON.parse(raw.toString());
      bodies.push(b);
      const about = (b.prompt.match(/My question about (?:the|this|that) (\w+)/) || [])[1] || "";
      const text = { table: "**6 and 8** come up most, three times each: that's what the circles point at.\n\nSubject: Statistics\nNote title: The two modes", graph: "Sales end higher than they started. Costs peak in **2022**.\n\nSubject: Statistics\nNote title: Sales beat costs", slide: "One idea: outliers pull the mean, not the median.\n\nSubject: Statistics\nNote title: Mean versus median" }[about] || "It shows what the words beside it say.\n\nSubject: Statistics\nNote title: A closer look";
      return void setTimeout(() => (res.writeHead(200, { "content-type": "text/event-stream" }), res.end(sse(text))), 250);
    }
    if (p.startsWith("/api/")) return json(200, {});
    res.writeHead(200, { "content-type": "text/html" });
    res.end(fs.readFileSync(path.join(here, "mock-claude.html")));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ours = (w) => /\/src\/background\.js$/.test(w.url());
let ctx, sw, extId, page;
async function start(more) {
  ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdfnotes-")), {
    ...(process.env.MARGIN_BROWSER ? { executablePath: process.env.MARGIN_BROWSER } : { channel: "chromium" }),
    headless: true,
    ...more,
    viewport: { width: 1440, height: 860 },
    ...(shots ? { deviceScaleFactor: 2 } : {}),
    ...(process.env.DARK ? { colorScheme: "dark" } : {}),
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP school.example:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors", "--disable-features=DisableLoadExtensionCommandLineSwitch"],
  });
  sw = ctx.serviceWorkers().find(ours) || (await ctx.waitForEvent("serviceworker", { predicate: ours }));
  extId = sw.url().split("/")[2];
  await waitFor(async () => ctx.pages().some((p) => /welcome|popup/.test(p.url())), 4000);
  page = await ctx.newPage();
  for (const p of ctx.pages()) if (p !== page) await p.close();
  await sw.evaluate(() => chrome.storage.local.set({ web: true, onboarded: true, pageEngine: "claude" }));
  page.on("pageerror", (e) => ok(false, "no errors on the page", e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon|ERR_|net::|status of/.test(m.text()) && ok(false, "no errors in the console", m.text()));
}
await start();
const stored = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((r) => r[key]), k);
const shot = async (name) => shots && (await wait(450), await page.screenshot({ path: path.join(shots, `pdfnotes-${name}.png`) }));

// ---------- helpers ----------
const M = (sel) => page.locator("margin-page").locator(sel);
const ready = () => page.waitForFunction(() => window.__marginPdf && window.__marginPdf.textReady && document.querySelector("margin-page"), null, { timeout: 20000 });
const open = async (file) => (await page.goto(`chrome-extension://${extId}/src/pdf.html?file=${encodeURIComponent(`https://school.example/files/${file}`)}`), await ready());
const goTo = async (n) => {
  await page.mouse.move(1400, 700); // (off the page)
  await page.evaluate((n) => scrollTo(0, document.querySelector(`.page[data-page="${n}"]`).offsetTop - 64), n);
  await wait(200);
};
const box = (r) => r && Object.fromEntries(["left", "right", "top", "bottom", "width", "height"].map((k) => [k, r[k]]));
// the boxes over a page's graphs, tables and pictures, where they are in the window
const figs = (n) => page.evaluate((n) => [...document.querySelectorAll(`.page[data-page="${n}"] .fig`)].map((f) => { const r = f.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height, seen: +getComputedStyle(f).opacity, kind: f.fig.kind }; }), n); // prettier-ignore
const figure = async (n) => (await waitFor(async () => (await figs(n))[0], 6000)) || {};
// where some words are in the window
const words = (n, t) => page.evaluate(([n, t]) => { const w = document.createTreeWalker(document.querySelector(`.page[data-page="${n}"] .textLayer`), NodeFilter.SHOW_TEXT); for (let x = w.nextNode(); x; x = w.nextNode()) if (x.data.includes(t)) { const r = document.createRange(); r.setStart(x, x.data.indexOf(t)); r.setEnd(x, x.data.indexOf(t) + t.length); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, x: b.left + b.width / 2, y: b.top + b.height / 2 }; } return null; }, [n, t]); // prettier-ignore
const ask = () => page.evaluate(() => { const b = document.querySelector("margin-page").shadowRoot.querySelector(".askpic:not(.out)"); return b && (({ left, right, top, bottom }) => ({ left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 }))(b.getBoundingClientRect()); }); // prettier-ignore
const pointAt = async (x, y) => (await page.mouse.move(x - 6, y - 3), await page.mouse.move(x, y));
const asking = () => page.evaluate(() => { const r = document.querySelector("margin-page").shadowRoot; const c = r.querySelector(".card.asking"); if (!c) return null; const b = c.getBoundingClientRect(); return { title: c.querySelector(".head").innerText.trim(), typing: r.activeElement === c.querySelector("textarea"), left: b.left, top: b.top, bottom: b.bottom, height: b.height, picture: !!(c.querySelector(".pic") && c.querySelector(".pic").getClientRects().length) }; }); // prettier-ignore
const box_ = async () => { await waitFor(asking, 3000); await wait(250); return (await asking()) || {}; }; // prettier-ignore
const esc = async () => (await page.keyboard.press("Escape"), await wait(120));
// an answer: how many questions there were, and the last one
const send = async (text = "") => {
  const n = bodies.length;
  if (text) await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await waitFor(async () => bodies.length > n, 20000);
  await waitFor(async () => !(await M(".card.busy").count()), 15000);
  return bodies.at(-1) || { prompt: "" };
};

const askLine = async (n, t, q) => {
  await goTo(n);
  const w = await words(n, t);
  await page.mouse.dblclick(w.x, w.y);
  await box_();
  await send(q);
  await wait(200);
};
const pill = () => M(".mb-pill");
const listed = () => M(".mb-item").evaluateAll((all) => all.map((r) => [r.querySelector(".mb-q").innerText, r.querySelector(".mb-qs").innerText, r.classList.contains("mb-focused")]));
const pageNow = () => page.locator("#pageIn").inputValue().then(Number);
const onNote = () => page.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelector(".card.on"); return c && { title: c.querySelector(".title").innerText.trim(), folded: c.classList.contains("folded"), top: c.getBoundingClientRect().top }; }); // prettier-ignore
const step = async (which) => (await M(which).click(), await wait(500), { page: await pageNow(), ...(await onNote()) });

// ---------- 1. nothing until you ask, then a small count in the corner ----------
await open("week2.pdf");
ok((await M(".mb-bar").count()) === 0, "before you ask anything, nothing extra on the page");
await goTo(5);
{
  const w = await words(5, "follows outliers");
  await page.mouse.dblclick(w.x, w.y);
  await box_();
  ok((await M(".mb-bar").count()) === 0, "an empty question box isn't a note yet");
  await send("Why do outliers matter?");
}
ok(await waitFor(async () => (await pill().innerText()).replace(/\s+/g, " ").startsWith("Margin · 1 note"), 3000), "ask a line: a small count shows, bottom right", await pill().innerText().catch(() => ""));
{
  const b = await M(".mb-bar").boundingBox();
  ok(b && 1440 - b.x - b.width < 40 && 860 - b.y - b.height < 40, "...in the corner", b);
}
ok(!(await M(".mb-power").isVisible().catch(() => false)), "...without the chats' on/off pen");
await askLine(2, "average of the two", "How do I find it?");
await goTo(3);
{
  const f = await figure(3);
  await pointAt(f.x, f.y);
  const b = await waitFor(ask, 3000);
  await page.mouse.click(b.x, b.y);
  await box_();
  await send();
}
await wait(400);

// ---------- 2. show notes ----------
await pill().click();
await wait(400);
const rows = await listed();
ok((await M(".mb-title").innerText()) === "Your notes", "press it: Your notes", await M(".mb-title").innerText());
ok(rows.length === 3 && rows.map((r) => r[1]).join() === "p. 2,p. 3,p. 5", "...page by page, not in the order you asked, each with its page", rows);
ok(rows[1][0] === "Sales beat costs" && rows[1][2], "...by their titles, and the one you're on is marked", rows);
ok((await M(".mb-tick:visible, .mb-prog:visible, .mb-revise:visible").count()) === 0, "...no study tools in the way");
await shot("1-list");
await M(".mb-item .mb-main").nth(2).click();
await wait(600);
ok((await pageNow()) === 5 && (await onNote()).title === rows[2][0], "press one: you're at its line, and it's open", await onNote());
ok((await M(".mb-open").count()) === 0, "...and the list is out of the way");

// ---------- 3. up and down ----------
let at = await step(".mb-prev");
ok(at.page === 3 && at.title === "Sales beat costs", "↑ goes to the note before", at);
at = await step(".mb-prev");
ok(at.page === 2 && at.title === rows[0][0] && at.top > 48 && at.top < 860, "↑ again: the one before that, in view", at);
at = await step(".mb-prev");
ok(at.page === 5, "before the first comes the last", at);
at = await step(".mb-nextn");
ok(at.page === 2, "↓ after the last: the first", at);
await shot("2-up-and-down");
await page.mouse.click(300, 560);
await goTo(4);
at = await step(".mb-nextn");
ok(at.page === 5, "scrolled somewhere else? ↓ is the next one from there", at);
await page.mouse.click(300, 700);
await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
await wait(200);
at = await step(".mb-nextn");
ok(at.page === 2 || at.page === 5, "at the very end, ↓ goes on, never nowhere", at);
await goTo(4);
at = await step(".mb-prev");
ok(at.page === 3, "...and ↑ the one before", at);
{
  await M(".card.on .title").click({ position: { x: 16, y: 8 } });
  await wait(700);
  await step(".mb-nextn");
  at = await step(".mb-prev");
  ok(at.page === 3 && !at.folded, "a folded note opens when you get there", at);
}

// ---------- a small window: Margin's own button never lies on what you can press in your note ----------
{
  await goTo(2);
  await step(".mb-nextn");
  const f = M(".card.on .foot textarea");
  await page.mouse.move(400, 300);
  let home = null;
  for (let was = null; !home; was = await pill().boundingBox(), await wait(250)) if (was && Math.abs(was.x - (await pill().boundingBox()).x) < 0.5) home = was; // (once it stands still)
  const b = await f.boundingBox();
  // (the window ends just below the note's field)
  await page.setViewportSize({ width: 1440, height: Math.round(b.y + b.height + 14) });
  await page.mouse.move(400, 200);
  await wait(1400);
  const on = await page.evaluate(() => {
    const r = document.querySelector("margin-page").shadowRoot;
    const hits = [...r.querySelectorAll(".card.on .foot textarea")].map((e) => {
      const q = e.getBoundingClientRect();
      const under = r.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
      return q.width && q.bottom < innerHeight ? [e.dataset.act || e.tagName, e.contains(under), under && under.className] : null;
    }).filter(Boolean);
    const p = r.querySelector(".mb-pill").getBoundingClientRect(), n = r.querySelector(".mb-row").getBoundingClientRect(), c = r.querySelector(".card.on").getBoundingClientRect();
    return { hits, pill: [p.left, p.right, p.top].map(Math.round), row: [n.left, n.right].map(Math.round), card: [c.left, c.right, c.top, c.bottom].map(Math.round), high: innerHeight };
  });
  await shot("3-small-window");
  ok(on.hits.length > 0 && on.hits.every((x) => x[1]), "a small window: Margin's own button doesn't lie on your note's field", on);
  ok(on.row[1] <= on.card[0] && on.row[0] > 0, "...it waits beside the note", on);
  await pill().click();
  ok(await waitFor(() => M(".mb-open").count(), 2000), "...and works there");
  await pill().click();
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.mouse.move(400, 300);
  const back = await waitFor(async () => { const x = (await pill().boundingBox())?.x; return Math.abs(x - home.x) < 2 && [x]; }, 4000);
  ok(!!back, "...and goes back to its corner when there's room", { was: home.x, now: (await pill().boundingBox())?.x });
}

// ---------- 4. create your notes ----------
const make = async () => {
  await pill().click();
  const [tab] = await Promise.all([ctx.waitForEvent("page"), M(".mb-make").click()]);
  await tab.waitForLoadState();
  await waitFor(async () => (await tab.locator(".note").count()) > 0, 5000);
  return tab;
};
ok((await stored("margin-web:https://school.example/files/week2.pdf")).notes.length === 3, "all of them are saved, without a word");
{
  const tab = await make();
  const got = await tab.evaluate(() => ({ title: document.getElementById("title").textContent, heads: [...document.querySelectorAll("h2")].map((h) => h.innerText.replace(/\s+/g, " ").trim()), text: document.body.innerText, pics: [...document.querySelectorAll("img.pic")].map((i) => i.naturalWidth) }));
  ok(got.title === "Your notes · week2", "Create your notes: one page, named after the PDF", got.title);
  ok(got.heads.join("|") === "Slide 2 Mean, median and mode|Slide 3 Sales and costs|Slide 5 What to remember", "...slide by slide, with each slide's title", got.heads);
  ok(/Why do outliers matter\?/.test(got.text) && /How do I find it\?/.test(got.text) && /Costs peak in 2022/.test(got.text), "...what you asked and what you learned");
  ok(got.pics.length === 1 && got.pics[0] > 50, "...with the graph you asked about", got.pics);
  ok(/3 notes/.test(got.text) && /5 slides/.test(got.text), "...and how much there is", got.text.slice(0, 200));
  if (shots) await tab.screenshot({ path: path.join(shots, "pdfnotes-3-created.png"), fullPage: true });
  await tab.reload();
  ok(await waitFor(async () => (await tab.locator(".note").count()) === 3, 5000), "reload it: still there");
  await tab.close();
}

// ---------- Windows' high contrast: no shadows, no tints ----------
await page.emulateMedia({ forcedColors: "active" });
const hc = await page.evaluate(() => {
  const band = document.querySelector(".band");
  return { edge: getComputedStyle(document.querySelector(".page")).outlineStyle, band: band && getComputedStyle(band).forcedColorAdjust };
});
ok(hc.edge === "solid" && hc.band === "none", "Windows' high contrast: pages have an edge, the lines you asked about keep their tint", hc);
await page.emulateMedia({ forcedColors: "none" });

// ---------- 5. delete, undo, fold ----------
await page.bringToFront();
if (!(await M(".mb-open").count())) await pill().click();
await M(".mb-item").first().hover();
await M(".mb-item .mb-del").first().click();
await wait(300);
ok((await listed()).length === 2, "delete one in the list");
await M(".toast button").click();
await wait(300);
ok((await listed()).length === 3 && (await listed())[0][1] === "p. 2", "...and Undo brings it back in its place", await listed());
await M(".mb-item .mb-main").first().click({ modifiers: ["Control"] });
await M(".mb-item .mb-main").nth(1).click();
await wait(200);
await page.keyboard.press("Delete");
await wait(300);
ok((await listed()).length === 1 && /^2 notes deleted/.test(await M(".toast").innerText()), "pick two and delete them in one go", await listed());
await M(".toast button").click();
await wait(300);
ok((await listed()).map((r) => r[1]).join() === "p. 2,p. 3,p. 5", "...one Undo for both", await listed());
await M(".mb-more").click();
await wait(200);
const tools = await M(".mb-pop .mb-tool:visible").allInnerTexts();
ok(tools.some((t) => /Fold/.test(t)) && tools.some((t) => /Copy/.test(t)) && !tools.some((t) => /Study|Hide|Settings|all chats/i.test(t)), "the ⋯ menu has only what works here", tools);
await M(".mb-pop .mb-tool", { hasText: "Fold" }).first().click();
await wait(500);
ok((await M(".card.folded").count()) === 3, "fold them all");
await page.keyboard.press("Escape");

// ---------- 6. another PDF: its own notes ----------
await open("paper.pdf");
ok(await waitFor(async () => !(await M(".mb-pill:visible").count()), 3000), "another PDF starts without them");

// ---------- 7. a PDF whose name says nothing ----------
const called = () => page.locator("#name").innerText();
await open("8412.pdf");
ok((await called()) === "8412" && (await page.title()) === "8412", "a PDF is called what its file is called", await called());
await open("Mean%20and%20median.pdf");
ok((await called()) === "Mean and median", "...spaces and all", await called());
// last week's slides, reused: inside, this one still says it's week 2. And you have notes on it from when Margin believed that
{
  const url = "https://school.example/files/Week_3.pdf";
  await sw.evaluate((url) => chrome.storage.local.set({ [`margin-web:${url}`]: { title: "Week 2: Describing data", url, pdf: true, updated: 1, by: "x", notes: [{ id: "w3", url, at: "", page: 1, pageTitle: "Week 2: Describing data", quote: "The mean, the median and the mode, and when to trust which.", before: "", title: "Which one", created: 1e12, turns: [{ q: "Why?", a: "It depends." }] }] } }), url);
  await open("Week_3.pdf");
  ok((await called()) === "Week_3" && (await page.title()) === "Week_3", "the title inside it is last week's: the file's name counts", [await called(), await page.title()]);
  const rec = await waitFor(async () => { const r = await stored(`margin-web:${url}`); return r.title === "Week_3" && r; }, 5000);
  ok(rec && rec.notes.length === 1 && rec.notes[0].pageTitle === "Week_3" && rec.notes[0].turns[0].a === "It depends.", "...and notes you already had there get the right name too", rec || (await stored(`margin-web:${url}`)));
}

await maker.close();
// ---------- many open notes, close together ----------
// Each one pushes the next further down. An arrow you never see both ends of isn't drawn: all of them
// together were a thick orange bar down the page.
{
  const url = "https://school.example/files/points.pdf";
  const many = Array.from({ length: 16 }, (_, j) => ({ id: `m${j}`, url, at: "", page: Math.floor(j / 4) + 1, pageTitle: "Points", quote: pointOf(j * 2 + 1), before: "", title: `Note ${j}`, created: 1e12 + j, turns: [{ q: "Why?", a: "It adds up along the beam, bit by bit. ".repeat(24) }] }));
  await sw.evaluate((x) => chrome.storage.local.set(x), { [`margin-web:${url}`]: { title: "Points", url, updated: Date.now() - 5000, notes: many } });
  await open("points.pdf");
  await waitFor(async () => (await M(".card").count()) >= 16);
  await pill().click();
  await wait(300);
  if (!(await M(".mb-bar.mb-more-open").count())) await M(".mb-more").click();
  await wait(200);
  await M('.mb-pop .mb-tool:not([hidden])[aria-label="Unfold all notes"]').click();
  await wait(900);
  const wires = () => page.evaluate(() => {
    const r = document.querySelector("margin-page").shadowRoot;
    return { open: r.querySelectorAll(".card:not(.folded)").length, tall: [...r.querySelectorAll(".wires g > path")].map((p) => Math.round(p.getBBox().height)), on: r.querySelectorAll(".wires g.on > path").length };
  });
  const w = await wires();
  ok(w.open === 16 && w.tall.length > 0 && w.tall.every((h) => h <= 860), "many open notes: only arrows you can see both ends of, no thick bar down the page", w);
  await goTo(4);
  const at = await words(4, "Point 27:");
  await page.mouse.click(at.x, at.y);
  await wait(700);
  const now = await page.evaluate(() => {
    const c = document.querySelector("margin-page").shadowRoot.querySelector(".card.on");
    return c && { title: c.querySelector(".title").innerText.trim(), top: Math.round(c.getBoundingClientRect().top) };
  });
  ok(now && now.title === "Note 13" && near(now.top, at.y, 60) && (await wires()).on === 1, "...press a line: its note comes beside it, arrow and all", { now, at, w: await wires() });
  await shot("many-open");
}
// ---------- the tab loads again: nothing you asked or typed is gone ----------
{
  await open("again.pdf");
  await askLine(1, "beam 1.", "Why is that?");
  await askLine(1, "beam 3.", "And this?");
  await M(".card .foot textarea").last().fill("one more th");
  const w = await words(1, "beam 5.");
  await page.mouse.dblclick(w.x, w.y);
  await box_();
  await page.keyboard.type("half a quest");
  const now = () => page.evaluate(() => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => [c.querySelector(".a")?.textContent.trim().slice(0, 20) || "", c.querySelector(".field textarea").value, c.matches(".asking")]));
  const was = await now();
  await page.reload();
  await ready();
  await waitFor(async () => (await M(".card").count()) === 3, 6000);
  await wait(400);
  const got = await now();
  ok(got.length === 3 && JSON.stringify(got) === JSON.stringify(was) && got.some(([, t]) => t === "one more th") && got.some(([, t, a]) => a && t === "half a quest"), "the tab loads again: your answers are there, and what you were typing", { was, got });
  await page.reload(); // (at once, once more)
  await ready();
  await waitFor(async () => (await M(".card").count()) === 3, 6000);
  ok((await now()).length === 3, "...and once more", await now());
  await wait(500);
  ok((await stored("margin-web:https://school.example/files/again.pdf"))?.notes.length === 2, "...the two answers are saved, the box you haven't sent isn't");
  await page.goto("about:blank");
  await open("again.pdf");
  await wait(1500);
  ok((await M(".card").count()) === 2, "closed and opened again: every answer is back", await now());
  await goTo(1);
  const v = await words(1, "beam 2.");
  await page.mouse.dblclick(v.x, v.y);
  await box_();
  await page.keyboard.type("Still coming?");
  await page.keyboard.press("Enter");
  await wait(60); // (its answer takes longer)
  await page.reload();
  await ready();
  ok(await waitFor(async () => (await now()).some(([a]) => a) && !(await M(".card.busy").count()), 15000), "loaded again while an answer is on its way: it still comes", await now());
}

// ---------- double-click a line inside a note: asked about in the same note ----------
{
  await open("within.pdf");
  await askLine(1, "beam 1.", "Why is that?");
  const p = await page.evaluate(() => {
    const a = document.querySelector("margin-page").shadowRoot.querySelector(".card .turns > .a");
    const w = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    let t = w.nextNode();
    while (t && !/\p{L}{3}/u.test(t.data)) t = w.nextNode();
    const r = document.createRange();
    r.setStart(t, 0), r.setEnd(t, 3);
    const b = r.getClientRects()[0];
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.mouse.dblclick(p.x, p.y);
  await wait(400);
  const line = await M(".card .asks-on .about").innerText().catch(() => "");
  ok(line && (await M(".card").count()) === 1 && (await page.evaluate(() => document.querySelector("margin-page").shadowRoot.activeElement?.matches(".foot textarea"))), "double-click a line in a note: it's above that note's own field", line);
  const had = bodies.length;
  await page.keyboard.press("Enter");
  await waitFor(async () => bodies.length > had && !(await M(".card.busy").count()), 15000);
  ok(/About this part of your answer: /.test(bodies.at(-1).prompt) && (await M(".card").count()) === 1 && (await M(".card .turns > .q .about").innerText()) === line, "...Enter: the answer comes in the same note, under that line", bodies.at(-1).prompt.slice(-400));
}

// ---------- a pinned note stays, its line scrolls: the arrow between them goes while you scroll ----------
{
  await page.setViewportSize({ width: 1440, height: 860 });
  await open("pinned.pdf");
  await askLine(1, "beam 2.", "Why is that?");
  await M(".card [data-act=pin]").first().evaluate((b) => b.click());
  await wait(500);
  const seen = () => page.evaluate(() => { const g = document.querySelector("margin-page").shadowRoot.querySelector(".wires .far"); return g ? +getComputedStyle(g).opacity : null; });
  const still = await seen();
  await page.mouse.move(300, 500);
  let during = 1;
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, i % 2 ? -40 : 40); await wait(35); during = await seen(); } // prettier-ignore
  await wait(600);
  const after = await seen();
  ok(still === 1 && during < 0.2 && after === 1, "a pinned note: its arrow goes while you scroll (it never trails behind), and is back when you stop", { still, during, after });
  await page.evaluate(() => scrollBy(0, 3000));
  await wait(500);
  ok((await seen()) === null && (await M(".card.pinned").count()) === 1, "...and there is none once its line has left the screen", await seen());
}

// ---------- the browser puts the tab to sleep, really ----------
// (a fresh browser, without a switch only test browsers get: with it, Chrome 153 crashes on every tab put to sleep)
{
  await ctx.close();
  await start({ ignoreDefaultArgs: ["--disable-field-trial-config"] });
  await open("asleep.pdf");
  await askLine(1, "beam 1.", "Why is that?");
  await M(".card .foot textarea").last().click();
  await page.keyboard.type("one more th");
  await wait(500);
  const tabId = await page.evaluate(async () => (await chrome.tabs.getCurrent()).id); // (its address may be hidden from the background)
  const front = await ctx.newPage();
  await front.bringToFront();
  const slept = await sw.evaluate(async (id) => {
    const s = await chrome.tabs.discard(id);
    if (!s) return null;
    await new Promise((r) => setTimeout(r, 500));
    await chrome.tabs.update(s.id, { active: true });
    return s.discarded;
  }, tabId);
  const back = await waitFor(async () => {
    for (const p of ctx.pages()) {
      if (!/asleep\.pdf/.test(p.url())) continue;
      const got = await Promise.race([p.evaluate(() => document.wasDiscarded && [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => [!!c.querySelector(".a")?.textContent.trim(), c.querySelector(".foot textarea").value])), wait(1500)]);
      if (got && got.length) return got;
    }
  }, 12000);
  ok(slept === true && JSON.stringify(back) === '[[true,"one more th"]]', "put to sleep by the browser and woken up: your answer is there, and what you were typing", { slept, back });
}
await ctx.close();
server.close();
