// Your notes stay and every question gets its answer, whatever goes wrong: storage that fails for a
// moment, an odd note, a crash, a note you delete or a chat you leave while its answer is on its way.
// Margin runs from a copy whose storage the test can make fail. Serves stand-in sites over local
// HTTPS. Run: node test/e2e-kept.mjs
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
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-kept-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
// <html data-fault='{"get":2,"set":"all"}'>: the next two reads of notes fail, and every save
fs.writeFileSync(path.join(ext, "src/fault.js"), `(() => {
  const area = chrome.storage.local;
  const notes = (x) => (typeof x === "string" ? [x] : Array.isArray(x) ? x : Object.keys(x || {})).some((k) => k.startsWith("margin:"));
  for (const op of ["get", "set", "remove"]) {
    const real = area[op].bind(area);
    area[op] = (x, ...rest) => {
      const f = JSON.parse(document.documentElement.dataset.fault || "{}");
      if (!notes(x) || !f[op]) return real(x, ...rest);
      if (f[op] !== "all") document.documentElement.dataset.fault = JSON.stringify({ ...f, [op]: f[op] - 1 });
      return Promise.reject(new Error("IO error"));
    };
  }
  // {"draw":"some words"}: a note with these in its answer can't be drawn
  const md = window.MarginMd.md;
  window.MarginMd.md = (src, ...rest) => {
    const { draw } = JSON.parse(document.documentElement.dataset.fault || "{}");
    if (draw && String(src).includes(draw)) throw new Error("can't draw this");
    return md(src, ...rest);
  };
})();`);
for (const cs of manifest.content_scripts) if (cs.js.includes("src/content.js")) cs.js.splice(cs.js.indexOf("src/content.js"), 0, "src/fault.js");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-kept-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
let hold = () => 0; // how long claude.ai takes in the middle of an answer (to Q1, …)
let copyMs = 0; // ...and for its copy of the chat (a question goes out once that's here)
let busy = 0; // so many questions it's too busy for first
let asked = []; // the name of every question claude.ai got
let chats = []; // ...and the conversation that came with it
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const say = (text) => ev({ type: "content_block_delta", delta: { type: "text_delta", text } });
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(src, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (host === "claude.ai" && p.startsWith("/api/")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name, is_temporary: !!data.is_temporary });
      if (p.endsWith("/completion")) {
        const q = (String(data.prompt).match(/Q\d+/g) || ["?"]).at(-1);
        asked.push(q);
        chats.push(((data.attachments || [])[0] || {}).extracted_content || "");
        if (busy) return busy--, json(529, { error: { type: "overloaded_error", message: "Overloaded" } });
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}-${q}` } }) + say(`The answer to ${q} `));
        return void setTimeout(() => res.end(say("is in the wall.") + ev({ type: "message_stop" })), hold(q));
      }
      setTimeout(() => json(200, {}), /render_all_tools/.test(req.url) ? copyMs : 0);
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, host === "claude.ai" ? "mock-claude.html" : "mock-chatgpt.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-kept-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=${["claude.ai", "chatgpt.com", "api.github.com"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(",")},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, more) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && more !== undefined ? ` (${typeof more === "string" ? more : JSON.stringify(more)})` : ""}`);
  if (!c) process.exitCode = 1;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true }));
await pause(1000);
for (const p of ctx.pages()) if (/popup\.html/.test(p.url())) await p.close();

const errors = [];
const chat = (n) => `${String(n).padStart(8, "0")}-2222-4333-8444-555555555555`;
const url = (n) => `https://claude.ai/chat/${chat(n)}`;
const key = (n) => `margin:claude:${chat(n)}`;
const fault = (page, f = {}) => page.evaluate((x) => (document.documentElement.dataset.fault = x), JSON.stringify(f));
const open = async (address, f) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  if (f) await p.addInitScript((x) => new MutationObserver((_, o) => document.documentElement && ((document.documentElement.dataset.fault = x), o.disconnect())).observe(document, { childList: true }), JSON.stringify(f));
  await p.goto(address);
  p.cdp = await ctx.newCDPSession(p);
  await inFront(p, false); // (a real browser tells only the tab in front that it's the one you're in)
  await p.waitForTimeout(500);
  return p;
};
const inFront = (p, yes) => p.cdp.send("Emulation.setFocusEmulationEnabled", { enabled: yes });
// what's on a page: the question box, Margin's message, and each note
const look = (page) =>
  page.evaluate(() => {
    const r = document.querySelector("margin-notes").shadowRoot;
    return {
      box: !!r.querySelector(".card:not(:has(.turns)) textarea"),
      says: [...r.querySelectorAll(".toast")].map((t) => t.innerText).join(" | "),
      notes: [...r.querySelectorAll(".card:has(.turns)")].map((c) => ({
        id: c.dataset.id,
        q: [...c.querySelectorAll(".q")].map((e) => e.innerText.trim()).join(" / "),
        a: [...c.querySelectorAll(".a")].map((e) => (e.querySelector(".skel") ? "…" : e.innerText.trim())).join(" / "),
        busy: c.classList.contains("busy"),
        err: (c.querySelector(".err") || {}).innerText || "",
      })),
    };
  });
const until = async (page, test, ms = 9000) => {
  const t0 = Date.now();
  let l = await look(page);
  while (!test(l) && Date.now() - t0 < ms) await pause(40), (l = await look(page));
  return l;
};
const get = (n) => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key(n));
const put = (n, rec) => sw.evaluate((x) => chrome.storage.local.set(x), { [key(n)]: rec });
const stored = async (n, test, ms = 6000) => {
  const t0 = Date.now();
  let v = await get(n);
  while (!test(v || {}) && Date.now() - t0 < ms) await pause(50), (v = await get(n));
  return v || {};
};
const lines = (page) => page.locator(".font-claude-response > *");
const ask = async (page, n, q) => {
  await page.bringToFront();
  await lines(page).nth(n).scrollIntoViewIfNeeded();
  const b = await lines(page).nth(n).boundingBox();
  await page.mouse.move(b.x + 40, b.y + 12, { steps: 3 });
  await page.waitForTimeout(150);
  await page.mouse.dblclick(b.x + 40, b.y + 12);
  await until(page, (l) => l.box, 1500);
  await page.keyboard.type(q);
  await page.keyboard.press("Enter");
};
const go = (page, n) => page.evaluate((id) => history.pushState(null, "", `/chat/${id}`), chat(n));
const press = (page, sel) => page.locator("margin-notes").locator(sel).first().click({ timeout: 2000 }).catch(() => {});
const answered = (l, q) => l.notes.some((n) => n.q.includes(q) && n.a.includes(`The answer to ${q} is in the wall.`) && !n.busy && !n.err);
const has = (v, q) => (v.notes || []).some((n) => n && n.turns && n.turns.some((t) => t && t.a === `The answer to ${q} is in the wall.`) && !n.unfinished);

// a chat with two notes, and one in Recently deleted
const first = await open(url(1));
const T = (await lines(first).allInnerTexts()).map((t) => t.trim());
await first.close();
const note = (id, i, more = {}) => ({ id, quote: T[i], lineText: T[i], title: `About ${id}`, turns: [{ q: `Why ${id}?`, a: `Because of ${id}.` }], state: "open", mode: "dock", createdAt: 1e12 + i, ...more });
const two = () => ({ sideConvId: null, chatTitle: "Beams", updated: Date.now() - 5000, notes: [note("a", 1), note("b", 5)], trash: [{ ...note("gone", 7), deletedAt: Date.now() - 1000 }] });
const kept = (v) => ["a", "b"].every((id) => (v.notes || []).some((n) => n && n.id === id)) && (v.trash || []).some((n) => n && n.id === "gone");
const names = (v) => ({ notes: (v.notes || []).map((n) => n && n.id), trash: (v.trash || []).map((n) => n && n.id) });
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)); // (storage sorts the keys)

// ---- reading what's stored fails ----
{
  await put(11, two());
  const p = await open(url(11), { get: 1 });
  const l = await until(p, (l) => l.notes.length === 2, 4000);
  ok(l.notes.length === 2 && !l.says, "a chat's notes can't be read at the first try: they're there all the same", l);
  await ask(p, 9, "Why Q1?");
  await until(p, (l) => answered(l, "Q1"));
  const v = await stored(11, (v) => has(v, "Q1"));
  ok(kept(v) && has(v, "Q1"), "...and your next question is saved with them, not over them", names(v));
  await p.close();
}
{
  await put(12, two());
  const p = await open(url(12), { get: "all" });
  const l = await until(p, (l) => l.says, 6000);
  ok(/^Couldn't open this chat's notes\.\s*Try again$/.test(l.says), "they can't be read at all: a line says so, with Try again", l);
  const list = () => p.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".mb-notice:not([hidden]), .mb-has-badge .mb-badge")].map((e) => e.textContent).join(" "));
  await pause(400);
  ok(/Couldn't open this chat's notes\.Try again/.test(await list()) && /!/.test(await list()), "...your notes list says so too, for as long as it's so", await list());
  await ask(p, 9, "Why Q2?");
  const mine = await until(p, (l) => answered(l, "Q2"));
  await pause(700);
  const v = await get(12);
  ok(answered(mine, "Q2") && kept(v) && v.notes.length === 2, "...a question is answered meanwhile, and nothing is saved over them", { mine, ...names(v) });
  await until(p, (l) => l.says, 6000);
  await fault(p);
  await press(p, ".toast-act");
  const all = await until(p, (l) => l.notes.length === 3, 4000);
  const w = await stored(12, (v) => has(v, "Q2"));
  ok(all.notes.length === 3 && answered(all, "Q2") && kept(w) && has(w, "Q2") && w.notes.length === 3 && !(await list()), "...Try again: all of them are there, and saved with the new one", { all, ...names(w), list: await list() });
  await p.close();
}
{
  await put(13, two());
  await put(14, two());
  const p = await open(url(13));
  await fault(p, { get: 1 });
  await go(p, 14);
  await until(p, (l) => l.notes.length === 2, 4000);
  await ask(p, 9, "Why Q3?");
  await until(p, (l) => answered(l, "Q3"));
  const v = await stored(14, (v) => has(v, "Q3"));
  ok(kept(v) && has(v, "Q3"), "you go on to a chat whose notes can't be read at the first try, and ask there: none is lost", names(v));
  await p.close();
}
{
  // a chat that has just begun gets its address, and there are notes with that address already
  await put(15, two());
  const p = await open("https://claude.ai/new?incognito");
  await p.evaluate(() => {
    const me = Object.assign(document.createElement("div"), { textContent: "Why are there tides?" });
    me.setAttribute("data-margin-user", "");
    document.getElementById("col").append(me, Object.assign(document.createElement("div"), { className: "font-claude-response", innerHTML: "<p>The moon pulls on the sea, and the water nearest to it bulges out.</p><p>There is a second bulge on the far side of the earth.</p>" }));
  });
  await pause(900);
  await ask(p, 1, "Why Q4?");
  await until(p, (l) => answered(l, "Q4"));
  await fault(p, { get: 1 });
  await go(p, 15);
  const v = await stored(15, (v) => has(v, "Q4"), 9000);
  ok(kept(v) && has(v, "Q4"), "a new chat gets its address, and what's stored there can't be read at the first try: nothing is lost", names(v));
  await p.close();
}
{
  await put(16, two());
  hold = () => 1500;
  const p = await open(url(16));
  await ask(p, 9, "Why Q5?");
  await until(p, (l) => l.notes.some((n) => /^The answer to Q5/.test(n.a)));
  await pause(400);
  await go(p, 17);
  await until(p, (l) => !l.notes.length, 3000);
  await fault(p, { get: 1 });
  const v = await stored(16, (v) => has(v, "Q5"));
  ok(kept(v) && has(v, "Q5"), "an answer ends after you've moved on, and that chat's notes can't be read at the first try: it's saved there all the same", (v.notes || []).at(-1));
  hold = () => 0;
  await p.close();
}

{
  await put(19, two());
  const p = await open(url(19), { get: "all" });
  await until(p, (l) => l.says, 6000);
  hold = (q) => (q === "Q18" ? 2500 : 0);
  await ask(p, 9, "Why Q17?");
  await until(p, (l) => answered(l, "Q17"));
  await ask(p, 11, "Why Q18?");
  await until(p, (l) => l.notes.some((n) => /^The answer to Q18/.test(n.a)));
  await go(p, 17);
  await pause(300);
  await fault(p);
  const v = await stored(19, (v) => has(v, "Q17") && has(v, "Q18"), 12000);
  ok(kept(v) && has(v, "Q17") && has(v, "Q18") && v.notes.length === 4, "a chat's notes can't be read, you ask there and go on to another chat: they're saved with the others once it works again", names(v));
  await go(p, 19);
  const l = await until(p, (l) => l.notes.length === 4 && answered(l, "Q18"), 4000);
  ok(l.notes.length === 4 && answered(l, "Q17") && answered(l, "Q18"), "...and all of them are there when you come back", l.notes);
  hold = () => 0;
  await p.close();
}
{
  await put(18, two());
  const p = await open(url(18));
  const end = Date.now() + 5000;
  hold = () => Math.max(0, end - Date.now());
  for (const [q, i] of [["Q9", 9], ["Q10", 11]]) {
    await ask(p, i, `Why ${q}?`);
    await until(p, (l) => l.notes.some((n) => n.a.startsWith(`The answer to ${q}`)));
  }
  await pause(300);
  await go(p, 17);
  const v = await stored(18, (v) => has(v, "Q9") && has(v, "Q10"), end - Date.now() + 1500);
  ok(kept(v) && has(v, "Q9") && has(v, "Q10"), "two answers end at the same moment after you've moved on: both are saved", (v.notes || []).slice(-2).map((n) => [n.turns, n.unfinished]));
  hold = () => 0;
  await p.close();
}

// ---- odd notes among the others (a newer Margin's, or something went wrong with them) ----
{
  const odd = [
    note("null-turn", 2, { turns: [null] }),
    note("good-and-null", 3, { turns: [{ q: "Why odd?", a: "Because it is." }, null] }),
    note("null-and-good", 4, { turns: [null, { q: "Why odd?", a: "Because it is." }] }),
    note("word-turn", 6, { turns: ["Why?"] }),
    note("tests", 8, { tests: { a: 1 } }),
    note("null-test", 10, { tests: [null] }),
    note("newer", 11, { state: "floating", mode: "rail", level: "purple", turns: [{ q: "Why newer?", a: { text: "Because it is." } }] }),
    note("a", 12, { title: "Another with the same id" }),
    null,
    "a note?",
    { quote: "a note without its id" },
  ];
  const ids = ["a", "b", ...odd.slice(0, 7).map((n) => n.id)];
  const same = (v, list) => list.every((n) => (v.notes || []).some((x) => stable(x) === stable(n)));
  const was = { ...two(), notes: [note("a", 1), ...odd, note("b", 5)] };
  was.trash.unshift({ ...note("odd-gone", 3, { turns: [null] }), deletedAt: Date.now() - 1000 });
  await put(21, was);
  const p = await open(url(22));
  await ask(p, 9, "Why Q7?");
  ok(answered(await until(p, (l) => answered(l, "Q7"), 5000), "Q7"), "odd notes in one chat don't keep you from asking in another", await look(p));
  await go(p, 21);
  const l = await until(p, (l) => l.notes.length === ids.length, 4000);
  ok(["a", "b"].every((id) => l.notes.some((n) => n.id === id && n.a === `Because of ${id}.`)), "...in their own chat the good ones are there", l.notes.map((n) => n.id));
  ok(l.notes.length === ids.length && ids.every((id) => l.notes.some((n) => n.id === id)) && l.notes.filter((n) => /odd/.test(n.q)).every((n) => n.a === "Because it is."), "...and so is what can be read of the odd ones", l.notes);
  await ask(p, 9, "Why Q6?");
  const mine = await until(p, (l) => answered(l, "Q6"), 5000);
  const v = await stored(21, (v) => has(v, "Q6"), 2000);
  ok(answered(mine, "Q6") && has(v, "Q6"), "...you can ask, and it's saved", mine.notes.filter((n) => /Q6/.test(n.q)));
  ok(kept(v) && v.notes.length === was.notes.length + 1 && same(v, was.notes) && stable(v.trash) === stable(was.trash), "...with everything that was there, the odd ones exactly as they were", { changed: was.notes.filter((n) => !same(v, [n])), trash: names(v).trash });
  await press(p, '.card[data-id="tests"] [data-act="fold"]');
  const w = await stored(21, (v) => (v.notes || []).some((n) => n && n.id === "tests" && n.state === "folded"), 2000);
  ok(same(w, [{ ...odd[4], state: "folded" }]), "...one you fold is folded, and else as it was", (w.notes || []).find((n) => n && n.id === "tests"));
  await p.close();
  await sw.evaluate((k) => chrome.storage.local.remove(k), key(21));
}

{
  const was = two();
  was.notes.push(note("c", 7), note("d", 11));
  await put(23, was);
  const p = await open(url(23), { draw: "Because of b." });
  const l = await until(p, (l) => l.notes.filter((n) => n.a).length === 3, 3000);
  ok(["a", "c", "d"].every((id) => l.notes.some((n) => n.id === id && n.a === `Because of ${id}.`)), "a note that can't be drawn doesn't keep the others off the page", l.notes);
  await ask(p, 9, "Why Q8?");
  const v = await stored(23, (v) => has(v, "Q8"));
  ok(kept(v) && has(v, "Q8") && v.notes.length === 5, "...and when you ask, all of them are saved, it too, and Recently deleted", names(v));
  await p.close();
}
{
  await put(24, { ...two(), url: url(24) });
  const p = await open(url(24));
  await until(p, (l) => l.notes.length === 2);
  await p.evaluate((next) => {
    document.querySelector("margin-notes").shadowRoot.querySelector('.card[data-id="a"] [data-act="fold"]').click();
    history.pushState(null, "", next);
    document.title = "Another chat";
  }, `/chat/${chat(25)}`);
  const v = await stored(24, (v) => (v.notes || []).some((n) => n.state === "folded"), 2000);
  ok(kept(v) && v.notes[0].state === "folded" && v.chatTitle === "Beams" && v.url === url(24), "you change a note and go on to another chat at once: it's saved, and the chat keeps its own name and address", { ...names(v), title: v.chatTitle, url: v.url });
  await p.close();
}
{
  await put(26, { ...two(), notes: [note("a", 1, { near: { a: 1 } }), note("b", 5)] });
  const p = await open(url(26));
  await until(p, (l) => l.notes.length === 2);
  await pause(500);
  const at = await p.evaluate(() => {
    const lines = document.querySelectorAll(".font-claude-response > *");
    const cards = document.querySelector("margin-notes").shadowRoot;
    return [["a", 1], ["b", 5]].map(([id, i]) => Math.round(cards.querySelector(`.card[data-id="${id}"]`).getBoundingClientRect().top - lines[i].getBoundingClientRect().top));
  });
  ok(at.every((d) => Math.abs(d) < 60), "a note with something odd in where it belongs doesn't keep the chat's notes from their lines", at);
  await p.close();
}

// ---- what you do between Enter and the moment the question goes out (claude.ai's copy of a long chat takes a while) ----
{
  copyMs = 2200;
  asked = [];
  const p = await open(url(31));
  await ask(p, 9, "Why Q11?");
  await pause(200);
  await press(p, '.card:has(.turns) [data-act="del"]');
  await pause(2800);
  ok(!asked.length && !(await look(p)).notes.length, "you ask, and delete the note at once: the question isn't asked any more", asked);
  await p.close();
}
{
  await put(32, { ...two(), notes: [note("a", 1, { heard: { q: "something else", a: "something else", size: 9 } })] }); // (what's new in the chat since: that's looked up first)
  asked = [];
  const p = await open(url(32));
  const field = p.locator("margin-notes").locator('.card[data-id="a"] .foot textarea');
  await field.fill("And Q12?");
  await field.press("Enter");
  await pause(200);
  await press(p, '.card[data-id="a"] [data-act="del"]');
  await pause(2200);
  ok(!asked.length && !(await look(p)).notes.length, "...nor is what you ask on in a note", asked);
  await p.close();
}
{
  asked = [];
  const p = await open(url(33));
  await ask(p, 9, "Why Q13?");
  await pause(200);
  await go(p, 34);
  const v = await stored(33, (v) => has(v, "Q13"));
  ok(has(v, "Q13") && !(await look(p)).notes.length, "you ask, and go on to another chat at once: the answer is kept with its own chat", { stored: v.notes, here: await look(p) });
  await go(p, 33);
  const l = await until(p, (l) => answered(l, "Q13"));
  await pause(600);
  ok(answered(l, "Q13") && asked.join() === "Q13", "...it's there when you come back, and was asked once", { l, asked });
  await p.close();
}
{
  asked = [];
  const p = await open(url(36));
  await ask(p, 9, "Why Q14?");
  await pause(350);
  await go(p, 34);
  await pause(300);
  await go(p, 36);
  const l = await until(p, (l) => answered(l, "Q14") && l.notes.length === 1);
  await pause(1500);
  ok(answered(l, "Q14") && l.notes.length === 1 && asked.join() === "Q14", "...also when you're back before it went out", { l, asked });
  await p.close();
}
{
  asked = [];
  const [p, q] = [await open(url(35)), await open(url(35))];
  for (const x of [p, q]) await inFront(x, true); // (two windows, side by side)
  await ask(p, 9, "Why Q15?");
  const l = await until(p, (l) => answered(l, "Q15"));
  const m = await until(q, (l) => answered(l, "Q15"));
  await pause(600);
  ok(answered(l, "Q15") && answered(m, "Q15") && asked.join() === "Q15", "the chat is open in a second window too: you ask once, it's asked once, and the answer is in both", { l, m, asked });
  copyMs = 0;
  await p.close();
  await q.close();
}
{
  busy = 1;
  chats = [];
  const p = await open(url(37));
  await ask(p, 9, "Why Q16?");
  for (let i = 0; i < 60 && !chats.length; i++) await pause(50);
  await go(p, 38);
  await p.evaluate(() => document.getElementById("col").replaceChildren());
  const v = await stored(37, (v) => has(v, "Q16"));
  ok(has(v, "Q16") && chats.length === 2 && chats.every((t) => /So the tip moves down by/.test(t)), "claude.ai is busy at first, and you go on to another chat: it's asked again with its own chat, and the answer is kept there", { stored: v.notes, chats: chats.map((t) => t.slice(0, 120)) });
  await p.close();
}

// ---- you delete a note while its answer is on the way, then Undo ----
for (const [n, q, when] of [[41, "Q19", "before its question went out"], [42, "Q20", "in the middle of its answer"]]) {
  copyMs = n === 41 ? 2200 : 0;
  hold = () => (n === 41 ? 0 : 1500);
  asked = [];
  const p = await open(url(n));
  await ask(p, 9, `Why ${q}?`);
  if (n === 42) await until(p, (l) => l.notes.some((x) => x.a.startsWith(`The answer to ${q}`)));
  await pause(200);
  await press(p, '.card:has(.turns) [data-act="del"]');
  await until(p, (l) => !l.notes.length, 1500);
  await pause(300);
  await press(p, ".toast-act");
  const l = await until(p, (l) => answered(l, q));
  const v = await stored(n, (v) => has(v, q), 2000);
  ok(answered(l, q) && has(v, q) && asked.length === (n === 41 ? 1 : 2), `you delete a note ${when}, then Undo: its answer still comes, and is saved`, { l, asked });
  await p.close();
}
copyMs = 0;
hold = () => 0;
{
  // (as if it was deleted long ago, or the page went away since)
  await put(43, { ...two(), trash: [{ ...note("half", 7, { turns: [{ q: "Why half?", a: "Because of" }], unfinished: Date.now() - 36e5 }), deletedAt: Date.now() - 1000 }] });
  const p = await open(url(43));
  await press(p, ".mb-pill");
  await press(p, ".mb-trash-t");
  await press(p, ".mb-restore");
  const n = (await until(p, (l) => l.notes.length === 3, 2000)).notes.find((n) => n.id === "half");
  ok(n && n.a === "Because of" && /cut off/.test(n.err), "...brought back later: it has what was there, and says that the rest is missing", n);
  await p.close();
}
{
  const odd = note("newer", 9, { near: null, turns: [{ q: "Why newer?", a: "Because." }, { q: "And?", a: { text: "It is." } }] });
  await put(44, { ...two(), notes: [odd] });
  const p = await open(url(44));
  await until(p, (l) => l.notes.length === 1);
  await p.locator("margin-notes").locator('.card[data-id="newer"] [data-act="del"]').evaluate((b) => b.click());
  const gone = await stored(44, (v) => (v.trash || []).length === 2, 2000);
  await press(p, ".toast-act");
  const v = await stored(44, (v) => (v.notes || []).length === 1, 2000);
  const { deletedAt, at, ...there } = (gone.trash || [])[0] || {};
  ok(stable(there) === stable(odd) && stable(v.notes[0]) === stable(odd), "you delete an odd note, then Undo: it's stored exactly as it was, all along", { there, back: v.notes });
  await p.close();
}

// ---- saving fails for a while ----
const failsAtEnd = async (p, q) => {
  hold = () => 900;
  await ask(p, 9, `Why ${q}?`);
  await until(p, (l) => l.notes.some((n) => n.a.startsWith(`The answer to ${q}`)));
  await pause(350);
  await fault(p, { set: "all" });
  await until(p, (l) => answered(l, q));
  hold = () => 0;
};
{
  await put(61, two());
  const p = await open(url(61));
  await failsAtEnd(p, "Q23");
  const l = await until(p, (l) => l.says, 6000);
  const list = () => p.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".mb-notice:not([hidden])")].map((e) => e.textContent).join(" "));
  await pause(300);
  ok(/^Couldn't save your notes\./.test(l.says) && /^Couldn't save your notes\.Try again/.test(await list()), "your notes can't be saved: a line says so, and your notes list too", { l: l.says, list: await list() });
  await fault(p);
  const v = await stored(61, (v) => has(v, "Q23"), 7000);
  const m = await until(p, (l) => !l.says, 1000);
  await pause(300);
  ok(kept(v) && has(v, "Q23") && !m.says && !(await list()), "...once it works again they're saved by themselves, and the line is gone", { v: names(v), says: m.says, list: await list() });
  await p.close();
}
{
  await put(62, two());
  const p = await open(url(62));
  await failsAtEnd(p, "Q24");
  await go(p, 17);
  await pause(1200);
  await fault(p);
  const v = await stored(62, (v) => has(v, "Q24"), 7000);
  ok(kept(v) && has(v, "Q24"), "...also when you've gone on to another chat", names(v));
  await p.close();
}
{
  await put(63, two());
  const [p, q] = [await open(url(63)), await open(url(63))];
  await fault(p, { set: "all" });
  await ask(p, 9, "Why Q25?");
  await until(p, (l) => answered(l, "Q25"));
  await pause(2000);
  await ask(q, 11, "Why Q26?");
  await until(q, (l) => answered(l, "Q26"));
  await pause(500);
  await fault(p);
  const v = await stored(63, (v) => has(v, "Q25") && has(v, "Q26"), 7000);
  const l = await look(p);
  ok(kept(v) && has(v, "Q25") && has(v, "Q26") && answered(l, "Q25") && answered(l, "Q26"), "...and when another tab saves meanwhile: what's in both is kept", { v: names(v), l: l.notes });
  await p.close();
  await q.close();
}

// ---- the browser crashes right after you asked ----
for (const [n, q, ms] of [[51, "Q21", 0], [52, "Q22", 120]]) {
  hold = () => 1500;
  const p = await open(url(n));
  await ask(p, 9, `Why ${q}?`);
  await pause(ms);
  await p.goto("chrome://crash").catch(() => {});
  await p.close().catch(() => {});
  hold = () => 0;
  const b = await open(url(n));
  await b.bringToFront();
  const l = await until(b, (l) => answered(l, q), 5000);
  ok(answered(l, q), `the browser crashes ${ms} ms after Enter: your question is there when you're back, and gets its answer`, l);
  await b.close();
}

ok(!errors.length, "no errors on any page", errors.slice(0, 4));
await ctx.close();
server.close();
process.exit();
