// Asking about the graphs, tables and pictures in a PDF (offline). Point at one: a soft frame and a small "Ask"
// in its corner. Press it, press Enter: the answer comes beside it. The AI gets a sharp picture of it, with the
// slide around it, and the lecture's words. Also: a double-click on a graph or on an empty spot of a slide,
// saved by itself, zooming, another PDF in the same tab, a scan, a paper, a finger.
// Run: node test/e2e-pdf-pictures.mjs   (--shots: screenshots into test/out)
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-figs-ext-"));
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
// a long table with three lines and explanations that wrap, as in many papers; and slides with bars under each other and a menu with a logo
const FUNCTIONS = [["anova", "Decomposition of the contributions,", "or a comparison of several models."], ["as.function", "Function returning the profiled deviance."], ["coef", "Sum of the random and the fixed effects."], ["confint", "Confidence intervals on the parameters.", "(Use level for the width of the intervals.)"], ["deviance", "Minus twice the maximum of the likelihood.", "(Use REMLcrit for the criterion itself.)"], ["fitted", "Fitted values given the conditional modes.", "(They have the length of the response.)"], ["logLik", "Maximum of the log-likelihood.", "(With its degrees of freedom next to it.)"]];
const LONG_HTML = `<html><head><title>Models</title><style>body{font:15px/1.6 Georgia;margin:48px}td,th{padding:1px 18px 1px 4px;text-align:left;font-weight:400}hr{border:0;border-top:1px solid #000;margin:3px 0;width:560px}</style></head><body><p>These are the functions that work on a model you have fitted, with what each of them gives back.</p><hr><table style="border-spacing:0;width:560px"><tr><th style="width:150px">Generic</th><th>What it gives back</th></tr></table><hr><table style="border-spacing:0;width:560px">${FUNCTIONS.map(([f, ...t]) => t.map((x, i) => `<tr><td style="width:150px">${i ? "" : f}</td><td>${x}</td></tr>`).join("")).join("")}</table><hr><p style="margin:6px 0">Table 8: What you can do with a fitted model.</p><p>The rest of this section goes through them one by one, in the order in which you will need them.</p></body></html>`;
const flower = `<svg width="150" height="110">${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${75 + 36 * Math.cos(i)}" cy="${55 + 36 * Math.sin(i)}" r="${12 + i}" fill="hsl(${i * 60} 80% 45%)"/>`).join("")}</svg>`;
const BARS_HTML = `<html><head><title>Bars</title><style>body{margin:0;font:26px/1.45 sans-serif}section{position:relative;width:1280px;height:720px;break-after:page;overflow:hidden}.b{position:absolute;left:0;width:1280px;color:#fff;box-sizing:border-box;padding-left:40px}</style></head><body><section><div class="b" style="top:0;height:56px;background:#000;font-size:15px">Introduction</div><div class="b" style="top:56px;height:24px;background:#223399;font-size:14px;line-height:24px">The problem</div>${[0, 1, 2, 3, 4].map((i) => `<div class="b" style="top:${80 + i * 15}px;height:15px;background:rgb(${40 + i * 4},${50 + i * 4},${200 - i * 12})"></div>`).join("")}<div class="b" style="top:90px">The formal problem</div><p style="position:absolute;left:100px;top:260px">We are interested in how hard it is to compute this.</p></section><section><div style="position:absolute;right:0;top:0;width:200px;height:720px;background:#d8d8d8;font-size:14px"><div style="margin:90px 20px 20px">${flower}</div>${["Goals", "Syntax", "Languages", "Semantics", "Alphabets", "Words", "Summary"].map((t) => `<div style="margin:12px 20px">${t}</div>`).join("")}</div><p style="position:absolute;left:100px;top:260px">How many words of length two are there?</p></section><section><svg style="position:absolute;left:0;top:0" width="1280" height="720" font-family="sans-serif" font-size="22">${["DNA in the nucleus", "Messenger RNA", "Folded protein"].map((t, i) => `<rect x="${230 + i * 290}" y="260" width="240" height="110" rx="14" fill="#cfe0ff" stroke="#336"/>${i ? `<path d="M${182 + i * 290} 315h44m-12 -9l12 9l-12 9" stroke="#336" stroke-width="3" fill="none"/>` : ""}`).join("")}<path d="M350 260V180H930V250m-9 -12l9 12l9 -12" stroke="#336" stroke-width="3" fill="none"/>${["DNA in the nucleus", "Messenger RNA", "Folded protein"].map((t, i) => `<text x="${250 + i * 290}" y="322">${t}</text>`).join("")}<text x="1120" y="322">The end</text><text x="40" y="322">The start</text></svg></section></body></html>`;
// a handout: four slides on one page, two of them with a graph
const small = (withGraph) => `<div style="position:relative;width:540px;height:380px;overflow:hidden;background:#fff">${[0, 1, 2, 3, 4].map((i) => `<div style="position:absolute;left:0;top:${i * 9}px;width:540px;height:9px;background:rgb(${40 + i * 4},50,${200 - i * 12})"></div>`).join("")}<div style="position:absolute;left:16px;top:8px;color:#fff">What happened to sales</div><div style="position:absolute;left:40px;top:62px;font-size:13px;line-height:20px">${["Sales went up in every year but one.", "The costs reached their peak in the second year.", "Nobody knows yet what comes next."].map((t) => `<div><svg width="10" height="10" style="margin-right:8px"><circle cx="5" cy="5" r="4" fill="#33a"/></svg>${t}</div>`).join("")}</div>${withGraph ? `<div style="position:absolute;left:60px;top:150px;transform:scale(.62);transform-origin:0 0">${graph.replace(' id="graph"', "")}</div>` : ""}</div>`;
const HANDOUT_HTML = `<html><head><title>Handout</title><style>body{margin:0;font:18px sans-serif}</style></head><body><div style="display:grid;grid-template-columns:540px 540px;gap:24px;padding:20px">${[true, false, false, true].map(small).join("")}</div></body></html>`;
const maker = await chromium.launch();
const mk = await maker.newPage();
await mk.setContent(SLIDES_HTML);
const SLIDES = await mk.pdf({ width: "1280px", height: "720px", printBackground: true });
await mk.setContent(LONG_HTML);
const LONG = await mk.pdf({ format: "A4", printBackground: true });
await mk.setContent(BARS_HTML);
const BARS = await mk.pdf({ width: "1280px", height: "720px", printBackground: true });
await mk.setContent(HANDOUT_HTML);
const FOUR = await mk.pdf({ width: "1144px", height: "824px", printBackground: true });
await mk.setContent(PAPER_HTML);
const PAPER = await mk.pdf({ format: "A4", printBackground: true });
await mk.setContent(`<body style="margin:0"><canvas id="c" width="800" height="1100"></canvas><script>const g=c.getContext("2d");g.fillStyle="#eee";g.fillRect(0,0,800,1100);g.fillStyle="#333";g.font="28px serif";for(let i=0;i<20;i++)g.fillText("A page of a book, photographed",80,90+i*48)</script></body>`);
const SCAN = await mk.pdf({ width: "800px", height: "1100px", printBackground: true });

// ---------- a course site, and a stand-in claude.ai ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-figs-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const sse = (text) => {
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Math.random().toString(36).slice(2, 8)}`, model: "claude-haiku-5-5-20261001" } })}\n\n`;
  for (const p of text.match(/.{1,16}/gs)) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};
const bodies = []; // every question claude.ai got
const uploads = []; // every picture: { type, bytes }
let uploadsWork = true;
const FILES = { "/files/week2.pdf": SLIDES, "/files/paper.pdf": PAPER, "/files/scan.pdf": SCAN, "/files/long.pdf": LONG, "/files/bars.pdf": BARS, "/files/four.pdf": FOUR };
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
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-figs-")), {
  ...(process.env.MARGIN_BROWSER ? { executablePath: process.env.MARGIN_BROWSER } : { channel: "chromium" }),
  headless: true,
  viewport: { width: 1440, height: 860 },
  ...(shots ? { deviceScaleFactor: 2 } : {}),
  ...(process.env.DARK ? { colorScheme: "dark" } : {}),
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP school.example:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors", "--disable-features=DisableLoadExtensionCommandLineSwitch"],
});
const sw = ctx.serviceWorkers().find(ours) || (await ctx.waitForEvent("serviceworker", { predicate: ours }));
const extId = sw.url().split("/")[2];
await waitFor(async () => ctx.pages().some((p) => /welcome|popup/.test(p.url())), 4000);
const page = await ctx.newPage();
for (const p of ctx.pages()) if (p !== page) await p.close();
await sw.evaluate(() => chrome.storage.local.set({ web: true, onboarded: true, pageEngine: "claude" }));
page.on("pageerror", (e) => ok(false, "no errors on the page", e.message));
page.on("console", (m) => m.type() === "error" && !/favicon|ERR_|net::|status of/.test(m.text()) && ok(false, "no errors in the console", m.text()));
const stored = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((r) => r[key]), k);
const shot = async (name) => shots && (await wait(450), await page.screenshot({ path: path.join(shots, `figs-${name}.png`) }));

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
const allWords = (n) => page.evaluate((n) => [...document.querySelectorAll(`.page[data-page="${n}"] .textLayer span`)].map((s) => s.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.right, r.top, r.bottom]), n);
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
// what's in an uploaded picture: its size, the green frame, and the dots in some places
const look = async ({ type, bytes } = {}) =>
  bytes &&
  mk.evaluate(async ([type, b64]) => {
    const img = await createImageBitmap(await (await fetch(`data:${type};base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const { data: d } = g.getImageData(0, 0, c.width, c.height);
    const like = (i, r, gg, b) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - gg) + Math.abs(d[i + 2] - b) < 40;
    const at = (hit) => { let l = 1e9, t = 1e9, r = -1, b = -1, n = 0; for (let i = 0; i < d.length; i += 4) if (hit(i)) { const x = (i / 4) % c.width, y = (i / 4 / c.width) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); n++; } return n > 20 ? { l, t, r, b, n } : null; }; // prettier-ignore
    return { w: c.width, h: c.height, frame: at((i) => like(i, 0, 177, 64)), arrow: at((i) => like(i, 237, 125, 49)), circle: at((i) => like(i, 192, 0, 0)), gap: at((i) => like(i, 140, 140, 140)) };
  }, [type, bytes.toString("base64")]);

// ---------- 1. point at a table: a soft frame, and a small "Ask" in its corner ----------
await open("week2.pdf");
ok(/^Double-click a line, or a graph\.\s+An empty spot: the whole page\./.test(await page.locator("#hint").innerText()), "the first time, a quiet line says what to do: double-click a line, a graph, or an empty spot", await page.locator("#hint").innerText());
await goTo(2);
const table = await figure(2);
ok(table.kind === "table" && (await figs(2)).length === 1, "Margin finds the table on the slide, and nothing else", await figs(2));
{
  const head = await words(2, "Frequency table");
  const last = await words(2, "12");
  ok(head && last && table.left <= head.left && table.top <= head.top + 1 && table.bottom >= last.bottom && table.right >= last.right && table.width < 460, "...all of it, with the words above it, not the rest of the slide", { table, head, last });
}
ok(!(await ask()) && table.seen === 0, "nothing shows on it by itself");
await pointAt(table.x, table.y);
const button = await waitFor(ask, 3000);
await wait(250);
ok(button && (await figs(2))[0].seen > 0.2, "point at it: it gets a soft frame and a small Ask", { button, seen: (await figs(2))[0].seen });
ok(button && button.top >= table.top - 40 && button.bottom < table.top + 60 && near(button.right, table.right, 80), "...in its top right corner", { button, table });
ok(button && !(await allWords(2)).some(([l, r, t, b]) => l < button.right && r > button.left && t < button.bottom && b > button.top), "...never on top of its words", button);
await shot("1-point-at-a-table");
await page.mouse.move(button.x, button.y, { steps: 12 });
await wait(400);
ok(!!(await ask()), "go to the button: it waits for you");
await page.mouse.move(300, 420, { steps: 3 });
ok(await waitFor(async () => !(await ask()) && (await figs(2))[0].seen < 0.02, 1500), "leave it: frame and button are gone");
{
  const w = await words(2, "average of the two");
  await pointAt(w.x, w.y);
  await wait(400);
  ok(!(await ask()), "point at words: nothing shows, you double-click those");
}
await page.mouse.move(table.x, table.y);
await page.mouse.move(table.x + 20, table.y);
await page.mouse.move(300, 420);
await wait(350);
ok(!(await ask()), "just passing over it shows nothing");

// ---------- 2. press Ask, press Enter ----------
await pointAt(table.x, table.y);
await waitFor(ask, 3000);
{
  const b = await ask();
  await page.mouse.click(b.x, b.y);
}
const q1 = await box_();
const page2 = await page.locator('.page[data-page="2"]').boundingBox();
ok(q1.title === "Ask about this table" && q1.typing, "press it: the question box is open, ready to type in", q1);
ok(q1.left >= page2.x + page2.width && q1.top < table.bottom && q1.bottom > table.top - 20, "...beside the slide, level with the table", { q1, table });
ok(!q1.picture && q1.height < 190, "...small: the table itself is right there, no copy of it", q1);
ok((await figs(2))[0].seen > 0.7 && !(await ask()), "the table keeps its frame, the button goes", await figs(2));
ok((await M(".wires path").count()) > 0, "and a fine line joins the two");
await shot("2-question-box");
const a1 = await send();
ok(await waitFor(async () => (await M(".card .title").first().innerText()) === "The two modes", 6000), "just Enter: the answer comes beside it");
ok(!(await M(".card .pic").evaluateAll((all) => all.some((x) => x.getClientRects().length))), "a note beside its table doesn't repeat the table");
await shot("3-answer");
{
  const its = () => M(".card").last().evaluate((c) => { const p = c.querySelector(".pic canvas"); return { big: c.classList.contains("big"), picture: !!p && p.classList.contains("on") && p.checkVisibility() }; }); // prettier-ignore
  await M(".card .title").last().hover({ position: { x: 16, y: 8 } });
  await M('.card [data-act="expand"]').last().click();
  await waitFor(async () => (await its()).picture, 3000);
  const big = await its();
  await page.keyboard.press("Escape");
  await wait(600);
  const back = await its();
  ok(big.big && big.picture && !back.big && !back.picture, "make it bigger, and its table is in it", { big, back });
}

// ---------- 3. what the AI gets ----------
const p1 = a1.prompt;
ok(/about a table in it/.test(p1) && /The PDF: "Week 2: Describing data" \(https:\/\/school\.example\/files\/week2\.pdf\)/.test(p1), "the AI knows it's a table in this PDF, by its name");
ok(/I'm studying the slides of a lecture/.test(p1) && /\[p\. 2: Mean, median and mode\]\n⟦the table I mean is on this slide⟧/.test(p1) && /It's on p\. 2 of 5, “Mean, median and mode”\./.test(p1) && /\[p\. 5: What to remember\]\n[^[]*outliers/.test(p1), "...on which slide, with the words of the whole lecture, slide by slide with its title", p1.slice(0, 1500));
ok(/<the_table>[^<]*Frequency table\nx\s+Frequency\s+Cumulative\n[^<]*6\s+3\s+6\n7\s+1\s+7/.test(p1), "...and its numbers, row by row", (p1.match(/<the_table>[\s\S]*?<\/the_table>/) || [])[0]);
ok(/My question about the table: What does this table show/.test(p1) && /Write in the language of the PDF/.test(p1), "just Enter asks what the table shows, answered in the lecture's language");
ok(uploads.length === 1 && uploads[0].type === "image/png" && (a1.files || []).length === 1, "and a picture goes along", { n: uploads.length, type: (uploads[0] || {}).type, files: a1.files });
{
  const pic = (await look(uploads[0])) || {};
  const half = pic.gap && (pic.gap.t + pic.gap.b) / 2;
  ok(pic.w <= 1568 && pic.h <= 1568 && pic.w * pic.h > 9e5, "...big and sharp", pic);
  ok(pic.circle && pic.gap && pic.circle.t < pic.gap.b && /at the top, and below it the whole slide/.test(p1), "...the table at the top, with the red circle the lecturer drew", pic);
  ok(pic.frame && pic.frame.r - pic.frame.l < 0.5 * pic.w && pic.arrow && pic.arrow.b > pic.frame.t, "...and below it the whole slide, a green frame around the table, so an arrow from elsewhere makes sense", { pic, half });
}

// ---------- 4. it's there next time ----------
const KEY = "margin-web:https://school.example/files/week2.pdf";
const kept = await waitFor(async () => (await stored(KEY)) || null, 4000);
const note = kept && kept.notes[0];
ok(note && note.page === 2 && note.pic.is === "table" && /^data:image/.test(note.pic.thumb || "") && note.quote === "Table on page 2", "it's saved by itself, with its place and a small picture for Your notes", note && { ...note.pic, thumb: (note.pic.thumb || "").length, quote: note.quote });
{
  const t = note && note.pic.thumb ? await mk.evaluate(async (u) => { const b = await createImageBitmap(await (await fetch(u)).blob()); return b.width / b.height; }, note.pic.thumb) : 0; // prettier-ignore
  ok(near(t, table.width / table.height, 0.05), "...of just the table", { t, is: table.width / table.height });
}
await page.reload();
await ready();
await goTo(2);
ok(await waitFor(async () => (await figs(2)).length === 1 && (await figs(2))[0].seen > 0.3 && (await M(".card").count()) === 1, 6000), "open the PDF again: the note is back, and its table has its frame", await figs(2));
{
  const c = await M(".card").first().boundingBox();
  const t = await figure(2);
  ok(c && c.x >= page2.x + page2.width && c.y < t.bottom && c.y + c.height > t.top - 20, "...beside it", { c, t });
}

// ---------- 5. a graph: double-click it, or click it to open its note ----------
await goTo(3);
const chart = await figure(3);
ok(chart.kind === "drawing" && (await figs(3)).length === 1, "a graph drawn with lines is found too", await figs(3));
{
  const [five, year, legend] = [await words(3, "5"), await words(3, "2024"), await words(3, "Costs")];
  const holds = (w) => w && w.left > chart.left && w.right < chart.right && w.top > chart.top && w.bottom < chart.bottom;
  ok(holds(five) && holds(year) && holds(legend) && chart.width < 660, "...all of it: the numbers up its side, the years, the legend", { chart, five, year, legend });
}
await page.mouse.dblclick(chart.x + 10, chart.top + 0.3 * chart.height);
const q2 = await box_();
ok(q2.title === "Ask about this graph" && q2.typing, "double-click a graph: ask about it, at once", q2);
await esc();
ok(await waitFor(async () => !(await asking()) && (await figs(3))[0].seen < 0.02, 1500), "Esc: gone, frame too (it fades)", await figs(3));
{
  const w = await words(3, "2022");
  await page.mouse.dblclick(w.x, w.y);
  ok((await box_()).title === "Ask about this graph", "double-click a number on its axis: you mean the graph", await asking());
}
const a2 = await send("When was the peak?");
ok(/about a graph in it/.test(a2.prompt) && /My question about the graph: When was the peak\?/.test(a2.prompt) && /Write in the language my question is in/.test(a2.prompt), "your own question goes along as you wrote it");
{
  const w = await words(3, "stayed below");
  await page.mouse.dblclick(w.x, w.y);
  const q = await box_();
  ok(/^Sales went up again in 2024/.test(q.title), "the words beside it: that line, as always", q.title);
  await esc();
}
{
  const its = M('.card:has-text("Sales beat costs")');
  await its.locator(".title").click({ position: { x: 16, y: 10 } }); // (fold it)
  await waitFor(async () => (await its.locator(".body").count()) && (await its.getAttribute("class")).includes("folded"), 2000);
  await wait(400);
  const c = await figure(3); // (it may have been scrolled)
  await page.mouse.click(c.x, c.top + 0.3 * c.height);
  ok(await waitFor(async () => !(await its.getAttribute("class")).includes("folded"), 2000), "click a graph that has a note: its note opens");
  await shot("4-graph");
}

// ---------- 5b. a line of words on a slide: the AI sees the slide too, when there's something to see on it ----------
await goTo(3);
{
  const line = async (n, t) => {
    const w = await words(n, t);
    await page.mouse.dblclick(w.x, w.y);
    return box_();
  };
  await line(3, "went up again");
  const n = uploads.length;
  const a = await send();
  const seen = (await look(uploads[n])) || {};
  ok(uploads.length === n + 1 && (a.files || []).length === 1 && /The slide is attached to this message as a picture, with a green frame \(mine\) around my part\./.test(a.prompt), "a line beside a graph: its slide goes along as a picture", { uploads: uploads.length - n, files: a.files });
  ok(near(seen.w / seen.h, 16 / 9, 0.02) && seen.w > 1500 && seen.frame && seen.frame.l > 0.5 * seen.w && seen.frame.r < 0.95 * seen.w && seen.frame.t > 0.24 * seen.h && seen.frame.b < 0.5 * seen.h, "...the whole slide, sharp, with a green frame around your line", seen);
  ok(/\[p\. 3: Sales and costs\]/.test(a.prompt) && /⟦Sales went up again in 2024, while the costs stayed below their peak\.⟧/.test(a.prompt) && /It's on p\. 3 of 5, “Sales and costs”\./.test(a.prompt), "...and its words are marked in the lecture's text");
  const its = M(".card").last();
  await its.locator(".field textarea").fill("And in 2023?");
  await its.locator(".field textarea").press("Enter");
  await waitFor(async () => /And in 2023\?/.test(bodies.at(-1).prompt), 15000);
  await waitFor(async () => !(await M(".card.busy").count()), 15000);
  ok(uploads.length === n + 1 && !(bodies.at(-1).files || []).length, "a follow-up doesn't send it again", uploads.length - n);
  await its.locator('[data-act="del"]').click();
  // it can't be sent: the question goes without it, and the AI isn't told to look at it
  uploadsWork = false;
  await line(3, "stayed below");
  const b = await send();
  ok(/⟦Sales went up/.test(b.prompt) && !/attached to this message/.test(b.prompt) && !(b.files || []).length && !(await M(".card").last().locator(".err, .nopic").count()), "the picture can't be sent: the answer comes all the same", b.prompt.slice(-900));
  uploadsWork = true;
  await M(".card").last().locator('[data-act="del"]').click();
  await goTo(5);
  await line(5, "follows outliers");
  const c = await send();
  ok(uploads.length === n + 1 && !/attached to this message/.test(c.prompt), "a slide with only words: its words are enough", uploads.length - n);
  await M(".card").last().locator('[data-act="del"]').click();
  // ChatGPT and Gemini count your pictures: there, only a formula or what you ask about itself goes as one
  await sw.evaluate(async () => {
    self.__asks = [];
    chrome.runtime.onMessage.addListener((m) => void (m && m.type === "page-ask" && self.__asks.push({ picture: !!m.image, prompt: m.fullPrompt })));
    await chrome.storage.local.set({ pageEngine: "chatgpt" });
  });
  await wait(300);
  await goTo(3);
  await line(3, "went up again");
  await page.keyboard.press("Enter");
  const d = await waitFor(() => sw.evaluate(() => self.__asks[0]), 5000);
  ok(d && !d.picture && /⟦Sales went up/.test(d.prompt) && !/attached to this message/.test(d.prompt), "with ChatGPT it goes without one: it counts your pictures", d && { picture: d.picture });
  await M(".card").last().locator('[data-act="del"]').click();
  await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "claude" }));
  await wait(500);
  for (const p of ctx.pages()) if (p !== page) await p.close();
  await page.bringToFront();
}

// ---------- 6. a photo, and a whole slide ----------
await goTo(4);
const pic = await figure(4);
ok(pic.kind === "picture" && near(pic.width / pic.height, 1.6, 0.1), "a photo is found", await figs(4));
await pointAt(pic.x, pic.y);
await waitFor(ask, 3000);
{
  const b = await ask();
  ok(b && b.left > pic.left && b.right < pic.right && b.top > pic.top, "its Ask is inside its corner", { b, pic });
  await shot("5-photo");
  await page.mouse.click(b.x, b.y);
}
ok((await box_()).title === "Ask about this picture", "it says picture", await asking());
await esc();
await goTo(5);
await wait(300);
ok((await figs(5)).length === 0, "a slide with only words has nothing to point at", await figs(5));
{
  const p = await page.locator('.page[data-page="5"]').boundingBox();
  const w = await words(5, "outliers");
  await page.mouse.dblclick(w.x, w.bottom + 5);
  await wait(300);
  const by = await asking();
  await esc();
  ok(by && /^The mean follows/.test(by.title), "a double-click just under a line: that line, not the whole slide", by);
  await page.mouse.dblclick(p.x + p.width * 0.5, p.y + p.height * 0.62);
  const q = await box_();
  ok(q.title === "Ask about this slide" && (await figs(5))[0].width > p.width - 3, "double-click an empty spot: ask about the whole slide", { q, figs: await figs(5) });
  const a = await send();
  const seen = (await look(uploads.at(-1))) || {};
  ok(/about one slide\./.test(a.prompt) && /It's p\. 5 of 5, “What to remember”\./.test(a.prompt) && /⟦this is the slide I mean⟧/.test(a.prompt) && /My question about the slide: What is this about, and what should I take from it\?/.test(a.prompt), "just Enter asks what it's about, and what to take from it");
  ok(near(seen.w / seen.h, 16 / 9, 0.02) && !seen.frame, "a picture of the slide goes along, as it is", seen);
  ok(await waitFor(async () => !(await ask()), 500), "no button on it: you didn't point at a graph");
}

// ---------- 7. the picture can't be sent: the AI knows, and so do you ----------
await goTo(4);
uploadsWork = false;
{
  const f = await figure(4);
  await page.mouse.dblclick(f.x, f.y);
  await box_();
  const n = bodies.length;
  await page.keyboard.press("Enter");
  await waitFor(async () => bodies.length > n, 25000);
  await waitFor(async () => !(await M(".card.busy").count()), 15000);
  const last = M(".card").last();
  await waitFor(async () => await last.locator(".nopic").count(), 20000);
  const says = await last.innerText();
  ok(/The picture couldn't be sent\. This answer comes from the words in it and around it\./.test(says) && !(await last.locator(".err").count()) && (await last.locator(".a").innerText()).length > 20, "a picture that can't be sent: you still get an answer, and the note says so", says);
  if (bodies.length > n) ok(/couldn't be attached as a picture/.test(bodies.at(-1).prompt) && !/Look at it closely/.test(bodies.at(-1).prompt), "...the AI is told so, not to look at it", bodies.at(-1).prompt.slice(-900));
  await last.locator('[data-act="del"]').click();
}
uploadsWork = true;

// ---------- 8. zoom: the frame stays on its graph; the button goes ----------
await goTo(3);
{
  const f = await figure(3);
  await pointAt(f.x, f.y);
  await waitFor(ask, 3000);
  const had = await ask();
  await page.keyboard.press("Control+Equal");
  await wait(60);
  const gone = !(await ask());
  await wait(500);
  const w = await words(3, "Legend").catch(() => null);
  const [g, year] = [await figure(3), await words(3, "2024")];
  ok(had && gone, "zoom: the button goes at once", { had, gone });
  ok(g.width > f.width * 1.03 && year.right < g.right && year.bottom < g.bottom && year.top > g.top && !w, "...and the frame is still right on its graph", { f, g, year });
  await page.keyboard.press("Control+0");
  await wait(400);
}

// ---------- 9. another PDF dropped on this one ----------
{
  await page.evaluate(async (b64) => {
    const file = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "paper.pdf", { type: "application/pdf" });
    const data = new DataTransfer();
    data.items.add(file);
    for (const type of ["dragenter", "dragover", "drop"]) document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
  }, PAPER.toString("base64"));
  await waitFor(() => page.evaluate(() => document.getElementById("name").textContent === "A small study"), 6000);
  await ready();
  await wait(1200);
  ok((await M(".card").count()) === 0 && (await page.locator(".fig.noted, .fig.on").count()) === 0, "drop another PDF on it: the notes and frames of the first aren't put on it", { cards: await M(".card").count(), frames: await page.locator(".fig.noted, .fig.on").count() });
}

// ---------- 10. a paper: the graph by itself, with its caption ----------
await open("paper.pdf");
{
  const f = await figure(1);
  await page.mouse.dblclick(f.x, f.y);
  ok((await box_()).title === "Ask about this graph", "a graph in a paper", await asking());
  const n = uploads.length;
  const a = await send();
  const seen = (await look(uploads[n])) || {};
  ok(/Its caption: Figure 1: sales and costs per year/.test(a.prompt), "its caption goes along");
  ok(!seen.frame && near(seen.w / seen.h, f.width / f.height, 0.1) && seen.w > 1200 && /It's attached to this message as a picture\./.test(a.prompt), "and the graph by itself, big: a page of small print says nothing more", seen);
}

// ---------- 10b. small windows: the question box is always where you can see it ----------
for (const [w, h, what] of [[1440, 380, "the top of a graph is out of view"], [700, 380, "...also when there's no room beside the page"], [700, 860, "a narrow window"]]) {
  await page.setViewportSize({ width: w, height: h });
  await open("paper.pdf");
  await figure(1);
  await page.evaluate((by) => { const f = document.querySelector(".fig").getBoundingClientRect(); scrollTo(0, scrollY + f.top - by); }, h < 500 ? -90 : 200); // prettier-ignore
  await wait(400);
  const f = await figure(1);
  await page.mouse.dblclick(f.x, Math.min(f.bottom - 60, h - 90));
  const q = await box_();
  ok(q.typing && q.top >= 48 && q.bottom <= h && (h > 500 || f.top < 0), `${what}: the question box is in view`, { q, f });
  await shot(`6-small-${w}-${h}`);
  if (w === 700) {
    const a = await send();
    await wait(500);
    const c = await M(".card").last().evaluate((c) => (({ left, right, top, bottom }) => ({ left, right, top, bottom }))(c.getBoundingClientRect()));
    ok(a.prompt && c.left >= 0 && c.right <= w && c.top >= 48 && c.bottom <= h, "...and so is the answer", c);
    await shot(`7-small-answer-${h}`);
  }
}
await page.setViewportSize({ width: 1440, height: 860 });

// ---------- 11. a scan: a page is a picture ----------
await open("long.pdf");
{
  const f = await figure(1);
  const [head, last] = [await words(1, "Generic"), await words(1, "With its degrees")];
  ok(f.kind === "table" && head && last && f.top <= head.top && f.bottom >= last.bottom && (await figs(1)).length === 1, "a paper's long table, with only three lines and texts that wrap: found, all of it", { f, head, last });
}
await open("bars.pdf");
await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer span'));
await wait(900);
ok((await figs(1)).length === 0, "a slide's title bar, under other bars, is no picture", await figs(1));
await goTo(2);
await wait(900);
ok((await figs(2)).length === 0, "...nor is the logo in the menu down its side", await figs(2));
await goTo(3);
await figure(3);
{
  const says = async (t) => { const w = await words(3, t); await page.mouse.dblclick(w.left + 12, (w.top + w.bottom) / 2); await box_(); const q = (await asking() || {}).title || ""; await esc(); return q; }; // prettier-ignore
  const got = [await says("Messenger"), await says("The end")];
  ok(got[0] === "Messenger RNA" && got[1] === "The end", "a scheme: a double-click on a box's words asks about that box, and a label is only itself", got);
}
await open("four.pdf");
{
  await figure(1);
  await wait(400);
  const list = await figs(1);
  const text = await words(1, "Nobody knows");
  const at = await page.evaluate(() => { const r = document.querySelector('.page[data-page="1"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); // prettier-ignore
  ok(list.length === 2 && list.every((f) => f.top > at.y || f.top > text.bottom) && list.some((f) => f.x < at.x && f.y < at.y) && list.some((f) => f.x > at.x && f.y > at.y), "a handout, four slides on a page: only the two graphs, without the text above them", { list, text, at });
}
await open("scan.pdf");
{
  ok(/Double-click a page to ask about it\./.test(await page.locator("#hint").innerText()), "a scan has no words: a quiet line says to double-click a page", await page.locator("#hint").innerText());
  const p = await page.locator('.page[data-page="1"]').boundingBox();
  await waitFor(async () => (await figs(1)).length, 5000);
  await pointAt(p.x + p.width / 2, p.y + 300);
  await wait(400);
  ok(!(await ask()), "no button follows you over it");
  await page.mouse.dblclick(p.x + p.width / 2, p.y + 300);
  ok((await box_()).title === "Ask about this page", "double-click it: ask about the page", await asking());
  ok(!(await page.locator("#hint").evaluate((e) => e.classList.contains("on"))), "the line has done its work");
  const n = uploads.length;
  const a = await send();
  const seen = (await look(uploads[n])) || {};
  ok(/\[p\. 1\]\n⟦this is the page I mean⟧/.test(a.prompt) && near(seen.w / seen.h, 800 / 1100, 0.02) && uploads[n].bytes.length < 1.2e6, "the page goes along as a picture the AI can read", { seen, size: (uploads[n] || { bytes: "" }).bytes.length });
}

// ---------- 12. a finger can't point: a tap shows the button ----------
await open("week2.pdf");
{
  await goTo(3);
  const f = await figure(3);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: f.x, y: f.y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const b = await waitFor(ask, 2000);
  ok(!!b, "with a finger: tap a graph, and Ask shows");
  if (b) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x, y: b.y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  ok((await box_()).title === "Ask about this graph", "tap that: the question box", await asking());
}

await maker.close();
await ctx.close();
server.close();
