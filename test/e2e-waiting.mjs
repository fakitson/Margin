// While a note waits for its answer: three small orange dots swirling round one another where the
// answer will be, and beside them a word or two on what's really being done, only when it's true
// (the Product Owner, Dec 23: "Keep it orange like Claude ... mesmerising to look at", "a few good
// ones, I guess, or something satisfying, like on it"; Dec 8: made-up waiting words are
// distracting). The notes list and a folded note show the dots alone.
// Serves a stand-in claude.ai over local HTTPS that thinks, searches the web, says nothing for a
// long while, or is too busy at first, depending on the question.
// Run: node test/e2e-waiting.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-wait-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const CONV = "aaaaaaaa-3333-4333-8333-333333333333";
const DELAY = 7000; // the stand-in Claude takes this long to start answering
const THINKS = 1900; // ...it starts to think after this long
const SEARCHES = 2300; // ...and to search the web after this long
const SILENT = 14200; // a question with QUIET in it: not a sign of anything for this long
let busyFor = 2; // a question with BUSY in it: claude.ai has no room for it this many times
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (host === "claude.ai" && p.startsWith("/api/")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name });
      if (p.endsWith("/completion")) {
        const q = (data.prompt || "").split("My question about that part").pop();
        if (/BUSY/.test(q) && busyFor-- > 0) return json(529, { error: { type: "overloaded_error", message: "Overloaded" } });
        const quiet = /QUIET/.test(q);
        const slow = !quiet && !/BUSY/.test(q);
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }));
        if (slow) {
          setTimeout(() => res.write(ev({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } })), THINKS);
          setTimeout(() => res.write(ev({ type: "content_block_start", index: 1, content_block: { type: "tool_use", name: "web_search", input: {} } })), SEARCHES);
        }
        const text = "Because the wall holds the beam still, so both constants are zero.\n\nNote title: Why the constants vanish";
        setTimeout(() => {
          for (const part of text.match(/.{1,16}/gs)) res.write(ev({ type: "content_block_delta", index: 2, delta: { type: "text_delta", text: part } }));
          res.end(ev({ type: "message_stop" }));
        }, quiet ? SILENT : slow ? DELAY : 1500);
        return;
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return json(200, { uuid: m[1], name: "Beam bending" });
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-wait-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 1100 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}`);
  if (!c) process.exitCode = 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
page.setDefaultTimeout(8000);
await page.bringToFront();
const S = (sel) => page.locator("margin-notes").locator(sel);
await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector(".font-claude-response .katex-display");
await page.waitForTimeout(1000);

// asks a question about a line; gives back its note's id
async function ask(text, q) {
  const line = page.locator(".font-claude-response > *", { hasText: text }).first();
  await line.scrollIntoViewIfNeeded();
  const b = await line.boundingBox();
  await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 4 });
  await page.waitForTimeout(250);
  await page.mouse.dblclick(b.x + 60, b.y + b.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type(q);
  await page.keyboard.press("Enter");
  return S(`.card:has(.title:has-text("${q}"))`).first().getAttribute("data-id");
}
// What each note says from here on, noted down in the page itself at every change: [ms, words]
await page.evaluate(() => {
  const root = document.querySelector("margin-notes").shadowRoot;
  const t0 = performance.now();
  window.__said = {};
  setInterval(() => {
    for (const card of root.querySelectorAll(".card[data-id]")) {
      const list = (window.__said[card.dataset.id] ||= []);
      const say = card.querySelector(".turns > .a:last-child > .skel .say");
      const now = say ? [...say.children].filter((x) => x.className !== "out").map((x) => x.textContent).join("+") : card.querySelector(".turns > .a")?.textContent.trim() ? "(the answer)" : "(nothing)";
      if (!list.length || list.at(-1)[1] !== now) list.push([Math.round(performance.now() - t0), now]);
    }
  }, 16);
});
const said = (id) => page.evaluate((id) => window.__said[id] || [], id);
const words = (l) => l.map((x) => x[1]).join(" → ");

// 1) At once: the dots, swirling, and "On it"
const first = await ask("no deflection and no slope", "Why are the constants zero?");
const asked = Date.now();
const look = () =>
  S(`.card[data-id="${first}"]`).evaluate((card) => {
    const sk = card.querySelector(".turns .skel");
    const dots = [...(sk ? sk.querySelectorAll(".swirl i") : [])].slice(-3);
    const css = dots.map((d) => getComputedStyle(d));
    return {
      dots: dots.length,
      orange: css.every((c) => /rgb\(217, 119, 87\)/.test(c.backgroundImage)),
      moving: css.every((c) => c.animationName === "swirl" && c.animationPlayState === "running"),
      places: new Set(dots.map((d) => ((r) => `${Math.round(r.x * 4)} ${Math.round(r.y * 4)}`)(d.getBoundingClientRect()))).size,
      size: sk ? sk.querySelector(".swirl").getBoundingClientRect().width : 0,
      said: sk ? sk.querySelector(".say").innerText.trim() : "",
      label: sk ? sk.getAttribute("aria-label") : "",
      inTitle: getComputedStyle(card.querySelector(".title .swirl")).display !== "none",
      field: card.querySelector(".foot textarea").placeholder,
    };
  });
const start = await look();
ok(start.dots === 3 && start.orange && start.moving && start.places === 3, "a note waiting for its answer shows three orange dots, swirling round one another", start);
ok(start.size >= 18 && start.size <= 30 && !start.inTitle, `...small (${start.size} px), and once`, start);
ok(start.said === "On it" && start.label === "Waiting for the answer", `...with "On it" beside them at once (${start.said})`, start);
ok(!/answering|waiting/i.test(start.field), `...and says it once: the field below doesn't say so too ("${start.field}")`);

// 2) The dots' path: it closes, stays in its box, and the three never lie on top of one another
const path1 = await S(`.card[data-id="${first}"]`).evaluate((card) => {
  const box = card.querySelector(".turns .swirl");
  const dots = [...box.querySelectorAll("i")].slice(-3);
  const runs = dots.map((d) => d.getAnimations().find((a) => a.animationName === "swirl"));
  const was = runs.map((a) => a.currentTime);
  const length = runs[0].effect.getComputedTiming().duration;
  runs.forEach((a) => a.pause());
  const at = (t) => (runs.forEach((a, i) => (a.currentTime = was[i] + t)), dots.map((d) => ((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }))(d.getBoundingClientRect())));
  const b = box.getBoundingClientRect();
  let near = 1e9;
  let out = 0;
  let jump = 0;
  let prev = null;
  const begin = at(0);
  for (let i = 0; i <= 132; i++) {
    const p = at((length * i) / 132);
    for (const [k, d] of p.entries()) {
      for (const o of p.slice(k + 1)) near = Math.min(near, Math.hypot(d.x - o.x, d.y - o.y));
      out = Math.max(out, b.left - (d.x - d.r), d.x + d.r - b.right, b.top - (d.y - d.r), d.y + d.r - b.bottom);
      if (prev) jump = Math.max(jump, Math.hypot(d.x - prev[k].x, d.y - prev[k].y));
    }
    prev = p;
  }
  const end = Math.max(...prev.map((d, k) => Math.hypot(d.x - begin[k].x, d.y - begin[k].y)));
  runs.forEach((a, i) => ((a.currentTime = was[i]), a.play()));
  const f = (v) => +v.toFixed(2);
  return { length, near: f(near), out: f(out), jump: f(jump), end: f(end) };
});
ok(path1.end < 0.05 && path1.jump < 2.6 && path1.out <= 0.5 && path1.near > 3, `the dots go round without a jump, stay in their place, and never lie on top of one another (once round in ${path1.length / 1000} s)`, path1);

// 3) Two more questions meanwhile: one the AI doesn't react to for a while, one it has no room for at first
const silent = await ask("Evaluate at", "QUIET what is that?");
const busy = await ask("3. Integrate twice", "BUSY why there?");

// ...and the notes list shows the dots too, without words; so does a note folded to its title
await S(".mb-pill").click();
await page.waitForTimeout(400);
const listed = await S(".mb-item .mb-st-busy").evaluateAll((els) => els.map((e) => ({ dots: e.querySelectorAll(".swirl i").length > 2 && e.querySelector(".swirl").getBoundingClientRect().width > 10, words: e.innerText.trim() })));
ok(listed.length >= 2 && listed.every((x) => x.dots && !x.words), `the notes list shows the dots, and no words (${listed.length} notes waiting)`, listed);
await page.keyboard.press("Escape");
await S(`.card[data-id="${silent}"] .title`).click({ position: { x: 16, y: 10 } });
await page.waitForTimeout(500);
const folded = await S(`.card[data-id="${silent}"]`).evaluate((c) => ({ folded: c.classList.contains("folded"), dots: ((r) => r.width > 10 && r.height > 10)(c.querySelector(".title .swirl").getBoundingClientRect()), words: c.querySelector(".title").innerText.trim(), high: c.offsetHeight }));
ok(folded.folded && folded.dots && folded.words === "QUIET what is that?" && folded.high < 70, "a note folded to its title shows them in front of it", folded);
await S(`.card[data-id="${silent}"] .title`).click({ position: { x: 40, y: 10 } });

// 4) What it says is what's happening, each long enough to be read
await S(`.card[data-id="${first}"] .a:has-text("wall holds")`).waitFor({ timeout: 12000 });
await page.waitForFunction((id) => window.__said[id].at(-1)[1] === "(the answer)", first); // (the list above is a blink behind)
const l1 = await said(first);
ok(words(l1) === "On it → Thinking → Searching the web → (the answer)", `it says what Claude is really doing: ${words(l1)}`);
const stays = l1.slice(1).map((x, i) => x[0] - l1[i][0]);
ok(stays.slice(0, 3).every((t) => t >= 1400), `...each for long enough to read it (${stays.join(", ")} ms)`);
ok(l1[1][0] - l1[0][0] >= THINKS - 700, `...and not before it's true (thinking since about ${THINKS} ms, said after ${l1[1][0] - l1[0][0]} ms)`);
let l3 = await said(busy); // (its answer comes about when the first one's does)
for (let i = 0; i < 40 && !words(l3).includes("(the answer)"); i++) await page.waitForTimeout(100), (l3 = await said(busy));
ok(/^On it → Trying again → \(the answer\)$/.test(words(l3).replace(/→ \(nothing\) /g, "")), `claude.ai too busy at first: ${words(l3)}`);

// 5) The answer takes their place, and nothing of them is left
await page.waitForTimeout(500);
ok((await S(`.card[data-id="${first}"] .skel, .card[data-id="${first}"] .swirl`).count()) === 0, "the answer replaces the dots and the words");
await S(`.card[data-id="${silent}"] .a:has-text("wall holds")`).waitFor({ timeout: 20000 });
const l2 = await said(silent);
ok(words(l2) === "On it → Still on it → (the answer)" && l2[1][0] - l2[0][0] > 11000, `nothing heard for 12 seconds: ${words(l2)} (after ${((l2[1] || l2[0])[0] - l2[0][0]) / 1000} s)`);
await page.waitForTimeout(400);
ok((await S(".swirl").count()) === 0, "nothing keeps moving once every answer is there");

// 6) Asked for less motion: three dots that breathe, in a row
await page.emulateMedia({ reducedMotion: "reduce" });
const calm = await ask("For small deflections", "QUIET and this one?");
await page.waitForTimeout(500);
const still = await S(`.card[data-id="${calm}"]`).evaluate(async (card) => {
  const dots = [...card.querySelectorAll(".turns .swirl i")].filter((d) => getComputedStyle(d).display !== "none");
  const places = () => dots.map((d) => ((r) => [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)])(d.getBoundingClientRect()));
  const a = places();
  await new Promise((r) => setTimeout(r, 500));
  return { a, b: places(), light: getComputedStyle(card.querySelector(".turns .say i")).display, said: card.querySelector(".turns .say").innerText.trim() };
});
ok(still.a.length === 3 && JSON.stringify(still.a) === JSON.stringify(still.b) && still.a[0][0] < still.a[1][0] && still.a[1][0] < still.a[2][0] && new Set(still.a.map((p) => p[1])).size === 1 && still.light === "none" && still.said === "On it", "set to less motion: three dots in a row, in their place", still);

await ctx.close();
server.close();
