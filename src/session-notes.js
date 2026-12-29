// Session notes (IDEAS step 10, part 2: the "final boss note"). One request to the AI turns a
// session's notes (the lines you highlighted, your questions, the answers, and where you got
// stuck) into proper notes to revise from: the key ideas first, a part per topic, what you got
// stuck on explained again, and a few questions to check yourself. Asked by the background worker,
// of the AI you used most in the session; saved with the session (sessions.js: summary), shown on
// your notes page and written to the backup folder. Shared by the background, the notes page and
// the backup (load study.js first).
(() => {
  if (globalThis.MarginSessionNotes) return;
  const SITES = ["claude", "chatgpt", "gemini"];
  const NAMES = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
  const BUDGET = 22000; // characters of notes in one request at most (well within every site's limit)
  const plain = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const said = (n) => globalThis.MarginStudy.said(n);
  const clip = (s, n) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S{0,40}$/, "")} […]` : s);

  // The session's notes as they are now, in the order you made them: [{ it, at }] (it: an item of
  // MarginFolders.gather). Notes deleted since are left out.
  function notesOf(s, items) {
    const byRef = new Map(items.map((it) => [`${it.key}#${it.id}`, it]));
    const out = [];
    for (const ref of (s && s.notes) || []) {
      const it = byRef.get(`${ref.key}#${ref.id}`);
      if (it && said(it.note).length) out.push({ it, at: ref.at || it.at });
    }
    return out;
  }

  // The AI you used most in the session (a note on a website counts for the AI that answered it);
  // on a tie, the one you used last. null: none to tell (Margin's usual one answers).
  function engineFor(list) {
    const count = new Map();
    let latest = null;
    for (const { it } of list) {
      const site = SITES.includes(it.chat.site) ? it.chat.site : SITES.find((k) => NAMES[k] === it.note.engine) || null;
      if (!site) continue;
      count.set(site, (count.get(site) || 0) + 1);
      latest = site;
    }
    const top = [...count.entries()].sort((a, b) => b[1] - a[1] || (b[0] === latest) - (a[0] === latest))[0];
    return top ? top[0] : null;
  }

  // One note, for the AI: where it's from, the line, each question and its answer, and (when you
  // found it hard) why Margin thinks so. Answers are cut to `cap` characters.
  function noteText(it, i, cap) {
    const n = it.note;
    const hard = globalThis.MarginStudy.struggle(n);
    const why = hard.stuck && hard.why.length ? ` [STUCK: ${hard.why.join(", ").replace(/\byou\b/g, "I")}]` : hard.stuck ? " [STUCK]" : "";
    const from = it.chat.site === "web" ? `a web page, ${plain(it.chat.title)}` : `${plain(it.chat.title)} (${NAMES[it.chat.site]})`;
    const out = [`### Note ${i + 1}: ${plain(n.title) || "Untitled"}${why}`, `From: ${from}${plain(n.topic) ? ` · Topic: ${plain(n.topic)}` : ""}`];
    const code = /^`[^]*\n[^]*`$/.test(n.quote); // (lines of code: as they are)
    if (plain(n.quote) && n.kind !== "summary") out.push(code ? `Highlighted:\n${n.quote.slice(0, 1600)}` : `Highlighted: "${clip(plain(n.quote), 600)}"`);
    for (const t of said(n)) out.push(`Q: ${t.on ? `(about "${clip(plain(t.on), 200)}") ` : ""}${clip(plain(t.q), 500)}`, `A: ${clip(String(t.a).trim(), cap)}`);
    return out.join("\n");
  }

  const MATH = "Write formulas in LaTeX as \\(...\\) inline and \\[...\\] on their own line (never $), with balanced braces, never in a code block.";
  // The request: what to make, then the notes. A long session fits by cutting long answers first,
  // then (if it must) leaving out its earliest notes.
  function prompt(s, list, o = {}) {
    const budget = o.budget || BUDGET;
    const day = o.day || new Date(s.startedAt || Date.now()).toDateString();
    let cap = budget;
    let blocks = [];
    for (;;) {
      blocks = list.map(({ it }, i) => noteText(it, i, cap));
      const size = blocks.reduce((a, b) => a + b.length + 2, 0);
      if (size <= budget || cap <= 400) break;
      cap = Math.max(400, Math.floor(cap * 0.6));
    }
    let left = 0;
    while (blocks.length > 1 && blocks.reduce((a, b) => a + b.length + 2, 0) > budget) {
      blocks.shift();
      left++;
    }
    return [
      `These are my notes from a study session, "${plain(s.name)}" (${day}). Each note is a line I highlighted in a chat with an AI, what I asked about it, and the answer. Notes marked STUCK are ones I found hard.`,
      "",
      "Turn them into my session notes: proper notes to revise from, not one long summary.",
      "",
      '- Start with "## Key ideas": the 3 to 6 most important ideas, one line each.',
      '- Then one "## " section per topic, in the order that\'s best to learn them. Short paragraphs and lists. Keep the definitions, formulas and steps that matter; leave out repeats.',
      '- Where I got stuck, start a paragraph with "**Stuck:**", then explain that point again, simply, with a small example if it helps.',
      '- End with "## Check yourself": 3 to 5 short questions on the key ideas, without the answers.',
      "- Use only what's in my notes, in the language they're in. No title, no preamble, nothing about this request. No tables.",
      `- ${MATH}`,
      '- On the very last line, write "Subject: " and the subject these notes belong to, in one to three words (like Thermodynamics).',
      "",
      `My notes${left ? ` (the last ${blocks.length}; ${left} earlier ${left === 1 ? "one is" : "ones are"} left out)` : ""}:`,
      "",
      blocks.join("\n\n"),
    ].join("\n");
  }

  // The answer, tidied: what it says, and the subject from its last line. A word before the notes
  // ("Here are your session notes:"), a title or a closing rule are dropped.
  function parse(answer) {
    const lines = String(answer || "").replace(/\r/g, "").split("\n");
    let subject = "";
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const last = lines.length ? /^[\s>*_#]*subject\s*[:：]\s*(.+)$/i.exec(lines[lines.length - 1]) : null;
    if (last) {
      subject = plain(last[1].replace(/[*_`"“”]/g, "")).replace(/[.:;,]+$/, "").slice(0, 60);
      lines.pop();
    }
    // (an answer read from ChatGPT's or Gemini's page has its headings as bold lines: headings again)
    let text = lines
      .join("\n")
      .trim()
      .replace(/^\*\*([^*\n]{1,80}?[^*\n:])\*\*[ \t]*$/gm, "## $1");
    const first = text.search(/^#{1,3}\s/m);
    const before = first > 0 ? text.slice(0, first).trim() : "";
    if (before && before.length <= 240 && !/\n\s*\n/.test(before)) text = text.slice(first);
    text = text.replace(/^#\s[^\n]*\n+/, ""); // (a title: the page has its own)
    text = text.replace(/\n+\s*(?:-{3,}|\*{3,}|_{3,})\s*$/, "").trim();
    return { text, subject };
  }

  // As a Markdown file: the session's name, when and by whom, then the notes.
  function markdown(s, sum, day) {
    const by = NAMES[sum.engine] ? ` · written by ${NAMES[sum.engine]}` : "";
    return `# ${plain(s.name)}\n\n_Session notes · ${day}${by}_\n\n${globalThis.MarginMd.signed(sum.text).trim()}\n`;
  }

  globalThis.MarginSessionNotes = { BUDGET, NAMES, notesOf, engineFor, noteText, prompt, parse, markdown };
})();
