// Sessions (IDEAS step 10): a study session is what you say it is ("Studying Thermo Chapter 5").
// While one is on, every new note, in any chat on Claude, ChatGPT or Gemini and on websites, goes
// into it, until you end it or it closes by itself after 2 hours without a new note (ending at
// its last note). Nothing is moved: a session only lists its notes ({ key, id }), which stay in
// their chats. Kept on this device (chrome.storage.local "sessions"); the background worker is
// the only writer, so tabs never overwrite each other. Shared by the background, the chats
// (content.js), the toolbar popup and the notes page.
(() => {
  if (globalThis.MarginSessions) return;
  const IDLE = 2 * 3600e3; // no new note for this long: the session closes by itself
  const MAX = 300; // sessions kept, oldest dropped first
  const MAX_NOTES = 500; // notes listed in one session
  const SITES = ["claude", "chatgpt", "gemini", "web"];
  const str = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
  const time = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
  const keyOk = (k) => typeof k === "string" && /^margin(-web)?:/.test(k) && k.length <= 1200;
  const ENGINES = ["claude", "chatgpt", "gemini"];
  // Its session notes (step 10 part 2, src/session-notes.js): { text, at, engine, count (notes they
  // cover), subject (the AI's pick), cut (it stopped part way) }; making: when they were asked for,
  // while they're being written; error: why they couldn't be made.
  function cleanSummary(x) {
    if (!x || typeof x !== "object") return null;
    const out = {};
    if (typeof x.text === "string" && x.text.trim()) out.text = x.text.trim().slice(0, 60000);
    if (time(x.at)) out.at = x.at;
    if (ENGINES.includes(x.engine)) out.engine = x.engine;
    if (Number.isInteger(x.count) && x.count > 0) out.count = Math.min(x.count, MAX_NOTES);
    if (str(x.subject, 60)) out.subject = str(x.subject, 60);
    if (x.cut === true && out.text) out.cut = true;
    if (time(x.making)) out.making = x.making;
    if (typeof x.error === "string" && str(x.error, 300)) out.error = str(x.error, 300);
    return out.text || out.making || out.error ? out : null;
  }
  function cleanNote(n) {
    if (!n || typeof n.id !== "string" || !n.id || !keyOk(n.key)) return null;
    return { id: n.id.slice(0, 40), key: n.key, site: SITES.includes(n.site) ? n.site : "web", at: time(n.at) };
  }
  function cleanSession(s) {
    if (!s || typeof s.id !== "string" || !s.id) return null;
    const notes = [];
    for (const n of Array.isArray(s.notes) ? s.notes : []) {
      const c = cleanNote(n);
      if (c && !notes.some((x) => x.id === c.id && x.key === c.key)) notes.push(c);
    }
    const out = {
      id: s.id.slice(0, 40),
      name: str(s.name, 80) || "Study session",
      startedAt: time(s.startedAt),
      lastNoteAt: time(s.lastNoteAt) || null,
      resumedAt: time(s.resumedAt) || null,
      endedAt: time(s.endedAt) || null,
      notes: notes.slice(-MAX_NOTES),
    };
    if (typeof s.folder === "string" && str(s.folder, 60)) out.folder = str(s.folder, 60); // (step 10 part 3)
    const sum = cleanSummary(s.summary);
    if (sum) out.summary = sum;
    return out;
  }
  function clean(v) {
    const x = v && typeof v === "object" ? v : {};
    const list = [];
    for (const s of Array.isArray(x.list) ? x.list : []) {
      const c = cleanSession(s);
      if (c && !list.some((y) => y.id === c.id)) list.push(c);
    }
    const kept = list.slice(-MAX);
    const on = kept.find((s) => s.id === x.active && !s.endedAt);
    return { active: on ? on.id : null, list: kept };
  }
  const find = (v, id) => v.list.find((s) => s.id === id) || null;
  // the last sign of life: the newest note, or when it started (or was picked up again)
  const lastAt = (s) => Math.max(s.lastNoteAt || 0, s.resumedAt || 0, s.startedAt || 0);
  const closesAt = (s) => lastAt(s) + IDLE;
  const expired = (s, now = Date.now()) => now >= closesAt(s);
  // It ends: kept with its notes, or (nothing in it) simply dropped.
  function finish(v, s, at) {
    if (v.active === s.id) v.active = null;
    if (!s.notes.length) v.list = v.list.filter((x) => x !== s);
    else s.endedAt = Math.max(at, s.startedAt);
  }
  // The session that's on now, or null (none, or it has run out of time).
  function current(v0, now = Date.now()) {
    const v = clean(v0);
    const s = v.active && find(v, v.active);
    return s && !expired(s, now) ? s : null;
  }
  // One that ran out of time ends at its last note.
  function settle(v0, now = Date.now()) {
    const v = clean(v0);
    const s = v.active && find(v, v.active);
    if (s && expired(s, now)) finish(v, s, lastAt(s));
    return v;
  }
  const newId = (now) => `s${Math.floor(now).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  // Start one (the one that was on ends now).
  function start(v0, name, now = Date.now(), id = newId(now)) {
    const v = settle(v0, now);
    const on = v.active && find(v, v.active);
    if (on) finish(v, on, now);
    const s = cleanSession({ id, name, startedAt: now, notes: [] });
    v.list = [...v.list.filter((x) => x.id !== s.id), s].slice(-MAX);
    v.active = s.id;
    return v;
  }
  function end(v0, now = Date.now()) {
    const v = settle(v0, now);
    const on = v.active && find(v, v.active);
    if (on) finish(v, on, now);
    return v;
  }
  // Pick an ended session up again (the one that was on ends now): new notes go into it.
  function resume(v0, id, now = Date.now()) {
    const v = settle(v0, now);
    const s = find(v, id);
    if (!s || v.active === id) return v;
    const on = v.active && find(v, v.active);
    if (on) finish(v, on, now);
    s.endedAt = null;
    s.resumedAt = now;
    v.active = s.id;
    return v;
  }
  // A note into a session: a new note into the one that's on (sid "active", or its id while it's
  // still on); a note brought back from Recently deleted into its own session, on or not.
  function addNote(v0, sid, note, now = Date.now(), fresh = true) {
    const v = settle(v0, now);
    const n = cleanNote({ ...(note || {}), at: (note && note.at) || now });
    let s = null;
    if (fresh) {
      s = v.active ? find(v, v.active) : null;
      if (s && sid && sid !== "active" && sid !== s.id) s = null;
    } else s = sid ? find(v, sid) : null;
    if (!s || !n) return { v, session: null };
    if (!s.notes.some((x) => x.id === n.id && x.key === n.key)) s.notes.push(n);
    s.notes = s.notes.slice(-MAX_NOTES);
    if (fresh) s.lastNoteAt = Math.max(s.lastNoteAt || 0, now);
    return { v, session: s };
  }
  // A note deleted (or moved to Recently deleted): out of every session.
  function removeNote(v0, key, id) {
    const v = clean(v0);
    for (const s of v.list) s.notes = s.notes.filter((x) => !(x.id === id && x.key === key));
    return v;
  }
  function rename(v0, id, name) {
    const v = clean(v0);
    const s = find(v, id);
    if (s && str(name, 80)) s.name = str(name, 80);
    return v;
  }
  // The folder a session belongs in, when you pick one ("" lets Margin guess it again)
  function setFolder(v0, id, folder) {
    const v = clean(v0);
    const s = find(v, id);
    if (s && str(folder, 60)) s.folder = str(folder, 60);
    else if (s) delete s.folder;
    return v;
  }
  // Its session notes: patch merges into them (a field set to undefined goes; null clears them all).
  function setSummary(v0, id, patch) {
    const v = clean(v0);
    const s = find(v, id);
    if (!s) return v;
    const next = patch === null ? null : cleanSummary({ ...(s.summary || {}), ...patch });
    if (next) s.summary = next;
    else delete s.summary;
    return v;
  }
  // Session notes still "being written" when the background part starts again were lost with it
  // (it stopped: the browser closed, or Margin was updated): they can be asked for again.
  function stopMaking(v0, why) {
    const v = clean(v0);
    for (const s of v.list) {
      if (!s.summary || !s.summary.making) continue;
      const next = cleanSummary({ ...s.summary, making: undefined, error: s.summary.text ? undefined : why });
      if (next) s.summary = next;
      else delete s.summary;
    }
    return v;
  }
  // Forget a session (its notes stay in their chats).
  function forget(v0, id) {
    const v = clean(v0);
    v.list = v.list.filter((s) => s.id !== id);
    if (v.active === id) v.active = null;
    return v;
  }
  // What the notes list and the menu show: the session that's on, in a few words.
  function info(v0, now = Date.now()) {
    const s = current(v0, now);
    if (!s) return null;
    return { id: s.id, name: s.name, count: s.notes.length, chats: new Set(s.notes.map((n) => n.key)).size, closesAt: closesAt(s) };
  }
  // "Today, 14:05", "Yesterday, 09:30", "Mon 3 Dec, 21:10": when a session started, in your words
  function when(t, now = Date.now()) {
    if (!t) return "";
    const d = new Date(t);
    const hm = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    const day = (x) => new Date(x).toDateString();
    if (day(t) === day(now)) return `Today, ${hm}`;
    if (day(t) === day(now - 864e5)) return `Yesterday, ${hm}`;
    const sameYear = d.getFullYear() === new Date(now).getFullYear();
    return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })}, ${hm}`;
  }
  globalThis.MarginSessions = { IDLE, MAX, MAX_NOTES, clean, cleanSummary, current, settle, start, end, resume, addNote, removeNote, rename, setFolder, setSummary, stopMaking, forget, info, lastAt, closesAt, expired, when };
})();
