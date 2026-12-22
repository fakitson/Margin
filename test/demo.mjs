// Records the demo video: the one thing Margin does. First the problem, on a stand-in claude.ai:
// you ask about one line in the chat itself, and it's endless scrolling. Then the same line with
// Margin: double-click it, press Enter, and a short answer is right beside it; and again on another
// line. Then the same on a stand-in Wikipedia. Everything is offline; nothing goes online.
// Run: node test/demo.mjs   -> test/out/demo-frames + demo-marks.json (then: sh scripts/demo-video.sh)
//                              and docs/social.png, the picture in link previews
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
const W = 1280, H = 720, SHARP = 1.25; // recorded at 1600 x 900

// A copy of Margin with "any website" already allowed (a test can't click the browser's prompt).
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-demo-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const ANSWERS = [
  [/name/i, "Yes. Your name is short and sudden, over before the chip can answer it. *Ignoring* people is still up to you.\n\nNote title: Why you still hear your name"],
  [/Explain this/i, "Sound is air being pushed and pulled. When one wave **pushes** exactly as hard as the other **pulls**, the air stays still, and still air is silence.\n\nNote title: Why two sounds make silence"],
];
const TIDE = "It's a matter of size. An afternoon of sun warms a small pool and dries part of it up, so the **salt left behind** gets stronger. The ocean is far too big to notice.\n\nNote title: Why a pool changes so fast";
const answerFor = (prompt) => {
  if (/web page|<page/i.test(prompt)) return TIDE;
  const q = (prompt.match(/My question about that part: (.*)/) || [null, prompt])[1];
  for (const [re, a] of ANSWERS) if (re.test(q)) return a;
  return ANSWERS[1][1];
};
// the words arrive one after another, as they do on the real site (Margin's own fetch reads them in one go)
const sse = (text) => {
  const parts = text.match(/.{1,12}/gs) || [];
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, model: "claude-sonnet-5-5-20261001" } })}\n\n`;
  for (const p of parts) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-demo-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  viewport: null, // (the window's own size and sharpness, so the recording is as sharp as the screen)
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--force-device-scale-factor=${SHARP}`, `--window-size=${W},${H + 87}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND"],
});
await ctx.route("https://claude.ai/**", async (route) => {
  const req = route.request(), p = new URL(req.url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(src, "vendor/katex", path.basename(p)) });
  if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  if (/\/chat_conversations$/.test(p) && req.method() === "POST") { const b = req.postDataJSON(); return route.fulfill({ json: { uuid: b.uuid, name: b.name } }); }
  if (p.endsWith(`/chat_conversations/${CONV}`) && req.method() === "GET")
    return route.fulfill({ json: { uuid: CONV, current_leaf_message_uuid: "m2", chat_messages: [
      { uuid: "m1", parent_message_uuid: "00000000-0000-4000-8000-000000000000", sender: "human", content: [{ type: "text", text: "How do noise-cancelling headphones work?" }] },
      { uuid: "m2", parent_message_uuid: "m1", sender: "assistant", content: [{ type: "text", text: "They play the opposite of the noise around you, so the two cancel out." }] },
    ] } });
  if (/\/completion$/.test(p)) {
    const b = req.postDataJSON();
    await new Promise((r) => setTimeout(r, 700));
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(answerFor(b.prompt)) });
  }
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "demo-chat.html"), "utf8") });
});
await ctx.route("https://encyclopedia.example/**", (route) => route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-wiki.html"), "utf8") }));
await ctx.route("https://api.github.com/**", (route) => route.fulfill({ status: 404, json: {} }));

let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, pageEngine: "claude", helperExplained: true, web: true, everywhereActive: true, summaryChip: false }));
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
// The recording: every picture the browser draws, with its time (Playwright's own video is too
// soft for small text).
const frames = path.join(out, "demo-frames");
fs.rmSync(frames, { recursive: true, force: true });
fs.mkdirSync(frames);
const drawn = []; // [file, when it was drawn]
const cdp = await ctx.newCDPSession(page);
cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
  const f = `${String(drawn.length).padStart(5, "0")}.png`;
  fs.writeFileSync(path.join(frames, f), Buffer.from(data, "base64"));
  drawn.push([f, metadata.timestamp]);
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "png", maxWidth: 4000, maxHeight: 4000 });
const marks = [];
const cut = (name) => marks.push([name, Date.now() / 1000]);
const wait = (ms) => page.waitForTimeout(ms);

// A soft cursor and a caption, drawn into the page so the video shows them.
async function overlay(capLeft) {
  await page.evaluate((capLeft) => {
    const c = document.createElement("div");
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#1f1d1a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "-40px", top: "0", zIndex: 2147483647, pointerEvents: "none", transform: "translate(-3px,-2px)", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.25))" });
    document.documentElement.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    // a ring where you press, so a double-click shows
    addEventListener("mousedown", (e) => {
      const r = document.createElement("div");
      Object.assign(r.style, { position: "fixed", left: `${e.clientX - 17}px`, top: `${e.clientY - 17}px`, width: "34px", height: "34px", borderRadius: "50%", border: "2.5px solid #c96442", zIndex: 2147483646, pointerEvents: "none" });
      document.documentElement.appendChild(r);
      r.animate([{ transform: "scale(.3)", opacity: 0.9 }, { transform: "scale(1.15)", opacity: 0 }], { duration: 480, easing: "ease-out" }).onfinish = () => r.remove();
    }, true);
    const cap = document.createElement("div");
    Object.assign(cap.style, {
      position: "fixed", left: capLeft, bottom: "92px", transform: "translate(-50%, 10px) scale(.98)", zIndex: 2147483645, pointerEvents: "none",
      background: "rgba(29,29,31,.95)", color: "#fff", font: "650 23px/1.2 Inter, -apple-system, system-ui, sans-serif", letterSpacing: "-.015em",
      padding: "13px 24px", borderRadius: "999px", boxShadow: "0 10px 34px rgba(0,0,0,.2)", opacity: "0", transition: "opacity .25s ease, transform .25s cubic-bezier(.2,.8,.2,1)", whiteSpace: "nowrap",
    });
    document.documentElement.appendChild(cap);
    window.__cap = (t) => {
      if (!t) { cap.style.opacity = "0"; cap.style.transform = "translate(-50%, 10px) scale(.98)"; return; }
      cap.innerHTML = t; cap.style.opacity = "1"; cap.style.transform = "translate(-50%, 0) scale(1)";
    };
  }, capLeft);
}
const hl = (t) => `<span style='color:#f6a37c'>${t}</span>`;
const caption = (t) => page.evaluate((t) => window.__cap(t), t);
const at = async (loc, dx = 0.4) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width * dx, y: b.y + b.height / 2 };
};
const go = async (loc, dx, steps = 20) => {
  const p = await at(loc, dx);
  await page.mouse.move(p.x, p.y, { steps });
  return p;
};
const type = (t, delay = 30) => page.keyboard.type(t, { delay });
const chat = `https://claude.ai/chat/${CONV}`;
const line = (t) => page.locator(".font-claude-response :is(p, li)").filter({ hasText: t }).first();
const S = (sel) => page.locator("margin-notes").locator(sel);

// ================= the problem: asking in the chat itself =================
await page.goto(chat);
await page.waitForSelector(".font-claude-response .katex");
await page.addStyleTag({ content: "margin-notes { display: none !important; }" }); // (no Margin yet)
await overlay("560px");
await page.mouse.move(900, 200);
await wait(700);
cut("a-start");
await caption("One line makes no sense. So you ask…");
await go(line("Peak meets dip"), 0.5, 26);
await wait(900);
const box = page.locator(".ProseMirror");
await go(box, 0.3, 22);
await box.click();
const asked = await page.evaluate(() => window.asked);
await type(asked[0], 24);
await wait(150);
await page.evaluate(() => window.__cap("…and get 40 new lines at the bottom."));
await page.evaluate(([q]) => window.ask(q, 60), asked);
await wait(500);
await caption("A few questions later…");
for (const q of asked.slice(1)) {
  await page.evaluate((q) => (document.querySelector(".ProseMirror").textContent = q), q);
  await wait(260);
  await page.evaluate((q) => window.ask(q, 34), q);
  await wait(180);
}
await caption(`Now find that line again. ${hl("Endless scrolling.")}`);
await page.mouse.move(420, 380, { steps: 14 });
// up through all of it, a flick of the wheel at a time, and down again: where was it?
await page.evaluate(async () => {
  const b = window.scrollBox;
  const to = (y, ms) => new Promise((done) => {
    const from = b.scrollTop, t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      b.scrollTop = from + (y - from) * e;
      k < 1 ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  });
  const end = b.scrollHeight - b.clientHeight;
  await to(end * 0.62, 620);
  await to(end * 0.24, 760);
  await to(end * 0.42, 460);
  await to(end * 0.08, 760);
});
await wait(500);
await caption("");
await wait(200);
cut("a-end");

// ================= the fix: the same line, with Margin =================
await page.goto(chat);
await page.waitForSelector(".font-claude-response .katex");
await overlay("560px");
await page.mouse.move(900, 200);
await wait(1500);
cut("b-start");
await caption(`With Margin: ${hl("double-click the line")}`);
let p = await go(line("Peak meets dip"), 0.5, 26);
await wait(450);
await page.mouse.dblclick(p.x, p.y);
await S(".composer textarea").waitFor();
await wait(500);
await caption(`Press ${hl("Enter")}`);
await wait(550);
await page.keyboard.press("Enter");
await S('.card .a:has-text("still air is silence")').waitFor();
await caption("A quick answer, right beside it");
await wait(2200);
cut("note"); // the picture for link previews
await wait(100);
await caption("Another line? Same thing.");
p = await go(line("Voices and sudden sounds"), 0.4, 22);
await wait(300);
await page.mouse.dblclick(p.x, p.y);
await S(".composer textarea").waitFor();
await wait(250);
await type("so can I still hear my name?", 34);
await wait(150);
await page.keyboard.press("Enter");
await S('.card .a:has-text("still up to you")').waitFor();
await caption(`Every answer stays by its line. ${hl("No scrolling.")}`);
await page.mouse.move(700, 640, { steps: 14 });
await wait(2700);
await caption("");
await wait(250);
cut("b-end");

// ================= any website =================
// (a claude.ai tab in the background answers website questions, as on a real computer)
const bg = await ctx.newPage();
await bg.goto("https://claude.ai/new");
await page.bringToFront();
await page.goto("https://encyclopedia.example/wiki/Tide_pool");
await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
await overlay("50%");
const P = (sel) => page.locator("margin-page").locator(sel);
await page.mouse.move(900, 120);
await wait(900);
cut("c-start");
await caption(`On ${hl("any website")}, too`);
const spot = await page.locator("#lead").evaluate((el) => {
  const n = [...el.childNodes].find((x) => x.nodeType === 3 && x.data.includes("Because the water warms"));
  const r = document.createRange();
  const i = n.data.indexOf("cools");
  r.setStart(n, i);
  r.setEnd(n, i + 5);
  const b = r.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.mouse.move(spot.x, spot.y, { steps: 26 });
await wait(400);
await page.mouse.dblclick(spot.x, spot.y);
await P(".card .field input").waitFor();
await wait(550);
await page.keyboard.press("Enter");
await P('.card .a:has-text("far too big")').waitFor({ timeout: 20000 });
await wait(2600);
await caption("");
await wait(250);
cut("c-end");
await page.mouse.move(1190, 320, { steps: 20 }); // (keeps the recording going past the last mark)
await wait(900);

await cdp.send("Page.stopScreencast");
await ctx.close();
// the pictures as one video for ffmpeg: each stays until the next one was drawn
const t0 = drawn[0][1];
fs.writeFileSync(path.join(frames, "list.txt"), drawn.map(([f, t], i) => `file '${f}'\nduration ${((drawn[i + 1] || [0, t + 1])[1] - t).toFixed(4)}`).join("\n") + `\nfile '${drawn[drawn.length - 1][0]}'\n`);
for (const m of marks) m[1] = +(m[1] - t0).toFixed(3); // seconds into the video
const when = Object.fromEntries(marks);
// (each part is one or more stretches joined with a hard cut; parts are joined with crossfades)
const parts = ["a", "b", "c"].map((k) => [[when[`${k}-start`], when[`${k}-end`]]]);
fs.writeFileSync(path.join(out, "demo-marks.json"), JSON.stringify({ marks, parts }));

// title and end cards, same size as the video
{
  const logo = "data:image/png;base64," + fs.readFileSync(path.join(src, "icons/128.png")).toString("base64");
  const card = (size, title, sub, foot) => `<html><body style="margin:0;width:${W}px;height:${H}px;background:#f8f6f0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Inter,-apple-system,system-ui,sans-serif">
<img src="${logo}" style="width:${size}px;height:${size}px;image-rendering:pixelated">
<div style="font:700 68px/1.08 Georgia,'Times New Roman',serif;color:#1d1d1f;letter-spacing:-.02em;margin-top:32px;text-align:center">${title}</div>
<div style="font-size:27px;color:#6b665b;margin-top:18px;text-align:center">${sub}</div>
${foot ? `<div style="font-size:20px;color:#9a9488;margin-top:40px">${foot}</div>` : ""}</body></html>`;
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SHARP });
  await p.setContent(card(128, "Margin", 'A quick answer, right <i style="color:#C8461B">beside the line</i>.'));
  await p.screenshot({ path: path.join(out, "demo-intro.png") });
  await p.setContent(card(112, "Less prompting.<br>More focus.", "Claude, ChatGPT, Gemini and any website, with your own login.", "Free &amp; open source · github.com/fakitson/margin"));
  await p.screenshot({ path: path.join(out, "demo-outro.png") });
  // docs/social.png, what people see when they share the link: the line and its note, from the recording
  const shot = "data:image/png;base64," + fs.readFileSync(path.join(frames, drawn.filter(([, t]) => t - t0 <= when.note).pop()[0])).toString("base64");
  const s = await b.newPage({ viewport: { width: 1280, height: 640 } });
  await s.setContent(`<html><body style="margin:0;width:1280px;height:640px;overflow:hidden;background:#f1ede3;font-family:Inter,-apple-system,system-ui,sans-serif">
<img src="${logo}" style="position:absolute;left:64px;top:52px;width:112px;height:112px;image-rendering:pixelated">
<div style="position:absolute;left:208px;top:44px;font:700 58px/1.1 Georgia,'Times New Roman',serif;color:#1d1d1f;letter-spacing:-.02em">Double-click a line.<br>Get a <i style="color:#C8461B">quick answer</i> beside it.</div>
<div style="position:absolute;right:64px;top:62px;width:236px;text-align:right;font-size:21px;line-height:1.45;color:#6b665b">Claude, ChatGPT,<br>Gemini, any website.<br>Free &amp; open source.</div>
<div style="position:absolute;left:64px;right:64px;top:216px;height:460px;border-radius:22px;overflow:hidden;background:#fbf9f5;box-shadow:0 0 0 1px rgba(60,40,20,.08),0 24px 60px rgba(60,40,20,.16)"><img src="${shot}" style="position:absolute;left:-264px;top:-210px;width:1416px"></div></body></html>`);
  await s.waitForTimeout(200);
  await s.screenshot({ path: path.join(src, "docs/social.png") });
  await b.close();
}
console.log("recorded:", drawn.length, "pictures,", JSON.stringify(marks));
