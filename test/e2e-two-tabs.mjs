// The same chat open in two tabs (or two windows side by side): every note is in both, whichever
// tab you ask in, and no tab undoes what you did in the other. What you're typing stays.
// Serves stand-in sites over local HTTPS. Run: node test/e2e-two-tabs.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = process.env.MARGIN_EXT || path.resolve(here, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-two-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

let hold = 0; // how long claude.ai takes in the middle of an answer
const asked = []; // the name of every question claude.ai got (Q1, Q2, …)
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const say = (text) => ev({ type: "content_block_delta", delta: { type: "text_delta", text } });
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(here, "..", "vendor/katex", path.basename(p));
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
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}-${q}` } }) + say(`The answer to ${q} `));
        return void setTimeout(() => res.end(say("is in the wall.") + ev({ type: "message_stop" })), hold);
      }
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, host === "claude.ai" ? "mock-claude.html" : "mock-chatgpt.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-two-")), {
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
// (the test browser tells every page that it's the one you're in. A real one tells only the tab in front.)
const open = async (url) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${new URL(url).host}: ${e.message}`));
  await p.goto(url);
  await (await ctx.newCDPSession(p)).send("Emulation.setFocusEmulationEnabled", { enabled: false });
  await p.waitForTimeout(500);
  return p;
};
// what's on a page: the question box (its words, or null), and each note: its questions, answers, and whether it's open
const look = (page) =>
  page.evaluate(() => {
    const r = document.querySelector("margin-notes").shadowRoot;
    const field = r.querySelector(".card:not(:has(.turns)) textarea");
    return {
      box: field ? field.value : null,
      notes: [...r.querySelectorAll(".card:has(.turns)")].map((c) => ({
        q: [...c.querySelectorAll(".q")].map((e) => e.innerText.trim()).join(" / "),
        a: [...c.querySelectorAll(".a")].map((e) => e.innerText.trim()).join(" / "),
        open: !c.classList.contains("folded"),
        err: (c.querySelector(".err") || {}).innerText || "",
      })),
    };
  });
const until = async (page, test, ms = 9000) => {
  const t0 = Date.now();
  let l = await look(page);
  while (!test(l) && Date.now() - t0 < ms) await pause(50), (l = await look(page));
  return l;
};
const KEY = "margin:claude:11111111-2222-4333-8444-555555555555";
const saved = (key = KEY) => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => ((r[k] || {}).notes || []).map((n) => n.turns.map((t) => `${t.q} ${t.a || "(no answer)"}`).join(" / ")).sort()), key);
const has = (l, ...qs) => l.notes.length === qs.length && qs.every((q) => l.notes.some((n) => q.split("+").every((x) => n.q.includes(x) && n.a.includes(`The answer to ${x} is in the wall.`)) && !n.err));
const kept = (s, ...qs) => s.length === qs.length && qs.every((q) => s.some((t) => q.split("+").every((x) => t.includes(`The answer to ${x} is in the wall.`))));
const lines = (page) => page.locator(".font-claude-response > *");
const dbl = async (page, n) => {
  await page.bringToFront();
  const b = await lines(page).nth(n).boundingBox();
  await page.mouse.move(b.x + 40, b.y + 12, { steps: 3 });
  await page.waitForTimeout(150);
  await page.mouse.dblclick(b.x + 40, b.y + 12);
  await until(page, (l) => l.box !== null, 1500);
};
const card = (page, q) => page.locator("margin-notes").locator(".card:has(.turns)", { hasText: q });

const CHAT = "https://claude.ai/chat/11111111-2222-4333-8444-555555555555";
const one = await open(CHAT);
const two = await open(CHAT);
{
  // you're typing a question in one tab, and ask another in the other
  await dbl(two, 3);
  await two.keyboard.type("and what is ");
  await dbl(one, 1);
  await one.keyboard.type("why Q1?");
  await one.keyboard.press("Enter");
  await until(one, (l) => has(l, "Q1"));
  const there = await until(two, (l) => has(l, "Q1"), 3000);
  ok(has(there, "Q1"), "a note you make in one tab is in the other, with its answer", there);
  ok(there.box === "and what is ", "...and the question you were typing there is still there", there.box);
  await two.bringToFront();
  await two.keyboard.type("Q2?");
  await two.keyboard.press("Enter");
  await until(two, (l) => has(l, "Q1", "Q2"));
  const back = await until(one, (l) => has(l, "Q1", "Q2"), 3000);
  ok(has(back, "Q1", "Q2") && asked.join() === "Q1,Q2", "...sent, it's in the first tab too, and each question went out once", { back, asked });
  await pause(400);
  ok(kept(await saved(), "Q1", "Q2"), "...and both are saved", await saved());
}
{
  // how a note looks (folded, moved) is up to each tab
  await card(two, "Q1").locator(".title").click();
  await until(two, (l) => l.notes.some((n) => /Q1/.test(n.q) && !n.open));
  await pause(600);
  const a = (await look(one)).notes.find((n) => /Q1/.test(n.q));
  ok(a && a.open, "folding a note in one tab leaves it open in the other", a);
}
{
  // one tab is in the middle of an answer; meanwhile you tidy up and ask in the other
  hold = 2500;
  await dbl(one, 4);
  await one.keyboard.type("why Q3?");
  await one.keyboard.press("Enter");
  await until(one, (l) => l.notes.some((n) => /^The answer to Q3$/.test(n.a)));
  hold = 0;
  await two.bringToFront();
  const waits = await until(two, (l) => l.notes.length === 3, 2000);
  ok(waits.notes.some((n) => /Q3/.test(n.q) && !n.err), "a question that's being answered in one tab is in the other, waiting", waits);
  await card(two, "Q1").hover();
  await card(two, "Q1").locator('[data-act="del"]').click();
  await dbl(two, 8);
  await two.keyboard.type("why Q4?");
  await two.keyboard.press("Enter");
  await until(two, (l) => l.notes.some((n) => /Q4 is in the wall/.test(n.a)));
  const here = await until(one, (l) => has(l, "Q2", "Q3", "Q4"), 6000);
  const there = await until(two, (l) => has(l, "Q2", "Q3", "Q4"), 3000);
  await pause(400);
  const s = await saved();
  ok(has(here, "Q2", "Q3", "Q4") && has(there, "Q2", "Q3", "Q4"), "deleting and asking in one tab while the other gets an answer: both show the same three notes", { here, there });
  ok(kept(s, "Q2", "Q3", "Q4"), "...the same three are saved: the deleted one doesn't come back, no answer is lost", s);
  ok(asked.join() === "Q1,Q2,Q3,Q4", "...and nothing was asked twice", asked);
}
{
  // a slip: Undo brings the note back everywhere
  await two.bringToFront();
  await card(two, "Q2").hover();
  await card(two, "Q2").locator('[data-act="del"]').click();
  const gone = await until(one, (l) => has(l, "Q3", "Q4"), 3000);
  await two.locator("margin-notes").getByRole("button", { name: "Undo" }).click();
  const back = await until(one, (l) => has(l, "Q2", "Q3", "Q4"), 3000);
  await pause(400);
  ok(has(gone, "Q3", "Q4") && has(back, "Q2", "Q3", "Q4") && kept(await saved(), "Q2", "Q3", "Q4"), "deleted in one tab, it goes in the other; Undo brings it back in both", { gone, back });
}
{
  // both tabs save in the same moment: the other one's copy still has the note you just deleted
  await sw.evaluate((key) => {
    const late = (ch, area) => {
      const c = area === "local" && ch[key];
      if (!c || !c.newValue || !c.oldValue || c.newValue.notes.length >= c.oldValue.notes.length) return;
      chrome.storage.onChanged.removeListener(late);
      const { by, ...old } = c.oldValue;
      chrome.storage.local.set({ [key]: { ...old, updated: c.newValue.updated + 1 } });
      self.wroteOver = true;
    };
    chrome.storage.onChanged.addListener(late);
  }, KEY);
  await card(two, "Q2").hover();
  await card(two, "Q2").locator('[data-act="del"]').click();
  await pause(1500);
  const [here, there, s] = [await look(one), await look(two), await saved()];
  ok((await sw.evaluate(() => self.wroteOver)) && has(here, "Q3", "Q4") && has(there, "Q3", "Q4") && kept(s, "Q3", "Q4"), "you delete a note just as the other tab saves: it stays deleted, in both", { here, there, s });
  await two.locator("margin-notes").getByRole("button", { name: "Undo" }).click();
  const back = await until(one, (l) => has(l, "Q2", "Q3", "Q4"), 3000);
  ok(has(back, "Q2", "Q3", "Q4") && has(await look(two), "Q2", "Q3", "Q4"), "...and Undo brings it back in both", back);
}
{
  // ...but one you restore is wanted: right away in the other tab, or later on a computer whose clock is behind
  const id = await sw.evaluate((key) => chrome.storage.local.get(key).then((r) => r[key].notes.find((n) => /Q2/.test(n.turns[0].q)).id), KEY);
  const bin = async (there) => { for (const t0 = Date.now(); Date.now() - t0 < 4000; await pause(20)) if ((await sw.evaluate(([key, id]) => chrome.storage.local.get(key).then((r) => (r[key].trash || []).some((n) => n.id === id)), [KEY, id])) === there) return true; return false; }; // prettier-ignore
  await two.bringToFront();
  await card(two, "Q2").hover();
  await card(two, "Q2").locator('[data-act="del"]').click();
  await bin(true);
  await pause(300);
  await one.evaluate(() => { const r = document.querySelector("margin-notes").shadowRoot; (r.querySelector(".mb-trow button") || r.querySelector(".mb-trash-t")).click(); }); // prettier-ignore
  if (!(await look(one)).notes.some((n) => /Q2/.test(n.q))) await one.evaluate(() => document.querySelector("margin-notes").shadowRoot.querySelector(".mb-trow button")?.click());
  await pause(1500);
  let [here, there] = [await look(one), await look(two)];
  ok(has(here, "Q2", "Q3", "Q4") && has(there, "Q2", "Q3", "Q4") && kept(await saved(), "Q2", "Q3", "Q4"), "you delete a note and restore it in the other tab right away: it stays, in both", { here, there });
  await card(two, "Q2").hover();
  await card(two, "Q2").locator('[data-act="del"]').click();
  await bin(true);
  await pause(2500);
  await sw.evaluate(async ([key, id]) => {
    const { by, ...rec } = (await chrome.storage.local.get(key))[key];
    const { deletedAt, at, ...note } = rec.trash.find((n) => n.id === id);
    await chrome.storage.local.set({ [key]: { ...rec, updated: Date.now() - 180e3, notes: [...rec.notes, note], trash: rec.trash.filter((n) => n.id !== id) } });
  }, [KEY, id]);
  await pause(1500);
  [here, there] = [await look(one), await look(two)];
  ok(has(here, "Q2", "Q3", "Q4") && has(there, "Q2", "Q3", "Q4") && kept(await saved(), "Q2", "Q3", "Q4"), "...restored on a computer whose clock is behind: it stays, in both", { here, there });
  // ...and Undo just as the other tab saves, with its copy from before
  await card(two, "Q2").hover();
  await card(two, "Q2").locator('[data-act="del"]').click();
  await bin(true);
  await pause(1700);
  await sw.evaluate((key) => {
    self.wroteOver = false;
    const late = (ch, area) => {
      const c = area === "local" && ch[key];
      if (!c || !c.newValue || !c.oldValue || c.newValue.notes.length <= c.oldValue.notes.length) return;
      chrome.storage.onChanged.removeListener(late);
      const { by, ...old } = c.oldValue;
      chrome.storage.local.set({ [key]: { ...old, updated: c.newValue.updated + 1 } });
      self.wroteOver = true;
    };
    chrome.storage.onChanged.addListener(late);
  }, KEY);
  await two.locator("margin-notes").getByRole("button", { name: "Undo" }).click();
  await pause(2000);
  [here, there] = [await look(one), await look(two)];
  ok((await sw.evaluate(() => self.wroteOver)) && has(here, "Q2", "Q3", "Q4") && has(there, "Q2", "Q3", "Q4") && kept(await saved(), "Q2", "Q3", "Q4"), "...Undo just as the other tab saves its older copy: it stays, in both", { here, there });
}
{
  // a follow-up in one tab, a new question in the other, at the same time
  await card(two, "Q4").locator(".foot textarea").fill("and Q5?");
  await dbl(one, 11);
  await one.keyboard.type("why Q6?");
  hold = 600;
  await Promise.all([one.keyboard.press("Enter"), card(two, "Q4").locator(".foot textarea").press("Enter")]);
  const all = ["Q2", "Q3", "Q4+Q5", "Q6"];
  const [here, there] = await Promise.all([one, two].map((p) => until(p, (l) => has(l, ...all), 8000)));
  hold = 0;
  await pause(500);
  const s = await saved();
  ok(has(here, ...all) && has(there, ...all) && kept(s, ...all), "a follow-up in one tab and a question in the other at the same moment: both tabs have both, and both are saved", { here, there, s });
}
{
  // one tab is getting an answer; you type your next question in the other, and that one is reloaded
  hold = 2500;
  await dbl(one, 6);
  await one.keyboard.type("why Q7?");
  await one.keyboard.press("Enter");
  await until(two, (l) => l.notes.some((n) => /Q7/.test(n.q)), 2000);
  await two.bringToFront();
  await card(two, "Q7").locator(".foot textarea").fill("and Q8?");
  await card(two, "Q7").locator(".foot textarea").press("Enter");
  await pause(500);
  await two.reload();
  hold = 0;
  const all = ["Q2", "Q3", "Q4+Q5", "Q6", "Q7+Q8"];
  const [here, there] = await Promise.all([one, two].map((p) => until(p, (l) => has(l, ...all), 8000)));
  await pause(600);
  ok(has(here, ...all) && has(there, ...all) && kept(await saved(), ...all), "a next question typed in one tab while the other gets the answer is asked, even if you reload", { here, there });
  ok(asked.filter((q) => q === "Q8").length === 1, "...once", asked);
}
{
  // ...and one you take back, in either tab, isn't asked by the other
  hold = 3500;
  await dbl(one, 7);
  await one.keyboard.type("why Q9?");
  await one.keyboard.press("Enter");
  await until(two, (l) => l.notes.some((n) => /Q9/.test(n.q)), 2000);
  await two.bringToFront();
  const back = async (page) => {
    await card(two, "Q9").locator(".foot textarea").fill("and Q10?");
    await card(two, "Q9").locator(".foot textarea").press("Enter");
    const waits = card(page, "Q9").locator('[data-act="unqueue"]');
    await card(one, "Q9").locator('[data-act="unqueue"]').waitFor({ timeout: 2500 });
    await page.bringToFront();
    await waits.click();
    await card(page, "Q9").locator(".foot textarea").fill("");
    await pause(300);
  };
  await back(two);
  await back(one);
  hold = 0;
  const all = ["Q2", "Q3", "Q4+Q5", "Q6", "Q7+Q8", "Q9"];
  await Promise.all([one, two].map((p) => until(p, (l) => has(l, ...all), 8000)));
  await pause(1200);
  ok(!asked.includes("Q10") && kept(await saved(), ...all), "a next question you take back, in either tab, isn't asked by the other", { asked, saved: await saved() });
}
{
  // opened again: nothing was lost on the way
  await one.reload();
  const again = await until(one, (l) => has(l, "Q2", "Q3", "Q4+Q5", "Q6", "Q7+Q8", "Q9"));
  ok(has(again, "Q2", "Q3", "Q4+Q5", "Q6", "Q7+Q8", "Q9"), "the chat opened again has all of them", again);
  ok(asked.length === 9, "...and no question went out twice", asked);
  // a tab you close takes nothing with it
  await two.close();
  await pause(400);
  ok(kept(await saved(), "Q2", "Q3", "Q4+Q5", "Q6", "Q7+Q8", "Q9"), "...nor does closing the other tab lose any", await saved());
}
{
  // a lot of notes, deleted in one go from the notes list (⋯, Delete notes…), and Undo: more than
  // Recently deleted used to hold, in a study session too
  const chat = "33333333-2222-4333-8444-555555555555";
  const key = `margin:claude:${chat}`;
  const text = (await lines(one).allInnerTexts()).filter((t) => t.trim().length > 20);
  const ids = Array.from({ length: 45 }, (_, i) => `many${String(i).padStart(4, "0")}`);
  const now = Date.now();
  await sw.evaluate(([k, v, sessions]) => chrome.storage.local.set({ [k]: v, sessions }), [
    key,
    { sideConvId: null, chatTitle: "Many", updated: now, notes: ids.map((id, i) => ({ id, quote: text[i % text.length], title: `About ${i}`, turns: [{ q: `Why ${i}?`, a: `Because of ${i}.` }], state: "folded", mode: "dock", createdAt: now + i, session: "s1" })) },
    { active: "s1", list: [{ id: "s1", name: "Beams", startedAt: now, notes: ids.map((id) => ({ id, key, site: "claude", at: now })) }] },
  ]);
  const [a, b] = [await open(`https://claude.ai/chat/${chat}`), await open(`https://claude.ai/chat/${chat}`)];
  const M = (page, q) => page.locator("margin-notes").locator(q);
  const cards = (page) => M(page, ".card:has(.turns)").count();
  const list = () => sw.evaluate((k) => chrome.storage.local.get([k, "sessions"]).then((r) => ({ notes: ((r[k] || {}).notes || []).map((n) => n.id), trash: ((r[k] || {}).trash || []).length, session: (((r.sessions || {}).list || [])[0] || { notes: [] }).notes.length })), key);
  const settled = async (test, ms = 6000) => {
    const t0 = Date.now();
    let l = await list();
    while (!test(l) && Date.now() - t0 < ms) await pause(80), (l = await list());
    return l;
  };
  await a.bringToFront();
  await M(a, ".mb-pill").click();
  await a.waitForTimeout(400);
  const pick = async () => {
    await M(a, ".mb-more").click();
    await a.waitForTimeout(200);
    await M(a, ".mb-del-some").click();
    await a.waitForTimeout(300);
  };
  // three of them
  await pick();
  for (const i of [1, 4, 7]) await M(a, `.mb-item[data-id="${ids[i]}"] .mb-main`).click();
  await M(a, ".mb-pick-go").click();
  const few = await settled((l) => l.notes.length === 42 && l.session === 42);
  await pause(500);
  ok(few.notes.length === 42 && few.trash === 3 && few.session === 42 && !few.notes.includes(ids[4]) && (await cards(a)) === 42 && (await cards(b)) === 42, "three notes picked and deleted: gone in both tabs, and from the study session", { ...few, notes: few.notes.length, a: await cards(a), b: await cards(b) });
  await M(a, ".toast-act").click();
  const again = await settled((l) => l.notes.length === 45 && l.session === 45);
  ok(again.notes.join() === ids.join() && again.session === 45 && !again.trash, "...Undo: all three are back, each where it was", { ...again, notes: again.notes.length });
  ok((await M(a, ".mb-bar.mb-open").count()) === 1 && (await M(a, ".mb-item").count()) === 45, "...and the notes list, still open, shows them");
  // all of them
  await pick();
  await M(a, ".mb-pick-all").click();
  await M(a, ".mb-pick-go").click();
  await a.waitForTimeout(450);
  ok((await cards(a)) === 45, "all 45: it asks first");
  await M(a, ".mb-pick-yes").click();
  const none = await settled((l) => !l.notes.length && !l.session);
  await pause(500);
  ok(!none.notes.length && none.trash === 45 && !none.session && !(await cards(a)) && !(await cards(b)), "...and then they're gone, in both tabs", { ...none, a: await cards(a), b: await cards(b) });
  ok(/45 notes moved to Recently deleted/.test(await M(a, ".toast").last().innerText()), "...a message says so, with Undo");
  await M(a, ".toast-act").click();
  const all = await settled((l) => l.notes.length === 45 && l.session === 45);
  ok(all.notes.join() === ids.join() && all.session === 45 && !all.trash, "...Undo brings all 45 back, in their order, into their study session", { ...all, notes: all.notes.length });
  await until(b, (l) => l.notes.length === 45, 4000);
  ok((await cards(a)) === 45 && (await cards(b)) === 45, "...in both tabs", { a: await cards(a), b: await cards(b) });
  // later, from Recently deleted
  await pick();
  await M(a, ".mb-pick-all").click();
  await M(a, ".mb-pick-go").click();
  await a.waitForTimeout(450);
  await M(a, ".mb-pick-yes").click();
  await settled((l) => !l.notes.length);
  await a.reload();
  await a.waitForTimeout(900);
  await M(a, ".mb-pill").click();
  await a.waitForTimeout(400);
  await M(a, ".mb-trash-t").click();
  await M(a, ".mb-restore-all").click();
  const back = await settled((l) => l.notes.length === 45);
  ok(back.notes.join() === ids.join() && !back.trash, "...and after a reload, Restore all does the same", { ...back, notes: back.notes.length });
  await a.close();
  await b.close();
}
{
  // ChatGPT, where the answers come from Margin's own tabs: a question in each, at the same moment
  const GPT = "https://chatgpt.com/c/22222222-2222-4333-8444-555555555555";
  const tabs = [await open(GPT), await open(GPT)];
  const paras = (page) => page.locator("[data-response-body] p");
  for (const [i, page] of tabs.entries()) {
    await page.bringToFront();
    const b = await paras(page).nth(i).boundingBox();
    await page.mouse.move(b.x + 60, b.y + 12, { steps: 3 });
    await page.waitForTimeout(150);
    await page.mouse.dblclick(b.x + 60, b.y + 12);
    await until(page, (l) => l.box !== null, 1500);
    await page.keyboard.type(`SLOWLY why Q${i + 7}?`);
  }
  await Promise.all(tabs.map((p) => p.keyboard.press("Enter")));
  const both = (l) => ["Q7", "Q8"].every((q) => l.notes.some((n) => n.q.includes(q) && /line up with it\.$/.test(n.a) && !n.err)) && l.notes.length === 2;
  const [here, there] = await Promise.all(tabs.map((p) => until(p, both, 30000)));
  await pause(500);
  const s = await saved("margin:chatgpt:22222222-2222-4333-8444-555555555555");
  ok(both(here) && both(there) && s.length === 2 && s.every((t) => /line up with it\.$/.test(t)), "ChatGPT, a question in each tab at the same moment: both tabs have both answers", { here, there, s });
}
ok(!errors.length, "no errors on any page", errors.slice(0, 4));
await ctx.close();
server.close();
process.exit();
