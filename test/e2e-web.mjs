// Ask Margin on any website (mocked, offline): highlight text on a stand-in news site,
// tap Ask Margin, and the answer comes from a stand-in claude.ai, asked from a
// background claude.ai tab. Also: what is (and isn't) sent, notes coming back after a
// reload, follow-ups, Explain simply, sensitive pages, "not on this site", and the welcome page.
// Run: node test/e2e-web.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..");
// The browser can't click its own permission prompt in a test, so this copy of Margin has
// "every website" granted from the start (as if you'd said yes on the welcome page).
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const sse = (text) => {
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Math.random().toString(36).slice(2, 8)}`, model: "claude-haiku-5-5-20261001" } })}\n\n`;
  for (const p of text.match(/.{1,16}/gs)) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};
// A picture for the mock article (a harbour at dusk), made here as a PNG: no files to keep around.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function png(w, h, px) {
  const row = w * 3 + 1;
  const raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = px(x / w, y / h);
      raw.set([r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v)))), y * row + 1 + x * 3);
    }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const harbour = (u, v) => {
  const horizon = 0.6;
  const sun = Math.hypot((u - 0.68) * 1.6, v - 0.47);
  if (v < horizon) {
    let c = mix([34, 46, 92], [246, 158, 96], Math.pow(v / horizon, 1.6));
    if (sun < 0.07) c = [255, 222, 160];
    else if (sun < 0.2) c = mix([255, 200, 140], c, (sun - 0.07) / 0.13);
    // boats: hulls and masts on the water line
    for (const bx of [0.16, 0.3, 0.42]) {
      if (u > bx && u < bx + 0.09 && v > horizon - 0.05 + (u - bx) * 0.05 && v < horizon) c = [24, 26, 40];
      if (Math.abs(u - (bx + 0.045)) < 0.003 && v > horizon - 0.3 && v < horizon) c = [24, 26, 40];
    }
    return c;
  }
  let c = mix([40, 60, 98], [14, 24, 46], (v - horizon) / (1 - horizon));
  if (Math.abs(u - 0.68) < 0.04 + (v - horizon) * 0.25 && Math.sin(v * 260) > 0.2) c = mix(c, [245, 170, 110], 0.75);
  return c;
};
const PICS = {
  "/img/harbour-640.png": png(640, 400, harbour),
  "/img/harbour-1280.png": png(1280, 800, harbour),
  "/img/icon-share.png": png(24, 24, () => [120, 120, 120]),
};
const uploads = []; // pictures uploaded to the stand-in claude.ai: { path, type, size }
let pasteMode = "ok"; // "slow": ChatGPT shows a pasted picture only after 4.5 s
let uploadMode = "ok"; // "ok", "newer" (only the /api/organizations/… upload works), "perchat" (only the per-chat one), "broken" (none works)
let busyOnce = false; // the next answer asked for gets "busy" (409), like a side chat answering in another tab
const bodies = [];
let drop = false; // the connection is gone: nothing gets through
let refusedFor = ""; // ...the model that one asked for
let refuse = null; // [status, answer]: claude.ai says no to the next question
let apiBroken = false; // claude.ai's API "changed": Margin must still answer, by typing in its tab
const creates = [];
const createBodies = []; // what Margin sent to make each chat
let refuseIncognito = false; // claude.ai won't make incognito chats
let chatList = []; // what claude.ai lists as your chats
const deletes = [];
const inflight = new Set(); // chats answering right now
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  if (drop) return void setTimeout(() => req.socket.destroy(), (req.url || "").endsWith("/completion") ? 600 : 0);
  const host = req.headers.host || "";
  const p = new URL(req.url, "https://x").pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  let raw = "";
  const bytes = [];
  req.on("data", (c) => ((raw += c), bytes.push(c)));
  req.on("end", () => {
    if (host.startsWith("cdn.example")) {
      // another site's pictures (no CORS headers: a page can show them but not read them)
      const img = PICS[p];
      if (!img) return res.writeHead(404), res.end();
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(img);
    }
    if (host.startsWith("claude.ai")) {
      // a picture pasted into claude.ai's chat box is uploaded first; the message points to it
      if (/\/upload(-file)?$/.test(p) && req.method === "POST") {
        const size = Buffer.concat(bytes).length;
        const type = (raw.match(/name="file"[^\r\n]*\r\nContent-Type: (image\/[\w+.-]+)/i) || [])[1] || "";
        const works = uploadMode === "ok" || (uploadMode === "newer" && p === "/api/organizations/org-1/upload") || (uploadMode === "perchat" && p.endsWith("/wiggle/upload-file"));
        const id = `f1e5a7e0-0000-4000-8000-${String(uploads.length + 1).padStart(12, "0")}`;
        uploads.push({ path: p, type, size, ok: works, org: /name="orgUuid"/.test(raw), id });
        if (!works) return json(404, { error: { type: "not_found", message: "Not found" } });
        return json(200, { success: true, file_uuid: id, file_kind: "image", file_name: "picture" });
      }
      if (p.startsWith("/__mock/")) {
        const f = path.join(src, "vendor/katex", path.basename(p));
        res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
        return res.end(fs.readFileSync(f));
      }
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (p.endsWith("/chat_conversations") && req.method === "GET") {
        // newest first, a page at a time (limit/offset), like claude.ai
        const q = new URL(req.url, "https://x").searchParams;
        const off = +q.get("offset") || 0;
        const sorted = [...chatList].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
        return json(200, sorted.slice(off, off + (+q.get("limit") || 50)));
      }
      if (/\/chat_conversations\/[^/]+$/.test(p) && req.method === "DELETE") {
        const id = p.split("/").pop();
        deletes.push(id);
        chatList = chatList.filter((c) => c.uuid !== id);
        return res.writeHead(204), res.end();
      }
      if (p.endsWith("/chat_conversations") && req.method === "POST") {
        const b = JSON.parse(raw);
        if (b.is_temporary && refuseIncognito) return json(400, { error: { message: "is_temporary: not allowed" } });
        creates.push(b.name);
        createBodies.push(b);
        return json(200, { uuid: b.uuid, name: b.name, ...(b.is_temporary ? { is_temporary: true } : {}) });
      }
      if (p.endsWith("/completion")) {
        if (apiBroken) return json(400, { error: { message: "unknown field" } });
        if (refuse) {
          const [status, says] = refuse;
          refuse = null;
          refusedFor = JSON.parse(raw).model || "";
          return json(status, says);
        }
        // like claude.ai: one answer at a time per chat; a second one meanwhile gets 409
        const conv = p.split("/").slice(-2)[0];
        if (inflight.has(conv) || busyOnce) return (busyOnce = false), json(409, { error: { type: "conflict", message: "A response is already being generated" } });
        inflight.add(conv);
        res.on("finish", () => inflight.delete(conv));
        const b = JSON.parse(raw);
        b.conv = conv;
        bodies.push(b);
        const simple = /My question about that part: Explain this simply/.test(b.prompt);
        if (b.prompt.includes("<page>")) {
          setTimeout(() => {
            res.writeHead(200, { "content-type": "text/event-stream" });
            res.end(sse("- The central bank kept rates the same.\n- Inflation is falling toward its goal.\n- Markets expect cuts next year.\n\nWhy it matters: mortgages may get cheaper."));
          }, 1500); // slow enough to close it while it is still answering
          return;
        }
        const mine = b.prompt.match(/My answer: (.*)/);
        const text = /My question about that part: FORMULA/.test(b.prompt)
          ? "A mortgage's monthly payment is\n\n$$M = P\\,\\frac{r(1+r)^n}{(1+r)^n - 1}$$\n\nso a lower rate $r$ makes $M$ smaller. A deposit of $5 and $10 stays money. Per month it's (\\alpha=\\frac{r}{12}).\n\nSubject: Economics\nNote title: The mortgage payment formula"
          : (b.files || []).length
          ? "I can see the picture: fishing boats in a harbour at dusk, with the sun low over the water.\n\nSubject: History\nNote title: The old harbour at dusk"
          : /Test me on this part/.test(b.prompt)
          ? "Why might an inverted yield curve make people expect the central bank to **cut** rates?\nA) Long rates are high\nB) Markets expect a slowdown\nC) Banks lend more\nAnswer: B\nWhy: An inverted curve means markets see slower growth ahead."
          : mine
            ? /slow|recession|fall/i.test(mine[1]) ? "✓ Right. Markets expect a slowdown, so rates are expected to fall." : "✗ Not quite. It's about expecting a slowdown: rates are expected to fall."
            : b.parent_message_uuid.startsWith("00000000")
          ? simple
            ? "It means short-term rates are above long-term ones, which usually signals that people expect rates to fall.\n\nNote title: What an inverted yield curve means"
            : "An **inverted yield curve** means short-term bonds pay more than long-term ones. A *narrowing* inversion suggests markets expect the central bank to cut rates.\n\nSubject: Economics\nNote title: Yield curve inversion, explained"
          : "Picture borrowing for one year costing more than for ten. That's an inversion.\n\nNote title: Yield curve inversion, simply";
        setTimeout(() => {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.end(sse(text));
        }, /SLOWLY/.test(b.prompt) ? 2500 : 400);
        return;
      }
      if (p.startsWith("/api/")) return json(200, {});
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(fs.readFileSync(path.join(here, "mock-claude.html")));
    }
    if (host.startsWith("chatgpt.com")) {
      if (p.startsWith("/__mock/")) {
        const f = path.join(src, "vendor/katex", path.basename(p));
        res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
        return res.end(fs.readFileSync(f));
      }
      res.writeHead(200, { "content-type": "text/html" });
      const gpt = fs.readFileSync(path.join(here, "mock-chatgpt.html"), "utf8");
      return res.end(pasteMode === "slow" ? gpt.replace("<head>", "<head><script>window.__slowPaste = true</script>") : gpt);
    }
    if (p.startsWith("/own/")) {
      const f = path.join(src, "vendor/katex/fonts", path.basename(p));
      res.writeHead(fs.existsSync(f) ? 200 : 404, { "content-type": "font/woff2" });
      return res.end(fs.existsSync(f) ? fs.readFileSync(f) : "");
    }
    res.writeHead(200, { "content-type": "text/html" });
    if (p.startsWith("/courses/")) {
      // a course page; on Canvas's own host, even one whose text sits in an <article>
      const course = fs.readFileSync(path.join(here, "mock-course.html"), "utf8");
      return res.end(host.startsWith("school.instructure.com") ? course.replace('<div class="user_content">', '<article class="user_content">').replace("</div>\n</div>\n</body>", "</article>\n</div>\n</body>") : course);
    }
    if (p.endsWith("/own-formulas")) {
      // a page with formulas of its own: it has one of their fonts, and another one that can't be had
      const css = "@font-face { font-family: KaTeX_Main; src: url(/own/KaTeX_Main-Regular.woff2); } @font-face { font-family: KaTeX_Math; font-style: italic; src: url(/own/gone.woff2); } h1 { font-family: KaTeX_Main; } h1::after { content: 'x'; font: italic 16px KaTeX_Math; }";
      return res.end(fs.readFileSync(path.join(here, "mock-article.html"), "utf8").replace("</head>", `<style>${css}</style></head>`));
    }
    res.end(fs.readFileSync(path.join(here, p.startsWith("/posts/") ? "mock-post.html" : p.startsWith("/jobs/") ? "mock-job.html" : p.startsWith("/wiki/") ? "mock-encyclopedia.html" : p.includes("harbour") ? "mock-pictures.html" : "mock-article.html")));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
// --picture-shot: a sharp (2x) picture of a picture note, saved to test/out/picture-note.png (or $MARGIN_SHOT_DIR)
const pictureShot = process.argv.includes("--picture-shot");
const shotFile = path.join(process.env.MARGIN_SHOT_DIR || path.join(here, "out"), "picture-note.png");
if (pictureShot) fs.mkdirSync(path.dirname(shotFile), { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ...(pictureShot ? { deviceScaleFactor: 2 } : {}),
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP chatgpt.com:443 127.0.0.1:${port},MAP news.example:443 127.0.0.1:${port},MAP www.mybank.example:443 127.0.0.1:${port},MAP www.google.com:443 127.0.0.1:${port},MAP cdn.example:443 127.0.0.1:${port},MAP school.instructure.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const shots = process.argv.includes("--shots") ? path.join(here, "out") : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = async (p, name) => shots && (await p.waitForTimeout(450), await p.screenshot({ path: path.join(shots, `web-${name}.png`) }));
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && extra !== undefined ? `  ${JSON.stringify(extra)}` : ""}`);
  if (!c) process.exitCode = 1;
};
let sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = sw.url().split("/")[2];
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
// Margin's home is the AI chats: on other websites it's off until you turn it on in Settings
{
  const reg = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map((x) => x.id));
  const menu = () => sw.evaluate(() => new Promise((r) => chrome.contextMenus.update("summarise", {}, () => r(!chrome.runtime.lastError))));
  ok(!(await reg()).includes("margin-page") && !(await menu()), "websites: off by default (nothing runs there, no right-click item)");
  await sw.evaluate(() => chrome.storage.local.set({ web: true }));
  for (let i = 0; i < 30 && !(await reg()).includes("margin-page"); i++) await new Promise((r) => setTimeout(r, 100));
  ok((await reg()).includes("margin-page"), "websites: one switch in Settings turns it on");
}
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
page.on("console", (m) => /error/i.test(m.type()) && console.log("CONSOLE", m.text()));
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
await page.goto("https://news.example/2026/12/rates?utm_source=secret#comments");
const M = (sel) => page.locator("margin-page").locator(sel);
const done = (card) => card.and(M(".card:not(.busy)")).locator(".turns").waitFor({ timeout: 10000 }).catch(() => {}); // (its answer is all there)
await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 }).catch(() => {});
ok((await page.locator("margin-page").count()) === 1, "Margin is on the news site (every website is on)");

// highlight "yield curve inversion" by dragging over it
async function dragSelect(text, inSel = "#p2", back = false) {
  const box = await page.evaluate(
    ([t, s]) => {
      const p = document.querySelector(s);
      const node = [...p.childNodes].find((n) => n.nodeType === 3 && n.data.includes(t));
      const i = node.data.indexOf(t);
      const r = document.createRange();
      r.setStart(node, i);
      r.setEnd(node, i + 1);
      const a = r.getBoundingClientRect();
      r.setStart(node, i + t.length - 1);
      r.setEnd(node, i + t.length);
      const b = r.getBoundingClientRect();
      return { x1: a.left + 1, y1: a.top + a.height / 2, x2: b.right - 1, y2: b.top + b.height / 2 };
    },
    [text, inSel]
  );
  const [from, to] = back ? [{ x: box.x2, y: box.y2 }, { x: box.x1, y: box.y1 }] : [{ x: box.x1, y: box.y1 }, { x: box.x2, y: box.y2 }];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  return to;
}
// how far the Ask Margin button is from a point (0 = touching it)
const gapTo = async (loc, pt) => {
  const b = await loc.boundingBox();
  return b ? Math.hypot(Math.max(b.x - pt.x, pt.x - (b.x + b.width), 0), Math.max(b.y - pt.y, pt.y - (b.y + b.height), 0)) : 1e9;
};
// MARGIN_PICTURES_ONLY=1: just the picture notes (at the end of this file)
if (process.env.MARGIN_PICTURES_ONLY) {
  await pictureTests();
  await ctx.close();
  server.close();
  process.exit();
}
{
  // dragged backwards, bottom-right to top-left over several lines: the button is by the mouse, not at the far end
  await page.setViewportSize({ width: 700, height: 800 });
  const end = await dragSelect("Officials pointed to a narrowing of the yield curve inversion as a sign that markets expect rate cuts next year. Core inflation", "#p2", true);
  const lines = await page.evaluate(() => getSelection().getRangeAt(0).getClientRects().length);
  const gap = await gapTo(M(".pill"), end);
  ok(lines >= 2 && gap < 40, "dragging backwards over several lines: Ask Margin shows up right by your mouse", { lines, gap });
  await page.evaluate(() => getSelection().removeAllRanges());
  const fwd = await dragSelect("Officials pointed to a narrowing of the yield curve inversion as a sign that markets expect rate cuts next year. Core inflation");
  ok((await gapTo(M(".pill"), fwd)) < 40, "and dragging forwards too");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => getSelection().removeAllRanges());
}
// a study session is on (IDEAS step 10): the website note goes into it too
await sw.evaluate(() => chrome.storage.local.set({ sessions: MarginSessions.start(null, "Rates reading", Date.now(), "web-s") }));
await dragSelect("yield curve inversion");
ok(await M(".pill .ask").isVisible(), "highlighting text shows a small Ask Margin button");
await shot(page, "1-pill");
ok((await page.evaluate(() => getSelection().toString())) === "yield curve inversion", "your highlight is untouched");
await M(".pill .ask").click();
await M(".card .field textarea").waitFor();
ok(await M(".card .field textarea").evaluate((el) => el.getRootNode().activeElement === el), "the question box opens, ready to type");
await shot(page, "2-ask");
await page.keyboard.type("What does this mean?");
await page.keyboard.press("Enter");
await M('.card .a:has-text("inverted yield curve")').waitFor({ timeout: 40000 });
ok(true, "the answer arrives in a note beside the text");
await page.waitForTimeout(500);
await shot(page, "3-note");
ok((await M(".card .title").innerText()).includes("Yield curve inversion, explained"), "the note gets a clean title");
ok(!(await M(".card .a").innerText()).includes("Note title"), "the title line isn't left in the answer");
ok(!(await M(".card .a").innerText()).includes("Subject"), "...nor the subject line");
ok(/write "Subject:"/.test((bodies[0] || {}).prompt || ""), "the note asks for a subject, to sort it in your backup folder");
await page.waitForTimeout(400);
const savedWeb = await sw.evaluate(() => chrome.storage.local.get("margin-web:https://news.example/2026/12/rates"));
ok(savedWeb["margin-web:https://news.example/2026/12/rates"].notes[0].subject === "Economics", "the website note is saved with its subject (Economics)");
{
  const sess = (await sw.evaluate(() => chrome.storage.local.get("sessions"))).sessions;
  const ref = sess && sess.list[0] && sess.list[0].notes[0];
  ok(sess.list[0].notes.length === 1 && ref.key === "margin-web:https://news.example/2026/12/rates" && ref.site === "web" && savedWeb["margin-web:https://news.example/2026/12/rates"].notes[0].session === "web-s", "a website note goes into the study session that's on", sess);
  await sw.evaluate(() => chrome.storage.local.get("sessions").then((r) => chrome.storage.local.set({ sessions: MarginSessions.end(r.sessions) })));
}
const card = await M(".card").boundingBox();
const para = await page.locator("#p2").boundingBox();
ok(card.x > para.x + para.width, `the note sits beside the paragraph, not on top of it (note x=${Math.round(card.x)}, text ends ${Math.round(para.x + para.width)})`);
ok(page === ctx.pages().find((p) => p.url().includes("news.example")) && (await page.evaluate(() => document.visibilityState)) === "visible", "the news page stays in front");
ok(ctx.pages().some((p) => p.url().startsWith("https://claude.ai/")), "Claude was asked from a background claude.ai tab");
const b0 = bodies[0] || { prompt: "" };
ok(b0.prompt.includes("<the_part_i_mean>\nyield curve inversion\n</the_part_i_mean>"), "sent: exactly what you highlighted");
ok(b0.prompt.includes("Core inflation, which strips out food and energy"), "sent: the paragraph around it");
ok(b0.prompt.includes("Central bank holds rates") && b0.prompt.includes("https://news.example/2026/12/rates"), "sent: the page's title and address");
ok(!b0.prompt.includes("utm_source") && !b0.prompt.includes("secret") && !b0.prompt.includes("#comments"), "not sent: the part of the address after ? or #");
ok(b0.prompt.includes("Mortgage rates") && b0.prompt.includes("⟦yield curve inversion⟧"), "sent: the whole page, with your words marked where they are");
ok(creates.length === 1 && creates[0] === "✎ Margin notes", "it goes into the one shared side chat, not a new chat each time");
ok(createBodies[0] && createBodies[0].is_temporary === true && !createBodies[0].project_uuid, "that side chat is incognito: claude.ai keeps it out of your chat list");

// a follow-up continues the same branch
await M(".card .field textarea").fill("simpler?");
await page.keyboard.press("Enter");
await M('.card .a:has-text("Picture borrowing")').waitFor({ timeout: 20000 });
ok(bodies.length === 2 && !bodies[1].parent_message_uuid.startsWith("00000000"), "a follow-up continues the note's own thread");

// notes stay with the page
await page.waitForTimeout(400);
await page.reload();
await M(".card").first().waitFor({ timeout: 8000 });
ok((await M(".card").count()) === 1, "after a reload the note is back");
ok(await M(".card").evaluate((c) => c.classList.contains("folded")), "...folded, so the page is calm");
ok(await page.evaluate(() => CSS.highlights.get("margin-note")?.size === 1), "...and its text is softly highlighted again");
await M(".card .title").click();
ok(await M('.card .a:has-text("Picture borrowing")').isVisible(), "click its title to open it");

// "Explain simply", one tap
await dragSelect("Core inflation, which strips out food and energy");
await M(".pill .ask").click();
{
  await page.waitForTimeout(500); // (it's open)
  // where its capitals are: the baseline (an empty box stands on it), less half their height
  const off = await M(".card.asking .more button").first().evaluate((b) => {
    const mark = b.appendChild(Object.assign(document.createElement("i"), { style: "display:inline-block;width:0;height:0" }));
    const g = document.createElement("canvas").getContext("2d");
    const s = getComputedStyle(b);
    g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const r = b.getBoundingClientRect();
    const d = mark.getBoundingClientRect().bottom - g.measureText("H").actualBoundingBoxAscent / 2 - (r.top + r.height / 2);
    mark.remove();
    return d;
  });
  ok(Math.abs(off) < 1.2, `the words on its small buttons sit in the middle of them (${off.toFixed(1)} px off)`);
}
await M('.more button:has-text("Explain simply")').click();
await M('.card .a:has-text("short-term rates are above")').waitFor({ timeout: 20000 });
await page.waitForTimeout(500);
await shot(page, "4-simple");
ok(/My question about that part: Explain this simply/.test(bodies[bodies.length - 1].prompt), "Explain simply: one tap asks it");
ok(/Write in the language of the page, even though these instructions are in English/.test(bodies.at(-1).prompt) && bodies.some((b) => /Write in the language my question is in/.test(b.prompt)), "a question you only tapped is in English: its answer is in the page's language all the same; what you type, in the language you type it in");
{
  const labels = await M(".card").first().locator(".more button").allInnerTexts();
  ok(labels.join("|") === "Simpler|More detail|Is that true?" && (await M('[data-act="quiz"]').count()) === 0, `website notes get reading buttons, no Test me (${labels.join(", ")})`);
}

// Formulas in a website note are typeset, as in the chats. KaTeX goes into the page only once a
// note there has a formula, into Margin's own space (the page can't see it), and its fonts are
// handed over as data, so the page never loads (or can detect) Margin's files.
{
  const katexIn = () => sw.evaluate(async () => {
    const [t] = await chrome.tabs.query({ url: "https://news.example/*" });
    const [r] = await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => typeof katex });
    return r.result;
  });
  ok((await katexIn()) === "undefined", "maths: nothing extra is loaded on a page until a note has a formula");
  ok(/write it in LaTeX as \\\(\.\.\.\\\) inline/.test(bodies[0].prompt), "maths: website questions ask for formulas in delimiters every site keeps");
  const extReqs = [];
  page.on("request", (r) => r.url().startsWith("chrome-extension://") && extReqs.push(r.url()));
  await dragSelect("Mortgage rates have already started", "article p:nth-of-type(4)");
  await M(".pill .ask").click();
  await M(".card .field textarea").last().fill("FORMULA for this?");
  await page.keyboard.press("Enter");
  const mcard = M(".card").last();
  await mcard.locator(".a .katex-display").waitFor({ timeout: 30000 }).catch(async () => console.log("DIAG maths:", await mcard.innerText().catch(() => "?")));
  await page.waitForTimeout(600);
  const m = await mcard.evaluate((c) => ({
    display: c.querySelectorAll(".a .katex-display").length,
    inline: c.querySelectorAll(".a .katex").length,
    raw: [...c.querySelectorAll(".a .tex-src")].map((e) => e.textContent),
    lost: !!c.querySelector('.a .katex[data-tex="\\\\alpha=\\\\frac{r}{12}"]'),
    text: c.querySelector(".a").innerText,
    font: getComputedStyle(c.querySelector(".a .katex")).fontFamily,
  }));
  ok(m.display === 1 && m.inline >= 3 && !m.raw.length, `maths: the formula is typeset, display and inline (${JSON.stringify({ ...m, text: undefined })})`);
  ok(m.text.includes("$5 and $10"), "maths: prices stay prices");
  ok(m.lost && !/\\/.test(m.text), "maths: a formula whose signs got lost is typeset too");
  ok(await page.evaluate(() => document.fonts.check("16px KaTeX_Main") && document.fonts.check("italic 16px KaTeX_Math") && [...document.fonts].some((f) => f.family.replace(/"/g, "") === "KaTeX_Main" && f.status === "loaded")), "maths: KaTeX's own fonts are in use");
  ok(!extReqs.length && (await page.evaluate(() => typeof window.katex)) === "undefined", `maths: the page itself never loads Margin's files or sees KaTeX (${extReqs.slice(0, 2)})`);
  ok((await katexIn()) === "object", "maths: ...it's loaded once a note needs it");
  await mcard.evaluate((c) => c.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await shot(page, "4b-maths");
  await mcard.locator('[data-act="del"]').click();
  await page.waitForTimeout(300);
  // A page with formulas of its own keeps its fonts (with every new one the browser works out the whole page again,
  // half a second on a long one); only what it hasn't got, or can't get, is Margin's
  const own = await ctx.newPage();
  await own.goto("https://news.example/2026/12/own-formulas");
  await own.waitForFunction(() => [...document.fonts].map((f) => f.status).join() === "loaded,error");
  const O = (s) => own.locator("margin-page").locator(s);
  const para = await own.locator("article p").nth(2).boundingBox();
  await own.mouse.dblclick(para.x + 90, para.y + 12);
  await O(".card .field textarea").waitFor();
  await own.keyboard.type("FORMULA for this?");
  await own.keyboard.press("Enter");
  await O(".card .a .katex-display").waitFor({ timeout: 30000 }).catch(() => {});
  await own.waitForTimeout(600);
  const has = await own.evaluate(() => {
    const l = [...document.fonts].map((f) => [f.family.replace(/"/g, ""), f.style, f.weight, f.status].join(" "));
    return { main: l.filter((f) => /^KaTeX_Main normal (400|normal) /.test(f)), math: l.filter((f) => /^KaTeX_Math italic (400|normal) /.test(f)), n: l.length };
  });
  ok(has.main.length === 1 && has.math.length === 2 && has.math.some((f) => f.endsWith("loaded")) && has.n === 21, `maths: a page with formulas of its own keeps its fonts, and Margin adds what's missing (${JSON.stringify(has)})`);
  await O('.card [data-act="del"]').first().click();
  await own.close();
  await page.bringToFront();
}

// A word you don't know: double-click it. Its line's question box opens at once, as in the chats
// (more in test/e2e-web-lines.mjs), and the first button asks what that word means here
{
  const asked = async (n) => {
    for (let i = 0; i < 40 && (bodies.length <= n || !/My question about that part: What does this mean here\?/.test(bodies[bodies.length - 1].prompt)); i++) await page.waitForTimeout(250);
    const { prompt } = bodies[bodies.length - 1];
    await M(".card:not(.busy) .turns").last().waitFor({ timeout: 10000 }).catch(() => {});
    return (prompt.match(/<the_part_i_mean>\n([\s\S]*?)\n<\/the_part_i_mean>/) || [])[1] + (/My question about that part: What does this mean here\?/.test(prompt) ? "?" : "");
  };
  const pt = await page.evaluate(() => {
    const p = document.querySelector("article p:nth-of-type(1)");
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && n.data.includes("policy"));
    const r = document.createRange();
    const i = node.data.indexOf("policy");
    r.setStart(node, i);
    r.setEnd(node, i + 6);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.mouse.dblclick(pt.x, pt.y);
  await page.waitForTimeout(300);
  const card = M(".card").last();
  ok((await M(".pill").count()) === 0 && (await card.locator(".field textarea").evaluate((el) => el.getRootNode().activeElement === el)), "double-clicking a line opens its question box at once, ready to type (no button in between)");
  const chips = await card.locator(".more button").allInnerTexts();
  ok(chips[0] === "What does “policy” mean?", `...and the first button asks about the word you double-clicked (${chips.join(", ")})`);
  let n = bodies.length;
  await card.locator(".more button").first().click();
  const got = await asked(n);
  ok(got === "policy?", `...what it means here, with the paragraph around it (${got})`);
  // a word you drag over: the button first, as with any other text
  await dragSelect("inflation", "article p:nth-of-type(1)");
  await M(".pill .ask").click();
  const chips2 = await M(".card").last().locator(".more button").allInnerTexts();
  ok(chips2[0] === "What does it mean?", `for a word or short term you select, the first button is What does it mean? (${chips2.join(", ")})`);
  n = bodies.length;
  await M(".card").last().locator(".field textarea").press("Enter");
  const got2 = await asked(n);
  ok(got2 === "inflation?", `...and Enter on its own asks that too (${got2})`);
}

// "not on this site"
await dragSelect("labour market", "article p:nth-of-type(1)");
await M(".pill .no").click();
await page.waitForTimeout(300);
await dragSelect("widely expected", "article p:nth-of-type(3)");
ok((await M(".pill").count()) === 0, "after ✕ the button doesn't show up on this site again");
ok((await sw.evaluate(() => chrome.storage.local.get("pageOff"))).pageOff["news.example"] === true, "...remembered for this site only");

// sensitive pages: never offered by itself
await sw.evaluate(() => chrome.storage.local.set({ pageOff: {} }));
for (const url of ["https://news.example/account/login", "https://www.mybank.example/"]) {
  await page.goto(url);
  await page.waitForTimeout(700);
  await dragSelect("widely expected", "article p:nth-of-type(3)");
  ok((await M(".pill").count()) === 0, `not offered on ${url}`);
}

// Summarise this page: one tap (toolbar button), a summary note beside the headline
await page.goto("https://news.example/2026/12/rates?utm_source=secret");
await page.waitForTimeout(700);
const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: "https://news.example/*" }))[0].id);
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${extId}/src/popup.html`);
await pop.evaluate((id) => chrome.runtime.sendMessage({ type: "summarise-tab", tabId: id }), tabId);
await pop.close();
await page.bringToFront();
await M('.card .a:has-text("Why it matters")').waitFor({ timeout: 20000 });
const sp = bodies[bodies.length - 1].prompt;
ok(sp.includes("Mortgage rates have already started") && sp.includes("labour market remained tight"), "summary: reads the whole article");
ok(!sp.includes("utm_source"), "summary: still no query string sent");
ok((await M(".card .title").last().innerText()).includes("Summary of this article"), "summary: a note called Summary of this article");
const sb = await M(".card").last().boundingBox();
const h1 = await page.locator("h1").boundingBox();
ok(Math.abs(sb.y - h1.y) < 40, `summary: pinned beside the headline (note y=${Math.round(sb.y)}, headline y=${Math.round(h1.y)})`);
await shot(page, "8-summary");
await page.waitForTimeout(400);
const saved = await sw.evaluate(() => chrome.storage.local.get("margin-web:https://news.example/2026/12/rates"));
const sn = saved["margin-web:https://news.example/2026/12/rates"].notes.find((n) => n.kind === "summary");
ok(sn && !sn.context, "summary: saved with the page, without a copy of the whole page");
ok((await M(".sumchip").count()) === 0, "summary chip: gone once the page has a summary");

// One tap: the "Summarise" chip beside the headline (no right-click, no toolbar)
await M(".card").last().locator('[data-act="del"]').click();
await page.waitForTimeout(300);
ok((await M(".card").count()) === 0 || !(await M('.card .title:has-text("Summary of this article")').count()), "summary: × closes it");
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok(await M(".sumchip .ask").isVisible(), "summary chip: a Summarise button sits by the headline of an article");
const chipBox = await M(".sumchip").boundingBox();
const h1Box = await page.locator("h1").boundingBox();
ok(chipBox && chipBox.y > h1Box.y - 10 && chipBox.y < h1Box.y + h1Box.height && chipBox.x > h1Box.x, `summary chip: right beside the headline (chip ${Math.round(chipBox?.x)},${Math.round(chipBox?.y)})`);
await shot(page, "9-chip");
// close it while it's still answering: the late answer mustn't bring it back
let sumCount = bodies.length;
await M(".sumchip .ask").click();
await M('.card .title:has-text("Summary of this article")').waitFor({ timeout: 4000 });
await M(".card").last().locator('[data-act="del"]').click();
await page.waitForTimeout(2500);
ok(bodies.length > sumCount, "summary chip: one tap asks for the summary");
ok((await M('.card .title:has-text("Summary of this article")').count()) === 0, "summary: × while it's still answering closes it for good");
// and it works normally
await M(".sumchip .ask").waitFor({ timeout: 4000 });
await M(".sumchip .ask").click();
await M('.card .a:has-text("Why it matters")').waitFor({ timeout: 20000 });
ok(true, "summary chip: the summary arrives beside the headline");
// pin it: it stays on screen as you scroll down the page
await M(".card").last().locator('[data-act="pin"]').click();
await page.evaluate(() => { document.body.style.minHeight = "4000px"; scrollTo(0, 2500); });
await page.waitForTimeout(500);
const pinned = await M(".card").last().boundingBox();
ok(pinned && pinned.y >= 0 && pinned.y + 40 < 900, `summary: pinned, it stays on screen as you scroll (y=${Math.round(pinned?.y)})`);
await shot(page, "10-pinned");
await page.reload();
await M(".card").last().waitFor({ timeout: 8000 });
await page.evaluate(() => { document.body.style.minHeight = "4000px"; scrollTo(0, 2500); });
await page.waitForTimeout(500);
const pinned2 = await M('.card:has-text("Summary of this article")').boundingBox();
ok(pinned2 && pinned2.y >= 0 && pinned2.y < 900, "summary: still pinned after a reload");
await page.evaluate(() => scrollTo(0, 0));
await M(".card").last().hover(); // (at rest a pinned note only shows its pin)
await M(".card").last().locator('[data-act="del"]').click();
await page.waitForTimeout(300);
ok((await M('.card .title:has-text("Summary of this article")').count()) === 0, "summary: × closes a finished summary too");
// you can say no to the chip, once, everywhere; a slip of the mouse is undone from the message
await M(".sumchip").waitFor({ timeout: 4000 });
await M(".sumchip").hover();
await M(".sumchip .no").click();
await page.waitForTimeout(300);
const hiddenSays = await M(".toast").innerText().catch(() => "");
await M(".toast button", { hasText: "Undo" }).click().catch(() => {});
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok(/toolbar/i.test(hiddenSays) && (await M(".sumchip .ask").count()) === 1 && (await sw.evaluate(() => chrome.storage.local.get("summaryChip"))).summaryChip === true, "summary chip: ✕ says where Summarise still is, and Undo brings the button back", hiddenSays);
await M(".sumchip").hover();
await M(".sumchip .no").click();
await page.waitForTimeout(300);
ok((await M(".sumchip").count()) === 0 && (await sw.evaluate(() => chrome.storage.local.get("summaryChip"))).summaryChip === false, "summary chip: ✕ hides it everywhere");
await page.reload();
await page.waitForTimeout(1500);
ok((await M(".sumchip").count()) === 0, "...and it stays hidden");
await sw.evaluate(() => chrome.storage.local.set({ summaryChip: true }));
await page.waitForTimeout(1500);
ok((await M(".sumchip").count()) === 1, "...until you switch it back on in Settings");
// not on pages that aren't articles
await page.goto("https://news.example/account/login");
await page.waitForTimeout(1500);
ok((await M(".sumchip").count()) === 0, "summary chip: never on a sign-in page");
// it says what it would summarise, and only where a summary makes sense
await page.goto("https://news.example/2026/12/rates");
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok((await M(".sumchip .ask").innerText().catch(() => "")).trim() === "Summarise this article", "summary chip: on a news story it says \"Summarise this article\"");
await page.goto("https://news.example/2026/12/rates?s=09&q=share");
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok((await M(".sumchip .ask").innerText().catch(() => "")).trim() === "Summarise this article", "summary chip: still there on a story opened from a shared link (?s=…&q=…)");
for (const [url, what] of [["https://www.google.com/", "Google's front page"], ["https://www.google.com/search?q=interest+rates", "a Google search"], ["https://news.example/search?q=rates", "a site's search results"], ["https://news.example/", "a site's front page"], ["https://news.example/courses/101/pages/week-3", "a course page full of text (no sign it's an article)"], ["https://school.instructure.com/courses/101/pages/week-3", "a course on Canvas, even with its text in an <article>"]]) {
  await page.goto(url);
  await page.waitForTimeout(1800);
  ok((await M(".sumchip").count()) === 0, `summary chip: not on ${what}, where a summary makes no sense`);
}
// a post on a social site (like LinkedIn) that changes as you click: the button stays
await page.goto("https://news.example/posts/ana-diaz-a-year-of-data-work");
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok((await M(".sumchip .ask").innerText().catch(() => "")).trim() === "Summarise this post", "summary chip: on a social post it says \"Summarise this post\"");
await page.click("#open");
await page.waitForTimeout(3000);
ok((await M(".sumchip .ask").count()) === 1, "...and it stays when you open the comments (the page changes under it)");
await page.goto("https://news.example/posts/ana-diaz-a-year-of-data-work?comments=1");
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok((await M(".sumchip .ask").count()) === 1, "...and it's there on a post whose short comments come first");
await page.goto("https://news.example/jobs/data-analyst");
await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
ok((await M(".sumchip .ask").innerText().catch(() => "")).trim() === "Summarise this job ad", "summary chip: on a job ad it says \"Summarise this job ad\"");
// the right-click menu names the page before you right-click (Chrome builds the menu as it opens:
// changing it on the right-click itself comes too late)
{
  await sw.evaluate(() => {
    globalThis.__menuTitles = [];
    if (globalThis.__menuHooked) return;
    globalThis.__menuHooked = true;
    const update = chrome.contextMenus.update.bind(chrome.contextMenus);
    chrome.contextMenus.update = (id, props, cb) => {
      if (id === "summarise" && props && props.title) globalThis.__menuTitles.push(props.title);
      return update(id, props, cb);
    };
  });
  const menuTitle = async (url) => {
    await page.goto(url);
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(100);
      const t = await sw.evaluate(() => globalThis.__menuTitles.at(-1) || "");
      if (t && i > 12) return t;
    }
    return sw.evaluate(() => globalThis.__menuTitles.at(-1) || "");
  };
  const onArticle = await menuTitle("https://news.example/2026/12/rates");
  const onJob = await menuTitle("https://news.example/jobs/data-analyst");
  const onSearch = await menuTitle("https://www.google.com/search?q=interest+rates");
  ok(onArticle === "Summarise this article with Margin" && onJob === "Summarise this job ad with Margin" && onSearch === "Summarise this page with Margin", `right-click menu: names the page as soon as it's open, before any right-click (${onArticle} / ${onJob} / ${onSearch})`);
  await page.goto("https://news.example/jobs/data-analyst"); // (back to the job ad for the next checks)
  await M(".sumchip .ask").waitFor({ timeout: 4000 }).catch(() => {});
}
{
  const before = bodies.length;
  await M(".sumchip .ask").click();
  await M('.card .title:has-text("Summary of this job ad")').waitFor({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(800);
  const sp = (bodies[before] || { prompt: "" }).prompt;
  ok(/I'm reading this job ad/.test(sp) && /It's a job ad: cover the role, employer, place, pay/.test(sp), "...and the summary covers what matters in a job ad (role, employer, place, pay, how to apply)", sp.slice(0, 200));
  await M(".card").last().locator('[data-act="del"]').click();
  await page.waitForTimeout(300);
}
// the keyboard shortcut
const cmds = await sw.evaluate(() => chrome.commands.getAll());
ok(cmds.some((c) => c.name === "summarise-page" && /S$/.test(c.shortcut || "")), `a keyboard shortcut summarises the page (${(cmds.find((c) => c.name === "summarise-page") || {}).shortcut})`);

// More detail, then Background: one tap each
{
  await page.goto("https://news.example/2026/12/rates");
  const card = M(".card").first();
  await card.waitFor({ timeout: 5000 });
  if (await card.evaluate((c) => c.classList.contains("folded"))) await card.locator('[data-act="fold"]').click();
  {
    const n = bodies.length;
    await card.hover();
    await card.locator('.more button:has-text("More detail")').click();
    await card.locator('.more button:has-text("Background")').waitFor({ timeout: 10000 }).catch(() => {});
    const asked = (bodies[n] || { prompt: "" }).prompt;
    ok(bodies.length === n + 1 && /more detail/i.test(asked) && !/one or two short sentences/.test(asked), "More detail: one tap, and the answer isn't held to a sentence or two", asked.slice(-500));
    ok(/Stay in the language of your last answer/.test(asked), "...in the language of the answer before it", asked.slice(-500));
  }
  const sent = bodies.length;
  await card.hover();
  await card.locator('.more button:has-text("Background")').click();
  await done(card);
  ok(bodies.length === sent + 1 && /what led up to it/.test(bodies[bodies.length - 1].prompt), "Background: one tap asks what's behind it");
  ok((await page.locator("margin-page").locator('[data-act="examples"], [data-act="quiz"]').count()) === 0, "no Examples or Test me on website notes");
  // Study mode: the popup on this page offers its study sheet; the sheet sorts the notes, tested ones by their last result
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
  const news = await sw.evaluate(async () => (await chrome.tabs.query({ url: "https://news.example/*" }))[0]);
  const pp = await ctx.newPage();
  await pp.setViewportSize({ width: 380, height: 700 }); // the size of the toolbar popup
  await pp.addInitScript((t) => {
    const q = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (o) => (o && o.active ? Promise.resolve([t]) : q(o));
  }, news);
  await pp.goto(`chrome-extension://${extId}/src/popup.html`);
  const sh = pp.locator("#sheetHere");
  await sh.waitFor({ timeout: 5000 }).catch(() => {});
  const shText = (await sh.isVisible().catch(() => false)) ? await sh.innerText() : "";
  const opened = ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null);
  if (shText) await sh.click();
  const sheetPage = await opened;
  await pp.close().catch(() => {});
  ok(/Study sheet for this page · \d+ note/.test(shText) && sheetPage && /sheet\.html#margin-web/.test(sheetPage.url()), `popup on a website, in Study mode: Study sheet for this page (${shText})`);
  if (sheetPage) {
    await sheetPage.locator("h2").first().waitFor({ timeout: 5000 }).catch(() => {});
    const heads = await sheetPage.locator("h2").allInnerTexts();
    const title = await sheetPage.locator("#title").innerText();
    const titles = await sheetPage.locator(".note .t").allInnerTexts();
    ok(heads.length > 0 && /Study sheet · .+/.test(title) && !/your chat/.test(title), `website study sheet: the page's title, the notes sorted (${heads.map((h) => h.split(" ")[0]).join(", ")})`);
    ok(titles.length > 0 && !titles.some((t) => /background|examples/i.test(t)), `...and a one-tap question never renames a note (${titles.join(" | ")})`);
    await sheetPage.close();
  }
  await sw.evaluate(() => chrome.storage.local.remove(["studyMode", "studyPick"]));
}

// "Use Margin on any website": one switch in Settings turns all of it off, and back on
{
  await page.goto("https://news.example/2026/12/rates");
  await M(".card").first().waitFor({ timeout: 5000 }).catch(() => {});
  const notesBefore = await M(".card").count();
  const shown = () => page.evaluate(() => { const h = document.querySelector("margin-page"); return !!h && getComputedStyle(h).display !== "none"; });
  const menuThere = () => sw.evaluate(() => new Promise((r) => chrome.contextMenus.update("summarise", {}, () => r(!chrome.runtime.lastError))));
  ok(notesBefore > 0 && (await menuThere()), `switch: on by default (${notesBefore} notes [${(await M(".card .title").allInnerTexts()).join(" | ")}] on the page, right-click items there)`);
  const set = await ctx.newPage();
  await set.goto(`chrome-extension://${extId}/src/popup.html`);
  ok(await set.locator("#web").isChecked(), "switch: Settings shows Use Margin on any website, on");
  // Windows' high contrast: no shadows, no tints
  await set.emulateMedia({ forcedColors: "active" });
  await set.waitForTimeout(300);
  const hc = await set.evaluate(() => {
    const line = (q) => ((c) => c.outlineStyle === "solid" && parseFloat(c.outlineWidth) >= 1)(getComputedStyle(document.querySelector(q)));
    const on = document.querySelector("#web");
    return { choice: line("#length .thumb"), off: line("#studyMode"), on: getComputedStyle(on).backgroundColor !== getComputedStyle(on, "::after").backgroundColor };
  });
  ok(hc.choice && hc.off && hc.on, "Settings in Windows' high contrast: you see which choice is picked and which switches are on", hc);
  await set.emulateMedia({ forcedColors: "none" });
  await set.locator("#more > summary").click();
  ok((await set.locator("#everywhere").isVisible()) && (await set.locator("#sumChip").isVisible()) && (await set.locator("#engine").isVisible()), "switch: its details are under More settings");
  await set.locator("label:has(#web)").click();
  await set.waitForTimeout(400);
  ok((await sw.evaluate(() => chrome.storage.local.get("web"))).web === false, "switch: turning it off is saved");
  ok(!(await set.locator("#everywhere").isVisible()) && !(await set.locator("#sumChip").isVisible()) && !(await set.locator("#engine").isVisible()), "switch: turned off, its details go");
  await page.bringToFront();
  await page.waitForTimeout(600);
  ok(!(await shown()) && !(await page.evaluate(() => CSS.highlights.has("margin-note"))), "switch off: notes and highlights leave the page");
  ok(!(await menuThere()), "switch off: no right-click items");
  await dragSelect("yield curve inversion");
  await page.waitForTimeout(300);
  ok((await M(".pill").count()) === 0, "switch off: highlighting text offers nothing");
  const asks = bodies.length;
  const tid = await sw.evaluate(async () => (await chrome.tabs.query({ url: "https://news.example/*" }))[0].id);
  await set.evaluate((id) => chrome.runtime.sendMessage({ type: "summarise-tab", tabId: id }), tid);
  await page.waitForTimeout(1500);
  ok(bodies.length === asks, "switch off: Summarise (toolbar or shortcut) does nothing");
  await page.reload();
  await page.waitForTimeout(1500);
  ok(!(await shown()) && (await M(".card").count()) === 0, "switch off: still nothing after a reload");
  ok(!!(await sw.evaluate(() => chrome.storage.local.get("margin-web:https://news.example/2026/12/rates")))["margin-web:https://news.example/2026/12/rates"], "switch off: your website notes stay saved");
  await set.bringToFront();
  await set.locator("label:has(#web)").click();
  await set.waitForTimeout(400);
  ok(await set.locator("#everywhere").isVisible(), "switch on: the website settings are back");
  await set.close();
  await page.bringToFront();
  await page.waitForTimeout(1200);
  ok((await shown()) && (await page.evaluate(() => CSS.highlights.has("margin-note"))), "switch on: Margin is back on the page");
  ok((await M(".card").count()) === notesBefore && (await menuThere()), `switch on: notes and right-click items come back (${await M(".card").count()} notes [${(await M(".card .title").allInnerTexts()).join(" | ")}])`);
  await dragSelect("yield curve inversion");
  ok(await M(".pill .ask").isVisible(), "switch on: highlighting offers Ask Margin again");
  await page.mouse.click(5, 5);
}

// Margin installed again (or on your other computer): it has forgotten its side chat. Your
// old normal "✎ Margin notes" isn't used: a new incognito one is, so nothing new shows in your list.
// If claude.ai won't make incognito chats, the old one is used, not another new one.
{
  chatList = [
    { uuid: "ffffffff-0000-4000-8000-000000000001", name: "✎ Margin notes", project_uuid: null, updated_at: "2026-12-01T10:00:00Z" },
    { uuid: "ffffffff-0000-4000-8000-000000000002", name: "✎ Margin notes", project_uuid: "some-project", updated_at: "2026-12-03T10:00:00Z" },
    { uuid: "ffffffff-0000-4000-8000-000000000003", name: "Pythagorean theorem", project_uuid: null, updated_at: "2026-12-03T11:00:00Z" },
  ];
  await sw.evaluate(() => chrome.storage.local.remove("sideChats"));
  const made = creates.length;
  const asked = bodies.length;
  await page.goto("https://news.example/2026/12/rates");
  await page.waitForTimeout(700);
  await dragSelect("the decision had been widely expected", "article p:nth-of-type(3)");
  await M(".pill .ask").click();
  await M('.more button:has-text("Explain simply")').click();
  for (let i = 0; i < 80 && bodies.length === asked; i++) await page.waitForTimeout(250);
  ok(creates.length === made + 1 && createBodies.at(-1).is_temporary === true && (bodies[asked] || {}).conv === createBodies.at(-1).uuid, `a reinstalled Margin asks in a new incognito side chat, not your old one (${creates.length - made} new, asked in ${(bodies[asked] || {}).conv})`);
  await page.waitForTimeout(1500);
  // claude.ai refuses incognito: your "✎ Margin notes" from before, as Margin always did
  refuseIncognito = true;
  await sw.evaluate(() => chrome.storage.local.remove("sideChats"));
  const made2 = creates.length;
  const asked2 = bodies.length;
  await M('.card:not(.composer) [data-act="del"]').last().click({ force: true }).catch(() => {});
  await page.waitForTimeout(300);
  await dragSelect("the decision had been widely expected", "article p:nth-of-type(3)");
  await M(".pill .ask").click();
  await M('.more button:has-text("Explain simply")').click();
  for (let i = 0; i < 80 && bodies.length === asked2; i++) await page.waitForTimeout(250);
  ok(creates.length === made2 && (bodies[asked2] || {}).conv === "ffffffff-0000-4000-8000-000000000001", `if claude.ai won't make incognito chats, your "✎ Margin notes" from before is reused (${creates.length - made2} new, asked in ${(bodies[asked2] || {}).conv})`);
  refuseIncognito = false;
  await page.waitForTimeout(1500);
  chatList = [];
}

// Settings → Claude → tidy: the extra "✎ Margin notes" chats go, the ones in use and yours stay
{
  const c = (uuid, name, updated_at, project_uuid = null) => ({ uuid, name, updated_at, project_uuid });
  chatList = [
    c("keep-remembered", "✎ Margin notes", "2026-11-01T10:00:00Z"),
    c("keep-newest", "✎ Margin notes", "2026-12-02T10:00:00Z"),
    c("old-dupe", "✎ Margin notes", "2026-10-01T10:00:00Z"),
    c("keep-spare", "✎ Margin notes 2", "2026-12-01T10:00:00Z"),
    c("old-spare", "✎ Margin notes 2", "2026-09-01T10:00:00Z"),
    c("keep-project", "✎ Margin notes", "2026-12-01T09:00:00Z", "proj-1"),
    c("yours-1", "Pythagorean theorem", "2026-12-03T11:00:00Z"),
    c("yours-2", "My Margin notes plan", "2026-12-03T12:00:00Z"),
  ];
  // 150 from an older version (one per chat): more than one page of claude.ai's list
  for (let i = 0; i < 150; i++) chatList.push(c(`topic-${i}`, `✎ Margin notes · Difficult statistics problem ${i}`, `2026-08-${String(1 + (i % 28)).padStart(2, "0")}T10:00:00Z`));
  await sw.evaluate(() => chrome.storage.local.set({ sideChats: { _: "keep-remembered" } }));
  const set = await ctx.newPage();
  await set.goto(`chrome-extension://${extId}/src/popup.html`);
  await set.locator("#more > summary").click();
  await set.locator("#tidyCheck").click();
  await set.locator('#tidyHint:has-text("extra")').waitFor({ timeout: 30000 }).catch(() => {});
  const said = await set.locator("#tidyHint").innerText();
  ok(/152 extra Margin chats on claude\.ai \(of 156\)/.test(said) && deletes.length === 0, `tidy: counts first, deletes nothing yet ("${said}")`);
  await set.locator("#tidyGo").click();
  await set.locator('#tidyHint:has-text("Done")').waitFor({ timeout: 30000 }).catch(() => {});
  const done = await set.locator("#tidyHint").innerText();
  const left = chatList.map((x) => x.uuid).sort().join(",");
  ok(/deleted 152 chats/.test(done) && deletes.length === 152, `tidy: deletes the extra ones ("${done}")`);
  ok(left === "keep-newest,keep-project,keep-remembered,keep-spare,yours-1,yours-2", `tidy: keeps the ones Margin uses and all of yours (${left})`);
  await set.locator("#tidyCheck").click();
  await set.locator('#tidyHint:has-text("All tidy")').waitFor({ timeout: 30000 }).catch(() => {});
  ok(/All tidy/.test(await set.locator("#tidyHint").innerText()), "tidy: then all tidy");
  // once Margin's side chat outside a Project is incognito, its old normal ones there go too
  await sw.evaluate(() => chrome.storage.local.set({ sideChats: { _: "keep-remembered", _i: "an-incognito-one" } }));
  await set.locator("#tidyCheck").click();
  await set.locator('#tidyHint:has-text("extra")').waitFor({ timeout: 30000 }).catch(() => {});
  await set.locator("#tidyGo").click();
  await set.locator('#tidyHint:has-text("Done")').waitFor({ timeout: 30000 }).catch(() => {});
  const left2 = chatList.map((x) => x.uuid).sort().join(",");
  ok(left2 === "keep-project,yours-1,yours-2", `tidy: with incognito side chats, the old normal ones outside a Project go too; yours and the Project's stay (${left2})`);
  await sw.evaluate(() => chrome.storage.local.set({ sideChats: { _: "keep-remembered" } })); // (as before this check, for the next ones)
  await set.close();
  chatList = [];
}

// claude.ai's API breaks: the question is typed into the background claude.ai tab instead
apiBroken = true;
await page.goto("https://news.example/2026/12/rates");
await page.waitForTimeout(700);
await dragSelect("the decision had been widely expected", "article p:nth-of-type(3)");
await M(".pill .ask").click();
await M('.more button:has-text("Explain simply")').click();
await M('.card .a:has-text("Via the helper tab")').waitFor({ timeout: 40000 }).catch(async (e) => {
  console.log("DIAG card:", await M(".card").last().innerText().catch(() => "?"));
  for (const p of ctx.pages()) console.log("DIAG tab:", p.url());
  throw e;
});
ok((await M(".card .err").count()) === 0, "if claude.ai's API breaks, the answer still arrives (typed in the background tab)");
apiBroken = false;

// No answer: why, in plain words, and what you can do about it
await sw.evaluate(() => (pageApiBrokenUntil = 0)); // (the check above switched to typing for 5 min)
{
  const before = await sw.evaluate(() => chrome.storage.local.get("margin-web:https://news.example/2026/12/rates"));
  await page.goto("https://news.example/2026/12/rates");
  await page.waitForTimeout(700);
  const askOne = async (words, p) => {
    await dragSelect(words, `article p:nth-of-type(${p})`);
    await M(".pill .ask").click();
    await M(".card .field textarea").last().waitFor();
    await page.keyboard.type("what is that?");
    await page.keyboard.press("Enter");
  };
  // (how many notes say why by then: the one you just asked is the last of them)
  const errorNote = async (count) => {
    await page.waitForFunction((k) => document.querySelector("margin-page").shadowRoot.querySelectorAll(".card .err").length === k, count, { timeout: 20000 }).catch(() => {});
    return M(".card:has(.err)").last().evaluate((c) => ({ says: (c.querySelector(".err-msg") || c.querySelector(".err")).innerText, can: [...c.querySelectorAll(".err :is(button, a)")].map((b) => b.innerText + (b.href ? ` -> ${b.href}` : "")), left: [...c.querySelectorAll(".err :is(button, .err-msg)")].map((b) => Math.round(b.getBoundingClientRect().left)) })).catch(() => ({ says: "(no error)", can: [], left: [] }));
  };
  refuse = [429, { type: "error", error: { type: "rate_limit_error", message: JSON.stringify({ type: "exceeded_limit", resetsAt: Math.floor(Date.now() / 1000) + 900 }) } }];
  await askOne("labour market", 1);
  const limit = await errorNote(1);
  ok(/^You've hit your Claude usage limit for now\. It resets (on \w+ )?at \d+:\d\d.*\.$/.test(limit.says) && limit.can.join() === "Try again" && limit.left[0] === limit.left[1], `a usage limit: the note says when it resets (${limit.says} ${limit.can}, ${limit.left})`);
  refuse = [401, { type: "error", error: { type: "authentication_error", message: "Invalid authorization" } }];
  await askOne("one economist said", 3);
  const login = await errorNote(2);
  ok(login.says === "Log in to claude.ai in this browser." && login.can.join() === "Try again,Open claude.ai -> https://claude.ai/", `not logged in: a way there, beside Try again (${login.says} ${login.can})`);
  // "Opus", picked when that was an older one: today's is asked for. Not on your plan: your usual one answers
  await sw.evaluate(() => chrome.storage.local.set({ model: "claude-opus-5-5" }));
  refuse = [403, { type: "error", error: { type: "permission_error", message: "Your plan doesn't include this model" } }];
  const asked = bodies.length;
  await askOne("labour market", 1);
  for (let i = 0; i < 60 && bodies.length === asked; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(900);
  ok(refusedFor === "claude-opus-5-6" && bodies.length === asked + 1 && !bodies[asked].model && (await M(".card .err").count()) === 2, `your pick is always the newest of its kind; not on your plan: your usual model answers (${refusedFor}, ${bodies.length - asked} answered, ${await M(".card .err").count()} errors)`);
  await sw.evaluate(() => chrome.storage.local.remove("model"));
  // offline: said at once; asked by itself when you're back
  const n = bodies.length;
  await ctx.setOffline(true);
  await askOne("the decision had been widely expected", 3);
  const gone = await errorNote(3);
  ok(gone.says === "You're offline. Margin asks as soon as you're back." && bodies.length === n, `offline: the note says so (${gone.says})`);
  await ctx.setOffline(false);
  await page.waitForFunction(() => document.querySelector("margin-page").shadowRoot.querySelectorAll(".card .err").length === 2, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
  ok(bodies.length === n + 1 && (await M(".card .err").count()) === 2, `...back online: asked and answered without a click (${bodies.length - n} asked, ${await M(".card .err").count()} notes without an answer)`);
  // the connection drops right after you asked: never typed into a background tab, answered once it's back
  // (ChatGPT, offline from the start: no tab opens, so nothing is said about one)
  await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "chatgpt" }));
  await ctx.setOffline(true);
  await askOne("labour market", 1);
  await page.waitForTimeout(800);
  const quiet = [await M(".toast").innerText({ timeout: 300 }).catch(() => ""), (await sw.evaluate(() => chrome.storage.local.get("barExplained"))).barExplained, await M(".card:has(.turns)").last().innerText()];
  ok(!/background tab/.test(quiet[0]) && !quiet[1] && /You're offline/.test(quiet[2]), "offline, a question to ChatGPT says nothing about a background tab: none opens", quiet);
  await M(".card:has(.turns)").last().evaluate((c) => c.querySelector('[data-act="del"]').click());
  await ctx.setOffline(false);
  await sw.evaluate(() => chrome.storage.local.remove("pageEngine"));
  await page.waitForTimeout(500);
  for (const [how, wait] of [["your computer says it's offline", 3000], ["Wi-Fi without internet, for a moment", 2500], ["your question goes to ChatGPT", 4500]]) {
    const had = bodies.length;
    const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).length);
    const whole = how === "your computer says it's offline";
    const typed = /ChatGPT/.test(how); // (asked in a tab: there it's only counted by its answer)
    if (typed) await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "chatgpt" }));
    drop = true;
    await askOne(whole ? "labour market" : typed ? "the decision had been widely expected" : "one economist said", whole ? 1 : 3);
    await page.waitForTimeout(300);
    if (typed) ok(/background tab.*debugging/.test(await M(".toast").innerText({ timeout: 1000 }).catch(() => "")), "your first question to ChatGPT from a website says what the background tab and the “debugging” bar are");
    if (whole) await ctx.setOffline(true);
    await page.waitForTimeout(wait);
    const last = () => M(".card:has(.turns)").evaluateAll((cs) => cs.map((c) => ({ says: (c.querySelector(".err-msg") || {}).innerText || "", busy: c.classList.contains("busy"), text: c.innerText })).filter((c) => /what is that/.test(c.text)));
    const gone = await last();
    const waits = whole ? gone.some((c) => /^You're offline/.test(c.says)) : gone.some((c) => c.busy);
    drop = false;
    if (whole) await ctx.setOffline(false);
    for (let i = 0; i < 100 && ((!typed && bodies.length === had) || (await last()).some((c) => c.busy)); i++) await page.waitForTimeout(100);
    const after = await last();
    ok(waits && bodies.length === had + (typed ? 0 : 1) && !after.some((c) => c.busy || /offline|helper tab/i.test(c.text)) && (typed || (await sw.evaluate(async () => (await chrome.tabs.query({})).length)) === tabs), `the connection drops right after you asked (${how}): the answer comes by itself once it's back`); // prettier-ignore
    if (typed) await sw.evaluate(() => chrome.storage.local.remove("pageEngine"));
  }
  // ...and when ChatGPT has your question already (it says "Something went wrong" then)
  await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "chatgpt" }));
  await dragSelect("the decision had been widely expected", "article p:nth-of-type(3)");
  await M(".pill .ask").click();
  await M(".card.asking .field textarea").waitFor();
  await page.keyboard.type("FAILONCE is it?");
  await page.keyboard.press("Enter");
  let has = false; // (ChatGPT has it, before the line goes)
  for (let i = 0; i < 200 && !has; i++) {
    for (const p of ctx.pages()) if (/^https:\/\/chatgpt\.com/.test(p.url())) has ||= await p.evaluate(() => localStorage.getItem("failedOnce") === "1").catch(() => false);
    if (!has) await page.waitForTimeout(50);
  }
  drop = true;
  await page.waitForTimeout(8000); // (long enough for a second try without a connection to give up)
  drop = false;
  const its = () => M(".card").evaluateAll((cs) => cs.filter((c) => /FAILONCE/.test(c.innerText)).map((c) => ({ busy: c.classList.contains("busy"), err: (c.querySelector(".err-msg") || {}).innerText || "", a: (c.querySelector(".a") || {}).innerText || "" }))[0] || {});
  for (let i = 0; i < 100 && ((await its()).busy || !(await its()).a) && !(await its()).err; i++) await page.waitForTimeout(100);
  const late = await its();
  ok(has && !late.err && !late.busy && late.a.length > 20, `...also when ChatGPT already had your question (${late.err || late.a.slice(0, 60)})`);
  // Margin's tab is lost half-way through an answer: asked again by itself, but not for a note you
  // deleted (Undo: it is)
  for (const what of ["kept", "deleted", "undone"]) {
    const gptTabs = () => ctx.pages().filter((p) => /^https:\/\/chatgpt\.com\/.*temporary-chat/.test(p.url()));
    const went = async () => (await gptTabs()[0].evaluate((w) => (localStorage.getItem("went") || "").split("\n").filter((q) => q.includes(w)).length, `HALFWAY ${what}`).catch(() => 0));
    await dragSelect("the decision had been widely expected", "article p:nth-of-type(3)");
    await M(".pill .ask").click();
    await M(".card.asking .field textarea").waitFor();
    await page.keyboard.type(`HALFWAY ${what}?`);
    await page.keyboard.press("Enter");
    const card = M(".card", { hasText: `HALFWAY ${what}` }).last();
    let tab = null;
    for (let i = 0; i < 150 && !tab; i++, await page.waitForTimeout(100))
      if (/symmetric so/.test(await card.innerText({ timeout: 500 }).catch(() => ""))) for (const p of gptTabs()) if (await p.evaluate((w) => String(window.__lastQ || "").includes(w), `HALFWAY ${what}`).catch(() => false)) tab = p;
    if (what !== "kept") await card.evaluate((c) => c.querySelector('[data-act="del"]').click());
    await page.waitForTimeout(300);
    if (what === "undone") await page.locator("margin-page").getByRole("button", { name: "Undo" }).click();
    await page.waitForTimeout(300);
    if (tab) await tab.reload();
    for (let i = 0; i < 80 && (await went()) < 2; i++) await page.waitForTimeout(100);
    const whole = what === "deleted" || (await card.locator(".a", { hasText: /line up with it/ }).waitFor({ timeout: 20000 }).then(() => true, () => false));
    ok(!!tab && (await went()) === (what === "deleted" ? 1 : 2) && whole, `Margin's tab is lost half-way, the note ${what}: ${what === "deleted" ? "not asked again" : "asked again by itself, and answered"} (asked ${await went()} times)`);
  }
  await sw.evaluate(() => chrome.storage.local.remove("pageEngine"));
  await page.goto("about:blank");
  await page.waitForTimeout(300);
  await sw.evaluate((b) => chrome.storage.local.set(b), before); // (as before this check, for the next ones)
}

// A note on claude.ai itself, as you download Margin: the note and nothing to manage
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true }));
const chat = await ctx.newPage();
await chat.goto("https://claude.ai/chat/11111111-2222-4333-8444-555555555555");
await chat.waitForSelector(".font-claude-response .katex-display");
await chat.waitForTimeout(1200);
const C = (sel) => chat.locator("margin-notes").locator(sel);
const line = chat.locator(".font-claude-response p").first();
const lb = await line.boundingBox();
await chat.mouse.dblclick(lb.x + 60, lb.y + lb.height / 2);
await C(".compose textarea").waitFor();
{
  const box = await C(".compose").evaluate((c) => [...c.querySelectorAll("button, input, select, a")].filter((e) => e.checkVisibility()).map((e) => e.textContent.trim() || e.getAttribute("aria-label") || e.title));
  ok(box.length === 4 && box.slice(-3).join("|") === "Why?|Explain simply|Where's this from?" && (await C(".compose .row").count()) === 0, `the question box: a field, and three questions to tap (${box.join(", ")})`);
}
const before = bodies.length;
await chat.keyboard.type("what does this mean");
await chat.keyboard.press("Enter");
await C(".card .a").first().waitFor({ timeout: 20000 });
await chat.waitForTimeout(800);
ok(bodies.length > before && /one or two short sentences, under 40 words/.test(bodies[bodies.length - 1].prompt) && /step in a derivation, proof or calculation[^.]*up to about 80 words/.test(bodies[bodies.length - 1].prompt), "chat notes: brief answers, unless you say otherwise (a derivation step gets the few lines it needs)");
ok((await C(".card .lv-row").count()) === 0 || !(await C(".card .lv-row").first().isVisible()), "no Study mode: no red/amber/green row under the answer");
await shot(chat, "7-chat-plain");
await chat.close();

// Two website questions at once on Claude: claude.ai writes one answer at a time per chat,
// so the second goes to a spare side chat ("✎ Margin notes 2") instead of failing, and
// Margin keeps using claude.ai's API (it doesn't take "busy" for "broken").
await sw.evaluate(() => (pageApiBrokenUntil = 0)); // the "API breaks" check above switched to typing for 5 min
await page.goto("https://news.example/2026/12/rates");
await page.waitForTimeout(700);
const twoBefore = await M(".card").count();
const bodiesBefore = bodies.length;
await dragSelect("labour market", "article p:nth-of-type(1)");
await M(".pill .ask").click();
await M(".card .field textarea").last().waitFor();
await page.keyboard.type("SLOWLY what is that?");
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
await dragSelect("one economist said", "article p:nth-of-type(3)");
await M(".pill .ask").click();
await M(".card .field textarea").last().waitFor();
await page.keyboard.type("who is that?");
await page.keyboard.press("Enter");
const both = [M(".card").nth(twoBefore), M(".card").nth(twoBefore + 1)];
for (const c of both) await c.locator(".a:has-text('inverted yield curve')").waitFor({ timeout: 40000 }).catch(async () => console.log("DIAG two:", await c.innerText().catch(() => "?")));
const twoTexts = await Promise.all(both.map((c) => c.locator(".a").innerText().catch(() => "")));
ok(twoTexts.every((t) => t.includes("inverted yield curve")) && (await M(".card .err").count()) === 0, "two website questions at once on Claude: both answered");
const twoBodies = bodies.slice(bodiesBefore);
ok(twoBodies.length === 2 && new Set(twoBodies.map((b) => b.conv)).size === 2, "...in two side chats at once, through claude.ai's API (not typed)");
ok(creates.includes("✎ Margin notes 2"), `...the second in a spare side chat, "✎ Margin notes 2" (${JSON.stringify(creates)})`);

// ChatGPT answers on websites: a website note and a ChatGPT chat note asked at the same
// time are answered side by side in their own background tabs (the same lanes, at most 3),
// never typed into the same tab over each other.
await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "chatgpt" }));
const gpt = await ctx.newPage();
await gpt.goto("https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890");
await gpt.waitForSelector("div[data-chatgpt-assistant-response] div[data-response-body] .katex-display");
await gpt.waitForTimeout(1000);
const G = (sel) => gpt.locator("margin-notes").locator(sel);
const gLine = gpt.locator("div[data-chatgpt-assistant-response] div[data-response-body] p").first();
const gb = await gLine.boundingBox();
await gpt.mouse.move(gb.x + 60, gb.y + gb.height / 2, { steps: 3 });
await gpt.mouse.dblclick(gb.x + 60, gb.y + gb.height / 2);
await G(".compose textarea").waitFor();
await gpt.keyboard.type("SLOWLY what is this", { delay: 0 });
await gpt.keyboard.press("Enter");
await page.bringToFront();
await page.goto("https://news.example/2026/12/rates");
await page.waitForTimeout(700);
const webBefore = await M(".card").count();
await dragSelect("Mortgage rates", "article p:nth-of-type(4)");
await M(".pill .ask").click();
await M(".card .field textarea").last().waitFor();
await page.keyboard.type("SLOWLY why?");
await page.keyboard.press("Enter");
const webCard = M(".card").nth(webBefore);
await webCard.locator('.a:has-text("square wave")').waitFor({ timeout: 60000 }).catch(async () => console.log("DIAG web card:", await webCard.innerText().catch(() => "?")));
const ended = (card) => card.locator(".foot textarea:enabled, .err").first().waitFor({ timeout: 60000 }).catch(() => console.log("DIAG: an answer that didn't end"));
await ended(webCard); // (all of it: an answer you leave half-way is picked up when you're back)
const gCard = G(".card:not(.composer)").first();
await gCard.locator('.a:has-text("square wave")').waitFor({ timeout: 60000 }).catch(async () => console.log("DIAG chat card:", await gCard.innerText().catch(() => "?")));
ok((await webCard.locator(".a").innerText().catch(() => "")).includes("square wave") && (await webCard.locator(".err").count()) === 0, "ChatGPT on websites: the website note is answered");
ok((await gCard.locator(".a").innerText().catch(() => "")).includes("square wave") && (await gCard.locator(".err").count()) === 0, "...and the ChatGPT chat note asked at the same time is too");
const gptHelpers = ctx.pages().filter((p) => p !== gpt && /^https:\/\/chatgpt\.com\/.*temporary-chat/.test(p.url()));
{
  // (what ChatGPT says of a question that's too long points to a chat: here there's none)
  await webCard.locator(".foot textarea").fill("TOOBIG and why that?");
  await webCard.locator(".foot textarea").press("Enter");
  await webCard.locator(".err").waitFor({ timeout: 60000 }).catch(() => {});
  const said = await webCard.locator(".err").innerText().catch(() => "");
  ok(/^That's too much text to ask about at once\. Highlight a shorter part\./.test(said), `too long for ChatGPT, on a website: one line says what to do (${JSON.stringify(said || (await webCard.innerText()).slice(-160))})`);
}
ok(gptHelpers.length === 2, `...each in its own background tab, side by side (${gptHelpers.length} ChatGPT helper tabs)`);
await gpt.close();
{
  // it gets ready while you type, so you don't wait for its page after Enter
  for (const p of gptHelpers) await p.close();
  const helpers = () => ctx.pages().filter((p) => /^https:\/\/chatgpt\.com\/.*temporary-chat/.test(p.url())).length;
  await page.goto("https://news.example/2026/12/rates");
  await page.waitForTimeout(700);
  await dragSelect("Mortgage rates", "article p:nth-of-type(4)");
  await M(".pill .ask").click();
  await M(".card.asking .field textarea").waitFor();
  await page.waitForTimeout(700);
  const opened = helpers();
  await page.keyboard.type("why");
  for (let i = 0; i < 50 && !helpers(); i++) await page.waitForTimeout(100);
  ok(opened === 0 && helpers() === 1, "ChatGPT's tab opens as you start typing (not for a question box you only open)", `${opened} before typing, ${helpers()} after`);
  await page.keyboard.press("Escape");
}
await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "auto" }));

// The study sheet works out where you struggled from how you asked, with nothing to tick
{
  const t = (q, a = "An answer.") => ({ q, a });
  const n = (id, title, turns, extra = {}) => ({ id, title, quote: "a line", turns, ...extra });
  await sw.evaluate((notes) => chrome.storage.local.set({ "margin:claude:sheet-test": { chatTitle: "Sheet test", notes } }), [
    n("a", "Just wanted it shorter", [t("what is this"), t("Simpler"), t("More detail"), t("Examples")]),
    n("b", "Said they didn't get it", [t("what is this"), t("wait I still don't get it")]),
    n("c", "Kept asking", [t("what is this"), t("so why is it negative"), t("and at the wall?"), t("what about the free end")]),
    n("d", "Test me wrong", [t("what is this")], { tests: [{ at: 1, ok: false }] }),
    n("e", "Fine", [t("what is this")]),
  ]);
  const sp = await ctx.newPage();
  await sp.goto(`chrome-extension://${extId}/src/sheet.html#${encodeURIComponent("margin:claude:sheet-test")}`);
  await sp.locator("h2").first().waitFor({ timeout: 5000 }).catch(() => {});
  const stuck = await sp.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => /stuck/i.test(x.textContent));
    const out = [];
    for (let el = h && h.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) out.push(`${el.querySelector(".t").textContent} — ${(el.querySelector(".why") || {}).textContent || ""}`);
    return out;
  });
  const has = (title, why) => stuck.some((x) => x.startsWith(title) && why.test(x));
  ok(stuck.length === 3 && has("Said they didn't get it", /you said you didn't get it/) && has("Kept asking", /you asked 3 more questions/) && has("Test me wrong", /Test me answer wasn't right/) && !has("Test me wrong", /marked it red/), `study sheet: stuck = said they didn't get it, kept asking, got a test wrong (${stuck.join(" | ")})`);
  ok(!stuck.some((x) => /shorter|Fine/.test(x)), "study sheet: tapping Simpler, More detail or Examples isn't struggling");

  // Printed, in a dark-mode browser: black on white, no button, a note's title kept with its
  // answer, code wrapped, a formula wider than the paper shrunk on its own (or Chrome would shrink
  // the whole sheet), and every page saying which chat it's from. The Print button prints.
  await sw.evaluate((note) => chrome.storage.local.get("margin:claude:sheet-test").then((r) => chrome.storage.local.set({ "margin:claude:sheet-test": { ...r["margin:claude:sheet-test"], url: "https://claude.ai/chat/sheet-test", notes: [...r["margin:claude:sheet-test"].notes, note] } })), {
    id: "f", title: "Wide formula", subject: "Maths", turns: [{ q: "expand it", a: `$$e^x = ${Array.from({ length: 24 }, (_, i) => `\\frac{x^{${i}}}{${i}!}`).join(" + ")}$$\n\n\`\`\`\n${"a_very_long_line_of_code = 1; ".repeat(8)}\n\`\`\`` }],
  });
  await sp.reload();
  await sp.locator(".katex-display").first().waitFor({ timeout: 5000 }).catch(() => {});
  await sp.waitForFunction(() => document.querySelector(".katex-display").style.getPropertyValue("--fit"), null, { timeout: 5000 }).catch(() => {});
  await sp.evaluate(() => (window.print = () => (window.printed = (window.printed || 0) + 1)));
  await sp.locator("#print").click();
  ok((await sp.evaluate(() => window.printed)) === 1, "study sheet: the Print button opens the print dialog");
  await sp.emulateMedia({ media: "print", colorScheme: "dark" });
  const pr = await sp.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    const fit = +document.querySelector(".katex-display").style.getPropertyValue("--fit");
    const page = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSPageRule).map((r) => r.cssText).join(" ");
    return {
      button: cs("#print").display, note: cs(".note").breakInside, title: cs(".note .t").breakAfter, heading: cs("h2").breakAfter,
      ink: cs("body").color, paper: cs("body").backgroundColor, sheet: cs(".page").boxShadow, code: cs(".a pre").whiteSpace, codeBg: cs(".a pre").backgroundColor,
      fit, zoom: cs(".katex-display").zoom, page, sub: document.getElementById("sub").textContent, from: document.getElementById("from").textContent,
    };
  });
  ok(pr.button === "none" && pr.note === "avoid" && pr.title === "avoid" && pr.heading === "avoid", `study sheet printed: no button, a note isn't split, its title stays with its answer, a heading with its notes (${JSON.stringify([pr.button, pr.note, pr.title, pr.heading])})`);
  ok(pr.ink === "rgb(0, 0, 0)" && /rgb\(255, 255, 255\)|rgba\(0, 0, 0, 0\)/.test(pr.paper) && pr.sheet === "none" && pr.codeBg === "rgba(0, 0, 0, 0)" && pr.code === "pre-wrap", `study sheet printed in dark mode: black on white, no shadow or tinted boxes, code wraps (${JSON.stringify([pr.ink, pr.paper, pr.sheet, pr.codeBg, pr.code])})`);
  ok(pr.fit > 0 && pr.fit < 1 && Math.abs(+pr.zoom - pr.fit) < 0.01, `study sheet printed: a formula wider than the paper is shrunk to fit (${pr.fit}, zoom ${pr.zoom})`);
  ok(/Sheet test/.test(pr.page) && /counter\(page\)/.test(pr.page) && /Maths/.test(pr.sub) && /Claude chat/.test(pr.sub) && pr.from === "claude.ai/chat/sheet-test", `study sheet printed: each page names the chat and its page number; the top says subject, chat and address (${pr.sub} / ${pr.from})`);
  const pdf = await sp.pdf({ format: "A4" }).catch((e) => String(e));
  ok(Buffer.isBuffer(pdf) && pdf.subarray(0, 4).toString() === "%PDF", "study sheet: prints to a PDF");
  await sp.close();
  await sw.evaluate(() => chrome.storage.local.remove("margin:claude:sheet-test"));
}

// Settings, as you download Margin: three things, on one screen, each saying what it does
{
  await sw.evaluate(() => chrome.storage.local.remove(["studyMode", "studyPick", "length"]));
  const st = await ctx.newPage();
  await st.setViewportSize({ width: 380, height: 600 }); // (the most a toolbar pop-up can show)
  await st.goto(`chrome-extension://${extId}/src/popup.html`);
  await st.locator("#studyMode").waitFor();
  await st.waitForTimeout(300);
  const seen = await st.evaluate(() => ({
    titles: [...document.querySelectorAll("main .t, main label.row > span, main summary.row > span:not(.chev)")].filter((e) => e.checkVisibility()).map((e) => e.firstChild.textContent.trim()),
    says: [...document.querySelectorAll("main label.row, main .block, main summary.row")].filter((e) => e.checkVisibility()).every((e) => [...e.querySelectorAll("small")].some((h) => h.checkVisibility() && h.textContent.trim().length > 10)),
    tall: document.documentElement.scrollHeight,
    wide: document.documentElement.scrollWidth,
  }));
  ok(seen.titles.join("|").replace(/\|(On this site|news\.example|On [^|]*)/, "") === "Answer length|Use Margin on any website|Study mode|More settings" && seen.says, `Settings: three things and More settings, each says what it does (${seen.titles.join(", ")})`);
  ok(seen.tall <= 600 && seen.wide <= 380, `...on one screen, nothing to scroll (${seen.wide}×${seen.tall})`);
  const len = () => st.locator('#length [aria-checked="true"]').innerText();
  const says = () => st.locator("#lengthSays").innerText();
  const first = [await len(), await says()];
  await st.locator("#length button", { hasText: "Detailed" }).click();
  await st.waitForTimeout(150);
  ok(first[0] === "Brief" && /^One or two sentences/.test(first[1]) && /^Step by step/.test(await says()) && (await sw.evaluate(() => chrome.storage.local.get("length"))).length === 2, `...Answer length starts on Brief, and says what you get (${first[1]} → ${await says()})`);
  await sw.evaluate(() => chrome.storage.local.remove("length"));
  const studyThings = () => st.evaluate(() => ["#pickColors", "#pickQuiz", "#pickCards", "#dueBadge", "#sess", "#streak", "#revise"].filter((s) => document.querySelector(s).checkVisibility()));
  const before = await studyThings();
  await st.locator("label:has(#studyMode)").click();
  await st.waitForTimeout(300);
  const saved = await sw.evaluate(() => chrome.storage.local.get(["studyMode", "studyPick"]));
  const after = await studyThings();
  ok(!before.length && saved.studyMode === true && after.includes("#pickColors") && after.includes("#pickQuiz") && after.includes("#pickCards") && after.includes("#sess"), `...Study mode is one switch: nothing about it before, its parts under it after (${after.join(" ")})`, JSON.stringify([before, saved, after]));
  ok((await st.locator("#pickColors").isChecked()) && (await st.locator("#pickQuiz").isChecked()) && (await st.locator("#pickCards").isChecked()) && (await st.locator("#dueBadge").isVisible()), "...all of them on the first time, so you see what it does");
  await st.locator("label:has(#pickQuiz)").click();
  await st.waitForTimeout(200);
  ok((await sw.evaluate(() => chrome.storage.local.get("studyPick"))).studyPick.quiz === false && !(await st.locator("#dueBadge").isVisible()), "...each part can be turned off by itself");
  await st.locator("label:has(#studyMode)").click();
  await st.waitForTimeout(200);
  await st.locator("label:has(#studyMode)").click();
  await st.waitForTimeout(200);
  ok(!(await st.locator("#pickQuiz").isChecked()) && (await st.locator("#pickColors").isChecked()), "...off and on again: your choice of parts is kept");
  await st.locator("label:has(#studyMode)").click();
  await st.waitForTimeout(200);
  // someone who already used a study tool before Study mode existed keeps it
  await sw.evaluate(async () => {
    await chrome.storage.local.remove("studyMode");
    await chrome.storage.local.set({ studyPick: { colors: true } });
  });
  await st.reload();
  await st.locator("#studyMode").waitFor();
  await st.waitForTimeout(300);
  ok((await st.locator("#studyMode").isChecked()) && (await st.locator("#pickColors").isChecked()) && !(await st.locator("#pickQuiz").isChecked()), "...if you already used the colours, Study mode is on with just the colours: nothing you used goes away");
  await sw.evaluate(() => chrome.storage.local.remove(["studyMode", "studyPick"]));
  // How to use: Margin's first page again, in a tab
  const opened = ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null);
  await st.locator("#howTo").click();
  const how = await opened;
  if (how) await how.waitForLoadState().catch(() => {});
  ok(!!how && /popup\.html#welcome$/.test(how.url()) && (await how.locator("#firstTitle").isVisible()), "How to use: the page where you can try it, in a tab", how && how.url());
  if (how) {
    await how.setViewportSize({ width: 1280, height: 800 });
    await shot(how, "5-welcome");
    await how.close();
  }
  await st.close().catch(() => {});
}

// Margin is updated while claude.ai tabs are open: their Margin is the old one, which can't
// hear the new one, so the tab gets the current one put in. (A real update can't be run in
// this test browser: it switches the reloaded extension off.) Putting it in must be allowed
// on claude.ai, and must not make a tab with Margin already in it do things twice.
{
  const cl = await ctx.newPage();
  await cl.goto("https://claude.ai/new");
  await cl.waitForTimeout(1500);
  // (Margin from before incognito side chats: it remembers its normal one)
  await sw.evaluate(() => chrome.storage.local.set({ sideChats: { _: "keep-remembered" } }));
  chatList = [
    { uuid: "keep-remembered", name: "✎ Margin notes", updated_at: "2026-12-01T10:00:00Z", project_uuid: null },
    { uuid: "stale-1", name: "✎ Margin notes · old topic", updated_at: "2026-08-01T10:00:00Z", project_uuid: null },
  ];
  deletes.length = 0;
  const r = await sw.evaluate(async () => {
    const [t] = await chrome.tabs.query({ url: "https://claude.ai/new" });
    const put = await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["src/claude-api.js", "src/claude-proxy.js"] }).then(() => "ok", (e) => String(e.message || e));
    const res = await chrome.tabs.sendMessage(t.id, { type: "proxy-tidy", dry: false }).catch((e) => ({ error: String(e.message || e) }));
    return { put, res };
  });
  ok(r.put === "ok" && r.res && r.res.deleted === 1 && deletes.length === 1, `an updated Margin can put itself into a claude.ai tab, without doing anything twice (${JSON.stringify(r)}, ${deletes.length} delete)`);
  await cl.close();
  chatList = [];
}

// A job ad: the note knows the whole page, the headings your words are under, and the details
// the page declares about itself (employer, place, pay), not just the line you picked
{
  await sw.evaluate(() => chrome.storage.local.set({ web: true, everywhereActive: true, pageOff: {} }));
  const jp = await ctx.newPage();
  await jp.goto("https://news.example/jobs/junior-data-analyst");
  await jp.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 }).catch(() => {});
  const J = (sel) => jp.locator("margin-page").locator(sel);
  const box = await jp.evaluate(() => {
    const li = document.querySelector("#req2");
    const node = li.firstChild;
    const t = "stakeholder management";
    const i = node.data.indexOf(t);
    const r = document.createRange();
    r.setStart(node, i);
    r.setEnd(node, i + 1);
    const a = r.getBoundingClientRect();
    r.setStart(node, i + t.length - 1);
    r.setEnd(node, i + t.length);
    const b = r.getBoundingClientRect();
    return { x1: a.left + 1, y: a.top + a.height / 2, x2: b.right - 1 };
  });
  await jp.mouse.move(box.x1, box.y);
  await jp.mouse.down();
  await jp.mouse.move(box.x2, box.y, { steps: 8 });
  await jp.mouse.up();
  await jp.waitForTimeout(300);
  await J(".pill .ask").click();
  const sent = bodies.length;
  await J(".card").last().locator(".field textarea").press("Enter");
  for (let i = 0; i < 40 && bodies.length === sent; i++) await jp.waitForTimeout(250);
  const pr = String((bodies[bodies.length - 1] || {}).prompt || "");
  const about = (pr.match(/<about_the_page>([\s\S]*?)<\/about_the_page>/) || [])[1] || "";
  const pageBlock = (pr.match(/<the_page>([\s\S]*?)<\/the_page>/) || [])[1] || "";
  ok(/Site: Acme Careers/.test(about) && /Join Acme Analytics/.test(about) && /JobPosting: .*title: Junior Data Analyst.*hiringOrganization: Acme Analytics.*Leeds/.test(about) && /28000/.test(about) && !/WebSite/.test(about), "website note: it knows what the page is (a job ad: employer, place, pay)", about);
  ok(/⟦stakeholder management⟧/.test(pageBlock) && /About the role/.test(pageBlock) && /How to apply/.test(pageBlock), "...the whole page, with your words marked where they are", pageBlock.slice(0, 200));
  ok(/It's under the heading: Junior Data Analyst › Requirements/.test(pr), "...and the headings they're under", pr.slice(0, 300));
  await jp.close();
}

await pictureTests();
await ctx.close();
server.close();

// Pictures: double-click one (or right-click it) to ask about it. The picture itself goes along:
// uploaded to claude.ai and pointed to by the message, or pasted into ChatGPT's chat box.
async function pictureTests() {
  await sw.evaluate(() => {
    pageApiBrokenUntil = 0;
    return chrome.storage.local.set({ web: true, everywhereActive: true, pageOff: {}, pageEngine: "claude" });
  });
  await page.bringToFront();
  const harbourUrl = "https://news.example/2026/12/harbour";
  const ready = async () => {
    await page.waitForFunction(() => !!document.querySelector("margin-page") && document.querySelector("#photo").complete && document.querySelector("#photo").naturalWidth > 0, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
  };
  const center = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
  };
  // point at a picture and wait: its button, if it gets one
  const askOn = M(".askpic:not(.out)");
  const pointAt = async (sel, ms = 3000) => {
    const at = await center(sel);
    await page.mouse.move(at.x - 8, at.y - 4);
    await page.mouse.move(at.x, at.y);
    if (ms > 1000) await askOn.waitFor({ timeout: ms }).catch(() => {});
    else await page.waitForTimeout(ms);
    await page.waitForTimeout(ms > 1000 ? 200 : 0);
    return { at, button: await askOn.locator(".ask").boundingBox({ timeout: 100 }).catch(() => null) };
  };
  const openPicture = async (sel) => {
    await page.locator(sel).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const { at, button } = await pointAt(sel);
    if (button) await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
    const card = M(".card").last();
    await card.locator(".field textarea").waitFor({ timeout: 3000 }).catch(() => {});
    return { card, at };
  };
  const diag = (card) => async () => console.log("DIAG picture card:", await card.innerText().catch(() => "?"));
  await page.goto(harbourUrl);
  await ready();

  // a small icon: double-clicking it does nothing
  await page.locator(".share").scrollIntoViewIfNeeded();
  const icon = await center(".share");
  const onIcon = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [icon.x, icon.y]);
  await page.mouse.dblclick(icon.x, icon.y);
  await page.waitForTimeout(350);
  ok(onIcon === "share" && (await askOn.count()) === 0 && (await M(".card").count()) === 0, "pictures: double-clicking a small icon offers nothing");
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(200);
  const menuPic = await sw.evaluate(() => new Promise((r) => chrome.contextMenus.update("ask-picture", {}, () => r(!chrome.runtime.lastError))));
  ok(menuPic, "pictures: the right-click menu has Ask Margin about this picture");

  // the photo (from another site): point at it, Ask, Enter
  const { at: ph, button } = await pointAt("#photo");
  const { b: pb0 } = ph;
  ok(button && button.x > pb0.x + pb0.width / 2 && button.x + button.width <= pb0.x + pb0.width && button.y >= pb0.y && button.y < pb0.y + 20 && button.height < 30, "pictures: point at a photo, and a small Ask shows in its top right corner", button);
  // (a real click: Playwright's own click scrolls the page to it while it pops in)
  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2, { steps: 8 });
  await page.waitForTimeout(300);
  ok(await askOn.isVisible(), "...it waits for you on your way to it");
  await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
  const pc = M(".card").last();
  await pc.locator(".field textarea").waitFor();
  ok((await page.evaluate(() => scrollY)) === 0, "...and opening it doesn't move the page");
  ok(await pc.locator(".field textarea").evaluate((el) => el.getRootNode().activeElement === el), "pictures: the question box opens, ready to type");
  const chips = await pc.locator(".more button").allInnerTexts();
  ok(chips.join("|") === "Why it's here|Read the text", `...with two sharp questions for a picture (${chips.join(", ")})`);
  ok(!(await pc.locator(".pic").isVisible()) && (await pc.locator(".quote").count()) === 0, "...and no second copy of the picture right beside it");
  const cb = await pc.boundingBox();
  ok(cb.x >= ph.b.x + ph.b.width && Math.abs(cb.y - ph.b.y) < 30, `...beside the picture (note at ${Math.round(cb.x)},${Math.round(cb.y)}; picture ends at x=${Math.round(ph.b.x + ph.b.width)}, top y=${Math.round(ph.b.y)})`);
  let sent = bodies.length;
  let up = uploads.length;
  await pc.locator(".field textarea").press("Enter");
  await pc.locator('.a:has-text("I can see the picture")').waitFor({ timeout: 30000 }).catch(diag(pc));
  const pb = bodies[sent] || { prompt: "", files: [] };
  const upl = uploads[up] || {};
  ok(upl.path === "/api/org-1/upload" && upl.ok && upl.org && /^image\/(png|jpeg)$/.test(upl.type) && upl.size > 2000, `Claude: the picture is uploaded to claude.ai first (${JSON.stringify(upl)})`);
  ok(Array.isArray(pb.files) && pb.files.length === 1 && /^f1e5a7e0-/.test(pb.files[0]), `...and the question points to the uploaded file (files: ${JSON.stringify(pb.files)})`);
  ok(pb.prompt.includes("The picture itself is attached to this message") && pb.prompt.includes("My question about the picture: What is this, and what should I notice?"), "...the question says the picture is attached; Enter on its own asks what it is and what to notice");
  ok(pb.prompt.includes("Its description (alt text): Fishing boats in the old harbour at dusk") && pb.prompt.includes("Its caption: The old harbour at dusk, 1932."), "...with its description and caption");
  ok(pb.prompt.includes("⟦[Picture: Fishing boats in the old harbour at dusk — The old harbour at dusk, 1932.]⟧") && pb.prompt.includes("[Picture: Population of the harbour city, 1900 to 2020 — Figure 2: Population, in thousands.]"), "...and the whole page, its pictures named where they sit (this one ⟦marked⟧)");
  ok(!pb.prompt.includes("v=3"), "...never a picture's address with its ?… part");
  ok((await pc.locator(".title").innerText()).includes("The old harbour at dusk") && (await pc.locator(".nopic").count()) === 0, "pictures: the answer arrives, the note gets its title");
  if (pictureShot) {
    await page.mouse.move(5, 5);
    await page.waitForTimeout(700);
    const c = await pc.boundingBox();
    const x = Math.max(0, ph.b.x - 28);
    const y = Math.max(0, Math.min(ph.b.y, c.y) - 28);
    await page.screenshot({ path: shotFile, clip: { x, y, width: c.x + c.width + 28 - x, height: Math.max(ph.b.y + ph.b.height + 40, c.y + c.height) + 28 - y } });
    console.log(`saved ${shotFile}`);
  }

  // the picture goes along when the note is made bigger, and comes back with it
  {
    const seen = () => pc.evaluate((c) => {
      const pic = c.querySelector(".pic canvas.on");
      const r = c.getBoundingClientRect();
      return { big: c.classList.contains("big"), wide: Math.round(r.width), left: Math.round(r.left), shown: !!pic && pic.width > 100 && pic.checkVisibility() && getComputedStyle(pic).opacity === "1" };
    });
    const was = await seen();
    await pc.locator(".title").hover({ position: { x: 16, y: 8 } });
    await pc.locator('[data-act="expand"]').click();
    await page.waitForTimeout(600);
    const big = await seen();
    if (process.env.MARGIN_SHOT_DIR) await page.screenshot({ path: path.join(process.env.MARGIN_SHOT_DIR, "picture-big.png") });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    const back = await seen();
    ok(big.big && big.wide === 780 && big.shown && !was.shown && !back.big && !back.shown && back.wide === was.wide && back.left === was.left, "pictures: made bigger, the note shows its picture; back beside the picture it doesn't", { was, big, back });
  }

  // a chart drawn on the page (SVG): sent as a picture, coloured as you see it
  uploadMode = "newer"; // claude.ai moved its upload: the next known place is tried
  sent = bodies.length;
  up = uploads.length;
  const { card: cc } = await openPicture("#chart-fig rect.now");
  const cchips = await cc.locator(".more button").allInnerTexts();
  ok(cchips.join("|") === "Could it mislead?|Read the numbers", `a chart gets chart questions (${cchips.join(", ")})`);
  if (shots) {
    await cc.locator(".pic canvas.on").waitFor({ timeout: 5000 }).catch(() => {});
    await shot(page, "11-chart-ask");
  }
  await cc.locator(".field textarea").press("Enter");
  await cc.locator('.a:has-text("I can see the picture")').waitFor({ timeout: 30000 }).catch(diag(cc));
  const tried = uploads.slice(up);
  const cbody = bodies[sent] || { prompt: "" };
  ok(tried.length === 2 && !tried[0].ok && tried[1].path === "/api/organizations/org-1/upload" && tried[1].ok && tried[1].type === "image/png", `a chart (SVG) goes as a picture; if claude.ai's upload has moved, the next known place is tried (${tried.map((t) => `${t.path} ${t.ok}`).join(", ")})`);
  {
    const mark = cbody.prompt.indexOf("⟦[Picture: Population of the harbour city");
    const around = mark < 0 ? "" : cbody.prompt.slice(Math.max(0, mark - 60), mark + 200);
    ok(/How the city grew\s*$/.test(around.slice(0, around.indexOf("⟦"))) && /Planners expect/.test(around), `...marked where it sits: right after the heading above it, before the next paragraph (${JSON.stringify(around.slice(0, 120))})`);
  }
  ok((cbody.files || []).length === 1 && /Words in it: .*1900.*2020.*480k/.test(cbody.prompt) && /My question about the picture: What does this chart show, and what's the main takeaway\?/.test(cbody.prompt), "...the question points to it, with the chart's own words; Enter on its own asks what it shows and the takeaway");
  uploadMode = "ok";

  // highlighted text: the page's pictures are named where they sit (only their words)
  sent = bodies.length;
  await dragSelect("fish stocks collapsed", "#p2");
  await M(".pill .ask").click();
  await M(".card").last().locator(".field textarea").press("Enter");
  for (let i = 0; i < 40 && bodies.length === sent; i++) await page.waitForTimeout(250);
  const tb = bodies[sent] || { prompt: "" };
  ok(tb.prompt.includes("[Picture: Fishing boats in the old harbour at dusk — The old harbour at dusk, 1932.]") && tb.prompt.includes("⟦fish stocks collapsed⟧") && !(tb.files || []).length, "highlighted text: the page's pictures are named where they sit, and no picture is sent");
  await done(M(".card").last());

  // a reload: the picture's note is back beside its picture
  await page.waitForTimeout(500);
  await page.reload();
  await ready();
  await M(".card").first().waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1300);
  const photoCard = M('.card:has(.pic-cap:has-text("1932"))');
  const pcb = await photoCard.boundingBox().catch(() => null);
  const phb = await page.locator("#photo").boundingBox();
  ok((await M(".card").count()) === 3 && pcb && pcb.x >= phb.x + phb.width && Math.abs(pcb.y - phb.y) < 30, `after a reload the picture's note is back, beside its picture (${await M(".card").count()} notes)`);
  await photoCard.locator(".title").click({ position: { x: 16, y: 8 } });
  await page.waitForTimeout(500);
  {
    // moved away from its picture, it shows which one it's about
    const t = await photoCard.locator(".title").boundingBox();
    await page.mouse.move(t.x + 20, t.y + 8);
    await page.mouse.down();
    await page.mouse.move(t.x + 200, t.y + 120, { steps: 8 });
    await page.mouse.up();
    await photoCard.locator(".pic canvas.on").waitFor({ timeout: 5000 }).catch(() => {});
    ok(await photoCard.locator(".pic canvas.on").isVisible(), "...moved somewhere else, it shows its picture");
    await page.waitForTimeout(500);
  }
  const savedPics = await sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k].notes.filter((n) => n.kind === "picture")), `margin-web:${harbourUrl}`);
  const sp = savedPics.find((n) => /dusk/.test(n.pic.alt));
  ok(sp && /^https:\/\/cdn\.example\/img\/harbour-(640|1280)\.png$/.test(sp.pic.key) && /^data:image\/jpeg/.test(sp.pic.thumb || "") && sp.pic.thumb.length < 30000, `...saved with the picture's address (without ?…) and a small thumbnail (${sp && sp.pic.key}, ${sp && (sp.pic.thumb || "").length} chars)`);

  // like on Wikipedia: a click on a picture opens it, so you ask with the button
  {
    const wiki = "https://news.example/wiki/Harbour_city";
    await page.goto(wiki);
    await page.waitForFunction(() => !!document.querySelector("margin-page") && [...document.images].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const quiet = [];
    for (const sel of ["#logo", "#menu-pic", "#advert"]) if ((await pointAt(sel, 450)).button) quiet.push(sel);
    ok(!quiet.length, "pictures: no button on a logo, a menu's picture or an advert", quiet);
    const { button: b } = await pointAt("#wiki-pic");
    ok(!!b, "like on Wikipedia, where a click opens the picture: point at it, and Ask is there");
    await page.mouse.move(700, 172);
    await page.waitForTimeout(400);
    ok((await askOn.count()) === 0, "...and gone when you leave the picture");
    await pointAt("#wiki-pic");
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(250);
    const scrolled = await askOn.count();
    const { button: again } = await pointAt("#wiki-pic");
    ok(!scrolled && again, "scroll: it's gone, move the mouse and it's back", { scrolled, again });
    if (again) await page.mouse.click(again.x + again.width / 2, again.y + again.height / 2);
    await M(".card.asking textarea").waitFor({ timeout: 3000 }).catch(() => {});
    ok((await M(".card.asking").count()) === 1 && (await page.locator(".lightbox").count()) === 0 && page.url() === wiki, "press it: the question box opens, the picture doesn't", { url: page.url(), boxes: await page.locator(".lightbox").count() });
    await page.keyboard.press("Escape");
    // a click on the picture is still the site's; its large picture has a button too, and its note is on top there
    const at = await center("#wiki-pic");
    await page.mouse.click(at.x, at.y);
    await page.locator("#large").waitFor({ timeout: 3000 }).catch(() => {});
    const { button: large } = await pointAt("#large");
    ok((await page.locator(".lightbox").count()) === 1 && large, "a click on it opens it large, as always; Ask is there too");
    if (large) await page.mouse.click(large.x + large.width / 2, large.y + large.height / 2);
    await M(".card.asking textarea").waitFor({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(500);
    const inView = () => M(".card.asking").last().evaluate((c) => {
      const [r, i] = [c.getBoundingClientRect(), c.querySelector("textarea").getBoundingClientRect()];
      const top = document.elementFromPoint(i.left + i.width / 2, i.top + i.height / 2);
      return { top: r.top, bottom: r.bottom, whole: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, on: !!top && top.localName, typing: c.getRootNode().activeElement === c.querySelector("textarea") };
    }).catch(() => null); // prettier-ignore
    const fine = (s) => s && s.whole && s.on === "margin-page" && s.typing;
    const seen = await inView();
    ok(fine(seen), "...its question box is on top of the large picture, all of it in view, ready to type in", seen);
    {
      const x = await page.locator(".lightbox .close").boundingBox();
      const on = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [x.x + x.width / 2, x.y + x.height / 2]);
      ok(on === "close", "...and the button that closes the picture stays free", on);
    }
    if (process.env.MARGIN_SHOT_DIR) await page.screenshot({ path: path.join(process.env.MARGIN_SHOT_DIR, "picture-large.png") });
    await page.keyboard.press("Escape");
    await page.locator(".lightbox .close").click().catch(() => {});
    await page.waitForTimeout(300);
    // a picture whose top is out of view, and a small window: the box is where you can see it
    for (const [w, h, what] of [[1440, 420, "a picture whose top is out of view"], [760, 420, "...also in a narrow window"]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(() => { const r = document.querySelector("#zoom-pic").getBoundingClientRect(); scrollTo(0, scrollY + r.top + 120); }); // prettier-ignore
      await page.waitForTimeout(400);
      const b = await page.locator("#zoom-pic").boundingBox();
      await page.mouse.move(b.x + 200, 40);
      await page.mouse.move(b.x + 204, 44);
      await askOn.waitFor({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(200);
      await askOn.locator(".ask").click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(500);
      const s = await inView();
      ok(b.y < -100 && fine(s), `${what}: its question box is in view`, { s, b });
      if (process.env.MARGIN_SHOT_DIR) await page.screenshot({ path: path.join(process.env.MARGIN_SHOT_DIR, `picture-${w}.png`) });
      await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    // the site's own button in that corner stays free
    await page.locator("#zoom-pic").scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const { button: z } = await pointAt("#zoom-pic");
    const own = await page.locator(".zoom button").boundingBox();
    const hits = z && z.x < own.x + own.width && z.x + z.width > own.x && z.y < own.y + own.height && z.y + z.height > own.y;
    ok(z && !hits, "a picture with a button of the site's in that corner: Ask takes another corner", { z, own });
    await page.locator("#teaser").scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const more = [];
    for (const sel of ["#deco", "#teaser", "#teaser2", "#foot-pic"]) if (await page.locator(sel).scrollIntoViewIfNeeded().then(() => pointAt(sel, 450)).then((r) => r.button)) more.push(sel);
    ok(!more.length, "nor on a decoration, or a picture that leads to another story", more);
    // its ✕, and Undo; the switch in Settings
    await page.locator("#zoom-pic").scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await pointAt("#zoom-pic");
    await askOn.hover();
    await page.waitForTimeout(350);
    await askOn.locator(".no").click({ timeout: 3000 }).catch(() => {});
    await M(".toast").waitFor({ timeout: 3000 }).catch(() => {});
    const says = await M(".toast").innerText().catch(() => "");
    const off = (await sw.evaluate(() => chrome.storage.local.get("pictureAsk"))).pictureAsk;
    const { button: none } = await pointAt("#zoom-pic", 600);
    ok(/^No more Ask on pictures\. Right-click one instead\./.test(says) && off === false && !none, "its ✕ takes it off pictures, and says what's left: right-click", { says, off, none });
    await M(".toast button").click().catch(() => {});
    await page.waitForTimeout(300);
    ok(!!(await pointAt("#zoom-pic")).button, "...Undo brings it back");
    await page.keyboard.press("Escape");
    ok((await askOn.count()) === 0, "Esc: it's gone");
    // double-click still works on a picture that does nothing by itself
    const zp = await center("#zoom-pic");
    await page.mouse.dblclick(zp.x, zp.y);
    await M(".card.asking textarea").waitFor({ timeout: 3000 }).catch(() => {});
    ok((await M(".card.asking .title").innerText().catch(() => "")) === "Ask about this picture" && (await page.evaluate(() => getSelection().toString())) === "", "double-click a picture: its question box, at once");
    await page.keyboard.press("Escape");
  }

  // sign-in, bank and payment pages: never
  for (const url of ["https://news.example/account/login/harbour", "https://www.mybank.example/harbour"]) {
    await page.goto(url);
    await ready();
    const { at: s } = await pointAt("#photo", 600);
    const shown = await askOn.count();
    await page.mouse.dblclick(s.x, s.y);
    await page.waitForTimeout(400);
    ok(!shown && (await askOn.count()) === 0 && (await M(".card").count()) === 0, `pictures: never offered on ${url}`);
  }
  {
    const tid = await sw.evaluate(async () => (await chrome.tabs.query({ url: "https://www.mybank.example/*" }))[0].id);
    await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: "page-picture-open", src: "https://cdn.example/img/harbour-640.png?v=3" }), tid);
    await page.waitForTimeout(400);
    ok((await M(".card").count()) === 0 && /doesn't send pictures/.test(await M(".toast").innerText().catch(() => "")), "...and right-click there says Margin doesn't send pictures from such pages");
  }

  // only claude.ai's per-chat upload works, and the first side chat tried is busy: the picture
  // is uploaded again for the chat that answers (an upload belongs to its chat)
  uploadMode = "perchat";
  await page.goto(harbourUrl);
  await ready();
  {
    const sent = bodies.length;
    const up = uploads.length;
    busyOnce = true;
    const { card } = await openPicture("#photo");
    await card.locator(".field textarea").press("Enter");
    await card.locator('.a:has-text("I can see the picture")').waitFor({ timeout: 60000 }).catch(diag(card));
    const b = bodies.slice(sent).find((x) => (x.files || []).length) || {};
    const mine = uploads.slice(up).find((u) => u.ok && u.id === (b.files || [])[0]);
    ok(!!mine && mine.path.includes(`/conversations/${b.conv}/`), `a busy side chat: the picture goes to the chat that answers, uploaded for that chat (${(b.files || [])[0]} from ${mine && mine.path}; asked in ${b.conv})`);
    busyOnce = false;
    await card.locator('[data-act="del"]').click().catch(() => {});
  }
  uploadMode = "ok";

  // claude.ai won't take the picture anywhere: the question is typed into its tab, and the
  // note says plainly that it couldn't send the picture
  uploadMode = "broken";
  await page.goto(harbourUrl);
  await ready();
  {
    const { card } = await openPicture("#photo");
    await card.locator(".field textarea").press("Enter");
    await card.locator('.a:has-text("Via the helper tab")').waitFor({ timeout: 60000 }).catch(diag(card));
    await done(card);
    ok((await card.locator(".nopic").count()) === 1 && (await card.locator(".err").count()) === 0, "no upload works: the answer still arrives, and the note says it couldn't send the picture itself");
    await card.locator('[data-act="del"]').click();
  }
  uploadMode = "ok";

  // ChatGPT: the picture is pasted into its chat box; sent once its chip shows it's ready
  await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "chatgpt" }));
  await page.goto(harbourUrl);
  await ready();
  {
    const { card } = await openPicture("#photo");
    await card.locator(".field textarea").press("Enter");
    await card.locator('.a:has-text("I can see the picture you pasted")').waitFor({ timeout: 60000 }).catch(diag(card));
    await done(card);
    const t =await card.locator(".a").innerText().catch(() => "");
    ok(/I can see the picture you pasted \(image\/(png|jpeg)\)/.test(t) && (await card.locator(".nopic").count()) === 0, `ChatGPT: the picture is pasted into its chat box and goes with the question once it's ready (${t.slice(0, 80)})`);
  }
  // a slow connection: the pasted picture takes 4.5 s to show; Margin waits for it rather than
  // also putting it in another way (the picture would go twice)
  pasteMode = "slow";
  // (helper tabs already open, or warmed up for the next question, loaded the normal page)
  await sw.evaluate(async () => {
    const ids = Object.values((await chrome.storage.session.get("helpers")).helpers || {}).map((x) => x.workerTabId).filter((x) => x != null);
    for (const t of (await chrome.tabs.query({})).filter((t) => ids.includes(t.id))) await chrome.tabs.remove(t.id).catch(() => {});
  });
  await page.goto(harbourUrl);
  await ready();
  {
    const { card } = await openPicture("#photo");
    await card.locator(".field textarea").press("Enter");
    await card.locator('.a:has-text("I can see the picture you pasted")').waitFor({ timeout: 60000 }).catch(diag(card));
    await done(card);
    const t = await card.locator(".a").innerText().catch(() => "");
    await page.waitForTimeout(2500); // (a second copy, put in late, would show up by now)
    const left = await Promise.all(ctx.pages().filter((p) => p.url().includes("chatgpt.com")).map((p) => p.evaluate(() => (window.__slowPaste ? window.__attached.length : -1)).catch(() => -1)));
    ok(left.includes(0) && !left.some((n) => n > 0) && /I can see the picture you pasted \(image\/(png|jpeg)\):/.test(t), `ChatGPT, slow to show a pasted picture: it goes once, and no second copy is left in the chat box (${t.slice(0, 60)}; left behind: ${left.filter((n) => n >= 0)})`);
  }
  pasteMode = "ok";
  await sw.evaluate(() => chrome.storage.local.set({ pageEngine: "auto" }));
}
