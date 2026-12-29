// A chat's notes as they're stored, and as they are on the page. (When they're saved, and what another
// tab or computer did to them meanwhile: content.js.)
window.MarginStored = {
  create({ site, LEVEL_IDS, codeIn, queue, CUT_OFF, STILL_WANTED, alive, sleep }) {
    // the colours notes had before levels (v0.17 and older) that mean the same thing
    const OLD_COLOR_LEVEL = { "#c2413b": "focus", "#b5832a": "review", "#2f7d6d": "got" };

    const storageKey = (k) => `margin:${site.name}:${k}`;
    // A note as it's stored → as it is here. Each is read by itself: an odd one (a newer Margin's, or
    // something went wrong with it) is shown as well as it can be, and never keeps the others off the
    // page. What was odd about it stays stored as it was, until you change it here (forStore).
    const oddIn = new WeakMap(); // note → { field: [what's stored, what it was read as] }
    const things = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === "object") : []);
    function readNote(raw) {
      const n = { ...raw };
      if (!n.state) n.state = n.collapsed ? "folded" : "open";
      if (!n.level && OLD_COLOR_LEVEL[n.color]) n.level = OLD_COLOR_LEVEL[n.color];
      for (const k of ["color", "collapsed", "kept", ...PASSING]) delete n[k];
      const was = { ...n };
      if (!["open", "folded", "min"].includes(n.state)) n.state = "open";
      if (!["dock", "free", "pin"].includes(n.mode)) n.mode = "dock";
      if (n.level && !LEVEL_IDS.includes(n.level)) delete n.level;
      if (n.near && !Array.isArray(n.near)) delete n.near;
      if (n.mode === "free" && !n.off) n.mode = "dock";
      if (n.mode === "pin" && !n.scr) n.mode = "dock";
      if (typeof n.quote !== "string") n.quote = String(n.lineText || "");
      if (typeof n.lineText !== "string") n.lineText = codeIn(n.quote) ?? n.quote;
      const plain = (t) => typeof t.q === "string" && typeof t.a === "string";
      if (!Array.isArray(n.turns) || !n.turns.length || !n.turns.every((t) => t && plain(t)))
        n.turns = things(n.turns).map((t) => (plain(t) ? t : { ...t, q: typeof t.q === "string" ? t.q : "?", a: typeof t.a === "string" ? t.a : "" }));
      if (!n.turns.length) n.turns = [{ q: "?", a: "" }];
      for (const t of n.turns) if (t.on !== undefined && typeof t.on !== "string") delete t.on;
      if (n.tests && things(n.tests).length !== n.tests.length) n.tests = things(n.tests);
      queue.tidy(n);
      const odd = Object.keys({ ...was, ...n }).filter((k) => was[k] !== n[k]);
      if (odd.length) oddIn.set(n, Object.fromEntries(odd.map((k) => [k, [was[k], stable(n[k])]])));
      const says = missing(n);
      if (says) n.error = says;
      return n;
    }
    const missing = (n) => (!n.turns[n.turns.length - 1].a ? "This answer was interrupted. Try again." : n.unfinished ? CUT_OFF : null);
    const forStore = (note) => {
      const { busy, error, firstPrompt, ...n } = note;
      const odd = oddIn.get(note) || {};
      for (const [k, [raw, read]] of Object.entries(odd)) {
        if (stable(n[k]) !== read) delete odd[k]; // (you changed it)
        else if (raw === undefined) delete n[k];
        else n[k] = raw;
      }
      return n;
    };
    // Recently deleted: ✕ moves a note here for 30 days, so a slip is never final. (All you delete at
    // once must fit: Undo brings every one of them back.)
    const TRASH_DAYS = 30;
    const TRASH_MAX = 300;
    const keepTrash = (t) => t.filter((n) => Date.now() - (n.deletedAt || 0) < TRASH_DAYS * 864e5).slice(0, TRASH_MAX);
    // A chat as it's stored → its notes, Recently deleted, and what can't be shown (odd: it stays as it is)
    const fromStore = (rec) => {
      const notes = new Map();
      const odd = [];
      for (const raw of Object.values((rec && rec.notes) || [])) raw && raw.id && !notes.has(raw.id) ? notes.set(raw.id, readNote(raw)) : odd.push(raw);
      for (const n of notes.values()) if (Date.now() - (n.unfinished || 0) < STILL_WANTED) Object.assign(n, { busy: true, error: null });
      return { notes: [...notes.values()], odd, trash: keepTrash(things(rec && rec.trash).filter((n) => n.id)).map(readNote) };
    };
    // What's stored of a chat (undefined: nothing). Reading can fail for a moment, so it's tried a few
    // times. Then whoever asked has to know (it throws): it must never look like a chat without notes.
    async function read(k) {
      for (const wait of [150, 500, 1500, 0]) {
        try {
          return (await chrome.storage.local.get(storageKey(k)))[storageKey(k)];
        } catch (e) {
          if (!wait || !alive()) throw e;
          await sleep(wait);
        }
      }
    }
    async function load(k) {
      const rec = await read(k);
      return { sideConvId: null, ...rec, ...fromStore(rec) };
    }
    const LOOKS = ["state", "mode", "off", "scr", "stood", "w", "h", "expanded"]; // how a note looks is up to each tab
    const PASSING = ["busy", "error", "firstPrompt"]; // (never stored)
    const said = (n) => stable(Object.fromEntries(Object.entries(n).filter(([k]) => !LOOKS.includes(k) && !PASSING.includes(k))));
    // JSON with sorted keys: chrome.storage hands objects back with their keys sorted
    const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

    return {
      storageKey, read, load, fromStore, forStore, readNote, oddIn, missing, keepTrash, TRASH_MAX, LOOKS, said,
    };
  },
};
