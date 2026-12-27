// Making a note bigger (mocked, offline), in a chat and on a website: every note has the button at its
// top right, it opens in the middle of the screen in bigger type, and it goes back into its place by
// the same button, Esc or a press beside it. Nothing behind it moves, and nothing is left over.
// Run: node test/e2e-big.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-big-ext-"));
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-big-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const SHORT = "It's the **sign convention**: hogging moments count as negative here, so $M(x) = -P(L-x)$.";
const LONG = `It's the **sign convention**: hogging moments count as negative here, and the load bends the beam downwards, so

$$M(x) = -P(L-x)$$

If you took sagging as negative instead, the minus would go, and the deflection would come out the same in the end. Keep in mind:

${Array.from({ length: 16 }, (_, i) => `- Point ${i + 1}: the moment is largest at the wall, and it falls to zero at the free end, where there's nothing left to turn.`).join("\n")}

| Where | $M(x)$ |
|---|---:|
| Wall | $-PL$ |
| Free end | $0$ |

So the beam bends like a frown.`;
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const read = (f) => fs.readFileSync(path.join(here, f));
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const { pathname: p } = new URL(req.url, "https://x");
  const send = (type, body) => (res.writeHead(200, { "content-type": type }), res.end(body));
  const json = (obj) => send("application/json", JSON.stringify(obj));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    if (!(req.headers.host || "").startsWith("claude.ai")) return send("text/html; charset=utf-8", read("mock-wiki.html"));
    if (p.startsWith("/__mock/")) return send(p.endsWith(".css") ? "text/css" : "text/javascript", fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name, is_temporary: true });
    if (!p.endsWith("/completion")) return p.startsWith("/api/") ? json({}) : send("text/html; charset=utf-8", read("mock-claude.html"));
    const { prompt } = JSON.parse(raw);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(event("message_start", { message: { uuid: `a-${Date.now()}`, model: "claude-haiku-5-5" } }));
    for (const t of `${/LONG/.test(prompt) ? LONG : "Because the wall holds the beam there."}\n\nSubject: Beams\nNote title: The minus sign`.match(/[\s\S]{1,80}/g)) {
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } }));
      await new Promise((r) => setTimeout(r, /SLOW/.test(prompt) ? 180 : 8)); // (SLOW: about six seconds)
    }
    res.end(event("message_stop", {}));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-big-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${to},MAP wiki.example:443 ${to},MAP * ~NOTFOUND`],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true }));
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
for (let i = 0; i < 40 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await new Promise((r) => setTimeout(r, 100));

const page = await ctx.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
let host = "margin-notes"; // (on a website: margin-page)
const S = (sel, o) => page.locator(host).locator(sel, o);

// What's on the screen: where every note (or the place kept free for it) is, the big one, how far the page is scrolled
const look = () =>
  page.evaluate((host) => {
    const r = document.querySelector(host).shadowRoot;
    const box = (el) => (({ left, top, width, height }) => [left, top, width, height].map(Math.round))(el.getBoundingClientRect());
    const cards = [...r.querySelectorAll(".card")].filter((c) => c.getBoundingClientRect().height);
    const big = cards.find((c) => c.matches(".big"));
    const scroller = [...document.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 40).sort((a, b) => b.clientHeight - a.clientHeight)[0] || document.scrollingElement;
    const size = (c) => (c.querySelector(".a") ? parseFloat(getComputedStyle(c.querySelector(".a")).fontSize) : 0);
    return {
      places: cards.filter((c) => c !== big).map(box).sort((a, b) => a[1] - b[1]),
      type: size(cards.find((c) => c !== big && c.querySelector(".a"))),
      notes: cards.length,
      shade: r.querySelectorAll(".big-shade:not(.out)").length,
      scrolled: Math.round(host === "margin-page" ? scrollY : scroller.scrollTop),
      asking: r.querySelectorAll(".composer, .card.asking").length,
      big: big && {
        box: box(big),
        type: size(big),
        quote: big.querySelector(".quote") && big.querySelector(".quote").checkVisibility() ? big.querySelector(".quote").textContent.trim() : "",
        buttons: [...big.querySelectorAll(".hb")].filter((b) => b.checkVisibility()).map((b) => b.dataset.act),
        read: Math.round(big.querySelector(".body").scrollTop),
        inside: big.scrollWidth <= big.clientWidth && [...big.querySelectorAll(".head, .body, .foot")].every((e) => { const b = e.getBoundingClientRect(), c = big.getBoundingClientRect(); return b.left >= c.left - 1 && b.right <= c.right + 1 && b.bottom <= c.bottom + 1; }), // prettier-ignore
      },
    };
  }, host);
const same = (a, b, px = 1) => a.length === b.length && a.every((v, i) => v.every((n, k) => Math.abs(n - b[i][k]) <= px));
const inTheMiddle = (l, [w, h]) => !!l.big && Math.abs(l.big.box[0] + l.big.box[2] / 2 - w / 2) <= 1 && l.big.box[1] >= 8 && l.big.box[1] + l.big.box[3] <= h - 8;
const button = (card) => card.locator('.hb[data-act="expand"]');
const settled = 560; // ms: open or closed, and everything back in its place

// ---------- in a chat ----------
const CHAT = "44444444-2222-4333-8444-555555555555";
const KEY = `margin:claude:${CHAT}`;
const LINES = ["Setup", "Cut the beam at a distance", "For small deflections", "3. Integrate twice"];
await page.goto(`https://claude.ai/chat/${CHAT}`);
await page.waitForSelector(".font-claude-response .katex");
const lines = await page.evaluate((starts) => starts.map((s) => [...document.querySelectorAll(".font-claude-response > *")].map((e) => e.innerText.replace(/\s+/g, " ").trim()).find((t) => t.startsWith(s))), LINES);
const noteOf = (i, more = {}) => ({ id: `big${i}`, msgIndex: 0, lineText: lines[i], quote: i === 1 ? "Cut the beam at a distance $x$ from the wall" : lines[i], title: `Question ${i + 1}?`, turns: [{ q: `Question ${i + 1}?`, a: SHORT }], state: "open", mode: "dock", createdAt: 1000 + i, ...more });
async function chat(notes, [width, height] = [1440, 900]) {
  host = "margin-notes";
  await page.setViewportSize({ width, height });
  await page.goto("about:blank");
  await sw.evaluate(([k, notes]) => chrome.storage.local.set({ [k]: { sideConvId: null, chatTitle: "Beam", notes, updated: Date.now() } }), [KEY, notes]);
  await page.goto(`https://claude.ai/chat/${CHAT}`);
  // (there, and in their place: on a slow computer that's a moment later, and until then you can't see them)
  await page.waitForFunction((n) => [...(document.querySelector("margin-notes")?.shadowRoot.querySelectorAll(".card[data-id]") || [])].filter((c) => c.offsetWidth).length === n, notes.length);
  await wait(700);
}
const card = (i) => S(`.card[data-id="big${i}"]`);
const four = () => [noteOf(0), noteOf(1, { turns: [{ q: "Question 2?", a: LONG }] }), noteOf(2, { state: "folded" }), noteOf(3)];

await chat(four());
{
  const has = [];
  for (const i of [0, 1, 2, 3]) {
    has.push(await card(i).evaluate((c) => {
      const b = [...c.querySelectorAll(".hbs .hb")].filter((b) => b.checkVisibility());
      const r = (e) => e.getBoundingClientRect();
      return { acts: b.map((x) => x.dataset.act).join(), right: Math.round(r(c).right - r(b[b.length - 1]).right), top: Math.round(r(b[0]).top - r(c).top), title: c.querySelector('[data-act="expand"]').title };
    })); // prettier-ignore
  }
  ok(has.every((h) => /(^|,)expand,pin,min,del$/.test(h.acts) && h.right < 14 && h.top < 14 && h.title === "Make it bigger"), "chat: every note, short, long or folded, has the button at its top right, beside pin, hide and delete", has);
}

// A long one: into the middle and back, by each of the three ways
await card(1).locator(".a").first().click({ position: { x: 5, y: 5 } }); // (you're on it: its suggestions are there)
await wait(settled);
const before = await look();
for (const [way, back] of [
  ["its button", () => button(S(".card.big")).click()],
  ["Esc", () => page.keyboard.press("Escape")],
  ["a press beside it", () => page.mouse.click(60, 450)],
]) {
  await card(1).hover();
  await button(card(1)).click();
  await wait(settled);
  const l = await look();
  if (way === "its button") {
    ok(inTheMiddle(l, [1440, 900]) && l.big.box[2] === 780 && l.shade === 1, "chat: one press and the note is in the middle of the screen, over a soft shade", l.big);
    ok(l.big.type >= 16 && l.big.type > l.type + 2 && l.big.inside, "chat: ...in bigger type, everything inside it", { big: l.big.type, small: l.type });
    ok(/^Cut the beam at a distance/.test(l.big.quote) && l.big.buttons.join() === "expand" && l.big.read === 0, "chat: ...with the line it's about on top, one button, and the answer from its start", l.big);
    ok(same(l.places, before.places) && l.scrolled === before.scrolled, "chat: ...while its place stays free and nothing behind it moves", { before: before.places, now: l.places });
  }
  await back();
  await wait(settled);
  const a = await look();
  ok(!a.big && !a.shade && a.notes === 4 && same(a.places, before.places) && a.scrolled === before.scrolled && !a.asking, `chat: ${way} puts it back exactly where it was, and nothing is left over`, { places: a.places, before: before.places, notes: a.notes, shade: a.shade });
}

// A source's little pill in the sentence you double-click isn't part of the quote, and the note stays beside its line
{
  await chat([]);
  const at = await page.evaluate(() => {
    const p = [...document.querySelectorAll(".font-claude-response > p")].find((e) => /^For small deflections/.test(e.textContent));
    p.insertAdjacentHTML("beforeend", ' <span data-testid="webpage-citation-pill"><a href="#"><span>Wikipedia</span><span>+2</span></a></span>');
    const r = p.getBoundingClientRect();
    return [r.left + 60, r.top + 12];
  });
  await wait(400);
  await page.mouse.dblclick(...at);
  await wait(settled);
  const quote = await S(".composer .quote").innerText();
  await page.keyboard.type("why?");
  await page.keyboard.press("Enter");
  await S(".card[data-id] .a").first().waitFor();
  await wait(900);
  const top = (await S(".card[data-id]").first().boundingBox()).y;
  ok(/^For small deflections/.test(quote) && !/Wikipedia/.test(quote) && Math.abs(top - at[1]) < 60, "chat: a source's little pill stays out of the quote, and the note stands beside its line", { quote, top, at });
}

// A main point with points under it, a step with a formula or code under it: a double-click asks about that one,
// not about the first thing under it; and an older note on a point under it still stands beside its line
{
  await chat([]);
  await page.evaluate(() => {
    const r = [...document.querySelectorAll(".font-claude-response")].pop();
    const eq = (t) => `<span class="katex-display"><span class="katex"><span class="katex-html"><span class="mord">${t}</span></span></span></span>`;
    r.innerHTML = `<p>Two parts.</p><ul><li id="m1">Main point about loads<ul><li id="m2">Dead load</li><li>Live load</li></ul></li></ul><ol><li id="m3">Integrate twice:${eq("EIv")}</li></ol><p id="m4">The moment is ${eq("M=Px")} where P is the load.</p><ol><li id="m5">Run this:<pre><code>pip install x</code></pre></li></ol><ul><li><p id="m6">Its own paragraph</p><ul><li>Under it</li></ul></li></ul>`;
    r.scrollIntoView();
  });
  await wait(600);
  const got = {};
  for (const id of ["m1", "m2", "m3", "m4", "m5", "m6"]) {
    const [x, y] = await page.evaluate((id) => {
      const g = document.createRange();
      g.selectNodeContents(document.getElementById(id).firstChild);
      const r = g.getBoundingClientRect();
      return [r.left + 20, r.top + r.height / 2];
    }, id);
    await page.mouse.move(x, y);
    await wait(150);
    await page.mouse.dblclick(x, y);
    await wait(450);
    const box = S(".composer");
    got[id] = (await box.count()) ? [(await box.locator(".quote").innerText()).replace(/\s+/g, " "), Math.abs((await box.boundingBox()).y - y) < 40] : null;
    await page.keyboard.press("Escape");
    await wait(200);
  }
  const want = { m1: "Main point about loads", m2: "Dead load", m3: "Integrate twice: EIv", m4: "The moment is M=Px where P is the load.", m5: "Run this:", m6: "Its own paragraph" };
  ok(Object.keys(want).every((k) => got[k] && got[k][0] === want[k] && got[k][1]), "chat: a double-click on a main point asks about it, beside it, not about the first point under it", got);

  // (what a note from before knew: the line before and after its own, main points not among them)
  const print = (t) => {
    let x = 5381;
    for (const c of t.replace(/\s/g, "")) x = (x * 33) ^ c.charCodeAt(0);
    return (x >>> 0).toString(36);
  };
  const same = "Check the units of the load";
  await chat([]);
  await page.evaluate((same) => {
    const r = [...document.querySelectorAll(".font-claude-response")].pop();
    r.innerHTML = `<p>Two parts.</p><ul>${["One", "Two", "Three"].map((t) => `<li>Case ${t}<ul><li id="c${t}">${same}</li></ul></li>`).join("")}</ul><p>Done.</p>`;
  }, same);
  await wait(400);
  await sw.evaluate(([k, note]) => chrome.storage.local.set({ [k]: { sideConvId: null, chatTitle: "Beam", notes: [note], updated: Date.now() + 1000 } }), [KEY, { ...noteOf(0), id: "older", lineText: same, quote: same, near: [print("Two parts."), print(same), print(same), ""] }]);
  await S('.card[data-id="older"]').waitFor({ timeout: 5000 }).catch(() => {});
  await wait(900);
  const top = async (sel) => (await page.locator(sel).boundingBox()).y;
  const note = (await S('.card[data-id="older"]').count()) ? await S('.card[data-id="older"]').first().boundingBox() : null;
  const at = { one: await top("#cOne"), two: await top("#cTwo"), three: await top("#cThree") };
  const lostNote = await S(".mb-pill").innerText().catch(() => "");
  const marked = await page.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg .mk rect, svg .mk path")].map((e) => Math.round(e.getBoundingClientRect().top)));
  ok(!!note && marked.some((y) => Math.abs(y - at.two) < 12) && !marked.some((y) => Math.abs(y - at.one) < 12 || Math.abs(y - at.three) < 12), "chat: an older note on a point under a main point still finds its own, among others that say the same", { note, at, marked, lostNote });
}

// Words selected over more lines: all of them light up, in the question box, in the note and after a reload; a click on any of them goes to the note
{
  await chat([]);
  const fill = () => page.evaluate(() => {
    const r = [...document.querySelectorAll(".font-claude-response")].pop();
    r.innerHTML = `<p id="w1">First paragraph about beams and loads.</p><p id="w2">Second paragraph about moments.</p><ul><li id="w3">Main point about shear<ul><li id="w4">Under it</li></ul></li></ul><p id="w5">The last one stays as it is.</p>`;
  });
  await fill();
  await wait(500);
  // where the words sit: [left, right] of the text of a line, from its n-th letter to its m-th
  const words = (id, a, b) =>
    page.evaluate(([id, a, b]) => {
      const n = document.getElementById(id).firstChild;
      const g = document.createRange();
      g.setStart(n, a);
      g.setEnd(n, b ?? n.data.length);
      const r = g.getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    }, [id, a, b]);
  const from = await words("w1", 6);
  const to = await words("w3", 0, 10);
  await page.mouse.move(from.left + 1, from.y);
  await page.mouse.down();
  await page.mouse.move(to.left + 5, to.y, { steps: 4 });
  await page.mouse.move(to.right - 1, to.y, { steps: 3 });
  await page.mouse.up();
  await wait(400);
  await S(".sel-chip").click();
  await wait(settled);
  // what's lit up: one [left, right, middle] per row of words
  const lit = () =>
    page.evaluate(() =>
      [...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg g.mk")].map((g) => {
        const r = g.getBoundingClientRect();
        return [r.left, r.right, r.top + r.height / 2];
      })
    );
  const second = await words("w2", 0);
  const want = [from, second, to];
  const right = (got) => got.length === 3 && want.every((w) => got.some(([l, r, y]) => Math.abs(l - w.left) < 6 && Math.abs(r - w.right) < 6 && Math.abs(y - w.y) < 8));
  const inBox = await lit();
  await page.keyboard.type("why?");
  await page.keyboard.press("Enter");
  await S(".card[data-id] .a").first().waitFor();
  await wait(900);
  const inNote = await lit();
  await page.mouse.click(700, 20);
  await wait(300);
  await page.mouse.click(second.left + 40, second.y);
  await wait(700);
  const opened = await S(".card[data-id].focus").count();
  await page.reload();
  await page.waitForSelector(".font-claude-response .katex");
  await fill();
  await wait(1200);
  const again = await lit();
  ok(right(inBox) && right(inNote) && opened === 1 && right(again), "chat: words selected over more lines all light up, and a click on any of them goes to the note", { want, inBox, inNote, opened, again });
}

// Every button in the row has its words in the middle: with Study mode's "Test me" too
{
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
  await chat(four());
  await card(0).locator(".a").first().click({ position: { x: 5, y: 5 } });
  await wait(settled);
  // (where its capitals are: the baseline, an empty box stands on it, less half their height)
  const off = await card(0).locator(".more-row > button").evaluateAll((all) =>
    all.map((b) => {
      const words = b.querySelector(":scope > span:not(.roomy)") || b;
      const mark = Object.assign(document.createElement("i"), { style: "display:inline-block;width:0;height:0" });
      words.prepend(mark);
      const s = getComputedStyle(words);
      const g = document.createElement("canvas").getContext("2d");
      g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const r = b.getBoundingClientRect();
      const d = mark.getBoundingClientRect().bottom - g.measureText("H").actualBoundingBoxAscent / 2 - (r.top + r.height / 2);
      mark.remove();
      return Math.round(d * 10) / 10;
    })
  );
  ok(off.length === 3 && off.every((d) => Math.abs(d) < 1.2 && Math.abs(d - off[0]) < 0.3), "chat: the words on a note's small buttons sit in the middle of them, all at one height", off);
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: false }));
  await chat(four());
}

// With a finger, with the keyboard, in Windows' high contrast (websites: test/e2e-web-lines.mjs)
{
  await chat(four());
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const b = await card(0).locator('.hb[data-act="del"]').boundingBox();
  const tap = async () => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await wait(700);
  };
  await tap();
  const first = [await card(0).count(), await card(0).locator(".hbs").evaluate((h) => +getComputedStyle(h).opacity).catch(() => 0)];
  await tap();
  ok(first.join() === "1,1" && !(await card(0).count()), "chat: a finger on a note's corner: its buttons come up; only the next tap presses one", first);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await cdp.detach();

  await chat(four());
  await card(0).locator(".foot textarea").focus();
  await page.keyboard.press("Tab");
  const next = () => page.evaluate(() => (document.querySelector("margin-notes").shadowRoot.activeElement || {}).className || "");
  const empty = await next();
  await card(0).locator(".foot textarea").focus();
  await page.keyboard.type("why?");
  await page.keyboard.press("Tab");
  ok(!/\bgo\b/.test(empty) && /\bgo\b/.test(await next()), "chat: Tab goes to the send button only once there's something to send", { empty });

  await chat(four());
  await card(0).locator(".a").first().click({ position: { x: 5, y: 5 } });
  await wait(settled);
  await page.keyboard.press("Tab"); // (from here on it's the keyboard)
  const on = () => page.evaluate(() => {
    const a = document.querySelector("margin-notes").shadowRoot.activeElement;
    return a ? a.dataset.act || a.localName : "nothing";
  }); // prettier-ignore
  const kept = [];
  for (const act of ["pin", "pin"]) {
    await card(0).locator(`.hb[data-act="${act}"]`).focus();
    await page.keyboard.press("Enter");
    await wait(settled);
    kept.push(await on());
  }
  await card(0).locator(".more-row > button").first().focus();
  await page.keyboard.press("Enter");
  await wait(settled);
  kept.push(await on());
  ok(kept.join() === "pin,pin,textarea", "chat: pressing a note's button with the keyboard keeps you in that note", kept);

  await chat(four());
  await page.emulateMedia({ forcedColors: "active" });
  await S(".mb-pill").click();
  await wait(500);
  const edges = await page.evaluate(() => [".card", ".field", ".mb-pill", ".mb-tray"].filter((q) => getComputedStyle(document.querySelector("margin-notes").shadowRoot.querySelector(q)).outlineStyle !== "solid"));
  ok(!edges.length, "chat: in Windows' high contrast, notes, fields and the list keep an edge", edges);
  await page.emulateMedia({ forcedColors: null });
  await chat(four());
}

// Study mode's suggestions take two rows in a slim note. The last notes of a chat keep that much room
// from the start, so nothing slips when you get to one, make it big and put it back.
{
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
  await chat(four());
  const seen = [await look()];
  await card(1).locator(".a").first().click({ position: { x: 5, y: 5 } });
  await wait(settled);
  seen.push(await look());
  const row = await card(1).locator(".more-row").evaluate((e) => e.offsetHeight);
  await card(1).hover();
  await button(card(1)).click();
  await wait(settled);
  await button(S(".card.big")).click();
  await wait(settled);
  seen.push(await look());
  await page.mouse.move(60, 450);
  await wait(settled);
  seen.push(await look());
  const tops = seen.map((l) => l.places.slice(0, 2).map((p) => p[1]).join());
  ok(row > 60 && new Set(tops).size === 1 && same(seen[2].places, seen[1].places) && same(seen[3].places, seen[1].places), `chat: Study mode, near the end of the chat: a note and the one above it never move (${tops.join(" | ")}; suggestions ${row} px)`, seen.map((l) => l.places));
  await sw.evaluate(() => chrome.storage.local.remove("studyMode"));
}

// Two quick presses
await card(1).hover();
await button(card(1)).dblclick();
await wait(settled);
ok(!!(await look()).big, "chat: a double-click on the button opens it, it doesn't close it again");
{
  const line = await page.evaluate(() => { const e = [...document.querySelectorAll(".font-claude-response > *")].find((e) => /^5\. Tip/.test(e.innerText) || /^Evaluate at/.test(e.innerText)); const b = e.getBoundingClientRect(); return { x: 200, y: 450, there: !!b }; }); // prettier-ignore
  await page.mouse.dblclick(300, line.y);
  await wait(settled);
  const l = await look();
  ok(!l.big && !l.asking && l.notes === 4, "chat: a double-click beside it only closes it: no question box on the chat behind it", l);
}

// Reading in it moves only the answer
await card(1).hover();
await button(card(1)).click();
await wait(settled);
{
  const was = (await look()).scrolled;
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 300);
  await wait(250);
  const wheeled = await look();
  await page.keyboard.press("PageDown");
  await wait(350);
  const paged = await look();
  for (let i = 0; i < 12; i++) await page.keyboard.press("PageDown"), await wait(60);
  await page.keyboard.press(" ");
  await page.mouse.wheel(0, 900);
  await wait(300);
  const end = await look();
  await page.mouse.move(100, 450);
  await page.mouse.wheel(0, 400);
  await wait(300);
  const beside = await look();
  ok(wheeled.big.read > 200 && paged.big.read > wheeled.big.read + 100, "chat: the wheel and Page Down read on in it", { wheeled: wheeled.big.read, paged: paged.big.read });
  ok([wheeled, paged, end, beside].every((l) => l.scrolled === was), "chat: ...and never move the chat behind it, not even past its end or beside it", [was, wheeled.scrolled, paged.scrolled, end.scrolled, beside.scrolled]);

  // asking on in it
  await S(".card.big .foot textarea").click();
  await page.keyboard.type("Why the wall?");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /Because the wall holds/.test(document.querySelector("margin-notes").shadowRoot.querySelector(".card.big .turns").innerText) && !document.querySelector("margin-notes").shadowRoot.querySelector(".card.big.busy"), null, { timeout: 15000 }).catch(() => {});
  await wait(500);
  const asked = await look();
  ok(!!asked.big && asked.big.box[2] === 780 && (await S(".card.big .q").count()) >= 1 && /Because the wall holds/.test(await S(".card.big .turns").innerText()), "chat: you can ask on in the big note, and its answer comes there", { big: asked.big });
  await S(".card.big .foot textarea").click();
  await page.keyboard.type("and then");
  await page.keyboard.press("Escape");
  await wait(settled);
  const l = await look();
  const small = await card(1).evaluate((c) => ({ typed: c.querySelector(".foot textarea").value, end: c.querySelector(".body").scrollTop + c.querySelector(".body").clientHeight >= c.querySelector(".body").scrollHeight - 2, text: /Because the wall holds/.test(c.querySelector(".turns").innerText) }));
  ok(!l.big && small.text && small.end && small.typed === "and then", "chat: ...back beside its line it shows the new answer, and what you had begun to type", small);
}

// A folded one, opened with the keyboard
await chat(four());
{
  await card(2).hover();
  await wait(300);
  const was = await look();
  await button(card(2)).focus();
  await page.keyboard.press("Enter");
  await wait(settled);
  const l = await look();
  ok(!!l.big && l.big.type >= 16 && l.big.box[3] > 150 && same(l.places, was.places), "chat: a folded note opens whole, and its folded place stays as it is", { was: was.places, now: l.places, big: l.big });
  await page.keyboard.press("Escape");
  await wait(settled);
  const back = await look();
  const on = await page.evaluate(() => { const a = document.querySelector("margin-notes").shadowRoot.activeElement; return a && a.dataset.act; }); // prettier-ignore
  ok(!back.big && same(back.places, was.places) && (await card(2).evaluate((c) => c.classList.contains("folded"))) && on === "expand", "chat: ...and is folded again afterwards; opened with the keyboard, you're back on its button", { on, back: back.places, was: was.places });
}

// One you pinned, one you moved: back to where you put them
await chat([noteOf(0, { mode: "pin", scr: { x: 420, y: 560 }, w: 300 }), noteOf(1), noteOf(3)]);
{
  const moved = await card(3).boundingBox();
  await page.mouse.move(moved.x + 60, moved.y + 20);
  await page.mouse.down();
  await page.mouse.move(moved.x - 200, moved.y - 90, { steps: 8 });
  await page.mouse.up();
  await wait(settled);
  for (const [i, what, cls] of [[0, "pinned", "pinned"], [3, "moved", "free"]]) { // prettier-ignore
    await card(i).locator(".a").first().click({ position: { x: 5, y: 5 } }); // (you're on it: its suggestions are there)
    await page.mouse.move(700, 880);
    await wait(settled);
    const was = await look();
    const at = await card(i).boundingBox();
    await card(i).locator(".title").hover({ position: { x: 20, y: 10 } });
    await button(card(i)).click();
    await wait(settled);
    const l = await look();
    await button(S(".card.big")).click();
    await wait(settled);
    await page.mouse.move(700, 880);
    await wait(300);
    const back = await look();
    const now = await card(i).boundingBox();
    ok(inTheMiddle(l, [1440, 900]) && l.big.buttons.join() === "expand" && !back.big && same(back.places, was.places) && Math.abs(now.x - at.x) <= 1 && (await card(i).evaluate((c, k) => c.classList.contains(k), cls)), `chat: a ${what} note opens the same way, and goes back to where you put it`, { big: l.big, was: was.places, back: back.places, cls: await card(i).getAttribute("class") });
  }
}

// While its answer is still arriving
await chat([noteOf(0)]);
{
  const line = await page.evaluate((t) => { const e = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(t)); const b = e.getBoundingClientRect(); return { x: b.left + 60, y: b.top + 12 }; }, LINES[1]); // prettier-ignore
  await page.mouse.dblclick(line.x, line.y);
  await wait(250);
  await page.keyboard.type("LONG and SLOW");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /sign convention/.test(document.querySelector("margin-notes").shadowRoot.querySelector(".card.busy .turns .a")?.innerText || ""));
  const id = await S(".card.busy").getAttribute("data-id");
  const its = S(`.card[data-id="${id}"]`);
  await its.locator(".title").hover({ position: { x: 20, y: 10 } });
  await button(its).click();
  await wait(settled);
  const early = await its.evaluate((c) => ({ big: c.classList.contains("big"), busy: c.classList.contains("busy"), words: c.querySelector(".turns").innerText.length }));
  await page.waitForFunction((id) => !document.querySelector("margin-notes").shadowRoot.querySelector(`.card[data-id="${id}"]`).classList.contains("busy"), id, { timeout: 12000 });
  await wait(400);
  const l = await look();
  const late = await its.evaluate((c) => ({ big: c.classList.contains("big"), words: c.querySelector(".turns").innerText.length, end: /like a frown/.test(c.querySelector(".turns").innerText), title: c.querySelector(".title").innerText.trim() }));
  ok(early.big && early.busy && late.big && late.words > early.words && late.end && late.title === "The minus sign" && inTheMiddle(l, [1440, 900]) && l.big.inside, "chat: made big while its answer is still arriving, the rest arrives in it, and its title too", { early, late, big: l.big });
  await page.keyboard.press("Escape");
  await wait(settled);
  const back = await look();
  ok(!back.big && !back.shade && back.notes === 2 && (await its.evaluate((c) => /like a frown/.test(c.querySelector(".turns").innerText) && !c.classList.contains("stand"))), "chat: ...and the whole answer is in the note afterwards", back);
  // the same note, deleted in another tab while you're reading it here
  await its.locator(".title").hover({ position: { x: 20, y: 10 } });
  await button(its).click();
  await wait(settled);
  const open = !!(await look()).big;
  await sw.evaluate(async ([k, id]) => {
    const s = (await chrome.storage.local.get(k))[k];
    s.notes = s.notes.filter((n) => n.id !== id);
    s.updated = Date.now();
    (s.gone = s.gone || {})[id] = Date.now();
    await chrome.storage.local.set({ [k]: s });
  }, [KEY, id]);
  await wait(900);
  const gone = await look();
  ok(open && !gone.big && !gone.shade && gone.notes === 1, "chat: deleted in another tab, it's gone here too, and so is the shade", { open, gone });
}

// To its line
await chat(four());
{
  await card(0).hover();
  await button(card(0)).click();
  await wait(settled);
  await S(".card.big .quote").click();
  await wait(1100);
  const l = await look();
  const seen = await page.evaluate((t) => { const e = [...document.querySelectorAll(".font-claude-response > *")].find((e) => e.innerText.startsWith(t)); const b = e.getBoundingClientRect(); return b.top > 0 && b.bottom < innerHeight; }, LINES[0]); // prettier-ignore
  ok(!l.big && !l.shade && seen, "chat: pressing the line on top closes it and shows you that line", l);
}

// A menu over it: Esc is for the menu first
await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
await chat(four());
{
  await card(0).hover();
  await button(card(0)).click();
  await wait(settled);
  const model = S('.card.big .foot, .card.big .more').locator('[data-act="model"], .model').first();
  await model.click();
  await wait(250);
  const open = await S(".palette").count();
  await page.keyboard.press("Escape");
  await wait(300);
  const big = !!(await look()).big;
  ok(open === 1 && big && !(await S(".palette").count()), "chat: with the list of AIs open over it, Esc closes that list first", { open, big });
  // the chat changes under it: nothing of it stays behind
  await page.evaluate(() => { history.pushState({}, "", "/chat/55555555-2222-4333-8444-555555555555"); }); // prettier-ignore
  await wait(1800);
  const l = await page.evaluate(() => { const r = document.querySelector("margin-notes")?.shadowRoot; return r ? { big: r.querySelectorAll(".card.big, .card.stand").length, shade: r.querySelectorAll(".big-shade").length } : { big: 0, shade: 0 }; }); // prettier-ignore
  ok(!l.big && !l.shade, "chat: going to another chat takes it along: no shade left over the new one", l);
}
await sw.evaluate(() => chrome.storage.local.remove("studyMode"));

// Half a screen, where notes stand under their lines and this one is cut off at the chat's edge
await chat(four(), [760, 900]);
{
  await card(1).hover();
  await wait(settled);
  await card(1).locator(".title").hover();
  const was = await look();
  await button(card(1)).click();
  await wait(settled);
  const l = await look();
  ok(inTheMiddle(l, [760, 900]) && l.big.box[2] >= 700 && l.big.inside && l.scrolled === was.scrolled, "half a screen: it takes the whole width there is, and the chat stays where it is", { big: l.big, was: was.scrolled, now: l.scrolled });
  await page.keyboard.press("Escape");
  await wait(settled);
  const a = await look();
  ok(!a.big && a.scrolled === was.scrolled && same(a.places.map((p) => [p[0], p[1]]).slice(0, 2), l.places.map((p) => [p[0], p[1]]).slice(0, 2)), "half a screen: ...and goes back under its line", { l: l.places, a: a.places });
}

// Someone who'd rather not see movement
await page.emulateMedia({ reducedMotion: "reduce" });
await chat(four());
{
  await card(0).hover();
  const moved = await card(0).evaluate((c) => {
    c.querySelector('[data-act="expand"]').click();
    return { moving: document.querySelector("margin-notes").shadowRoot.getAnimations().filter((a) => a.effect.getKeyframes().some((k) => "transform" in k || "height" in k) && a.effect.target.closest(".card")).length, big: c.classList.contains("big") };
  });
  await wait(450);
  await page.keyboard.press("Escape");
  await wait(120);
  const l = await look();
  ok(moved.big && !moved.moving && !l.big && l.notes === 4, "chat: with less movement asked for, it's simply there, and simply gone", { moved, notes: l.notes });
}
await page.emulateMedia({ reducedMotion: "no-preference" });

// ---------- on a website ----------
host = "margin-page";
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto("https://wiki.example/wiki/Tide_pool");
await page.waitForFunction(() => !!document.querySelector("margin-page"));
await wait(500);
await page.bringToFront();
const answered = () => page.waitForFunction(() => { const s = document.querySelector("margin-page").shadowRoot; return s.querySelector(".card .a") && !s.querySelector(".card.busy"); }, null, { timeout: 15000 }); // prettier-ignore
for (const [n, q] of [[0, "LONG"], [1, "why?"]]) { // prettier-ignore
  const at = await page.evaluate((n) => { const p = [...document.querySelectorAll("p")].filter((p) => p.innerText.length > 120)[n]; const r = document.createRange(); r.selectNodeContents(p); const b = r.getClientRects()[0]; return { x: b.left + 60, y: b.top + 10 }; }, n); // prettier-ignore
  await page.mouse.dblclick(at.x, at.y);
  await wait(200);
  await page.keyboard.type(q);
  await page.keyboard.press("Enter");
  await wait(100);
  await answered();
  await wait(500);
}
{
  const first = S(".card:not(.stand, .big)").first();
  await first.locator(".title").click(); // (from its title alone to the whole note)
  await wait(settled);
  await page.mouse.wheel(0, 40);
  await wait(200);
  const was = await look();
  for (const [way, back] of [
    ["its button", () => button(S(".card.big")).click()],
    ["Esc", () => page.keyboard.press("Escape")],
    ["a press beside it", () => page.mouse.click(60, 450)],
  ]) {
    await first.hover();
    await button(first).click();
    await wait(settled);
    const l = await look();
    if (way === "its button") {
      ok(inTheMiddle(l, [1440, 900]) && l.shade === 1 && l.big.type >= 16 && l.big.type > l.type + 2 && l.big.inside, "website: a note opens in the middle of the screen, in bigger type", { big: l.big, small: l.type });
      ok(l.big.buttons.sort().join() === "copy,expand", "website: ...with two buttons: copy it, and back to small", l.big.buttons);
      const round = await S(".card.big").evaluate((c) => [c.matches(".slim"), ...[...c.querySelectorAll(".hbs .hb")].filter((b) => b.offsetWidth).map((b) => `${b.offsetWidth}x${b.offsetHeight}`)]);
      ok(round.join() === "true,32x32,32x32", "website: ...as round as in chats, also when the note beside its line is narrow", round);
      ok(/tide pool/i.test(l.big.quote) && same(l.places, was.places) && l.scrolled === was.scrolled, "website: ...with its line on top; its place stays free and nothing behind it moves", { quote: l.big.quote, was: was.places, now: l.places });
      await page.mouse.move(720, 450);
      await page.mouse.wheel(0, 2000);
      await page.keyboard.press("PageDown");
      await page.mouse.move(60, 450);
      await page.mouse.wheel(0, 500);
      await wait(350);
      const r = await look();
      ok(r.scrolled === was.scrolled, "website: reading in it never moves the page behind it", [was.scrolled, r.scrolled]);
    }
    await back();
    await wait(settled);
    const a = await look();
    ok(!a.big && !a.shade && a.notes === 2 && same(a.places, was.places) && a.scrolled === was.scrolled && !a.asking, `website: ${way} puts it back exactly where it was`, { places: a.places, was: was.places, notes: a.notes });
  }
  await first.hover();
  await button(first).dblclick();
  await wait(settled);
  const opened = await look();
  await page.mouse.dblclick(300, 290); // (on the text of the page)
  await wait(settled);
  const l = await look();
  ok(!!opened.big && !l.big && !l.asking && l.notes === 2, "website: a double-click opens it, one beside it closes it and asks nothing", { opened: !!opened.big, l });
}

// Half a screen, and pinned
await page.setViewportSize({ width: 760, height: 900 });
await wait(700);
{
  const first = S(".card:not(.stand, .big)").first();
  await first.locator(".title").click();
  await wait(settled);
  await first.locator('.hb[data-act="pin"]').click();
  await wait(settled);
  const was = await look();
  await button(first).click();
  await wait(settled);
  const l = await look();
  await page.keyboard.press("Escape");
  await wait(settled);
  const a = await look();
  ok(inTheMiddle(l, [760, 900]) && l.big.box[2] >= 700 && l.big.inside && !a.big && !a.shade && same(a.places, was.places) && (await first.evaluate((c) => c.classList.contains("pinned"))), "website, half a screen: a pinned note takes the whole width there is, and goes back to its corner", { big: l.big, was: was.places, a: a.places });
}

ok(!errors.length, "no errors on the pages", errors);
await ctx.close();
server.close();
console.log(bad ? `\n${bad} failed` : "\nall passed");
process.exit(bad ? 1 : 0);
