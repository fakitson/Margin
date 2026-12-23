// Share my findings (IDEAS step 11): a chat's notes (or a whole study session's) as a short
// summary for people who weren't there, like groupmates: for each note the line you highlighted,
// your question and the key part of the answer. Read a page, not a book. Made from what's saved,
// with no AI, so it's there at once; copied as rich text and plain text (to paste in a document or
// a group chat), saved as a Markdown file, or printed. Shared by the share page (share.js) and its
// tests. Load study.js and md.js first.
(() => {
  if (globalThis.MarginFindings) return;
  const SITES = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
  const SITE_URL = "https://fakitson.github.io/Margin/";
  const KEY_MAX = 600; // characters of an answer at most
  const ENOUGH = 160; // an answer's opening shorter than this only leads in: the next part comes too
  const plain = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const said = (n) => globalThis.MarginStudy.said(n);
  const titleOf = (n) => plain(n.title) || plain(said(n)[0] && said(n)[0].q) || "Untitled note";
  const longDay = (t) => new Date(t || Date.now()).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const hostOf = (url) => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  };
  const list = (xs) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

  // An answer's parts: paragraphs, a list, a formula or code on its own lines (never split)
  function parts(a) {
    const lines = String(a || "").replace(/\r/g, "").split("\n");
    const out = [];
    let cur = [];
    const flush = () => cur.length && (out.push(cur.join("\n").trim()), (cur = []));
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const fence = /^\s*```/.test(l) ? /^\s*```/ : /^\s*\$\$\s*$/.test(l) ? /^\s*\$\$\s*$/ : /^\s*\\\[\s*$/.test(l) ? /^\s*\\\]\s*$/ : null;
      if (fence) {
        flush();
        const block = [l];
        while (++i < lines.length) {
          block.push(lines[i]);
          if (fence.test(lines[i])) break;
        }
        out.push(block.join("\n").trim());
        continue;
      }
      if (!l.trim()) flush();
      else cur.push(l);
    }
    flush();
    return out.filter(Boolean);
  }
  // Formulas and code in a paragraph, where nothing may be cut: [start, end] of each
  const shut = (t) => [...t.matchAll(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$|`[^`]+`/g)].map((m) => [m.index, m.index + m[0].length]);
  // Where a sentence ends in a paragraph (not inside a formula or code, nor after "e.g." or an
  // initial; Chinese and Japanese write no space after it): the indexes just after it
  function sentenceEnds(t) {
    const no = shut(t);
    const out = [];
    for (const m of t.matchAll(/(?<!\b(?:e\.g|i\.e|vs|cf|approx|Dr|Mr|Mrs|Ms|Fig|Eq|[A-Za-z]))[.!?؟۔।]+["'”’)\]]*(?=\s|$)|[。！？]+["'”’」』）)]*/g)) if (!no.some(([a, b]) => m.index >= a && m.index < b)) out.push(m.index + m[0].length);
    return out;
  }
  const LIST = /^\s*([-*•]|\d+[.)])\s/;
  // The start of a part too long to take whole, in about `room` characters, or "" when nothing fits
  // (unless it `must` give something: nothing else is there yet but what leads in to it). A paragraph keeps its
  // first sentences (or is cut between words, never inside a formula, marked …), a list its first
  // items, code its first lines; a formula on its own lines can't be cut.
  function cutText(p, room, must) {
    const end = sentenceEnds(p).filter((i) => i <= room).pop();
    if (end) return p.slice(0, end);
    if (!must) return "";
    const inside = shut(p).find(([a, b]) => room > a && room < b);
    const head = inside ? p.slice(0, inside[0] < 40 ? inside[1] : inside[0]) : p.slice(0, room + 1).replace(/\s+\S{0,40}$/, "");
    return `${head.trimEnd()} …`;
  }
  function cutList(p, room, must) {
    const items = p.split(/\n(?=\s*(?:[-*•]|\d+[.)])\s)/);
    const kept = [];
    for (const it of items) {
      if ([...kept, it].join("\n").length > room) break;
      kept.push(it);
    }
    return kept.length ? kept.join("\n") : must ? cutText(items[0], room, true) : "";
  }
  function cutCode(p, room, must) {
    const lines = p.split("\n");
    const body = lines.slice(1, lines.length > 1 && /^\s*```\s*$/.test(lines[lines.length - 1]) ? -1 : undefined);
    const kept = [];
    for (const l of body) {
      if ([lines[0], ...kept, l, "…", "```"].join("\n").length > room) break;
      kept.push(l);
    }
    if (!kept.length && !must) return "";
    return [lines[0], ...(kept.length ? kept : body.slice(0, 1)), "…", "```"].join("\n");
  }
  const leadsIn = (p) => /[:：]\s*$/.test(p) || (/^\s*#{1,6}\s/.test(p) && !p.includes("\n"));
  // The key part of an answer: its opening part (and the next ones while it only leads in), up to
  // about 600 characters; a part too long is cut short (above). { text, cut }
  function keyAnswer(a, max = KEY_MAX) {
    const ps = parts(a);
    const out = [];
    let size = 0;
    for (const p of ps) {
      if (size >= ENOUGH && !leadsIn(out[out.length - 1])) break;
      if (size + p.length <= max) {
        out.push(p);
        size += p.length + 2;
        continue;
      }
      const room = max - size;
      const must = out.every(leadsIn); // nothing yet but what leads in to it
      const head = /^\s*```/.test(p) ? cutCode(p, room, must) : /^\s*(\$\$|\\\[)/.test(p) ? (must ? p : "") : LIST.test(p) ? cutList(p, room, must) : cutText(p, room, must);
      if (head) out.push(head);
      break;
    }
    // a heading or a line that leads in ("Here's how:") doesn't end it
    while (out.length > 1 && leadsIn(out[out.length - 1])) out.pop();
    const text = out.join("\n\n").trim();
    return { text, cut: text.replace(/\s+/g, "") !== ps.join("").replace(/\s+/g, "") };
  }

  // One note as a finding: { ref, title, quote, q, a, cut, full, key } (full: the whole answer)
  function finding(n, ref) {
    const [first] = said(n);
    if (!first) return null;
    const k = keyAnswer(first.a);
    return { ref, title: titleOf(n), quote: n.kind === "summary" ? "" : /^`[^]*\n[^]*`$/.test(n.quote) ? n.quote : plain(n.quote), q: plain(first.q), a: k.text, cut: k.cut, full: String(first.a).trim(), key: n.importance === "key" };
  }
  // A chat's findings, in the order you made its notes: { title, from, day, notes }
  function fromChat(chat, key) {
    const m = String(key || "").match(/^margin:(claude|chatgpt|gemini):/);
    const site = m ? m[1] : "web";
    const notes = (Array.isArray(chat && chat.notes) ? chat.notes : []).filter((n) => n && typeof n.id === "string").map((n) => finding(n, `${key}#${n.id}`)).filter(Boolean);
    const last = Math.max(0, ...((chat && chat.notes) || []).map((n) => (n && n.createdAt) || 0)) || (chat && chat.updated) || Date.now();
    return {
      title: plain(chat && (chat.chatTitle || chat.title)) || "My notes",
      from: site === "web" ? `From reading a web page${hostOf(chat && chat.url) ? ` (${hostOf(chat.url)})` : ""}` : `From a chat with ${SITES[site]}`,
      day: longDay(last),
      notes,
    };
  }
  // Which AIs notes came from (a web page's note: the AI that answered it)
  function aisOf(its) {
    const ais = [];
    for (const it of its) {
      const ai = it.chat.site === "web" ? plain(it.note.engine) : SITES[it.chat.site];
      if (ai && !ais.includes(ai)) ais.push(ai);
    }
    return ais.length ? ` with ${list(ais)}` : "";
  }
  // A study session's findings (its notes from every chat, in the order you made them).
  // entries: MarginSessionNotes.notesOf(s, items)
  function fromSession(s, entries) {
    const its = entries.map(({ it }) => it);
    const chats = new Set(its.map((it) => it.chat)).size;
    return {
      title: plain(s && s.name) || "Study session",
      from: `From a study session${chats > 1 ? ` across ${chats} chats` : ""}${aisOf(its)}`,
      day: longDay(s && s.startedAt),
      notes: its.map((it) => finding(it.note, `${it.key}#${it.id}`)).filter(Boolean),
    };
  }
  // A folder's findings (its notes from every chat, in the order you made them).
  // its: the items in it (MarginFolders.gather)
  function fromFolder(name, its) {
    const sorted = [...its].sort((a, b) => (a.at || 0) - (b.at || 0));
    const count = (web) => new Set(sorted.filter((it) => (it.chat.site === "web") === web).map((it) => it.chat)).size;
    const [chats, pages] = [count(false), count(true)];
    const what = [chats && (chats === 1 ? "a chat" : `${chats} chats`), pages && (pages === 1 ? "a web page" : `${pages} web pages`)].filter(Boolean);
    return {
      title: plain(name) || "My notes",
      from: what.length ? `From ${list(what)}${aisOf(sorted)}` : "From your notes",
      day: longDay(Math.max(0, ...sorted.map((it) => it.at || 0)) || Date.now()),
      notes: sorted.map((it) => finding(it.note, `${it.key}#${it.id}`)).filter(Boolean),
    };
  }

  const FOOT = "Made with Margin, notes beside your AI chats";
  const quoteMd = (q) => `> ${q.replace(/\n/g, "\n> ")}`;
  // Each line of an answer outside code, changed by fn
  function outsideCode(a, fn) {
    let code = false;
    return String(a)
      .split("\n")
      .map((l) => (/^\s*```/.test(l) ? ((code = !code), l) : code ? l : fn(l)))
      .join("\n");
  }
  const HEAD = /^(\s*)#{1,6}\s+(.+?)(?:\s+#+)?\s*$/;
  // An answer's own headings as bold lines: the findings are the headings
  const demote = (a) => outsideCode(a, (l) => l.replace(HEAD, "$1**$2**"));
  // An answer without marks that would show as they are in a group chat (its formulas read as typed by then)
  const unmark = (a) => outsideCode(a, (l) => l.replace(HEAD, "$1$2").replace(/\*\*(.+?)\*\*|__(.+?)__/g, "$1$2").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)"));
  // As a Markdown file
  function markdown(doc, notes = doc.notes) {
    const out = [`# ${doc.title}`, "", `_${doc.from} · ${doc.day} · ${notes.length} finding${notes.length === 1 ? "" : "s"}_`, ""];
    notes.forEach((f, i) => {
      out.push(`## ${i + 1}. ${f.title}${f.key ? " ★" : ""}`, "");
      if (f.quote) out.push(quoteMd(f.quote), "");
      out.push(`**${f.q}**`, "", demote(globalThis.MarginMd.signed(f.a)), "");
    });
    out.push("---", `_${FOOT}: [Margin](${SITE_URL})_`);
    return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
  }
  // As plain text, for a group chat: no marks that would show as they are, formulas as you'd type them
  function text(doc, notes = doc.notes) {
    const { inWords, codeIn } = globalThis.MarginMd;
    const out = [`${doc.title}`, `${doc.from}, ${doc.day}`, ""];
    notes.forEach((f, i) => {
      out.push(`${i + 1}. ${inWords(f.title)}${f.key ? " ★" : ""}`);
      const code = codeIn(f.quote);
      if (f.quote) out.push(code == null ? `“${inWords(f.quote)}”` : code);
      out.push(`Q: ${inWords(f.q)}`, `A: ${unmark(inWords(f.a)).replace(/\n{2,}/g, "\n")}`, "");
    });
    out.push(`${FOOT}: ${SITE_URL}`);
    return `${out.join("\n").trim()}\n`;
  }
  // As rich text, for a document (which can't take typeset maths: formulas as you'd type them)
  function html(doc, notes = doc.notes) {
    const { esc, md, dir, inWords, codeIn } = globalThis.MarginMd;
    const say = (s) => esc(inWords(s));
    const out = [`<h1>${esc(doc.title)}</h1>`, `<p><i>${esc(`${doc.from} · ${doc.day}`)}</i></p>`];
    notes.forEach((f, i) => {
      out.push(`<h2${dir(f.title)}>${i + 1}. ${say(f.title)}${f.key ? " ★" : ""}</h2>`);
      const code = codeIn(f.quote);
      if (f.quote) out.push(`<blockquote${dir(f.quote)}>${code == null ? say(f.quote) : `<code>${esc(code).replace(/\n/g, "<br>").replace(/ {2}/g, "&nbsp; ")}</code>`}</blockquote>`);
      out.push(`<p${dir(f.q)}><b>${say(f.q)}</b></p>`, md(f.a, { tex: (t, _, as) => say(as) }));
    });
    out.push(`<p><i>${esc(FOOT)}: <a href="${SITE_URL}">Margin</a></i></p>`);
    return out.join("");
  }

  globalThis.MarginFindings = { SITES, SITE_URL, KEY_MAX, keyAnswer, fromChat, fromSession, fromFolder, markdown, text, html };
})();
