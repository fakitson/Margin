// Study mode, and where you struggled (read from what you did): shared by the notes themselves
// (content.js, which tells the AI what you've found hard so its answers build on it), the study
// sheet (sheet.js), Margin's icon (background.js) and Settings (popup.js).
(() => {
  if (globalThis.MarginStudy) return;
  const said = (n) => (n.turns || []).filter((t) => t && t.a && t.kind !== "quiz" && t.kind !== "check");
  // Where you struggled, read from what you did, with nothing to tick: you said you didn't get it,
  // kept asking your own questions about it, answered a Test me wrong, or marked it red. The
  // one-tap buttons (Simpler, More detail, Examples, Why?) don't count: people tap Simpler to get
  // it shorter, not because they're lost.
  const CHIPS = /^(simpler|more detail|examples?|why\??|where'?s this from\??|explain (it |this |that )?(more )?simply\.?|give (me )?an example\.?|give me a simple, everyday example of it\.?|what does this mean here\??|why does (this|it) matter\??|is that true\? what'?s the evidence(, and is anything one-sided or missing)?\??|give me the background i need to follow this.*|summarise this page\.?|test me)$/i;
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
  // Study mode (Settings): one switch for everything that's for studying. Off as you download
  // Margin: double-click a line, get a short note beside it, and that's it. Each of its parts
  // (colours, Test me, flashcards) can be turned off again. If you had one of those on before
  // there was one switch, Study mode is on for you, with what you had.
  const PARTS = ["colors", "quiz", "cards"];
  const picked = (r) => (r && r.studyPick && typeof r.studyPick === "object" ? r.studyPick : {});
  function mode(r) {
    const pick = picked(r);
    const on = r && typeof r.studyMode === "boolean" ? r.studyMode : PARTS.some((k) => pick[k] === true);
    return { on, ...Object.fromEntries(PARTS.map((k) => [k, on && pick[k] === true])) };
  }
  // Study sessions and Test me needed no switch before there was one: with either in use, an update
  // turns Study mode on (background.js). r: everything Margin has saved.
  const used = (r) =>
    !!(r.sessions && r.sessions.list && r.sessions.list.length) ||
    Object.keys(r).some((k) => k.startsWith("margin:") && r[k] && Array.isArray(r[k].notes) && r[k].notes.some((n) => n && n.tests && n.tests.length));
  // What to save when the switch is flipped: the first time it's turned on, all its parts come with it
  const flip = (r, on) => ({ studyMode: !!on, ...(on && !PARTS.some((k) => picked(r)[k] === true) ? { studyPick: { colors: true, quiz: true, cards: true } } : {}) });
  globalThis.MarginStudy = { said, CHIPS, CONFUSED, struggle, PARTS, mode, used, flip };
})();
