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
  //   "n<id>"   = { k: local key, u: updated, c: pieces, d: first piece }
  //   "n<id>_1" = second piece, ...
  // Newest chats first, up to BUDGET. The rest stay on this computer and say so in Settings.
  const SYNC = chrome.storage.sync;
  const BUDGET = 92 * 1024; // of the browser's 100 KB
  const MAX_ITEMS = 480; // of 512
  const PIECE = 7000; // of 8 KB per item
  const idOf = (k) => "n" + hash(k);
  const syncOn = async () => (await local.get("syncOn").catch(() => ({}))).syncOn !== false;

  const b64 = (buf) => {
    let s = "";
    const a = new Uint8Array(buf);
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function pack(obj) {
    const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return b64(await new Response(stream).arrayBuffer());
  }
  async function unpack(s) {
    const stream = new Blob([unb64(s)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return JSON.parse(await new Response(stream).text());
  }
  // What goes to sync: the chat's notes (not the Recently deleted bin; that stays on each computer)
  const syncable = (v) => {
    const { trash, by, ...rest } = v;
    return { ...rest, notes: cleanNotes(v).map(({ busy, error, firstPrompt, unfinished, reqId, ...n }) => n) }; // (an answer on its way: here only)
  };
  const packCache = new Map(); // local key -> { sig, data }

  // Remote chats, put back together from their pieces
  function readRemote(all) {
    const chats = new Map();
    for (const [key, v] of Object.entries(all)) {
      if (!/^n[0-9a-z]+$/.test(key) || !v || typeof v !== "object" || typeof v.k !== "string" || !isNoteKey(v.k)) continue;
      const parts = [v.d];
      let ok = typeof v.d === "string";
      for (let i = 1; ok && i < (v.c || 1); i++) {
        const p = all[`${key}_${i}`];
        if (typeof p === "string") parts.push(p);
        else ok = false;
      }
      chats.set(key, { id: key, k: v.k, u: v.u || 0, c: v.c || 1, ok, data: parts.join("") });
    }
    return chats;
  }

  // You deleted the last note of a page here: its record goes, and the browser's sync still has it
  // until the next push. Without this list, that would bring it back, as on a new computer.
  const forget = (gone) =>
    (forgetting = forgetting.then(async () => {
      const { syncGone } = await local.get("syncGone");
      const all = Object.entries({ ...syncGone, ...gone }).sort((a, b) => b[1] - a[1]);
      await local.set({ syncGone: Object.fromEntries(all.slice(0, 300)) });
    }).catch(() => {}));
  let forgetting = Promise.resolve();

  // Bring in chats that changed on another computer. A note that's gone there moves to this
  // computer's Recently deleted, so nothing is ever lost to sync.
  async function pull() {
    if (!(await syncOn())) return;
    const all = await SYNC.get(null);
    const remote = readRemote(all);
    const keys = [...remote.values()].map((r) => r.k);
    if (!keys.length) return;
    await forgetting;
    const { syncGone, ...mine } = await local.get([...keys, "syncGone"]);
    const out = {};
    for (const r of remote.values()) {
      if (!r.ok) continue;
      const cur = mine[r.k];
      if (cur ? (cur.updated || 0) >= r.u : (syncGone || {})[r.id] >= r.u) continue;
      let got;
      try {
        got = await unpack(r.data);
      } catch {
        continue;
      }
      if (!got || !Array.isArray(got.notes)) continue;
      const next = { ...got, updated: r.u };
      if (cur && /^margin:/.test(r.k)) {
        const here = new Set(got.notes.map((n) => n.id));
        const gone = cleanNotes(cur).filter((n) => !here.has(n.id)).map((n) => ({ ...n, deletedAt: Date.now() }));
        const trash = [...gone, ...(Array.isArray(cur.trash) ? cur.trash : [])].filter((n) => n && n.id && !here.has(n.id));
        if (trash.length) next.trash = trash.slice(0, 30);
        if (cur.sideConvId && !next.sideConvId) next.sideConvId = cur.sideConvId;
      }
      out[r.k] = next;
      packCache.set(r.k, { sig: stable(syncable(next)), data: r.data });
    }
    if (Object.keys(out).length) await local.set(out);
  }

  // Send this computer's chats, newest first, as far as the space goes.
  async function push() {
    if (!(await syncOn())) return;
    await pull(); // never overwrite something newer from another computer
    const [mine, all] = await Promise.all([local.get(null), SYNC.get(null)]);
    const remote = readRemote(all);
    const chats = Object.entries(mine)
      .filter(([k, v]) => isNoteKey(k) && cleanNotes(v).length)
      .map(([k, v]) => ({ k, v, u: v.updated || 0 }))
      .sort((a, b) => b.u - a.u);
    const set = {};
    const keep = new Set();
    let used = 0;
    let items = 0;
    let syncedNotes = 0;
    let totalNotes = 0;
    let full = false;
    for (const c of chats) {
      const n = cleanNotes(c.v).length;
      totalNotes += n;
      if (full) continue;
      const body = syncable(c.v);
      const sig = stable(body);
      let pc = packCache.get(c.k);
      if (!pc || pc.sig !== sig) packCache.set(c.k, (pc = { sig, data: await pack(body) }));
      const id = idOf(c.k);
      const pieces = pc.data.match(new RegExp(`.{1,${PIECE}}`, "g")) || [""];
      const size = pc.data.length + pieces.length * 40 + c.k.length;
      if (used + size > BUDGET || items + pieces.length > MAX_ITEMS) {
        full = true; // keep the order honest: newest first, no gaps
        continue;
      }
      used += size;
      items += pieces.length;
      syncedNotes += n;
      keep.add(id);
      pieces.forEach((_, i) => keep.add(i ? `${id}_${i}` : id));
      const r = remote.get(id);
      if (r && r.ok && r.u === c.u && r.data === pc.data) continue; // already there
      set[id] = { k: c.k, u: c.u, c: pieces.length, d: pieces[0] };
      for (let i = 1; i < pieces.length; i++) set[`${id}_${i}`] = pieces[i];
    }
    const drop = Object.keys(all).filter((k) => /^n[0-9a-z]+(_\d+)?$/.test(k) && !keep.has(k));
    let error = null;
    try {
      if (drop.length) await SYNC.remove(drop); // first, to make room
      if (Object.keys(set).length) await SYNC.set(set);
    } catch (e) {
      error = String((e && e.message) || e);
    }
    await local.set({ syncInfo: { at: Date.now(), syncedNotes, totalNotes, usedKB: Math.round(used / 1024), full, error } });
  }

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
    const where = [withSubject && it.subject, chat.title, chat.site === "web" ? "web page" : SITE_LABEL[chat.site]].filter(Boolean).join(" · ");
    md.push(`_${where}${chat.url ? ` · [open](${chat.url})` : ""}_`, "");
    if (n.quote) md.push(`> ${String(n.quote).trim().replace(/\n/g, "\n> ")}`, "");
    n.turns.forEach((t, i) => {
      if (i || n.title) md.push(`**${i ? "Then:" : "Q:"}** ${plain(t.q)}`, "");
      md.push(String(t.a || "_(no answer yet)_").trim(), "");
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
    const gone = keys.filter((k) => isNoteKey(k) && ch[k].oldValue && !ch[k].newValue);
    if (gone.length) forget(Object.fromEntries(gone.map((k) => [idOf(k), ch[k].oldValue.updated || 0])));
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
  self.__marginVault = { buildFiles, gather, push, pull, backup, pack, unpack };
})();
