// Two versions of one answer (mocked, offline): you press Retry, or flip with ‹ 2/2 ›. Notes belong to the
// version they're on: they leave with it and come back with it, also when an answer ends in between.
// The same for a part of an answer that closes.
// Run: node test/e2e-versions.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-versions-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

let bad = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 900) : ""}`);
  if (!cond) bad++;
};

// ---------- claude.ai, from this computer. It answers when the test says so ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-versions-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const read = (f) => fs.readFileSync(path.join(here, f));
const asked = []; // every question that got to Claude, oldest first
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  const send = (type, body, code = 200) => (res.writeHead(code, { "content-type": type }), res.end(body));
  const json = (obj, code) => send("application/json", JSON.stringify(obj), code);
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (p.startsWith("/__mock/")) return send(p.endsWith(".css") ? "text/css" : "text/javascript", fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name, is_temporary: true });
    if (!p.endsWith("/completion")) return p.startsWith("/api/") ? json({}) : send("text/html; charset=utf-8", read("mock-claude.html"));
    const { prompt } = JSON.parse(raw);
    let begun = false;
    const say = (text) => {
      if (!begun) {
        begun = true;
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(event("message_start", { message: { uuid: `a-${Date.now()}-${asked.length}`, model: "claude-haiku-5-5" } }));
      }
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text } }));
    };
    asked.push({
      prompt,
      say,
      done: (text = "") => (say(`${text}\n\nSubject: Beams\nNote title: The wall`), res.end(event("message_stop", {}))),
    });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-versions-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP * ~NOTFOUND`],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, syncOn: false }));
await pause(700);
for (const p of ctx.pages()) if (/popup|welcome/.test(p.url())) await p.close();
const page = await ctx.newPage();
page.setDefaultTimeout(6000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const S = (q, o) => page.locator("margin-notes").locator(q, o);
const until = async (test, ms = 5000) => {
  let v;
  for (const end = Date.now() + ms; !(v = await test()) && Date.now() < end; ) await pause(40);
  return v;
};

const ONE = ["Rent control keeps rents down for people who already have a flat.", "Builders put up fewer new flats when they earn less from them.", "The queue for a flat in the city is now nine years long.", "That is the whole story in short."];
const TWO = ["Think of rent control as a cap on what a landlord may ask.", "The cap helps tenants who are already in, not those who wait outside.", ONE[2], "New houses get built more slowly, as every study found."];
// (the site draws the answer anew each time)
const flip = async (v) => {
  await page.evaluate((lines) => {
    const n = document.createElement("div");
    n.className = "turn";
    n.setAttribute("data-is-streaming", "false");
    n.innerHTML = `<div class="font-claude-response">${lines.map((t) => `<p>${t}</p>`).join("")}</div>`;
    [...document.querySelectorAll(".turn")].at(-1).replaceWith(n);
  }, v === 1 ? ONE : TWO);
  await pause(700);
};
// the notes you see, by what they say: where they are, and what's typed in them
const see = () =>
  page.evaluate(() => {
    const all = [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card")].filter((c) => c.getBoundingClientRect().width && getComputedStyle(c).display !== "none");
    return Object.fromEntries(
      all.map((c) => {
        const r = c.getBoundingClientRect();
        return [c.matches(".composer") ? "box" : (c.innerText.match(/OLD|NINE|LESS/) || ["?"])[0], { x: Math.round(r.left), y: Math.round(r.top), pinned: c.matches(".pinned"), typed: c.querySelector("input, textarea")?.value || c.querySelector("[contenteditable]")?.innerText || "" }];
      })
    );
  });
const lineY = (i) => page.evaluate((i) => { const b = document.querySelectorAll(".turn:last-child p")[i].getBoundingClientRect(); return { x: b.x + 90, y: b.y + b.height / 2, right: b.right }; }, i);
const open = async (i) => {
  const { x, y } = await lineY(i);
  await page.mouse.move(x - 4, y, { steps: 3 });
  await page.mouse.dblclick(x, y);
  await until(async () => (await see()).box);
  await pause(150);
};
const ask = async (i, q, answer) => {
  const n = asked.length;
  await open(i);
  await page.keyboard.type(q);
  await page.keyboard.press("Enter");
  await until(() => asked.length > n);
  if (answer) asked.at(-1).done(answer), await until(async () => (await see())[answer.match(/OLD|NINE|LESS/)[0]]), await pause(500);
};
const names = async () => Object.keys(await see()).sort().join();
const fromList = async (name) => {
  if (!(await S(".mb-item").first().isVisible().catch(() => false))) await S(".mb-pill").click();
  await S(".mb-item", { hasText: ONE[0].slice(0, 30) }).locator(".mb-main").click();
  return until(async () => (await see())[name]);
};

try {
  await page.goto("https://claude.ai/chat/11111111-2222-4333-8444-555555555555");
  await page.evaluate(() => {
    document.getElementById("col").innerHTML = [0, 1, 2].map((i) => `<div data-margin-user>Question ${i}</div><div class="turn" data-is-streaming="false"><div class="font-claude-response"><p>Earlier answer ${i} says something about housing in the city.</p></div></div>`).join("");
  });
  await flip(1);
  await ask(0, "Why?", "Because the cap is on OLD leases.");
  await ask(2, "Nine?", "Yes, NINE years.");
  ok((await names()) === "NINE,OLD", "two notes on an answer", await see());
  await flip(2);
  ok((await names()) === "NINE", "another version of the answer: a note leaves with its line, one on a line that's in both stays", await see());
  await flip(1);
  ok((await names()) === "NINE,OLD", "back: both are there again", await see());

  await ask(1, "Fewer?");
  asked.at(-1).say("They earn ");
  await pause(300);
  await flip(2);
  asked.at(-1).done("LESS, so they build less.");
  await pause(600);
  ok((await names()) === "NINE", "you flip while an answer is coming: it isn't shown at the wrong version", await see());
  await flip(1);
  ok((await names()) === "LESS,NINE,OLD", "...and is there, whole, when you're back", await see());

  await open(3);
  await page.keyboard.type("half a quest");
  await flip(2);
  await page.keyboard.type("ion");
  ok(((await see()).box || {}).typed === "half a question", "you flip while you're typing: the box stays, and so does what you typed", await see());
  await flip(1);
  await page.keyboard.press("Escape");
  await pause(300);

  // a note from the list whose line is on the other version: Margin pins it, so you can read it
  await flip(2);
  const there = await fromList("OLD");
  ok(there && there.pinned && /Its line is gone/.test(await S(".toast").innerText().catch(() => "")), "click a note in the list whose line is on the other version: it's shown, and says why it isn't at its line", there);
  await S(".card.pinned input, .card.pinned textarea, .card.pinned [contenteditable]").first().click();
  await page.keyboard.type("and then");
  await flip(1);
  const home = (await see()).OLD;
  const line = await lineY(0);
  ok(home && !home.pinned && home.x > line.right && Math.abs(home.y + 24 - line.y) < 12, "flip back: it goes beside its line again by itself", { home, line });
  ok(home && home.typed === "and then", "...with what you were typing in it", home);

  // one you moved yourself is yours
  await flip(2);
  await fromList("OLD");
  const head = await S(".card.pinned .title").first().boundingBox();
  await page.mouse.move(head.x + 20, head.y + 8);
  await page.mouse.down();
  await page.mouse.move(head.x - 100, head.y + 60, { steps: 6 });
  await page.mouse.up();
  await pause(300);
  const put = (await see()).OLD;
  await flip(1);
  const still = (await see()).OLD;
  ok(put && still && still.pinned && still.x === put.x && still.y === put.y, "a note you put somewhere yourself stays there", { put, still });

  // ---------- a part of the answer that closes ----------
  await page.reload();
  await page.evaluate((lines) => {
    // (the chat scrolls in a box, in a frame that cuts it off, as on claude.ai)
    document.getElementById("col").innerHTML = `<div data-margin-user>Question</div><div class="turn" data-is-streaming="false"><div class="font-claude-response"><details open><summary>More on this</summary><div id="x"><p>${lines[0]}</p><p>${lines[1]}</p></div></details><p>${lines[2]}</p>${Array.from({ length: 50 }, (_, i) => `<p>Then some more about flats, part ${i}.</p>`).join("")}</div></div>`;
    window.x = document.getElementById("x");
  }, ONE);
  await until(async () => (await see()).NINE);
  await S(".mb-pill").waitFor();
  const all = async () => ["LESS", "NINE", "OLD"].filter(((v) => (n) => v[n] && !v[n].pinned)(await see())).join();
  await fromList("OLD");
  await S(".card.pinned .hb[data-act=pin]").first().click({ timeout: 1500 }).catch(() => {});
  await page.keyboard.press("Escape");
  await until(async () => (await all()) === "LESS,NINE,OLD");
  ok((await all()) === "LESS,NINE,OLD", "three notes on an answer", await see());
  for (const [name, close, open] of [
    ["a closed section", "document.querySelector('details').open = false", "document.querySelector('details').open = true"],
    ["one without height", "x.style.cssText = 'overflow:hidden;height:0'", "x.style.cssText = ''"],
    ["one that's put away", "x.style.display = 'none'", "x.style.display = ''"],
  ]) {
    await page.evaluate(close);
    await until(async () => (await names()) === "NINE", 3000);
    const shut = await see();
    await page.evaluate(open);
    await until(async () => (await all()) === "LESS,NINE,OLD", 3000);
    ok(Object.keys(shut).join() === "NINE" && (await all()) === "LESS,NINE,OLD", `${name}: its notes go with it, and come back`, { shut, open: await see() });
  }
  await page.evaluate("document.querySelector('details').open = false");
  await pause(400);
  await fromList("OLD");
  await until(async () => (await all()) === "LESS,NINE,OLD", 3000);
  ok((await page.evaluate("document.querySelector('details').open")) && (await all()) === "LESS,NINE,OLD", "click such a note in the list: the section opens, the note is beside its line", await see());
  await page.evaluate("x.style.cssText = 'overflow:hidden;height:0'");
  await pause(400);
  const kept = await fromList("OLD");
  ok(kept && kept.pinned && /closed part/.test(await S(".toast").innerText().catch(() => "")), "...one only the site can open: the note is pinned, and says why", kept);
  await page.evaluate("x.style.cssText = ''");
  await until(async () => (await all()) === "LESS,NINE,OLD", 3000);
  ok((await all()) === "LESS,NINE,OLD", "...it opens: the note goes beside its line by itself", await see());
  ok(!errors.length, "no errors on the page", errors);
} catch (e) {
  ok(false, "the test ran to its end", String(e && e.stack));
} finally {
  await ctx.close();
  server.close();
}
console.log(bad ? `\n${bad} failed` : "\nall good");
process.exit(bad ? 1 : 0);
