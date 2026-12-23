// Sort my notes into … (IDEAS step 10, part 4). On your notes page you type your courses
// ("Thermodynamics, Microeconomics, Dynamics"); one request to the AI you use most puts each note
// in one of them, or in none; you see where everything would go before anything changes, then
// Keep or Undo. What you keep is written with the two changes folders already have (folders.js),
// so no note is ever rewritten: a folder whose notes all go to one of your names is renamed to it
// (new notes on its subject follow), and any other note that goes somewhere new is moved by
// itself. Shared by the background (asks the AI, writes what you keep) and the notes page (the
// preview). Load folders.js first.
(() => {
  if (globalThis.MarginSort) return;
  const BUDGET = 20000; // characters of notes in one request at most (more go in the next one)
  const MAX = 20; // names to sort into, at most
  const plain = (s, n = 60) =>
    String(s == null ? "" : s)
      .replace(/[\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, n);
  const low = (s) => plain(s).toLowerCase();
  const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S{0,40}$/, "")}…` : s);
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const cmp = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { sensitivity: "base" });
  const F = () => globalThis.MarginFolders;
  const refOf = (it) => F().noteRef(it.key, it.id);
  const titleOf = (n) => plain(n.title, 200) || plain(n.turns && n.turns[0] && n.turns[0].q, 200) || plain(n.quote, 200) || "Untitled note";

  // What you typed, as folder names: split at commas (or semicolons, new lines), each once, as you
  // spelled it (all in small letters: as the folder you have is spelled)
  function courses(typed, have = []) {
    const known = new Map(have.filter(Boolean).map((n) => [low(n), n]));
    const out = [];
    for (const part of String(typed || "").split(/[,;\n]+/)) {
      const name = plain(part.replace(/^[\s"'“”‘’•*-]+|[\s"'“”‘’.]+$/g, ""));
      if (!name || /^none$/i.test(name) || out.some((x) => low(x) === low(name))) continue;
      out.push(known.has(low(name)) && name === name.toLowerCase() ? known.get(low(name)) : name);
      if (out.length === MAX) break;
    }
    return out;
  }

  // Your notes as lines for the AI. Notes from one chat, in one folder, on one topic go on one
  // line (they're about the same thing), so hundreds of notes fit in a request or two.
  // [{ refs: ["<key>#<id>"], text }], folder by folder
  function groups(items) {
    const map = new Map();
    for (const it of items) {
      const k = [it.key, it.chat.url, low(it.folder), low(it.topic)].join("\u0001");
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    }
    return [...map.values()]
      .sort((a, b) => (a[0].folder === "") - (b[0].folder === "") || cmp(a[0].folder, b[0].folder) || cmp(a[0].topic, b[0].topic) || cmp(a[0].chat.title, b[0].chat.title))
      .map((list) => {
        const it = list[0];
        const titles = list
          .slice(0, 3)
          .map((x) => `"${clip(titleOf(x.note), 80)}"`)
          .join("; ");
        const bits = [list.length > 1 ? `${list.length} notes: ${titles}${list.length > 3 ? ` and ${list.length - 3} more` : ""}` : titles];
        const q = plain(it.note.turns && it.note.turns[0] && it.note.turns[0].q, 300);
        if (list.length === 1 && q && q !== titleOf(it.note)) bits.push(`asked: "${clip(q, 90)}"`);
        const where = clip(plain(it.chat.title, 200), 60);
        bits.push(it.chat.site === "web" ? `from a web page, "${where}"` : `from the chat "${where}"`);
        if (it.topic) bits.push(`topic: ${it.topic}`);
        bits.push(`now in: ${it.folder || "no folder"}`);
        return { refs: list.map(refOf), text: bits.join(" · ") };
      });
  }
  // The lines in requests of at most `budget` characters each
  function chunks(lines, budget = BUDGET) {
    const out = [];
    let cur = [];
    let size = 0;
    for (const g of lines) {
      if (cur.length && size + g.text.length + 8 > budget) {
        out.push(cur);
        cur = [];
        size = 0;
      }
      cur.push(g);
      size += g.text.length + 8;
    }
    if (cur.length) out.push(cur);
    return out;
  }

  // The request: your names, how to answer, then the lines, numbered from 1
  function prompt(names, lines) {
    return [
      `Sort my study notes into these folders: ${names.join(", ")}.`,
      "",
      "Each numbered line below is a note I made while studying with an AI (or a few notes from one chat on one topic): its title, where it's from, its topic, and the folder it's in now. Put each line in the one folder it belongs to, with the folder's name exactly as written above. If a line fits none of them, write none.",
      "",
      "Answer with only a list, one line for each number and nothing else, like this:",
      `- 1: ${names[0]}`,
      "- 2: none",
      "",
      "My notes:",
      ...lines.map((g, i) => `${i + 1}. ${g.text}`),
    ].join("\n");
  }

  // The AI's answer: Map(line number → one of your names, "" = none of them). Read wherever it is
  // (a list, lines run together, numbers in bold), the names whatever their case.
  function parse(answer, names, count) {
    const out = new Map();
    const text = String(answer || "");
    const put = (n, name) => {
      if (!(n >= 1 && n <= count) || out.has(n)) return;
      out.set(n, names.find((x) => x.toLowerCase() === String(name).toLowerCase()) || "");
    };
    const alts = [...names].sort((a, b) => b.length - a.length).map(escRe);
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])(\\d{1,4})[*_\\s\\\\]*[:.)\\]=–—>→-]+[*_\\s"'“”]*(${[...alts, "none", "neither", "no folder", "nothing", "other"].join("|")})(?![\\p{L}\\p{N}])`, "giu");
    for (const m of text.matchAll(re)) put(Number(m[1]), m[2]);
    // (a line that says more, like 3. "Entropy" → Thermodynamics: the one name on it)
    for (const line of text.split("\n")) {
      const m = line.match(/^[\s*_>#-]*(\d{1,4})(?!\d)(.*)$/u);
      if (!m || out.has(Number(m[1]))) continue;
      const hit = names.filter((x) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escRe(x)}(?![\\p{L}\\p{N}])`, "iu").test(m[2]));
      if (hit.length === 1) put(Number(m[1]), hit[0]);
    }
    return out;
  }
  // How many notes the answered lines hold (to show how far the AI has got)
  const covered = (lines, got) => [...got.keys()].reduce((a, n) => a + ((lines[n - 1] && lines[n - 1].refs.length) || 0), 0);

  // What Keep writes, from where the AI put each note (picks: { "<key>#<id>": name, "" = none):
  // { courses, renames: [[from, to]], moves: [[key, id, to]] }. A folder whose notes all go to one
  // of your names is renamed to it, so new notes on its subject go there too (but never a folder
  // already called like one of your names: that name stays a folder of its own); any other note
  // that goes somewhere new is moved by itself. A note in none of them stays where it is.
  function plan(all, f0, names, picks) {
    const f = F().clean(f0);
    const items = F().gather(all, f);
    const pickOf = (it) => {
      const p = picks && picks[refOf(it)];
      return typeof p === "string" ? names.find((x) => low(x) === low(p)) || "" : "";
    };
    const mine = new Set(names.map(low));
    const byFolder = new Map();
    for (const it of items) {
      if (!byFolder.has(it.folder)) byFolder.set(it.folder, []);
      byFolder.get(it.folder).push(it);
    }
    const p = { courses: [...names], renames: [], moves: [] };
    for (const [folder, list] of byFolder) {
      const to = list.map(pickOf);
      if (folder && !mine.has(low(folder)) && to.every((t) => t && t === to[0])) {
        p.renames.push([folder, to[0]]);
        continue;
      }
      list.forEach((it, i) => to[i] && low(to[i]) !== low(folder) && p.moves.push([it.key, it.id, to[i]]));
    }
    // so it comes out exactly as planned (an old rename of one of your names, say): any note
    // that isn't where it should be is moved there by itself
    const want = new Map(items.map((it) => [refOf(it), pickOf(it) || it.folder]));
    for (const it of F().gather(all, apply(f, p))) {
      const w = want.get(refOf(it));
      if (w && low(w) !== low(it.folder)) p.moves.push([it.key, it.id, w]);
    }
    return p;
  }
  // Your folders with a sort kept: each of your names a folder of its own (spelled as you typed
  // it, and no longer sent on by an old rename), then the renames, then the moves
  function apply(f0, p) {
    const Fo = F();
    let f = Fo.clean(f0);
    const str = (x) => typeof x === "string";
    for (const c of (p && Array.isArray(p.courses) ? p.courses : []).slice(0, MAX)) if (str(c) && plain(c)) f.names[low(c)] = plain(c);
    for (const r of (p && Array.isArray(p.renames) ? p.renames : []).slice(0, 2000)) if (Array.isArray(r) && str(r[0]) && str(r[1])) f = Fo.rename(f, r[0], r[1]);
    for (const m of (p && Array.isArray(p.moves) ? p.moves : []).slice(0, 10000)) if (Array.isArray(m) && str(m[0]) && str(m[1]) && str(m[2])) f = Fo.move(f, m[0], m[1], m[2]);
    return Fo.clean(f);
  }

  // Where everything went, for the preview: each of your names with its notes, how many were in it
  // already, and from which folders the rest come; then the folders that stay as they are.
  // { names: [{ name, count, already, from: [[folder, n]], moved: [{ it, from }] }], stay: [[folder, n]], moved, total }
  function result(before, after, names) {
    const was = new Map(before.map((it) => [refOf(it), it.folder]));
    const out = names.map((name) => ({ name, count: 0, already: 0, from: new Map(), moved: [] }));
    const byLow = new Map(out.map((x) => [low(x.name), x]));
    const stay = new Map();
    let moved = 0;
    for (const it of after) {
      const from = was.has(refOf(it)) ? was.get(refOf(it)) : it.folder;
      const into = byLow.get(low(it.folder));
      if (!into) {
        stay.set(it.folder, (stay.get(it.folder) || 0) + 1);
        continue;
      }
      into.count++;
      if (low(from) === low(it.folder)) into.already++;
      else {
        moved++;
        into.from.set(from, (into.from.get(from) || 0) + 1);
        into.moved.push({ it, from });
      }
    }
    const most = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] === "") - (b[0] === "") || cmp(a[0], b[0]));
    return { names: out.map((x) => ({ ...x, from: most(x.from) })), stay: most(stay), moved, total: after.length };
  }

  globalThis.MarginSort = { BUDGET, MAX, courses, groups, chunks, prompt, parse, covered, plan, apply, result };
})();
