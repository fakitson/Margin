// How Margin shows an answer, the same everywhere: in a note beside a chat (content.js) or on a
// website (page.js), on your notes page, on the study sheet and in what you share. An answer
// comes as Markdown; this makes paragraphs, lists (in lists), tables, quotes, code, links and
// formulas (KaTeX) of it. Everything is escaped first, so an answer can only ever become text and
// the few tags made here; an address becomes a link only if it's a web page's.
(() => {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // ---------- which way it reads, and how many words ----------
  // Arabic, Hebrew, Persian, Urdu and a few others are written from right to left. There are often
  // English names and terms in such a text (and Arabic words in an English one), so its words count:
  // "rtl" if enough of them are (at), or a few less and the first one is (less). "": no words at all.
  const RTL = /[\p{sc=Arab}\p{sc=Hebr}\p{sc=Syrc}\p{sc=Thaa}\p{sc=Nkoo}]/u;
  function reads(t, at = 0.4, less = 0.1) {
    const words = t.match(/\p{L}[\p{L}\p{M}\u0640'’]*/gu);
    if (!words) return "";
    if (!RTL.test(t)) return "ltr";
    const share = words.filter((w) => RTL.test(w[0])).length / words.length;
    return share >= at || (share >= at - less && RTL.test(words[0][0])) ? "rtl" : "ltr";
  }
  // For the tag around a title, a question or the line itself: dir="rtl" if it reads that way
  const dir = (t) => (reads(String(t == null ? "" : t).replace(/\$[^$\n]*\$|`[^`\n]*`/g, " ")) === "rtl" ? ' dir="rtl"' : "");
  // Writing Japanese, Chinese or Korean, a word is first put together: Enter and Esc are then about
  // that word, not about the question (some browsers only tell by the 229).
  const composing = (e) => e.isComposing || e.keyCode === 229;
  // How many words: by the spaces between them, or as the browser splits them where a language
  // writes none (Chinese, Japanese, Thai, Lao, Khmer, Burmese)
  const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
  let splitter = null;
  function wordsIn(t) {
    t = String(t == null ? "" : t).trim();
    if (!t) return 0;
    if (!NO_SPACES.test(t) || !globalThis.Intl || !Intl.Segmenter) return t.split(/\s+/).length;
    splitter = splitter || new Intl.Segmenter(undefined, { granularity: "word" });
    let n = 0;
    for (const w of splitter.segment(t)) if (w.isWordLike) n++;
    return n;
  }
  // How long a text is, in letters: a Chinese, Japanese or Korean character says as much as two
  const lengthOf = (t) => t.length + (t.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  // A title or a subject as the AI wrote it, without quotes around it or a full stop after it
  const bare = (t) => String(t || "").replace(/^["'“”‘’«»「『]+|["'“”‘’«»」』.。۔।]+$/g, "").replace(/\s+/g, " ").trim();

  // ---------- formulas ----------
  // $$…$$ and \[…\] (display), \(…\) and $…$ (inline), and a bare \begin{aligned}…\end{aligned}-
  // style block. Found in one left-to-right pass, so one kind can't cut into another. A $…$ follows
  // Pandoc's rule, so prices stay prices: no space just inside either $, and no digit right after
  // the closing one ("$5 and $10"). It may wrap onto the next line but not across a blank line. An
  // unclosed one (an answer still coming in) is left as text until it closes.
  const MATH_RE = new RegExp(
    [
      /(?<!\\)\$\$([\s\S]+?)\$\$/.source,
      /(?<!\\)\\\[([\s\S]+?)\\\]/.source,
      /(?<!\\)\\\(([\s\S]+?)\\\)/.source,
      /(?<!\\)\$(?=[^\s$])((?:\\[\s\S]|[^$\\\n]|\n(?![ \t]*\n))+?)(?<=[^\s\\])\$(?!\d)/.source,
      /(\\begin\{((?:aligned|align|alignat|gather|gathered|equation|cases|split|multline|[pbBvV]?matrix)\*?)\}[\s\S]*?\\end\{\6\})/.source,
    ].join("|"),
    "g"
  );
  // fn(TeX, display, as written) for every formula in s
  const eachMath = (s, fn) => s.replace(MATH_RE, (m, dd, sq, rd, d, env) => fn(dd ?? sq ?? rd ?? d ?? env, dd != null || sq != null || env != null, m));

  const DISPLAY_ENV = /\\begin\{(?:align|alignat|gather|equation|multline|eqnarray|flalign)\*?\}/;
  // Models sometimes write slightly broken TeX. Before giving up, the usual repairs are tried:
  // doubled backslashes (\\frac, from Markdown escaping), unbalanced braces, an unpaired
  // \left or \right, and Unicode signs KaTeX can't place.
  function balance(x) {
    let open = 0;
    let out = "";
    for (let i = 0; i < x.length; i++) {
      const ch = x[i];
      if (ch === "\\") {
        out += ch + (x[i + 1] || "");
        i++;
        continue;
      }
      if (ch === "{") open++;
      if (ch === "}") {
        if (!open) continue; // a closing brace with nothing to close
        open--;
      }
      out += ch;
    }
    return out + "}".repeat(open);
  }
  const UNI = { "−": "-", "×": "\\times ", "·": "\\cdot ", "≤": "\\le ", "≥": "\\ge ", "≠": "\\ne ", "≈": "\\approx ", "→": "\\to ", "∞": "\\infty ", "√": "\\sqrt ", "∑": "\\sum ", "∫": "\\int ", "∂": "\\partial " };
  function typeset(t, display, mathml) {
    // numbered environments without their "(1)": a note has nothing to refer to
    const x0 = t.replace(/\\(begin|end)\{(align|alignat|equation|gather|multline)\}/g, "\\$1{$2*}");
    const x1 = x0.replace(/\\label\{[^{}]*\}|\\(?:nonumber|notag)\b/g, "").replace(display ? /(?!)/ : /\\tag\*?\{[^{}]*\}/g, "");
    const x2 = x1.replace(/\\\\(?=[a-zA-Z{}])/g, "\\");
    const x3 = balance(x2).replace(/[−×·≤≥≠≈→∞√∑∫∂]/g, (c) => UNI[c]);
    for (const x of new Set([x0, x1, x2, balance(x2), x3, x3.replace(/\\(left|right)\b\s*/g, "")])) {
      try {
        const html = globalThis.katex.renderToString(x, { displayMode: display || DISPLAY_ENV.test(x), output: mathml ? "htmlAndMathml" : "html", strict: "ignore", throwOnError: true });
        return html.replace(/^<span class="katex(-display)?"/, (m) => `${m} data-tex="${esc(t)}"`); // (its TeX, for copying and tests)
      } catch {}
    }
    return null;
  }
  // One formula as HTML. Never throws: TeX that KaTeX can't read (or no KaTeX here) stays as
  // readable TeX. An answer is drawn anew with every word that arrives; its formulas only once.
  const drawn = new Map();
  function tex(t, display, src, mathml) {
    t = String(t).trim();
    let html = null;
    if (t && globalThis.katex) {
      const key = `${display ? "d" : "i"}${mathml ? "m" : ""} ${t}`;
      html = drawn.get(key);
      if (html === undefined) {
        html = typeset(t, display, mathml);
        drawn.set(key, html);
        if (drawn.size > 600) drawn.delete(drawn.keys().next().value);
      }
    }
    return html || `<span class="tex-src">${esc(src)}</span>`;
  }

  // ---------- a formula as you'd type it: δ = PL³/(3EI) ----------
  // For where nothing can be typeset: text you copy out of a note, a line in the notes list. The TeX
  // is read piece by piece, so what belongs together stays together, with brackets where a fraction
  // bar or a root made them unnecessary. typed(TeX) => { s, sure }. Not sure: something in it can't
  // be written this way, and its TeX says more.
  const GREEK = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega".split(" ");
  const SIGN = {
    varepsilon: "ε", vartheta: "θ", varphi: "φ", varrho: "ρ", varsigma: "ς", varpi: "ϖ", omicron: "ο", varkappa: "κ",
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
    infty: "∞", partial: "∂", nabla: "∇", hbar: "ℏ", ell: "ℓ", emptyset: "∅", varnothing: "∅", forall: "∀", exists: "∃", nexists: "∄", neg: "¬", lnot: "¬", angle: "∠", triangle: "△", prime: "'", degree: "°", dagger: "†", ddagger: "‡",
    ldots: "…", dots: "…", dotsc: "…", dotso: "…", cdots: "⋯", dotsb: "⋯", dotsm: "⋯", dotsi: "⋯", vdots: "⋮", ddots: "⋱", star: "⋆", bullet: "•", top: "⊤", bot: "⊥", aleph: "ℵ", Re: "Re", Im: "Im", imath: "i", jmath: "j", square: "□", Box: "□", blacksquare: "■", checkmark: "✓", pounds: "£", S: "§", backslash: "\\", lbrack: "[", rbrack: "]",
    cdot: "·", times: "×", div: "÷", pm: "±", mp: "∓", ast: "*", circ: "∘", cup: "∪", cap: "∩", land: "∧", wedge: "∧", lor: "∨", vee: "∨", oplus: "⊕", ominus: "⊖", otimes: "⊗", odot: "⊙", setminus: "∖", smallsetminus: "∖",
    le: "≤", leq: "≤", leqslant: "≤", ge: "≥", geq: "≥", geqslant: "≥", ne: "≠", neq: "≠", lt: "<", gt: ">", ll: "≪", gg: "≫", approx: "≈", approxeq: "≊", equiv: "≡", sim: "∼", simeq: "≃", cong: "≅", asymp: "≍", propto: "∝", doteq: "≐", triangleq: "≜", coloneqq: "≔", lesssim: "≲", gtrsim: "≳", prec: "≺", succ: "≻", preceq: "⪯", succeq: "⪰",
    to: "→", rightarrow: "→", longrightarrow: "→", leftarrow: "←", longleftarrow: "←", gets: "←", leftrightarrow: "↔", longleftrightarrow: "↔", Rightarrow: "⇒", Longrightarrow: "⇒", implies: "⇒", Leftarrow: "⇐", Longleftarrow: "⇐", impliedby: "⇐", iff: "⇔", Leftrightarrow: "⇔", Longleftrightarrow: "⇔", mapsto: "↦", longmapsto: "↦", hookrightarrow: "↪", uparrow: "↑", downarrow: "↓", rightleftharpoons: "⇌", nearrow: "↗", searrow: "↘",
    in: "∈", notin: "∉", ni: "∋", subset: "⊂", subseteq: "⊆", subsetneq: "⊊", supset: "⊃", supseteq: "⊇", parallel: "∥", perp: "⊥", vdash: "⊢", models: "⊨", therefore: "∴", because: "∵",
    int: "∫", iint: "∬", iiint: "∭", oint: "∮", sum: "Σ", prod: "Π", coprod: "∐", bigcup: "⋃", bigcap: "⋂", bigoplus: "⨁", bigotimes: "⨂", bigvee: "⋁", bigwedge: "⋀",
    langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉", lbrace: "{", rbrace: "}",
  };
  GREEK.forEach((g, i) => (SIGN[g] = "αβγδεζηθικλμνξπρστυφχψω"[i]));
  // what kind of piece a sign is; the rest are ordinary letters and signs
  const KIND = {};
  for (const [k, all] of Object.entries({ rel: "=<>≤≥≠≪≫≈≊≡∼≃≅≍∝≐≜≔≲≳≺≻⪯⪰→←↔⇒⇐⇔↦↪↑↓⇌↗↘∈∉∋⊂⊆⊊⊃⊇∥⊥⊢⊨∴∵≢∌⊄⊅≮≯", bin: "+-−±∓×·⋅÷∪∩∧∨⊕⊖⊗⊙∖∘", open: "([{⟨⌊⌈", close: ")]}⟩⌋⌉", punct: ",;:", slash: "/", big: "∫∬∭∮∐⋃⋂⨁⨂⋁⋀" })) for (const c of all) KIND[c] = k;
  const FN = /^(?:(?:arc)?(?:sin|cos|tan)|(?:sin|cos|tan|cot)h|cot|sec|csc|log|ln|lg|exp|lim|limsup|liminf|max|min|sup|inf|arg|det|dim|ker|gcd|deg|hom|Pr)$/;
  const LOOKS = /^(?:[bB]igg?[lrm]?|(?:display|text|script|scriptscript)style|limits|nolimits|nonumber|notag|hline|hfill|strut|mathstrut|allowbreak|bf|rm|it|cal|sf|tt|!|negthinspace|math(?:open|close|bin|rel|ord|op|punct|inner)|smash|relax|protect|normalsize|small|large|Large|noindent)$/;
  const STYLE = /^(?:math(?:rm|bf|it|sf|tt|cal|scr|frak|normal)|boldsymbol|bm|pmb|boxed|fbox|underline)$/;
  const WORDS = /^(?:text(?:rm|bf|it|sf|tt|normal|up|md)?|mbox|hbox)$/;
  const UNSEEN = /^(?:label|phantom|[hv]phantom|vspace|color|kern|rule)$/;
  const ACCENT = { hat: "\u0302", widehat: "\u0302", bar: "\u0304", overline: "\u0304", tilde: "\u0303", widetilde: "\u0303", vec: "\u20d7", overrightarrow: "\u20d7", dot: "\u0307", ddot: "\u0308", check: "\u030c", breve: "\u0306", acute: "\u0301", grave: "\u0300", mathring: "\u030a" };
  const DOUBLE = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ", H: "ℍ" };
  const NOT = { "=": "≠", "∈": "∉", "≡": "≢", "⊂": "⊄", "⊃": "⊅", "<": "≮", ">": "≯", "∋": "∌", "∃": "∄" };
  const FENCE = { pmatrix: "()", bmatrix: "[]", Bmatrix: "{}", vmatrix: "||", Vmatrix: "‖‖" };
  const SUP = { "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ", T: "ᵀ", "⊤": "ᵀ", "∘": "°", "°": "°", "'": "'", "*": "*", "†": "†" };
  const SUB = { "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎", a: "ₐ", e: "ₑ", i: "ᵢ", j: "ⱼ", k: "ₖ", m: "ₘ", n: "ₙ", o: "ₒ", t: "ₜ", x: "ₓ" };
  for (let i = 0; i < 10; i++) (SUP[i] = "⁰¹²³⁴⁵⁶⁷⁸⁹"[i]), (SUB[i] = "₀₁₂₃₄₅₆₇₈₉"[i]);
  const tiny = (map, s) => (s && [...s].every((c) => map[c]) ? [...s].map((c) => map[c]).join("") : "");
  const PIECE = /\\(?:begin|end)\{[^{}]*\}|\\[A-Za-z]+\*?|\\[^]|:=|\d+(?:[.,]\d+)*|\s+|[^]/gu;
  function typed(tex, row = "\n") {
    const T = String(tex).replace(/\\\\\s*\[\s*-?[\d.]+\s*(?:pt|em|ex|mm|cm|in|mu)\s*\]/g, "\\\\").match(PIECE) || [];
    let i = 0;
    let sure = true;
    let small = 0; // in how many exponents and indices: no spaces around a = or a + there
    let bars = 0; // open | … | and ‖ … ‖
    const lefts = [];

    // ---- pieces ----
    // k: "ord" a letter or a sign, "num", "word", "fn" (sin), "big" (Σ), "frac", "root", "unit" (in
    // brackets of its own), "rel" (=), "bin" (+), "punct", "slash", "open", "close", "sp" a space, "br"
    // a new line. script: it has an exponent or an index; caret: one that ends open (x^a, P_cr);
    // far: what's under a limit stands apart from what follows; op: d/dx
    const seen = (list) => list.filter((x) => x.k !== "sp");
    const operand = (x) => !!x && !/^(?:rel|bin|sign|open|punct|slash|br)$/.test(x.k);
    function enclosed(l) {
      if (!l.length || l[0].k !== "open") return false;
      let deep = 0;
      return l.findIndex((x) => !(deep += x.k === "open" ? 1 : x.k === "close" ? -1 : 0)) === l.length - 1;
    }
    const single = (l) => l.length === 1 && /^(?:ord|num|word|root|unit)$/.test(l[0].k);
    // one thing, that needs no brackets under a fraction bar: x², (a + b), sin(x), f(x), P(B); not n(n + 1)
    function one(l) {
      if (single(l) || enclosed(l)) return true;
      const [f, ...inside] = l;
      if (!inside.length || !(enclosed(inside) || (inside.length === 1 && inside[0].k === "unit"))) return false;
      return f.k === "fn" || (f.k === "word" && !/\s/.test(f.s)) || (f.k === "ord" && /^\p{L}/u.test(f.s) && (/^[fghFGPE]/.test(f.s) || !inside.some((x) => x.k === "bin")));
    }
    // …and above it, where a product needs none either
    function product(l) {
      let deep = 0;
      return l.every((x, n) => {
        if (x.k === "open") deep++;
        if (x.k === "close") deep--;
        if (deep || x.k === "close") return true;
        return x.k === "bin" ? !n && l.length > 1 : x.k === "fn" ? !!l[n + 1] && /^(?:open|unit)$/.test(l[n + 1].k) : x.k === "word" ? !/\s/.test(x.s) || l.length === 1 : /^(?:ord|num|root|unit)$/.test(x.k);
      });
    }
    const within = (s, bare) => (bare ? s : `(${s})`);

    // ---- in a line ----
    // What stands between two pieces
    function between(prev, x, next, gap, tight, integral) {
      if (!prev || /^(?:punct|close|slash)$/.test(x.k) || /^(?:open|slash|sign)$/.test(prev.k)) return "";
      if (/^(?:rel|bin)$/.test(x.k) || /^(?:rel|bin|punct)$/.test(prev.k)) return tight ? "" : " ";
      if (x.k === "word") return x.pre || prev.post || gap || (/\d$/.test(prev.s) && !/^(?:st|nd|rd|th)$/.test(x.s)) ? " " : ""; // 5 kN
      if (prev.k === "word") return prev.post || gap || (/\p{L}{2}$/u.test(prev.s) && x.k !== "open") ? " " : "";
      if (integral && x.s === "d" && next && next.k === "ord" && prev.s !== "d") return " "; // ∫ x² dx
      if (/^(?:fn|big)$/.test(x.k) || prev.k === "big") return " ";
      if (prev.k === "fn") return prev.far || !/^(?:open|unit)$/.test(x.k) ? " " : "";
      if (prev.k === "frac") return prev.op || gap === "wide" ? " " : "·"; // 1/2·mv²: only the 2 is under the bar
      if (x.k === "frac") return "·";
      return gap || (prev.caret && /^(?:ord|num|open|root|unit)$/.test(x.k)) ? " " : "";
    }
    function say(list, tight = small > 0) {
      const integral = list.some((x) => x.k === "big" && /^[∫∬∭∮]/.test(x.s));
      let out = "";
      let prev = null;
      let gap = "";
      list.forEach((x, n) => {
        const next = list[n + 1];
        if (x.k === "sp") return void (gap = x.wide ? "wide" : gap || "thin");
        if (x.k === "br") return void ([out, prev, gap] = [out && out.trimEnd() + row, null, ""]);
        if (x.k === "bin" && !operand(prev) && /^[-−+±∓]/.test(x.s)) x = { k: "sign", s: x.s }; // -b
        if (x.k === "frac" && prev && prev.k === "fn" && !prev.far) x = { k: "unit", s: `(${x.s})` }; // sin(π/2)
        if (x.s === ":" && prev && prev.k === "num" && next && next.k === "num") x = { k: "slash", s: ":" }; // 1:2
        out += between(prev, x, next, gap, tight, integral) + x.s;
        prev = x;
        gap = "";
      });
      return out.trim();
    }
    function frac(a, b) {
      const top = seen(a);
      const under = seen(b);
      if (!under.length) return { k: "unit", s: say(a) }; // (a line that was cut)
      const d = (l) => l.length && /^[d∂Δδ](?:[²³⁴ⁿ]|\^.*)?$/.test(l[0].s) && l[0].s[0];
      const by = !!d(top) && d(top) === d(under) && under.length === 2 && under[1].k === "ord"; // dy/dx
      return { k: "frac", s: `${within(say(a), product(top))}/${within(say(b), by || one(under))}`, op: by && top.length === 1 };
    }
    // An exponent or an index: small if every sign of it can be, else x^a, P_cr or x^(a + b)
    function script(mark, map, g) {
      const s = say(g, true);
      const l = seen(g);
      const little = tiny(map, s) || (/^\d(?:,\d)+$/.test(s) && s.replace(/\d/g, (c) => map[c])); // x₁,₂
      if (!s || little) return { s: little || "" };
      if (mark === "^" && /^(?:st|nd|rd|th)$/.test(s)) return { s };
      if (enclosed(l)) return { s: mark + s };
      return (mark === "_" && /^\p{L}+$/u.test(s)) || (single(l) && !l[0].script) ? { s: mark + s, caret: true } : { s: `${mark}(${s})` };
    }
    function attach(out, sup, sub) {
      while (out.length && out.at(-1).k === "sp") out.pop();
      let b = out.at(-1);
      if (!operand(b) && !(b && b.k === "rel")) out.push((b = { k: "ord", s: "" }));
      if (b.k === "frac" || b.k === "root") Object.assign(b, { k: "unit", s: `(${b.s})` });
      const lo = sub ? script("_", SUB, sub) : { s: "" };
      const hi = sup ? script("^", SUP, sup) : { s: "" };
      b.s += lo.s + hi.s;
      b.caret = !!(hi.s ? hi.caret : lo.caret);
      b.script = true;
      b.far = !!lo.s && b.k === "fn" && /^(?:lim|max|min|sup|inf|arg)/.test(b.s);
    }

    // ---- reading ----
    const peek = () => {
      while (/^\s/.test(T[i] || "")) i++;
      return T[i];
    };
    function pieces(stop) {
      const out = [];
      for (let t = peek(); t !== undefined && !stop(t); t = peek()) i++, read(t, out);
      return out;
    }
    const upTo = (end) => {
      const g = pieces((t) => t === end);
      i++;
      return g;
    };
    // what a command is about: {…}, or the one sign after it
    function arg() {
      const t = peek();
      if (t === undefined || t === "}") return [];
      if (/^\d./.test(t)) return (T[i] = t.slice(1).replace(/^[.,]/, "")), [{ k: "num", s: t[0] }]; // \frac12
      i++;
      if (t === "{") return upTo("}");
      const g = [];
      read(t, g);
      return g;
    }
    function raw() {
      if (peek() !== "{") return say(arg());
      let s = "";
      for (let deep = 0; i < T.length; i++) {
        if (T[i] === "{" && !deep++) continue;
        if (T[i] === "}" && !--deep) break;
        s += T[i];
      }
      i++;
      return s;
    }
    const words = () =>
      raw()
        .replace(/\$([^$]+)\$|\\\(([^]+?)\\\)/g, (_, a, b) => typed(a || b, row).s)
        .replace(/\\text(?:bf|it|rm|sf|tt)?\{([^{}]*)\}/g, "$1")
        .replace(/\\([%&_#${} ])/g, "$1")
        .replace(/\\[,;:]|~|\s+/g, " ")
        .replace(/[{}]/g, "");
    const word = (s) => (s.trim() ? { k: "word", s: s.trim(), pre: /^\s/.test(s), post: /\s$/.test(s) } : { k: "sp" });
    function environment(env, out) {
      if (/^(?:array|alignedat|alignat|tabular)$/.test(env)) raw(); // (its columns)
      let rows = [[]];
      for (;;) {
        rows.at(-1).push(pieces((t) => t === "&" || t === "\\\\" || t.startsWith("\\end{")));
        const t = T[i++];
        if (t === "\\\\") rows.push([]);
        else if (t !== "&") break;
      }
      rows = rows.filter((r) => r.some((c) => seen(c).length));
      if (/cases$/.test(env)) {
        const line = (r) => r.reduce((s, c, n) => (n && seen(c).length ? `${s.replace(/[,;]$/, "")}${seen(c)[0].k === "word" ? " " : ", "}${say(c)}` : s), say(r[0]));
        out.push({ k: "unit", s: `{${rows.map(line).join("; ")}}` });
      } else if (/matrix$|^array$|^tabular$/.test(env)) {
        const prev = seen(out).at(-1);
        const [a, b] = FENCE[env] || (prev && prev.k === "open" ? ["", ""] : "[]");
        out.push({ k: "unit", s: `${a}${rows.map((r) => r.map((c) => say(c)).join(", ")).join("; ")}${b}` });
      } else rows.forEach((r, n) => out.push(...(n ? [{ k: "br" }] : []), ...r.flat()));
    }
    function sign(s, out) {
      out.push({ k: KIND[s] || "ord", s });
    }
    // | and ‖ open, close or stand between: |x|, P(A|B)
    function bar(s, out, side) {
      const p = seen(out).at(-1);
      const after = operand(p) && !/^(?:fn|big)$/.test(p.k);
      const shut = side === "right" || (!side && bars > 0 && after);
      if (!shut && !side && after) return void out.push({ k: "slash", s });
      bars = Math.max(0, bars + (shut ? -1 : 1));
      out.push({ k: shut ? "close" : "open", s });
    }
    function delimiter(side, out) {
      const d = peek();
      i++;
      if (side === "middle") return void out.push({ k: "rel", s: String(d || "").replace(/^\\/, "") });
      const from = side === "left" ? void lefts.push(d) : lefts.pop();
      if (d === undefined || d === ".") return void (from === "\\{" && out.push({ k: "close", s: "}" }));
      if (/^(?:\||\\[lr]?vert)$/.test(d)) return bar("|", out, side);
      if (/^\\(?:\||[lr]?Vert)$/.test(d)) return bar("‖", out, side);
      out.push({ k: side === "left" ? "open" : "close", s: SIGN[d.slice(1)] || { "<": "⟨", ">": "⟩" }[d] || d.replace(/^\\/, "") });
    }
    function read(t, out) {
      if (t === "{") {
        const g = upTo("}");
        const l = seen(g);
        const next = peek();
        if (!l.length) return void out.push({ k: "ord", s: "" });
        if (next === "^" || next === "_") return void out.push(single(l) ? l[0] : { k: "unit", s: `(${say(g)})` });
        if (l.length === 1 && KIND[l[0].s]) return void out.push({ k: "slash", s: l[0].s }); // 1{,}000
        return void out.push(...g);
      }
      if (t === "^" || t === "_") {
        const s = {};
        for (let c = t; ; i++) {
          small++;
          s[c] = (s[c] || []).concat(arg());
          small--;
          c = peek();
          if (c !== "^" && c !== "_") break;
        }
        return attach(out, s["^"], s._);
      }
      if (t === "}" || t === "&" || t.startsWith("\\end{")) return;
      if (t === "'" && out.length && operand(out.at(-1))) return void (out.at(-1).s += t);
      if (/^\d/.test(t)) return void out.push({ k: "num", s: t });
      if (t === ":=") return void out.push({ k: "rel", s: t });
      if (t === "|") return bar(t, out);
      if (t === "~") return void out.push({ k: "sp" });
      if (t === "\\\\") return void out.push({ k: "br" });
      if (t[0] !== "\\") return sign(t, out);
      if (t.startsWith("\\begin{")) return environment(t.slice(7, -1).replace("*", ""), out);
      command(t.slice(1).replace(/\*$/, ""), out);
    }
    function command(c, out) {
      if (/^(?:[,;:>\s]|(?:thin|en|med|thick)space)$/.test(c)) return void out.push({ k: "sp" });
      if (/^q?quad$/.test(c)) return void out.push({ k: "sp", wide: true });
      if (/^(?:left|right|middle)$/.test(c)) return delimiter(c, out);
      if (LOOKS.test(c)) return;
      if (c === "mid") return void out.push({ k: "rel", s: "|" });
      if (/^[lr]?vert$/.test(c)) return bar("|", out, { l: "left", r: "right" }[c[0]]);
      if (/^(?:[lr]?Vert|\|)$/.test(c)) return bar("‖", out, { l: "left", r: "right" }[c[0]]);
      if (c === "sum" || c === "prod") return void out.push({ k: "big", s: SIGN[c] });
      if (c === "colon") return sign(":", out);
      if (SIGN[c]) return sign(SIGN[c], out);
      if (FN.test(c)) return void out.push({ k: "fn", s: c.replace(/^lim(?=sup|inf)/, "lim ") });
      if (c === "operatorname") return void out.push({ k: "fn", s: words().trim() });
      if (/^(?:[dtc]?frac|sfrac|nicefrac)$/.test(c)) return void out.push(frac(arg(), arg()));
      if (/^[dt]?binom$/.test(c)) return void out.push({ k: "unit", s: `(${say(arg())} choose ${say(arg())})` });
      if (c === "sqrt") {
        const n = peek() === "[" ? (i++, say(upTo("]"), true)) : "";
        const x = arg();
        const s = say(x);
        const bare = enclosed(seen(x)) || /^(?:\d+|.\p{M}*)?$/u.test(s.normalize("NFC"));
        return void out.push({ k: "root", s: `${!n || n === "2" ? "√" : n === "3" ? "∛" : n === "4" ? "∜" : `${tiny(SUP, n) || `(${n})`}√`}${within(s, bare)}` });
      }
      if (WORDS.test(c)) return void out.push(word(words()));
      if (c === "mathrm" && T[i] === "{" && /^[A-Za-z]{2,}\}$/.test(`${T.slice(i + 1, T.indexOf("}", i) + 1).join("").replace(/\s/g, "")}`)) return void out.push(word(raw().replace(/\s/g, ""))); // a name or a unit: kN, Var
      if (c === "mathbb") return void out.push(...arg().map((x) => ({ ...x, s: x.s.replace(/^[A-Z]/, (l) => DOUBLE[l] || l) })));
      if (c === "underbrace" || c === "overbrace") {
        out.push(...arg());
        if (/^[_^]$/.test(peek() || "")) i++, out.push(word(` (${say(arg())}) `)); // what it says there
        return;
      }
      if (STYLE.test(c)) return void out.push(...arg());
      if (ACCENT[c]) {
        const g = arg();
        const s = say(g);
        if (/^.$/u.test(s)) return void out.push({ k: "ord", s: (s + ACCENT[c]).normalize("NFC") }); // x̄
        if (c === "overline" && /^\p{L}{2,4}$/u.test(s)) return void out.push({ k: "word", s: s.replace(/./gu, "$&\u0305") }); // A̅B̅
        sure = false;
        return void out.push(...g);
      }
      if (/^(?:overset|stackrel|underset)$/.test(c)) {
        const g = arg();
        out.push(...arg());
        return c === "underset" ? attach(out, null, g) : attach(out, g, null);
      }
      if (/^x(?:right|left)arrow$/.test(c)) {
        if (peek() === "[") i++, upTo("]");
        const s = say(arg());
        return void out.push({ k: "rel", s: c === "xrightarrow" ? (s ? `—${s}→` : "→") : s ? `←${s}—` : "←" });
      }
      if (c === "substack") return void out.push({ k: "word", s: raw().split("\\\\").map((x) => typed(x, row).s).join(", ") });
      if (c === "textcolor" || c === "colorbox") return raw(), void out.push(...arg());
      if (c === "tag") return void out.push(word(` (${words()})`));
      if (c === "pmod" || c === "pod") return void out.push(word(` (${c === "pod" ? "" : "mod "}${say(arg())})`));
      if (c === "bmod" || c === "mod") return void out.push({ k: "rel", s: "mod" });
      if (c === "hspace" || c === "mspace") return raw(), void out.push({ k: "sp" });
      if (UNSEEN.test(c)) return void raw();
      if (c === "not") {
        const g = arg();
        if (g[0] && NOT[g[0].s]) g[0] = { ...g[0], s: NOT[g[0].s] };
        else sure = false;
        return void out.push(...g);
      }
      if (/^[{}]$/.test(c)) return sign(c, out);
      if (/^[%$#&_]$/.test(c)) return void out.push({ k: "ord", s: c });
      sure = false;
      out.push({ k: "word", s: c });
    }
    const s = say(pieces(() => false));
    return { s: s.replace(/ +/g, " "), sure };
  }

  // One formula in plain text: as you'd type it, or as it's written (its TeX) where that can't be
  const said = (t, as) => {
    const r = typed(t);
    return r.sure ? r.s : as;
  };
  // …and every formula of a text; the rest of it, and code, left alone
  const inWords = (s) =>
    String(s == null ? "" : s)
      .split(/(```[^]*?(?:```|$)|`[^`\n]*`)/)
      .map((part, i) => (i % 2 ? part : eachMath(part, (t, _, as) => said(t, as))))
      .join("");
  // Code you ask about is kept as code: one line as `x = 1`, several as a block between ```s, so
  // it's shown as code everywhere, and no $ or \ in it is taken for a formula.
  function asCode(s) {
    const ticks = "`".repeat(Math.max(0, ...(s.match(/`+/g) || []).map((t) => t.length)) + 1);
    if (s.includes("\n")) return `${ticks.padEnd(3, "`")}\n${s}\n${ticks.padEnd(3, "`")}`;
    return /^`|`$/.test(s) ? `${ticks} ${s} ${ticks}` : ticks + s + ticks;
  }
  // …and what's in there (null: it isn't code, or not only)
  function codeIn(q) {
    q = String(q == null ? "" : q).trim();
    const ticks = (q.match(/^`+/) || [""])[0];
    if (!ticks || q.length <= 2 * ticks.length || !q.endsWith(ticks)) return null;
    const s = q.slice(ticks.length, -ticks.length);
    if ((s.match(/`+/g) || []).some((t) => t.length === ticks.length)) return null; // (`a` and `b`)
    return ticks.length > 2 && s.includes("\n") ? s.replace(/^[^\n]*\n/, "").replace(/\n$/, "") : /^ .*[^ ].* $/.test(s) ? s.slice(1, -1) : s;
  }
  // A line in one line of a list: its formulas as you'd type them, as far as that goes
  function plain(s) {
    const code = codeIn(s);
    s = code ?? String(s == null ? "" : s);
    if (code == null && /[$\\]/.test(s)) {
      const done = [];
      const put = (t) => `\u0000${done.push(typed(t, "; ").s) - 1}\u0000`;
      s = eachMath(s.replace(/\u0000/g, ""), put)
        .replace(/(?<!\\)(?:\$\$?(?=[^\s\d$])|\\[[(])([^\u0000]*)$/, (_, t) => put(t)) // half of one, where the line was cut
        .replace(/(?<!\\)\$+(?!\d)|\\[[\]()]/g, "") // (a price keeps its $)
        .replace(/\\[A-Za-z]+(?:\s*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*(?:[_^](?:\{[^{}]*\}|[^\s{}\\]))*/g, (m) => said(m, m)) // TeX on its own
        .replace(/\\([!-/:-@[-`{-~])/g, "$1")
        .replace(/\u0000(\d+)\u0000/g, (_, i) => done[+i]);
    }
    return s.replace(/\s+/g, " ").trim();
  }

  // ---------- **bold**, *italic*, ***both***, _italic_, ~~crossed out~~ ----------
  // Each closing mark takes the nearest one it can close, so tags never cross, and a * or _ that's
  // only a character stays one (2*3, x**2, snake_case, __init__). live: the text is still being
  // written: what's open is closed for now, and a mark at its very end waits for its word.
  const WORD = /[A-Za-z0-9À-ɏ]/;
  function marks(t, live) {
    if (!/[*_~]/.test(t)) return t;
    const out = [];
    const open = []; // runs of marks still open: { c, n: how many, at: their place in out, tags }
    const show = (o) => (out[o.at] = o.c.repeat(o.n) + o.tags);
    let last = 0;
    for (const m of t.matchAll(/\*+|_+|~+/g)) {
      const c = m[0][0];
      let n = m[0].length;
      const end = m.index + n;
      const before = t[m.index - 1] || " ";
      const after = t[end] || " ";
      out.push(t.slice(last, m.index));
      last = end;
      if (n > 3 || (c === "~" && n !== 2)) {
        if (!(live && end === t.length && n === 1)) out.push(m[0]); // (about 5 is ~5; at the very end it may be half a ~~)
        continue;
      }
      const inWord = WORD.test(before) && WORD.test(after);
      // closing: something before it, and for a single mark no word right after it
      if (/\S/.test(before) && ((n > 1 && c !== "_") || !WORD.test(after)))
        for (let i = open.length - 1; n && i >= 0; ) {
          const o = open[i];
          const use = o.c !== c ? 0 : n >= 2 && o.n >= 2 ? 2 : n % 2 && o.n % 2 ? 1 : 0;
          if (!use) {
            i--;
            continue;
          }
          const tag = c === "~" ? "del" : use === 2 ? "strong" : "em";
          open.length = i + 1; // (marks opened inside it and never closed are only characters)
          o.n -= use;
          o.tags = `<${tag}>${o.tags}`;
          show(o);
          out.push(`</${tag}>`);
          n -= use;
          if (!o.n) open.pop(), i--;
        }
      if (!n) continue;
      const dunder = c === "_" && n === 2 && /^[a-z][a-z0-9_]*?__(?![A-Za-z0-9])/.test(t.slice(end, end + 60));
      if (/\S/.test(after) && !inWord && !(WORD.test(before) && (n === 1 || c === "_")) && !dunder) {
        const o = { c, n, at: out.length, tags: "" };
        out.push("");
        show(o);
        open.push(o);
      } else if (!(live && end === t.length && (open.some((o) => o.c === c) || !WORD.test(before)))) out.push(c.repeat(n));
    }
    out.push(t.slice(last));
    if (live)
      for (const o of open.reverse()) {
        const [a, b] = o.c === "~" ? ["<del>", "</del>"] : o.n === 3 ? ["<em><strong>", "</strong></em>"] : o.n === 2 ? ["<strong>", "</strong>"] : ["<em>", "</em>"];
        o.n = 0;
        o.tags = a + o.tags;
        show(o);
        out.push(b);
      }
    return out.join("");
  }

  // ---------- links ----------
  const WEB = /^(?:https?:\/\/|www\.)\S/i;
  // An address as the words of its link: the site and the page, without the parts nobody reads
  function label(u) {
    let t = u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
    try {
      const d = decodeURI(t);
      if (!/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(d)) t = d;
    } catch {}
    return t.length > 52 ? `${t.slice(0, 51)}…` : t;
  }
  const anchor = (u, html) => `<a href="${esc(/^www\./i.test(u) ? `https://${u}` : u)}" target="_blank" rel="noopener noreferrer">${html}</a>`;

  // ---------- an answer ----------
  const HR = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
  const HEAD = /^\s{0,3}(#{1,6})\s+(\S.*)$/;
  const ITEM = /^(\s*)([-*•]|\d{1,3}[.)])(\s+)(\S.*)$/;
  const DASHES = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
  // the first marks of a line, before its words are there: a bullet, a number, a #, a >, a | …
  const NOT_YET = /^\s*(?:>\s*)*(?:[-*•]|\d{1,3}[.)]|#{1,6}|>|\||[-=]{2,}|`{1,2}|~{1,2})?\s*$/;
  const DEEP = 6; // lists in lists (or quotes in quotes) deeper than this are only text
  const END = "\u0001"; // while an answer arrives: the end of what's here
  const indentOf = (l) => l.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length;
  const outdent = (l, n) => {
    const ws = l.match(/^[ \t]*/)[0];
    return " ".repeat(Math.max(0, ws.replace(/\t/g, "    ").length - n)) + l.slice(ws.length);
  };
  const cells = (l) => l.replace(END, "").trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/);

  // o.live: the answer is still arriving. Its half-written end (a formula, **bold**, `code`, a
  //   link or a table that isn't finished) is closed or held back for now, so raw marks never
  //   flash up and then jump into place.
  // o.note: in a small note: headings are bold lines, formulas come without their MathML.
  // o.levels: "#" and "##" headings as <h3> (sections), deeper ones as <h4> (else every one is <h4>).
  // o.tex: true = formulas as written ($…$), for a document that can't take typeset ones; or a
  //   function (TeX, display, as written) => HTML that draws them.
  function md(src, o = {}) {
    const live = !!o.live;
    const stash = []; // finished pieces, put back at the end: nothing below touches them
    const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;
    const fill = (s) => s.replace(/\u0000(\d+)\u0000/g, (_, i) => fill(stash[+i]));
    const code = (c) => keep(`<code>${esc(c.replace(/^ (.*[^ ].*) $/, "$1"))}</code>`);
    let s = String(src == null ? "" : src).replace(/\r\n?/g, "\n").replace(/[\u0000\u0001]/g, "");
    const lastLine = (f) => {
      const at = s.lastIndexOf("\n") + 1;
      s = s.slice(0, at) + f(s.slice(at));
    };

    // Code blocks first: nothing inside them is anything but code. A fence that hasn't closed
    // (yet): the rest is code. One in a list item or a quote stays in it.
    if (/```|~~~/.test(s)) {
      const out = [];
      const lines = s.split("\n");
      for (let i = 0; i < lines.length; i++) {
        let m = lines[i].match(/^((?:\s*>)*\s*(?:(?:[-*•]|\d{1,3}[.)])\s+)?)(`{3,}|~{3,})([^`]*)$/);
        if (!m) {
          // "Like this: ```js" starts one too
          const mid = lines[i].match(/^(.*?\S)\s*(```)([\w+#.-]*)\s*$/);
          if (!mid || (lines[i].match(/```/g) || []).length % 2 === 0) {
            out.push(lines[i]);
            continue;
          }
          out.push(mid[1]);
          m = ["", "", mid[2], mid[3]];
        }
        const quotes = (m[1].match(/>/g) || []).length;
        const pad = m[1].replace(/^(?:\s*>)+ ?/, "").length;
        const end = new RegExp(`^(?:\\s*>)*\\s*${m[2][0]}{${m[2].length},}\\s*$`);
        const shut = new RegExp(`^(.*[^\\s${m[2][0]}])\\s*${m[2][0]}{${m[2].length},}\\s*$`); // "return x```"
        const body = [];
        for (i++; i < lines.length && !end.test(lines[i]); i++) {
          const l = outdent(quotes ? lines[i].replace(/^(?:\s*>)+ ?/, "") : lines[i], pad);
          const s = l.match(shut);
          body.push(s ? s[1] : l);
          if (s) break;
        }
        if (live && i >= lines.length && /^\s*[`~]{1,2}$/.test(body[body.length - 1] || "")) body.pop(); // (its closing fence, half there)
        if (!live || i < lines.length || body.join("").trim()) out.push(m[1] + keep(`<pre><code>${esc(body.join("\n"))}</code></pre>`));
      }
      s = out.join("\n");
    }
    s = s.replace(/(?<![`\\])(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g, (_, t, c) => code(c));
    if (live) lastLine((l) => l.replace(/(?<!\\)`+([^`]*)$/, (_, c) => (c.trim() ? code(c) : ""))); // `code being typed

    const draw = typeof o.tex === "function" ? o.tex : o.tex ? (t, display) => esc(display ? `$$${t}$$` : `$${t}$`) : (t, display, as) => tex(t, display, as, !o.note);
    s = eachMath(s, (t, display, as) => keep(draw(t, display, as)));
    if (live) {
      // a formula still being written is a quiet placeholder, not raw TeX (finished ones are kept by now)
      const at = s.search(/(?<!\\)\$\$|(?<!\\)\\[[(]|\\begin\{/);
      if (at >= 0) s = s.slice(0, at) + keep('<span class="tex-wait"></span>');
      else lastLine((l) => l.replace(/(?<![\\$])\$(?=[^\s$\d])(?=[^$\n]*[\\^_{])[^$\n]*$|(?<![\\$\w])\$(?:(?=[A-Za-z(|-])(?:(?![A-Za-z]{3,}\s)[^$\n]){1,40})?$/, (x) => (x.length > 1 ? keep('<span class="tex-wait inline"></span>') : "")).replace(/\\$/, ""));
    }

    // One piece of text (a paragraph, a list item, a cell): \* is only a *, then the marks in it
    const text = (t) => {
      const open = t.endsWith(END);
      t = (open ? t.slice(0, -1) : t).replace(/\\([!-'*-/:-@\\^-`|~])/g, (_, c) => keep(esc(c)));
      t = esc(t)
        .replace(/&lt;br\s*\/?&gt;/gi, "<br>") // (how a table cell gets a second line)
        .replace(/&lt;(su[bp])&gt;([^&<>\n]{1,60})&lt;\/\1&gt;/g, "<$1>$2</$1>")
        .replace(/&amp;(#\d{2,6}|#x[\da-f]{2,6}|[a-z]{2,8}\d?);/gi, "&$1;"); // (&nbsp; and the like: only ever text)
      return marks(t, open);
    };

    // Links: [words](address), ![picture](address) by its description (nothing is ever loaded from
    // a website), <address> and a bare address. What isn't a web page keeps only its words.
    s = s.replace(/(?<!\\)(!?)\[((?:[^[\]\n]|\[[^[\]\n]*\])*)\]\(\s*(<[^<>\n]*>|(?:[^\s()<>]|\([^\s()<>]*\))*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g, (m, img, words, to, at) => {
      to = to.replace(/^<|>$/g, "").replace(/\\(?=[^\w\s])/g, "");
      const web = WEB.test(to);
      if (!web && (!/^(?:[a-z][a-z\d+.-]*:|[#/]|\.\.?\/)/i.test(to) || /[\w\])]/.test(s[at - 1] || ""))) return m; // f[i](x)
      const html = !words.trim() ? esc(img || !web ? "Picture" : label(to)) : WEB.test(words) && !/\s/.test(words) ? esc(label(words)) : text(words);
      return keep(web ? anchor(to, html) : html);
    });
    if (live) {
      // a link being written: its words alone, till its address is there
      s = s
        .replace(/(?<!\\)!?\[([^[\]\n]+)\]\((?:[^\s()]|\([^\s()]*(?:\)|$))*(?:\s+["'][^"'\n]*["']?)?$/, (_, words) => keep(`<a>${WEB.test(words) ? esc(label(words)) : text(words)}</a>`))
        .replace(/(?<!\\)!?\[(?:([\p{L}“"'*_`][^[\]\n]{0,120})\]?)?$/u, (m, words) => words || "")
        .replace(/(?<![^\s(])h(?:t(?:t(?:ps?(?::\/{0,2})?)?)?)?$/, "");
    }
    s = s.replace(/<(https?:\/\/[^\s<>]+)>/gi, (_, u) => keep(anchor(u, esc(label(u)))));
    s = s.replace(/(?<![\w@/.-])(?:https?:\/\/|www\.(?=[\w-]+\.))[^\s<>"`|\u0000。，；：、（）]+/gi, (m, at) => {
      let n = m.length;
      let shut = (m.match(/\)/g) || []).length - (m.match(/\(/g) || []).length;
      for (; n; n--) {
        const c = m[n - 1];
        if (c === ")" ? shut-- <= 0 : !/[.,;:!?'*_~\\\]}]/.test(c)) break; // what ends the sentence isn't part of the address
      }
      const u = m.slice(0, n);
      if (!WEB.test(u)) return m;
      return keep(live && at + m.length === s.length ? `<a>${esc(label(u))}</a>` : anchor(u, esc(label(u)))) + m.slice(n);
    });

    // Which way it reads: what differs from what it's in says so. In an answer in Arabic a paragraph
    // is Arabic if it starts so or a good part of it is, and lists and tables always start at the
    // right; in an English one, a paragraph, list or table is only Arabic if most of it is.
    const any = RTL.test(s);
    const mostly = any && reads(s) === "rtl";
    const wayOf = (t, around) => (!any ? around : reads(t, ...(mostly ? [0.34, 0.34] : [0.6, 0.1])) || around);
    const boxWay = (t, around) => (mostly ? "rtl" : wayOf(t, around));
    const way = (t, around) => {
      const to = wayOf(t, around);
      return to === around ? "" : ` dir="${to}"`;
    };

    const lines = s.split("\n").map((l) => l.trimEnd());
    if (live) {
      const last = lines.length - 1;
      const prev = lines.slice(0, last).reverse().find((l) => l.trim()) || "";
      const rule = /^[\s|:-]+$/.test(lines[last]) && lines[last].includes("|"); // (a table's |---|---|, on its way)
      if (rule || NOT_YET.test(lines[last]) || (/^\s*\d{1,3}$/.test(lines[last]) && (lines[last].trim() === "1" ? prev : /^\s*\d{1,3}[.)]\s/.test(prev)))) lines[last] = "";
      else lines[last] += END;
    }

    const ownLine = (l) => {
      const m = l.match(/^\s*\u0000(\d+)\u0000\s*\u0001?$/);
      return !!m && /^<(?:pre|span class="katex-display")/.test(stash[+m[1]]);
    };
    const tableAt = (ls, i) => {
      if (!ls[i].includes("|")) return false;
      if (i + 1 < ls.length && ls[i + 1].includes("|") && DASHES.test(ls[i + 1])) return true;
      return /^\s*\|/.test(ls[i]) && /[^\s|\u0001]/.test(ls[i]) && (ls[i].endsWith(END) || (/\|$/.test(ls[i]) && cells(ls[i]).length > 1));
    };
    // Something other than more words: it ends the paragraph (or list item) before it
    const begins = (ls, i) => HEAD.test(ls[i]) || HR.test(ls[i]) || /^\s*>/.test(ls[i]) || tableAt(ls, i);

    function table(ls, i, around) {
      const edge = /^\s*\|/.test(ls[i]);
      const rows = [];
      let align = null;
      for (; i < ls.length && ls[i].includes("|") && (!edge || /^\s*\|/.test(ls[i])); i++) {
        if (DASHES.test(ls[i]) && rows.length === 1 && !align) align = cells(ls[i]).map((c) => (/^\s*:-*:\s*$/.test(c) ? "c" : /:\s*$/.test(c) ? "r" : ""));
        else rows.push([cells(ls[i]), ls[i].endsWith(END)]);
      }
      const head = align || (live && rows.length === 1 && ls.slice(i).every((l) => !l.trim())); // (a table that has only begun: its first row is the header)
      const own = boxWay(rows.map(([cs]) => cs.join(" ")).join(" "), around);
      const wide = rows[0][0].length;
      const html = rows.map(([cs, open], r) => {
        if (cs.length > wide && head && r) cs = [...cs.slice(0, wide - 1), cs.slice(wide - 1).join("|")]; // a | in the text of its last cell
        const tag = head && !r ? "th" : "td";
        const row = cs.map((c, k) => {
          const at = align && align[k];
          const other = way(c, own);
          const h = text(c.trim() + (open && k === cs.length - 1 ? END : ""));
          return `<${tag}${at ? ` class="${at}"` : ""}>${other ? `<bdi${other}>${h}</bdi>` : h}</${tag}>`;
        });
        while (r && row.length < wide) row.push(`<${tag}></${tag}>`);
        return `<tr>${row.join("")}</tr>`;
      });
      return [`<table${own === around ? "" : ` dir="${own}"`}>${html.join("")}</table>`, i];
    }

    // One list from its first item on. What's indented under an item is in it, and so are bullets
    // that follow a numbered item without being indented (how models often write its sub-points).
    function list(ls, i, depth, around) {
      const from = i;
      const [, , mark] = ls[i].match(ITEM);
      const base = indentOf(ls[i]);
      const ol = /\d/.test(mark);
      const items = [];
      let gap = false; // after a blank line
      for (; i < ls.length; i++) {
        const l = ls[i];
        const it = items[items.length - 1];
        if (!l.trim()) {
          gap = true;
          it.lines.push("");
          continue;
        }
        const m = HR.test(l) ? null : l.match(ITEM);
        const by = indentOf(l);
        if (it && by > base + 1) {
          if (!it.cut) it.cut = Math.min(by, it.pad);
          it.lines.push(outdent(l, it.cut));
        } else if (m && /\d/.test(m[2]) === ol) items.push({ n: parseInt(m[2], 10), pad: by + m[2].length + (m[3].length > 4 ? 1 : m[3].length), lines: [m[4]] });
        else if (gap || (!m && begins(ls, i))) break;
        else it.lines.push(l.trimStart());
        gap = false;
      }
      let n = items[0].n;
      const own = boxWay(ls.slice(from, i).join(" "), around);
      const html = items.map((it, k) => {
        // (its first words stand beside the number or the dot, which stays on the list's side)
        let h = blocks(it.lines, depth + 1, own).replace(/^<p(?: class="h")?( dir="\w+")?>([\s\S]*?)<\/p>/, (_, other, words) => (other ? `<bdi${other}>${words}</bdi>` : words));
        h = h.replace(/^\[([ xX])\]\s+/, (_, c) => (c === " " ? "☐ " : "☑ "));
        const skip = ol && k && it.n > ++n; // a number left out on purpose
        if (skip) n = it.n;
        return `<li${skip ? ` value="${n}"` : ""}>${h}</li>`;
      });
      return [`<${ol ? `ol${items[0].n !== 1 ? ` start="${items[0].n}"` : ""}` : "ul"}${own === around ? "" : ` dir="${own}"`}>${html.join("")}</${ol ? "ol" : "ul"}>`, i];
    }

    const allBold = (h) => /^<strong>(?:(?!<\/?strong>)[\s\S])*<\/strong>:?$/.test(h);
    function blocks(ls, depth, around) {
      const out = [];
      let para = [];
      const flush = () => {
        if (!para.length) return;
        const h = text(para.map((l) => l.trim().replace(/\\$/, "")).join("\n")).replace(/\n/g, "<br>");
        if (h) out.push(`<p${o.note && allBold(h) ? ' class="h"' : ""}${way(para.join(" "), around)}>${h}</p>`);
        para = [];
      };
      for (let i = 0; i < ls.length; ) {
        const l = ls[i];
        const h = l.match(HEAD);
        if (!l.trim() || l === END) flush(), i++;
        else if (ownLine(l)) flush(), out.push(l.replace(END, "").trim()), i++;
        else if (h) {
          flush();
          const t = text(h[2].replace(/\s+#+(\u0001?)$/, "$1"));
          const tag = o.levels && h[1].length <= 2 ? "h3" : "h4";
          const at = way(h[2], around);
          out.push(o.note ? `<p class="h"${at}>${allBold(t) ? t : `<strong>${t}</strong>`}</p>` : `<${tag}${at}>${t}</${tag}>`);
          i++;
        } else if (HR.test(l)) flush(), out.push("<hr>"), i++;
        else if (/^\s*>/.test(l) && depth < DEEP) {
          flush();
          const q = [];
          for (; i < ls.length && /^\s*>/.test(ls[i]); i++) q.push(ls[i].replace(/^\s*> ?/, ""));
          const own = wayOf(q.join(" "), around);
          const inner = blocks(q, depth + 1, own);
          if (inner) out.push(`<blockquote${own === around ? "" : ` dir="${own}"`}>${inner}</blockquote>`);
        } else if (tableAt(ls, i) || (ITEM.test(l) && depth < DEEP)) {
          flush();
          const [html, next] = tableAt(ls, i) ? table(ls, i, around) : list(ls, i, depth, around);
          out.push(html);
          i = next;
        } else para.push(l), i++;
      }
      flush();
      while (out[out.length - 1] === "<hr>") out.pop(); // (a line with nothing under it)
      return out.join("");
    }
    return fill(blocks(lines, 0, "ltr")).replace(/\u0001/g, "");
  }

  // The line a note is about, as it is on the page (it's no Markdown), its formulas typeset in the
  // line, or as code if it is code. o.max: a longer one is cut there, and plain.
  function line(q, o = {}) {
    const code = codeIn(q);
    const cut = (s) => (s.length > o.max ? `${s.slice(0, o.max - 1)}…` : s);
    if (code != null) return `<code dir="ltr">${esc(cut(code))}</code>`;
    if (o.max && String(q || "").length > o.max) return esc(cut(q));
    const math = [];
    const draw = typeof o.tex === "function" ? o.tex : (t, display, as) => tex(t, display, as, !o.note);
    const t = eachMath(String(q == null ? "" : q).replace(/\u0000/g, ""), (t, _, as) => `\u0000${math.push(draw(t, false, as)) - 1}\u0000`);
    return esc(t).replace(/\u0000(\d+)\u0000/g, (_, i) => math[+i]);
  }

  // Puts an answer's HTML into el, touching only what changed. While an answer arrives, the part
  // that's already there stays as it is: what you've selected in it, a link you're about to press,
  // a wide table you've scrolled. Only a new line of it fades in.
  const SAME = /^(?:P|UL|OL|LI|TABLE|TBODY|TR|TD|TH|BLOCKQUOTE|PRE|CODE|STRONG|EM|DEL|A|BDI|H3|H4)$/;
  const LINE = /^(?:P|UL|OL|LI|TABLE|TR|PRE|BLOCKQUOTE|H3|H4)$/;
  const calm = globalThis.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };
  function merge(el, to) {
    const was = [...el.childNodes];
    const now = [...to.childNodes];
    now.forEach((n, i) => {
      const o = was[i];
      if (!o) {
        el.append(n);
        if (was.length && LINE.test(n.nodeName) && !calm.matches) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease" });
      } else if (o.isEqualNode(n)) return;
      else if (o.nodeType === 3 && n.nodeType === 3) {
        if (n.data.startsWith(o.data)) o.appendData(n.data.slice(o.data.length));
        else o.data = n.data;
      } else if (o.nodeName === n.nodeName && SAME.test(n.nodeName)) {
        for (const a of [...o.attributes]) if (!n.hasAttribute(a.name)) o.removeAttribute(a.name);
        for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
        merge(o, n);
      } else o.replaceWith(n);
    });
    for (const o of was.slice(now.length)) o.remove();
  }
  function show(el, html) {
    const t = el.ownerDocument.createElement("template");
    t.innerHTML = html;
    merge(el, t.content);
  }

  // ---------- copying ----------
  // What you copy out of a note pastes the way it reads. Paragraphs, lists, tables and links stay what
  // they are, a formula is what you'd type (not the little pieces it's drawn with), and the note's own
  // font, size and colours stay behind: from a dark page they'd be a dark box in your document.
  const UNCOPIED = "button, svg, input, select, textarea, style, script, [hidden], .tex-wait";
  const AS_IS = /^(?:STRONG|B|EM|I|U|DEL|S|CODE|BDI|SUB|SUP)$/;
  // top's content (range: only what's in it) as { text, html }. addresses: in the text too.
  function written(top, range, { addresses } = {}) {
    let text = "";
    let due = 0; // line ends before the next word
    let mark = ""; // a list item's number or dash, for its first line
    let exact = false; // in a block of code
    const lead = []; // what a line starts with: a list's indent, a quote's >
    let was = ""; // …and the line before it
    const line = (n) => (due = Math.max(due, n));
    const apart = () => line(/^ /.test(lead.at(-1)) ? 1 : 2); // a blank line between them, not in a list
    function put(s) {
      if (!s) return;
      const at = lead.join("");
      if (due || !text) {
        const blank = at.startsWith(was) ? was : was.startsWith(at) ? at : "";
        text = text && `${text.trimEnd()}${`\n${blank.trimEnd()}`.repeat(due - 1)}\n`;
        text += at.slice(0, at.length - mark.length) + mark;
        due = 0;
        mark = "";
        was = at;
      }
      text += exact ? s.replace(/\n/g, `\n${at}`) : s;
    }
    const inside = (el) => [...el.childNodes].map(walk).join("");
    const around = (tag, h, attrs = "") => (h ? `<${tag}${attrs}>${h}</${tag}>` : "");
    function formula(el, t) {
      const display = el.matches(".katex-display");
      const s = said(t, display ? `$$${t}$$` : `$${t}$`);
      if (!display) return put(s), esc(s);
      apart();
      s.split("\n").forEach((l) => (put(l), line(1)));
      apart();
      const h = esc(s).replace(/\n/g, "<br>");
      return el.closest("p") ? `<br>${h}<br>` : `<p>${h}</p>`;
    }
    function list(el, way) {
      const ol = el.nodeName === "OL";
      let n = ol ? el.start : 0;
      let first = 0;
      const items = [...el.children].map((li) => {
        if (li.hasAttribute("value")) n = li.value;
        mark = ol ? `${n}. ` : "- ";
        lead.push(" ".repeat(mark.length));
        line(1);
        const h = around("li", walk(li), li.getAttribute("value") ? ` value="${n}"` : "");
        lead.pop();
        mark = "";
        line(1);
        if (h && !first) first = n;
        n++;
        return h;
      });
      return around(ol ? "ol" : "ul", items.join(""), `${way}${ol && first > 1 ? ` start="${first}"` : ""}`);
    }
    function row(el) {
      const cells = [...el.children].filter((c) => !range || range.intersectsNode(c)).map((c) => [c, written(c, range, { addresses })]);
      if (!cells.some(([, c]) => c.text)) return "";
      line(1);
      put(cells.map(([, c]) => c.text.replace(/\s*\n\s*/g, " ")).join("\t"));
      line(1);
      return `<tr>${cells.map(([c, { html }]) => `<${c.localName}${c.className === "r" ? ' align="right"' : c.className === "c" ? ' align="center"' : ""}>${html}</${c.localName}>`).join("")}</tr>`;
    }
    function link(el) {
      const from = text.length;
      const h = inside(el);
      const to = el.getAttribute("href") || "";
      if (!h || !WEB.test(to)) return h;
      const words = text.slice(from).trim();
      if (words === label(to)) text = text.slice(0, from) + text.slice(from).replace(words, () => to); // (it was shortened)
      else if (addresses) put(` (${to})`);
      return `<a href="${esc(to)}">${h}</a>`;
    }
    function walk(n) {
      if (range && !range.intersectsNode(n)) return "";
      if (n.nodeType === 3) {
        if (range && getComputedStyle(n.parentElement).userSelect === "none") return "";
        let t = n.data;
        if (range && n === range.endContainer) t = t.slice(0, range.endOffset);
        if (range && n === range.startContainer) t = t.slice(range.startOffset);
        if (!exact) t = t.replace(/[\u200b\u2060\ufeff]/g, "").replace(/\s+/g, " ");
        if (!exact && (due || !text || /\s$/.test(text))) t = t.trimStart();
        put(t);
        return esc(t);
      }
      if (n.nodeType !== 1 || n.matches(UNCOPIED)) return "";
      const look = range && getComputedStyle(n);
      if (look && (look.display === "none" || look.visibility === "hidden")) return "";
      if (n.hasAttribute("data-tex")) return formula(n, n.getAttribute("data-tex"));
      const tag = n.nodeName;
      const way = n.getAttribute("dir") === "rtl" ? ' dir="rtl"' : "";
      if (tag === "BR") return (due = Math.min(due + 1, 2)), "<br>";
      if (tag === "HR") return apart(), "<hr>";
      if (tag === "A") return link(n);
      if (tag === "TR") return row(n);
      if (/^T(?:HEAD|BODY|FOOT)$/.test(tag)) return inside(n);
      if (tag === "SUB" || tag === "SUP") {
        const s = tiny(tag === "SUB" ? SUB : SUP, n.textContent);
        if (s) return put(s), around(tag.toLowerCase(), esc(n.textContent));
      }
      if (AS_IS.test(tag)) return around(n.localName, inside(n), way);
      if (tag === "LI") return inside(n);
      if (/^(?:P|H[1-6]|UL|OL|TABLE|PRE|BLOCKQUOTE)$/.test(tag)) {
        apart();
        if (tag === "BLOCKQUOTE") lead.push("> ");
        exact = tag === "PRE";
        const h = tag === "UL" || tag === "OL" ? list(n, way) : around(n.localName, inside(n), tag === "TABLE" ? `${way} border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse"` : way);
        exact = false;
        if (tag === "BLOCKQUOTE") lead.pop();
        apart();
        return h;
      }
      if (look ? /^(?:inline|contents)/.test(look.display) : tag !== "DIV") return inside(n);
      line(1);
      const h = around("div", inside(n), way);
      line(1);
      return h;
    }
    const html = /^(?:UL|OL|TABLE|PRE)$/.test(top.nodeName) || top.hasAttribute("data-tex") ? walk(top) : inside(top);
    return { text: text.trimEnd(), html };
  }
  // What's selected in root (Margin's own box on a page, or one of its pages), and what it's in
  function selected(root) {
    const sel = root.getSelection ? root.getSelection() : getSelection();
    let r = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (sel && sel.getComposedRanges && root.host && !(r && root.contains(r.startContainer))) {
      const [s] = sel.getComposedRanges({ shadowRoots: [root] });
      r = document.createRange();
      if (s) r.setStart(s.startContainer, s.startOffset), r.setEnd(s.endContainer, s.endOffset);
    }
    if (!r || r.collapsed || !root.contains(r.commonAncestorContainer)) return null;
    let top = r.commonAncestorContainer;
    if (top.nodeType !== 1) top = top.parentElement || top;
    if (top.nodeType !== 1) top = root.body || root.firstElementChild;
    const formula = [...root.querySelectorAll("[data-tex]")].find((f) => f.contains(top)); // (part of one: all of it)
    if (formula) return { top: formula, range: null };
    while (/^(?:STRONG|B|EM|I|U|DEL|S|CODE|BDI|SUB|SUP|A|SPAN|TBODY|THEAD|TR)$/.test(top.nodeName) && top.parentElement) top = top.parentElement;
    return { top, range: r };
  }
  // …put on the clipboard this way whenever you copy in root. "Select all" on a page is about the page,
  // and leaves its notes out; in a note (the one you pressed last: .picking) it's that note's text.
  function copying(root, hear = (where, type, fn) => where.addEventListener(type, fn, true)) {
    let on = null;
    if (root.host) {
      hear(window, "pointerdown", (e) => {
        const card = e.composedPath().find((el) => el.matches && el.matches(".card") && root.contains(el));
        if (on && on !== card) on.classList.remove("picking");
        if ((on = card)) card.classList.add("picking");
      }, true);
      hear(window, "keydown", (e) => {
        if (!on || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || !(/^a$/i.test(e.key) || (e.code === "KeyA" && !/^[a-z]$/i.test(e.key)))) return;
        const at = e.composedPath()[0];
        const text = on.isConnected && on.querySelector(".turns");
        if (!text || !text.offsetHeight || at.isContentEditable || (at.matches && at.matches("input, textarea, select"))) return;
        getSelection().selectAllChildren(text);
        e.preventDefault();
      }, true);
    }
    root.addEventListener("copy", (e) => {
      const at = e.composedPath()[0];
      if (!e.clipboardData || (at.matches && at.matches("input, textarea"))) return;
      const s = selected(root);
      const { text, html } = s ? written(s.top, s.range) : {};
      if (!text) return;
      e.clipboardData.setData("text/plain", text);
      e.clipboardData.setData("text/html", html);
      e.preventDefault();
    });
  }
  // Copy, from a button. Where a page doesn't let the clipboard be written to (or isn't https), the
  // old way: a copy of our own making. => did it work?
  async function clip({ text, html }) {
    const data = { "text/plain": text, "text/html": html };
    try {
      await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(Object.entries(data).map(([type, s]) => [type, new Blob([s], { type })])))]);
      return true;
    } catch {}
    let done = false;
    const give = (e) => {
      for (const [type, s] of Object.entries(data)) e.clipboardData.setData(type, s);
      e.preventDefault();
      e.stopImmediatePropagation();
      done = true;
    };
    addEventListener("copy", give, true);
    try {
      document.execCommand("copy");
    } catch {}
    removeEventListener("copy", give, true);
    return done;
  }
  // Copy this note: the line, what you asked and the answers (and where it's from)
  function copyNote({ quote, turns, from }) {
    const box = document.createElement("div");
    const o = { note: true };
    box.innerHTML = [
      quote ? `<blockquote${dir(quote)}>${line(quote, o)}</blockquote>` : "",
      ...turns.map((t) => `<p${dir(t.q)}><strong>${line(t.q, o)}</strong></p>${md(t.a, o)}`),
      from && WEB.test(from.url) ? `<p>${anchor(from.url, esc(from.title || label(from.url)))}</p>` : "",
    ].join("");
    return clip(written(box, null, { addresses: true }));
  }

  // ---------- while an answer is on its way ----------
  // Three small orange dots, swirling round one another where the answer will be: lovely to look at
  // when you do, and calm enough to keep reading beside. They follow one path, a third of it apart:
  // a ring that turns while it leans round, and draws together a little where it goes faster. Each
  // leaves a faint trail. Only movement and see-through change, so the browser keeps it smooth
  // however busy the page is. (Its size is its box: 26 px in a note, smaller in a title and in the list.)
  const SWIRL = 6.6; // seconds, once along the path
  const swirlPath = () => {
    const TURNS = 4; // (not a multiple of 3, or the three would lie on top of each other)
    const LEANS = 3; // (a multiple of 3, or they wouldn't share a path)
    const [tilt, ring, near, far, dim] = [1.1, 1.74, 1.3, 0.56, 0.5]; // (radians; the rest in dots)
    const n = (v) => String(+v.toFixed(3));
    const steps = Array.from({ length: 67 }, (_, i) => {
      const t = i / 66;
      const lean = 2 * Math.PI * LEANS * t;
      const turn = 2 * Math.PI * TURNS * t - 0.26 * Math.sin(lean);
      const r = ring * (0.92 + 0.08 * Math.cos(lean));
      const [x, y] = [Math.cos(turn) * r, Math.sin(turn) * Math.cos(tilt) * r];
      const close = (Math.sin(turn) + 1) / 2; // 0: at the back … 1: in front
      const [c, k] = [Math.cos(lean), Math.sin(lean)];
      return `${n(t * 100)}%{transform:translate(${n((c * x - k * y) * 100)}%,${n((k * x + c * y) * 100)}%) scale(${n(far + (near - far) * close)});opacity:${n(dim + (1 - dim) * close)}}`;
    });
    return `@keyframes swirl{${steps.join("")}}`;
  };
  // (--at: every one on the page is at the same point of the path, and one that's drawn again goes on where it was)
  const swirl = () => `<span class="swirl" aria-hidden="true" style="--at:${-(Math.round(performance.now()) % (SWIRL * 1000))}ms">${"<i></i>".repeat(9)}</span>`;

  // Beside it, a word or two on what is really happening right now, and nothing that's made up.
  const SAYS = { ask: "On it", line: "Next in line", think: "Thinking", search: "Searching the web", again: "Trying again", long: "Still on it" };
  const LONG = 12000; // ms without anything from the AI, before it's "Still on it"
  const STAY = 1500; // ms: each can be read before the next one comes...
  const FRESH = 250; // ...unless it only just appeared, so nobody has read it yet
  // (three times the same word over it, each lit in another place: fading in and out one after the
  // other, they're a soft light that passes over it, without the page being painted again)
  const word = (w) => `<span>${w}${`<i data-w="${w}"></i>`.repeat(3)}</span>`;
  // root(): where the notes are. Each question (a turn of a note) has its own.
  function waits(root) {
    const told = new WeakMap();
    let count = 0;
    const of = (turn) => {
      let w = told.get(turn);
      if (!w) {
        const now = Date.now();
        told.set(turn, (w = { n: ++count, real: "ask", at: now, says: "ask", since: now, timer: 0 }));
        look(w);
      }
      return w;
    };
    function look(w) {
      clearTimeout(w.timer);
      const now = Date.now();
      const quiet = w.real === "ask" || w.real === "again";
      const says = quiet && now - w.at >= LONG ? "long" : w.real;
      if (says !== w.says) {
        const shown = now - w.since;
        if (shown > FRESH && shown < STAY) return void (w.timer = setTimeout(look, STAY - shown, w));
        w.says = says;
        w.since = now;
        const el = root()?.querySelector(`.skel[data-n="${w.n}"] .say`); // (none: its answer is there)
        if (el && shown <= FRESH) el.innerHTML = word(SAYS[says]);
        else if (el) {
          for (const old of el.children) old.className = "out";
          el.insertAdjacentHTML("beforeend", word(SAYS[says]));
          setTimeout(() => el.querySelectorAll(".out").forEach((old) => old.remove()), 260);
        }
      }
      if (quiet && says !== "long") w.timer = setTimeout(look, w.at + LONG - now, w);
    }
    return {
      html(turn) {
        const w = of(turn);
        return `<div class="skel" role="status" aria-label="Waiting for the answer" data-n="${w.n}">${swirl()}<span class="say" aria-hidden="true">${word(SAYS[w.says])}</span></div>`;
      },
      // the question got to another step: "ask" (it's being asked), "line", "think", "search", "again"
      now(turn, real) {
        const w = turn && SAYS[real] && of(turn);
        if (!w || w.real === real) return;
        w.real = real;
        w.at = Date.now();
        look(w);
      },
    };
  }

  // How an answer looks, wherever it is (in an element of class "a"). Long words and addresses wrap
  // instead of pushing a note wider; what really can't (a wide table, a line of code, a long
  // formula) scrolls sideways on its own, and fades out on the side where it goes on.
  const css = `
.a { overflow-wrap: break-word; font-feature-settings: "kern"; text-rendering: optimizeLegibility; }
.a p { margin: 0 0 8px; }
.a .h { margin-bottom: 4px; }
.a .h:not(:first-child) { margin-top: 13px; }
.a strong { font-weight: 650; }
.a del { color: var(--muted); }
.a :is(sub, sup) { font-size: .75em; line-height: 0; }
.a a { color: color-mix(in srgb, var(--accent, var(--focus)) 76%, var(--ink)); text-decoration: underline 1px color-mix(in srgb, currentColor 36%, transparent); text-underline-offset: 2.5px; border-radius: 3px; transition: text-decoration-color .15s ease; }
.a a:hover { text-decoration-color: currentColor; }
.a a:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 70%, transparent); outline-offset: 2px; }
.a :is(ul, ol) { margin: 2px 0 8px; padding: 0; padding-inline-start: 20px; }
.a li { margin: 3px 0; padding-inline-start: 2px; }
.a li > :is(ul, ol) { margin: 3px 0 5px; }
.a li > p { margin: 5px 0 0; }
.a li::marker { color: var(--quiet, var(--muted)); }
.a ol > li::marker { font-variant-numeric: tabular-nums; font-size: .92em; }
.a code { background: color-mix(in srgb, var(--ink) 6.5%, transparent); padding: 1.5px 5px; border-radius: 5px; font: .89em/1.4 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.a pre { margin: 6px 0 10px; background: color-mix(in srgb, var(--ink) 5%, transparent); box-shadow: inset 0 0 0 .5px var(--line); padding: 10px 12px; border-radius: 10px; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; tab-size: 4; }
.a pre code { background: none; padding: 0; line-height: 1.55; overflow-wrap: normal; }
.a blockquote { margin: 4px 0 8px; padding: 0; padding-inline-start: 8px; color: var(--muted); border: 0 solid var(--line); border-inline-start-width: 2px; }
/* (formulas and code read from left to right in every language) */
.katex, .a :is(code, pre), .tex-src { direction: ltr; unicode-bidi: isolate; }
.a pre { text-align: left; }
.a hr { border: 0; height: 1px; background: var(--hair, var(--line)); margin: 12px 0; }
.a .katex-display { margin: 8px 0; overflow-x: auto; overflow-y: hidden; padding: 3px 0; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
/* tables: hairline rules, numbers in columns */
.a table { border-collapse: collapse; margin: 6px 0 10px; font-size: .925em; line-height: 1.45; display: block; max-width: 100%; overflow-x: auto; font-variant-numeric: tabular-nums; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.a :is(th, td) { border-bottom: 1px solid var(--line); padding: 5px 0; padding-inline-end: 14px; text-align: start; vertical-align: top; overflow-wrap: normal; min-width: 2em; }
.a :is(th, td):last-child { padding-inline-end: 2px; }
.a :is(th, td).r { text-align: right; }
.a :is(th, td).c { text-align: center; }
.a th { font-weight: 600; color: var(--ink); border-bottom-color: color-mix(in srgb, var(--ink) 22%, transparent); }
.a tr:last-child td { border-bottom: 0; }
.a > :first-child { margin-top: 0; }
.a > :last-child, .a :is(li, blockquote) > :last-child { margin-bottom: 0; }
.tex-src { font: .89em ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; color: var(--muted); }
/* (a line of code you asked about) */
:is(.quote, .q) > code { font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; font-size: .93em; font-style: normal; white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2; }
/* On a page Margin's notes are beside its text, not in it: "select all" and printing leave them out.
   A note's own text can be selected from the moment you press in it (see copying). */
:host .root, .body button { user-select: none; }
.picking .body { user-select: text; }
@media print { :host .root { display: none; } }
@media screen {
  @supports (animation-timeline: scroll()) {
    .a :is(table, pre, .katex-display) { mask: linear-gradient(90deg, #000 calc(100% - 28px), transparent) 0 0 / calc(100% + 28px) 100% no-repeat; animation: goes-on linear both; animation-timeline: scroll(self inline); }
    .a :is(table[dir="rtl"], [dir="rtl"] table) { mask-image: linear-gradient(-90deg, #000 calc(100% - 28px), transparent); mask-position: 100% 0; }
  }
}
@keyframes goes-on { from { mask-size: 100% 100%; } to { mask-size: calc(100% + 28px) 100%; } }
/* while an answer arrives: a formula still being written is a quiet placeholder, and a small dot
   breathes at the end of the text (it takes no room, so it never sends a word to the next line) */
.tex-wait { display: block; height: 22px; margin: 8px auto; width: 40%; border-radius: 6px; background: linear-gradient(90deg, var(--chip) 0%, color-mix(in srgb, var(--accent) 12%, var(--chip)) 50%, var(--chip) 100%) 0 0 / 200% 100%; animation: shimmer 1.8s ease-in-out infinite; }
.tex-wait.inline { display: inline-block; height: .9em; width: 3em; margin: 0 2px; vertical-align: -.05em; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
.card.busy .turns > .a:last-child > p:last-child::after,
.card.busy .turns > .a:last-child > :is(ul, ol):last-child > li:last-child:not(:has(> :is(ul, ol, pre, table, .katex-display):last-child))::after,
.card.busy .turns > .a:last-child > :is(ul, ol):last-child > li:last-child > :is(ul, ol):last-child > li:last-child:not(:has(> :is(ul, ol, pre, table, .katex-display):last-child))::after,
.card.busy .turns > .a:last-child > blockquote:last-child > p:last-child::after {
  content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-inline: 5px -11px; vertical-align: .1em;
  background: var(--accent); animation: breathe 1.4s ease-in-out infinite;
}
@keyframes breathe { 50% { opacity: .3; } }
/* while it's on its way (see swirl): always Claude's orange, whatever colour the note has */
.skel { display: flex; align-items: center; gap: 9px; min-height: 26px; }
.swirl { position: relative; display: block; flex: none; width: 26px; height: 26px; margin-inline-start: -3px; animation: say-in .3s ease .1s both; }
.swirl i {
  position: absolute; left: 40%; top: 40%; width: 20%; height: 20%; border-radius: 50%; background: radial-gradient(circle at 36% 30%, #f3b298, #d97757 60%, #cd6a4a);
  animation: swirl ${SWIRL}s linear calc(var(--at, 0s) - ${SWIRL}s - var(--d) * ${+(SWIRL / 3).toFixed(3)}s + var(--g, 0) * 40ms) infinite;
}
.swirl i:nth-child(3n + 1) { --d: 0; }
.swirl i:nth-child(3n + 2) { --d: 1; }
.swirl i:nth-child(3n) { --d: 2; }
/* (the trails, faintest first, so the dots themselves lie on top) */
.swirl i:nth-child(-n + 6) { --g: 1; background: rgb(217 119 87 / .21); }
.swirl i:nth-child(-n + 3) { --g: 2; background: rgb(217 119 87 / .1); }
${swirlPath()}
/* (what's being done: one word goes, the next one comes, in the same place, and a soft light passes over it) */
.say { display: inline-grid; font-size: 13px; line-height: 20px; letter-spacing: -.01em; white-space: nowrap; user-select: none; color: var(--muted); }
.say > span { grid-area: 1 / 1; position: relative; width: max-content; animation: say-in .35s ease .1s both; }
.say i {
  position: absolute; inset: 0; font-style: normal; opacity: 0; color: transparent; animation: light ${SWIRL / 2}s linear calc(.5s + var(--n) * ${SWIRL * 0.07}s) infinite;
  background: linear-gradient(97deg, transparent calc(var(--n) * 32% - 16%), #d97757 calc(var(--n) * 32% + 18%), transparent calc(var(--n) * 32% + 52%)); -webkit-background-clip: text; background-clip: text;
}
.say i::before { content: attr(data-w); }
.say i:nth-of-type(1) { --n: 0; }
.say i:nth-of-type(2) { --n: 1; }
.say i:nth-of-type(3) { --n: 2; }
.say > .out { animation: say-out .22s ease both; }
@keyframes say-in { from { opacity: 0; } }
@keyframes say-out { to { opacity: 0; } }
@keyframes light { 14% { opacity: 1; } 28%, to { opacity: 0; } }
.card.big .swirl { width: 32px; height: 32px; }
.card.big .say { font-size: 15.5px; }
@media (forced-colors: active) { .say i { display: none; } }
@media (prefers-reduced-motion: reduce) {
  .swirl i:nth-child(-n + 6) { display: none; }
  .swirl i { transform: translate(calc((var(--d) - 1) * 150%)); animation: breathe 2.6s ease-in-out calc(var(--d) * .4s) infinite; }
  .say > span { animation: none; }
  .say i { display: none; }
}
/* A note, big (see bigNote): in the middle of the screen over a soft shade, in bigger type. It's for
   reading: the line it's about on top, and one button, which puts it back. */
.big-shade { position: fixed; inset: 0; z-index: 2147482990; pointer-events: auto; background: rgba(0,0,0,.26); animation: shade-in .24s ease; transition: opacity .2s ease; }
.dark .big-shade { background: rgba(0,0,0,.5); }
.big-shade.out { opacity: 0; }
@keyframes shade-in { from { opacity: 0; } }
.card.big {
  --pad: 32px; position: fixed; left: 0; right: 0; top: var(--big-top, 6vh); margin: 0 auto; width: min(780px, 100% - 24px); max-height: calc(96vh - var(--big-top, 6vh));
  z-index: 2147482991; border-radius: 22px; box-shadow: var(--shadow-lift, var(--lift)); animation: none; transition: none;
}
.card.big .head { padding: 22px var(--pad) 10px; cursor: default; }
.card.big .title { padding: 0 58px 0 0; font-size: 18px; line-height: 25px; letter-spacing: -.015em; -webkit-line-clamp: 3; cursor: default; }
.card.big .title[dir="rtl"] { padding: 0 0 0 58px; }
.card.big .head .dot { margin-top: 8px; }
.card.big .body { max-height: none; padding: 2px 0 24px var(--pad); overscroll-behavior: contain; outline: none; }
.card.big .body > :not(.pic) { width: calc(100cqw - 2 * var(--pad)); }
.card.big .body .quote { display: -webkit-box; -webkit-line-clamp: 3; margin: 2px 0 18px; padding-inline-start: 12px; font-size: 14px; line-height: 21px; }
.card.big .a { font-size: 16.5px; line-height: 1.62; }
.card.big .a p { margin-bottom: 11px; }
.card.big .a li { margin: 5px 0; }
.card.big .a > :last-child, .card.big .a :is(li, blockquote) > :last-child { margin-bottom: 0; }
.card.big .q { margin: 22px 0 10px; padding-top: 22px; font-size: 15.5px; line-height: 22px; }
.card.big .q:first-child { margin-top: 0; padding-top: 0; }
.card.big .foot { padding: 0 var(--pad) 20px; }
.card.big .foot input { font-size: 14.5px; }
.card.big > .more:not(:has(.more-row)), .card.big .more-row { padding: 0 var(--pad) 24px; }
.card.big .hbs { opacity: 1; top: 18px; right: 18px; padding: 0; background: none; }
.card.big .title[dir="rtl"] ~ .hbs { left: 18px; right: auto; padding: 0; background: none; }
.card.big .hb:not([data-act="expand"], [data-act="copy"]), .card.big .grip { display: none; }
.card.big .hb { width: 32px; height: 32px; border-radius: 50%; color: var(--muted); }
.card.big .hb[data-act="expand"] { order: 1; background: var(--chip); }
.card.big .hb:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, var(--chip)); }
@media (max-width: 620px) { .card.big { --pad: 22px; } }
/* (its place stays free meanwhile, so nothing behind it moves) */
.card.stand { opacity: 0; pointer-events: none; animation: none; transition: none; }
`;

  // ---------- one note, big ----------
  // A note grows out of its place into the middle of the screen, over a soft shade, and goes back into
  // it: by the same button, Esc, or a press beside it. The same in chats and on websites. It's the
  // note itself that goes there, not another one: nothing in it is drawn anew.
  //   layer: what it's shown in · still(): no movement, please · over(): a menu lies over it, so Esc is for that
  //   band(): between which heights small notes can be seen (they're cut at the chat's edges)
  //   leave(id, stand): it's about to go. `stand`, an empty one, keeps its place free meanwhile
  //   draw(id): it's big now, or small again and back in its place
  function bigNote({ layer, still, over, band, leave, draw }) {
    const shade = document.createElement("div");
    shade.className = "big-shade";
    const EASE = "cubic-bezier(.22,.8,.24,1)";
    const SOON = 400; // ms: so soon after it opened, a press belongs to the one that opened it
    let now = null; // { id, card, stand, look: its own styles, y: how far it was scrolled, turns, keyed: opened with the keyboard, at: when }
    let gone = 0;

    const bodyOf = (card) => card.querySelector(".body");
    const empty = (card) => {
      const el = card.cloneNode(false);
      el.removeAttribute("data-id");
      el.setAttribute("aria-hidden", "true");
      el.inert = true;
      return el;
    };
    // The way between the two: one sheet of paper that grows (or shrinks) as it goes, while what's
    // written on it changes over. `trace` is what you see of a note right now, lying over everything
    // (only what you see: a long answer has much more, and a copy of that would take its time).
    function trace(card, r) {
      const copy = empty(card);
      Object.assign(copy.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, right: "auto", margin: "0", width: `${r.width}px`, height: `${r.height}px`, maxHeight: "none", zIndex: "2147482992", pointerEvents: "none", animation: "none", transition: "none" });
      const put = (el, into) => {
        const c = into.appendChild(el.cloneNode(true));
        const pics = el.querySelectorAll("canvas"); // (a copy of a picture is empty, and so is one of a field)
        c.querySelectorAll("canvas").forEach((cv, i) => pics[i].width && cv.getContext("2d").drawImage(pics[i], 0, 0));
        const typed = el.querySelector("input");
        if (typed) c.querySelector("input").value = typed.value;
        return c;
      };
      const placed = [];
      for (const el of card.children) {
        if (!el.matches(".body")) {
          const c = put(el, copy);
          const now = [el, ...el.querySelectorAll(".hbs")].map((k) => getComputedStyle(k).opacity); // (its buttons, if the mouse is there)
          [c, ...c.querySelectorAll(".hbs")].forEach((k, i) => (k.style.opacity = now[i]));
        } else if (el.offsetHeight) {
          const b = el.getBoundingClientRect();
          const page = copy.appendChild(el.cloneNode(false));
          Object.assign(page.style, { position: "relative", flex: `1 1 ${b.height}px`, minHeight: "0", height: "auto", maxHeight: "none", overflow: "hidden", animation: "none", maskImage: getComputedStyle(el).maskImage });
          for (const part of el.querySelectorAll(":scope > :not(.turns), .turns > .q, .turns > .a > *")) {
            const p = part.getBoundingClientRect();
            if (!p.height || p.bottom < b.top || p.top > b.bottom) continue;
            const c = part.parentNode.matches(".a") ? put(part, page.appendChild(part.parentNode.cloneNode(false))) : put(part, page);
            const own = c.parentNode === page ? c : c.parentNode;
            c.style.margin = "0";
            Object.assign(own.style, { position: "absolute", margin: "0", minHeight: "0", left: `${p.left - b.left}px`, top: `${p.top - b.top}px`, width: `${p.width}px` });
            placed.push([c, own, p.top - b.top]);
          }
        }
      }
      layer.appendChild(copy);
      // (a list's first line brings space of its own above it, which counted for the note as a whole)
      const top = placed.length && placed[0][1].parentNode.getBoundingClientRect().top;
      const off = placed.map(([c, , y]) => c.getBoundingClientRect().top - top - y);
      placed.forEach(([, own, y], i) => off[i] && (own.style.top = `${y - off[i]}px`));
      return copy;
    }
    const written = (copy) => Object.assign(copy.style, { background: "none", boxShadow: "none" }); // (only the writing, no paper)
    const go = (el, frames, duration, more) => el.animate(frames, { duration, easing: EASE, ...more });
    const last = (copy, frames, duration) => (go(copy, frames, duration, { fill: "forwards" }).onfinish = () => copy.remove());
    // Where a note is on the screen, how round it is, and how much of it is cut off (with its shadow, 90 px around it)
    const seat = (card) => {
      const { left, top, width, height } = card.getBoundingClientRect();
      const { top: from, bottom: to } = (band && !card.matches(".big") && band()) || { top: -1e4, bottom: 1e4 };
      const { borderTopLeftRadius, boxShadow } = getComputedStyle(card);
      return { left, top, width, height, round: parseFloat(borderTopLeftRadius) || 0, over: Math.max(-90, from - top), under: Math.max(-90, top + height - to), shadow: boxShadow };
    };
    // From one place to the other, as frames for something whose own place is `r`: at every moment
    // it's as wide, as high and as round as the paper is by then. (paper: it has the shadow, too)
    const way = (r, a, b, paper) =>
      Array.from({ length: 9 }, (_, i) => {
        const at = (k) => a[k] + ((b[k] - a[k]) * i) / 8;
        const s = at("width") / r.width;
        const px = (k) => `${at(k) / s}px`;
        const frame = { transform: `translate(${at("left") - r.left}px, ${at("top") - r.top}px) scale(${s})`, height: px("height"), maxHeight: "none", borderRadius: px("round"), clipPath: `inset(${px("over")} -90px ${px("under")} -90px)` };
        if (paper && i % 8 === 0) frame.boxShadow = (i ? b : a).shadow.replace(/(-?[\d.]+)px/g, (m, n) => `${n / s}px`);
        return frame;
      });

    // Esc closes it. Arrows, space and Page Down read on in it, and only in it: the page behind it
    // stays where it is, and its own shortcuts hear nothing of this.
    const escape = (e) => {
      if (e.key !== "Escape" || composing(e) || (over && over())) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    const DOWN = { " ": true, ArrowDown: true, PageDown: true, End: true, ArrowUp: false, PageUp: false, Home: false };
    const typing = (e) => {
      e.stopPropagation();
      const body = now && bodyOf(now.card);
      const at = e.composedPath()[0];
      if (e.type !== "keydown" || !body) return;
      if (e.key === "Tab") {
        const stops = [...now.card.querySelectorAll("button, input, a[href]")].filter((el) => !el.disabled && el.checkVisibility({ visibilityProperty: true }));
        if (at === stops[e.shiftKey ? 0 : stops.length - 1]) stops[e.shiftKey ? stops.length - 1 : 0].focus(), e.preventDefault(); // (round and round in it)
        return;
      }
      if (!(e.key in DOWN) || at.matches("input, textarea") || (e.key === " " && at.matches("button, a"))) return;
      if (DOWN[e.key] && !e.shiftKey ? body.scrollTop + body.clientHeight >= body.scrollHeight - 1 : body.scrollTop < 1) e.preventDefault();
    };
    const wheel = (e) => {
      const body = now && e.currentTarget === now.card && bodyOf(now.card);
      const inside = body && body.contains(e.target) && body.scrollHeight > body.clientHeight + 1;
      if (now && !inside && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) e.preventDefault();
    };
    const KEYS = ["keydown", "keypress", "keyup"];
    // A press beside it, or on its button, puts it back (not the second one of a double-click that opened it)
    const press = () => now && performance.now() - now.at > SOON && close({ pressed: true });
    shade.addEventListener("click", press);
    shade.addEventListener("wheel", wheel, { passive: false });

    // Reading on with the keyboard needs the text to be what the keys are for, unless you're writing
    function ready() {
      const body = now && bodyOf(now.card);
      const at = now && now.card.getRootNode().activeElement;
      if (!body || (at && at !== now.card && now.card.contains(at))) return;
      body.tabIndex = -1;
      body.focus({ preventScroll: true });
    }

    function open(id, card) {
      close({ quick: true });
      const r = seat(card);
      const moves = !still() && r.width > 0;
      const at = card.getRootNode().activeElement;
      const keyed = !!at && card.contains(at) && at.matches(":focus-visible");
      const was = moves && trace(card, r);
      // Where you are in it: the passage at the top of what you see. (At the end of an answer that has
      // just come in, you'll want to read it from its start.)
      const body = bodyOf(card);
      const y = body ? body.scrollTop : 0;
      const top = body && body.getBoundingClientRect().top;
      const parts = body && y > 1 ? [...body.querySelectorAll(".turns > .q, .turns > .a > *")] : [];
      const place = y + (body ? body.clientHeight : 0) >= (body ? body.scrollHeight : 0) - 2 ? parts.filter((el) => el.matches(".q")).pop() : parts.find((el) => el.getBoundingClientRect().bottom > top + 12);
      const stand = empty(card);
      stand.classList.add("stand");
      leave(id, stand);
      now = { id, card, stand, look: card.style.cssText, y, turns: card.querySelectorAll(".turns > *").length, keyed, at: performance.now() };
      for (const a of card.getAnimations()) a.cancel();
      for (const k of ["left", "top", "width", "height", "z-index", "visibility", "clip-path", "display"]) card.style.removeProperty(k);
      card.replaceWith(stand);
      card.classList.add("big");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      clearTimeout(gone);
      shade.className = "big-shade";
      shade.style.pointerEvents = "";
      draw(id);
      layer.append(shade, card);
      // a short one stands a little above the middle, a long one has nearly the whole height
      card.style.setProperty("--big-top", "4vh");
      card.style.setProperty("--big-top", `${Math.max(4, Math.min(16, (42 * (innerHeight - card.offsetHeight)) / innerHeight)).toFixed(1)}vh`);
      if (body) body.scrollTop = place && place.offsetHeight ? place.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 2 : 0;
      addEventListener("keydown", escape, true);
      for (const t of KEYS) card.addEventListener(t, typing);
      card.addEventListener("wheel", wheel, { passive: false });
      // (the second press of a double-click isn't for what happens to fly past under the mouse)
      card.style.pointerEvents = "none";
      setTimeout(() => now && now.card === card && card.style.removeProperty("pointer-events"), SOON);
      ready();
      if (!moves) return;
      const big = seat(card);
      go(card, way(big, r, big, true), 300);
      for (const el of card.children) go(el, [{ opacity: 0, offset: 0 }], 200, { delay: 40, fill: "backwards" });
      written(was);
      go(was, [{ opacity: 1 }, { opacity: 0 }], 110, { fill: "forwards" });
      last(was, way(r, r, big), 300);
    }
    // quick: it's going anyway (deleted, another chat) · pressed: by a press, whose second half (of a
    // double-click) must not land on the page behind it · then(): done before it flies back (the page
    // goes to its line)
    function close({ quick, pressed, then } = {}) {
      if (!now) return;
      const { id, card, stand, look, y, turns, keyed } = now;
      const r = seat(card);
      const moves = !quick && !still() && r.width > 0;
      const was = moves && trace(card, r);
      now = null;
      removeEventListener("keydown", escape, true);
      for (const t of KEYS) card.removeEventListener(t, typing);
      card.removeEventListener("wheel", wheel);
      for (const a of card.getAnimations()) a.cancel();
      card.classList.remove("big");
      card.removeAttribute("aria-modal");
      card.style.cssText = look;
      if (quick) shade.remove();
      else {
        shade.classList.add("out");
        shade.style.pointerEvents = pressed ? "" : "none";
        gone = setTimeout(() => shade.remove(), pressed ? 380 : 220);
      }
      stand.replaceWith(card);
      draw(id);
      // (where you were in it before; or at the end, if there's something new)
      if (bodyOf(card)) bodyOf(card).scrollTop = card.querySelectorAll(".turns > *").length === turns ? y : 1e6;
      if (then) then();
      if (quick) return;
      const button = keyed && card.querySelector('[data-act="expand"]');
      if (button) button.focus({ preventScroll: true });
      for (const a of card.getAnimations()) if (a.animationName !== "flash") a.cancel(); // (it was here all along: no second entrance)
      if (!moves) return;
      const to = seat(card);
      const there = to.width && card.checkVisibility({ visibilityProperty: true }) && to.over < to.height && to.under < to.height && to.top < innerHeight && to.top + to.height > 0;
      if (!there) return void last(was, [{ opacity: 1 }, { opacity: 0 }], 160);
      const small = trace(card, to);
      written(small);
      last(was, way(r, r, to, true), 260);
      for (const el of was.children) go(el, [{ opacity: 0 }], 110, { fill: "forwards" });
      go(small, [{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], 260, { easing: "linear" });
      last(small, way(to, r, to), 260);
      go(card, [{ opacity: 0 }, { opacity: 0 }], 260); // (there when they are)
    }
    return {
      get id() {
        return now && now.id;
      },
      open,
      close,
      press,
      ready,
    };
  }
  // Margin's own pages (your notes, the study sheet, sharing): the same looks, and the page's own rules
  // win; and what you copy there pastes as from a note
  function dress(doc) {
    copying(doc);
    const style = doc.createElement("style");
    style.textContent = css;
    doc.head.prepend(style);
  }

  // Why no answer came, as a note says it: the button under it already says "Try again"
  const problem = (t) =>
    String(t)
      .replace(/(?:[,;]?\s+(?:then|or|and))?\s*\btry again\.?\s*$/i, "")
      .replace(/([^\s.!?…:"”)])\s*$/, "$1.");

  globalThis.MarginMd = { esc, tex, md, line, plain, inWords, asCode, codeIn, dir, wordsIn, lengthOf, bare, composing, show, copying, copyNote, css, dress, bigNote, problem, swirl, waits };
})();
