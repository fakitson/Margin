// Your notes page (IDEAS step 10): your study sessions, newest first, and for the one you pick
// every note you made in it, from every chat on every AI (and websites), grouped by chat, in the
// order you made them. Each note leads back to its line. Opened from "See all" in a notes list or
// Margin's menu; the session is named in the address (#session=<id>). Nothing here moves a note:
// notes stay in their chats, a session only lists them (src/sessions.js).
const S = globalThis.MarginSessions;
const { esc, inline, md } = globalThis.MarginMd;
const { said } = globalThis.MarginStudy;
const $ = (id) => document.getElementById(id);
const AI = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };

let sessions = S.clean(null); // as stored (the background is the only writer)
let chats = {}; // storage key -> that chat's (or page's) saved notes
let picked = null; // the session shown
let renaming = false;
let watched = new Set(); // the storage keys the sessions' notes are in
let lastHtml = "";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const siteOf = (key) => (String(key).match(/^margin:(claude|chatgpt|gemini):/) || [])[1] || "web";
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Website";
  }
};
const titleOf = (n) => n.title || String((n.turns && n.turns[0] && n.turns[0].q) || n.quote || "Untitled note").replace(/\s+/g, " ").trim();
const clock = (t) => (t ? new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "");
const hashId = () => (location.hash.match(/session=([\w-]{1,40})/) || [])[1] || null;
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);

// The sessions as they are now: one that ran out of time shows as ended (the background ends it
// for real on its next write).
const view = () => S.settle(sessions);
const newestFirst = (v) => [...v.list].sort((a, b) => b.startedAt - a.startedAt);
function pick(v) {
  const want = hashId() || picked;
  if (want && v.list.some((s) => s.id === want)) return want;
  return v.active || (newestFirst(v)[0] || {}).id || null;
}

// What a session holds: its notes, found in their chats, grouped by chat in the order of each
// chat's first note. Notes deleted since are left out (counted, quietly).
function contents(s) {
  const groups = new Map();
  let missing = 0;
  for (const ref of s.notes) {
    const chat = chats[ref.key];
    const note = chat && Array.isArray(chat.notes) ? chat.notes.find((n) => n && n.id === ref.id) : null;
    if (!note || !said(note).length) {
      if (!note && Date.now() - ref.at > 60e3) missing++; // (a note made a moment ago may not be saved yet)
      continue;
    }
    if (!groups.has(ref.key)) groups.set(ref.key, { key: ref.key, chat, notes: [] });
    groups.get(ref.key).notes.push({ note, at: ref.at || note.createdAt || 0 });
  }
  return { groups: [...groups.values()], missing };
}
const aisOf = (s) => [...new Set(s.notes.map((n) => (n.site === "web" ? "websites" : AI[n.site])).filter(Boolean))];

let lastList = "";
function renderList(v) {
  const list = $("list");
  const all = newestFirst(v);
  $("newForm").hidden = !!v.active;
  const sig = JSON.stringify([picked, v.active, all.map((s) => [s.id, s.name, s.notes.length])]);
  if (sig === lastList) return; // (unchanged: keep the list, and your place in it)
  lastList = sig;
  list.textContent = "";
  if (!all.length) return list.append(Object.assign(document.createElement("div"), { className: "s-none", textContent: "None yet." }));
  for (const s of all) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "s-item";
    b.dataset.id = s.id;
    b.setAttribute("aria-current", String(s.id === picked));
    const name = document.createElement("div");
    name.className = "s-name";
    if (v.active === s.id) name.append(Object.assign(document.createElement("i"), { className: "dot", title: "On now" }));
    name.append(Object.assign(document.createElement("span"), { textContent: s.name }));
    const meta = document.createElement("div");
    meta.className = "s-meta";
    meta.textContent = `${S.when(s.startedAt)} · ${plural(s.notes.length, "note")}`;
    b.append(name, meta);
    b.onclick = () => show(s.id);
    list.append(b);
  }
}

function noteHtml(note, at, site) {
  const turns = said(note);
  const [first, ...rest] = turns;
  const quote = note.quote && note.kind !== "summary" ? `<blockquote class="q">${note.quote.length > 400 ? esc(`${note.quote.slice(0, 399)}…`) : inline(note.quote)}</blockquote>` : "";
  const turn = (t) => `<div class="ask">${esc(t.q)}</div><div class="a">${md(t.a)}</div>`;
  const more = rest.length ? `<details class="more"><summary>${plural(rest.length, "more question")}</summary>${rest.map(turn).join("")}</details>` : "";
  return `<article class="note" id="note-${esc(note.id)}"><div class="nt">${note.importance === "key" ? '<span class="star" title="Key idea">★</span>' : ""}<span>${esc(titleOf(note))}</span><time>${esc(clock(at))}</time></div>${quote}${turn(first)}${more}<button class="go" type="button" data-id="${esc(note.id)}">Show in ${site === "web" ? "page" : "chat"}</button></article>`;
}

function renderMain(v) {
  const main = $("main");
  const s = v.list.find((x) => x.id === picked);
  if (!s) {
    lastHtml = "";
    main.innerHTML = `<div class="empty"><b>No sessions yet</b>Name what you're working on, like <i>Thermo Chapter 5</i>. Every note you make after that, in any chat on Claude, ChatGPT or Gemini, comes together here, until you end it.<form class="new" id="emptyForm"><input id="emptyName" type="text" maxlength="80" placeholder="Name it, like Thermo Chapter 5" aria-label="Session name" autocomplete="off" spellcheck="false"><button class="pill" type="submit">Start</button></form></div>`;
    $("emptyForm").onsubmit = (e) => startFrom(e, $("emptyName"));
    return;
  }
  const on = v.active === s.id;
  const { groups, missing } = contents(s);
  const shown = groups.reduce((a, g) => a + g.notes.length, 0);
  const ais = aisOf(s);
  const span = on ? `Started ${S.when(s.startedAt).replace(/^(Today|Yesterday), /, (_, d) => `${d.toLowerCase()} at `)}` : `${S.when(s.startedAt)} – ${clock(s.endedAt)}`;
  const meta = [span, `${plural(shown, "note")}${groups.length > 1 ? ` in ${groups.length} chats` : ""}`, ais.join(", ")].filter(Boolean).join(" · ");
  const head = `<div class="kicker">${on ? '<i class="dot"></i>On now' : "Session"}</div><h1 id="title">${esc(s.name)}</h1><div class="meta">${esc(meta)}</div>
<div class="acts">${on ? '<button class="pill soft" id="end" type="button" title="Its notes stay where they are">End session</button>' : '<button class="pill soft" id="resume" type="button" title="New notes go into it again">Continue it</button>'}<button class="pill soft" id="rename" type="button">Rename</button>${shown ? '<button class="pill soft" id="copy" type="button" title="All these notes as Markdown, to paste anywhere">Copy all</button>' : ""}<span class="said" id="said" role="status"></span></div>`;
  const body = groups.length
    ? groups
        .map((g) => {
          const site = siteOf(g.key);
          const url = /^https?:\/\//.test(g.chat.url || "") ? g.chat.url : "";
          const name = site === "web" ? g.chat.title || hostOf(url) : g.chat.chatTitle || "Untitled chat";
          return `<section class="chat"><div class="chat-h"><span class="ai">${esc(site === "web" ? hostOf(url) : AI[site])}</span><span class="chat-t">${esc(name)}</span>${url ? `<button class="link" type="button" data-key="${esc(g.key)}">Open ${site === "web" ? "page" : "chat"}</button>` : ""}</div>${g.notes.map(({ note, at }) => noteHtml(note, at, site)).join("")}</section>`;
        })
        .join("")
    : `<div class="empty"><b>No notes yet</b>${on ? "Every note you make now, in any chat on Claude, ChatGPT or Gemini, comes here." : "This session has no notes left."}</div>`;
  const foot = `<div class="foot">${missing ? `<span>${plural(missing, "note")} deleted since.</span>` : ""}<button class="forget" id="forget" type="button">Remove this session</button></div>`;
  const html = head + body + foot;
  if (html === lastHtml && main.firstChild) return; // (nothing new: leave the page as you're reading it)
  lastHtml = html;
  const y = scrollY;
  main.innerHTML = html;
  scrollTo(0, y);
  document.title = `${s.name} · Your notes · Margin`;

  // where each note leads: back to its line in its chat (or its page)
  const byKey = new Map(groups.map((g) => [g.key, g.chat]));
  main.querySelectorAll(".chat").forEach((sec, i) => {
    const g = groups[i];
    sec.querySelectorAll(".go").forEach((b) => (b.onclick = () => send({ type: "open-note", key: g.key, id: b.dataset.id, url: g.chat.url })));
  });
  main.querySelectorAll(".link").forEach((b) => (b.onclick = () => send({ type: "open-note", key: b.dataset.key, id: "", url: (byKey.get(b.dataset.key) || {}).url })));
  if ($("end")) $("end").onclick = () => send({ type: "session-end" });
  if ($("resume")) $("resume").onclick = () => send({ type: "session-resume", id: s.id });
  $("rename").onclick = () => startRename(s);
  $("title").ondblclick = () => startRename(s);
  if ($("copy"))
    $("copy").onclick = () =>
      navigator.clipboard.writeText(markdown(s, groups)).then(
        () => ($("said").textContent = `Copied ${plural(shown, "note")}.`),
        () => ($("said").textContent = "Couldn't copy.")
      );
  const forget = $("forget");
  forget.onclick = () => {
    if (!forget.classList.contains("sure")) {
      forget.classList.add("sure");
      forget.textContent = "Remove it? Its notes stay in their chats. Click again";
      return setTimeout(() => forget.isConnected && (forget.classList.remove("sure"), (forget.textContent = "Remove this session")), 5000);
    }
    picked = null;
    history.replaceState(null, "", location.pathname);
    send({ type: "session-forget", id: s.id });
  };
}

// The session as Markdown: its name, then each chat's notes (the line, your question, the answer).
function markdown(s, groups) {
  const out = [`# ${s.name}`, ""];
  for (const g of groups) {
    const site = siteOf(g.key);
    out.push(`## ${site === "web" ? g.chat.title || hostOf(g.chat.url) : `${g.chat.chatTitle || "Untitled chat"} (${AI[site]})`}`, "");
    for (const { note } of g.notes) {
      out.push(`### ${titleOf(note)}`, "");
      if (note.quote && note.kind !== "summary") out.push(`> ${String(note.quote).replace(/\n/g, "\n> ")}`, "");
      for (const t of said(note)) out.push(`**${t.q}**`, "", String(t.a).trim(), "");
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function startRename(s) {
  if (renaming) return;
  renaming = true;
  const h = $("title");
  const input = Object.assign(document.createElement("input"), { className: "rename", value: s.name, maxLength: 80 });
  input.setAttribute("aria-label", "Session name");
  h.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    renaming = false;
    const name = input.value.replace(/\s+/g, " ").trim();
    if (save && name && name !== s.name) {
      sessions = S.rename(sessions, s.id, name); // (shown at once; the background writes it)
      send({ type: "session-rename", id: s.id, name });
    }
    lastHtml = "";
    render();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") finish(true);
    if (e.key === "Escape") finish(false);
  };
  input.onblur = () => finish(true);
}

function startFrom(e, input) {
  e.preventDefault();
  const name = input.value.replace(/\s+/g, " ").trim() || "Study session";
  input.value = "";
  picked = null;
  history.replaceState(null, "", location.pathname);
  send({ type: "session-start", name });
}
$("newForm").onsubmit = (e) => startFrom(e, $("newName"));

function render() {
  const v = view();
  picked = pick(v);
  renderList(v);
  if (!renaming) renderMain(v);
}
function show(id) {
  if (renaming) return;
  picked = id;
  history.replaceState(null, "", `#session=${id}`);
  render();
  scrollTo(0, 0);
}

// Everything the shown sessions need, read again whenever it changes (a note made in another tab
// shows up here at once).
async function load() {
  const r = await chrome.storage.local.get("sessions");
  sessions = S.clean(r.sessions);
  watched = new Set(sessions.list.flatMap((s) => s.notes.map((n) => n.key)));
  chats = watched.size ? await chrome.storage.local.get([...watched]) : {};
  render();
}
let timer = 0;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !Object.keys(ch).some((k) => k === "sessions" || watched.has(k))) return;
  clearTimeout(timer);
  timer = setTimeout(load, 150);
});
addEventListener("hashchange", () => {
  if (hashId()) show(hashId());
});
load();
