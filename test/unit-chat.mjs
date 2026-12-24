// Reading the chat you're in (src/chat.js), on a page of a few stand-in elements: you click through
// chats quickly, change a message, look at another version of an answer, or the site is slow.
// Run: node test/unit-chat.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = (f) => fs.readFileSync(path.join(here, "..", "src", f), "utf8");
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${extra !== undefined && !cond ? ` (${JSON.stringify(extra).slice(0, 500)})` : ""}`);
  if (!cond) process.exitCode = 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (n, seed) => Array.from({ length: n }, (_, i) => `w${(seed * 7919 + i * 104729) % 99991}`).join(" ");
const uuid = (x) => `${x.repeat(8)}-1111-4111-8111-111111111111`;

class El {
  constructor(role, t, h) {
    Object.assign(this, { role, t, h, top: 0, isConnected: true });
  }
  get textContent() {
    return this.t;
  }
  getBoundingClientRect() {
    return { top: this.top, bottom: this.top + this.h };
  }
  compareDocumentPosition(o) {
    return this.top < o.top ? 4 : 2;
  }
  contains(o) {
    return o === this;
  }
  closest() {
    return null;
  }
  matches() {
    return false;
  }
  querySelectorAll() {
    return [];
  }
  cloneNode() {
    return new El(this.role, this.t, this.h);
  }
}
const U = (t) => new El("user", t, 60);
const A = (t) => new El("assistant", t, 400);
const els = (msgs) => msgs.map((m) => (m.role === "user" ? U : A)(m.text));

// copy(k): what the site's own copy of chat k is (null: a site without one)
function world(copy = null) {
  const window = {};
  const w = { now: 1000, key: null, gen: 1, answers: [], mine: [], busy: new Set(), asked: 0 };
  const box = vm.createContext({ window, console, setTimeout, clearTimeout, performance: { now: () => w.now }, Date: { now: () => 1.7e12 + w.now }, Node: { DOCUMENT_POSITION_FOLLOWING: 4 }, innerHeight: 900, document: { documentElement: { scrollHeight: 4000 }, querySelector: () => null }, getComputedStyle: () => ({}), scrollY: 0 });
  for (const f of ["context.js", "chat.js"]) vm.runInContext(src(f), box, { filename: f });
  const text = (l) => l.textContent;
  w.chat = window.MarginChat.create({
    site: { convKey: () => w.key, assistantMessages: () => w.answers, userMessages: () => w.mine, isStreaming: (el) => w.busy.has(el) },
    host: { contains: () => false },
    copy: copy && { transcript: (k) => (w.asked++, copy(k)) },
    cap: 120000, key: () => w.key, gen: () => w.gen, moved: () => undefined, nowhere: "here",
    linesOf: (el) => [el], lineText: text, codeText: text, scrollerOf: () => null,
  });
  // what's in the page now, from its top down
  w.put = (...now) => {
    for (const e of [...w.answers, ...w.mine]) if (!now.includes(e)) e.isConnected = false;
    let y = 0;
    for (const e of now) (e.isConnected = true), (e.top = e.at ?? y), (y = e.top + e.h + 20);
    w.answers = now.filter((e) => e.role === "assistant");
    w.mine = now.filter((e) => e.role === "user");
    w.gen++;
  };
  w.go = (key, ms = 50) => ((w.key = key), w.tick(ms));
  w.tick = (ms = 50) => ((w.now += ms), w.chat.watch());
  return w;
}
const me = (text) => ({ role: "user", text });
const ai = (text) => ({ role: "assistant", text });
const said = (c) => c.msgs.map((m) => m.text).join("\n");
const secret = [0, 1, 2].flatMap((i) => [me(`ALPHA ${i}: is 4${i}00 euros fair?`), ai(`ALPHA ${i}: it is. ${words(30, i)}`)]);
const course = [me("BRAVO what's the moment at the wall?"), ai(`BRAVO the moment is PL. ${words(30, 90)}`)];

// ---------- another chat's words never go along ----------
for (const [what, a, b, c, copy] of [["Gemini", "aaaa", "bbbb", "cccc", null], ["Claude, ChatGPT", uuid("a"), uuid("b"), uuid("c"), (k) => Promise.resolve(k === uuid("b") ? course : [])]]) {
  const w = world(copy);
  w.key = a;
  w.put(...els(secret)), w.tick();
  w.go(c, 300), w.go(b, 300);
  const now = els(course);
  w.put(...now), w.tick(300), w.tick(1500);
  const got = await w.chat.conversation(now[1]);
  ok(got.msgs.length === 2 && !/ALPHA/.test(said(got)), `you click through chats quickly: only the one you're in goes along (${what})`, said(got).slice(0, 300));
}
{
  // the site's copy never comes, and you open another chat meanwhile
  const w = world((k) => (k === uuid("a") ? new Promise(() => {}) : Promise.resolve([])));
  const mine = els(course);
  w.key = uuid("a");
  w.put(...mine), w.tick();
  const p = w.chat.gather(mine[1]);
  await sleep(100);
  w.put(...els(secret)), w.go(uuid("b"));
  const got = await p;
  ok(got.msgs.length === 2 && got.mark === 1 && !/ALPHA/.test(said(got)), "you ask, then open another chat: the note gets the one you asked in", said(got).slice(0, 300));
}

// ---------- a new chat gets its address while its first answer comes ----------
{
  const w = world();
  const [q, a] = [U("How much does a beam of 2 m bend under 5 kN?"), A("It bends")];
  w.key = "here";
  w.put(q, a), w.tick();
  (a.t = "It bends by PL^3/3EI"), w.gen++, w.go("1a2b3c4d");
  (a.t = `It bends by PL^3/3EI, so about 8 mm. ${words(40, 1)}`), w.gen++, w.tick(500);
  const got = await w.chat.conversation(a);
  ok(got.msgs.length === 2 && got.msgs[0].text === q.t, "a new chat's first question goes along", said(got).slice(0, 200));
}

// ---------- the copy is from before ----------
{
  let server = [];
  const w = world(() => Promise.resolve(server));
  const [v1, v2] = [`VERSION 1: the load is on the left. ${words(60, 1)}`, `VERSION 2: the load is on the right. ${words(60, 2)}`];
  const page = [U("Question one, about a beam"), A(v2), U("Question two, about its load"), A(`Answer two. ${words(60, 3)}`)];
  server = page.map((e) => ({ role: e.role, text: e.t }));
  w.key = uuid("a");
  w.put(...page), w.tick();
  await w.chat.conversation(page[3]);
  page[1].t = v1;
  server = [server[0], ai(v1)];
  w.put(page[0], page[1]), w.tick(2000);
  const got = await w.chat.conversation(page[1]);
  ok(got.msgs[got.mark].text === v1, "you look at the other version of an answer: that one is marked", said(got).slice(0, 200));
}
for (const down of [false, true]) {
  const beam = (n) => `The reaction at the wall is R = 5 kN, as nothing else holds the beam.\n\nThe moment at the wall is ${n} kNm, because the load is at the tip.\n\nSo the wall has to hold ${n} kNm.`;
  let server = [me("Solve it for L = 2 m"), ai(beam(10))];
  const w = world(() => (server ? Promise.resolve(server) : Promise.reject(new Error("no"))));
  const old = els(server);
  w.key = uuid("a");
  w.put(...old), w.tick();
  await w.chat.conversation(old[1]);
  const now = els([me("Solve it for L = 3 m"), ai(beam(15))]);
  server = down ? null : now.map((e) => ({ role: e.role, text: e.t }));
  w.put(...now), w.tick(30000);
  const got = await w.chat.conversation(now[1]);
  ok(got.msgs.length === 2 && /L = 3 m/.test(got.msgs[0].text) && got.msgs[got.mark].text === beam(15), `you changed a number in your message: the note gets its new answer${down ? ", also when the site's copy can't be read" : ""}`, said(got).slice(0, 300));
}
{
  const ex = (i) => {
    const [q, a] = [U(`Question ${i}: ${words(8, i)}`), A(`Answer ${i}. ${words(50, i + 500)}`)];
    return (q.at = i * 600), (a.at = i * 600 + 80), [q, a];
  };
  const w = world(() => Promise.resolve(Array.from({ length: 20 }, (_, i) => ex(i).map((e) => ({ role: e.role, text: e.t }))).flat()));
  const end = [...ex(17), ...ex(18), ...ex(19)];
  w.key = uuid("a");
  w.put(...end), w.tick();
  await w.chat.conversation(end[5]);
  for (let n = 20; n < 26; n++) w.put(...ex(n - 1), ...ex(n)), w.tick(60000);
  const back = [...ex(17), ...ex(18), ...ex(19)];
  w.put(...back), w.tick(1000);
  const got = await w.chat.conversation(back[3]);
  ok(got.msgs.length === 52 && got.mark === 37, "you go on for a while, then ask about an older answer: all of the chat goes along", [got.msgs.length, got.mark]);
}
{
  const w = world();
  const [q, a] = [U("Solve it for L = 2 m"), A("Then M = 10 kNm.")];
  w.key = "aaaa";
  w.put(q, a), w.tick();
  await w.chat.conversation(a);
  (q.t = "Solve it for L = 3 m"), (a.t = "Then M = 15 kNm."), w.gen++, w.tick(2000);
  ok((await w.chat.conversation(a)).msgs[1].text === a.t, "other words of the same length in the same place: the new ones");
}
{
  const msgs = Array.from({ length: 8 }, (_, i) => [me(`Question ${i} ${words(8, i)}`), ai(`Answer ${i}. ${words(50, i + 50)}${i === 1 || i === 6 ? "\n\nSo the constant is zero." : ""}`)]).flat();
  const w = world(() => Promise.resolve(msgs));
  w.key = uuid("a");
  w.put(...els(msgs.slice(0, 4))), w.tick();
  const { heard } = await world().chat.since(null).then(() => w.chat.conversation(null)).then(() => ({ heard: { q: msgs[2].text.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80), a: "", size: 0 } }));
  const got = await w.chat.find("So the constant is zero.", "So the constant is zero.", heard);
  ok(got && got.mark === 3, "a line that's said again later: the answer your note is on", got && got.mark);
}

// ---------- the site says no ----------
{
  const w = world(() => Promise.reject(Object.assign(new Error("429"), { status: 429 })));
  w.key = uuid("a");
  w.put(...els(course)), w.tick();
  for (let i = 0; i < 20; i++) w.chat.warm(), await sleep(2), (w.now += 2000);
  ok(w.asked === 1, "the site won't give its copy: it isn't asked again and again as you point at lines", w.asked);
}
