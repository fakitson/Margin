// Your notes on several computers, thousands of random days: src/vault.js itself, run in Node with a
// stand-in for the browser's storage and sync. You ask, follow up, colour, fold, delete (one, or a lot
// at once) and undo on two or three computers that hear of each other now and then. At the end nothing
// you said is gone, nothing you deleted is back, and all of them have the same notes.
// Run: node test/unit-sync.mjs [runs] [seed]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const code = new vm.Script(fs.readFileSync(path.join(root, "src/vault.js"), "utf8"), { filename: "vault.js" });
const RUNS = Number(process.argv[2]) || 1200;
const SEED = Number(process.argv[3]) || 1;

// chrome.storage hands objects back with their keys sorted
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const copy = (v) => sorted(JSON.parse(JSON.stringify(v)));
const PER_ITEM = 8192; // (what the browser's sync takes for one item, its name included)
function storage(most = Infinity) {
  const data = new Map(); // key → JSON
  return {
    data,
    get: async (k) => Object.fromEntries((k === null ? [...data.keys()] : [].concat(k)).filter((x) => data.has(x)).map((x) => [x, JSON.parse(data.get(x))])),
    set: async (o) => {
      const all = Object.entries(o).map(([k, v]) => [k, JSON.stringify(copy(v))]);
      if (all.some(([k, json]) => k.length + json.length > most)) throw new Error("QUOTA_BYTES_PER_ITEM quota exceeded");
      for (const [k, json] of all) data.set(k, json);
    },
    remove: async (k) => void [].concat(k).forEach((x) => data.delete(x)),
  };
}

// (no two kinds of computer pack the same words into the same bytes)
const packer = (level) =>
  class {
    constructor() {
      const parts = [];
      const { readable, writable } = new TransformStream({
        transform: (part) => void parts.push(part),
        flush: (out) => out.enqueue(new Uint8Array(zlib.deflateRawSync(Buffer.concat(parts), { level }))),
      });
      Object.assign(this, { readable, writable });
    }
  };

let clock = 1.8e12;
const on = { addListener() {} };
class Computer {
  constructor(name, off = 0) {
    Object.assign(this, { name, off, local: storage(), sync: storage(PER_ITEM), known: new Map(), closed: [] });
    this.start();
  }
  start() {
    const c = this;
    const FakeDate = class extends Date { static now() { return clock + c.off; } };
    const world = { chrome: { storage: { local: this.local, sync: this.sync, onChanged: on }, runtime: { onMessage: on } }, Date: FakeDate, setTimeout: () => 0, clearTimeout() {}, console, Blob, Response, CompressionStream: packer("ABC".indexOf(this.name) * 4 + 1), DecompressionStream, Uint8Array, atob, btoa };
    world.self = world;
    code.runInNewContext(world);
    this.vault = world.__marginVault;
  }
  now() { return clock + this.off; }
  rec(k) { return this.local.data.has(k) ? JSON.parse(this.local.data.get(k)) : null; }
  async save(k, rec) {
    if (rec && (rec.notes.length || (rec.trash || []).length || rec.sideConvId)) await this.local.set({ [k]: { ...rec, updated: this.now() } });
    else await this.local.remove(k);
  }
}

// The browser's sync: one copy of each item. If two computers changed it, the first one there wins.
function exchange(server, c) {
  let moved = 0;
  for (const key of new Set([...c.sync.data.keys(), ...c.known.keys()])) {
    const json = c.sync.data.has(key) ? c.sync.data.get(key) : null;
    const was = c.known.get(key) || { ver: 0, json: null };
    if (json === was.json) continue;
    const s = server.get(key) || { ver: 0, json: null };
    if (s.ver !== was.ver && s.json !== null) continue;
    const next = { ver: s.ver + 1, json };
    server.set(key, next);
    c.known.set(key, next);
    moved++;
  }
  for (const [key, s] of server) {
    const json = c.sync.data.has(key) ? c.sync.data.get(key) : null;
    c.known.set(key, s);
    if (json === s.json) continue;
    if (s.json === null) c.sync.data.delete(key);
    else c.sync.data.set(key, s.json);
    moved++;
  }
  return moved;
}

function random(seed) {
  let s = seed >>> 0 || 1;
  const next = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0), (s = (s ^ (s >>> 12)) >>> 0), s / 2 ** 32);
  return { next, int: (n) => Math.floor(next() * n), pick: (list) => list[Math.floor(next() * list.length)] };
}

const KEYS = ["margin:claude:00000001-2222-4333-8444-555555555555", "margin-web:https://news.example/tides"];
const bad = [];
let deeds = 0;
async function day(seed) {
  const R = random(seed * 7919);
  const skew = seed % 5 === 0; // (their clocks differ: then "the last one counts" isn't exact)
  const server = new Map();
  const computers = Array.from({ length: R.int(4) ? 2 : 3 }, (_, i) => new Computer("ABC"[i], skew ? (R.int(20) - 10) * 60e3 : 0));
  const log = [];
  const notes = new Map(); // id → what you did with it: { k, turns: Map q → a, level, gone }
  let ids = 0;
  const talk = async (c) => {
    await c.vault.push();
    exchange(server, c);
    await c.vault.pull();
  };
  for (let step = 0, n = 6 + R.int(30); step < n; step++) {
    clock += R.pick([5, 900, 20e3, 7 * 60e3, 3 * 3600e3]) + 1;
    const c = R.pick(computers);
    const k = R.pick(KEYS);
    const web = k === KEYS[1];
    const rec = c.rec(k) || { notes: [], ...(web ? { title: "Tides", url: "https://news.example/tides" } : { chatTitle: "Tides", url: null, sideConvId: null }) };
    const x = R.pick(rec.notes);
    const deed = R.pick(["ask", "ask", "follow", "follow", "colour", "fold", "delete", "sweep", "undo", "talk", "talk", "talk", "restart", "wait", "fail"]);
    const say = (note, q, a) => (note.turns.push({ q, a }), notes.get(note.id).turns.set(q, a));
    deeds++;
    if (deed === "talk") log.push(`${c.name} talks`), await talk(c);
    else if (deed === "restart") log.push(`${c.name} restarts`), c.start();
    else if (deed === "undo") {
      // (a chat has its Recently deleted; on a website it's the "Undo" of the note you've just deleted here)
      const it = web ? c.closed.pop() : R.pick(rec.trash || []);
      if (!it || rec.notes.some((n) => n.id === it.id)) continue;
      const { deletedAt, ...note } = it;
      rec.notes.push(note);
      if (rec.trash) rec.trash = rec.trash.filter((n) => n.id !== it.id);
      notes.get(it.id).gone = null;
      log.push(`${c.name} undo ${it.id}`);
      await c.save(k, rec);
      await c.vault.push();
    } else {
      if (deed === "ask" || deed === "wait" || deed === "fail") {
        const id = `n${++ids}${c.name}`;
        const note = { id, quote: `line ${id}`, title: `About ${id}`, turns: [], createdAt: c.now(), state: "open", mode: "dock" };
        notes.set(id, { k, turns: new Map(), level: "", gone: null });
        rec.notes.push(note);
        if (deed === "ask") say(note, `${id}?`, "yes");
        else {
          // no answer yet, or none at all: this note is on this computer only
          note.turns.push({ q: `${id}?`, a: "" });
          note.unfinished = deed === "wait" ? c.now() : 1;
          notes.get(id).only = c.name;
        }
        log.push(`${c.name} ${deed} ${id}`);
      } else if (!x) continue;
      else if (deed === "follow") {
        if (!x.turns[0].a) {
          // its answer comes at last
          delete x.unfinished;
          x.turns.pop();
          say(x, `${x.id}?`, "yes");
          delete notes.get(x.id).only;
        } else say(x, `${x.id} ${c.name}${step}?`, "yes");
        log.push(`${c.name} follow ${x.id}`);
        if (notes.get(x.id).gone) notes.get(x.id).gone = "maybe"; // (deleted on another computer that this one hasn't heard of: said later, it stays)
      } else if (deed === "colour") {
        const level = R.pick(["focus", "review", "got"]);
        if (level === x.level) continue;
        notes.get(x.id).level = x.level = level;
        log.push(`${c.name} ${x.level} ${x.id}`);
      } else if (deed === "fold") {
        x[web ? "folded" : "state"] = web ? !x.folded : R.pick(["open", "folded", "min"]);
        log.push(`${c.name} fold ${x.id}`);
      } else if (deed === "delete" || deed === "sweep") {
        // (one, or about half of them, or all)
        const off = deed === "delete" ? [x] : R.int(3) ? rec.notes.filter(() => R.int(2)) : rec.notes;
        rec.notes = rec.notes.filter((n) => !off.includes(n));
        for (const x of off) {
          if (web) c.closed.push(x);
          else rec.trash = [{ ...x, deletedAt: c.now() }, ...(rec.trash || [])];
          // (there's something in it that this computer doesn't know of: it may stay)
          const all = x.turns.length >= notes.get(x.id).turns.size;
          Object.assign(notes.get(x.id), { gone: all ? "yes" : "maybe", deleted: true });
        }
        log.push(`${c.name} delete ${off.map((x) => x.id).join("+")}`);
      }
      await c.save(k, rec);
      await c.vault.push();
    }
  }
  // in the end everyone hears of everything
  clock += 20 * 60e3;
  let quiet = false;
  for (let i = 0; i < 12 && !quiet; i++) {
    let moved = 0;
    for (const c of computers) {
      clock += 5e3;
      await c.vault.push();
      moved += exchange(server, c);
      await c.vault.pull();
    }
    quiet = !moved;
  }
  const say = (what) => bad.push({ seed, what, log });
  if (!quiet) say("they never stop talking");
  for (const k of KEYS) {
    const web = k === KEYS[1];
    const shown = computers.map((c) => {
      const list = ((c.rec(k) || {}).notes || []).filter((n) => n.turns.some((t) => t.a));
      return JSON.stringify(list.map((n) => [n.id, n.level || "", n.turns.filter((t) => t.a)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    });
    if (new Set(shown).size > 1) say(`not the same notes on all of them:\n      ${shown.join("\n      ")}`);
    const have = new Map(JSON.parse(shown[0]).map(([id, level, turns]) => [id, { level, turns }]));
    for (const [id, was] of notes) {
      if (was.k !== k) continue;
      const it = have.get(id);
      if (was.only) {
        const at = computers.find((c) => c.name === was.only);
        if (!was.gone && !((at.rec(k) || {}).notes || []).some((n) => n.id === id)) say(`${id}, without an answer, is gone from its own computer`);
        if (it) say(`${id} has no answer and is shown`);
        continue;
      }
      if (!it && !was.gone && !(skew && was.deleted)) say(`${id} is lost`);
      if (it && was.gone === "yes" && !skew) say(`${id} was deleted and is back`);
      if (!it) continue;
      const qs = it.turns.map((t) => t.q);
      // (a website has no Recently deleted: what was said there on a note that was deleted before the others heard of it is gone with it)
      if (!web || !was.deleted) for (const q of was.turns.keys()) if (!qs.includes(q)) say(`"${q}" is lost from ${id}`);
      if (new Set(qs).size !== qs.length) say(`${id} has a question twice`);
      if (!skew && !was.deleted && it.level !== was.level) say(`${id} is "${it.level}", not "${was.level}"`);
    }
  }
}

// More notes than anyone will delete at once (the notes list: Delete notes…, Select all)
let failed = 0;
const ok = (cond, msg, more) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${cond || more === undefined ? "" : ` (${more})`}`);
  if (!cond) failed++;
};
for (const k of KEYS) {
  const web = k === KEYS[1];
  const what = web ? "a website" : "a chat";
  const R = random(web ? 11 : 12);
  const server = new Map();
  const [a, b] = [new Computer("A"), new Computer("B")];
  const talk = async (...order) => {
    for (let i = 0; i < 4; i++)
      for (const c of order) {
        clock += 5e3;
        await c.vault.push();
        exchange(server, c);
        await c.vault.pull();
      }
  };
  const word = (n) => Array.from({ length: n }, () => R.int(36).toString(36)).join("");
  const list = Array.from({ length: 250 }, (_, i) => ({ id: word(web ? 12 : 8), quote: `line ${i}`, title: `About ${i}`, turns: [{ q: `${i}?`, a: "yes" }], createdAt: clock + i, state: "open", mode: "dock" }));
  const about = web ? { title: "Tides", url: "https://news.example/tides" } : { chatTitle: "Tides", url: null, sideConvId: null };
  const left = (c) => ((c.rec(k) || {}).notes || []).length;
  await a.save(k, { ...about, notes: list });
  await talk(a, b);
  ok(left(b) === 250, `${what}: 250 notes are on both computers`, left(b));
  const last = (c) => c.rec(k).notes.find((n) => n.id === list[249].id);
  const change = async (c, how) => {
    const rec = c.rec(k);
    how(rec.notes.find((n) => n.id === list[249].id));
    clock += 60e3;
    await c.save(k, rec);
  };
  await change(a, (n) => (n.queue = [{ q: "and then?" }]));
  await change(b, (n) => n.turns.push({ q: "why?", a: "so" }));
  await talk(a, b);
  ok((last(a).queue || [{}])[0].q === "and then?" && last(a).turns.length === 2 && !last(b).queue, `${what}: a question still waiting for its turn stays on its own computer, whatever comes in from the other`, JSON.stringify([last(a), last(b)]));
  const drop = async (c, gone) => {
    const rec = c.rec(k);
    clock += 60e3;
    await c.save(k, { ...rec, notes: rec.notes.filter((n) => !gone.includes(n.id)), ...(web ? {} : { trash: [...rec.notes.filter((n) => gone.includes(n.id)).map((n) => ({ ...n, deletedAt: c.now() })), ...(rec.trash || [])] }) });
  };
  await drop(a, list.slice(0, 200).map((n) => n.id));
  await talk(a, b);
  ok(left(a) === 50 && left(b) === 50, `${what}: 200 of them deleted at once are gone on both`, [left(a), left(b)]);
  if (!web) ok((b.rec(k).trash || []).length === 200, `${what}: ...and all 200 are in Recently deleted there`, (b.rec(k).trash || []).length);
  await drop(a, list.map((n) => n.id));
  await talk(b, a);
  ok(left(a) === 0 && left(b) === 0, `${what}: then all the others, and none comes back`, [left(a), left(b)]);
  const errors = [a, b].map((c) => (JSON.parse(c.local.data.get("syncInfo") || "{}") || {}).error).filter(Boolean);
  ok(!errors.length, `${what}: ...and the browser's sync takes it`, errors.join(", "));
  if (web) continue;
  // Undo, or Restore all
  const rec = a.rec(k);
  clock += 60e3;
  await a.save(k, { ...rec, notes: rec.trash.map(({ deletedAt, ...n }) => n), trash: [] });
  await talk(a, b);
  ok(left(a) === 250 && left(b) === 250, `${what}: all of them restored, they're back on both`, [left(a), left(b)]);
}

const t0 = Date.now();
for (let i = 0; i < RUNS && bad.length < 5; i++) await day(SEED + i);
for (const b of bad.slice(0, 3)) console.log(`FAIL  seed ${b.seed}: ${b.what}\n      ${b.log.join(", ")}`);
console.log(bad.length ? `${bad.length} FAILED` : `PASS  ${RUNS} random days on two or three computers, ${deeds} things done: nothing lost, nothing back, all the same (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
process.exit(bad.length || failed ? 1 : 0);
