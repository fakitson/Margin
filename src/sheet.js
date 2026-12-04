// Margin study sheet: one chat's notes on one printable page. First where you got stuck (Margin
// sees it by itself, from how you asked), then the key ideas, then the rest; what you've got
// and the details come last, kept short. Opened from the notes list; the chat is named in the
// address (#margin:<site>:<chat>).
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const SITES = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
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
// Where you struggled, read from what you did, with nothing to tick: you said you didn't get it,
// kept asking your own questions about it, answered a Test me wrong, or marked it red. The
// one-tap buttons (Simpler, More detail, Examples, Why?) don't count: people tap Simpler to get
// it shorter, not because they're lost.
const CHIPS = /^(simpler|more detail|examples?|why\??|where'?s this from\??|explain (it |this |that )?(more )?simply\.?|give (me )?an example\.?|why does (this|it) matter\??|is that true\? what'?s the evidence(, and is anything one-sided or missing)?\??|give me the background i need to follow this.*|summarise this page\.?|test me)$/i;
const CONFUSED = /don'?t (get|understand|see (why|how))|didn'?t (get|understand)|confus|what do you mean|lost me|i'?m lost|makes? no sense|still (don'?t|not|confused)|explain (it |that |this )?again|not following|\?\?|^huh\b|^what\??$/i;
function struggle(n) {
  const turns = said(n);
  const typed = turns.slice(1).filter((t) => !CHIPS.test(String(t.q || "").trim()));
  const confused = turns.filter((t) => CONFUSED.test(String(t.q || "").trim())).length;
  const wrong = (n.tests || []).filter((x) => x && x.ok === false).length;
  const red = n.level === "focus";
  const why = [];
  if (red && !wrong) why.push("you marked it red"); // (a wrong Test me turns it red by itself)
  if (confused) why.push(confused === 1 ? "you said you didn't get it" : `you said ${confused} times you didn't get it`);
  if (typed.length >= 2) why.push(`you asked ${typed.length} more questions about it`);
  if (wrong) why.push(wrong === 1 ? "one Test me answer wasn't right" : `${wrong} Test me answers weren't right`);
  const score = typed.length + 2 * confused + 2 * wrong + (red ? 3 : 0);
  return { score, why, stuck: red || score >= 3 };
}
const titleOf = (n) => n.title || String((n.turns && n.turns[0] && n.turns[0].q) || "Untitled note");
// A note longer than about a third of a page may run on to the next page on paper; shorter ones
// are kept whole (moving a long one would leave half a page empty).
const LONG = 1100;
const PAPER = 650; // the width a formula can take on A4 or Letter paper, in CSS pixels
function noteHtml(n, color, brief, why) {
  const turns = said(n);
  if (!turns.length) return "";
  const shown = brief ? turns.slice(0, 1) : turns;
  const long = shown.reduce((sum, t) => sum + String(t.q || "").length + String(t.a || "").length, 0) > LONG;
  const body = shown.map((t, i) => `${i ? `<div class="fu">${esc(t.q)}</div>` : ""}<div class="a">${md(t.a)}</div>`).join("");
  const quote = n.quote ? `<div class="q" style="--c:${color}">${n.quote.length > 260 ? `${esc(n.quote.slice(0, 259))}…` : inline(n.quote)}</div>` : "";
  return `<div class="note${brief ? " brief" : ""}${long ? " long" : ""}"><div class="t">${n.importance === "key" ? '<span class="star">★</span> ' : ""}${esc(titleOf(n))}</div>${why && why.length ? `<div class="why">Margin noticed: ${esc(why.join(", "))}</div>` : ""}${quote}${body}</div>`;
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
  // Under the title: the subject (the one most notes have), where the notes come from, how many,
  // and the date; then the chat's or page's address, so a printed sheet leads back to it.
  const count = {};
  for (const n of notes) if (n.subject) count[n.subject] = (count[n.subject] || 0) + 1;
  const subject = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || "";
  const site = key.match(/^margin:(claude|chatgpt|gemini):/);
  const url = /^https?:\/\//.test(chat.url || "") ? chat.url : "";
  const from = site ? `${SITES[site[1]]} chat` : url ? new URL(url).hostname.replace(/^www\./, "") : "";
  const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  document.getElementById("sub").textContent = [subject, from, `${notes.length} note${notes.length === 1 ? "" : "s"}`, date].filter(Boolean).join(" · ");
  if (url) {
    const a = Object.assign(document.createElement("a"), { href: url, target: "_blank", rel: "noopener", textContent: url.replace(/^https?:\/\//, "") });
    document.getElementById("from").replaceChildren(a);
    document.getElementById("from").hidden = false;
  }
  // On paper, every page after the first says which chat it's from, and every page its number.
  const cssText = (s) => `"${String(s).replace(/\s+/g, " ").slice(0, 90).replace(/[\\"]/g, "\\$&")}"`;
  const small = "font: 8pt sans-serif; color: #555;";
  const head = document.createElement("style");
  head.textContent = `@page {
  @top-left { content: ${cssText(chatTitle)}; ${small} vertical-align: bottom; padding-bottom: 3mm; }
  @top-right { content: ${cssText(["Study sheet", subject].filter(Boolean).join(" · "))}; ${small} vertical-align: bottom; padding-bottom: 3mm; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); ${small} }
}
@page :first { @top-left { content: none; } @top-right { content: none; } }`;
  document.head.append(head);
  document.getElementById("print").onclick = () => print();
  const out = document.getElementById("out");
  if (!notes.length) return (out.innerHTML = '<div class="empty">No notes with answers here yet.</div>');
  const colorOf = (n) => (L[n.level] ? L[n.level].color : "#c96442");
  const taken = new Set();
  const section = (name, color, hint, list, brief, why) => {
    list = list.filter((n) => !taken.has(n));
    if (!list.length) return "";
    list.forEach((n) => taken.add(n));
    return `<h2 style="--c:${color}">${esc(name)} <small>${list.length}${hint ? ` · ${esc(hint)}` : ""}</small></h2>${list.map((n) => noteHtml(n, colorOf(n), brief, why && struggle(n).why)).join("")}`;
  };
  // Where you got stuck: worst first. Then key ideas; then what you haven't sorted (all of it, if
  // you don't use the colours); what you've got and the details last, kept short.
  const stuck = notes.filter((n) => n.level !== "got" && struggle(n).stuck).sort((a, b) => struggle(b).score - struggle(a).score);
  const sorted = notes.some((n) => L[n.level]);
  out.innerHTML = [
    section("Summary", "#c96442", "", notes.filter((n) => n.kind === "summary")),
    section("Where you got stuck", L.focus.color, "Margin noticed these from how you asked", stuck, false, true),
    section("Key ideas", "#b7791f", "the foundations: other parts build on these", notes.filter((n) => n.importance === "key")),
    section(L.review.name, L.review.color, "take another look", notes.filter((n) => n.level === "review")),
    section(sorted ? "Not sorted yet" : "Your notes", "#8a857e", "", notes.filter((n) => !L[n.level] && n.importance !== "detail")),
    section(L.got.name, L.got.color, "in short", notes.filter((n) => n.level === "got"), true),
    section("Details", "#8a857e", "notation and one-off facts", notes, true),
  ].join("");
  // A formula wider than the paper would make Chrome shrink the whole sheet to fit it, so each one
  // that wide is shrunk on its own instead (on paper only: on screen it scrolls).
  await document.fonts.ready.catch(() => {});
  for (const d of out.querySelectorAll(".katex-display")) {
    const range = document.createRange();
    range.selectNodeContents(d.querySelector(".katex-html") || d);
    const w = range.getBoundingClientRect().width;
    if (w > PAPER) d.style.setProperty("--fit", (PAPER / w).toFixed(3));
  }
})();
