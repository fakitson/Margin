// A pinned note stays on screen whole: not half behind the chat's message box or under the window's edge,
// however low you pin or drop it, and however long its answer gets. And with the mouse on a note, the wheel
// scrolls what's behind it; so do the keys once you've pressed it, and a finger. (Offline.) Run: node test/e2e-pinned.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pinned-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

let bad = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 900) : ""}`);
  if (!cond) bad++;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => {
  for (const end = Date.now() + ms; ; await pause(50)) {
    const v = await Promise.resolve(f()).catch(() => null);
    if (v || Date.now() > end) return v;
  }
};

// ---------- claude.ai and a website, both from this computer. Claude answers when the test says so ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pinned-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const read = (f) => fs.readFileSync(path.join(here, f));
// (the same page, but what scrolls is a box in it, as on many of today's sites)
const APP = read("mock-wiki.html").toString().replace(/<body([^>]*)>([\s\S]*)<\/body>/, '<body$1><div class="scroll" style="position:fixed;inset:0;overflow:auto">$2</div></body>');
const asked = [];
let seen = 0;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  const send = (type, body) => (res.writeHead(200, { "content-type": type }), res.end(body));
  const json = (obj) => send("application/json", JSON.stringify(obj));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (!(req.headers.host || "").startsWith("claude.ai")) return send("text/html; charset=utf-8", p === "/app" ? APP : read("mock-wiki.html"));
    if (p.startsWith("/__mock/")) return send(p.endsWith(".css") ? "text/css" : "text/javascript", fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name, is_temporary: true });
    if (!p.endsWith("/completion")) return p.startsWith("/api/") ? json({}) : send("text/html; charset=utf-8", read("mock-claude.html"));
    let begun = false;
    const say = (text) => {
      if (!begun) res.writeHead(200, { "content-type": "text/event-stream" }), res.write(event("message_start", { message: { uuid: `a-${asked.length}`, model: "claude-haiku-5-5" } }));
      begun = true;
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text } }));
    };
    asked.push({ say, done: (text) => (say(text), res.end(event("message_stop", {}))) });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-pinned-")), {
  channel: "chromium",
  headless: true,
  hasTouch: true,
  viewport: { width: 1440, height: 860 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP * ~NOTFOUND`],
});
const next = async () => ((await until(() => asked.length > seen, 15000)) ? asked[seen++] : null);
const SHORT = "The wall holds the beam still.";
const LONG = Array.from({ length: 9 }, (_, i) => `Step ${i + 1}: write the moment here, then integrate it once for the slope.`).join("\n\n");

// One place: a chat or a website. `foot`: how far down a note can be seen there.
async function check(name, url, host, line, foot) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector(host, { state: "attached", timeout: 8000 });
  await pause(1200);
  const S = (sel) => page.locator(host).locator(sel);
  const note = S(".card:not(.composer, .asking)").first();
  const box = () => note.boundingBox();
  const still = async () => {
    for (let was = "", now; ; was = now, await pause(120)) if ((now = JSON.stringify(await box())) === was) return JSON.parse(now);
  };
  const at = await page.locator(line).first();
  await at.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await pause(500);
  const l = await at.boundingBox();
  await page.mouse.move(l.x + 60, l.y + 10, { steps: 4 });
  await pause(150);
  await page.mouse.dblclick(l.x + 60, l.y + 10);
  await S("textarea, input").first().waitFor({ timeout: 5000 });
  await page.keyboard.type("Why is that so?");
  await page.keyboard.press("Enter");
  (await next()).done(SHORT);
  await until(async () => (await note.innerText()).includes("holds the beam"));
  await pause(700);
  const end = await foot(page);
  const whole = (b) => b.y >= 0 && b.y + b.height <= end + 1;

  // ---------- the wheel, with the mouse on the note ----------
  const pos = () => page.evaluate(() => {
    const c = document.querySelector(".scroll");
    return Math.round((c && c.scrollHeight > c.clientHeight + 5 ? c : document.scrollingElement).scrollTop);
  });
  const turn = async (dy) => (await page.mouse.wheel(0, dy), await pause(450), pos());
  for (const [what, sel] of [["title", ".title"], ["answer", ".a"], ["field", "input, textarea"]]) {
    const b = await note.locator(sel).first().boundingBox();
    await page.mouse.move(b.x + 20, b.y + b.height / 2);
    await pause(150);
    const p0 = await pos();
    const up = await turn(-60);
    const down = await turn(60);
    ok(Math.abs(p0 - up - 60) <= 1 && Math.abs(down - p0) <= 1, `${name}: the mouse on a note's ${what}: the wheel scrolls the page behind it`, { p0, up, down });
  }

  // ---------- the keys, once you've pressed a note; and a finger ----------
  const middle = async () => (await at.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })), await pause(400));
  if (name === "website in a box") {
    // (at any moment: Margin looks anew where a note belongs now and then, and the wheel did nothing until it had)
    await middle();
    const lost = await note.locator(".a").first().evaluate(async (e) => {
      let [all, lost] = [0, 0];
      for (const t0 = performance.now(); performance.now() - t0 < 4000; await new Promise((r) => setTimeout(r, 2)))
        if (e.dispatchEvent(new WheelEvent("wheel", { deltaY: all++ % 2 ? 2 : -2, bubbles: true, composed: true, cancelable: true }))) lost++;
      return { all, lost };
    });
    ok(lost.all > 100 && !lost.lost, `${name}: the wheel on a note works at any moment`, lost);
    // (the same as you type in a note whose field is out of sight: it comes into sight)
    const was = errors.length;
    const typed = await note.locator("textarea").first().evaluate(async (e) => {
      const c = document.querySelector(".scroll");
      const top = c.scrollTop;
      let all = 0;
      for (const t0 = performance.now(); performance.now() - t0 < 4000; await new Promise((r) => setTimeout(r, 2))) {
        c.scrollTo({ top: top - 500, behavior: "instant" });
        e.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
        all++;
      }
      return { all, below: Math.round(e.getBoundingClientRect().bottom - innerHeight) };
    });
    ok(typed.all > 100 && errors.length === was, `${name}: ...and so does typing in one that's out of sight`, { ...typed, errors: errors.slice(was, was + 2), times: errors.length - was });
    await pause(1200);
  }
  for (const [what, sel] of [["answer", ".a"], ["title", ".title"]]) {
    await middle();
    const b = await note.locator(sel).first().boundingBox();
    await page.mouse.click(b.x + 6, b.y + 6);
    await pause(500);
    const went = {};
    for (const k of ["PageUp", "ArrowDown", "ArrowDown", "Home", "End"]) {
      const p0 = await pos();
      await page.keyboard.press(k);
      await until(async () => (await pos()) !== p0, 2000); // (a slow computer starts late)
      for (let was = null, rests = 0; rests < 4; await pause(200)) rests = was === (was = await pos()) ? rests + 1 : 0; // (it can halt on its way there)
      went[k] = (await pos()) - p0;
    }
    ok(went.PageUp < -200 && went.ArrowDown === 40 && went.Home < 0 && went.End > 200, `${name}: you press a note's ${what}: the keys scroll the page as before`, went);
  }
  await middle();
  await note.locator(".title").first().click(); // (it was folded: open again)
  await pause(500);
  const swipe = async (x, y, dy, steps = 10) => {
    const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const p0 = await pos();
    await touch("touchStart", [{ x, y }]);
    for (let k = 1; k <= steps; k++) await touch("touchMove", [{ x, y: y + (dy * k) / steps }]), await pause(16);
    const p1 = await pos();
    await pause(150); // (held still: no swing)
    await touch("touchEnd", []);
    await pause(300);
    return { moved: p1 - p0, after: (await pos()) - p1 };
  };
  const cdp = await ctx.newCDPSession(page);
  await note.locator(".a").first().waitFor({ timeout: 5000 });
  const a0 = await note.locator(".a").first().boundingBox();
  const swiped = await swipe(a0.x + 30, a0.y + 10, 100);
  ok(swiped.moved < -60 && swiped.moved >= -101 && Math.abs(swiped.after) < 15, `${name}: a finger on a note's answer scrolls the page behind it`, swiped);
  await middle();
  await page.mouse.move(300, 300);
  await pause(300);

  // ---------- pinned ----------
  // its line is low on the screen: so is the note
  const b0 = await box();
  await page.mouse.move(b0.x + 120, b0.y + 100);
  await page.mouse.wheel(0, -(end - 70 - b0.y));
  await pause(600);
  const low = await still();
  ok(!whole(low), `${name}: (the note begins near the foot, and goes on below it)`, { low, end });
  await note.locator('[data-act="pin"]').click();
  // (it slides there: a moment later it's on its way, not there at once)
  const way = [];
  for (let i = 0; i < 8; i++) way.push((await box()).y), await pause(25);
  const pinned = await still();
  ok(whole(pinned), `${name}: pinned near the foot, you see all of it`, { pinned, end });
  ok(way.some((y) => y < low.y - 2 && y > pinned.y + 2), `${name}: ...it slides up there`, { low: low.y, way, pinned: pinned.y });
  await page.mouse.wheel(0, 200);
  await pause(400);
  const on = await still();
  ok(Math.abs(on.y - pinned.y) <= 1, `${name}: ...and stays there as you scroll`, { on, pinned });
  await page.mouse.move(400, 300);
  await pause(400);
  // (the note stays, its line scrolls: an arrow between them would trail behind)
  const arrow = () => page.locator(host).evaluate((h) => { const g = h.shadowRoot.querySelector(".wires .far"); return g ? +getComputedStyle(g).opacity : null; }); // prettier-ignore
  const seenStill = await arrow();
  let going = 1;
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, i % 2 ? -30 : 30), await pause(35), (going = await arrow());
  await pause(700);
  ok(seenStill === 1 && going < 0.2 && (await arrow()) === 1, `${name}: ...its arrow goes while you scroll, and is back when you stop`, { seenStill, going, after: await arrow() });
  const rest = await still();
  await page.mouse.move(rest.x + 60, rest.y + 20, { steps: 3 });
  await pause(400);
  ok(Math.abs((await still()).y - rest.y) <= 1, `${name}: ...also when you point at it`, { rest, now: await box() });

  // dropped lower than there's room for
  const drag = async (dy) => {
    const t = await note.locator(".title").boundingBox();
    await page.mouse.move(t.x + 20, t.y + 8);
    await page.mouse.down();
    await page.mouse.move(t.x + 20, t.y + 8 + dy, { steps: 8 });
    await page.mouse.up();
    await pause(500);
    return still();
  };
  const dropped = await drag(end - 30 - rest.y);
  ok(whole(dropped) && dropped.y > end - dropped.height - 40, `${name}: dropped too low, it's whole again, as low as it can be`, { dropped, end });
  const higher = await drag(-150);
  ok(Math.abs(higher.y - (dropped.y - 150)) <= 3, `${name}: dropped where there's room, it's just there`, { higher, dropped });
  await drag(150);

  // a long question makes it longer as you type
  const field = S(".card:not(.composer, .asking) :is(input, textarea)").first();
  await field.click();
  await page.keyboard.type("And what happens to it once the beam is twice as long, with the load in the middle?");
  await pause(300);
  const typed = await still();
  ok(typed.height > dropped.height + 30 && whole(typed), `${name}: you type a long question: it grows with it, still whole`, { typed, dropped, end });
  await field.fill("");
  await pause(300);

  // the next answer makes it longer
  await S(".card:not(.composer, .asking) :is(input, textarea)").first().click();
  await page.keyboard.type("And then?");
  await page.keyboard.press("Enter");
  const a = await next();
  const tall = [];
  for (const part of LONG.split(/(?<=\n\n)/)) a.say(part), await pause(120), tall.push(await box());
  a.done("");
  await pause(700);
  const long = await still();
  ok(long.height > dropped.height + 60 && whole(long), `${name}: its answer gets longer: it grows upwards, still whole`, { long, end });
  // an answer longer than its note: the wheel reads on in it, and stops at its end
  const body = await note.locator(".body").boundingBox();
  await page.mouse.move(body.x + 40, body.y + 60);
  const p1 = await pos();
  await turn(-3000);
  const top = await note.locator(".body").evaluate((e) => e.scrollTop);
  await turn(120);
  const on2 = await note.locator(".body").evaluate((e) => e.scrollTop);
  await turn(3000);
  ok(top === 0 && on2 > 100 && (await turn(200)) === p1, `${name}: the mouse on a long answer: the wheel reads on in it, the page stays`, { top, on2, p1, now: await pos() });
  ok(tall.every(whole), `${name}: ...all the way`, { tall: tall.map((b) => Math.round(b.y + b.height)), end });
  {
    // With a finger: a tap where the ✕ will be only brings up the buttons. (It deleted the note.)
  {
    await page.mouse.move(300, 20);
    await page.waitForTimeout(400);
    const x = await note.locator(".hbs .hb").evaluateAll((all) => { const b = all.filter((b) => b.offsetWidth).at(-1).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }); // (the corner)
    const finger = await page.context().newCDPSession(page);
    await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x.x + x.width / 2, y: x.y + x.height / 2 }] });
    await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(600);
    const there = await S(".card.pinned").count();
    const seen = there ? await note.locator('[data-act="del"]').evaluate((b) => +getComputedStyle(b).opacity) : 0;
    ok(there === 1 && seen === 1, `${name}: a finger on a pinned note's corner: the buttons come up, the note stays`, { there, seen });
    await finger.detach();
  }
  // Straight to the lit pin, and press: it's the pin you press. (The other buttons come as the mouse does; the
    // pin made room for them, and the ✕ slipped under the mouse: the note was deleted.)
    await page.mouse.move(300, 20);
    await page.waitForTimeout(400);
    const lit = note.locator('[data-act="pin"]');
    const spot = await lit.boundingBox();
    const notes = await S(".card:has(.turns)").count();
    await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await page.waitForTimeout(150);
    const under = await lit.boundingBox();
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(600);
    const left = await S(".card:has(.turns)").count();
    const unpinned = left && !(await note.evaluate((c) => c.classList.contains("pinned")));
    ok(Math.abs(under.x - spot.x) < 1 && left === notes && unpinned, `${name}: straight to the lit pin and press: it stays where it is, and the note is unpinned, not deleted`, { spot, under, notes, left, unpinned });
  }
  ok(!errors.length, `${name}: no errors`, errors);
  if (process.env.OUT) await page.screenshot({ path: path.join(process.env.OUT, `${name}.png`) });
  await page.close();
}

try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, syncOn: false, dblUses: 9 }));
  await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "margin-page")));
  await check("chat", "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", "margin-notes", 'p:has-text("At the fixed support")', (page) =>
    page.evaluate(() => {
      const box = document.querySelector('[contenteditable="true"], textarea').getBoundingClientRect();
      const pane = document.querySelector(".scroll").getBoundingClientRect();
      return Math.min(box.top, pane.bottom);
    }));
  await check("website", "https://wiki.example/beams", "margin-page", "p >> nth=4", async () => 860);
  await check("website in a box", "https://wiki.example/app", "margin-page", "p >> nth=4", async () => 860);
} catch (e) {
  ok(false, "the test ran to its end", String(e && e.stack).slice(0, 700));
}
await ctx.close();
server.close();
console.log(bad ? `\n${bad} failed` : "\nall good");
process.exit(bad ? 1 : 0);
