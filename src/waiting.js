// While Margin waits for an answer: a few easy words that move on as it goes, like the AIs' own
// "Thinking…", so you can tell roughly how far along it is: just started, thinking, nearly there,
// taking longer than usual. "Usual" is learnt on this device from each AI's last answers (how long
// until the first words came). Once the words start arriving, the answer itself shows.
// Shared by the chats (content.js, and the notes list through it) and websites (page.js); pure,
// so the tests can run it.
(() => {
  if (globalThis.MarginWaiting) return;
  const KEY = "waitTimes"; // { "<engine>": [ms to the first words, …], newest last }
  const KEEP = 12; // answers remembered for each AI
  const USUAL = { claude: 6000, "claude-helper": 10000, chatgpt: 9000, gemini: 8000 }; // before Margin has learnt
  const EVERY = 3500; // a new phrase this often, within the same stretch

  // The first words say what's being done; then the same stretches for everything.
  // [first stretch, second stretch] for each kind of question (null: nothing special)
  const KIND = {
    line: ["Reading your line…", null],
    follow: ["Mulling it over…", null],
    simpler: ["Finding a simpler way…", "Making it simple…"],
    detail: ["Digging into the details…", "Going a level deeper…"],
    test: ["Writing you a question…", "Picking good wrong answers…"],
    check: ["Checking your answer…", "Marking it…"],
    summary: ["Reading the whole page…", "Picking out what matters…"],
    picture: ["Looking at the picture…", "Taking a closer look…"],
    maths: ["Doing the maths…", "Checking the algebra…"],
    code: ["Reading the code…", "Tracing it through…"],
  };
  // [until this share of the usual wait, words]
  const STRETCHES = [
    [0.3, ["On it…"]],
    [0.75, ["Thinking it through…", "Connecting the dots…", "Untangling it…", "Making it make sense…"]],
    [1.2, ["Almost there…", "Putting it into words…", "Nearly ready…"]],
    [3, ["Taking its time…", "A thorough one, this…", "Still on it…"]],
    [Infinity, ["Hang tight…", "Worth the wait, hopefully…", "Still going. Big question!"]],
  ];
  const turn = (xs, seed) => xs.map((_, i) => xs[(i + seed) % xs.length]);

  // What kind of question it is, for the first words. o: { turnKind, quiz, noteKind, q, quote, follow }
  function kindOf(o) {
    if (o.turnKind === "quiz" || o.quiz) return "test";
    if (o.turnKind === "check") return "check";
    if (o.noteKind === "summary" && !o.follow) return "summary";
    if (o.noteKind === "picture" && !o.follow) return "picture";
    const q = String(o.q || "").trim();
    if (/^(simpler|explain (it )?more simply)\b/i.test(q)) return "simpler";
    if (/^more detail\b/i.test(q)) return "detail";
    if (o.follow) return "follow";
    const line = String(o.quote || "");
    if (/[{};]\s*$|=>|\b(function|def|return|const|let|var|class|import|public|void)\b/.test(line)) return "code";
    if (/[=∫∑√∂∞≤≥≈±×÷^]|\\[a-zA-Z]+|\$|\b(d[a-z]\/d[a-z]|sin|cos|tan|log|ln|lim)\b/.test(line)) return "maths";
    return "line";
  }

  // The words for now: kind, how long it has waited (ms), the usual wait (ms), and a number that
  // varies the order between notes
  function say(kind, waited, usual, seed = 0) {
    const u = Math.max(1000, usual || 0);
    const k = KIND[kind] || KIND.line;
    let from = 0;
    for (let i = 0; i < STRETCHES.length; i++) {
      const [upto, pool] = STRETCHES[i];
      if (waited / u < upto) {
        const words = i === 0 ? [k[0], ...pool] : i === 1 ? [k[1], ...turn(pool, seed)].filter(Boolean) : turn(pool, seed);
        return words[Math.floor(Math.max(0, waited - from * u) / EVERY) % words.length];
      }
      from = upto;
    }
    return "Hang tight…";
  }

  // How long the first words usually take with this AI (the middle of its last answers), and a
  // little longer for a whole page
  function usualFor(times, engine, kind) {
    const xs = (times && Array.isArray(times[engine]) ? times[engine] : []).filter((n) => Number.isFinite(n) && n > 0);
    const base = xs.length >= 3 ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : USUAL[String(engine).replace(/^web-/, "")] * (/^web-/.test(engine) ? 1.3 : 1) || 8000;
    return Math.round(Math.min(90000, Math.max(1500, base * (kind === "summary" ? 1.5 : 1))));
  }
  // The times with one more answer of this AI's (only a real one: not instant, not hours)
  function learn(times, engine, ms) {
    const out = { ...(times && typeof times === "object" && !Array.isArray(times) ? times : {}) };
    if (!(ms > 200 && ms < 10 * 60000) || !/^[a-z-]{2,24}$/.test(String(engine))) return out;
    out[engine] = [...(Array.isArray(out[engine]) ? out[engine] : []).filter((n) => Number.isFinite(n)), Math.round(ms)].slice(-KEEP);
    return out;
  }
  // A small number from a note's id, so two notes waiting side by side don't say the same thing
  const seedOf = (id) => [...String(id || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 97;

  globalThis.MarginWaiting = { KEY, EVERY, kindOf, say, usualFor, learn, seedOf };
})();
