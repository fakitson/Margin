// Margin study sheet: one chat's notes on one printable page. Key ideas first, then what you're
// still stuck on, then what to look at again, then what you've got (shorter). Opened from the
// notes list; the chat is named in the address (#margin:<site>:<chat>).
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LEVEL_DEFAULTS = { focus: { name: "Focus", color: "#d6443a" }, review: { name: "Review", color: "#e09a14" }, got: { name: "Got it", color: "#2e9c5a" } };

// A small Markdown renderer for answers: paragraphs, lists, headings, bold/italic, code, and math
// ($…$, $$…$$, \(…\), \[…\]) typeset by KaTeX.
function math(tex, display) {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false });
  } catch {
    return esc(tex);
  }
}
function inline(text) {
  const keep = [];
  const stash = (html) => `\u0000${keep.push(html) - 1}\u0000`;
  let t = String(text)
    .replace(/`([^`]+)`/g, (_, c) => stash(`<code>${esc(c)}</code>`))
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => stash(math(m, true)))
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => stash(math(m, true)))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => stash(math(m, false)))
    .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, a, m) => a + stash(math(m, false)));
  t = esc(t)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
}
function md(src) {
  const lines = String(src || "").replace(/\r/g, "").split("\n");
  const out = [];
  let para = [];
  let list = null; // { tag, items }
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
    if (list) out.push(`<${list.tag}>${list.items.map((x) => `<li>${inline(x)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*```/.test(l)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^\s*\$\$\s*$/.test(l)) {
      flush();
      const m = [];
      while (++i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) m.push(lines[i]);
      out.push(math(m.join("\n"), true));
      continue;
    }
    const h = l.match(/^\s*#{1,6}\s+(.*)$/);
    const ul = l.match(/^\s*[-*•]\s+(.*)$/);
    const ol = l.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!l.trim()) flush();
    else if (h) {
      flush();
      out.push(`<h4>${inline(h[1])}</h4>`);
    } else if (ul || ol) {
      const tag = ul ? "ul" : "ol";
      if (para.length || (list && list.tag !== tag)) flush();
      if (!list) list = { tag, items: [] };
      list.items.push((ul || ol)[1]);
    } else if (list && /^\s{2,}/.test(l)) list.items[list.items.length - 1] += ` ${l.trim()}`;
    else {
      if (list) flush();
      para.push(l.trim());
    }
  }
  flush();
  return out.join("");
}

const said = (n) => (n.turns || []).filter((t) => t && t.a && t.kind !== "quiz" && t.kind !== "check");
const titleOf = (n) => n.title || String((n.turns && n.turns[0] && n.turns[0].q) || "Untitled note");
function noteHtml(n, color, brief) {
  const turns = said(n);
  if (!turns.length) return "";
  const body = (brief ? turns.slice(0, 1) : turns).map((t, i) => `${i ? `<div class="fu">${esc(t.q)}</div>` : ""}<div class="a">${md(t.a)}</div>`).join("");
  const quote = n.quote ? `<div class="q" style="--c:${color}">${n.quote.length > 260 ? `${esc(n.quote.slice(0, 259))}…` : inline(n.quote)}</div>` : "";
  return `<div class="note${brief ? " brief" : ""}"><div class="t">${n.importance === "key" ? '<span class="star">★</span> ' : ""}${esc(titleOf(n))}</div>${quote}${body}</div>`;
}

(async () => {
  const key = decodeURIComponent(location.hash.slice(1));
  const all = await chrome.storage.local.get([key, "levels"]);
  const chat = all[key] || {};
  const L = { ...LEVEL_DEFAULTS };
  for (const id of Object.keys(L)) if (all.levels && all.levels[id] && all.levels[id].name) L[id] = { ...L[id], name: all.levels[id].name, color: all.levels[id].color || L[id].color };
  // Website notes have no colours: there, the last Test me says whether you've got it.
  const lastTest = (n) => (Array.isArray(n.tests) && n.tests.length ? n.tests[n.tests.length - 1] : null);
  const notes = (chat.notes || [])
    .filter((n) => n && said(n).length)
    .map((n) => (n.level || !lastTest(n) ? n : { ...n, level: lastTest(n).ok ? "got" : "focus" }));
  const chatTitle = chat.chatTitle || chat.title || "your chat";
  document.title = `Study sheet · ${chatTitle}`;
  document.getElementById("title").textContent = `Study sheet · ${chatTitle}`;
  document.getElementById("sub").textContent = `${notes.length} note${notes.length === 1 ? "" : "s"} · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
  document.getElementById("print").onclick = () => print();
  const out = document.getElementById("out");
  if (!notes.length) return (out.innerHTML = '<div class="empty">No notes with answers here yet.</div>');
  const colorOf = (n) => (L[n.level] ? L[n.level].color : "#c96442");
  const taken = new Set();
  const section = (name, color, hint, list, brief) => {
    list = list.filter((n) => !taken.has(n));
    if (!list.length) return "";
    list.forEach((n) => taken.add(n));
    return `<h2 style="--c:${color}">${esc(name)} <small>${list.length}${hint ? ` · ${esc(hint)}` : ""}</small></h2>${list.map((n) => noteHtml(n, colorOf(n), brief)).join("")}`;
  };
  out.innerHTML = [
    section("Summary", "#c96442", "", notes.filter((n) => n.kind === "summary")),
    section("Key ideas", "#b7791f", "the foundations: other parts build on these", notes.filter((n) => n.importance === "key")),
    section(`${L.focus.name}: still stuck`, L.focus.color, "", notes.filter((n) => n.level === "focus")),
    section(L.review.name, L.review.color, "take another look", notes.filter((n) => n.level === "review")),
    section("Not sorted yet", "#8a857e", "", notes.filter((n) => !L[n.level] && n.importance !== "detail")),
    section(L.got.name, L.got.color, "in short", notes.filter((n) => n.level === "got"), true),
    section("Details", "#8a857e", "notation and one-off facts", notes, true),
  ].join("");
})();
