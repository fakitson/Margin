// Where you struggled, read from what you did: shared by the study sheet (sheet.js) and the
// notes themselves (content.js), which tell the AI what you've found hard so its answers build on it.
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
  globalThis.MarginStudy = { said, CHIPS, CONFUSED, struggle };
})();
