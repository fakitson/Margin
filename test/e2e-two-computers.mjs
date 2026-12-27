// Your notes on two computers (src/vault.js): what you do on one, and on the other before the two have
// heard of each other, adds up. Two real browsers, each with Margin and its own storage; between them
// a stand-in for the browser's own sync, which works like the real one: one copy of each item, and
// when both computers changed it, the first one there wins and the other gets that copy instead.
// First what's stored, case by case (thousands more at random: unit-sync.mjs); then with a chat and a
// web page open on both. Stand-in sites over local HTTPS. Run: node test/e2e-two-computers.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.resolve(here, "..");
// The browser can't click its own permission prompt in a test, so this copy of Margin may work on
// websites from the start.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-two-ext-"));
const ext = path.join(tmp, "ext");
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify({ ...manifest, host_permissions: manifest.optional_host_permissions }));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${cond || extra === undefined ? "" : ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})`}`);
  if (!cond) fails++;
};

// ---------- the sites ----------
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const PAGE = `<!doctype html><title>Tides</title><style>body{font:17px/1.6 Georgia;max-width:620px;margin:60px auto}p{margin:0 0 26px}</style><article>${["The tide comes in twice a day along most coasts.", "A spring tide is the highest of the month.", "At a neap tide the water moves the least.", "Rock pools warm up while the sea is out.", "The moon pulls on the water nearest to it."].map((t) => `<p>${t}</p>`).join("")}</article>`;
const event = (o) => `data: ${JSON.stringify(o)}\n\n`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (obj) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (p.startsWith("/__mock/")) return res.writeHead(200, { "content-type": p.endsWith(".css") ? "text/css" : "text/javascript" }), res.end(fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
  if (host === "claude.ai" && p.startsWith("/api/")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
      if (p.endsWith("/chat_conversations")) return json(req.method === "GET" ? [] : { uuid: data.uuid, name: data.name, is_temporary: !!data.is_temporary });
      if (!p.endsWith("/completion")) return json({});
      const q = (String(data.prompt).match(/Q\d+/g) || ["?"]).at(-1);
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(event({ type: "message_start", message: { uuid: `a-${Date.now()}-${q}` } }) + event({ type: "content_block_delta", delta: { type: "text_delta", text: `The answer to ${q} is the moon.` } }) + event({ type: "message_stop" }));
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(host === "claude.ai" ? fs.readFileSync(path.join(here, "mock-claude.html")) : PAGE);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const at = `127.0.0.1:${server.address().port}`;

// ---------- two computers ----------
async function computer(name) {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), `margin-two-${name}-`)), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1680, height: 940 },
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP claude.ai:443 ${at},MAP coast.example:443 ${at},MAP * ~NOTFOUND`],
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true }));
  await pause(800);
  const run = (fn, arg) => sw.evaluate(fn, arg);
  return {
    name,
    ctx,
    run,
    get: async (k) => (await run((k) => chrome.storage.local.get(k), k))[k],
    push: () => run(() => self.__marginVault.push()),
    pull: () => run(() => self.__marginVault.pull()),
    area: () => run(() => chrome.storage.sync.get(null)),
    // what an open tab does: it saves its whole list
    save: async (k, change, extra = {}) => {
      const cur = (await run((k) => chrome.storage.local.get(k), k))[k] || { notes: [] };
      const next = change(cur);
      await pause(3); // (never two saves in the same millisecond)
      await run(([k, rec]) => (rec ? chrome.storage.local.set({ [k]: rec }) : chrome.storage.local.remove(k)), [k, next && { ...cur, ...next, ...extra, updated: Date.now() }]);
    },
    known: new Map(), // sync's items as this computer last had them: key → { ver, json }
  };
}
const [A, B] = await Promise.all([computer("a"), computer("b")]);

// ---------- the browser's sync between them ----------
const cloud = new Map(); // key → { ver, json } (json null: deleted)
async function exchange(c) {
  const area = await c.area();
  let sent = 0;
  for (const key of new Set([...Object.keys(area), ...c.known.keys()])) {
    const json = key in area ? JSON.stringify(area[key]) : null;
    const was = c.known.get(key) || { ver: 0, json: null };
    if (json === was.json) continue;
    const s = cloud.get(key) || { ver: 0, json: null };
    if (s.ver !== was.ver && s.json !== null) continue; // the other computer was first: its copy stays
    cloud.set(key, { ver: s.ver + 1, json });
    c.known.set(key, cloud.get(key));
    sent++;
  }
  const set = {};
  const drop = [];
  for (const [key, s] of cloud) {
    const json = key in area ? JSON.stringify(area[key]) : null;
    c.known.set(key, s);
    if (json === s.json) continue;
    if (s.json === null) drop.push(key);
    else set[key] = JSON.parse(s.json);
  }
  await c.run(async ([set, drop]) => {
    if (drop.length) await chrome.storage.sync.remove(drop);
    if (Object.keys(set).length) await chrome.storage.sync.set(set);
  }, [set, drop]);
  return sent + drop.length + Object.keys(set).length;
}
// Both are online until they have nothing left to tell each other. Returns how many rounds that took.
async function talk(first = A) {
  const order = first === A ? [A, B] : [B, A];
  for (let round = 1; round <= 8; round++) {
    let moved = 0;
    for (const c of order) {
      await c.push();
      moved += await exchange(c);
      await c.pull();
    }
    if (!moved) return round;
  }
  return Infinity;
}

// ---------- what you do ----------
let n = 0;
const note = (q, a = "An answer.") => {
  const id = `n${++n}${Math.random().toString(36).slice(2, 7)}`;
  return { id, quote: `The line about ${q}`, title: `About ${q}`, turns: [{ q, a }], state: "open", mode: "dock", createdAt: Date.now() };
};
const add = (...notes) => (rec) => ({ notes: [...rec.notes, ...notes] });
const edit = (id, how) => (rec) => ({ notes: rec.notes.map((x) => (x.id === id ? { ...x, ...how(x) } : x)) });
// deleting: a chat keeps the note in Recently deleted; a website's record goes with its last note
const del = (web, id) => (rec) => {
  const notes = rec.notes.filter((x) => x.id !== id);
  if (web) return notes.length ? { notes } : null;
  return { notes, trash: [{ ...rec.notes.find((x) => x.id === id), deletedAt: Date.now() }, ...(rec.trash || [])] };
};
const undo = (it) => (rec) => ({ notes: [...rec.notes, it], ...(rec.trash ? { trash: rec.trash.filter((x) => x.id !== it.id) } : {}) });
const has = async (c, k, ...notes) => {
  const rec = await c.get(k);
  const ids = ((rec && rec.notes) || []).map((x) => x.id);
  return notes.every((x) => ids.includes(x.id)) && ids.length === notes.length;
};
const show = async (k) => Object.fromEntries(await Promise.all([A, B].map(async (c) => [c.name, (((await c.get(k)) || {}).notes || []).map((x) => x.title)])));

for (const web of [false, true]) {
  const what = web ? "a website" : "a chat";
  let page = 0;
  const fresh = async (...notes) => {
    page++;
    const k = web ? `margin-web:https://news.example/tides-${page}` : `margin:claude:0000000${page}-2222-4333-8444-555555555555`;
    const about = web ? { title: `Tides ${page}`, url: `https://news.example/tides-${page}` } : { chatTitle: `Tides ${page}`, url: `https://claude.ai/chat/${page}`, sideConvId: null };
    if (notes.length) await A.save(k, add(...notes), about);
    await talk();
    return k;
  };

  {
    const one = note("low tide");
    const k = await fresh(one);
    ok(await has(B, k, one), `${what}: a note you make on one computer is on the other`, await show(k));
  }

  // you asked something on each computer before they'd heard of each other
  for (const first of [A, B]) {
    const [one, x, y] = [note("low tide"), note("the moon"), note("the sun")];
    const k = await fresh(one);
    await A.save(k, add(x));
    await B.save(k, add(y));
    const rounds = await talk(first);
    ok((await has(A, k, one, x, y)) && (await has(B, k, one, x, y)), `${what}: a question on each computer, ${first === A ? "the first" : "the second"} one's copy arrives first: both notes are on both`, await show(k));
    ok(rounds < 5, `${what}: ...and then the two are done (${rounds} rounds)`);
  }

  // you only folded a note on the other computer, but later: its copy is the newer one
  {
    const [one, x] = [note("low tide"), note("the moon")];
    const k = await fresh(one);
    await A.save(k, add(x));
    await B.save(k, edit(one.id, () => ({ state: "folded" })));
    await talk(B);
    ok((await has(A, k, one, x)) && (await has(B, k, one, x)), `${what}: a newer copy that doesn't know of your note doesn't take it away`, await show(k));
  }

  // a colour here, a note there
  {
    const [one, x] = [note("low tide"), note("the moon")];
    const k = await fresh(one);
    await A.save(k, edit(one.id, () => ({ level: "focus" })));
    await B.save(k, add(x));
    await talk(B);
    const levels = await Promise.all([A, B].map(async (c) => ((await c.get(k)).notes.find((y) => y.id === one.id) || {}).level));
    ok(levels.join() === "focus,focus" && (await has(A, k, one, x)) && (await has(B, k, one, x)), `${what}: what you changed on a note on one computer stays when you add one on the other`, { levels, ...(await show(k)) });
  }

  // a follow-up here, the same note folded there
  {
    const one = note("low tide");
    const k = await fresh(one);
    await A.save(k, edit(one.id, (x) => ({ turns: [...x.turns, { q: "And at new moon?", a: "Higher still." }] })));
    await B.save(k, edit(one.id, () => ({ state: "folded" })));
    await talk(B);
    const turns = await Promise.all([A, B].map(async (c) => (await c.get(k)).notes[0].turns.length));
    ok(turns.join() === "2,2", `${what}: a follow-up isn't lost to a newer copy without it`, turns);
  }

  // deleted here, while the other one has something new
  {
    const [one, two, x] = [note("low tide"), note("spring tide"), note("the moon")];
    const k = await fresh(one, two);
    await A.save(k, del(web, one.id));
    await B.save(k, add(x));
    await talk(B);
    ok((await has(A, k, two, x)) && (await has(B, k, two, x)), `${what}: a note you deleted on one computer goes on the other too, its new one stays`, await show(k));
    if (!web) ok(((await B.get(k)).trash || []).some((t) => t.id === one.id && t.deletedAt), `${what}: ...where it's in Recently deleted`);
    // Undo, after the other computer has heard of it
    await A.save(k, undo(one));
    await talk(A);
    ok((await has(A, k, one, two, x)) && (await has(B, k, one, two, x)) && !((await B.get(k)).trash || []).length, `${what}: Undo brings it back on both`, await show(k));
    // and deleted once more, on the other computer
    await B.save(k, del(web, one.id));
    await talk(B);
    ok((await has(A, k, two, x)) && (await has(B, k, two, x)), `${what}: deleted again on the other computer, it's gone on both`, await show(k));
  }

  // the last note of a page
  {
    const one = note("low tide");
    const k = await fresh(one);
    await B.save(k, del(web, one.id));
    await talk(B);
    ok((await has(A, k)) && (await has(B, k)), `${what}: delete its last note, and it's gone on the other computer too`, await show(k));
    ok(!Object.values(await A.area()).some((v) => v && v.k === k), `${what}: ...and its address isn't kept in sync`);
    const x = note("the moon");
    await A.save(k, add(x), web ? { title: "Tides", url: k.slice(11) } : {});
    await talk(A);
    ok((await has(A, k, x)) && (await has(B, k, x)), `${what}: a new note there later comes along as usual`, await show(k));
  }

  // a question on its way
  {
    const [one, x] = [note("low tide"), note("the moon", "")];
    const k = await fresh(one);
    await A.save(k, add({ ...x, unfinished: Date.now(), reqId: "r1" }));
    await talk();
    ok(await has(B, k, one), `${what}: a question still waiting for its answer isn't sent to the other computer`, await show(k));
    await A.save(k, (rec) => ({ notes: rec.notes.map(({ unfinished, reqId, ...y }) => (y.id === x.id ? { ...y, turns: [{ ...y.turns[0], a: "Because of the moon." }] } : y)) }));
    await talk();
    ok((await has(A, k, one, x)) && (await has(B, k, one, x)), `${what}: ...its answer is`, await show(k));
  }
}

// ---------- the other computer still has an older Margin ----------
// It sends its whole copy, without a word about what was deleted. As before, a newer copy counts:
// what's missing there was deleted there. But a note made here after that copy stays.
{
  const k = "margin:claude:99999999-2222-4333-8444-555555555555";
  const [one, two] = [note("low tide"), note("spring tide")];
  await A.save(k, add(one, two), { chatTitle: "Old", sideConvId: "x" });
  await A.push();
  await pause(30);
  const theirs = async (u, notes) => {
    await A.run(async ([k, rec]) => {
      const all = await chrome.storage.sync.get(null);
      const id = Object.keys(all).find((x) => all[x].k === k);
      await chrome.storage.sync.set({ [id]: { k, u: rec.updated, c: 1, d: await self.__marginVault.pack(rec) } });
      await self.__marginVault.pull();
    }, [k, { chatTitle: "Old", sideConvId: null, notes, updated: u }]);
    return A.get(k);
  };
  let rec = await theirs(Date.now() + 60e3, [one]);
  ok(rec.notes.some((x) => x.id === two.id), "with an older Margin on the other computer: a newer copy without the note you've just made doesn't take it away", rec.notes.map((x) => x.title));
  const late = note("the moon");
  await A.save(k, add(late));
  rec = await theirs(Date.now() + 40 * 60e3, [one]);
  ok(rec.notes.some((x) => x.id === one.id) && !rec.notes.some((x) => x.id === two.id) && (rec.trash || []).some((x) => x.id === two.id), "...a note deleted there goes to Recently deleted here", rec.notes.map((x) => x.title));
  ok(rec.notes.some((x) => x.id === late.id), "...one it can't know of stays", rec.notes.map((x) => x.title));
  ok(rec.sideConvId === "x", "...and this computer keeps its side chat");
}

// ---------- both have just been updated from an older Margin ----------
// This one deleted a note while the other one was off for weeks. The other one still has it, and
// neither knows yet what the other has.
{
  const k = "margin:claude:88888888-2222-4333-8444-555555555555";
  const [one, two] = [note("low tide"), note("spring tide")];
  await talk();
  await B.save(k, add(one, two), { chatTitle: "Off for weeks" });
  await pause(20);
  await A.save(k, () => ({ notes: [one], trash: [{ ...two, deletedAt: Date.now() }] }), { chatTitle: "Off for weeks" });
  for (const c of [A, B]) await c.run(() => chrome.storage.local.remove("syncState"));
  await talk(A);
  ok((await has(A, k, one)) && (await has(B, k, one)), "just updated on both: a note you had deleted on one doesn't come back from the other", await show(k));
}

// ---------- a chat and a web page open on both ----------
// From here on Margin syncs by itself, and the two browsers hear from each other all the time.
{
  let on = true;
  const online = (async () => {
    while (on) {
      for (const c of [A, B]) await exchange(c);
      await pause(200);
    }
  })();
  const errors = [];
  const open = async (c, url) => {
    const page = await c.ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${c.name}: ${e.message}`));
    await page.goto(url);
    await page.waitForFunction(() => !!document.querySelector("margin-notes, margin-page"), null, { timeout: 9000 });
    await page.waitForTimeout(600);
    return page;
  };
  // each note on a page: its questions with their answers, sorted (Q1, "Q2+Q3" for a follow-up)
  const look = (page) =>
    page.evaluate(() => {
      const cards = document.querySelector("margin-notes, margin-page").shadowRoot.querySelectorAll(".card:has(.turns)");
      return [...cards].map((c) => (c.textContent.match(/The answer to Q\d+ is the moon/g) || []).map((x) => x.match(/Q\d+/)[0]).join("+") || "?").sort().join();
    });
  const until = async (page, want, ms = 14000) => {
    const t0 = Date.now();
    let l = await look(page);
    while (l !== want && Date.now() - t0 < ms) await pause(60), (l = await look(page));
    return l;
  };
  for (const [what, url, lines, foot] of [
    ["a chat", "https://claude.ai/chat/77777777-2222-4333-8444-555555555555", ".font-claude-response > *", ".foot textarea"],
    ["a website", "https://coast.example/tides", "article p", ".foot textarea"],
  ]) {
    const [a, b] = await Promise.all([A, B].map((c) => open(c, url)));
    const card = (page, q) => page.locator("margin-notes, margin-page").locator(".card:has(.turns)", { hasText: q });
    const start = async (page, line, q) => {
      await page.bringToFront();
      const at = await page.locator(lines).nth(line).boundingBox();
      await page.mouse.move(at.x + 60, at.y + 12, { steps: 3 });
      await page.waitForTimeout(150);
      await page.mouse.dblclick(at.x + 60, at.y + 12);
      await page.waitForTimeout(250);
      await page.keyboard.type(q);
    };
    await start(a, 0, "why Q1?");
    await a.keyboard.press("Enter");
    const first = [await until(a, "Q1"), await until(b, "Q1")];
    ok(first.join(" ") === "Q1 Q1", `${what}, open on both computers: a note you make on one shows up on the other by itself`, first);
    // a question on each, at the same moment
    await start(a, 1, "why Q2?");
    await start(b, 2, "why Q3?");
    await Promise.all([a.keyboard.press("Enter"), b.keyboard.press("Enter")]);
    const both = [await until(a, "Q1,Q2,Q3"), await until(b, "Q1,Q2,Q3")];
    ok(both.join(" ") === "Q1,Q2,Q3 Q1,Q2,Q3", `${what}: a question on each at the same moment: both have both`, both);
    // a follow-up on the same note on each, at the same moment
    for (const [page, q] of [[a, "and Q4?"], [b, "and Q5?"]]) {
      await page.bringToFront();
      const it = card(page, "Q1");
      if (!(await it.locator(foot).isVisible())) await it.locator(".title").first().click();
      await it.locator(foot).fill(q);
    }
    await Promise.all([[a, "Q1"], [b, "Q1"]].map(([page, q]) => card(page, q).locator(foot).press("Enter")));
    const deep = (l) => /(^|,)Q1\+(Q4\+Q5|Q5\+Q4)(,|$)/.test(l);
    const t0 = Date.now();
    while (!(deep(await look(a)) && deep(await look(b)) && (await look(a)) === (await look(b))) && Date.now() - t0 < 16000) await pause(80);
    const [x, y] = [await look(a), await look(b)];
    const now = async (c, page) => ({ field: await card(page, "Q1").locator(foot).inputValue().catch(() => null), shown: (await card(page, "Q1").innerText()).replace(/\s+/g, " ").slice(0, 400), kept: await c.run(async (id) => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.includes(id)).map(([, r]) => (r.notes || []).map((n) => [n.turns.map((t) => [t.q, (t.a || "").slice(0, 25)]), n.unfinished || 0])), url.split("/").pop()) });
    ok(deep(x) && x === y, `${what}: a follow-up on the same note on each: both are in it, on both`, deep(x) && x === y ? 0 : [x, y, await now(A, a), await now(B, b)]);
    // the other computer's copy is written in the very moment your follow-up is saved, and doesn't have it yet
    await A.run(async (id) => {
      const late = (ch, area) => {
        const [key, c] = Object.entries(area === "local" ? ch : {}).find(([k]) => k.includes(id)) || [];
        const rec = c && c.newValue;
        const n = rec && rec.notes.find((n) => n.turns.some((t) => /Q8/.test(t.q) && /moon/.test(t.a)) && !n.unfinished);
        if (!n) return;
        chrome.storage.onChanged.removeListener(late);
        const { by, ...old } = rec;
        chrome.storage.local.set({ [key]: { ...old, updated: rec.updated + 1, notes: rec.notes.map((x) => (x === n ? { ...n, turns: n.turns.filter((t) => !/Q8/.test(t.q)) } : x)) } });
        self.wroteOver = true;
      };
      chrome.storage.onChanged.addListener(late);
    }, url.split("/").pop());
    await a.bringToFront();
    if (!(await card(a, "Q1").locator(foot).isVisible())) await card(a, "Q1").locator(".title").first().click();
    await card(a, "Q1").locator(foot).fill("and Q8?");
    await card(a, "Q1").locator(foot).press("Enter");
    await until(a, x.replace(/Q1[^,]*/, "$&+Q8"), 4000);
    await pause(1200);
    const kept8 = await A.run(async (id) => Object.entries(await chrome.storage.local.get(null)).some(([k, r]) => k.includes(id) && (r.notes || []).some((n) => n.turns.some((t) => /Q8/.test(t.q) && /moon/.test(t.a)))), url.split("/").pop());
    const seen8 = [await look(a), await until(b, x.replace(/Q1[^,]*/, "$&+Q8"))];
    ok((await A.run(() => self.wroteOver)) && kept8 && seen8.every((l) => l === x.replace(/Q1[^,]*/, "$&+Q8")), `${what}: a follow-up saved in the same moment as the other computer's copy comes in stays`, [kept8, seen8]);
    await A.run(() => (self.wroteOver = false));
    // deleted on one
    await b.bringToFront();
    await card(b, "Q2").hover();
    await card(b, "Q2").locator('[data-act="del"]').click();
    const less = x.replace(/Q1[^,]*/, "$&+Q8").replace("Q2,", "");
    const gone = [await until(b, less), await until(a, less)];
    ok(gone.every((l) => l === less), `${what}: a note you delete on one goes from the page on the other`, gone);
    await pause(6500); // (a round of sync more)
    const stays = [await look(a), await look(b)];
    ok(stays.every((l) => l === less), `${what}: ...and stays gone`, stays);
    await Promise.all([a.reload(), b.reload()]);
    const again = [await until(a, less), await until(b, less)];
    ok(again.every((l) => l === less), `${what}: opened again, both have the same notes`, again);
    await Promise.all([a.close(), b.close()]);
  }
  ok(!errors.length, "no errors on any page", errors.slice(0, 4));
  on = false;
  await online;
}

await Promise.all([A.ctx.close(), B.ctx.close()]);
server.close();
console.log(fails ? `${fails} checks FAILED` : "all checks passed");
process.exit(fails ? 1 : 0);
