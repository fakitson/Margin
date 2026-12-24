// "Test me" (Study mode): what's asked for, how hard it is, and how the question that comes back is
// read. (When it's asked, and what your answer does to the note: content.js.)
// others: your notes in other chats, [{ n }]. mathRule: how this site's AI has to write a formula.
window.MarginQuiz = {
  create({ others, mathRule }) {
    const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
    // Active recall in the note itself. One tap and the AI asks you one
    // multiple-choice question about this part; tap an answer and the note turns green (Got it)
    // or red (Focus) at once, with a line on why. (Typing an answer works too: the AI checks it.)
    // How hard the next Test me question is, from how you did on this note: each right answer a
    // step harder, one wrong answer the same level again, two wrong in a row a step easier.
    // It starts at the level of your course. (Asking "a harder one" or "an easier one" moves it too.)
    function quizStep(note, nudge = 0) {
      let tests = (note && note.tests) || [];
      // a note's first question starts where you are on its subject (your other notes)
      let step = tests.length ? 0 : subjectStep(note, others());
      // a level you picked (Easy, Course, Exam): the ladder carries on from there
      const from = note && note.testFrom;
      if (from && Number.isFinite(from.step)) [step, tests] = [from.step, tests.slice(from.at || 0)];
      let wrong = 0;
      for (const t of tests) {
        if (t.ok) [step, wrong] = [Math.min(step + 1, 3), 0];
        else if (++wrong >= 2) [step, wrong] = [Math.max(step - 1, -2), 0];
      }
      return Math.max(-2, Math.min(3, step + nudge));
    }
    // Your level on a subject: your Test me answers in other notes on it over the last 30 days,
    // run through the same ladder, kept within a step of course level.
    function subjectStep(note, others) {
      const subject = String((note && note.subject) || "").trim().toLowerCase();
      if (!subject) return 0;
      const since = Date.now() - 30 * 864e5;
      // the level you last picked on this subject, if you picked one, is where a new note starts
      const picked = (others || [])
        .filter((o) => o.n && o.n !== note && (!note.id || o.n.id !== note.id))
        .map((o) => o.n.testFrom)
        .filter((f) => f && Number.isFinite(f.step) && f.when >= since && f.subject === subject)
        .sort((a, b) => b.when - a.when)[0];
      if (picked) return picked.step;
      const tests = (others || [])
        .map((o) => o.n)
        .filter((n) => n && n !== note && (!note.id || n.id !== note.id) && String(n.subject || "").trim().toLowerCase() === subject)
        .flatMap((n) => n.tests || [])
        .filter((t) => t && t.at >= since)
        .sort((a, b) => a.at - b.at);
      if (!tests.length) return 0;
      return Math.max(-1, Math.min(1, quizStep({ tests })));
    }
    const STEP_WORDS = {
      "-2": "clearly easier than my course level: one basic step, the simplest case",
      "-1": "a little easier than my course level",
      0: "at the level of my course",
      1: "a step harder than typical course questions",
      2: "hard: combine it with a second idea, or use an unusual case",
      3: "exam-hard: the hardest kind of question a good exam on this would ask",
    };
    const QUIZ_ASK = (note, nudge = 0) => {
      // another round: a new question, aimed at what you missed last time, as hard as you're ready for
      const asked = note ? note.turns.filter((t) => t.kind === "quiz" && t.a).length : 0;
      const lastCheck = note ? [...note.turns].reverse().find((t) => t.kind === "check") : null;
      const record = ((note && note.tests) || []).slice(-6).map((t) => (t.ok ? "right" : "wrong"));
      const again = asked
        ? `This is another round: ask a NEW question, not one you've asked me before${lastCheck && lastCheck.ok === false ? ", aimed at the point I got wrong last time, from a different angle" : ", on a different aspect or a step further"}. `
        : "";
      const level = `Make it ${STEP_WORDS[quizStep(note, nudge)]}${record.length ? ` (my answers so far on this part, oldest first: ${record.join(", ")})` : ""}, judging my course and level from our chat, and keep it about this part. `;
      return `(${again}${level}Test me on this part with ONE multiple-choice question that checks whether I really understood what I asked about: make me apply it, predict what happens, or pick the right reason, never just recall a sentence from your explanation. ${QUIZ_FORMAT} ${mathRule()} No "Note title:" line.)`;
    };
    // Test me levels you can pick in one tap; the ladder above moves on from the one you pick.
    const TEST_LEVELS = [
      { name: "Easy", step: -1 },
      { name: "Course", step: 0 },
      { name: "Exam", step: 3 },
    ];
    const levelBucket = (step) => (step <= -1 ? 0 : step >= 2 ? 2 : 1);
    const QUIZ_FORMAT = `Keep it quick: a short question, then 3 or 4 short options, each on its own line, labelled A), B), C), D). The wrong options should be the mistakes people really make with this idea, not silly ones, and exactly one option is right. Then on its own line write "Answer:" and just the letter (like "Answer: B"), and on the next line "Why:" and one sentence on why it's right (and what the tempting wrong one misses). Write all of it in the language of our conversation, only the labels "Answer:" and "Why:" just like that. Nothing else: no hints, no preamble.`;
    // A "Test me" answer, line by line, read the ways Claude, ChatGPT and Gemini really write a
    // multiple-choice question, not only the asked format: options as "A)", "A.", "(A)", "A:",
    // "**A)**", "- a)", or all on one line; the answer as "Answer: B", "**Correct answer:** (B) …",
    // "The answer is B"; the reason as "Why:", "Explanation:" or just a sentence after the answer.
    // Each line comes back with its kind: opt (k, text), answer (key, rest), why (text), meta (a
    // "Note title:" or "Importance:" line the AI added anyway), more (an option's indented second
    // line), blank or text. t is the line's bare words, raw the line as written.
    function mcLines(text) {
      const LETTERS = "ABCDE";
      // the bare words of a line: no quote marks, bullet, heading #s, emoji or bold at its start
      const bare = (s) => s.replace(/^[\s>]*(?:[-•+*]\s+)?(?:#{1,6}\s+)?(?:\p{Extended_Pictographic}\uFE0F?\s*)?[*_~]*\s*/u, "");
      // bold or italics left open at the end ("**A) text**" lost its first "**" with the letter)
      const tidy = (s) => {
        s = s.trim();
        for (const mk of ["**", "__", "*", "_"]) if (s.endsWith(mk) && s.split(mk).length % 2 === 0) s = s.slice(0, -mk.length).trim();
        return s.replace(/^[*_]+(?=\s)/, "").trim();
      };
      const OPT = /^[(\[]?([A-Ea-e])(?:[)\]]|[.:](?=[*_]*\s))[*_]*\s*(\S.*)$/;
      // "Answer: B", "Correct answer: (B)", "The answer is **B**", "Correct option - B"
      const ANS = /^(?:the\s+)?(?:(?:correct|right|best)\s+(?:answer|option|choice)|answer)(?:\s+key)?[*_]*\s*(?:([:：=]|[-–—])|(is)\b)[*_]*\s*(.*)$/i;
      // "Why:", "**Explanation:**", "Why B is right:"
      const WHY = /^(?:why|explanation|explained|reason(?:ing)?|rationale)\b[^:：?\n]{0,25}?[*_]*\s*[:：][*_]*\s*(.*)$/i;
      const META = /^(?:note\s*title|title|importance|subject|topic|tags?|difficulty)[*_]*\s*[:：]/i;
      // the letter at the start of what follows "Answer:": "B", "(B)", "**B)** …", "option B". sep is
      // what came right after it: after ")" the words are the option's, after "." or "—" the reason
      const letterOf = (rest) => {
        const s = rest.replace(/^[*_\s"'“(\[]*(?:(?:option|choice|letter)\s+)?[*_(\[]*/i, "");
        const m = s.match(/^([A-Ea-e])(?=\s*$|[)\].:,;*_]|\s+[-–—(])/);
        if (!m) return null;
        const sep = s.slice(1).match(/^[)\].:,;*_\s—–-]*/)[0];
        return { key: m[1].toUpperCase(), sep, after: s.slice(1 + sep.length) };
      };
      // a right answer marked on the option itself ("C) It doubles ✅")
      const MARKED = /\s*(?:✅|✔️?|☑️?|\(correct(?: answer)?\)|←\s*correct)(?=[\s*_]*$)/i;
      const rows = [];
      let lastKind = "";
      const push = (raw) => {
        const t = bare(raw);
        let m;
        let row;
        if (!t.trim()) row = { kind: "blank" };
        else if (/^\s{2,}\S/.test(raw) && (lastKind === "opt" || lastKind === "more") && !OPT.test(t)) row = { kind: "more", text: tidy(t) };
        else if (META.test(t)) row = { kind: "meta" };
        else if ((m = t.match(WHY))) row = { kind: "why", text: tidy(m[1]) };
        else if ((m = t.match(ANS)) && (m[1] || letterOf(m[3]))) {
          const l = letterOf(m[3]);
          row = { kind: "answer", key: l ? l.key : null, sep: l ? l.sep : "", rest: tidy(l ? l.after : m[3]) };
        } else if ((m = t.match(OPT))) {
          const right = MARKED.test(m[2]);
          row = { kind: "opt", k: m[1].toUpperCase(), low: m[1] !== m[1].toUpperCase(), text: tidy(m[2].replace(MARKED, "")).replace(/\s+[—–-]$/, ""), right };
          if (right) raw = raw.replace(MARKED, "");
        } else row = { kind: "text" };
        row.raw = raw;
        row.t = t;
        rows.push(row);
        if (row.kind !== "blank") lastKind = row.kind;
      };
      const lines = String(text || "").split("\n");
      // options already one per line: never split a line of them again ("A) Both (A) and (B)")
      const ownLines = lines.some((l) => /^[bB]$/.test((bare(l).match(OPT) || [])[1] || ""));
      for (const line of lines) {
        // options all on one line ("A) x  B) y  C) z"), maybe after the question: one per line.
        // Only as A, B, C… in order, so a stray "a." in a sentence never splits it.
        const at = [];
        if (!ownLines)
          for (const m of line.matchAll(/(^|\s)[*_]*[(\[]?([A-Ea-e])[)\].][*_]*\s+/g)) {
            const k = m[2];
            const up = k === k.toUpperCase();
            if (k.toUpperCase() !== LETTERS[at.length] || (at.length && up !== at[0].up) || (!up && !m[0].includes(")"))) continue;
            at.push({ i: m.index + m[1].length, up });
          }
        let parts = [line];
        if (at.length >= 2) {
          parts = at.map((p, j) => line.slice(p.i, j + 1 < at.length ? at[j + 1].i : undefined));
          if (line.slice(0, at[0].i).trim()) parts.unshift(line.slice(0, at[0].i));
        }
        for (const p of parts) {
          // "D) It doubles   **Answer: B**": the answer on its own line
          const cut = OPT.test(bare(p)) ? p.search(/\s[*_]*(?:the\s+)?(?:correct\s+)?answer[*_]*\s*(?:[:：]|is\s+[*_(]*[A-Ea-e]\b)/i) : -1;
          if (cut > 0) {
            push(p.slice(0, cut));
            push(p.slice(cut + 1));
          } else push(p);
        }
      }
      return rows;
    }
    // A multiple-choice question in a "Test me" answer: the question, its options, which one is
    // right and why (those two lines are never shown until you pick). null if it isn't one.
    function mcOf(text) {
      const rows = mcLines(text);
      // the options: the first run of A, B, C… (blank lines between are fine). An "A." that no
      // "B" follows was part of the question ("A. Smith said…").
      let run = null;
      let best = null;
      rows.forEach((r, i) => {
        if (best) return;
        if (r.kind === "opt" && r.k === "A") {
          if (run && run.opts.length >= 2) return (best = run);
          run = { from: i, to: i, low: r.low, opts: [r] };
        } else if (run && r.kind === "opt" && r.k === "ABCDE"[run.opts.length] && r.low === run.low) {
          run.opts.push(r);
          run.to = i;
        } else if (run && r.kind === "more" && run.to === i - 1) {
          run.opts[run.opts.length - 1].text += ` ${r.text}`;
          run.to = i;
        } else if (r.kind !== "blank") {
          if (run && run.opts.length >= 2) best = run;
          run = null;
        }
      });
      if (!best && run && run.opts.length >= 2) best = run;
      if (!best) return null;
      const opts = best.opts.map((o) => ({ k: o.k, text: o.text }));
      const plain = (s) => norm(String(s || "").replace(/[*_`]/g, "")).toLowerCase();
      const bareLetter = (s) => String(s || "").replace(/[*_\s]/g, "").match(/^\(?([A-Ea-e])\)?[.)]?$/);
      // which one is right: the answer line's letter, a letter on the line after a bare "Answer:",
      // the option the answer line names in words, or else the one option marked ✅
      let key = null;
      let at = -1;
      let inline = "";
      for (let i = 0; i < rows.length && !key; i++) {
        const r = rows[i];
        if (r.kind !== "answer") continue;
        at = i;
        key = r.key;
        let rest = r.rest;
        if (!key && !rest) {
          const next = rows.slice(i + 1).find((x) => x.kind !== "blank");
          const m = next && (next.kind === "opt" ? [next.raw, next.k] : bareLetter(next.raw));
          if (m) key = m[1].toUpperCase();
        } else if (!key) {
          const o = opts.find((x) => plain(rest).startsWith(plain(x.text).replace(/[.!]+$/, "")));
          key = o ? o.k : (rest.match(/\(([A-E])\)/) || [])[1] || null;
          rest = "";
        } else if (rest && /[)\]]/.test(r.sep)) {
          // "Answer: B) It drops to an eighth, because…": the option's own words aren't the reason
          const o = opts.find((x) => x.k === key);
          const p = rest.replace(/[*_`]/g, "");
          if (o && p.toLowerCase().startsWith(plain(o.text))) rest = p.slice(plain(o.text).length);
          else rest = (rest.match(/\s[—–-]\s(.*)$|[.;]\s+(\S.*)$|,\s*((?:because|since|as)\b.*)$/i) || []).slice(1).find(Boolean) || "";
        }
        rest = rest.replace(/^[\s).,;:*_—–-]+/, "").replace(/^(?:why|explanation|reason)[*_]*\s*[:：][*_\s]*/i, "");
        inline = rest && rest[0].toUpperCase() + rest.slice(1);
      }
      if (!key) {
        const marked = best.opts.filter((o) => o.right);
        if (marked.length === 1) key = marked[0].k;
      }
      if (!key || !opts.some((o) => o.k === key)) return null;
      // why: the "Why:" line and what follows it, else what the answer line said after the
      // letter, else the sentences after the answer and the options; never a "Note title:" line
      const tail = (from) => {
        const out = [];
        for (const r of rows.slice(from)) {
          if (r.kind === "meta") break;
          if (r.kind === "text" || r.kind === "more" || r.kind === "opt") out.push(norm(r.t));
        }
        return out;
      };
      let why = "";
      const w = rows.findIndex((r) => r.kind === "why");
      if (w >= 0) why = [rows[w].text, ...tail(w + 1)].filter(Boolean).join(" ");
      else if (inline) why = inline;
      else if (at >= 0) why = tail(Math.max(at, best.to) + 1).join(" ");
      for (const mk of ["**", "__", "*", "_"]) if (why.endsWith(mk) && why.split(mk).length % 2 === 0) why = why.slice(0, -mk.length);
      why = why.trim();
      // the question: what came before the options, without a "Question:" label, a heading's #s,
      // a "Quick check" heading or a "Here's a question…" preamble
      const stem = rows
        .slice(0, best.from)
        .filter((r) => ["text", "opt", "more", "blank"].includes(r.kind))
        .map((r) => r.raw.replace(/^\s*#{1,6}\s+/, "").replace(/^\s*1[.)]\s+(?=\S)/, "").replace(/^([*_]*)(?:question|q)\s*\d*\s*[:.]\s*(?:\1)?\s*(.*)$/i, (all, mk, rest) => (mk && rest.endsWith(mk) ? mk + rest : rest)))
        .filter((l) => !/^[\s#*_>]*(?:(?:quick|knowledge|understanding)\s+check|check\s+yourself|quiz(?:\s+time)?|test(?:\s+question)?|question(?:\s*\d+)?|multiple[- ]choice(?:\s+question)?|-{3,}|\*{3,}|_{3,})[\s*_:.!]*$/i.test(l))
        .filter((l) => !/^\s*(?:here'?s|here\s+is|ok(?:ay)?|sure|great|let'?s)\b.{0,80}\b(?:question|quiz|test)\b[^?]*[:.!]\s*$/i.test(l));
      return { stem: stem.join("\n").trim(), opts, key, why };
    }
    // What a "Test me" question shows while it streams (or when it isn't multiple choice): the
    // question and its options, never the answer or why, nor a line still on its way to becoming
    // one ("Ans", "**Correct ans", "Explan"). Whatever comes after the options is held back too.
    function quizShown(text, live) {
      const rows = mcLines(text);
      const out = [];
      let run = 0; // options so far in this run
      let shown = 0; // options shown
      let hide = false; // past the answer, the why, or the end of the options
      let early = false; // the answer came first, before any option
      let why = false;
      // words an answer or why line starts with
      const LABELS = ["the correct answer is", "the right answer is", "the answer is", "correct answer", "correct option", "correct choice", "right answer", "best answer", "answer", "why", "explanation", "reason", "rationale", "because", "note title", "importance", "subject"];
      rows.forEach((r, i) => {
        if (r.kind === "answer" || r.kind === "why") {
          if (!hide) early = !shown;
          hide = true;
          why = why || r.kind === "why";
          return;
        }
        if (r.kind === "meta") return;
        if (r.kind === "opt") {
          run = r.k === "A" ? 1 : run + 1;
          // the answer came first and the options after it: those are still the question
          if (!hide || (early && !why)) {
            // while it streams, the start of an answer on the option's own line ("C) x   **Ans") waits
            const m = live && i === rows.length - 1 && r.raw.match(/(?:\s{2,}|\s+[*_]+|\s+[—–-]\s*)[*_]*([A-Za-z ]*)$/);
            if (m && LABELS.some((w) => w.startsWith(m[1].trim().toLowerCase()))) {
              out.push(r.raw.slice(0, m.index));
              shown++;
              return;
            }
            out.push(r.raw);
            shown++;
          }
          return;
        }
        if (r.kind === "more" && run && !hide) return out.push(r.raw);
        if (r.kind === "blank") return hide || out.push("");
        if (run >= 2) hide = true;
        run = 0;
        if (hide) return;
        // the last line while it streams: held back while it could still become an answer line
        if (live && i === rows.length - 1) {
          const tail = norm(r.t.replace(/[*_~]/g, "")).replace(/[\s(:]+$/, "").toLowerCase();
          if (!tail || LABELS.some((w) => w.startsWith(tail))) return;
        }
        out.push(r.raw);
      });
      while (out.length && !out[out.length - 1].trim()) out.pop();
      return out.join("\n");
    }
    // A turn's answer as you see it: a Test me question never shows its answer early
    const asShown = (t, live) => (t.kind === "quiz" || (t.maybeQuiz && mcOf(t.a)) ? quizShown(t.a, live) : t.a);
    const CHECK_ASK = (answer) =>
      `My answer: ${answer}\n\n(Check my answer to your test question. Start with exactly "✓ Right." or "✗ Not quite." Then in 1 to 3 short sentences: what I got right, what's missing or wrong, and the right answer if I missed it. If what I wrote is a question rather than an answer, start with "?" and just answer it. ${mathRule()} No "Note title:" line.)`;
    // How the check went: true (right), false (not quite), null (it answered a question instead)
    const verdict = (a) => {
      const first = String(a || "").replace(/^[\s>*_#]+/, "").slice(0, 40);
      if (/^(✓|✔|✅|right\b|correct\b|yes\b|exactly\b)/i.test(first)) return true;
      if (/^(✗|✘|❌|not quite|not right|not yet|incorrect|wrong|no\b|partly|partially|almost|close\b|nearly)/i.test(first)) return false;
      return null;
    };

    return {
      quizStep, subjectStep, QUIZ_ASK, QUIZ_FORMAT, CHECK_ASK, TEST_LEVELS, levelBucket, mcOf,
      quizShown, asShown, verdict,
    };
  },
};
