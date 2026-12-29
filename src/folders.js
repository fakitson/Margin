// Folders (IDEAS step 10, part 3): a folder is a subject. Every note already gets one from the
// AI ("Subject: Thermodynamics"); an older note without one takes its chat's most common subject.
// You have the final say, and no note is ever rewritten for it: your renames (renaming a folder
// to another's name puts the two together) and the notes you moved by hand are kept apart, in
// "folders" ({ names, moved }), and laid over the notes wherever folders show: your notes page,
// the backup folder, and the subjects offered to the AI for new notes. A session belongs in a
// folder too: the one you picked, else the one its name points to, else the one most of its notes
// are in. Shared by the background (the only writer of "folders"), the notes page and the backup.
(() => {
  if (globalThis.MarginFolders) return;
  const NOTE_KEY = /^margin(?::(claude|chatgpt|gemini):|-web:)(.+)$/;
  const MAX_MOVED = 5000;
  const plain = (s, n = 60) =>
    String(s == null ? "" : s)
      .replace(/[\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, n);
  const low = (s) => plain(s).toLowerCase();
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const noteRef = (key, id) => `${key}#${id}`;
  const refOk = (k) => typeof k === "string" && k.length <= 1300 && NOTE_KEY.test(k.slice(0, k.lastIndexOf("#"))) && k.lastIndexOf("#") < k.length - 1;

  function clean(f) {
    const x = f && typeof f === "object" ? f : {};
    const names = {};
    const moved = {};
    for (const [k, v] of Object.entries(x.names && typeof x.names === "object" ? x.names : {})) if (low(k) && plain(v)) names[low(k)] = plain(v);
    for (const [k, v] of Object.entries(x.moved && typeof x.moved === "object" ? x.moved : {}).slice(-MAX_MOVED)) if (refOk(k) && plain(v)) moved[k] = plain(v);
    return { names, moved };
  }
  // A subject as its folder is called now, after your renames (a rename of a rename follows through)
  function named(f, subject) {
    let s = plain(subject);
    for (let i = 0; i < 8 && s && own(f.names, low(s)) && f.names[low(s)] !== s; i++) s = f.names[low(s)];
    return s;
  }
  const hostOf = (url) => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "Website";
    }
  };
  const answered = (n) => n.turns.some((t) => t && typeof t.a === "string" && t.a.trim());

  // Every note in your storage with the folder it's in, newest first:
  // [{ key, id, i, note, chat: { key, site, title, url, updated }, folder, home, moved, topic, at }]
  // (home = the folder it goes in by itself; moved = you put it in another one; chat: one object for
  // each chat or page, so counting them is counting these)
  // (folder "" = not sorted yet). Notes still waiting for their first answer only with { unanswered: true }.
  function gather(all, f0, opts = {}) {
    const f = clean(f0 !== undefined ? f0 : all && all.folders);
    const items = [];
    for (const [key, v] of Object.entries(all || {})) {
      const m = key.match(NOTE_KEY);
      if (!m || !v || !Array.isArray(v.notes)) continue;
      const notes = v.notes.filter((n) => n && typeof n.id === "string" && n.id && Array.isArray(n.turns) && n.turns.length && (opts.unanswered || answered(n)));
      if (!notes.length) continue;
      const site = m[1] || "web";
      const url = typeof v.url === "string" ? v.url : "";
      // a website can tell its pages apart by "?…" alone (src/place.js): each is a chat of its own
      const pages = new Map();
      for (const n of notes) {
        const at = (site === "web" && typeof n.at === "string" && n.at) || "";
        pages.has(at) ? pages.get(at).push(n) : pages.set(at, [n]);
      }
      for (const [at, those] of pages) {
        // a note without a subject of its own (older ones) takes the one most used in its chat
        const count = new Map();
        for (const n of those) if (low(n.subject)) count.set(low(n.subject), (count.get(low(n.subject)) || 0) + 1);
        const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
        const main = top ? plain(those.find((n) => low(n.subject) === top[0]).subject) : "";
        const title = plain((pages.size > 1 && those.at(-1).pageTitle) || v.chatTitle || v.title, 200) || (site === "web" ? hostOf(url) : "Untitled chat");
        const chat = { key, site, title, url: url && url + at, updated: v.updated || 0, ...(v.pdf ? { pdf: true } : {}) };
        for (const n of those) {
          const moved = f.moved[noteRef(key, n.id)];
          const home = named(f, plain(n.subject) || main); // (where it goes by itself)
          items.push({ key, id: n.id, i: notes.indexOf(n), note: n, chat, folder: moved ? named(f, moved) : home, home, moved: !!moved, topic: plain(n.topic), at: n.createdAt || chat.updated || 0 });
        }
      }
    }
    items.sort((a, b) => b.at - a.at);
    // one folder whatever the case ("statistics" and "Statistics"): the name you chose, else the
    // spelling most of its notes have (the newest note's on a tie); a note you moved doesn't change it
    const chosen = new Set([...Object.values(f.names), ...Object.values(f.moved)]);
    const tally = new Map(); // lower case -> Map(spelling -> { n, first })
    const add = (s, i) => {
      if (!s) return;
      if (!tally.has(low(s))) tally.set(low(s), new Map());
      const m = tally.get(low(s));
      if (!m.has(s)) m.set(s, { n: 0, first: i });
      m.get(s).n++;
    };
    items.forEach((it, i) => {
      add(it.home, i);
      if (it.moved) add(it.folder, i);
    });
    const spelled = new Map();
    for (const [k, m] of tally) spelled.set(k, [...m.entries()].sort((a, b) => chosen.has(b[0]) - chosen.has(a[0]) || b[1].n - a[1].n || a[1].first - b[1].first)[0][0]);
    for (const it of items) {
      if (it.folder) it.folder = spelled.get(low(it.folder));
      if (it.home) it.home = spelled.get(low(it.home));
    }
    return items;
  }
  // The folders, A to Z ("" = not sorted yet, last): [{ name, count, chats, sites, newest }]
  function list(items) {
    const map = new Map();
    for (const it of items) {
      if (!map.has(it.folder)) map.set(it.folder, { name: it.folder, count: 0, chats: new Set(), sites: new Set(), newest: 0 });
      const e = map.get(it.folder);
      e.count++;
      e.chats.add(it.chat);
      e.sites.add(it.chat.site);
      e.newest = Math.max(e.newest, it.at);
    }
    return [...map.values()]
      .map((e) => ({ ...e, chats: e.chats.size, sites: [...e.sites] }))
      .sort((a, b) => (a.name === "") - (b.name === "") || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }
  // Notes on the same topic together, topics in the order of their newest note (no topic: last).
  // [{ topic, items }]; one group with topic "" when there aren't two topics to tell apart.
  function byTopic(items) {
    const map = new Map();
    for (const it of items) {
      const k = low(it.topic);
      if (!map.has(k)) map.set(k, { topic: it.topic, items: [] });
      map.get(k).items.push(it);
    }
    if ([...map.keys()].filter(Boolean).length < 2) return items.length ? [{ topic: "", items }] : [];
    return [...map.entries()].sort((a, b) => (a[0] === "") - (b[0] === "")).map(([, g]) => g);
  }

  // A session's name pointing to a folder: "Thermo Chapter 5" → Thermodynamics, "Micro problem
  // set" → Microeconomics, "Stats revision" → Statistics (words of 4 letters or more, the same start)
  const words = (s) => fold(plain(s, 200)).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
  const prefix = (a, b) => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  };
  function nameMatch(name, folderNames) {
    const ws = words(name);
    let best = null;
    for (const fl of folderNames) {
      if (!fl) continue;
      for (const g of words(fl))
        for (const w of ws) {
          const p = prefix(w, g);
          if (p >= 4 && p >= 0.8 * Math.min(w.length, g.length) && (!best || p > best.p)) best = { name: fl, p };
        }
    }
    return best ? best.name : "";
  }
  // Each session's folder: Map(id → { name, picked }) ("" = none yet). The one you picked; else the
  // one its name points to; else the one most of its notes are in; else the AI's pick.
  function sessionFolders(sessions, items, f0) {
    const f = clean(f0);
    const folders = list(items)
      .filter((x) => x.name)
      .map((x) => x.name);
    const byLow = new Map(folders.map((n) => [low(n), n]));
    const at = new Map(items.map((it) => [noteRef(it.key, it.id), it.folder]));
    const out = new Map();
    for (const s of sessions || []) {
      if (!s || typeof s.id !== "string") continue;
      if (plain(s.folder)) {
        const want = named(f, s.folder);
        out.set(s.id, { name: byLow.get(low(want)) || want, picked: true });
        continue;
      }
      const byName = nameMatch(s.name, folders);
      if (byName) {
        out.set(s.id, { name: byName, picked: false });
        continue;
      }
      const count = new Map();
      for (const n of s.notes || []) {
        const fl = n && at.get(noteRef(n.key, n.id));
        if (fl) count.set(fl, (count.get(fl) || 0) + 1);
      }
      const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
      // (none of its notes has a subject: the one the AI picked with its session notes)
      const ai = !top && s.summary && plain(s.summary.subject) ? named(f, s.summary.subject) : "";
      out.set(s.id, { name: top ? top[0] : ai ? byLow.get(low(ai)) || ai : "", picked: false });
    }
    return out;
  }
  const sessionFolder = (s, items, f0) => (s && sessionFolders([s], items, f0).get(s.id)) || { name: "", picked: false };

  // Rename a folder (to another folder's name: the two become one). Nothing in your notes changes.
  function rename(f0, from, to) {
    const f = clean(f0);
    const a = plain(from);
    const b = plain(to);
    if (!a || !b) return f;
    for (const k of Object.keys(f.names)) if (low(f.names[k]) === low(a)) f.names[k] = b;
    for (const k of Object.keys(f.moved)) if (low(f.moved[k]) === low(a)) f.moved[k] = b;
    f.names[low(a)] = b;
    return f;
  }
  // Move one note to a folder by hand (to "" puts it back where it goes by itself)
  function move(f0, key, id, to) {
    const f = clean(f0);
    const k = noteRef(key, id);
    if (typeof id !== "string" || !id || !refOk(k)) return f;
    delete f.moved[k];
    if (plain(to)) f.moved[k] = plain(to);
    return clean(f); // (the newest moves are kept if there are ever too many)
  }
  // Notes with every word you typed (in the title, the line, a question, an answer, the folder or topic)
  function search(items, q) {
    const ws = fold(q).split(/\s+/).filter(Boolean);
    if (!ws.length) return [];
    return items.filter((it) => {
      const n = it.note;
      const text = fold([n.title, n.quote, it.folder, it.topic, it.chat.title, ...n.turns.flatMap((t) => [t && t.on, t && t.q, t && t.a])].join(" \n "));
      return ws.every((w) => text.includes(w));
    });
  }
  globalThis.MarginFolders = { NOTE_KEY, clean, named, gather, list, byTopic, nameMatch, sessionFolders, sessionFolder, rename, move, search, noteRef };
})();
