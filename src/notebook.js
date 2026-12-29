// Your notes page (IDEAS step 10): every note from every chat on every AI (and websites), in
// folders by subject (src/folders.js), and your study sessions (src/sessions.js). Opened from
// Margin's menu ("Your notes"), from "All notes" in a chat's notes list (on that chat's folder)
// and from "See all" (on a session). The address names what's shown: #folder=<name>,
// #session=<id> or #chat=<storage key>. Nothing here rewrites a note: notes stay in their chats,
// a session only lists them, and a folder is their subject with your renames and moves laid over
// (both written by the background worker, the only writer).
const S = globalThis.MarginSessions;
const F = globalThis.MarginFolders;
const SN = globalThis.MarginSessionNotes;
const SO = globalThis.MarginSort;
const { esc, line, md, dir, composing, dress, signed } = globalThis.MarginMd;
dress(document);
const { said, mode } = globalThis.MarginStudy;
const $ = (id) => document.getElementById(id);
const AI = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
const UNSORTED = "Not sorted";
const PAGE = 40; // notes shown at first in a long folder or search (the rest one tap away)

let study = false; // Study mode is on (Settings): sessions to start, study sheets, findings and key ideas show too
let all = {}; // what's stored that this page shows: every chat's and page's notes, "sessions", "folders"
let sessions = S.clean(null);
let items = []; // every answered note with its folder, newest first (F.gather)
let byRef = new Map(); // "<key>#<id>" -> its item
let folders = []; // [{ name, count, chats }], A to Z, "" (not sorted) last
let sessFolder = new Map(); // session id -> { name, picked }
let want = null; // what you asked to see: { kind: "folder", name } | { kind: "session", id } | { kind: "chat", key }
let query = "";
let renaming = false;
let pages = 1; // pages of notes shown in the folder or search you're on
let allSessions = false; // every session in the list, not only the newest
let lastHtml = "";
let lastNav = "";
const opened = new Set(); // notes you read in full (Read more), by ref
const openedMore = new Set(); // notes whose follow-up questions you opened, by ref
const live = new Map(); // session id -> its session notes so far, while the AI writes them
// "Sort my notes into …": what you typed, and how far the AI has got
let sorting = { typed: "", busy: false, done: 0, total: 0, part: 1, parts: 1, engine: "", error: "" };
let preview = null; // the AI's sort, shown before anything changes: { names, picks, engine, plan }

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Website";
  }
};
const titleOf = (n) => n.title || String((n.turns && n.turns[0] && n.turns[0].q) || n.quote || "Untitled note").replace(/\s+/g, " ").trim();
const isTitle = (n, q) => titleOf(n) === String(q).replace(/\s+/g, " ").trim(); // (then the question isn't shown again under it)
const clock = (t) => (t ? new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "");
function day(t, now = Date.now()) {
  if (!t) return "";
  const d = new Date(t);
  const same = (x) => new Date(x).toDateString();
  if (same(t) === same(now)) return "Today";
  if (same(t) === same(now - 864e5)) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
const label = (name) => name || UNSORTED;
const refOf = (it) => F.noteRef(it.key, it.id);
const aiLabel = (chat) =>
  chat.pdf
    ? `<span class="ai host">${esc(/^https?:/.test(chat.url) ? `PDF · ${hostOf(chat.url)}` : "PDF")}</span>`
    : chat.site === "web"
      ? `<span class="ai host">${esc(hostOf(chat.url))}</span>`
      : `<span class="ai">${esc(AI[chat.site])}</span>`;
const opens = (chat) => /^https?:\/\//.test(chat.url) || (chat.pdf && /^file:/.test(chat.url));
const where = (chat) => (chat.pdf ? "PDF" : chat.site === "web" ? "page" : "chat");
// Where notes are from: "" for one chat (its AI is named beside it), else "2 chats, a web page and a PDF"
function placesOf(chats) {
  const [pdfs, pages] = [chats.filter((c) => c.pdf).length, chats.filter((c) => c.site === "web" && !c.pdf).length];
  const rest = chats.length - pages - pdfs;
  if (rest < 2 && !pages && !pdfs) return "";
  const says = [rest && (rest === 1 ? "a chat" : `${rest} chats`), pages && (pages === 1 ? "a web page" : `${pages} web pages`), pdfs && (pdfs === 1 ? "a PDF" : `${pdfs} PDFs`)].filter(Boolean);
  return [says.slice(0, -1).join(", "), says.at(-1)].filter(Boolean).join(" and ");
}
const aisOf = (sites) => [...new Set(sites.map((site) => AI[site]).filter(Boolean))].join(", ");
const view = () => S.settle(sessions); // (one that ran out of time shows as ended; the background ends it for real)
const newestFirst = (v) => [...v.list].sort((a, b) => b.startedAt - a.startedAt);
const byName = (a, b) => (a.name === "") - (b.name === "") || a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

// An answer rendered once (maths typeset), then reused while the page updates
// (levels: headings as sections, for session notes)
const rendered = new Map();
function mdc(s, levels) {
  const k = levels ? `\u0001${s}` : s;
  let h = rendered.get(k);
  if (h === undefined) {
    h = md(s, { levels });
    rendered.set(k, h);
    if (rendered.size > 2000) rendered.delete(rendered.keys().next().value);
  }
  return h;
}

// ---------- where you are ----------
function fromHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.has("sort")) return { kind: "sort" };
  if (p.get("session")) return { kind: "session", id: p.get("session") };
  if (p.has("folder")) return { kind: "folder", name: p.get("folder") };
  if (p.get("chat")) return { kind: "chat", key: p.get("chat") };
  return null;
}
const hashOf = (w) => (w.kind === "session" ? `#session=${w.id}` : w.kind === "folder" ? `#folder=${encodeURIComponent(w.name)}` : w.kind === "sort" ? "#sort" : location.pathname);
const findFolder = (name) => folders.find((f) => f.name === name) || folders.find((f) => f.name.toLowerCase() === String(name).toLowerCase());
// What to show: what you asked for, while it's there; else the session that's on; else the folder of your newest note.
function resolve(v) {
  if (query) return { kind: "search" };
  const w = want;
  if (w && w.kind === "sort") return w;
  if (w && w.kind === "session" && v.list.some((s) => s.id === w.id)) return w;
  if (w && w.kind === "folder" && findFolder(w.name)) return { kind: "folder", name: findFolder(w.name).name };
  if (w && w.kind === "chat") {
    const count = new Map();
    for (const it of items) if (it.key === w.key) count.set(it.folder, (count.get(it.folder) || 0) + 1);
    const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) return { kind: "folder", name: top[0] };
  }
  if (v.active) return { kind: "session", id: v.active };
  if (items.length) return { kind: "folder", name: items[0].folder };
  const last = newestFirst(v)[0];
  return last ? { kind: "session", id: last.id } : { kind: "none" };
}
function go(w) {
  if (renaming) return;
  closeMenu();
  if (query) {
    query = "";
    $("q").value = "";
  }
  want = w;
  pages = 1;
  if (location.hash !== hashOf(w)) history.pushState(null, "", hashOf(w));
  render();
  scrollTo(0, 0);
}

// ---------- the list on the left: folders, then sessions ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (tag === "button") e.type = "button";
  return e;
}
function renderNav(v, cur) {
  const list = newestFirst(v);
  const few = allSessions ? list : list.slice(0, 6);
  $("newForm").hidden = !!v.active;
  $("sortGo").hidden = $("saveAll").hidden = !items.length;
  $("sortGo").setAttribute("aria-current", String(cur.kind === "sort"));
  const sig = JSON.stringify([cur, folders.map((f) => [f.name, f.count]), v.active, few.map((s) => [s.id, s.name, s.notes.length, s.startedAt]), list.length]);
  if (sig === lastNav) return; // (unchanged: keep the list, and your place in it)
  lastNav = sig;
  const nav = $("folders");
  nav.textContent = "";
  if (!folders.length) nav.append(el("div", "s-none", "None yet."));
  for (const f of folders) {
    const b = el("button", f.name ? "f-item" : "f-item unsorted");
    b.dataset.folder = f.name;
    b.append(el("span", "", label(f.name)), el("span", "n", f.count ? String(f.count) : ""));
    b.setAttribute("aria-current", String(cur.kind === "folder" && cur.name === f.name));
    b.onclick = () => go({ kind: "folder", name: f.name });
    nav.append(b);
  }
  const box = $("list");
  box.textContent = "";
  if (!list.length) box.append(el("div", "s-none", "None yet."));
  for (const s of few) {
    const b = el("button", "s-item");
    b.dataset.id = s.id;
    b.setAttribute("aria-current", String(cur.kind === "session" && cur.id === s.id));
    const name = el("div", "s-name");
    if (v.active === s.id) name.append(Object.assign(el("i", "dot"), { title: "On now" }));
    name.append(el("span", "", s.name));
    b.append(name, el("div", "s-meta", `${S.when(s.startedAt)} · ${plural(s.notes.length, "note")}`));
    b.onclick = () => go({ kind: "session", id: s.id });
    box.append(b);
  }
  if (list.length > few.length) {
    const more = el("button", "s-all", `Show all ${list.length}`);
    more.onclick = () => {
      allSessions = true;
      lastNav = "";
      render();
    };
    box.append(more);
  }
}

// ---------- a note ----------
// o.from: say which chat it's from (folders and search); o.folder: and which folder (search);
// o.time: the time of day (a session) instead of the day
function noteHtml(it, o = {}) {
  const note = it.note;
  const [first, ...rest] = said(note);
  if (!first) return "";
  const ref = refOf(it);
  const quote = note.quote && note.kind !== "summary" ? `<blockquote class="q"${dir(note.quote)}>${line(note.quote, { max: 400 })}</blockquote>` : "";
  const turn = (t) => `<div class="ask"${dir(t.q)}>${globalThis.MarginMd.aboutHtml(t.on)}${esc(t.q)}</div><div class="a">${mdc(t.a)}</div>`;
  // (a note without a title of its own shows its question as one: not twice)
  const firstTurn = `${isTitle(note, first.q) ? "" : `<div class="ask"${dir(first.q)}>${esc(first.q)}</div>`}<div class="a${opened.has(ref) ? "" : " clamp"}">${mdc(first.a)}</div><button class="rm" type="button" hidden>Read more</button>`;
  const more = rest.length ? `<details class="more"${openedMore.has(ref) ? " open" : ""}><summary>${plural(rest.length, "more question")}</summary>${rest.map(turn).join("")}</details>` : "";
  const from = o.from ? `<div class="from">${aiLabel(it.chat)}<span class="ct">${esc(it.chat.title)}</span>${it.chat.pdf && note.page ? `<span class="in">· page ${+note.page}</span>` : ""}${o.folder ? `<span class="in">· ${esc(label(it.folder))}</span>` : ""}</div>` : "";
  const when = o.time ? clock(o.at || it.at) : day(it.at);
  const show = opens(it.chat) ? `<button class="go" type="button" data-ref="${esc(ref)}">Show in ${where(it.chat)}</button>` : "";
  return `<article class="note" data-ref="${esc(ref)}"><div class="nt"${dir(titleOf(note))}>${note.importance === "key" ? '<span class="star" title="Key idea">★</span>' : ""}<span>${esc(titleOf(note))}</span><time>${esc(when)}</time></div>${from}${quote}${firstTurn}${more}<div class="na">${show}<button class="mv" type="button" data-ref="${esc(ref)}" title="Put this note in another folder">Move to…</button></div></article>`;
}
// Notes shown a page at a time: [html, how many are left]
function paged(list, render) {
  const n = PAGE * pages;
  return [list.slice(0, n).map(render).join(""), Math.max(0, list.length - n)];
}
const moreBtn = (left) => (left ? `<button class="pill soft page-more" id="more" type="button">Show ${left} more</button>` : "");

// ---------- a folder ----------
function folderView(v, name) {
  const these = items.filter((it) => it.folder === name);
  const from = placesOf([...new Set(these.map((it) => it.chat))]);
  const meta = these.length ? [`${plural(these.length, "note")}${from && ` from ${from}`}`, aisOf(these.map((it) => it.chat.site))].filter(Boolean).join(" · ") : "No notes in it yet";
  const sess = name ? newestFirst(v).filter((s) => (sessFolder.get(s.id) || {}).name === name) : [];
  const head = `<div class="kicker">${name ? "Folder" : "Notes without a subject"}</div><h1 id="title">${esc(label(name))}</h1><div class="meta">${esc(meta)}</div>
<div class="acts">${name ? '<button class="pill soft" id="rename" type="button">Rename</button>' : ""}${these.length ? '<button class="pill soft" id="copy" type="button" title="All these notes as Markdown, to paste anywhere">Copy all</button>' : ""}${name && these.length ? '<button class="pill soft" id="sheet" type="button" title="Where you got stuck first, then the key ideas, then the rest, from every chat: one page to print">Study sheet</button><button class="pill soft" id="share" type="button" title="A short summary for your group: the line, your question, the key answer">Share findings</button>' : ""}<span class="said" id="said" role="status"></span></div>${name ? "" : '<p class="hint">Margin couldn\'t tell their subject. <b>Move to…</b> on a note puts it in a folder.</p>'}`;
  const cards = sess.length
    ? `<h3 class="sub">Sessions</h3><div class="cards">${sess
        .map((s) => `<button class="card" type="button" data-session="${esc(s.id)}"><b>${v.active === s.id ? '<i class="dot"></i>' : ""}<span>${esc(s.name)}</span></b><small>${esc(S.when(s.startedAt))} · ${plural(s.notes.length, "note")}${s.summary && s.summary.text ? " · Session notes" : ""}</small></button>`)
        .join("")}</div>`
    : "";
  const groups = F.byTopic(these);
  let left = 0;
  let room = PAGE * pages;
  const body = groups
    .map((g) => {
      const shown = g.items.slice(0, Math.max(0, room));
      room -= shown.length;
      left += g.items.length - shown.length;
      if (!shown.length) return "";
      const h = g.topic || groups.length > 1 ? `<div class="topic-h">${esc(g.topic || "Other")}<span>${g.items.length}</span></div>` : sess.length ? '<h3 class="sub">Notes</h3>' : "";
      return `<section class="topic">${h}${shown.map((it) => noteHtml(it, { from: true })).join("")}</section>`;
    })
    .join("");
  const empty = these.length ? "" : `<div class="empty"><b>Nothing here yet</b>Notes you move here, and new notes on ${esc(name)}, show up here.</div>`;
  return { html: head + cards + body + moreBtn(left) + empty, title: label(name), these };
}

// ---------- a session ----------
// What a session holds: its notes, found in their chats, grouped by chat in the order of each
// chat's first note. Notes deleted since are left out (counted, quietly).
function contents(s) {
  const groups = new Map();
  let missing = 0;
  for (const ref of s.notes) {
    const it = byRef.get(F.noteRef(ref.key, ref.id));
    if (!it) {
      const chat = all[ref.key];
      const there = chat && Array.isArray(chat.notes) && chat.notes.some((n) => n && n.id === ref.id);
      if (!there && Date.now() - ref.at > 60e3) missing++; // (a note made a moment ago may not be saved yet)
      continue;
    }
    if (!groups.has(it.chat)) groups.set(it.chat, { key: ref.key, chat: it.chat, notes: [] });
    groups.get(it.chat).notes.push({ it, at: ref.at || it.at });
  }
  return { groups: [...groups.values()], missing };
}
function sessionView(v, id) {
  const s = v.list.find((x) => x.id === id);
  const on = v.active === s.id;
  const { groups, missing } = contents(s);
  const shown = groups.reduce((a, g) => a + g.notes.length, 0);
  const span = on ? `Started ${S.when(s.startedAt).replace(/^(Today|Yesterday), /, (_, d) => `${d.toLowerCase()} at `)}` : `${S.when(s.startedAt)} – ${clock(s.endedAt)}`;
  const from = placesOf(groups.map((g) => g.chat));
  const meta = [span, `${plural(shown, "note")}${from && ` in ${from}`}`, aisOf(s.notes.map((n) => n.site))].filter(Boolean).join(" · ");
  const sf = sessFolder.get(s.id) || { name: "" };
  const folderBtn = `<button class="pill soft" id="sfolder" type="button" title="${sf.picked ? "The folder you picked" : "Margin's guess, from its name and its notes"}">${sf.name ? `Folder: ${esc(sf.name)}` : "Pick a folder"}</button>`;
  const head = `<div class="kicker">${on ? '<i class="dot"></i>On now' : "Session"}</div><h1 id="title">${esc(s.name)}</h1><div class="meta">${esc(meta)}</div>
<div class="acts">${on ? '<button class="pill soft" id="end" type="button" title="Its notes stay where they are">End session</button>' : '<button class="pill soft" id="resume" type="button" title="New notes go into it again">Continue it</button>'}<button class="pill soft" id="rename" type="button">Rename</button>${folderBtn}${shown ? '<button class="pill soft" id="copy" type="button" title="All these notes as Markdown, to paste anywhere">Copy all</button><button class="pill soft" id="sheet" type="button" title="Where you got stuck first, then the key ideas, then the rest, from every chat: one page to print">Study sheet</button><button class="pill soft" id="share" type="button" title="A short summary for your group: the line, your question, the key answer">Share findings</button>' : ""}<span class="said" id="said" role="status"></span></div>`;
  const card = notesCard(s, SN.notesOf(s, items).length);
  const body = groups.length
    ? (card.full ? '<h3 class="sub">From your chats</h3>' : "") +
      groups
        .map((g) => {
          return `<section class="chat"><div class="chat-h">${aiLabel(g.chat)}<span class="chat-t">${esc(g.chat.title)}</span>${opens(g.chat) ? `<button class="link" type="button" data-key="${esc(g.key)}" data-url="${esc(g.chat.url)}">Open ${where(g.chat)}</button>` : ""}</div>${g.notes.map(({ it, at }) => noteHtml(it, { time: true, at })).join("")}</section>`;
        })
        .join("")
    : `<div class="empty"><b>No notes yet</b>${on ? "Every note you make now, in any chat on Claude, ChatGPT or Gemini, comes here." : "This session has no notes left."}</div>`;
  const foot = `<div class="foot">${missing ? `<span>${plural(missing, "note")} deleted since.</span>` : ""}<button class="forget" id="forget" type="button">Remove this session</button></div>`;
  return { html: head + card.html + body + foot, title: s.name, s, groups, shown };
}

// ---------- a session's session notes (src/session-notes.js) ----------
// Offered once the session has notes; written by the AI you used most in it (arriving as you
// watch); then shown above the notes, with Copy and Make them again. { html, full: notes shown }
const SN_WAIT = 10 * 60e3; // asked for longer ago than this and still not here: it went wrong
const writing = (sum) => !!(sum && sum.making && Date.now() - sum.making < SN_WAIT);
// what has arrived so far, tidied like the finished notes ("Here are your notes:" alone: nothing yet)
const so = (t) => {
  const { text } = SN.parse(t);
  return /^#{1,3}\s/m.test(text) || text.length > 240 ? md(text, { levels: true }) : "";
};
const longDay = (t) => new Date(t || Date.now()).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
function notesCard(s, count) {
  const sum = s.summary || null;
  if (!count && !(sum && sum.text)) return { html: "", full: false };
  const busy = writing(sum);
  const error = sum && !busy ? (sum.making ? "it took too long." : sum.error || "") : "";
  if (!sum || (!sum.text && !busy)) {
    // the offer (after a try that failed: why, and Try again)
    const text = error ? `Couldn't make them: ${error}` : "One page from these notes: the key ideas, each topic in order, and what you got stuck on, explained again.";
    return { html: `<section class="sn offer${error ? " err" : ""}" id="sn" data-id="${esc(s.id)}"><div class="sn-t"><b>Session notes</b><span>${esc(text)}</span></div><button class="pill" id="snMake" type="button">${error ? "Try again" : "Make session notes"}</button></section>`, full: false };
  }
  const name = SN.NAMES[sum.engine] || "";
  const now = busy ? so(live.get(s.id) || "") : "";
  const by = busy ? `${name || "The AI"} is writing them…` : `Written by ${name || "the AI"} · ${S.when(sum.at)}`;
  const fresh = !busy && !error && !sum.cut && sum.count && count > sum.count ? count - sum.count : 0;
  const warn = busy ? "" : error ? `Couldn't make them again: ${error}` : sum.cut ? "They stopped part way. Make them again to get the rest." : fresh ? `${plural(fresh, "new note")} since they were written.` : "";
  const body = now || (sum.text ? mdc(sum.text, true) : '<div class="sn-wait" aria-hidden="true"><i></i><i></i><i></i></div>');
  const acts = busy
    ? ""
    : `<div class="sn-acts"><button class="pill soft" id="snCopy" type="button" title="As Markdown, to paste anywhere">Copy</button><button class="pill soft" id="snMake" type="button" title="Write them again from the notes as they are now">${fresh ? "Update them" : "Make them again"}</button><span class="said" id="snSaid" role="status"></span></div>`;
  return {
    html: `<section class="sn${busy ? " making" : ""}${busy && !now && sum.text ? " old" : ""}" id="sn" data-id="${esc(s.id)}" aria-busy="${busy}"><div class="sn-h"><b>Session notes</b><span class="sn-by">${esc(by)}</span></div>${warn ? `<p class="sn-warn">${esc(warn)}</p>` : ""}<div class="sn-body a">${body}</div>${acts}</section>`,
    full: true,
  };
}
function makeNotes(s) {
  all.sessions = S.setSummary(all.sessions, s.id, { making: Date.now(), engine: SN.engineFor(SN.notesOf(s, items)) || undefined, error: undefined }); // (shown at once; the background writes it)
  live.delete(s.id);
  refresh();
  send({ type: "session-notes", id: s.id }).then((r) => {
    if (r && r.ok) return;
    load();
    toast((r && r.error) || "Couldn't reach Margin. Reload this page and try again.");
  });
}
// the notes as the AI writes them (from the background), into the card at once
chrome.runtime.onMessage.addListener((m) => {
  if (!m || m.type !== "session-notes-text" || typeof m.id !== "string" || typeof m.text !== "string") return;
  live.set(m.id, m.text);
  const card = $("sn");
  const html = so(m.text);
  if (!card || card.dataset.id !== m.id || !card.classList.contains("making") || !html) return;
  card.classList.remove("old");
  card.querySelector(".sn-body").innerHTML = html;
});

// ---------- search ----------
function searchView() {
  const found = F.search(items, query);
  const where = [...new Set(found.map((it) => label(it.folder)))];
  const meta = `with “${query}”${found.length && where.length <= 3 ? ` · in ${where.join(", ")}` : found.length ? ` · in ${where.length} folders` : ""}`;
  const [list, left] = paged(found, (it) => noteHtml(it, { from: true, folder: true }));
  const head = `<div class="kicker">Search</div><h1 id="title">${found.length ? plural(found.length, "note") : "No notes"}</h1><div class="meta">${esc(meta)}</div>`;
  return { html: head + `<section class="topic">${list}</section>` + moreBtn(left), title: `“${query}”` };
}

// ---------- Sort my notes into … (src/sort.js) ----------
// You type your courses; the AI you use most puts each note in one of them (or none); you see
// where everything would go, on this page and in your folders, before anything changes; then
// Keep or Undo. Nothing is written until you Keep it (the background writes it then).
const aiName = () => (sorting.busy && SN.NAMES[sorting.engine]) || SN.NAMES[SN.engineFor(items.map((it) => ({ it })))] || "The AI";
const sortSaid = () => `${aiName()} is sorting your notes…${sorting.done ? ` ${sorting.done} of ${sorting.total}` : ""}${sorting.parts > 1 ? ` (part ${sorting.part} of ${sorting.parts})` : ""}`;
const sortPct = () => (sorting.total ? Math.min(100, Math.round((100 * sorting.done) / sorting.total)) : 0);
function sortView() {
  if (preview) return previewView();
  const n = items.length;
  const head = `<div class="kicker">Folders</div><h1 id="title">Sort my notes</h1><div class="meta">${n ? `Type your courses or subjects. ${esc(aiName())} puts each of your ${plural(n, "note")} in one of them, and you see where everything goes before anything changes.` : "You have no notes to sort yet."}</div>`;
  if (!n) return { html: head, title: "Sort my notes" };
  const busy = sorting.busy;
  const form = `<form class="sort" id="sortForm"><input id="sortIn" type="text" maxlength="600" placeholder="Thermodynamics, Microeconomics, Dynamics" aria-label="The folders to sort your notes into, with commas between them" autocomplete="off" spellcheck="false"${busy ? " disabled" : ""}><button class="pill" id="sortRun" type="submit"${busy ? " disabled" : ""}>${busy ? "Sorting…" : sorting.error ? "Try again" : "Sort"}</button></form>`;
  const below = busy
    ? `<div class="sort-wait" role="status"><div class="bar"><i id="sortBar" style="width:${sortPct()}%"></i></div><span id="sortSaid">${esc(sortSaid())}</span></div>`
    : `<div class="chips" id="chips" aria-live="polite"></div>${sorting.error ? `<p class="sort-err">Couldn't sort them: ${esc(sorting.error)}</p>` : ""}<p class="hint">Notes that fit none of them stay where they are. Your notes themselves never change.</p>`;
  return { html: head + form + below, title: "Sort my notes" };
}
// Where everything would go: each of your names with how many notes and from where, then what stays
function previewView() {
  const res = SO.result(F.gather(all, all.folders), items, preview.names);
  const from = (list) => list.map(([f, k]) => `${label(f)} (${k})`).join(", ");
  const cards = res.names
    .map((x) => {
      const said = x.count ? [x.from.length ? `From ${from(x.from)}` : "", x.already ? `${x.already} already there` : ""].filter(Boolean).join(" · ") : "None of your notes go here.";
      const list = x.moved.slice(0, 60).map(({ it, from: was }) => `<li><span>${esc(titleOf(it.note))}</span><small>from ${esc(label(was))}</small></li>`);
      const more = x.moved.length > 60 ? `<li class="n">and ${x.moved.length - 60} more</li>` : "";
      const see = x.moved.length ? `<details class="srt-more"><summary>See ${x.moved.length === 1 ? "it" : `the ${x.moved.length}`}</summary><ul>${list.join("")}${more}</ul></details>` : "";
      return `<section class="srt"><div class="srt-h"><button class="srt-go" type="button" data-folder="${esc(x.name)}"${x.count ? "" : " disabled"}>${esc(x.name)}</button><span>${plural(x.count, "note")}</span></div><p>${esc(said)}</p>${see}</section>`;
    })
    .join("");
  const stays = res.stay.reduce((a, [, k]) => a + k, 0);
  const stay = stays ? `<section class="srt stay"><div class="srt-h"><b>Stay where they are</b><span>${plural(stays, "note")}</span></div><p>${esc(from(res.stay))}</p></section>` : "";
  const head = `<div class="kicker">Sort my notes</div><h1 id="title">Your notes, sorted</h1><div class="meta">${res.moved ? `${res.moved} of ${plural(res.total, "note")} move.` : "Every note is where it goes already."} Nothing has changed yet: look through it, then Keep it or Undo.</div>`;
  return { html: head + `<div class="sorted">${cards}${stay}</div>`, title: "Your notes, sorted" };
}
function wireSort(typing) {
  for (const b of $("main").querySelectorAll(".srt-go")) b.onclick = () => go({ kind: "folder", name: (findFolder(b.dataset.folder) || { name: b.dataset.folder }).name });
  const input = $("sortIn");
  if (!input) return;
  input.value = sorting.typed;
  const chips = () => {
    sorting.typed = input.value;
    const names = SO.courses(input.value, folders.map((f) => f.name));
    // (changed in place as you type: only a new name pops in)
    const box = $("chips");
    if (box && !names.length) box.textContent = "";
    else if (box) {
      const lead = box.querySelector("span") || box.appendChild(el("span"));
      lead.textContent = names.length === 1 ? "Into one folder:" : `Into ${names.length} folders:`;
      const bs = [...box.querySelectorAll("b")];
      names.forEach((x, i) => (bs[i] ? bs[i].textContent !== x && (bs[i].textContent = x) : box.append(el("b", "", x))));
      for (const b of bs.slice(names.length)) b.remove();
    }
    $("sortRun").disabled = !names.length;
  };
  input.oninput = chips;
  chips();
  $("sortForm").onsubmit = (e) => {
    e.preventDefault();
    startSort();
  };
  if (typing || (!sorting.busy && !sorting.typed)) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }
}
function startSort() {
  const typed = $("sortIn").value;
  if (!SO.courses(typed).length || sorting.busy) return;
  sorting = { typed, busy: true, done: 0, total: items.length, part: 1, parts: 1, engine: "", error: "" };
  render();
  send({ type: "sort-notes", names: typed }).then((r) => {
    sorting.busy = false;
    if (!r || !r.ok) {
      sorting.error = (r && r.error) || "Couldn't reach Margin. Reload this page and try again.";
      return render();
    }
    preview = { names: r.names, picks: r.picks, engine: r.engine, plan: SO.plan(all, all.folders, r.names, r.picks) };
    refresh();
  });
}
// Keep: written by the background; Undo for a few seconds after
function keepSort() {
  if (!preview) return;
  const { plan, names } = preview;
  const before = F.clean(all.folders);
  all.folders = SO.apply(all.folders, plan); // (shown at once; the background writes it)
  preview = null;
  sorting = { ...sorting, typed: "", error: "" };
  const after = F.list(F.gather(all, all.folders));
  const first = names.map((x) => after.find((f) => f.name.toLowerCase() === x.toLowerCase())).find(Boolean);
  if (first) {
    want = { kind: "folder", name: first.name };
    history.replaceState(null, "", hashOf(want));
  }
  refresh();
  scrollTo(0, 0);
  send({ type: "folders-sort", plan }).then((r) => (!r || !r.ok) && load());
  toast(`Your notes are sorted into ${plural(names.length, "folder")}.`, "Undo", () => {
    all.folders = before;
    refresh();
    send({ type: "folders-restore", value: before });
  });
}
// Undo, before anything changed: back as it was, your names still typed to change them
function undoSort() {
  if (!preview) return;
  preview = null;
  refresh();
}
$("pvKeep").onclick = keepSort;
$("pvUndo").onclick = undoSort;
$("sortGo").onclick = () => go({ kind: "sort" });
// how far the AI has got (from the background), straight into the page
chrome.runtime.onMessage.addListener((m) => {
  if (!m || m.type !== "sort-progress" || !sorting.busy) return;
  Object.assign(sorting, { done: m.done | 0, total: m.total | 0 || sorting.total, part: m.part | 0 || 1, parts: m.parts | 0 || 1, engine: typeof m.engine === "string" ? m.engine : sorting.engine });
  if ($("sortBar")) $("sortBar").style.width = `${sortPct()}%`;
  if ($("sortSaid")) $("sortSaid").textContent = sortSaid();
});

// ---------- nothing yet ----------
function emptyView() {
  return {
    html: `<div class="empty"><b>Your notes will be here</b>Double-click any line in a chat on Claude, ChatGPT or Gemini and ask about it. Every note comes here, sorted into folders by subject.<div id="emptySess"><br>Working on something now? Name it, like <i>Thermo Chapter 5</i>: every note you make until you end it comes together.<form class="new" id="emptyForm"><input id="emptyName" type="text" maxlength="80" placeholder="Name it, like Thermo Chapter 5" aria-label="Session name" autocomplete="off" spellcheck="false"><button class="pill" type="submit">Start</button></form></div></div>`,
    title: "",
  };
}

// ---------- the page ----------
function render() {
  const v = view();
  const cur = resolve(v);
  if (want && want.kind === "chat" && cur.kind === "folder") {
    want = cur; // (that chat's folder, from now on)
    history.replaceState(null, "", hashOf(cur));
  }
  renderNav(v, cur);
  if (!renaming) renderMain(v, cur);
}
function renderMain(v, cur) {
  const main = $("main");
  const shown = cur.kind === "search" ? searchView() : cur.kind === "folder" ? folderView(v, cur.name) : cur.kind === "session" ? sessionView(v, cur.id) : cur.kind === "sort" ? sortView() : emptyView();
  if (shown.html === lastHtml && main.firstChild) return; // (nothing new: leave the page as you're reading it)
  lastHtml = shown.html;
  const y = scrollY;
  const typing = document.activeElement && document.activeElement.id === "sortIn";
  main.innerHTML = shown.html;
  scrollTo(0, y);
  document.title = shown.title ? `${shown.title} · Your notes · Margin` : "Your notes · Margin";
  fit();

  if ($("more"))
    $("more").onclick = () => {
      pages++;
      render();
    };
  if ($("emptyForm")) $("emptyForm").onsubmit = (e) => startFrom(e, $("emptyName"));
  if (cur.kind === "folder") wireFolder(cur.name, shown.these);
  if (cur.kind === "session") wireSession(shown.s, shown.groups, shown.shown);
  if (cur.kind === "sort") wireSort(typing);
}
// A long answer shows its first part, with Read more
function fit() {
  for (const a of $("main").querySelectorAll(".a.clamp")) {
    const long = a.scrollHeight > a.clientHeight + 12;
    if (!long) a.classList.remove("clamp");
    if (a.nextElementSibling && a.nextElementSibling.classList.contains("rm")) a.nextElementSibling.hidden = !long;
  }
}
document.fonts && document.fonts.ready.then(fit);

function copied(text, n) {
  navigator.clipboard.writeText(text).then(
    () => ($("said").textContent = `Copied ${plural(n, "note")}.`),
    () => ($("said").textContent = "Couldn't copy.")
  );
}
function wireFolder(name, these) {
  if ($("rename") && !preview) {
    $("rename").onclick = () => editTitle(name, "Folder name", 60, (to) => renameFolder(name, to));
    $("title").ondblclick = () => editTitle(name, "Folder name", 60, (to) => renameFolder(name, to));
  }
  if ($("copy")) $("copy").onclick = () => copied(folderMarkdown(name, these), these.length);
  if ($("sheet")) $("sheet").onclick = () => send({ type: "open-sheet", folder: name });
  if ($("share")) $("share").onclick = () => send({ type: "open-share", folder: name });
}
function wireSession(s, groups, shown) {
  if ($("end")) $("end").onclick = () => send({ type: "session-end" });
  if ($("resume")) $("resume").onclick = () => send({ type: "session-resume", id: s.id });
  const rename = () =>
    editTitle(s.name, "Session name", 80, (name) => {
      all.sessions = S.rename(all.sessions, s.id, name); // (shown at once; the background writes it)
      send({ type: "session-rename", id: s.id, name });
    });
  $("rename").onclick = rename;
  $("title").ondblclick = rename;
  $("sfolder").onclick = (e) => {
    const sf = sessFolder.get(s.id) || { name: "", picked: false };
    openMenu(e.currentTarget, { title: "Folder for this session", current: sf.name, back: sf.picked ? "Let Margin choose" : "", onPick: (to) => pickSessionFolder(s, to) });
  };
  if ($("copy")) $("copy").onclick = () => copied(sessionMarkdown(s, groups), shown);
  if ($("sheet")) $("sheet").onclick = () => send({ type: "open-sheet", session: s.id });
  if ($("share")) $("share").onclick = () => send({ type: "open-share", session: s.id });
  if ($("snMake")) $("snMake").onclick = () => makeNotes(s);
  if ($("snCopy"))
    $("snCopy").onclick = () =>
      navigator.clipboard.writeText(SN.markdown(s, s.summary, longDay(s.startedAt))).then(
        () => ($("snSaid").textContent = "Copied."),
        () => ($("snSaid").textContent = "Couldn't copy.")
      );
  const forget = $("forget");
  forget.onclick = () => {
    if (!forget.classList.contains("sure")) {
      forget.classList.add("sure");
      forget.textContent = "Remove it? Its notes stay in their chats. Click again";
      return setTimeout(() => forget.isConnected && (forget.classList.remove("sure"), (forget.textContent = "Remove this session")), 5000);
    }
    want = null;
    history.replaceState(null, "", location.pathname);
    send({ type: "session-forget", id: s.id });
  };
}

// Everything in a note, from anywhere on the page
$("main").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const it = b.dataset.ref ? byRef.get(b.dataset.ref) : null;
  if (b.classList.contains("go") && it) send({ type: "open-note", key: it.key, id: it.id, url: it.chat.url });
  else if (b.classList.contains("mv") && it) openMenu(b, { title: "Move to", current: it.folder, back: it.moved ? `Back to ${label(it.home)}` : "", onPick: (to) => moveNote(it, to) });
  else if (b.classList.contains("rm")) {
    const a = b.previousElementSibling;
    a.classList.remove("clamp");
    b.hidden = true;
    opened.add(b.closest(".note").dataset.ref);
  } else if (b.classList.contains("card")) go({ kind: "session", id: b.dataset.session });
  else if (b.classList.contains("link")) send({ type: "open-note", key: b.dataset.key, id: "", url: b.dataset.url });
});
$("main").addEventListener(
  "toggle",
  (e) => {
    const d = e.target;
    if (!d.matches || !d.matches("details.more")) return;
    const ref = d.closest(".note").dataset.ref;
    if (d.open) openedMore.add(ref);
    else openedMore.delete(ref);
  },
  true
);

// ---------- your changes ----------
function moveNote(it, to) {
  const was = F.clean(all.folders).moved[refOf(it)] || "";
  const keep = to && it.home && to.toLowerCase() === it.home.toLowerCase() ? "" : to; // (its own folder: nothing to remember)
  all.folders = F.move(all.folders, it.key, it.id, keep); // (shown at once; the background writes it)
  refresh();
  send({ type: "folder-move", key: it.key, id: it.id, to: keep }).then((r) => (!r || !r.ok) && load());
  toast(`Moved to ${label(to || it.home)}.`, "Undo", () => {
    all.folders = F.move(all.folders, it.key, it.id, was);
    refresh();
    send({ type: "folder-move", key: it.key, id: it.id, to: was });
  });
}
function renameFolder(from, typed) {
  const same = folders.find((f) => f.name && f.name !== from && f.name.toLowerCase() === typed.toLowerCase());
  const to = same ? same.name : typed; // (another folder's name: the two become one)
  const before = F.clean(all.folders);
  all.folders = F.rename(all.folders, from, to);
  want = { kind: "folder", name: to };
  history.replaceState(null, "", hashOf(want));
  send({ type: "folder-rename", from, to }).then((r) => (!r || !r.ok) && load());
  if (same)
    toast(`${from} and ${to} are one folder now.`, "Undo", () => {
      all.folders = before;
      want = { kind: "folder", name: from };
      history.replaceState(null, "", hashOf(want));
      refresh();
      send({ type: "folders-restore", value: before });
    });
}
function pickSessionFolder(s, to) {
  all.sessions = S.setFolder(all.sessions, s.id, to);
  refresh();
  send({ type: "session-folder", id: s.id, folder: to });
}
function editTitle(value, name, max, save) {
  if (renaming) return;
  renaming = true;
  const h = $("title");
  const input = Object.assign(document.createElement("input"), { className: "rename", value, maxLength: max });
  input.setAttribute("aria-label", name);
  h.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (ok) => {
    if (done) return;
    done = true;
    renaming = false;
    const typed = input.value.replace(/\s+/g, " ").trim();
    if (ok && typed && typed !== value) save(typed);
    lastHtml = "";
    refresh();
  };
  input.onkeydown = (e) => {
    if (composing(e)) return;
    if (e.key === "Enter") finish(true);
    if (e.key === "Escape") finish(false);
  };
  input.onblur = () => finish(true);
}
function startFrom(e, input) {
  e.preventDefault();
  const name = input.value.replace(/\s+/g, " ").trim() || "Study session";
  input.value = "";
  want = null;
  history.replaceState(null, "", location.pathname);
  send({ type: "session-start", name });
}
$("newForm").onsubmit = (e) => startFrom(e, $("newName"));

// ---------- Move to… (and a session's folder) ----------
let menu = null;
let menuFor = null; // the button that opened it (pressing it again closes it)
function closeMenu() {
  if (!menu) return;
  menu.remove();
  menu = menuFor = null;
  document.removeEventListener("pointerdown", outside, true);
}
const outside = (e) => menu && !menu.contains(e.target) && !(menuFor && menuFor.contains(e.target)) && closeMenu();
function openMenu(anchor, { title, current, back, onPick }) {
  if (menu && menuFor === anchor) return closeMenu();
  closeMenu();
  const m = el("div", "menu");
  m.setAttribute("role", "menu");
  m.setAttribute("aria-label", title);
  m.append(el("div", "menu-h", title));
  const pick = (to) => {
    closeMenu();
    anchor.focus({ preventScroll: true });
    onPick(to);
  };
  for (const f of folders.filter((x) => x.name)) {
    const b = el("button");
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", String(f.name === current));
    b.append(el("span", "", f.name));
    b.onclick = () => (f.name === current ? closeMenu() : pick(f.name));
    m.append(b);
  }
  if (back) {
    if (m.querySelector("button")) m.append(el("hr"));
    const b = el("button", "back", back);
    b.setAttribute("role", "menuitem");
    b.onclick = () => pick("");
    m.append(b);
  }
  if (m.querySelector("button")) m.append(el("hr"));
  const form = el("form");
  const input = Object.assign(el("input"), { type: "text", maxLength: 60, placeholder: "New folder", autocomplete: "off", spellcheck: false });
  input.setAttribute("aria-label", "New folder name");
  form.append(input);
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = input.value.replace(/\s+/g, " ").trim();
    if (!name) return;
    const same = folders.find((f) => f.name && f.name.toLowerCase() === name.toLowerCase());
    pick(same ? same.name : name);
  };
  m.append(form);
  document.body.append(m);
  // under the button (above it, if there's no room), in the page, so it scrolls with it
  const r = anchor.getBoundingClientRect();
  const below = r.bottom + 6 + m.offsetHeight < innerHeight || r.top < m.offsetHeight + 12;
  m.style.top = `${scrollY + (below ? r.bottom + 6 : r.top - 6 - m.offsetHeight)}px`;
  m.style.left = `${scrollX + Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`;
  m.addEventListener("keydown", (e) => {
    if (composing(e)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      anchor.focus({ preventScroll: true });
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const stops = [...m.querySelectorAll("button, input")];
      const next = stops[(stops.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + stops.length) % stops.length];
      e.preventDefault();
      if (next) next.focus();
    }
  });
  menu = m;
  menuFor = anchor;
  (m.querySelector('button[aria-checked="true"]') || m.querySelector("button") || input).focus({ preventScroll: true });
  setTimeout(() => menu === m && document.addEventListener("pointerdown", outside, true));
}

// ---------- a moment's word, with Undo ----------
let toastTimer = 0;
function toast(text, act, fn) {
  const t = $("toast");
  $("toastText").textContent = text;
  const b = $("toastAct");
  b.hidden = !act;
  b.textContent = act || "";
  b.onclick = () => {
    t.hidden = true;
    if (fn) fn();
  };
  t.hidden = false;
  t.style.animation = "none";
  void t.offsetWidth; // (plays its entrance again)
  t.style.animation = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 7000);
}

// ---------- as Markdown ----------
function noteMd(out, it, h) {
  const note = it.note;
  out.push(`${h} ${titleOf(note)}`, "", `_${it.chat.site === "web" ? hostOf(it.chat.url) : AI[it.chat.site]} · ${it.chat.title}_`, "");
  if (note.quote && note.kind !== "summary") out.push(`> ${String(note.quote).replace(/\n/g, "\n> ")}`, "");
  said(note).forEach((t, i) => out.push(...(!i && isTitle(note, t.q) ? [] : [...globalThis.MarginMd.aboutMd(t.on), `**${t.q}**`, ""]), signed(t.a).trim(), ""));
}
const tidy = (out) => out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
// A folder: its name, then its notes by topic
function folderMarkdown(name, these) {
  const out = [`# ${label(name)}`, ""];
  const groups = F.byTopic(these);
  for (const g of groups) {
    const h = g.topic || (groups.length > 1 ? "Other" : "");
    if (h) out.push(`## ${h}`, "");
    for (const it of g.items) noteMd(out, it, h ? "###" : "##");
  }
  return tidy(out);
}
// Everything, folder by folder, as one file you keep
$("saveAll").onclick = () => {
  const text = folders.filter((f) => f.count).map((f) => folderMarkdown(f.name, items.filter((it) => it.folder === f.name))).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  Object.assign(document.createElement("a"), { href: url, download: `Margin notes ${date}.md` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10e3);
  toast(`Saved ${plural(items.length, "note")} as a file.`);
};
// A session: its name, then each chat's notes (the line, your question, the answer)
function sessionMarkdown(s, groups) {
  const out = [`# ${s.name}`, ""];
  for (const g of groups) {
    out.push(`## ${g.chat.site === "web" ? g.chat.title : `${g.chat.title} (${AI[g.chat.site]})`}`, "");
    for (const { it } of g.notes) {
      const note = it.note;
      out.push(`### ${titleOf(note)}`, "");
      if (note.quote && note.kind !== "summary") out.push(`> ${String(note.quote).replace(/\n/g, "\n> ")}`, "");
      said(note).forEach((t, i) => out.push(...(!i && isTitle(note, t.q) ? [] : [...globalThis.MarginMd.aboutMd(t.on), `**${t.q}**`, ""]), signed(t.a).trim(), ""));
    }
  }
  return tidy(out);
}

// ---------- search as you type ----------
let qTimer = 0;
$("q").addEventListener("input", () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => {
    query = $("q").value.trim();
    pages = 1;
    closeMenu();
    render();
    scrollTo(0, 0);
  }, 80);
});
$("q").addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !$("q").value || composing(e)) return;
  e.preventDefault();
  $("q").value = "";
  query = "";
  render();
});
// "/" to search (as on many sites), unless you're typing
addEventListener("keydown", (e) => {
  if (e.key === "/" && !e.metaKey && !e.ctrlKey && !/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || "")) {
    e.preventDefault();
    $("q").focus();
  }
});

// ---------- what's stored, kept up to date ----------
const wanted = (k) => k === "sessions" || k === "folders" || F.NOTE_KEY.test(k);
function refresh() {
  sessions = S.clean(all.sessions);
  document.body.classList.toggle("study", study);
  document.body.classList.toggle("nosess", !study && !sessions.list.length); // (sessions you made stay listed)
  for (const id of [...live.keys()]) if (!writing((sessions.list.find((s) => s.id === id) || {}).summary)) live.delete(id); // (done: the notes themselves show)
  const shownFolders = preview ? SO.apply(all.folders, preview.plan) : all.folders; // (a sort you haven't kept yet: shown as if it were)
  items = F.gather(all, shownFolders);
  byRef = new Map(items.map((it) => [refOf(it), it]));
  folders = F.list(items);
  sessFolder = F.sessionFolders(sessions.list, items, shownFolders);
  document.body.classList.toggle("pv", !!preview);
  $("pvBar").hidden = !preview;
  if (preview) $("pvText").textContent = `Sorted into ${plural(preview.names.length, "folder")}. Nothing has changed yet.`;
  // a folder you picked for a session is there even before a note is in it
  for (const { name, picked } of sessFolder.values())
    if (picked && name && !folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) folders.push({ name, count: 0, chats: 0, sites: [], newest: 0 });
  folders.sort(byName);
  render();
}
async function load() {
  const got = await chrome.storage.local.get(null);
  all = Object.fromEntries(Object.entries(got).filter(([k]) => wanted(k)));
  study = mode(got).on;
  refresh();
}
// A note made in another tab shows up here at once: the change itself says what's new.
let timer = 0;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.studyMode || ch.studyPick) return load();
  let any = false;
  for (const [k, c] of Object.entries(ch)) {
    if (!wanted(k)) continue;
    any = true;
    if (c.newValue === undefined) delete all[k];
    else all[k] = c.newValue;
  }
  if (!any) return;
  clearTimeout(timer);
  timer = setTimeout(refresh, 150);
});
addEventListener("hashchange", () => {
  want = fromHash();
  pages = 1;
  query = "";
  $("q").value = "";
  closeMenu();
  render();
  scrollTo(0, 0);
});
want = fromHash();
load();
