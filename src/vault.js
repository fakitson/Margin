// Keeping your notes safe, in the background worker:
//  - Sync: your notes follow your browser login (Chrome, Edge, Firefox sync) to your other
//    computers, through the browser's own sync storage. That space is small (about 100 KB),
//    so the newest chats go first, packed small; the rest stay on this computer.
//  - Backup folder (optional, Chrome/Edge/Brave): a folder you pick once. Margin keeps clean
//    .md files there, sorted by how well you get each note and by subject, to feed back to
//    your AI or turn into flashcards. Only text files; Margin only touches files it wrote.
// Notes live in chrome.storage.local: "margin:<site>:<chat>" (chats) and "margin-web:<page>".
(() => {
  const NOTE_KEY = /^margin(?::(claude|chatgpt|gemini):|-web:)(.+)$/;
  const SITE_LABEL = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
  const LEVELS = [
    { id: "focus", name: "Focus" },
    { id: "review", name: "Review" },
    { id: "got", name: "Got it" },
  ];
  const local = chrome.storage.local;
  const isNoteKey = (k) => NOTE_KEY.test(k);
  const cleanNotes = (v) => (v && Array.isArray(v.notes) ? v.notes.filter((n) => n && n.id && Array.isArray(n.turns) && n.turns.length) : []);
  const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  const hash = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(36);
  };
  // one job of each kind at a time; a change during a run runs it once more after
  function serial(fn) {
    let running = null;
    let again = false;
    const run = async () => {
      if (running) return (again = true), running;
      running = (async () => {
        do {
          again = false;
          try {
            await fn();
          } catch (e) {
            console.warn("Margin:", e);
          }
        } while (again);
      })();
      await running;
      running = null;
    };
    return run;
  }
  const debounce = (fn, ms) => {
    let t = 0;
    return () => {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  };

  // ======================= sync =======================
  // Each chat is one small packed item (deflated JSON in base64), split in pieces if needed:
  //   "n<id>"   = { k: local key, u: updated, m: 1, c: pieces, d: first piece }
  //   "n<id>_1" = second piece, ...
  // Newest chats first, up to BUDGET. The rest stay on this computer and say so in Settings.
  //
  // The browser keeps one copy of an item for all your computers. When two of them change it before
  // they've heard of each other, one copy stays and the other is dropped. So a copy that comes in is
  // taken note by note (merge): what's only there is new here, what's only here goes out with the
  // next push. Of a note both have, all that was said on either counts, and of the rest (title,
  // colour, …) what was changed last (the copy's "when": id → [said, the rest]). A note that's missing
  // on purpose is named in its "gone". With a chat's last note deleted, that list is all that stays
  // in sync, without the chat's address: { u, m: 1, g: gone }, there as { time: "id id …" }: when you
  // delete a whole chat's notes at once, one time is enough for all of them.
  // (m: from a Margin that works this way. An older one sends its copy as it is: the newest counts.)
  const SYNC = chrome.storage.sync;
  const BUDGET = 92 * 1024; // of the browser's 100 KB
  const MAX_ITEMS = 480; // of 512
  const PIECE = 7000; // of 8 KB per item
  const DAY = 864e5;
  const idOf = (k) => "n" + hash(k);
  const isWeb = (k) => /^margin-web:/.test(k || "");
  const some = (o) => Object.keys(o || {}).length > 0;
  const syncOn = async () => (await local.get("syncOn").catch(() => ({}))).syncOn !== false;

  const b64 = (buf) => {
    let s = "";
    const a = new Uint8Array(buf);
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function pack(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return b64(await new Response(stream).arrayBuffer());
  }
  async function unpack(s) {
    const stream = new Blob([unb64(s)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return JSON.parse(await new Response(stream).text());
  }

  // A note as it goes out: without the questions that have no answer (they stay on their own computer),
  // and on websites without how it looks (there every note starts folded beside its line).
  const LOOKS = ["state", "mode", "off", "scr", "stood", "w", "h", "expanded", "folded", "pin"];
  const onItsWay = (n) => Date.now() - (n.unfinished || 0) < 10 * 60e3; // (its answer)
  function whole({ busy, error, firstPrompt, reqId, queue, took, ...n }, web) {
    const turns = onItsWay(n) ? n.turns.slice(0, -1) : [...n.turns];
    while (turns.length && !turns[turns.length - 1].a) turns.pop();
    if (turns.length < n.turns.length) delete n.unfinished;
    else if (n.unfinished) n.unfinished = 1; // (half an answer: "Try again" is up to you)
    if (web) for (const f of LOOKS) delete n[f];
    return turns.length ? { ...n, turns } : null;
  }
  const byAge = (a, b) => (a.createdAt || 0) - (b.createdAt || 0) || (a.id < b.id ? -1 : 1);
  const wholes = (v, web) => cleanNotes(v).map((n) => whole(n, web)).filter(Boolean).sort(byAge);
  const tidy = (v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x != null));
  // What goes to sync: the chat's notes (not the Recently deleted bin; that stays on each computer)
  const syncable = ({ trash, by, updated, gone, back, when, ...rest }, web) => ({ ...tidy(rest), notes: wholes(rest, web) });

  const byTime = (g) => {
    const all = {};
    for (const [id, t] of Object.entries(g)) (all[t] = all[t] || []).push(id);
    return Object.fromEntries(Object.entries(all).map(([t, ids]) => [t, ids.sort().join(" ")]));
  };
  const byId = (all) => Object.fromEntries(Object.entries(all).flatMap(([t, ids]) => String(ids).split(" ").map((id) => [id, Number(t)])));

  // Remote chats, put back together from their pieces
  function readRemote(all) {
    const chats = new Map();
    for (const [key, v] of Object.entries(all)) {
      if (!/^n[0-9a-z]+$/.test(key) || !v || typeof v !== "object") continue;
      if (v.g && typeof v.g === "object") chats.set(key, { id: key, u: v.u || 0, m: 1, c: 1, ok: true, data: "", gone: byId(v.g) });
      if (typeof v.k !== "string" || !isNoteKey(v.k)) continue;
      const parts = [v.d];
      let ok = typeof v.d === "string";
      for (let i = 1; ok && i < (v.c || 1); i++) {
        const p = all[`${key}_${i}`];
        if (typeof p === "string") parts.push(p);
        else ok = false;
      }
      chats.set(key, { id: key, k: v.k, u: v.u || 0, m: v.m || 0, c: v.c || 1, ok, data: parts.join("") });
    }
    return chats;
  }

  // What this computer knows of each synced chat (storage key "syncState": item id -> this):
  //   n: its notes the last time (id -> [print of what was said, when that last changed, print of
  //      the rest, when that did]), to see what you've changed or deleted here since
  //   g: what was deleted (id -> time), or brought back after that (the time below zero), anywhere
  //   r: the copy in sync that's been taken in already, or was sent from here, and
  //   t: what it says (another computer may pack the same words in another way)
  //   w: since when only some of its pieces are here
  const KEEP_MARKS = 60 * DAY;
  const SAID = ["turns", "unfinished", "lastUuid", "convId", "domCount", "heard", "chatUrl", "viaHelper", "model", "engine", "noPicture"];
  const only = (n, test) => Object.fromEntries(Object.entries(n).filter(([f]) => test(f)));
  const saidIn = (n) => only(n, (f) => SAID.includes(f));
  const restOf = (n) => only(n, (f) => !SAID.includes(f) && !LOOKS.includes(f));
  const print = (part) => hash(stable(part));
  const sigOf = (r) => hash(`${r.u} ${r.m || 0} ${r.data} ${stable(r.gone || {})}`);
  function timesOf(st, rec, web) {
    const n = {};
    for (const x of wholes(rec, web)) {
      const [p1, t1 = 0, p2, t2 = 0] = ((st || {}).n || {})[x.id] || [];
      const [now1, now2] = [print(saidIn(x)), print(restOf(x))];
      const at = (t) => Math.max(rec.updated || Date.now(), t + 1);
      n[x.id] = [now1, p1 === now1 ? t1 : at(t1), now2, p2 === now2 ? t2 : at(t2)];
    }
    return n;
  }
  function marksOf(st, rec) {
    const g = { ...((st || {}).g || {}) };
    const here = new Set(cleanNotes(rec).map((n) => n.id));
    const at = (id) => Math.max((rec || {}).updated || Date.now(), Math.abs(g[id] || 0) + 1); // (after the last one, whatever the other computer's clock says)
    for (const id of Object.keys((st || {}).n || {})) if (!here.has(id) && !(g[id] > 0)) g[id] = at(id);
    for (const x of (rec && Array.isArray(rec.trash) && rec.trash) || []) if (x && x.deletedAt && !here.has(x.id) && !g[x.id]) g[x.id] = x.deletedAt; // (also from before Margin kept this list)
    for (const id of here) if (g[id] > 0) g[id] = -at(id);
    return g;
  }
  const fewMarks = (g) =>
    Object.fromEntries(
      Object.entries(g)
        .filter(([, t]) => typeof t === "number" && Date.now() - Math.abs(t) < KEEP_MARKS)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 300)
    );

  // The same note here and there (first: the one changed first): all that was said on either, each
  // question and its answer once. Half an answer makes way for the whole one.
  function bothSaid(first, last) {
    const end = (v) => v.turns[v.turns.length - 1];
    const same = (t) => (x) => x.q === t.q && x.on === t.on && x.a === t.a;
    const answered = (v, t) => v.turns.some((x) => x.q === t.q && x.on === t.on && x.a !== t.a);
    let a = first.turns;
    let b = last.turns;
    if (first.unfinished && answered(last, end(first))) a = a.slice(0, -1);
    else if (last.unfinished && answered(first, end(last))) b = b.slice(0, -1);
    const more = (x, y) => x.filter((t) => !y.some(same(t)));
    const turns = more(a, b).length ? [...a.map((t) => b.find(same(t)) || t), ...more(b, a)] : b;
    // (a follow-up goes on from the last answer: what belongs to that comes with it)
    const tail = turns[turns.length - 1];
    const own = b.some(same(tail)) ? last : first;
    const { unfinished, ...said } = saidIn(own);
    return { ...said, turns, ...(unfinished && same(tail)(end(own)) ? { unfinished } : {}) };
  }

  // A chat here (cur) and its copy in sync (r). Gives back its new record (undefined: nothing to
  // change, null: nothing left of it) and what's known now. Every computer comes to the same result,
  // so they're soon done.
  function merge(cur, r, st) {
    const web = isWeb(r.k);
    const old = cur || {};
    const here = cleanNotes(cur);
    const { gone, when, updated, ...rest } = r.got || {};
    const got = tidy(rest);
    const there = wholes(got, web);
    const newer = !!r.got && r.u > (old.updated || 0);
    const known = (st || {}).n || {};
    const g = marksOf(st, cur);
    const n = timesOf(st, old, web);
    // when a note there was last changed
    const times = new Map(
      there.map((x) => {
        const [now1, now2] = [print(saidIn(x)), print(restOf(x))];
        const [p1, t1, p2, t2] = known[x.id] || [];
        const [w1, w2] = (r.m && (when || {})[x.id]) || [];
        return [x.id, [now1, w1 || (p1 === now1 && t1) || r.u, now2, w2 || (p2 === now2 && t2) || r.u]];
      })
    );
    if (r.m) {
      for (const [id, t] of Object.entries(r.gone || gone || {})) if (typeof t === "number" && Math.abs(t) > Math.abs(g[id] || 0)) g[id] = t;
    } else if (newer) {
      // an older Margin's copy: what's missing was deleted there, unless it's too new to have got there
      const sent = (x) => (st ? (known[x.id] || [])[1] : !web && x.createdAt) || Infinity;
      for (const x of here) if (!times.has(x.id) && sent(x) < r.u - 10 * 60e3) g[x.id] = r.u;
      for (const id of times.keys()) if (g[id] > 0 && g[id] < r.u) g[id] = -r.u;
    } else if (cur && !st) return { st: { n, g, r: sigOf(r) } }; // (the first time: it may have notes you've deleted here)
    // you asked something on it after it was deleted on the other computer: then it stays
    for (const id of new Set([...here.map((x) => x.id), ...times.keys()])) {
      const said = Math.max((n[id] || [])[1] || 0, (times.get(id) || [])[1] || 0);
      if (g[id] > 0 && said > g[id]) g[id] = -said;
    }

    const stays = (x) => !(g[x.id] > 0);
    const deleted = here.filter((x) => !stays(x));
    const notes = here.filter(stays);
    const bin = web || !Array.isArray(old.trash) ? [] : old.trash.filter((x) => x && x.id && Array.isArray(x.turns));
    const later = (t, p, s, q) => t > s || (t === s && p > q);
    for (const their of there.filter(stays)) {
      const i = notes.findIndex((x) => x.id === their.id);
      // (one that's back: what was said on it here before it was deleted is still in the bin)
      const { deletedAt, ...mine } = notes[i] || bin.find((x) => x.id === their.id) || { turns: [] };
      if (i >= 0 && onItsWay(mine)) continue; // (its answer decides)
      const m = whole(mine, web);
      const [p1, t1, p2, t2] = times.get(their.id);
      const [q1 = "", s1 = 0, q2 = "", s2 = 0] = n[their.id] || [];
      const said = !m || p1 === q1 ? saidIn(their) : later(t1, p1, s1, q1) ? bothSaid(m, their) : bothSaid(their, m);
      const rest = !m || later(t2, p2, s2, q2) ? their : mine;
      const looks = i < 0 || (newer && !web) ? their : mine;
      // (a question of yours that got no answer stays with its note here)
      const asked = m ? mine.turns.slice(m.turns.length).filter((x) => !said.turns.some((y) => y.q === x.q && y.on === x.on)) : [];
      const note = { ...restOf(rest), ...only(looks, (f) => LOOKS.includes(f)), ...said };
      if (asked.length) Object.assign(note, { turns: [...said.turns, ...asked], unfinished: mine.unfinished });
      if (mine.queue) note.queue = mine.queue; if (mine.took) note.took = mine.took;
      const now1 = print(said);
      n[their.id] = [now1, now1 === q1 ? (p1 === q1 ? Math.max(s1, t1) : s1) : now1 === p1 ? t1 : Math.max(s1, t1) + 1, rest === their ? p2 : q2, Math.max(t2, s2)];
      if (i >= 0) {
        notes[i] = note;
        continue;
      }
      const next = notes.findIndex((x) => (x.createdAt || 0) > (note.createdAt || 0));
      notes.splice(next < 0 ? notes.length : next, 0, note);
    }
    for (const id of Object.keys(n)) if (g[id] > 0) delete n[id];

    const next = { ...old, ...got, ...(newer ? {} : tidy(old)), notes };
    const side = got.sideConvId && (newer || !old.sideConvId) ? got : old; // (the side chat: all of it from one)
    for (const f of ["sideConvId", "sideProject", "sideSlot"]) f in side ? (next[f] = side[f]) : delete next[f];
    delete next.by;
    // deleted there: in a chat it goes to this computer's Recently deleted, so nothing is lost to sync
    const left = new Set(notes.map((x) => x.id));
    const trash = [...(web ? [] : deleted.map((x) => ({ ...x, deletedAt: g[x.id] }))), ...bin].filter((x, i, all) => !left.has(x.id) && all.findIndex((y) => y.id === x.id) === i).slice(0, 300);
    if (trash.length) next.trash = trash;
    else delete next.trash;

    const now = { n, g, r: sigOf(r) };
    const same = (a, b) => stable(syncable(a, web)) === stable(syncable(b, web));
    if (!notes.length && !next.trash && !next.sideConvId) return { rec: cur ? null : undefined, st: now };
    if (cur && !deleted.length && same(next, cur) && stable(next.trash) === stable(cur.trash)) return { st: now };
    // (one step newer than both, no more: an older Margin takes the newest copy whole, and may have
    // changed something since. A tab that shows a deleted note goes by the time: see take in page.js)
    next.updated = r.got && !deleted.length && same(next, got) ? r.u : Math.max(r.u, old.updated || 0, deleted.length ? Date.now() : 0) + 1;
    return { rec: next, st: now };
  }

  // Bring in what changed on another computer.
  async function takeIn() {
    if (!(await syncOn())) return;
    const known = (await local.get("syncState")).syncState || {};
    const news = [...readRemote(await SYNC.get(null)).values()].filter((r) => r.ok && (known[r.id] || {}).r !== sigOf(r));
    if (!news.length) return;
    for (const r of news) if (!r.gone) r.got = await unpack(r.data).catch(() => null);
    // (an item with only what was deleted doesn't say which chat it belongs to)
    if (news.some((r) => !r.k)) {
      const keys = new Map(Object.keys(await local.get(null)).filter(isNoteKey).map((k) => [idOf(k), k]));
      for (const r of news) r.k = r.k || keys.get(r.id);
    }
    // (read, put together and written in one go, so nothing you do meanwhile is overwritten)
    const { syncState = {}, ...mine } = await local.get(["syncState", ...news.map((r) => r.k).filter(Boolean)]);
    const set = {};
    const drop = [];
    for (const r of news) {
      const was = syncState[r.id];
      if (!r.gone && !(r.got && Array.isArray(r.got.notes))) {
        syncState[r.id] = { n: {}, g: {}, ...was, r: sigOf(r) }; // (it can't be read: the next push makes it right)
        continue;
      }
      const { rec, st } = merge(r.k && mine[r.k], r, was);
      syncState[r.id] = { ...st, g: fewMarks(st.g), ...(r.m && r.got ? { t: hash(stable(r.got)) } : {}) };
      if (rec) set[r.k] = rec;
      else if (rec === null) drop.push(r.k);
    }
    if (drop.length) await local.remove(drop);
    await local.set({ ...set, syncState });
  }

  // Send this computer's chats, newest first, as far as the space goes.
  async function sendOut() {
    if (!(await syncOn())) return;
    await takeIn(); // never overwrite what another computer sent
    const [mine, all] = await Promise.all([local.get(null), SYNC.get(null)]);
    const remote = readRemote(all);
    const known = mine.syncState || {};
    const state = { ...known };
    const set = {};
    const keep = new Set();
    const stay = (r) => { for (let i = 0; i < r.c; i++) keep.add(i ? `${r.id}_${i}` : r.id); };
    let used = 0;
    let items = 0;
    let marks = 0;
    let again = false;
    // What came in this very moment, or isn't all here yet (it gets a day), isn't touched.
    const wait = new Set();
    for (const r of remote.values()) {
      const { r: seen, w = Date.now() } = known[r.id] || {};
      if (r.ok ? seen === sigOf(r) : Date.now() - w > DAY) continue;
      if (r.ok) again = true;
      else state[r.id] = { n: {}, g: {}, ...known[r.id], w };
      wait.add(r.id);
      stay(r);
      used += r.data.length;
      items += r.c;
    }

    const chats = Object.entries(mine)
      .filter(([k, v]) => isNoteKey(k) && cleanNotes(v).length)
      .map(([k, v]) => ({ k, id: idOf(k), v, u: v.updated || 0 }))
      .sort((a, b) => b.u - a.u);
    const others = new Map(Object.keys(state).map((id) => [id, null])); // the chats without anything to send
    let syncedNotes = 0;
    let totalNotes = 0;
    let full = false;
    for (const c of chats) {
      const web = isWeb(c.k);
      const count = cleanNotes(c.v).filter((n) => n.turns.some((t) => t.a)).length;
      totalNotes += count;
      const r = remote.get(c.id);
      const later = wait.has(c.id) || cleanNotes(c.v).some(onItsWay); // (an answer is on its way: it goes out once that's here)
      if (count || later) others.delete(c.id);
      else if (others.has(c.id)) others.set(c.id, c.v);
      if (!later && (!count || full)) continue;
      const g = fewMarks(marksOf(known[c.id], c.v));
      const n = timesOf(known[c.id], c.v, web);
      if (later) {
        syncedNotes += count;
        if (r) stay(r);
        if (!wait.has(c.id)) state[c.id] = { ...known[c.id], n, g };
        continue;
      }
      const body = syncable(c.v, web);
      body.when = Object.fromEntries(Object.entries(n).map(([id, [, t1, , t2]]) => [id, [t1, t2]]));
      if (some(g)) body.gone = g;
      const text = stable(body); // (the same notes give the same text, on every computer)
      const t = hash(text);
      const there = !!r && r.m && (known[c.id] || {}).t === t && known[c.id].r === sigOf(r);
      const data = there ? r.data : await pack(text);
      const first = PIECE - c.k.length; // (the page's address is in the same item)
      if (first < 500) continue;
      const pieces = [data.slice(0, first), ...(data.slice(first).match(new RegExp(`.{1,${PIECE}}`, "g")) || [])];
      const size = data.length + pieces.length * 60 + c.k.length;
      if (used + size > BUDGET || items + pieces.length > MAX_ITEMS) {
        full = true; // keep the order honest: newest first, no gaps
        continue;
      }
      used += size;
      items += pieces.length;
      syncedNotes += count;
      stay({ id: c.id, c: pieces.length });
      const u = there ? r.u : Math.max(c.u, r ? r.u + 1 : 0);
      state[c.id] = { n, g, r: sigOf({ u, m: 1, data }), t };
      if (there) continue;
      set[c.id] = { k: c.k, u, m: 1, c: pieces.length, d: pieces[0] };
      for (let i = 1; i < pieces.length; i++) set[`${c.id}_${i}`] = pieces[i];
    }
    // the others: only what was deleted there, for as long as another computer may still have it
    const empty = [];
    for (const [id, rec] of others) {
      if (wait.has(id)) continue;
      const g = fewMarks(marksOf(state[id], rec));
      if (some(g)) empty.push({ id, g, u: Math.max(...Object.values(g).map(Math.abs)) });
      else delete state[id];
    }
    for (const { id, g, u } of empty.sort((a, b) => b.u - a.u)) {
      state[id] = { n: {}, g, r: sigOf({ u, m: 1, data: "", gone: g }) };
      marks += stable(byTime(g)).length + 40;
      if (marks > 6000 || items >= MAX_ITEMS) continue;
      items++;
      keep.add(id);
      const r = remote.get(id);
      if (!(r && r.gone && r.u === u && stable(r.gone) === stable(g))) set[id] = { u, m: 1, g: byTime(g) };
    }
    const drop = Object.keys(all).filter((k) => /^n[0-9a-z]+(_\d+)?$/.test(k) && !keep.has(k));
    if (stable(state) !== stable(known)) await local.set({ syncState: state }); // (before it goes out: what's sent from here is known here)
    let error = null;
    try {
      if (drop.length) await SYNC.remove(drop); // first, to make room
      if (some(set)) await SYNC.set(set);
    } catch (e) {
      error = String((e && e.message) || e);
    }
    await local.set({ syncInfo: { at: Date.now(), syncedNotes, totalNotes, usedKB: Math.round(used / 1024), full, error } });
    if (again) soonPush();
  }
  // One at a time: each reads what's stored, works it out and writes it back.
  let turn = Promise.resolve();
  const alone = (fn) => () => (turn = turn.then(fn, fn));
  const pull = alone(takeIn);
  const push = alone(sendOut);

  // ======================= backup folder =======================
  // The folder's handle lives in this extension's IndexedDB (Settings puts it there).
  const DB = "margin-vault";
  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore("kv");
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction("kv", mode);
        const req = fn(tx.objectStore("kv"));
        tx.oncomplete = () => res(req && req.result);
        tx.onerror = () => rej(tx.error);
      };
    });
  }
  const getFolder = () => idb("readonly", (s) => s.get("folder")).catch(() => null);

  const fileName = (s) =>
    String(s || "")
      .replace(/[\u0000-\u001f\\/:*?"<>|#\[\]]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[.\s]+|[.\s]+$/g, "")
      .slice(0, 60) || "Untitled";
  const plain = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const noteTitle = (n) => plain(n.title) || plain(n.turns[0] && n.turns[0].q) || "Untitled note";
  const dateStr = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // Every note with what it needs for the files: its chat, subject and level. The subject is the
  // note's folder, as on your notes page (src/folders.js): your renames and moves included, one
  // name whatever the case. Newest chats first, each chat's notes in order.
  function gather(all) {
    const items = globalThis.MarginFolders.gather(all, all.folders, { unanswered: true });
    items.sort((a, b) => b.chat.updated - a.chat.updated || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) || a.i - b.i);
    return items.map((it) => ({ n: it.note, chat: it.chat, subject: it.folder, level: ["focus", "review", "got"].includes(it.note.level) ? it.note.level : "" }));
  }

  function noteMd(it, depth, withSubject) {
    const { n, chat } = it;
    const h = "#".repeat(depth);
    const md = [`${h} ${noteTitle(n)}`, ""];
    const kind = chat.pdf ? `PDF${n.page ? `, page ${n.page}` : ""}` : chat.site === "web" ? "web page" : SITE_LABEL[chat.site];
    const where = [withSubject && it.subject, chat.title, kind].filter(Boolean).join(" · ");
    md.push(`_${where}${/^https?:/.test(chat.url || "") ? ` · [open](${chat.url})` : ""}_`, "");
    if (n.quote) md.push(`> ${String(n.quote).trim().replace(/\n/g, "\n> ")}`, "");
    n.turns.forEach((t, i) => {
      if (t.on) md.push(...globalThis.MarginMd.aboutMd(t.on));
      if (i || n.title) md.push(`**${i ? "Then:" : "Q:"}** ${plain(t.q)}`, "");
      md.push(t.a ? globalThis.MarginMd.signed(t.a).trim() : "_(no answer yet)_", "");
    });
    return md;
  }
  const OTHER = "Other notes";

  // Every file the folder should hold right now: { "path/name.md": text }
  function buildFiles(all, levelNames) {
    const items = gather(all);
    const L = (id) => plain((levelNames[id] || {}).name) || LEVELS.find((x) => x.id === id).name;
    const files = {};
    const subjectOf = (it) => it.subject || OTHER;
    const bySubject = new Map();
    for (const it of items) {
      const s = subjectOf(it);
      if (!bySubject.has(s)) bySubject.set(s, []);
      bySubject.get(s).push(it);
    }
    const subjects = [...bySubject.keys()].sort((a, b) => (a === OTHER) - (b === OTHER) || a.localeCompare(b));

    // the session notes Margin made for your study sessions (src/session-notes.js): one file each
    const sessionFiles = {};
    if (globalThis.MarginSessions && globalThis.MarginSessionNotes) {
      const taken = new Set();
      for (const s of globalThis.MarginSessions.clean(all.sessions).list) {
        if (!s.summary || !s.summary.text) continue;
        let name = `${fileName(s.name)} (${dateStr(s.startedAt || s.summary.at)})`;
        while (taken.has(name.toLowerCase())) name += " 2";
        taken.add(name.toLowerCase());
        sessionFiles[`Session notes/${name}.md`] = globalThis.MarginSessionNotes.markdown(s, s.summary, dateStr(s.startedAt || s.summary.at));
      }
    }

    files["About this folder.md"] = [
      "# Your Margin notes",
      "",
      `Margin keeps this folder up to date by itself: every note you make, as plain text. Last updated ${dateStr(Date.now())}.`,
      "",
      "## What's here",
      "",
      `- **1 ${L("focus")}.md** — what you marked red: where you're stuck. Paste it into your AI and work through it.`,
      `- **2 ${L("review")}.md** — amber: worth another look.`,
      `- **3 ${L("got")}.md** — green: what you've got. Turn it into flashcards before an exam.`,
      "- **Subjects/** — every note again, one file per subject.",
      ...(Object.keys(sessionFiles).length ? ["- **Session notes/** — the notes Margin made for your study sessions: the key ideas, each topic, and what you got stuck on."] : []),
      "",
      "## How to use it",
      "",
      "- Drag a file into Claude or ChatGPT and say: *\"Quiz me on this\"* or *\"Make flashcards from these notes\"*.",
      "- Put the folder in iCloud Drive, OneDrive or Google Drive and your notes are on your phone too.",
      "",
      "Margin rewrites these files when your notes change, so edit a copy if you want to keep your own changes. It only ever touches files it made. Turn it off in Margin's Settings.",
      "",
    ].join("\n");

    const levelFile = (id, i, intro) => {
      const list = items.filter((it) => it.level === id);
      if (!list.length) return;
      const md = [`# ${L(id)}`, "", `_${list.length} note${list.length === 1 ? "" : "s"} · updated ${dateStr(Date.now())}_`, ""];
      if (intro) md.push(intro, "");
      for (const s of subjects) {
        const these = list.filter((it) => subjectOf(it) === s);
        if (!these.length) continue;
        md.push("---", "", `## ${s}`, "");
        for (const it of these) md.push(...noteMd(it, 3, false));
      }
      files[`${i} ${fileName(L(id))}.md`] = md.join("\n");
    };
    levelFile(
      "focus",
      1,
      "> **For your AI:** these are the notes I'm stuck on. For each one, explain it again more simply, give me a small example, then ask me one question to check I've got it. One at a time."
    );
    levelFile("review", 2);
    levelFile("got", 3, "> **For your AI:** make flashcards from these notes: one clear question per card, a short answer on the back.");

    const order = { focus: 0, review: 1, "": 2, got: 3 };
    const head = { focus: L("focus"), review: L("review"), "": "Not sorted yet", got: L("got") };
    const used = new Set();
    for (const s of subjects) {
      const list = bySubject.get(s).slice().sort((a, b) => order[a.level] - order[b.level]);
      const md = [`# ${s}`, "", `_${list.length} note${list.length === 1 ? "" : "s"} · updated ${dateStr(Date.now())}_`, ""];
      if (s === OTHER) md.push("Notes from before Margin sorted by subject. New notes get a subject by themselves.", "");
      let lvl = null;
      for (const it of list) {
        if (it.level !== lvl) md.push("---", "", `## ${head[(lvl = it.level)]}`, "");
        md.push(...noteMd(it, 3, false));
      }
      let name = fileName(s);
      while (used.has(name.toLowerCase())) name += " 2";
      used.add(name.toLowerCase());
      files[`Subjects/${name}.md`] = md.join("\n");
    }
    Object.assign(files, sessionFiles);
    return { files, subjects: subjects.filter((s) => s !== OTHER) };
  }

  async function dirOf(root, path, create) {
    let d = root;
    for (const part of path.split("/").slice(0, -1)) d = await d.getDirectoryHandle(part, { create });
    return d;
  }
  async function writeFile(root, path, text) {
    const d = await dirOf(root, path, true);
    const f = await d.getFileHandle(path.split("/").pop(), { create: true });
    const w = await f.createWritable();
    await w.write(text);
    await w.close();
  }
  async function exists(root, path) {
    try {
      const d = await dirOf(root, path, false);
      await d.getFileHandle(path.split("/").pop());
      return true;
    } catch {
      return false;
    }
  }
  async function removeFile(root, path) {
    try {
      const d = await dirOf(root, path, false);
      await d.removeEntry(path.split("/").pop());
    } catch {}
  }
  const setBadge = (on) => {
    try {
      chrome.action.setBadgeText({ text: on ? "!" : "" });
      if (on) chrome.action.setBadgeBackgroundColor({ color: "#c96442" });
      chrome.action.setTitle({ title: on ? "Margin: click Resume backup in Settings" : "Margin" });
    } catch {}
  };

  // The subjects your notes have (your folders, as you named them), for the next answers to reuse
  // (works with or without a backup folder)
  async function noteSubjects(all) {
    const count = new Map();
    for (const it of gather(all)) if (it.subject) count.set(it.subject, (count.get(it.subject) || 0) + 1);
    const list = [...count.keys()].sort((a, b) => count.get(b) - count.get(a)).slice(0, 40);
    if (stable(list) !== stable(all.subjects || [])) await local.set({ subjects: list });
  }

  async function backup() {
    const all = await local.get(null);
    await noteSubjects(all).catch(() => {});
    const folder = await getFolder();
    const st = all.backup || {};
    if (!folder) {
      if (st.on) await local.set({ backup: { on: false } });
      return setBadge(false);
    }
    let perm = "denied";
    try {
      perm = await folder.queryPermission({ mode: "readwrite" });
    } catch {}
    if (perm !== "granted") {
      await local.set({ backup: { ...st, on: true, name: folder.name, paused: true } });
      return setBadge(true);
    }
    const { files } = buildFiles(all, all.levels || {});
    const prev = st.files || {};
    const next = {};
    let wrote = 0;
    let error = null;
    try {
      for (const [path, text] of Object.entries(files)) {
        // the date line changes daily; compare without it so files aren't rewritten for nothing
        const sig = hash(text.replace(/(updated|Last updated) \d{1,2} \w+ \d{4}/g, ""));
        next[path] = sig;
        if (prev[path] === sig && (await exists(folder, path))) continue;
        await writeFile(folder, path, text);
        wrote++;
      }
      for (const path of Object.keys(prev)) if (!(path in next)) await removeFile(folder, path);
    } catch (e) {
      error = String((e && e.message) || e);
    }
    const count = gather(all).length;
    await local.set({ backup: { on: true, name: folder.name, paused: false, files: error ? { ...prev, ...next } : next, at: Date.now(), wrote, notes: count, error } });
    setBadge(false);
  }

  const runPush = serial(push);
  const runPull = serial(pull);
  const runBackup = serial(backup);
  const soonPush = debounce(runPush, 4000);
  const soonPull = debounce(runPull, 1500);
  const soonBackup = debounce(runBackup, 3000);

  chrome.storage.onChanged.addListener((ch, area) => {
    const keys = Object.keys(ch);
    if (area === "sync") {
      if (keys.some((k) => /^n[0-9a-z]+(_\d+)?$/.test(k))) soonPull();
      return;
    }
    if (area !== "local") return;
    if (keys.some(isNoteKey)) {
      soonPush();
      soonBackup();
    }
    if (ch.levels || ch.folders || ch.sessions) soonBackup();
    if (ch.syncOn && ch.syncOn.newValue !== false) runPush();
  });
  // Settings asks: "back up now" (after picking a folder or resuming), "sync now"
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg && msg.type === "margin-backup-now") {
      runBackup().then(() => reply(true));
      return true;
    }
    if (msg && msg.type === "margin-sync-now") {
      runPush().then(() => reply(true));
      return true;
    }
  });
  // on start: catch up with other computers first, then share what's new here
  runPush().then(runBackup);

  // for tests
  self.__marginVault = { buildFiles, gather, push, pull, backup, pack: (v) => pack(JSON.stringify(v)), unpack };
})();
