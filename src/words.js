// What Margin says to an AI, and how it reads the lines at the end of an answer: the same in chats
// (content.js) and on websites (page.js), and loaded before them.
globalThis.MarginWords = (() => {
  const { bare, wordsIn } = globalThis.MarginMd;
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const JUST_ENTER = "Explain this."; // Enter without a question…
  const MEANS_Q = "What does this mean here?"; // …about a word or two
  // A question with more than one line (code, a list) goes to the AI just as you typed or pasted it. As a
  // name for the note, and in lists, it's one line: turn.q, with turn.typed beside it.
  const asTyped = (s) => {
    const text = String(s || "").replace(/\r\n?/g, "\n").replace(/^(?:[^\S\n]*\n)+|\s+$/g, "");
    return text.includes("\n") ? text.replace(/[^\S\n]+$/gm, "").replace(/\n{4,}/g, "\n\n\n") : norm(text);
  };
  const newTurn = (q, extra) => ({ q: norm(q), a: "", ...(q.includes("\n") ? { typed: q } : {}), ...extra });
  const joined = (a, b) => [a, b].filter(Boolean).join(/\n/.test(a + b) ? "\n" : " ");
  const typedOf = (t) => (typeof t.typed === "string" && t.typed) || t.q;
  const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // ---------- follow-ups ----------
  // How long an answer should be: Brief (unless you say otherwise), Normal, Detailed
  const FOLLOW_BY_LEN = ["One or two sentences (a few short lines for a step in a derivation, proof or calculation), unless I'm asking for more.", "As short as this question allows.", "Explain it thoroughly, step by step."];
  // "More detail" is more, however short your notes are set: a Brief note opens up into a proper
  // explanation, the others go through it step by step.
  const WANTS_MORE = /^(?:(?:can you |please |pls )?(?:(?:give me|go into|in|with|some|a bit) )*more details?|explain (?:(?:it|this|that) )?in (?:more )?detail|(?:go )?deeper|longer|elaborate|expand(?: on (?:it|this|that))?|(?:tell me |say )?more)(?: please| pls)?[.!?]*$/i;
  const MORE_BY_LEN = [
    "Go deeper than before: the steps and the why, with a small example if it helps, up to about 150 words.",
    "Go through it step by step, with a small example if it helps, up to about 300 words.",
    "Go through it step by step, with a small example if it helps, up to about 300 words.",
  ];
  const wantsMore = (q) => WANTS_MORE.test(norm(q));
  // about: "part" or "picture"; len: 0, 1, 2; ours: Margin wrote the question, so it says nothing about your language
  const followRule = (q, { about = "part", len = 0, ours = false } = {}) =>
    `(Still about the same ${about}. ${(wantsMore(q) ? MORE_BY_LEN : FOLLOW_BY_LEN)[len]}${ours ? " Stay in the language of your last answer." : ""} Then end with a fresh "Note title:" line, 2 to 6 words, covering everything this note has answered so far.)`;

  // ---------- the last lines of an answer: what the note is called, and what it's about ----------
  // They're taken off the answer (study: Study mode's two as well). While it streams, a last line that is still
  // on its way to becoming one ("Note ti") is held back too, so it never flashes up.
  const TITLE_LINE = /^[\s>*_#-]*note\s*title\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  const SUBJECT_LINE = /^[\s>*_#-]*subject\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  const IMPORTANCE_LINE = /^[\s>*_#-]*importance\s*[*_]*\s*[:：]\s*[*_"]*\s*(key|useful|detail)\b.*$/i;
  const TOPIC_LINE = /^[\s>*_#-]*topic\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  function splitTitle(text, streaming, study = true) {
    const lines = String(text || "").replace(/\s+$/, "").split("\n");
    // the "Importance: …" line, a few lines from the end (while streaming: held back as it comes)
    let importance = "";
    let held = false; // a line on its way, held back while it streams
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 6; i--) {
      const m = study && lines[i].match(IMPORTANCE_LINE);
      if (m) {
        importance = m[1].toLowerCase();
        lines.splice(i, 1);
        break;
      }
    }
    if (study && !importance && streaming && lines.length > 1) {
      const tail = lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").replace(/\s+/g, " ").toLowerCase();
      if (tail && ("importance:".startsWith(tail) || /^importance\s*[:：]/.test(tail))) [held] = [true, lines.pop()];
    }
    // the "Topic: …" line (what in the subject this is about), the same way
    let topic = "";
    for (let i = lines.length - 1; i > 0 && i >= lines.length - 6; i--) {
      const m = study && lines[i].match(TOPIC_LINE);
      if (m) {
        topic = bare(m[1]).slice(0, 40);
        lines.splice(i, 1);
        break;
      }
    }
    if (study && !topic && streaming && lines.length > 1) {
      const tail = lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").replace(/\s+/g, " ").toLowerCase();
      if (tail && ("topic:".startsWith(tail) || /^topic\s*[:：]/.test(tail))) [held] = [true, lines.pop()];
    }
    if (topic) topic = topic[0].toUpperCase() + topic.slice(1);
    let title = "";
    let subject = "";
    let cut = !!(importance || topic || held);
    let at = -1; // where the title line was
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 4; i--) {
      const m = lines[i].match(TITLE_LINE);
      if (m) {
        title = m[1];
        lines.splice(i, 1);
        cut = true;
        at = i;
        break;
      }
    }
    const tailOf = () => lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").replace(/\s+/g, " ").toLowerCase();
    if (!cut && streaming && lines.length > 1 && tailOf() && "note title:".startsWith(tailOf())) {
      lines.pop();
      cut = true;
    }
    // the "Subject: …" line right before the title, or right after it; without a title, the last line
    let j = at >= 0 ? at - 1 : lines.length - 1;
    while (j > 0 && !lines[j].trim()) j--;
    if (at >= 0 && !(j > 0 && SUBJECT_LINE.test(lines[j]))) {
      for (j = at; j < lines.length && !lines[j].trim(); ) j++;
      if (j >= lines.length) j = -1;
    }
    const sm = j > 0 && lines[j].match(SUBJECT_LINE);
    if (sm) {
      subject = at >= 0 || !streaming ? bare(sm[1]).replace(/[\\/:*?"<>|#\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) : "";
      lines.splice(j, 1);
      cut = true;
    } else if (streaming && lines.length > 1 && tailOf() && "subject:".startsWith(tailOf())) {
      lines.pop();
      cut = true;
    }
    if (cut) while (lines.length && /^\s*(?:[-*_]\s*)*$/.test(lines[lines.length - 1])) lines.pop(); // blank lines and a --- rule before it
    title = bare(title).slice(0, 70);
    if (wordsIn(title) < 2) title = ""; // one bare word says nothing: keep the note's last good title
    if (title) title = title[0].toUpperCase() + title.slice(1);
    if (subject) subject = subject[0].toUpperCase() + subject.slice(1);
    return { body: cut ? lines.join("\n") : String(text || ""), title, subject, importance, topic };
  }

  return { JUST_ENTER, MEANS_Q, asTyped, newTurn, joined, typedOf, today, FOLLOW_BY_LEN, MORE_BY_LEN, wantsMore, followRule, splitTitle };
})();
