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
  // $$…$$ and \[…\] (display), \(…\) and $…$ (inline), found in one left-to-right pass, so one kind
  // can't cut into another. A $…$ follows Pandoc's rule, so prices stay prices: no space just inside
  // either $, and no digit right after the closing one ("$5 and $10"). It may wrap onto the next line
  // but not across a blank line. An unclosed one (an answer still coming in) is left as text until it
  // closes. Words in a formula can have one of their own: $y = 2 \text{ when $a = 1$}$.
  const MATH_RE = new RegExp(
    [
      /(?<!\\)\$\$([\s\S]+?)\$\$/.source,
      /(?<!\\)\\\[([\s\S]+?)\\\]/.source,
      /(?<!\\)\\\(((?:\\(?:text\w*|mbox)\{[^{}\n\\]*\\\((?:[^{}\n\\]|\\[a-zA-Z])*\\\)[^{}\n\\]*\}|[\s\S])+?)\\\)/.source,
      /(?<!\\)\$(?=[^\s$])((?:\\(?:text\w*|mbox)\{[^{}$\n]*(?:\$[^{}$\n]+\$[^{}$\n]*)+\}|\\[\s\S]|[^$\\\n]|\n(?![ \t]*\n))+?)(?<=[^\s\\])\$(?!\d)/.source,
    ].join("|"),
    "g"
  );
  // fn(TeX, display, as written) for every formula in s, also those whose signs got lost (see below:
  // "as written" has them again). live: s is still arriving; fn(null, display) is one that's half there.
  function eachMath(s, fn, live) {
    const parts = []; // what's between two formulas, and the formulas
    let from = 0;
    let half = false;
    for (const m of s.matchAll(MATH_RE)) {
      // (its words aren't at their end yet: what closed was the formula in them)
      if (live && (m[3] || m[4]) && /\\(?:text\w*|mbox)\{[^{}]*$/.test(m[3] || m[4]) && /^[^{}\n]{0,200}(?:\}(?:(?!\\\)|\$)[^\n]){0,200})?$/.test(s.slice(m.index + m[0].length))) {
        s = s.slice(0, m.index);
        half = true;
        break;
      }
      if (m[3] && /(?<!\\)\$/.test(m[3].replace(/\\(?:text\w*|mbox)\{[^{}]*\}/g, ""))) continue; // (\(a$ and $b\): two, mixed up)
      parts.push(s.slice(from, m.index), m);
      from = m.index + m[0].length;
    }
    parts.push(s.slice(from));
    const maybe = parts.some((t, i) => i % 2 === 0 && HINT.test(t)) || (live && COMING.test(parts[parts.length - 1]));
    deepest = 0;
    const lost = maybe && parts.length === 1 && lostIn(s);
    return parts
      .map((t, i) => {
        if (i % 2) return fn(t[1] ?? t[2] ?? t[3] ?? t[4], t[1] != null || t[2] != null, t[0]);
        return maybe ? loose(t, fn, { lost, before: i ? "$" : "", live: live && !half && i === parts.length - 1 }) : t;
      })
      .join("") + (half ? fn(null, false) : "");
  }

  // ---------- formulas whose signs got lost ----------
  // ChatGPT writes \( … \). Where its page doesn't typeset that, its Markdown has eaten the \ before
  // every sign: ( … ) is what's left, with a \ for \\ in it, a comma for \, and { for \{. And now and
  // then an AI forgets the signs around a formula, or mixes them up. What can only be a formula is one
  // all the same. Words, prices, paths (C:\temp), patterns (\d+) and code stay what they are.
  const HINT = /\\(?:[A-Za-z]{2}|[()[\]$\\])|[\^_]\{|\{,\}|\$[^\S\n]|\$\$|\$[^$\n]+\\[)\]]/;
  const COMING = /\\[A-Za-z]?$|(?:^|\n)[^\S\n]*\[[^\S\n]*(?:$|\n)/; // …and one that's on its way: "\f", or a line that's only [
  // How many things a command is about: \frac{a}{b} two, \hat{x} one, \alpha none
  const TAKES = {};
  for (const [n, all] of Object.entries({
    1: "sqrt operatorname boxed cancel bcancel xcancel sout phantom hphantom vphantom smash substack underbrace overbrace pmod pod tag xrightarrow xleftarrow not overleftarrow overleftrightarrow overgroup undergroup utilde underbar dddot ddddot mathds mathbbm mathbb ce pu si unit num ang abs norm ev expval bra ket order vb va vu dv pdv dd",
    2: "frac dfrac tfrac cfrac sfrac nicefrac flatfrac binom dbinom tbinom overset underset stackrel textcolor colorbox cancelto braket ketbra comm SI",
  })) for (const c of all.split(" ")) TAKES[c] = +n;
  const takes = (c) => TAKES[c] ?? +(!!ACCENT[c] || STYLE.test(c) || WORDS.test(c));
  // …and the ones about nothing that aren't in SIGN
  const ALONE = new Set(
    ("mid nmid colon bmod mod hdots iddots vert lvert rvert Vert lVert rVert surd smallint argmax argmin sgn sign diag rank tr Tr Var Cov lcm Hom Aut End coker supp Span grad curl laplacian cross vdot differential ohm degrees celsius degreeCelsius micro angstrom " +
      "nleq ngeq nless ngtr nparallel nsubseteq nrightarrow nRightarrow sqcup sqcap uplus biguplus bigsqcup bigodot wr amalg diamond Diamond lozenge triangleleft triangleright trianglelefteq trianglerighteq bowtie ltimes rtimes sqsubseteq sqsupseteq dashv vDash Vdash flat natural sharp clubsuit diamondsuit heartsuit spadesuit wp eth mho complement leadsto rightsquigarrow twoheadrightarrow hookleftarrow rightharpoonup rightharpoondown leftharpoonup leftharpoondown curvearrowright circlearrowleft circlearrowright updownarrow Updownarrow Uparrow Downarrow nwarrow swarrow varGamma varDelta varTheta varLambda varXi varPi varSigma varPhi varPsi varOmega digamma hslash eqcirc risingdotseq defeq indep qed Reals reals Complex cnums natnums Alpha Beta Epsilon Zeta Eta Iota Kappa Mu Nu Rho Tau Chi").split(" ")
  );
  const known = (c) => !!SIGN[c] || FN.test(c) || takes(c) > 0 || ALONE.has(c);
  const RELATES = /^(?:mid|nmid|bmod|mod|n?(?:leq|geq|less|gtr|parallel|subseteq|[rR]ightarrow)|sq(?:cup|cap|subseteq|supseteq)|uplus|bowtie|[lr]times|v[dD]ash|Vdash|dashv|leadsto|rightsquigarrow|twoheadrightarrow|rightharpoonup|cross|vdot|defeq|indep|wr|amalg|trianglelefteq)$/;
  // Words of two or three letters (longer ones are never taken for letters side by side)
  const SHORT = new Set(
    ("ad ah al am an as at au be by ca ce da de di do du ed eg el en er es et eu ex go he hi hu ie if il im in is it ja je la le li lo ma me mi my na ne ni no ob of oh ok on or os ou où se si so su te ti to tu um un up us va we zu " +
      "aan act add age ago aid aim air aka all als and any aos are arm art ask así até aus aux bad bar bed bei big bin bis bit box boy bug bus but buy can car ces cet che chi col com con cup cut dai dal dan das dat day dei del den der des did die dir dit dog dos dry due ear eat een egg ein eje ela ele elk end era esa ese eso est eux " +
      "eye far fat few fin fit fix fly foi for fra fue fun für gap gas get gli got gut guy had has hat hay heb her het hij him his hit hoe hot how hun ice ich ici ihm ihn ihr ill ist its job kan key kid lab las law lay led leg lei les let ley lie loi los lot low lui mai mal man map mas may men mes met meu mij min mis mit mix mon muy " +
      "més nas nei nem net new nie nog noi non nor nos not now num nun nur odd off oft oil old one ons ont ook ort our out owe own pas pay per peu più poi pop por pro put que qui raw ray red rid row run sat say sea see sei sem ser ses set seu she sia sie sin sir sit six ski sky sob son sta sua sub sue sul sum sun sur sus são tag " +
      "tap tax tea tem ten ter the tie tip toe ton too top tot toy tra try tua tun tuo tus two tôt uit uma una und une uno uns use uso van var vez via vom von vor vos war was wat way web weg wel wem wen wer wet who why wie wij win wir won yes yet you zal zij zum zur").split(" ")
  );
  const LONE = /^[aeiouyAIOY]$/; // a word of one letter, somewhere: "a", "I", Spanish "y", Italian "e"
  const at = (re, s, i) => ((re.lastIndex = i), re.exec(s)); // (re is sticky: right there, or not at all)
  const PATH = /[A-Za-z]:\\|\\\\[A-Za-z]|(?:\.{1,2}|~|%\w+%|[A-Za-z][\w.-]{3,})\\[A-Za-z]/y; // C:\temp, \\server, src\in
  const PAIR = { "(": ")", "[": "]", "{": "}" };
  // s[i] opens a bracket: where it's closed, or -1 (not in this paragraph)
  function shut(s, i) {
    const a = s[i];
    const b = PAIR[a];
    for (let deep = 0, to = Math.min(s.length, i + 3000); i < to; i++) {
      const c = s[i];
      if (c === "\\") i++;
      else if (c === a) {
        if (++deep > NESTED) return -1;
      } else if (c === b && !--deep) return i;
      else if (c === "\n" && at(/\n[^\S\n]*\n/y, s, i)) return -1;
    }
    return -1;
  }
  // \begin{…} at i: where its \end{…} ends, or -1
  function endOf(s, i) {
    const env = at(/\\begin\{([a-zA-Z]+\*?)\}/y, s, i);
    if (!env) return -1;
    let deep = 0;
    for (const m of s.slice(i).matchAll(/\\(begin|end)\{([a-zA-Z]+\*?)\}/g)) if (m[2] === env[1] && !(deep += m[1] === "begin" ? 1 : -1)) return i + m.index + m[0].length;
    return -1;
  }
  // \left at i: where its \right… ends, or -1
  function rightOf(s, i) {
    let deep = 0;
    for (const m of s.slice(i, i + 3000).matchAll(/\\(left|right)(?![a-zA-Z])\s*(\\[a-zA-Z]+|\\?[^\s])?/g)) if (!(deep += m[1] === "left" ? 1 : -1)) return i + m.index + m[0].length;
    return -1;
  }
  // What a command, a ^ or a _ is about, at i: where it ends, or -1
  function about(s, i, all = true) {
    while (/\s/.test(s[i] || "")) i++;
    if (s[i] === undefined || /[})\]&$]/.test(s[i])) return -1;
    if (!all && at(/[A-Za-z]{2}/y, s, i)) return -1; // (the next word)
    if (s[i] === "{") return shut(s, i) + 1 || -1;
    if (s[i] !== "\\") return i + 1;
    if (deepest > NESTED) return -1;
    deepest++;
    const p = command(s, i, true);
    deepest--;
    return p && p.k !== " " ? p.e : -1;
  }
  const NESTED = 24; // (no formula has more things in things: \frac\frac\frac…)
  let deepest = 0;
  // One piece of a formula, at i: { k, e: where it ends, v: as written, tex: it's TeX }; null: no
  // formula has this. k: "a" a thing (a letter, a number, \frac{a}{b}, (a + b)), "w" letters that may
  // also be a word, "^" an exponent, an index or a prime, "o" an operator, "," what separates, "|" a
  // bar, " " a space. all: it's inside something that has to be a formula as a whole.
  function command(s, i, all) {
    const m = at(/\\([A-Za-z]+)\*?/y, s, i);
    if (!m) {
      const n = s[i + 1] || "";
      if (n === "{") {
        const e = s.slice(i, i + 3000).search(/(?<=[^\\](?:\\\\)*)\\\}/);
        const f = e > 0 && whole(s.slice(i + 2, i + e));
        return f ? { k: "a", e: i + e + 2, tex: true } : null;
      }
      if (/^[,;:!> ]$/.test(n) || (all && /^\s?$/.test(n))) return { k: " ", e: i + 1 + n.length, thin: true };
      if (n === "|") return { k: "|", e: i + 2, tex: true };
      if (!all) return null;
      if (n === "\\") return { k: ",", e: i + 2 };
      if (/[%$#&_]/.test(n)) return { k: "a", e: i + 2 };
      return /[\d\-+([.]/.test(n) ? { k: ",", e: i + 1 } : null; // (\\ with a \ eaten)
    }
    const name = m[1];
    let e = i + m[0].length;
    if (name === "begin") return (e = endOf(s, i)) > 0 ? { k: "a", e, tex: true } : null;
    if (name === "left" && rightOf(s, i) > 0) return { k: "a", e: rightOf(s, i), tex: true };
    if (/^(?:q?quad|left|(?:thin|med|thick|en)space)$/.test(name) || LOOKS.test(name)) return { k: " ", e, thin: true };
    if (all && name === "right") return { k: " ", e, thin: true };
    if (!known(name) && !all) return null;
    if (/^(?:rel|bin)$/.test(KIND[SIGN[name]]) || RELATES.test(name)) return { k: "o", e, tex: true };
    if (name === "sqrt" || name === "dv" || name === "pdv" || name === "dd") if (s[e] === "[") e = shut(s, e) + 1 || e;
    for (let n = takes(name); n; n--) if ((e = about(s, e, all)) < 0) return null;
    if (takes(name) || !known(name)) while (s[e] === "{" && shut(s, e) > 0) e = shut(s, e) + 1; // (\dv{x}{t})
    return { k: "a", e, v: name, tex: known(name), sign: !takes(name) };
  }
  function piece(s, i, all) {
    const c = s[i];
    let m;
    if (c === undefined) return null;
    if ((m = at(all ? /(?:\s|~)+/y : /(?:[^\S\n]|~(?!~))+/y, s, i))) return { k: " ", e: i + m[0].length };
    if (c === "\\") return command(s, i, all);
    if (PAIR[c]) {
      const e = shut(s, i);
      const inside = e > 0 && s.slice(i + 1, e);
      if (inside !== false && c === "{" && /^\s*,?\s*$/.test(inside)) return { k: "a", e: e + 1, tex: true };
      const f = inside !== false && !(c === "[" && !all && /^[\d,\s–-]*$/.test(inside)) && whole(inside); // ([1]: a source)
      if (f) return { k: "a", e: e + 1, tex: f.tex, in: inside, box: c };
      const [a, b] = (all && (m = at(/[([]([^()[\],\n]+),([^()[\],\n]+)[)\]]/y, s, i)) ? m.slice(1) : []).map((x) => whole(x)); // [0, 1)
      return a && b ? { k: "a", e: i + m[0].length, tex: a.tex || b.tex, box: c, in: m[0] } : null;
    }
    if (c === "^" || c === "_") {
      if (!all && /\s/.test(s[i + 1] || " ")) return null;
      if (all || /[{\\]/.test(s[i + 1])) return (m = about(s, i + 1)) > 0 ? { k: "^", e: m, tex: /[{\\]/.test(s[i + 1]) } : null;
      m = at(/[-+−]?\d+|[A-Za-z]+|[*+−∞∘°†]|[\u0370-\u03ff]/y, s, i + 1);
      return m ? { k: "^", e: i + 1 + m[0].length } : null;
    }
    if ((m = at(/['’′″]+(?![A-Za-z])/y, s, i))) return { k: "^", e: i + m[0].length };
    if (c === "|" || c === "‖") return { k: "|", e: i + 1 };
    if ((m = at(/(?:\d+(?:[.,]\d+)*|\.\d+)(?:\\?%)?/y, s, i))) return { k: "a", e: i + m[0].length, v: m[0], num: true };
    if ((m = at(/[A-Za-z]+(?![A-Za-z\u00c0-\u024f])/y, s, i))) return { k: "w", e: i + m[0].length, v: m[0] };
    if ((m = at(/<=>|<->|<=|>=|->|=>|:=|(?<!\*)\*(?!\*)|[=<>+\-−/≤≥≠≈≡≃≅∼∝±∓×⋅·÷∪∩∧∨⊕⊗→←↔⇒⇐⇔↦∈∉⊂⊆⊃⊇∥⊥∘]/y, s, i))) return { k: "o", e: i + m[0].length, v: m[0] };
    if ((m = at(/[\u0370-\u03ff∞∂∇√∫∬∭∮∑∏∅ℏℓℝℕℤℚℂ…⋯∀∃¬°†½¼¾²³¹⁰⁴-⁹⁺⁻ⁿ₀-₉ₙᵢⱼ\u{1d400}-\u{1d7ff}]\p{M}*(?![\u0370-\u03ff]{2})/uy, s, i))) return { k: "a", e: i + m[0].length, v: m[0] };
    if (all && /[,;:.!?&…]/.test(c)) return { k: ",", e: i + 1, v: c };
    return null;
  }
  // An operator comes next: "= …", "\to …"
  const leads = (s, e) => {
    if (at(/[^\S\n]*(?:[=<>+*/≤≥≠≈±×·−→⇒∈]|-(?![A-Za-z]{2}))/y, s, e)) return true;
    const m = at(/[^\S\n]*(?=\\[a-zA-Z])/y, s, e);
    return !!m && (command(s, e + m[0].length) || {}).k === "o";
  };
  // Letters side by side: a product (mgh), a name (max), or a word that ends the formula?
  function letters(s, p, i, { prev, need, gap, all, dash, from }) {
    const w = p.v;
    if (/^d[a-zA-Z]$/.test(w) && prev && /\\(?:i{1,3}nt|oint)(?![a-zA-Z])|∫/.test(s.slice(from, i))) return true;
    const tight = !!at(/[\\^_({[]|['’′](?![A-Za-z])|\d/y, s, p.e); // more of the formula right behind it
    const then = leads(s, p.e);
    const last = !!at(/\s*(?:$|[,.;:!?)\]}|&»]|\\[)\]\\])|["”’]/y, s, p.e); // the end of it, or of the sentence
    if (gap && !need && !all && w.length === 1 && (ofList(s, i, from) || at(/-[A-Za-z]{3}/y, s, p.e))) return false; // (x-axis, n-dimensional)
    if (!gap && !all && w.length === 3 && need && prev && !tight && !then && /[-‑]/.test(s[i - 1]) && /[aeiou]/.test(w)) return false; // 8-bit
    if (/^[cdjlmnst]$/i.test(w) && at(/['’][A-Za-z\u00c0-\u024f]/y, s, p.e)) return false; // n'a, l'angle
    if (/^(?:st|nd|rd|th)$/.test(w) && prev && !gap && !tight && !then && !(all && at(/\s*\\/y, s, p.e))) return false; // 2nd, n-th (but 2nd\cos\theta)
    if (w.length === 1) {
      if (all || !LONE.test(w) || !gap && prev || tight || then) return true;
      if (need && prev) return !dash;
      return !!prev && (last || /^(?:[dD]elta|partial|nabla)$/.test(prev.v || ""));
    }
    if (FN.test(w) || /^(?:sgn|rank|diag|erf|Re|Im)$/.test(w)) if (tight || at(/[^\S\n]+(?:[a-zA-Z](?![a-zA-Z])|\\[a-zA-Z]|[(|√])/y, s, p.e)) return true;
    if (w.length > 3) return /^[A-Z]{4,5}$/.test(w) && !!prev && (need || !gap) && last;
    if (SHORT.has(w.toLowerCase())) return !!at(/[\^_]/y, s, p.e) || (!!prev && need && !dash && (last || then)); // v = u + at
    return all || (!!prev && (!gap || need)) || tight || then;
  }
  // The "b)" or "B." of a list that goes on in the same line
  const ofList = (s, i, from) => !!at(/[a-h]\)|[A-H][.)](?=\s+[\\(\d$])/y, s, i) && (s[i + 1] === "." || !/\([^()]*$/.test(s.slice(s.lastIndexOf("\n", from) + 1, i)));
  // The longest formula that starts at i: { e: where it ends, tex: there's TeX in it }, or null.
  // all: { …, whole: it's all of s }
  function reach(s, i, all) {
    if (deepest > NESTED) return null;
    deepest++;
    const from = i;
    let e = -1;
    let tex = false;
    let soon = false; // TeX in an operator, that counts once something follows it
    let prev = null;
    let gap = false; // a space before this piece
    let dash = false; // the last operator was " - ", which may be a dash
    let simple = true; // so far it's one sign: "\alpha"
    let n = 0;
    for (;;) {
      const p = piece(s, i, all);
      if (!p) break;
      if (p.k === " ") {
        gap = gap || !p.thin;
        i = p.e;
        continue;
      }
      const need = !prev || prev.k === "o" || prev.k === ",";
      if (!n && !all && (/[…⋯]/.test(s[i]) || (p.box && /^\w+$/.test(p.in) && at(/\s/y, s, p.e))) && !leads(s, p.e)) break; // a list's (a) or (2), the (SD) after a word
      if (p.k === "^" && !all && prev && prev.num && /['’′″]/.test(s[i])) break;
      if (p.k === "|") {
        // |x|, or P(A | B)
        const to = need || !gap ? s.indexOf(s.slice(i, p.e), p.e) : -1;
        const inside = to > 0 && s.slice(p.e, to);
        if (need && inside && !/^\s|\s$|\n\s*\n/.test(all ? "" : inside) && whole(inside)) {
          p.k = "a";
          p.tex = p.tex || whole(inside).tex;
          p.e = to + p.e - i;
        } else if (all || (!need && !gap && at(/_/y, s, p.e))) p.k = "o", (p.bar = true);
        else break;
      }
      if (p.k === "w") {
        if (!letters(s, p, i, { prev, need, gap, all, dash, from })) break;
        p.k = "a";
      } else if (p.k === "o") {
        if (!prev) {
          // it starts with a sign: -x, ± 5, → ∞
          if (!all && !p.tex && !(/^[-+−±]$/.test(p.v) && !/\s/.test(s[p.e] || " "))) break;
          if (p.tex) (e = p.e), (tex = true);
        } else if (need && !all && !/^[-+−±∓|]$/.test(p.v || "-")) break;
        // \alpha-helix, \gamma-ray, "\alpha - the angle"
        if (!all && prev && /^[-−]$/.test(p.v || "") && !gap && (simple || !at(/\d|\\|[A-Za-z]{1,3}(?![A-Za-z])/y, s, p.e))) if (!at(/\d|\\|[a-zA-Z](?![a-zA-Z])/y, s, p.e)) break;
        dash = gap && /^[-−]$/.test(p.v || "") && /\s/.test(s[p.e] || " ");
      } else if (p.k === "^") {
        if (need && !(prev && prev.bar) && !(all && !prev)) break;
        if (gap && !all) break;
      } else if (p.k === "a" && !all && gap && !need) {
        // side by side with a space between: m \ddot q, but not "\alpha 5" or "\theta (see below)"
        if (p.num || (p.box && !/[=+\-*/\\^_]|^(?:[kmnp-uw-z]|[T-Z])$/.test(p.in) && !FN.test(prev.v || "")) || p.box === "[") break; // (\psi (x) and \sin (kx), but not a list's "(b)")
      }
      if (p.k === "o" || p.k === ",") soon = soon || p.tex;
      else {
        e = p.e;
        tex = tex || soon || !!p.tex;
        soon = false;
      }
      if (n++ || !p.sign) simple = p.k === "^" ? simple : false;
      prev = p;
      gap = false;
      i = p.e;
    }
    deepest--;
    if (all) return n && i >= s.length ? { e: s.length, tex: tex || soon, whole: true } : null;
    return e > from ? { e, tex } : null;
  }
  const whole = (t) => reach(t, 0, true);
  // What Markdown took out of a formula, put back: the \\ between rows, \{ \}, thin spaces, an index
  // it took for *italics*. (Not if they're there: then only the signs around it were wrong.)
  const ROWS = /\\begin\{(?:aligned|alignedat|align|alignat|gathered|gather|cases|[bpvBV]?matrix|smallmatrix|array|split|multline|eqnarray)\*?\}/;
  const BESIDE = "[=<>]|\\\\(?:implies|iff|to|(?:Long|long)?(?:left|Left)?(?:right|Right)?arrow|[Ll]ongrightarrow|Rightarrow|approx|equiv|leq?|geq?)(?![a-zA-Z])";
  const uneat = (t) => putBack(t).replace(/(?<!\\)%/g, "\\%"); // (a % would hide what's after it)
  function putBack(t) {
    if (/\\[,;:!{}|%#_]|\\\\(?=[\s&]|$)/.test(t)) return t;
    if (ROWS.test(t)) t = t.replace(/\\\\(?=[a-zA-Z])|\\([a-zA-Z]+)|\\(?=\s|$|[&\d\-+(.|]|\[\s*-?[\d.]+\s*[a-z]{2}\s*\])/g, (m, name) => (!name ? (m.length > 1 ? "\\\\ \\" : "\\\\") : name.length > 1 || known(name) ? m : `\\\\ ${name}`));
    else t = t.replace(/\\(?=\n)/g, "\\\\");
    t = t.replace(/\*([^*]+)\*(?=\{)/g, "_$1_").replace(/\*(?=\{)/g, "_");
    t = sets(t.replace(/\\(left|right|middle|[bB]igg?[lrm]?)\s*([{}])/g, "\\$1\\$2"));
    return thin(t)
      .replace(/(\\[a-zA-Z]+|\\math[a-z]+\{\w\}|[A-Zfgh])!(?=\\left)|(\\[a-zA-Z]+|\\math[a-z]+\{\w\}|\b[PEfg])!(?=[([])/g, "$1$2\\!")
      .replace(/(\\(?:i{1,3}nt|oint|perp))(!+)/g, (_, c, n) => c + "\\!".repeat(n.length))
      .replace(/\\left\|((?:(?!\\left|\\right)[^])*)\\right\|(?=_\{?(?:[12pF]|\\infty)(?![\w=]))/g, "\\left\\|$1\\right\\|")
      .replace(/(?<!\\(?:left|right)?)\|([^|]+)(?<!\\(?:right)?)\|(?=_\{?(?:[12pF]|\\infty)(?![\w=]))/g, "\\|$1\\|");
  }
  // \, and \; have become a comma and a semicolon. Real ones stand in brackets, in an index, or
  // between things that are alike: f(x, y), x_{1,2}, a, b
  const BESIDE_IT = new RegExp(`(?:${BESIDE}|\\\\(?:middle|mid|text)(?![a-zA-Z])|\\|)\\s*$`);
  const BEFORE_IT = new RegExp(`\\s*(?:${BESIDE}|\\\\(?:middle|mid|text)(?![a-zA-Z]))`, "y");
  function thin(t) {
    const list = []; // the brackets we're in: true where a comma is a comma
    const equations = /[=<>][^;]*;[^;]*[=<>]/.test(t);
    let out = "";
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === "\\") {
        const n = t[++i] || "";
        out += c + n;
        if (n === "{") list.push(true);
        if (n === "}") list.pop();
        continue;
      }
      if (c === "(" || c === "[") list.push(true);
      else if (c === "{") list.push(/[\^_]\s*$/.test(out));
      else if (c === ")" || c === "]" || c === "}") list.pop();
      const in_ = list[list.length - 1];
      const beside = c === ";" && (BESIDE_IT.test(out) || at(BEFORE_IT, t, i + 1));
      if (c === ";" ? beside || (!in_ && !equations) : c === "," && !in_ && (at(/,\s?(?:d|\\mathrm\{d\}|\\partial)\s?(?:\^\{?\d\}?\s?)?(?:\\[a-zA-Z]+|[a-zA-Z])(?![a-zA-Z])/y, t, i) ? /[=+]|\\(?:i{1,3}nt|oint)(?![a-zA-Z])/.test(out) : /[\d}]\s*$/.test(out) && at(/,\\(?:text|mathrm|operatorname)\{(?!\s|(?:and|or|for|if|where|with|when)\b)/y, t, i) || /\d$/.test(out) && at(/,\\(?:sin|cos|tan|ln|log|exp|sqrt|[dt]?frac|pi|mu|Omega)(?![a-zA-Z])/y, t, i) || /[})]$/.test(out) && at(/,\s?(?:e\^|\\exp(?![a-zA-Z]))/y, t, i) || /\}$/.test(out) && at(/,(?:\\left)?[([]/y, t, i))) out += "\\";
      out += c;
    }
    return out;
  }
  // {1, 2, 3} was \{1, 2, 3\}, unless a command, a ^ or a _ is about it
  function sets(t) {
    let out = "";
    for (let i = 0; i < t.length; ) {
      const c = t[i];
      if (c === "\\" || c === "^" || c === "_") {
        const m = c === "\\" ? at(/\\(?:([a-zA-Z]+)\*?|[^])/y, t, i) : [c, c];
        const name = m && m[1];
        let e = i + (m ? m[0].length : 1);
        out += t.slice(i, e);
        let n = !name ? 0 : c !== "\\" ? 1 : /^(?:begin|end)$/.test(name) ? 1 : takes(name) || (known(name) || LOOKS.test(name) ? 0 : 9);
        if (name === "begin" && at(/\{(?:array|alignedat|alignat)\*?\}/y, t, e)) n = 2;
        if (name === "sqrt" && t[e] === "[") (out += t.slice(e, shut(t, e) + 1)), (e = shut(t, e) + 1 || t.length);
        if (!n && name && t[e] === "{" && shut(t, e) > 0 && !/^(?:Pr|max|min|sup|inf|gcd)$/.test(name) && !/[,|:]|\\(?:mid|in|dots|ldots)(?![a-zA-Z])/.test(t.slice(e, shut(t, e)))) n = 1; // \sin{x}
        for (; n; n--) {
          const gap = at(/\s*/y, t, e)[0].length;
          const z = t[e + gap] === "{" ? shut(t, e + gap) : -1;
          if (z < 0) break;
          const inside = t.slice(e + gap + 1, z);
          out += t.slice(e, e + gap) + `{${WORDS.test(name) || /^(?:begin|end)$/.test(name) ? inside : sets(inside)}}`;
          e = z + 1;
        }
        i = e;
      } else if (c === "{" && shut(t, i) > 0) {
        const z = shut(t, i);
        const inside = t.slice(i + 1, z);
        const plain = (/^\s*$/.test(inside) && /\s*[\^_]/y.test(t.slice(z + 1))) || /^\s*[,;:.=+\-<>]\s*$|^\s*\\(?:rm|bf|it|cal|sf|tt|color|(?:display|text|script)style)(?![a-zA-Z])|\\(?:over|choose|atop)(?![a-zA-Z])/.test(inside);
        out += plain ? `{${sets(inside)}}` : `\\{${sets(inside)}\\}`;
        i = z + 1;
      } else (out += c), i++;
    }
    return out;
  }
  // ( … ) or [ … ] at i: a formula whose brackets had a \ in front? { t: what's in it, e: its end }
  function group(s, i, lost) {
    const c = s[i];
    let e = shut(s, i);
    if (e < 0) {
      const m = at(/[([]\s*[^()[\]\n]*[([][^()[\]\n]+,[^()[\]\n]+[)\]][^()[\]\n]*\s*[)\]]/y, s, i); // (x \in (a, b])
      if (m && m[0].endsWith(PAIR[c])) e = i + m[0].length - 1;
    }
    for (let n = 0; e > 0 && n < 4; n++) {
      const t = s.slice(i + 1, e);
      const f = whole(t);
      if (f) {
        if ((c === "[" && s[e + 1] === "(") || !(f.tex || (lost && (/^\n[^]*\n$/.test(t) || plainly(t.trim(), lost, s.slice(Math.max(0, i - 12), i)))))) return null;
        // More of the formula right after it, and the brackets are its own: (n - 1)\sigma, [x, p] = i\hbar
        const on = reach(s, i, false);
        if (on && on.e > e + 1 && !(new RegExp(`^\\s*(?:[≈≤≥]|${BESIDE})`).test(s.slice(e + 1, on.e)) && !/,/.test(t))) return null;
        return { t: t.trim(), e: e + 1 };
      }
      // [0, 1) in ( … ): a later one may be the one that closes it
      const next = s.indexOf(PAIR[c], e + 1);
      e = next > 0 && !/\n[^\S\n]*\n/.test(s.slice(e, next)) ? next : -1;
    }
    return null;
  }
  // Did this answer lose its signs? Then (m) is a formula in it too: { its letters, a list's (a), (b) }
  const GLUED = /[A-Za-z0-9\u00c0-\u052f)\]}\\_^\u0000]/;
  function lostIn(s) {
    let letters = null;
    for (const m of s.matchAll(/[([]/g)) {
      const i = m.index;
      if (GLUED.test(s[i - 1] || "")) continue;
      const e = shut(s, i);
      if (e < 0 || !/\\[A-Za-z]{2}|[\^_]\{/.test(s.slice(i, e))) continue;
      const g = group(s, i, null);
      if (g) letters = (letters || "") + g.t.replace(/\\(?:text\w*|mathrm|operatorname)\{[^{}]*\}|\\[A-Za-z]+/g, " ");
    }
    if (letters == null) return null;
    const [first] = s.match(/(?:^|[\n:;.,])\s*\([aAi]\)\s+(?!(?:is|are|and|or)\b)[^\s,=]/) || [""];
    const list = /\(a\)/.test(first) && /\(b\)/.test(s) ? "abcdefgh" : /\(A\)/.test(first) && /\(B\)/.test(s) ? "ABCDEFGH" : /\(i\)/.test(first) && /\(ii\)/.test(s) ? "iv" : "";
    return { letters: new Set(letters.match(/[A-Za-z]/g)), list };
  }
  function plainly(t, { letters, list }, was) {
    if (/^[A-Za-z]$/.test(t)) return !list.includes(t);
    if (/^[A-Za-z]+$/.test(t)) return /^d[a-z]$/.test(t) || [...t].every((c) => letters.has(c));
    // (5) may be an equation's number, (1788) a year; "is (5)" can't
    if (!/[A-Za-z\u0370-\u03ff]/.test(t)) return /^[([]/.test(t) || /(?:^|\s)(?:is|are|was|were|equals?|equal to|than|gives?|yields?|becomes)\s*$/i.test(was);
    return /[=<>+\-*/^_≤≥≈]|\w['’′]*[(!]/.test(t) || /^[A-Za-z](?:\s*,\s*[A-Za-z])+$|^[([][^()[\]]*,[^()[\]]*[)\]]$/.test(t);
  }
  // The formulas in a piece of text that has none with their signs right
  function loose(s, fn, { lost, before, live }) {
    let out = "";
    let done = 0;
    let hint = -1; // where the next TeX is
    const put = (a, b, t, display) => {
      out += s.slice(done, a) + fn(t, display, t == null ? s.slice(a, b) : display ? `$$${t.trim()}$$` : `$${t.trim()}$`);
      return (done = b);
    };
    if (live) s = s.replace(/[\^_]$(?<=\\\S*)|\\+$|\\*[([][^\S\n]*$/, ""); // (x^, a \ and a bracket: shown with what's after it)
    if (lost) s = s.replace(/([}\])|])\*([^*\n]+?)\*(?=\{)/g, "$1_$2_");
    for (let i = 0; i < s.length; ) {
      const c = s[i];
      const was = i ? s[i - 1] : before;
      let m;
      if (c === "\\" || c === "$") {
        // Signs doubled, \\( … \\), or mixed up: \( … $, \$ … \$, $ … \). Or with spaces: $ … $
        if ((m = at(/\\\\([([])((?:(?!\n[^\S\n]*\n)[^])+?)\\\\[)\]]/y, s, i)) && whole(m[2].replace(/\\\\/g, "\\"))) {
          i = put(i, i + m[0].length, m[2].replace(/\\\\/g, "\\"), m[1] === "[");
          continue;
        }
        m = at(/(\\[$([]|\$\$?)\s*((?:(?!\n[^\S\n]*\n)[^$])+?)\s*(?:\\[)\]$]|\$\$?(?!\d))/y, s, i);
        const f = m && !(c === "$" && /[A-Za-z0-9]/.test(was)) && whole(m[2]);
        // ($ x $ is one, "$ 5, or $ 6" and "R$ 5 + R$ 6" are prices)
        if (f && (f.tex || (m[1] !== "\\$" && /[A-Za-z\u0370-\u03ff]/.test(m[2]) && (/\\[([)\]]/.test(m[0]) || (/^\$+\s[^]*\s\$+$/.test(m[0]) && /^[A-Za-z]$|[\^_=<>+*/]/.test(m[2])))))) {
          i = put(i, i + m[0].length, m[2], /\[|\$\$/.test(m[1]));
          continue;
        }
        if (live && (m = at(/\\\\[([]|\\[$([]|\$\$?(?!\d)/y, s, i)) && (m[0].length > 2 || /\\[A-Za-z]|[\^_]\{/.test(s.slice(i + m[0].length))) && !/\n[^\S\n]*\n/.test(s.slice(i))) {
          put(i, s.length, null, /\[|\$\$/.test(m[0])); // (it closes later)
          break;
        }
        // It never closes: as far as it goes
        if ((m = at(/(?:\\[([]|\$\$?(?![\s\d$]))[^\S\n]*/y, s, i))) {
          const a = i + m[0].length;
          // (cut off in the middle of it: a title, an answer that stopped)
          const rest = s.slice(a);
          if (!rest.includes("\n") && (/\\[A-Za-z]/.test(rest) || (c === "\\" && /[=<>^_]/.test(rest))) && !wordy(rest)) {
            put(i, s.length, rest, /\[|\$\$/.test(m[0]));
            break;
          }
          const r = reach(s, a, false);
          if (r && (r.tex || (c === "\\" && /[=<>^_]/.test(s.slice(a, r.e))))) {
            i = put(i, r.e, s.slice(a, r.e), /\[|\$\$/.test(m[0]));
            continue;
          }
          i = a;
          continue;
        }
      }
      if ((c === "(" || c === "[") && !GLUED.test(was)) {
        const g = group(s, i, lost);
        if (g) {
          i = put(i, g.e, uneat(g.t), c === "[");
          continue;
        }
        if (live && shut(s, i) < 0 && half(s, i)) {
          put(i, s.length, null, c === "[");
          break;
        }
      }
      if (hint < i) {
        const next = s.slice(i).search(/\\[A-Za-z]{2}|\\[()[\]$\\]|[\^_]\{|\{,\}|\$/);
        if (next < 0 && !lost && !(live && COMING.test(s))) break;
        hint = next < 0 ? Infinity : i + next;
      }
      if ((m = aside(s, i, was))) {
        i += m[0].length;
        continue;
      }
      // TeX with no signs around it at all
      if (at(PATH, s, i)) {
        i += at(/\S+/y, s, i)[0].length;
        continue;
      }
      if (hint - i < 400 && /\S/.test(c) && !/[A-Za-z0-9\u00c0-\u052f\\_^]/.test(was)) {
        const r = reach(s, i, false);
        if (r && r.tex) {
          const t = s.slice(i, r.e);
          const a = s.lastIndexOf("\n", i - 1) + 1;
          const line = at(/[^\S\n]*([.,;]?)[^\S\n]*(?=\n|$)/y, s, r.e);
          const own = line && !s.slice(a, i).trim() && !(a === 0 && before) && /[=<>≤≥≈]|\\(?:[dt]?frac|i*nt|oint|sum|prod|lim|begin|left|approx|leq?|geq?|to|Rightarrow|implies)(?![a-zA-Z])/.test(t);
          i = own ? put(i, r.e + line[0].length, uneat(t) + line[1], true) : put(i, r.e, uneat(t), false);
          continue;
        }
        if (live && !r && c === "\\" && !wordy(s.slice(i))) break; // (see below)
      }
      m = at(/[\p{L}\p{N}]+/uy, s, i);
      i += m ? m[0].length : 1;
    }
    if (live) {
      // …and one with no signs that's only half there: \frac{a}
      const from = Math.max(done, s.lastIndexOf("\n") + 1);
      let a = s.slice(from).search(/\\[A-Za-z]|[\^_]\{|\{,\}/);
      if (a >= 0 && !wordy(s.slice(from + a))) {
        for (a += from; a > from && /[^\s(]/.test(s[a - 1]); ) a--;
        if (!at(PATH, s, a)) put(a, s.length, null, false);
      }
    }
    return out + s.slice(done);
  }
  // What stands before a formula and is no part of it: the end of "it's" and "don't", the l' of "l'\alpha",
  // a word in quotes, "3D", the 3 of "Fig. 3"
  const LABEL = /(?:^|[^A-Za-z])(?:fig|figure|eqn?|equation|step|part|no|chapter|section|table|case|question|problem|page|pp?|exercise|example|theorem|lemma|line|row|type|option|choice|answer|group|plan|vitamin|day|week|year|version|class|item|rule|phase|stage|level|note)s?\.?\s$/i;
  function aside(s, i, was) {
    if (/['’]/.test(was) && /\S/.test(s[i - 2] || "")) return at(/(?:[stmd]|re|ve|ll)(?![A-Za-z])/y, s, i);
    if (/['‘"“]/.test(was)) return at(/[A-Za-z0-9]+['’"”]/y, s, i);
    if (/[A-Za-z0-9\\_^]/.test(was)) return null;
    const label = LABEL.test(s.slice(Math.max(0, i - 14), i)) && at(/(?:\d+|[A-Za-z])(?=\s)/y, s, i);
    if (label && !leads(s, i + label[0].length)) return label;
    const m = at(/[ldj]['’](?=\\?[A-Za-z])|[1-4]-?D(?=\s)/iy, s, i);
    return m && !(/D$/.test(m[0]) && leads(s, i + m[0].length)) && !/\dd$/.test(m[0]) ? m : null;
  }
  // Are there words in it?
  function wordy(t) {
    const rest = t.replace(/\\(?:text\w*|mathrm|operatorname|begin|end|ce|pu|SI|si|unit)\s*\{[^{}]*\}?|\\[A-Za-z]*/g, " ");
    return /[A-Za-z]{4}|[\u00c0-\u024f\u0400-\u9fff]/.test(rest) || (rest.match(/(?<![A-Za-z])[A-Za-z]{2,3}(?=\s)/g) || []).some((w) => SHORT.has(w.toLowerCase()));
  }
  // An open ( or [ at the end of what has arrived: is a formula on its way in it?
  function half(s, i) {
    const t = s.slice(i + 1);
    if (/\n[^\S\n]*\n/.test(t) || wordy(t)) return false;
    return /\\|[\^_]\{/.test(t) || (s[i] === "[" && !s.slice(s.lastIndexOf("\n", i) + 1, i).trim() && /^\s*(?:\n|$)/.test(t));
  }

  // ---------- commands KaTeX hasn't got ----------
  // …said with ones it has: the physics and siunitx packages, and what else an AI likes to write.
  // r.arg() is the next thing the command is about, r.opt() what's in its [ ], r.next() a look ahead.
  const pow = (x, n) => (n ? `${x}^{${n}}` : x);
  function slope(d, r) {
    const n = r.opt();
    const top = r.arg();
    const by = [];
    while (r.next() === "{") by.push(r.arg());
    if (!by.length) return `\\frac{${pow(d, n)}}{${d}${pow(top, n)}}`; // d/dx
    const all = n || (by.length > 1 ? by.length : "");
    return `\\frac{${pow(d, all)}${top}}{${by.map((x) => d + (by.length > 1 ? x : pow(x, n))).join("")}}`;
  }
  const around = (a, b) => (r) => `\\left${a}${r.arg()}\\right${b}`;
  const named = (s) => () => `\\operatorname{${s}}`;
  const UNIT = {
    meter: "m", metre: "m", second: "s", gram: "g", newton: "N", joule: "J", watt: "W", pascal: "Pa", kelvin: "K", mole: "mol", ampere: "A", volt: "V", ohm: "\\Omega", hertz: "Hz", coulomb: "C", farad: "F", tesla: "T", weber: "Wb", henry: "H", siemens: "S", candela: "cd", lumen: "lm", lux: "lx", radian: "rad", steradian: "sr", becquerel: "Bq", gray: "Gy", sievert: "Sv", electronvolt: "eV", bar: "bar", liter: "L", litre: "L", minute: "min", hour: "h", day: "d", percent: "\\%", degree: "^{\\circ}", celsius: "^{\\circ}C", degreeCelsius: "^{\\circ}C", angstrom: "Å", tonne: "t", hectare: "ha", atm: "atm", decibel: "dB", dalton: "Da",
    kg: "kg", cm: "cm", mm: "mm", km: "km", nm: "nm", um: "\\mu m", kJ: "kJ", kPa: "kPa", MPa: "MPa", GPa: "GPa", kN: "kN", kW: "kW", eV: "eV", keV: "keV", MeV: "MeV", GeV: "GeV", mol: "mol", ms: "ms", us: "\\mu s", ns: "ns",
    femto: "f", pico: "p", nano: "n", micro: "\\mu ", milli: "m", centi: "c", deci: "d", hecto: "h", kilo: "k", mega: "M", giga: "G", tera: "T", peta: "P",
  };
  const PREFIX = /^(?:femto|pico|nano|micro|milli|centi|deci|hecto|kilo|mega|giga|tera|peta)$/;
  // \kilo\gram\per\cubic\metre, or kg/m^3
  function unit(u) {
    const parts = [[], []]; // above and below the /
    let side = 0;
    let before = "";
    for (const [, name, other] of u.replace(/[{}~.]|\\[,;:! ]/g, (c) => (c === "." || c.length > 1 ? "." : "")).matchAll(/\\([A-Za-z]+)|((?:\^-?\d+|\^|_|[^\\])+?)(?=\\|$)/g)) {
      const own = parts[side];
      if (name === "per") side = 1;
      else if (name === "squared" || name === "cubed") own.length && (own[own.length - 1] += name === "squared" ? "^{2}" : "^{3}");
      else if (name === "square" || name === "cubic") before = name === "square" ? "^{2}" : "^{3}";
      else if (name && PREFIX.test(name)) own.push(UNIT[name]), (own.open = true);
      else {
        const s = name ? UNIT[name] ?? name : other.trim().replace(/\^(-?\d+)/g, "^{$1}").replace(/\./g, "\\,");
        if (own.open) own[own.length - 1] += s;
        else if (s) own.push(s);
        if (before && own.length) own[own.length - 1] += before;
        before = "";
        own.open = false;
      }
    }
    const [a, b] = parts.map((p) => p.join("\\,"));
    return `\\mathrm{${a || (b ? "1" : "")}${b ? `/${parts[1].length > 1 ? `(${b})` : b}` : ""}}`;
  }
  const number = (x) => x.replace(/\s+/g, "").replace(/(\d)[eE]([-+]?\d+)/, "$1\\times 10^{$2}").replace(/\+-|\\pm/, "\\pm ");
  const double = (a) => `\\math${/^\d+$/.test(a) ? "bf" : "bb"}{${a}}`; // (KaTeX has no outlined digits)
  const space = (u) => (/^\\mathrm\{(?:\^|\\%)/.test(u) ? "" : "\\,");
  const list = (x, f = (a) => a) => x.split(";").map((a) => f(number(a))).join(",\\ ");
  const measured = (u) => (a) => a + space(u) + u;
  // the AI's own shorthand, \newcommand{\R}{…}: that's what \R is from here on, also where we know another
  const define = (r) => {
    const name = r.raw().trim().slice(1);
    r.theirs(name);
    const n = +r.opt() || 0;
    return `\\def\\${name}${"#1#2#3#4".slice(0, 2 * n)}{${r.arg()}}`;
  };
  const OURS = {
    __proto__: null,
    newcommand: define, renewcommand: define, providecommand: define,
    laplace: "\\mathcal{L}", Laplace: "\\mathcal{L}", ilaplace: "\\mathcal{L}^{-1}", invlaplace: "\\mathcal{L}^{-1}", laplaceinv: "\\mathcal{L}^{-1}", fourier: "\\mathcal{F}", Fourier: "\\mathcal{F}", ifourier: "\\mathcal{F}^{-1}", invfourier: "\\mathcal{F}^{-1}",
    fdv: (r) => slope("\\delta ", r), functionalderivative: (r) => slope("\\delta ", r), pb: (r) => `\\left\\{${r.arg()},${r.arg()}\\right\\}`, poissonbracket: (r) => `\\left\\{${r.arg()},${r.arg()}\\right\\}`, phasor: (r) => `\\mathbf{${r.arg()}}`,
    numrange: (r) => `${number(r.raw())}\\text{ to }${number(r.raw())}`, numlist: (r) => list(r.raw()), SIlist: (r) => ((a) => list(a, measured(unit(r.raw()))))(r.raw()), qtylist: (r) => OURS.SIlist(r),
    qtyproduct: (r) => ((a) => measured(unit(r.raw()))(a.split(/\s*x\s*/).map(number).join("\\times ")))(r.raw()), perthousand: "\\text{‰}", textperthousand: "\\text{‰}",
    uuline: (r) => `\\underline{\\underline{${r.arg()}}}`, overbracket: (r) => (r.opt(), r.opt(), `\\overbrace{${r.arg()}}`), underbracket: (r) => (r.opt(), r.opt(), `\\underbrace{${r.arg()}}`), smashoperator: (r) => (r.opt(), `{${r.arg()}}`),
    underaccent: (r) => ((a) => (a === "\\bar" ? `\\underline{${r.arg()}}` : /tilde/.test(a) ? `\\utilde{${r.arg()}}` : `\\underset{${/^\\[a-zA-Z]+$/.test(a) ? `${a}{}` : a}}{${r.arg()}}`))(r.raw().trim()),
    adots: "⋰", longdiv: (r) => `\\overline{)${r.arg()}}`, varoiint: "\\oiint ", varointclockwise: "\\oint ", ointctrclockwise: "\\oint ", dashint: "⨍", strokedint: "⨍", boldmath: "", unboldmath: "", Rule: (r) => (r.raw(), r.raw(), r.raw(), ""), chemfig: (r) => (r.opt(), `\\mathrm{${r.raw()}}`),
    unicode: (r) => ((x) => (x > 31 && x < 0x110000 ? String.fromCodePoint(x) : ""))(+r.raw().trim().replace(/^x/i, "0x")),
    dx: "\\,dx", dy: "\\,dy", dz: "\\,dz", dt: "\\,dt", dr: "\\,dr", ds: "\\,ds", du: "\\,du", ii: "\\mathrm{i}", ee: "\\mathrm{e}", euler: "\\mathrm{e}", DeclareMathOperator: (r) => ((name) => `\\newcommand{${name}}{\\operatorname{${r.raw()}}}`)(r.raw()),
    dv: (r) => slope("d", r), derivative: (r) => slope("d", r), pdv: (r) => slope("\\partial ", r), partialderivative: (r) => slope("\\partial ", r),
    dd: (r) => `\\,${pow("\\mathrm{d}", r.opt())}${/[{a-zA-Z\\]/.test(r.next()) ? r.arg() : ""}`, differential: (r) => `\\mathrm{d}${r.arg()}`,
    abs: around("|", "|"), norm: around("\\|", "\\|"), bra: (r) => `\\langle ${r.arg()}|`, ket: (r) => `|${r.arg()}\\rangle `, order: (r) => `\\mathcal{O}\\left(${r.arg()}\\right)`, comm: (r) => `\\left[${r.arg()},${r.arg()}\\right]`, commutator: (r) => `\\left[${r.arg()},${r.arg()}\\right]`, acomm: (r) => `\\left\\{${r.arg()},${r.arg()}\\right\\}`, eval: (r) => `\\left.${r.arg()}\\right|`,
    ketbra: (r) => `|${r.arg()}\\rangle\\langle ${r.arg()}|`, dyad: (r) => `|${r.arg()}\\rangle\\langle ${r.arg()}|`, mel: (r) => `\\langle ${r.arg()}|${r.arg()}|${r.arg()}\\rangle `, matrixel: (r) => `\\langle ${r.arg()}|${r.arg()}|${r.arg()}\\rangle `,
    braket: (r) => ((a) => `\\langle ${a}${r.next() === "{" ? `|${r.arg()}` : ""}\\rangle `)(r.arg()), ip: (r) => `\\langle ${r.arg()}|${r.arg()}\\rangle `, ev: (r) => `\\langle ${r.arg()}\\rangle `, expval: (r) => `\\langle ${r.arg()}\\rangle `, mean: (r) => `\\langle ${r.arg()}\\rangle `,
    qty: (r) => (/[([|]/.test(r.next()) ? r.fence() : ((a) => (r.next() === "{" ? ((u) => number(a) + space(u) + u)(unit(r.raw())) : `\\left\\{${a}\\right\\}`))(r.arg())), pqty: around("(", ")"), bqty: around("[", "]"),
    vb: (r) => `\\mathbf{${r.arg()}}`, va: (r) => `\\vec{\\mathbf{${r.arg()}}}`, vu: (r) => `\\hat{\\mathbf{${r.arg()}}}`, vectorbold: (r) => `\\mathbf{${r.arg()}}`, grad: "\\nabla ", gradient: "\\nabla ", curl: "\\nabla\\times ", divergence: "\\nabla\\cdot ", laplacian: "\\nabla^{2} ", cross: "\\times ", vdot: "\\cdot ", dotproduct: "\\cdot ", crossproduct: "\\times ",
    SI: (r) => ((a) => ((u) => number(a) + space(u) + u)(unit(r.raw())))(r.raw()), si: (r) => unit(r.raw()), unit: (r) => unit(r.raw()), num: (r) => number(r.raw()), ang: (r) => `${r.raw().split(";")[0]}^{\\circ}`, SIrange: (r) => `${number(r.raw())}\\text{ to }${((a) => ((u) => number(a) + space(u) + u)(unit(r.raw())))(r.raw())}`, qtyrange: (r) => OURS.SIrange(r),
    degrees: "^{\\circ}", celsius: "^{\\circ}\\mathrm{C}", degreeCelsius: "^{\\circ}\\mathrm{C}", degC: "^{\\circ}\\mathrm{C}", degF: "^{\\circ}\\mathrm{F}", ohm: "\\Omega ", micro: "\\mu ", angstrom: "\\text{Å}", textdegree: "^{\\circ}", euro: "\\text{€}", texteuro: "\\text{€}",
    supp: named("supp"), span: named("span"), Span: named("span"), spn: named("span"), im: named("im"), argmax: () => "\\operatorname*{arg\\,max}", argmin: () => "\\operatorname*{arg\\,min}", E: "\\mathbb{E}", C: "\\mathbb{C}", Q: "\\mathbb{Q}", F: "\\mathbb{F}", K: "\\mathbb{K}", Prob: "\\Pr", grande: "",
    mathds: (r) => double(r.arg()), mathbbm: (r) => double(r.arg()), displaylimits: "", eu: "\\mathrm{e}", mathbold: (r) => `\\boldsymbol{${r.arg()}}`, symbf: (r) => `\\mathbf{${r.arg()}}`, vectorsym: (r) => `\\boldsymbol{${r.arg()}}`, bold: (r) => `\\mathbf{${r.arg()}}`,
    flatfrac: (r) => `{${r.arg()}}/{${r.arg()}}`, nicefrac: (r) => `{${r.arg()}}/{${r.arg()}}`, sfrac: (r) => `{${r.arg()}}/{${r.arg()}}`, cancelto: (r) => ((to) => `\\cancel{${r.arg()}}^{${to}}`)(r.arg()), slashed: (r) => `\\not{${r.arg()}}`, dbar: "đ", overarc: (r) => `\\overgroup{${r.arg()}}`, wideparen: (r) => `\\overgroup{${r.arg()}}`, overparen: (r) => `\\overgroup{${r.arg()}}`, arc: (r) => `\\overgroup{${r.arg()}}`, underparen: (r) => `\\undergroup{${r.arg()}}`,
    bbox: (r) => (r.opt(), `{${r.arg()}}`), enclose: (r) => (r.arg(), r.opt(), `\\boxed{${r.arg()}}`), framebox: (r) => `\\boxed{${r.arg()}}`, uline: (r) => `\\underline{${r.arg()}}`, href: (r) => (r.raw(), `{${r.arg()}}`), url: (r) => `\\text{${r.raw()}}`, htmlClass: (r) => (r.raw(), `{${r.arg()}}`), htmlId: (r) => (r.raw(), `{${r.arg()}}`), htmlStyle: (r) => (r.raw(), `{${r.arg()}}`), htmlData: (r) => (r.raw(), `{${r.arg()}}`), includegraphics: (r) => (r.opt(), r.raw(), ""), class: (r) => (r.raw(), `{${r.arg()}}`), cssId: (r) => (r.raw(), `{${r.arg()}}`), style: (r) => (r.raw(), `{${r.arg()}}`), mathchoice: (r) => (r.arg(), ((x) => (r.arg(), r.arg(), `{${x}}`))(r.arg())),
    mbox: (r) => `\\text{${r.raw()}}`, hbox: (r) => `\\text{${r.raw()}}`, textsc: (r) => `\\text{${r.raw()}}`, textsl: (r) => `\\textit{${r.raw()}}`, textnormal: (r) => `\\text{${r.raw()}}`, mathtext: (r) => `\\text{${r.raw()}}`, ensuremath: (r) => `{${r.arg()}}`, intertext: (r) => `\\\\ \\text{${r.raw()}}\\\\ `, shortintertext: (r) => `\\\\ \\text{${r.raw()}}\\\\ `, parbox: (r) => (r.opt(), r.raw(), `\\text{${r.raw()}}`),
    mspace: (r) => `\\mkern${r.raw()} `, vspace: (r) => (r.raw(), ""), hfill: "\\quad ", hfil: "\\quad ", par: "\\quad ", noindent: "", strut: "", hdots: "\\dots ", hdotsfor: (r) => (r.raw(), "\\dots "), iddots: "⋰", require: (r) => (r.raw(), ""), eqref: (r) => (r.raw(), ""), ref: (r) => (r.raw(), ""), cite: (r) => (r.opt(), r.raw(), ""), protect: "", allowdisplaybreaks: "", displaybreak: "", centering: "", hskip: "\\hskip", newpage: "", bigskip: "", medskip: "", smallskip: "", negmedspace: "\\!", negthickspace: "\\!",
    qed: "\\square ", QED: "\\square ", xmark: "✗", cmark: "✓", tick: "✓", lightning: "\\text{↯}", contradiction: "\\Rightarrow\\!\\Leftarrow ", defeq: "\\coloneqq ", eqdef: "\\eqqcolon ", hateq: "\\mathrel{\\hat{=}}", corresponds: "\\mathrel{\\hat{=}}", bigtimes: "\\mathop{\\Large\\times}", indep: "\\perp\\!\\!\\!\\perp ", Perp: "\\perp\\!\\!\\!\\perp ", given: "\\mid ", centernot: "\\not", iiiint: "\\iint\\!\\!\\iint", idotsint: "\\int\\!\\cdots\\!\\int", fint: "⨍", averageint: "⨍",
    prescript: (r) => ((a, b) => `{}^{${a}}_{${b}}{${r.arg()}}`)(r.arg(), r.arg()), sideset: (r) => ((a, b) => `{}${a}${r.next() === "\\" ? r.arg() : ""}${b}`)(r.arg(), r.arg()), root: (r) => `\\sqrt[${r.until("\\of")}]{${r.arg()}}`,
  };
  // …and some KaTeX has got, but not the way it's meant: \braket{a}{b}, the probability \P(A) (not
  // ¶), \div with nothing before it to divide, and links and HTML (it draws those in red, for safety:
  // here only their words count)
  const MEANT = {
    __proto__: null,
    braket: OURS.braket,
    href: OURS.href, url: OURS.url, htmlClass: OURS.htmlClass, htmlId: OURS.htmlId, htmlStyle: OURS.htmlStyle, htmlData: OURS.htmlData, includegraphics: OURS.includegraphics,
    P: (r) => (/[([{\\_]/.test(r.next()) ? "\\mathbb{P}" : "\\P "),
    div: (r) => (/(?:^|[=(+\-,&{[]|\\(?:q?quad|to|implies|Rightarrow|iff|equiv)\s)\s*$/.test(r.before()) ? "\\nabla\\cdot " : "\\div "),
  };
  for (const n of "Tr tr rank rk sgn sign diag Var Cov Corr erf erfc Res lcm Hom Aut End Ker coker conv vol arsinh arcosh artanh arccot sech csch cosec cis rot".split(" ")) OURS[n] ??= named(n);
  function expand(t, words = OURS, deep = 0) {
    let out = "";
    let i = 0;
    const next = () => {
      while (/\s/.test(t[i] || "")) i++;
      return t[i] || "";
    };
    const raw = () => {
      if (next() !== "{") {
        const e = about(t, i);
        const s = e > 0 ? t.slice(i, e) : "";
        i = e > 0 ? e : i;
        return s;
      }
      const e = shut(t, i);
      const s = t.slice(i + 1, e < 0 ? t.length : e);
      i = e < 0 ? t.length : e + 1;
      return s;
    };
    const r = {
      next,
      raw,
      theirs: (name) => (words = { __proto__: null, ...words, [name]: undefined }),
      before: () => out,
      arg: () => (deep > 12 ? raw() : expand(raw(), words, deep + 1)),
      opt() {
        const e = next() === "[" ? shut(t, i) : -1;
        const s = e < 0 ? "" : t.slice(i + 1, e);
        if (e > 0) i = e + 1;
        return s;
      },
      fence() {
        const a = next();
        const e = a === "|" ? t.indexOf("|", i + 1) : shut(t, i);
        if (e < 0) return "";
        const s = t.slice(i + 1, e);
        i = e + 1;
        return `\\left${a}${deep > 12 ? s : expand(s, words, deep + 1)}\\right${a === "|" ? a : PAIR[a]}`;
      },
      until(w) {
        const e = t.indexOf(w, i);
        const s = t.slice(i, e < 0 ? i : e);
        i = e < 0 ? i : e + w.length;
        return s.trim();
      },
    };
    while (i < t.length) {
      const m = t[i] === "\\" ? at(/\\(?:([A-Za-z]+)(\*?)|[^])/y, t, i) : null;
      if (!m) {
        out += t[i++];
        continue;
      }
      const to = m[1] && words[m[1]];
      i += m[0].length;
      out += to == null ? m[0] : typeof to === "string" ? to : to(r);
    }
    return out;
  }
  // The words in a formula are left alone by f
  const WORDED = /(\\(?:text\w*|mbox|hbox|operatorname\*?|ce|pu|begin|end|SI|si|unit|qty|tag\*?|label|url|href|color|textcolor)\s*\{(?:[^{}\\]|\\[^]|\{(?:[^{}\\]|\\[^]|\{[^{}]*\})*\})*\})/;
  const outside = (t, f) => t.split(WORDED).map((x, i) => (i % 2 ? x : f(x))).join("");
  // What KaTeX would take as it stands, and get wrong: x^10 is x to the 10, a % doesn't hide the
  // rest, and -> is an arrow
  // \pmatrix{a & b \cr c & d}, as in plain TeX
  function envs(t) {
    for (let m; (m = /\\([pbvBV]?matrix|cases)\s*(?=\{)/.exec(t)); ) {
      const i = m.index + m[0].length;
      const end = closing(t, i);
      if (end < 0) break;
      t = `${t.slice(0, m.index)}\\begin{${m[1]}}${t.slice(i + 1, end)}\\end{${m[1]}}${t.slice(end + 1)}`;
    }
    return t;
  }
  const tidy = (t) => {
    if (ROWS.test(t)) {
      t = t.replace(/(?<!\\)\\[^\S\n]*\n/g, "\\\\\n"); // (the \\ that ends a row, with one \ lost)
      if (!/\\\\|\\cr(?![a-zA-Z])/.test(t)) t = t.replace(/(&[^&]*[^\\&\s]\s*)\\(?= [^&\\]*\w[^&\\]*&)/g, "$1\\\\");
    }
    t = envs(t)
      .replace(/(?<!\\)%/g, "\\%")
      .replace(/[′″‴]+/g, (a) => "'".repeat([...a].reduce((n, c) => n + "′″‴".indexOf(c) + 1, 0)))
      .replace(/\\(left|right|middle)\s*([{}])/g, "\\$1\\$2")
      .replace(/\\begin\{([bpvBV]?)matrix\*?\}\s*\[([lcr|\s]+)\]([^]*?)\\end\{\1matrix\*?\}/g, (_, k, cols, rows) => {
        const [a, b] = { p: "()", b: "[]", v: "||", B: ["\\{", "\\}"], V: ["\\|", "\\|"] }[k] || "..";
        return `\\left${a}\\begin{array}{${cols}}${rows}\\end{array}\\right${b}`; // (with a line before the last column)
      });
    if (/\\(?:braket|P|div|href|url|html[A-Z][a-z]+|includegraphics)(?![a-zA-Z])/.test(t)) t = expand(t, MEANT);
    if (/\\begin\{CD\}/.test(t)) return t;
    return outside(t, (x) =>
      x
        .replace(/([\^_])\s*([-−]?\d+(?:\.\d+)?|[-−](?:[a-z](?![a-zA-Z])|\\[a-zA-Z]+))/g, (m, s, a) => (a.length > 1 ? `${s}{${a}}` : m))
        .replace(/_(max|min|eff|tot|total|avg|ref|crit|net|rms|kin|pot|ext|obs|init|final|initial|out)(?![a-zA-Z])/g, "_{\\text{$1}}")
        .replace(/<=>|<->|->|=>|<=|>=|\s!=(?=\s)/g, (a) => ({ "<=>": "\\Leftrightarrow ", "<->": "\\leftrightarrow ", "->": "\\to ", "=>": "\\Rightarrow ", "<=": "\\le ", ">=": "\\ge " })[a] || " \\ne")
    );
  };
  // KaTeX says what it can't read. What's meant is mostly clear: that, put right.
  const ENV = { eqnarray: "aligned", IEEEeqnarray: "aligned", IEEEeqnarraybox: "aligned", split: "aligned", flalign: "aligned", multline: "gathered", multlined: "gathered", tabular: "array", tabularx: "array", longtable: "array", psmallmatrix: "pmatrix", bsmallmatrix: "bmatrix", vsmallmatrix: "vmatrix", dmatrix: "matrix", numcases: "cases", empheq: "aligned", align: "aligned", alignat: "alignedat", gather: "gathered", equation: "gathered", subequations: "gathered", math: "", displaymath: "", center: "", document: "", figure: "", theorem: "", proof: "" };
  const reenv = (t, from) => {
    const to = ENV[from.replace("*", "")];
    if (to == null) return t.replace(new RegExp(`\\\\(?:begin|end)\\{${from.replace("*", "\\*")}\\}`, "g"), "");
    const lines = from.startsWith("eqnarray") || from.startsWith("IEEE") ? t.replace(/&\s*([^&\\]*?|\\[a-zA-Z]+\s*)\s*&/g, "&$1 ") : t;
    return lines.replace(new RegExp(`\\\\(begin|end)\\{${from.replace("*", "\\*")}\\}${from.startsWith("IEEE") ? "(?:\\{[^{}]*\\})?" : ""}`, "g"), to ? `\\$1{${to}}` : "");
  };
  function mend(t, e) {
    const says = String((e && e.rawMessage) || e);
    const where = e && e.position != null ? e.position : t.length;
    let m;
    if ((m = /Undefined control sequence: \\([a-zA-Z]+)/.exec(says))) {
      const name = m[1];
      const k = [1, 2].map((n) => name.length - n).find((k) => k > 2 && SIGN[name.slice(0, k)]); // \cdotx, \alphat
      const to = k ? `\\${name.slice(0, k)} ${name.slice(k)}` : `\\operatorname{${name}}`;
      return t.replace(new RegExp(`\\\\${name}(?![a-zA-Z])`, "g"), () => to);
    }
    if ((m = /Undefined control sequence: (\\.)/.exec(says))) return t.slice(0, where) + t.slice(where).replace(m[1], m[1].slice(1));
    if ((m = /Can't use function '\\([a-zA-Z]+)' in math mode/.exec(says))) return t.replace(new RegExp(`\\\\${m[1]}(?![a-zA-Z])\\s*`, "g"), () => ({ O: "\\mathcal{O}", L: "\\mathcal{L}", H: "\\mathbb{H}", l: "\\ell ", i: "\\imath ", j: "\\jmath " })[m[1]] || (m[1].length > 1 ? "" : m[1]));
    if ((m = /No such environment: (\S+)/.exec(says)) || (m = /\{([a-zA-Z]+\*?)\} can be used only in display mode/.exec(says))) return reenv(t, m[1]);
    if (/^Double (?:super|sub)script/.test(says)) return `${t.slice(0, where)}{}${t.slice(where)}`;
    if (/^Unexpected end of input in a macro/.test(says)) return `${t}{}`;
    if (/^\\middle without/.test(says)) return t.replace(/\\middle(?![a-zA-Z])\s*/g, "");
    if (/^Limit controls/.test(says)) return t.slice(0, where) + t.slice(where).replace(/^\s*\\(?:no)?limits/, "");
    if (/Expected group (?:after|as)/.test(says)) {
      // x^, \sqrt, \frac{a}: nothing there
      const end = e.position != null && e.length != null ? where + e.length : t.length;
      return /got 'EOF'|end of input/.test(says) || end >= t.length ? `${t}{}` : `${t.slice(0, end)}{}${t.slice(end)}`;
    }
    if (/Expected 'EOF', got '&'|Expected 'EOF', got '\\\\'|Expected '\}', got '&'/.test(says) && !/\\text\w*\{[^{}]*(?<!\\)&/.test(t)) return /\\begin\{aligned\}/.test(t) ? t.replace(/(?<!\\)&/g, "") : `\\begin{aligned}${t}\\end{aligned}`;
    if (/Unknown column alignment/.test(says)) return t.replace(/(\\begin\{(?:array|tabular|tabularx|longtable)\}(?:\[[^\]]*\])?)\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, a, cols) => `${a}{${cols.replace(/[@!><]\{[^{}]*\}/g, "").replace(/[pmbXS](?:\{[^{}]*\})?/g, "l").replace(/[^lcr|]/g, "")}}`);
    if (/got '[#_&^]'|got 'EOF'|^Expected & or|Can't use function '\$'|got '\$'|#/.test(says)) {
      const x = t
        .replace(/(\\(?:text\w*|mbox|hbox)\{)([^{}$]*)\}/g, (_, a, words) => `${a}${words.replace(/(?<!\\)[_#&]/g, "\\$&").replace(/(?<!\\)\^/g, "\\textasciicircum ")}}`)
        .replace(/(?<!\\)#/g, "\\#");
      if (x !== t) return x;
      if (/'\$'/.test(says)) return t.replace(/(?<!\\)\$/g, "");
      const open = [...t.matchAll(/\\(begin|end)\{([a-zA-Z]+\*?)\}/g)].reduce((l, [, w, n]) => (w === "begin" ? l.push(n) : l.pop(), l), []);
      if (open.length) return t + open.reverse().map((n) => `\\end{${n}}`).join("");
    }
    return null;
  }

  const DISPLAY_ENV = /\\begin\{(?:align|alignat|gather|equation|multline|eqnarray|flalign|CD)\*?\}/;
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
  // (a hundred braces in braces: nobody's formula)
  const endless = (t) => {
    let deep = 0;
    for (const c of t) {
      if (c === "{" && ++deep > 99) return true;
      if (c === "}") deep--;
    }
    return false;
  };
  // A formula in a sentence stays in one piece, with the bracket or full stop that touches it. One
  // too long for a narrow note may go on in the next line, but not in the middle of its brackets.
  const FORM = 'class="katex-html"';
  const size = (h) => h.slice(h.indexOf(FORM)).replace(/^[^>]*>|<[^>]*>|&nbsp;|[\s\u200b]/g, "").length;
  function together(h) {
    const end = "</span></span>"; // (of .katex-html and .katex)
    const [head, ...parts] = h.slice(0, -end.length).split(/(?=<span class="base">)/);
    const out = []; // what stays together
    let deep = 0;
    let held = [];
    for (const p of parts) {
      held.push(p);
      deep += (p.match(/class="mopen"/g) || []).length - (p.match(/class="mclose"/g) || []).length;
      if (deep > 0) continue;
      const one = held.join("");
      out.push(...(size(`${FORM}>${one}`) <= 18 ? [one] : held));
      held = [];
    }
    return head + [...out, ...held].join("<wbr>") + end;
  }
  // A reaction (\ce{… -> …}) comes as one box: opened, it has the same places to go on in the next
  // line as any formula, and one after its arrow. So has a wide space: "…, ΔH = −92 kJ".
  const kids = (h) => {
    const out = [];
    let deep = 0;
    let from = 0;
    for (const m of h.matchAll(/<(\/?)span\b[^>]*>/g)) {
      deep += m[1] ? -1 : 1;
      if (deep < 0) return null;
      if (!deep) out.push(h.slice(from, (from = m.index + m[0].length)));
    }
    return deep || from !== h.length ? null : out;
  };
  const ARROW = '<span class="mrel x-arrow">';
  const WIDE = /^<span class="mspace" style="margin-right:[12]em;">/;
  const ON = "<!--on-->"; // (after it the next line can start)
  function apart(h) {
    if (!h.includes(ARROW) && !/margin-right:[12]em/.test(h)) return h;
    const end = "</span>".repeat(h.startsWith('<span class="katex-display"') ? 3 : 2);
    const [head, ...bases] = h.slice(0, h.length - end.length).split(/(?=<span class="base">)/);
    const open = (k) => (k.startsWith('<span class="mord">') && k.includes(ARROW) && kids(k.slice(19, -7))) || [k];
    const cut = (p) => {
      const [strut, ...rest] = kids(p.slice(19, -7)) || [];
      const all = rest.flatMap(open);
      const parts = [""];
      all.forEach((k, i) => {
        parts[parts.length - 1] += k;
        const sign = k.startsWith('<span class="mspace"') && (all[i - 1] || "").match(/^<span class="m(?:rel|bin)\b/);
        const on = WIDE.test(k) || (sign && all[i - 1].startsWith(ARROW));
        if (on) parts[parts.length - 1] += ON;
        if (i < all.length - 1 && (on || sign)) parts.push("");
      });
      return strut ? parts.map((x) => `<span class="base">${strut}${x}</span>`).join("") : p;
    };
    return head + bases.map(cut).join("") + end;
  }
  // One on a line of its own, too long for the note: after an = or a ⟹ it goes on in the next line
  // (in a long sum after a + too), so what comes out of it is never past the edge.
  function steps(whole) {
    const h = apart(whole);
    const [head, ...parts] = h.split(/(?=<span class="base">)/);
    let deep = 0;
    let long = 0; // since the last = or ⟹
    let sum = []; // where that stretch can go on in the next line
    const ends = new Set();
    parts.forEach((p, i) => {
      const last = i === parts.length - 1;
      deep += (p.match(/class="mopen"/g) || []).length - (p.match(/class="mclose"/g) || []).length;
      long += size(`${FORM}>${p}`);
      const rel = deep <= 0 && (p.includes(ON) || /(?:[=<>≤≥≈≡∼≃≅∝→⇒⟹⟶⇔⟺]|&[lg]t;)$/.test(p.replace(/<[^>]*>|&nbsp;|[\s\u200b]/g, "")));
      if (rel || last) {
        if (long > 24) sum.forEach((k) => ends.add(k));
        if (rel && !last) ends.add(i);
        long = 0;
        sum = [];
      } else if (deep <= 0) sum.push(i);
    });
    return head + parts.map((p, i) => (ends.has(i) ? `${p}<wbr>` : p)).join("").replaceAll(ON, "");
  }
  const FX = /(?:[(\[“„‘«¿¡]|&quot;|&#39;)*(?:<(strong|em)>\u0000(\d+)\u0000<\/\1>|\u0000(\d+)\u0000)(?:[\w)\]”’».,;:!?…%°/-]|&quot;|&#39;){0,8}/g;
  const uncut = (s, piece) =>
    s.replace(FX, (as, _, bold, i) => (piece(bold || i).startsWith('<span class="katex"') ? `<span class="fx">${as}</span>` : as));

  function typeset(t, display, mathml) {
    if (endless(t)) return null;
    // numbered environments without their "(1)": a note has nothing to refer to
    const x0 = tidy(t).replace(/\\(begin|end)\{(align|alignat|equation|gather|multline)\}/g, "\\$1{$2*}");
    const x1 = x0.replace(/\\label\{[^{}]*\}|\\(?:nonumber|notag)\b/g, "").replace(display ? /(?!)/ : /\\tag\*?\{[^{}]*\}/g, "");
    const x2 = x1.replace(/\\\\(?=[a-zA-Z{}])/g, "\\");
    const x3 = balance(x2).replace(/[−×·≤≥≠≈→∞√∑∫∂]/g, (c) => UNI[c]);
    let why = null;
    const html = (x) => {
      try {
        return globalThis.katex.renderToString(x, { displayMode: display || DISPLAY_ENV.test(x), output: mathml ? "htmlAndMathml" : "html", strict: "ignore", throwOnError: true });
      } catch (e) {
        return (why = e), "";
      }
    };
    const done = (h) => {
      const long = !display && !h.startsWith('<span class="katex-display"') && size(h) > 18;
      const wide = long && h.split(/(?=<span class="base">)/).some((p, i) => i && size(`${FORM}>${p}`) > 14); // (a piece of it that can't be broken)
      return (long ? together(apart(h).replaceAll(ON, "")) : h.startsWith('<span class="katex-display"') ? steps(h) : h).replace(/^<span class="katex(-display)?"/, (m) => `${m} data-tex="${esc(t)}"${wide ? " data-wide" : ""}`); // (its TeX, for copying and tests)
    };
    for (const x of new Set([x0, x1])) {
      const h = html(x);
      if (h) return done(h);
    }
    // Commands said with ones it has, and what it says is wrong put right
    for (const x of new Set([expand(x1), expand(x2), balance(expand(x2)), expand(x3), expand(x3).replace(/\\(left|right)\b\s*/g, "")])) {
      const seen = new Set();
      for (let y = x; y != null && !seen.has(y) && seen.size < 12; y = mend(y, why)) {
        const h = html(y);
        if (h) return done(h);
        seen.add(y);
      }
    }
    return null;
  }
  // One formula as HTML. Never throws: TeX that KaTeX can't read (or no KaTeX here) is written as
  // you'd type it. An answer is drawn anew with every word that arrives; its formulas only once.
  const drawn = new Map();
  function tex(t, display, src, mathml) {
    t = String(t).trim().replace(/&(lt|gt|amp);/g, (_, c) => ({ lt: "<", gt: ">", amp: "&" })[c]); // (written for a web page)
    if (!t) return `<span class="tex-src">${esc(src)}</span>`;
    const words = !display && t.match(/^\\(?:text|textrm|textnormal|mbox)\{([^{}\\$]*\s[^{}\\$]*)\}$/);
    if (words && words[1].length > 14) return esc(words[1].trim()); // (no formula, only words: they go on in the next line)
    const key = `${globalThis.katex ? "" : "-"}${display ? "d" : "i"}${mathml ? "m" : ""} ${t}`;
    let html = drawn.get(key);
    if (html === undefined) {
      html = globalThis.katex && typeset(t, display, mathml);
      if (!html) {
        const s = typed(t, " ").s.trim();
        html = `<span class="tex-${globalThis.katex ? "said" : "src"}${display ? " display" : ""}" data-tex="${esc(t)}">${esc(s && !/\\[a-zA-Z]/.test(s) ? s : src)}</span>`;
      }
      drawn.set(key, html);
      if (drawn.size > 600) drawn.delete(drawn.keys().next().value);
    }
    return html;
  }

  // ---------- an AI's own shorthand ----------
  // \newcommand{\R}{\mathbb{R}}, once, and then \R all through its answer. Each formula is drawn by
  // itself, so it's written out wherever it's used, and what it means isn't shown.
  const NAMES = /\\(?:(?:re)?newcommand|providecommand|DeclareMathOperator|def)(?![A-Za-z])/;
  const NAMING = /\\(?:((?:re)?newcommand|providecommand|DeclareMathOperator)\*?\s*(?:\{\s*\\([A-Za-z]+)\s*\}|\\([A-Za-z]+))\s*(?:\[(\d)\]\s*)?(?:\[([^\]\n]*)\]\s*)?|def\s*\\([A-Za-z]+)((?:#\d)*)\s*)(?=\{|$)/g;
  // where the { at i closes, or -1
  const closing = (s, i) => {
    for (let deep = 0; i < s.length; i++) {
      if (s[i] === "\\") i++;
      else if (s[i] === "{") deep++;
      else if (s[i] === "}" && !--deep) return i;
    }
    return -1;
  };
  function spelledOut(s, live) {
    if (!NAMES.test(s)) return s;
    const own = { __proto__: null };
    let out = "";
    let at = 0;
    NAMING.lastIndex = 0;
    for (let m; (m = NAMING.exec(s)); ) {
      const end = closing(s, NAMING.lastIndex);
      if (end < 0) {
        if (live) s = s.slice(0, m.index); // (still being written)
        break;
      }
      const body = s.slice(NAMING.lastIndex + 1, end);
      own[m[2] || m[3] || m[6]] = { n: +m[4] || (m[7] || "").length / 2, first: m[5], body: m[1] === "DeclareMathOperator" ? `\\operatorname{${body}}` : body };
      out += `${s.slice(at, m.index)}\u0003`;
      at = NAMING.lastIndex = end + 1;
    }
    out += s.slice(at);
    if (!at) return out;
    // (a formula that only said what they mean goes, with its signs)
    out = out.replace(/(\$\$?|\\\(|\\\[)[\s;]*\u0003[\s;\u0003]*(\$\$?|\\\)|\\\])/g, "").replace(/\u0003[^\S\n]*/g, "");
    const used = new RegExp(`\\\\(${Object.keys(own).join("|")})(?![A-Za-z])`);
    // (one may use another. Never without end)
    for (let i = 0, from = 0; i < 2000 && out.length < 60000; i++) {
      const m = used.exec(out.slice(from));
      if (!m) break;
      const { n, first, body } = own[m[1]];
      let end = from + m.index + m[0].length;
      const args = [];
      if (first != null && n) {
        const own1 = /^\s*\[([^\]\n]*)\]/.exec(out.slice(end, end + 200));
        args.push(own1 ? own1[1] : first);
        if (own1) end += own1[0].length;
      }
      while (args.length < n) {
        const a = /^\s*(?:(\{)|(\\[A-Za-z]+|\\?[^\s\\{}$]))/.exec(out.slice(end, end + 200));
        const shut = a && a[1] ? closing(out, end + a[0].length - 1) : -1;
        if (!a || (a[1] && shut < 0)) break;
        args.push(a[1] ? out.slice(end + a[0].length, shut) : a[2]);
        end = a[1] ? shut + 1 : end + a[0].length;
      }
      let said = body.replace(/#(\d)/g, (_, k) => args[k - 1] ?? "");
      // x^\R, \frac\a\b: there it's one thing
      const lead = /[\^_]\s*$|\\([A-Za-z]+)(\s*\{[^{}]*\})?\s*$/.exec(out.slice(Math.max(0, from + m.index - 200), from + m.index));
      if (lead && (!lead[1] || TAKES[lead[1]] > (lead[2] ? 1 : 0))) said = `{${said}}`;
      const next = out.slice(end);
      const start = from + m.index;
      out = out.slice(0, start) + said + (/\\[A-Za-z]+$/.test(said) && /^[A-Za-z]/.test(next) ? " " : "") + next;
      from = new RegExp(`\\\\${m[1]}(?![A-Za-z])`).test(body) ? start + said.length : start; // (one that means itself: once)
    }
    return out;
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
  // Chemistry: 2H2 + O2 -> 2H2O is 2H₂ + O₂ → 2H₂O
  const chem = (t) =>
    t
      .replace(/\s*(?:<=>>?|<<=>)\s*/g, " ⇌ ")
      .replace(/\s*<->\s*/g, " ↔ ")
      .replace(/\s*->(?:\[[^\]]*\]){0,2}\s*/g, " → ")
      .replace(/\s*<-\s*/g, " ← ")
      .replace(/([A-Za-z)\]])_?\{?(\d+)\}?/g, (_, a, n) => a + tiny(SUB, n))
      .replace(/\^\{?([\d+\-.]+)\}?/g, (m, x) => tiny(SUP, x) || m)
      .replace(/([A-Za-z)\]₀-₉])([+-])(?=\s|\(|$)/g, (_, a, x) => a + SUP[x])
      .replace(/\s[v^](?=\s|$)/g, (a) => (a[1] === "v" ? "↓" : "↑"))
      .replace(/[{}$]/g, "");
  const TYPED = { __proto__: OURS, ce: (r) => `\\text{${chem(r.raw())}}`, pu: (r) => `\\text{${r.raw()}}`, cancelto: (r) => ((to) => `\\cancel{${r.arg()}}\\to ${to}`)(r.arg()) };
  function typed(tex, row = "\n") {
    if (endless(tex)) return { s: String(tex), sure: false };
    if (/\\[a-zA-Z]/.test(tex)) tex = expand(expand(String(tex), MEANT), TYPED);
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
      if (/^(?:[bx]?cancel|sout)$/.test(c)) return void out.push(...arg().map((x) => ({ ...x, s: x.s.replace(/\S\p{M}*/gu, "$&\u0336") }))); // x̶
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

  // x^2, 10^-3, e^(-x²), x_1, H_2O, Ca^2+, typed without a $: small and raised, or lowered. A name
  // (file_1, a_b) and code stay as they are. up, down: how it's written
  const LOWER = /(?<=(?<![\p{L}\p{N}_*])(?:\p{L}|log)|[∫∑∏])_(\d{1,2})(?![\d_]|\.\d)/gu; // x_1, log_2, ∫_0
  const ATOMS = /(?<![\p{L}\p{N}_])(?:(?:H|He|Li|C|N|O|F|Na|Mg|Al|Si|P|S|Cl|K|Ca|Cr|Mn|Fe|Co|Ni|Cu|Zn|Br|Ag|Sn|Ba|Pb)(?:_?\d{1,2})?){2,12}(?![\p{L}\p{N}_])/gu; // CO_2, C_6H_12O_6
  const HALF = /(?<=[\p{L}\p{N})\]|])(?:\^(?:[-−+]|[({][^(){}\n]{0,30})?|_)$/u; // x^, 10^-, e^(-x: the rest is on its way
  function small(t, up = (x) => `<sup>${x}</sup>`, down = (x) => `<sub>${x}</sub>`) {
    if (!/[\^_]/.test(t)) return t;
    if (t.includes("`")) return t.split(/(`[^`\n]+`)/).map((x, i) => (i % 2 ? x : small(x, up, down))).join(""); // (code)
    return t
      .replace(/\^(?<=(?<![\p{L}\p{N}])(?:[A-Z][a-z]?[\d_]{0,4}){1,8}\^)(\d?[+\-−])(?![\p{L}\p{N}(]|\s*\d)/gu, (_, x) => up(x)) // Ca^2+
      .replace(/(?<=[\p{L}\p{N})\]|∫∑∏])\^(?:([-−+]?\d+(?:\.\d+)?)(?!\d*\^)|\(([^()\n<>&]{1,30})\)|\{([^{}\n<>&]{1,30})\})/gu, (_, a, b, c) => up(a || b || c))
      .replace(/(?<=(?<![\p{L}\p{N}_])\p{L}|[\p{N})\]|∫∑])\^([\p{L}∞]|[-−](?:\p{L}{1,2}|∞))(?![\p{L}\p{N}_^@]|\.\p{L})/gu, (_, x) => up(x))
      .replace(ATOMS, (m) => m.replace(/_(\d+)/g, (_, x) => down(x)))
      .replace(LOWER, (_, x) => down(x));
  }

  // One formula in plain text: as you'd type it, or as it's written (its TeX) where that can't be
  const said = (t, as) => {
    const r = typed(t);
    return r.sure ? r.s : as;
  };
  // …and every formula of a text; the rest of it, and code, left alone
  const formulas = (s, fn) =>
    String(s == null ? "" : s)
      .split(/(```[^]*?(?:```|$)|`[^`\n]*`)/)
      .map((part, i) => (i % 2 ? part : eachMath(part, fn)))
      .join("");
  const inWords = (s) => formulas(s, (t, _, as) => said(t, as));
  // The text itself, for a file: with every formula between $ signs, also one that lost them
  const signed = (s) => formulas(s, (t, _, as) => as);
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
    const low = (t) => (code == null ? small(t, (x) => tiny(SUP, x) || `^${x}`, (x) => tiny(SUB, x) || `_${x}`) : t);
    if (code == null && /[$\\]|[\^_]\{/.test(s)) {
      const done = [];
      const put = (t) => `\u0000${done.push(typed(t, "; ").s) - 1}\u0000`;
      s = eachMath(s.replace(/\u0000/g, ""), put)
        .replace(/(?<!\\)(?:(?<!\d)\$\$?(?=[^\s\d$])|\\[[(])([^\u0000]*)$/, (_, t) => put(t)) // half of one, where the line was cut
        .replace(/(?<![\\\d])\$+(?!\d)|\\[[\]()]/g, "") // (a price keeps its $)
        .replace(/\\[A-Za-z]+(?:\s*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*(?:[_^](?:\{[^{}]*\}|[^\s{}\\]))*/g, (m) => said(m, m)) // TeX on its own
        .replace(/\\([!-/:-@[-`{-~])/g, "$1");
      s = low(s).replace(/\u0000(\d+)\u0000/g, (_, i) => done[+i]);
    } else s = low(s);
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
    const fill = (s) => (s.includes("\u0000") ? uncut(s, (i) => stash[+i]).replace(/\u0000(\d+)\u0000/g, (_, i) => fill(stash[+i])) : s);
    // (a long path or name goes on in the next line after a / . or _, not in the middle of a word)
    const parted = (h) => h.replace(/[^\s]{18,}/g, (w) => w.replace(/([/\\._])(?=[^/\\._\s]{2})/g, "$1<wbr>"));
    const code = (c) => keep(`<code>${parted(esc(c.replace(/^ (.*[^ ].*) $/, "$1")))}</code>`);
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

    s = spelledOut(s, live);
    const draw = typeof o.tex === "function" ? o.tex : o.tex ? (t, display) => esc(display ? `$$${t}$$` : `$${t}$`) : (t, display, as) => tex(t, display, as, !o.note);
    const wait = (display) => keep(`<span class="tex-wait${display ? "" : " inline"}"></span>`);
    if (live) {
      // $$ … $: half of its closing $$
      const m = s.match(/(?<!\\)\$\$(?:\\[^]|[^$\\])+\$$/);
      if (m && (s.slice(0, m.index).match(/(?<!\\)\$\$/g) || []).length % 2 === 0) s = s.slice(0, -1);
      // $2 \cdot …: one that starts with a number. ($2 alone is a price, unless there are formulas already)
      lastLine((l) =>
        l.replace(/(?<![\\$\w])\$(\d[^$\n]*)$/, (x, t, at) => {
          if ((l.slice(0, at).match(/(?<!\\)\$/g) || []).length % 2 || wordy(t)) return x;
          const maths = /(?<!\\)\$[^\s\d$][^$\n]*\$|(?<!\\)\$\$|\\[([]/.test(s.slice(0, s.length - x.length));
          return /[\\^{]/.test(t) || (maths && !/[.,;:!?)]\s*$|\s[A-Za-z]{2}/.test(t)) ? wait(false) : x;
        })
      );
    }
    s = eachMath(s, (t, display, as) => (t == null ? wait(display) : keep(draw(t, display, as))), live);
    if (live) {
      // a formula still being written is a quiet placeholder, not raw TeX (finished ones are kept by now)
      const at = s.search(/(?<!\\)\$\$|(?<!\\)\\[[(]|\\begin\{/);
      if (at >= 0) s = s.slice(0, at) + wait(!s.startsWith("\\(", at));
      else lastLine((l) => l.replace(/(?<![\\$])\$(?=[^\s$\d])(?!_[A-Z]{3})(?=[^$\n]*[\\^_{])[^$\n]*$|(?<![\\$\w])\$(?:(?=[A-Za-z(|-])(?:(?![A-Za-z]{3,}\s)[^$\n]){1,40})?$/, (x) => (x.length > 1 ? keep('<span class="tex-wait inline"></span>') : "")).replace(/\\$/, ""));
    }

    // One piece of text (a paragraph, a list item, a cell): \* is only a *, then the marks in it
    const text = (t) => {
      const open = t.endsWith(END);
      if (open)
        t = t
          .slice(0, -1)
          .replace(HALF, "")
          .replace(/<\/?(?:k(?:bd?)?|u|m(?:a(?:rk?)?)?|s(?:u[bp]?)?)?$|\[\^\d{0,2}$|^\[!\w*$/i, "")
          .replace(/<(kbd|u|mark|su[bp])>([^<>\n]{1,120})$/, "<$1>$2</$1>")
          .replace(/<(?:kbd|u|mark|su[bp])>$|(?<![\p{L}\p{N}=])==$/u, "")
          .replace(/(?<![\p{L}\p{N}=])==(?=[^\s=])([^=\n<>]{0,119}[^=\s<>])=?$/u, "==$1==");
      t = t.replace(/\\([!-/:-@[-`{-~])/g, (_, c) => keep(esc(c)));
      t = esc(t)
        .replace(/&lt;br\s*\/?&gt;/gi, "<br>") // (how a table cell gets a second line)
        .replace(/&lt;(su[bp])&gt;([^&<>\n]{1,60})&lt;\/\1&gt;/g, "<$1>$2</$1>")
        .replace(/&lt;(kbd|u|mark)&gt;([^&<>\n]{1,120})&lt;\/\1&gt;/g, (_, tag, x) => (tag === "kbd" ? `<code>${x}</code>` : tag === "u" ? `<u>${x}</u>` : `<strong>${x}</strong>`)) // (a key looks like code)
        .replace(/(?<![\p{L}\p{N}=])==(?=[^\s=])([^=\n<>]{1,120})(?<=\S)==(?![\p{L}\p{N}=])/gu, "<strong>$1</strong>") // ==marked==
        .replace(/^\[!(note|tip|important|warning|caution)\]/i, (_, x) => `<strong>${x[0].toUpperCase()}${x.slice(1).toLowerCase()}</strong>`)
        .replace(/(?<=\S)\[\^(\d{1,2})\](?!:)|^\[\^(\d{1,2})\]:/gm, (_, a, b) => `<sup>${a || b}</sup>`) // footnotes
        .replace(/&amp;(#\d{2,6}|#x[\da-f]{2,6}|[a-z]{2,8}\d?);/gi, "&$1;"); // (&nbsp; and the like: only ever text)
      return marks(small(t), open);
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
      const count = lines.slice(0, last).reverse().find((l) => /^\s*\d{1,3}[.)]\s/.test(l)); // (what stands under a step can be in between)
      const step = count && String(parseInt(count, 10) + 1).startsWith(lines[last].trim());
      const rule = /^[\s|:-]+$/.test(lines[last]) && lines[last].includes("|"); // (a table's |---|---|, on its way)
      if (rule || NOT_YET.test(lines[last]) || (/^\s*\d{1,3}$/.test(lines[last]) && (step || (lines[last].trim() === "1" ? prev : /^\s*\d{1,3}[.)]\s/.test(prev))))) lines[last] = "";
      else lines[last] += END;
    }

    const ownLine = (l) => {
      const m = l.match(/^\s*\u0000(\d+)\u0000\s*\u0001?$/);
      return !!m && /^<(?:pre|span class="(?:katex-display|tex-wait)")/.test(stash[+m[1]]);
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
        const wide = /\u0000/.test(h) && [...h.matchAll(/\u0000(\d+)\u0000/g)].some((m) => /^<span class="katex"[^>]* data-wide>/.test(stash[+m[1]]));
        if (h) out.push(`<p${o.note && allBold(h) && !para[para.length - 1].endsWith(END) ? ' class="h"' : wide ? ' class="wide"' : ""}${way(para.join(" "), around)}>${h}</p>`);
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
    return fill(blocks(lines, 0, "ltr").replace(/\u0001/g, "")).replace(/\u0001/g, "");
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
    return uncut(small(esc(t)), (i) => math[+i]).replace(/\u0000(\d+)\u0000/g, (_, i) => math[+i]);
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
      if (o && o.nodeType === 1 && o.hasAttribute("data-on")) n.setAttribute?.("data-on", ""); // (see ends: it's still too wide)
      if (!o) {
        el.append(n);
        if (was.length && LINE.test(n.nodeName) && !calm.matches) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease", fill: "backwards" });
      } else if (o.isEqualNode(n)) return;
      else if (o.nodeType === 3 && n.nodeType === 3) {
        if (n.data.startsWith(o.data)) o.appendData(n.data.slice(o.data.length));
        else o.data = n.data;
      } else if (o.nodeName === n.nodeName && SAME.test(n.nodeName)) {
        sameLook(o, n);
        merge(o, n);
      } else o.replaceWith(n);
    });
    for (const o of was.slice(now.length)) o.remove();
  }
  function show(el, html) {
    const t = el.ownerDocument.createElement("template");
    t.innerHTML = html;
    merge(el, t.content);
    ends(el.closest(".card"));
  }

  // The caret stays where you typed or clicked last, even once that's gone or hidden (the question box
  // closed, a note scrolled out of sight). The browser then looks for the nearest place to draw it,
  // through all the hidden notes, in every frame: a chat with many notes stuttered. So it's put away.
  // Gives back what does that, for each layout. (Asking the browser where the caret is takes as long:
  // it's remembered here.) Words you selected stay selected.
  function caretIn(shadow, hear) {
    let at = null; // what you typed in or clicked last, in Margin
    hear(window, "pointerdown", (e) => (at = e.target === shadow.host ? e.composedPath()[0] : null), true);
    hear(window, "focusin", (e) => e.target !== shadow.host && (at = null), true);
    hear(shadow, "focusin", (e) => (at = e.target), true); // (from one field of Margin to the next: only heard in here)
    return () => {
      if (!at || (at.isConnected && at.getClientRects().length)) return;
      at = shadow.activeElement;
      const on = document.activeElement;
      if (at || (on && on !== document.body)) return; // (you're in a field, of Margin or of the page: the caret is there)
      const sel = getSelection();
      const [r] = sel.getComposedRanges ? sel.getComposedRanges({ shadowRoots: [shadow] }) : []; // (what's selected in a note looks collapsed from outside)
      if (r ? r.collapsed : sel.type !== "Range") sel.removeAllRanges();
    };
  }

  // ---------- where it goes on ----------
  // A note's answer that's longer than the note, and a table, code or formula wider than it, fade where
  // they go on (see css). Marked here (data-on), whenever the note is drawn, shown or gets another size.
  const TOO_WIDE = ".a :is(table, pre, .katex-display, .wide)";
  const look = new Set(); // the notes to look at in the next frame, together
  let sized = null;
  const roots = new Set(); // where they are
  globalThis.document?.fonts?.addEventListener?.("loadingdone", () => { // (the formulas' own letters are wider)
    for (const r of roots) mark(r.querySelectorAll(".card"));
  });
  function ends(card) {
    if (!card || !globalThis.ResizeObserver) return;
    sized ||= new ResizeObserver((list) => mark(new Set(list.map((e) => e.target.closest(".card")))));
    sized.observe(card); // (and its text, see mark: a note can stay as high while that changes)
    if (!look.size) requestAnimationFrame(() => (mark([...look]), look.clear()));
    look.add(card);
  }
  function mark(cards) {
    const found = [];
    for (const card of cards) {
      if (!card || !card.isConnected || !card.clientWidth) continue; // (not on the screen: once it is)
      const body = card.querySelector(":scope > .body");
      roots.add(card.getRootNode());
      for (const el of [body, card.querySelector(".turns")]) if (el) sized.observe(el);
      if (body) found.push([body, body.scrollHeight > body.clientHeight + 1]);
      for (const el of card.querySelectorAll(TOO_WIDE)) found.push([el, el.scrollWidth > el.clientWidth + 1]);
    }
    for (const [el, on] of found) el.toggleAttribute("data-on", on);
  }

  // The mouse rests on a note and you turn the wheel: an answer longer than its note scrolls, any other note
  // lets what's behind it scroll. The browser does that only when the whole page scrolls; a chat scrolls in a
  // box of its own, and the notes aren't in it. The same with a finger, and with the keys once you've pressed
  // a note. boxOf(note): that box (null: leave it to the browser).
  function wheels(root, boxOf) {
    let box = null;
    let left = 0; // how far still to go
    let at = 0;
    let pace = 45;
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (now) => {
      if (!left) return;
      const go = calm() ? left : left * (1 - Math.exp(-Math.min(50, now - at) / pace));
      const by = Math.abs(left) < 1.5 ? left : Math.sign(left) * Math.max(1, Math.round(Math.abs(go)));
      const was = box.scrollTop;
      at = now;
      box.scrollBy({ top: by, behavior: "instant" });
      left = box.scrollTop === was ? 0 : left - by; // (its end)
      if (left) requestAnimationFrame(step);
    };
    function roll(to, dy, slow = 45) {
      if (to !== box || left * dy < 0) left = 0; // (the other way: at once)
      box = to;
      pace = slow;
      if (!left) (at = performance.now() - 16), requestAnimationFrame(step);
      left += dy;
    }
    const noteOf = (el) => {
      const card = el && el.closest && el.closest(".card, .pin");
      return card && !card.matches(".big") ? card : null;
    };
    // the box that scrolls for `el`, `way` up or down; none if something in the note does, or it's at its end
    // (then it's the page around it, as the browser does)
    function boxAt(el, way, card = noteOf(el)) {
      if (!card) return null;
      for (let p = el; p && p !== card.parentNode; p = p.parentElement)
        if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return null;
      const to = boxOf(card);
      if (!to) return null;
      const top = to.scrollTop;
      to.scrollBy({ top: way, behavior: "instant" });
      if (to.scrollTop === top) return null;
      to.scrollTo({ top, behavior: "instant" });
      return to;
    }
    root.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.shiftKey || e.defaultPrevented || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const to = boxAt(e.target, Math.sign(e.deltaY));
      if (!to) return;
      e.preventDefault();
      roll(to, e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? to.clientHeight * 0.9 : 1));
    }, { passive: false });

    // the keys: they go where you pressed last
    let pressed = null;
    const page = (to) => Math.max(to.clientHeight * 0.875, to.clientHeight - 80);
    const KEYS = { ArrowUp: () => -40, ArrowDown: () => 40, PageUp: (to) => -page(to), PageDown: page, " ": (to, e) => (e.shiftKey ? -1 : 1) * page(to), Home: (to) => -to.scrollHeight, End: (to) => to.scrollHeight };
    addEventListener("pointerdown", (e) => {
      const el = root.isConnected && e.composedPath().includes(root) ? e.composedPath()[0] : null;
      pressed = noteOf(el) && { el, card: noteOf(el) };
    }, true);
    addEventListener("keydown", (e) => {
      if (!pressed || !root.isConnected || e.defaultPrevented || !Object.hasOwn(KEYS, e.key) || e.ctrlKey || e.metaKey || e.altKey || (e.shiftKey && e.key !== " ")) return;
      const on = root.getRootNode().activeElement;
      if (on) {
        if (!noteOf(on) || e.key === " " || on.matches("input, textarea, select")) return;
      } else if (document.activeElement && !/^(BODY|HTML)$/.test(document.activeElement.tagName)) return;
      const way = /Up|Home/.test(e.key) || e.shiftKey ? -1 : 1;
      const el = on || (pressed.el.isConnected ? pressed.el : pressed.card); // (a press can draw a part of it anew)
      const to = boxAt(el, way, on ? noteOf(on) : pressed.card);
      if (!to) return;
      e.preventDefault();
      roll(to, KEYS[e.key](to, e));
    });

    // a finger (not on its title: that moves the note)
    let finger = null;
    root.addEventListener("touchstart", (e) => {
      left = 0;
      finger = e.touches.length === 1 && noteOf(e.target) && !e.target.closest(".head, input, textarea") ? { y: e.touches[0].clientY, x: e.touches[0].clientX, at: e.timeStamp, v: 0, to: undefined } : null;
    }, { passive: true });
    root.addEventListener("touchmove", (e) => {
      if (!finger || e.touches.length !== 1) return void (finger = null);
      const { clientX: x, clientY: y } = e.touches[0];
      const dy = finger.y - y;
      if (finger.to === undefined) {
        if (!dy && x === finger.x) return;
        finger.to = Math.abs(dy) > Math.abs(finger.x - x) ? boxAt(e.target, Math.sign(dy)) : null;
      }
      if (!finger.to || !e.cancelable) return void (finger = null);
      e.preventDefault();
      finger.to.scrollBy({ top: dy, behavior: "instant" });
      const ms = Math.max(1, e.timeStamp - finger.at);
      finger = { ...finger, x, y, at: e.timeStamp, v: finger.v * 0.4 + (dy / ms) * 0.6 };
    }, { passive: false });
    root.addEventListener("touchend", (e) => {
      // (let go in full swing: it rolls on)
      if (finger && finger.to && e.timeStamp - finger.at < 60 && Math.abs(finger.v) > 0.15 && !calm()) roll(finger.to, finger.v * 325, 325);
      finger = null;
    }, { passive: true });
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
    globalThis.MarginMd.clipping = true;
    addEventListener("copy", give, true);
    try {
      document.execCommand("copy");
    } catch {}
    removeEventListener("copy", give, true);
    globalThis.MarginMd.clipping = false;
    return done;
  }
  // Copy this note: the line, what you asked and the answers (and where it's from)
  function copyNote({ quote, turns, from }) {
    const box = document.createElement("div");
    const o = { note: true };
    box.innerHTML = [
      quote ? `<blockquote${dir(quote)}>${line(quote, o)}</blockquote>` : "",
      ...turns.map((t) => `${t.on ? `<blockquote${dir(t.on)}>${line(t.on, o)}</blockquote>` : ""}<p${dir(t.q)}><strong>${line(t.q, o)}</strong></p>${md(t.a, o)}`),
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
sub, sup { font-size: .75em; line-height: 0; }
.a a { color: color-mix(in srgb, var(--accent, var(--focus)) 76%, var(--ink)); text-decoration: underline 1px color-mix(in srgb, currentColor 36%, transparent); text-underline-offset: 2.5px; border-radius: 3px; transition: text-decoration-color .15s ease; }
.a a:hover { text-decoration-color: currentColor; }
.a a:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 70%, transparent); outline-offset: 2px; }
.a :is(ul, ol) { margin: 2px 0 8px; padding: 0; padding-inline-start: 20px; }
.a li { margin: 3px 0; padding-inline-start: 2px; }
.a li > :is(ul, ol) { margin: 3px 0 5px; }
.a li > p { margin: 5px 0 0; }
.a li::marker { color: var(--quiet, var(--muted)); }
.a ol > li::marker { font-variant-numeric: tabular-nums; font-size: .92em; }
.a code { background: color-mix(in srgb, var(--ink) 6.5%, transparent); padding: 1.5px 5px; border-radius: 5px; font: .89em/1.4 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.a pre { margin: 6px 0 10px; background: color-mix(in srgb, var(--ink) 5%, transparent); box-shadow: inset 0 0 0 .5px var(--line); padding: 10px 12px; border-radius: 10px; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; tab-size: 4; }
.a pre code { background: none; padding: 0; line-height: 1.55; overflow-wrap: normal; }
.a blockquote { margin: 4px 0 8px; padding: 0; padding-inline-start: 8px; color: var(--muted); border: 0 solid var(--line); border-inline-start-width: 2px; }
/* (formulas and code read from left to right in every language) */
.katex, .a :is(code, pre), .tex-src { direction: ltr; unicode-bidi: isolate; }
.fx { white-space: nowrap; }
/* (a formula the AI crossed out: the browser's own line doesn't reach into it) */
del .katex .base { background: linear-gradient(currentColor, currentColor) 0 55% / 100% 1px no-repeat; }
.katex-display .base:has(~ wbr), .katex-display wbr ~ .base { margin: .12em 0; }
/* (a line with a formula too wide for the note: that line scrolls, not the note) */
.a .wide { overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.a li > .wide:first-child { margin: 0; }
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
.tex-src:not([data-tex]) { font: .89em ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; color: var(--muted); }
/* (a question of more lines: as you typed it) */
.turns > .q { white-space: pre-wrap; tab-size: 2; }
/* (a line of code you asked about) */
:is(.quote, .q) > code { font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; font-size: .93em; font-style: normal; white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2; }
/* On a page Margin's notes are beside its text, not in it: "select all" and printing leave them out.
   A note's own text can be selected from the moment you press in it (see copying). */
:host .root, .body button { user-select: none; }
.picking .body { user-select: text; }
@media print { :host .root { display: none; } }
@media screen {
  @supports (animation-timeline: scroll()) {
    /* (in notes only what doesn't fit, see ends: the browser goes through every such effect each time a place on the
       page is measured, and a chat's notes hold hundreds of formulas) */
    .a :is(table, pre, .katex-display, .wide):where([data-on], :root *) { mask: linear-gradient(90deg, #000 calc(100% - 28px), transparent) 0 0 / calc(100% + 28px) 100% no-repeat; animation: goes-on linear both; animation-timeline: scroll(self inline); }
    /* an answer longer than its note: it fades where it goes on, above and below */
    .card:not(.short, .folding) > .body[data-on] { animation: goes-down linear both, goes-up linear both; animation-timeline: scroll(self); animation-range: calc(100% - 26px) 100%, 0 14px; }
    .a :is(table[dir="rtl"], [dir="rtl"] table):where([data-on], :root *) { mask-image: linear-gradient(-90deg, #000 calc(100% - 28px), transparent); mask-position: 100% 0; }
  }
}
@keyframes goes-down { from, to { mask: linear-gradient(#000 calc(100% - 26px), transparent) no-repeat, linear-gradient(transparent, #000 14px) no-repeat; mask-composite: intersect; mask-size: 100% 100%, 100% calc(100% + 14px); } to { mask-size: 100% calc(100% + 26px), 100% calc(100% + 14px); } }
@keyframes goes-up { from { mask-position: 0 0, 0 -14px; } to { mask-position: 0 0, 0 0; } }
@keyframes goes-on { from { mask-size: 100% 100%; } to { mask-size: calc(100% + 28px) 100%; } }
/* while an answer arrives: a formula still being written is a quiet placeholder, and a small dot
   breathes at the end of the text (it takes no room, so it never sends a word to the next line; none under a placeholder) */
.tex-wait { display: block; height: 22px; margin: 8px auto; width: 40%; border-radius: 6px; background: linear-gradient(90deg, var(--chip) 0%, color-mix(in srgb, var(--accent) 12%, var(--chip)) 50%, var(--chip) 100%) 0 0 / 200% 100%; animation: shimmer 1.8s ease-in-out infinite; }
.tex-said.display { display: block; margin: 8px 0; text-align: center; }
.tex-wait.inline { display: inline-block; height: .9em; width: 3em; margin: 0 2px; vertical-align: -.05em; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
.card.busy .turns > .a:last-child > p:last-child:not(:has(> .tex-wait:not(.inline):last-child))::after,
.card.busy .turns > .a:last-child > :is(ul, ol):last-child > li:last-child:not(:has(> :is(ul, ol, pre, table, .katex-display, .tex-wait:not(.inline)):last-child))::after,
.card.busy .turns > .a:last-child > :is(ul, ol):last-child > li:last-child > :is(ul, ol):last-child > li:last-child:not(:has(> :is(ul, ol, pre, table, .katex-display, .tex-wait:not(.inline)):last-child))::after,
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
/* Your next questions, until it's their turn: faint, just above the field (see queue) */
.queue { max-height: 100px; overflow-y: auto; scrollbar-width: none; display: flex; flex-direction: column; gap: 4px; padding: 0 14px 9px; }
.queue:empty { display: none; }
/* a line of the note itself that you ask about: above its field, then above your question */
.about { border-inline-start: 2px solid color-mix(in srgb, var(--accent) 70%, transparent); padding-inline-start: 9px; color: var(--muted); font-weight: 400; font-size: 12px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.about code { font: .92em ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; }
.about :is(.katex, .katex-display) { font-size: 1em; display: inline; margin: 0; }
.asks-on { display: flex; align-items: center; gap: 6px; padding: 5px 2px 9px 0; }
.asks-on .about { flex: 1; min-width: 0; }
.asks-on button { flex: none; width: 22px; height: 22px; margin: -2px 0; border: 0; border-radius: 7px; padding: 0; background: none; color: var(--muted); font: inherit; font-size: 11px; line-height: 1; cursor: pointer; }
.asks-on button:is(:hover, :focus-visible) { background: var(--chip); color: var(--ink); }
.q > .about:not(:last-child) { margin-bottom: 5px; }
.card.big .about { font-size: 14px; line-height: 21px; }
@media not print { ::highlight(margin-within) { background-color: color-mix(in srgb, #d97757 20%, transparent); } }
/* your next question: the field grows with it, up to five lines
   (the room above and below is a border: scrolled, the text ends there, not at the field's own edge) */
.foot textarea { box-sizing: border-box; field-sizing: content; max-height: 106px; resize: none; overflow-wrap: anywhere; scrollbar-width: none; }
.foot textarea::placeholder { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.queue > button {
  flex: none; border: 0; padding: 0; background: none; color: var(--ink); font: inherit; font-size: 13px; line-height: 20px; text-align: start; cursor: pointer;
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; opacity: .5; transition: opacity .15s ease;
}
.queue > button:is(:hover, :focus-visible) { opacity: .85; }
.card.big .queue > button { font-size: 14.5px; line-height: 23px; }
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
.card.big .foot :is(input, textarea) { font-size: 14.5px; }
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

  // A button in a note never takes the cursor out of its field: you press Simpler, Copy or the pin, and type on.
  // (With a finger, the buttons in its corner only show while the cursor is on them: there it goes to them.)
  function keepsCursor(root) {
    root.addEventListener("mousedown", (e) => {
      const at = root.activeElement;
      const button = e.target.closest && e.target.closest("button");
      const card = button && button.closest(".card");
      const finger = !!e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents;
      if (card && at && at.matches("textarea") && card.contains(at) && !(finger && button.closest(".hbs"))) e.preventDefault();
    });
  }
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
    let now = null; // { id, card, stand, look: its own styles, y: how far it was scrolled, turns, keyed: opened with the keyboard, wrote: the cursor was in its field, at: when }
    let gone = 0;

    const bodyOf = (card) => card.querySelector(".body");
    const fieldOf = (card) => [...card.querySelectorAll(".foot textarea")].find((el) => !el.disabled && el.checkVisibility({ visibilityProperty: true }));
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
        const typed = el.querySelector("input, textarea");
        if (typed) c.querySelector("input, textarea").value = typed.value;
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
    const go = (el, frames, duration, more) => el.animate(frames, { duration, easing: EASE, fill: "backwards", ...more });
    const last = (copy, frames, duration) => (go(copy, frames, duration, { fill: "both" }).onfinish = () => copy.remove());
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
        const stops = [...now.card.querySelectorAll("button, input, textarea, a[href]")].filter((el) => !el.disabled && el.checkVisibility({ visibilityProperty: true }));
        if (at === stops[e.shiftKey ? 0 : stops.length - 1]) stops[e.shiftKey ? stops.length - 1 : 0].focus(), e.preventDefault(); // (round and round in it)
        return;
      }
      // (you just start typing: that's your next question, wherever the cursor was)
      if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey && !at.matches("input, textarea")) {
        const field = fieldOf(now.card);
        if (field) field.focus({ preventScroll: true });
        return;
      }
      if (readsOn(e)) body.focus({ preventScroll: true });
      else if (!(e.key in DOWN) || at.matches("input, textarea") || (e.key === " " && at.matches("button, a"))) return;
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
      if (!body) return;
      body.tabIndex = -1;
      if (!at || at === now.card || !now.card.contains(at)) body.focus({ preventScroll: true });
    }

    function open(id, card) {
      close({ quick: true });
      const r = seat(card);
      const moves = !still() && r.width > 0;
      const at = card.getRootNode().activeElement;
      const keyed = !!at && card.contains(at) && at.matches("button:focus-visible");
      const wrote = !!at && card.contains(at) && at.matches(".foot textarea");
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
      now = { id, card, stand, look: card.style.cssText, y, turns: card.querySelectorAll(".turns > *").length, keyed, wrote, at: performance.now() };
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
      go(was, [{ opacity: 1 }, { opacity: 0 }], 110, { fill: "both" });
      last(was, way(r, r, big), 300);
    }
    // quick: it's going anyway (deleted, another chat) · pressed: by a press, whose second half (of a
    // double-click) must not land on the page behind it · then(): done before it flies back (the page
    // goes to its line)
    function close({ quick, pressed, then } = {}) {
      if (!now) return;
      const { id, card, stand, look, y, turns, keyed } = now;
      const cursor = card.getRootNode().activeElement;
      const wrote = now.wrote || (!!cursor && card.contains(cursor) && cursor.matches(".foot textarea"));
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
      keepPlace(card, card.querySelectorAll(".turns > *").length !== turns, y); // (where you were in it before; or at what's new)
      if (then) then();
      if (quick) return;
      const button = keyed && card.querySelector('[data-act="expand"]');
      const field = !button && wrote && fieldOf(card);
      if (button || field) (button || field).focus({ preventScroll: true }); // (the cursor is back where it was: you can type on)
      for (const a of card.getAnimations()) if (a.animationName !== "flash") a.cancel(); // (it was here all along: no second entrance)
      if (!moves) return;
      const to = seat(card);
      const there = to.width && card.checkVisibility({ visibilityProperty: true }) && to.over < to.height && to.under < to.height && to.top < innerHeight && to.top + to.height > 0;
      if (!there) return void last(was, [{ opacity: 1 }, { opacity: 0 }], 160);
      const small = trace(card, to);
      written(small);
      last(was, way(r, r, to, true), 260);
      for (const el of was.children) go(el, [{ opacity: 0 }], 110, { fill: "both" });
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
  // ---------- a question about a line of the note's own answer (turn.on, src/within.js) ----------
  const trim = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  const aboutHtml = (on) => (on ? `<div class="about" title="${esc(plain(on))}"${dir(on)}>${line(on, { note: true }).replace(/`([^`<>]+)`/g, "<code>$1</code>")}</div>` : "");
  const aboutMd = (on) => (on ? [`> ${String(on).replace(/\n/g, "\n> ")}`, ""] : []);

  // ---------- your next question ----------
  // You can ask on while an answer is still coming: the question waits above the field (note.queue)
  // and goes out by itself once the answer is here. Press it to change it. In chats and on websites.
  // Another tab with the same note may have others: each has an id, and note.took are the last ones that
  // had their turn or that you took back.
  const typedHere = new WeakSet();
  const without = (list, ...gone) => (list || []).filter((x) => !gone.some((g) => (g || []).some((y) => (y.id || y) === x.id)));
  const wait = (note, list) => (list.length ? (note.queue = list) : delete note.queue);
  const queue = {
    add(note, q, on) {
      const x = { q, ...(on ? { on } : {}), id: Math.random().toString(36).slice(2, 10) };
      typedHere.add(x);
      note.queue = [...(note.queue || []), x];
    },
    take(note, i = 0) {
      const x = note.queue[i];
      wait(note, note.queue.filter((y) => y !== x));
      note.took = [...(note.took || []), x.id].slice(-12);
      return x;
    },
    // (from storage: an odd one must never keep the note off the page)
    tidy(note) {
      const good = Array.isArray(note.queue) ? note.queue.filter((x) => x && typeof x.q === "string") : [];
      for (const x of good) if (typeof x.id !== "string") x.id = x.q;
      wait(note, good);
      if (note.took && !Array.isArray(note.took)) delete note.took;
      return note;
    },
    // the note as another tab has it now (was: how it was here): what you typed here still waits
    of: (note) => ({ queue: note.queue, took: note.took }),
    keep(note, was) {
      const mine = without(was.queue, note.queue, note.took).filter((x) => typedHere.has(x));
      wait(note, without([...(note.queue || []), ...mine], was.took));
      if (was.took) note.took = [...new Set([...was.took, ...(note.took || [])])].slice(-12);
    },
    // this tab is getting the note's answer, and in another you typed your next question, or took one back
    // (its note: other)
    join(note, other) {
      const had = (note.queue || []).map((x) => x.id).join();
      wait(note, without([...(note.queue || []), ...without(other.queue, note.queue)], note.took, other.took));
      if (other.took) note.took = [...new Set([...other.took, ...(note.took || [])])].slice(-12);
      // (true: save it. Also when both saved at the same moment, and what you typed here isn't in theirs)
      return (note.queue || []).map((x) => x.id).join() !== had || without(note.queue, other.queue).some((x) => typedHere.has(x));
    },
    same: (a, b) => [a, b].map((n) => (n.queue || []).map((x) => x.id).join()).every((x, _, all) => x === all[0]),
    html: (note) => (note.queue || []).map(({ q, on }, i) => `<button data-act="unqueue" data-i="${i}" title="Asked next. Click to change it."${dir(q)}>${esc(on ? `“${trim(plain(on), 60)}” ${q}` : q)}</button>`).join(""),
  };
  function sameLook(o, n) {
    for (const a of [...o.attributes]) if (a.name !== "data-on" && !n.hasAttribute(a.name)) o.removeAttribute(a.name); // (see ends)
    for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
  }
  // A note's text: what's above and below its answers is new, its answers and questions change in place
  function redrawText(body, fresh) {
    sameLook(body, fresh);
    const [turns, now] = [body, fresh].map((b) => b.querySelector(":scope > .turns"));
    for (const c of [...body.childNodes]) if (c !== turns) c.remove();
    const all = [...fresh.childNodes];
    turns.before(...all.slice(0, all.indexOf(now)));
    turns.after(...all.slice(all.indexOf(now) + 1));
    sameLook(turns, now);
    const [was, to] = [turns, now].map((t) => [...t.children]);
    to.forEach((n, i) => {
      const o = was[i];
      if (!o) turns.append(n);
      else if (o.nodeName === "DIV" && n.nodeName === "DIV" && o.classList[0] === n.classList[0]) sameLook(o, n), merge(o, n);
      else o.replaceWith(n);
    });
    for (const o of was.slice(to.length)) o.remove();
  }
  // The field for your next question grows as you type. In a note that's as tall as it gets, the answer
  // gives it that room (--typed): the note itself stays put, then and when you send it.
  function fitField(card) {
    const field = card.querySelector(".foot textarea");
    if (!field) return;
    field.style.height = "";
    const more = `${Math.max(0, field.offsetHeight - 34)}px`;
    if ((card.style.getPropertyValue("--typed") || "0px") === more) return;
    const end = atEnd(card);
    card.style.setProperty("--typed", more);
    if (end && card.querySelector(".body")) card.querySelector(".body").scrollTop = 1e6;
  }
  // Emptied, or filled, by Margin: it keeps its height until the note is drawn anew, to glide on from there
  const keepSize = (field) => void (field.style.height = `${field.offsetHeight}px`);
  // Draws a note anew around its field: what you're typing there goes on as if nothing had happened
  // (your words, the cursor, a character you're still choosing). Gives back the field.
  function redraw(card, html) {
    ends(card);
    const t = card.ownerDocument.createElement("template");
    t.innerHTML = html;
    const foot = card.querySelector(":scope > .foot");
    const next = t.content.querySelector(".foot");
    if (!foot) card.replaceChildren(t.content);
    else {
      const [was, now] = [foot, next].map((f) => f.querySelector("input, textarea"));
      for (const { name } of [...was.attributes]) if (!now.hasAttribute(name)) was.removeAttribute(name);
      for (const { name, value } of now.attributes) if (was.getAttribute(name) !== value) was.setAttribute(name, value);
      const [field, newField] = [foot, next].map((f) => f.querySelector(":scope > .field"));
      const around = [...next.children];
      for (const el of [...foot.children]) if (el !== field) el.remove();
      field.before(...around.slice(0, around.indexOf(newField)));
      field.after(...around.slice(around.indexOf(newField) + 1));
      const parts = [...t.content.children];
      const at = parts.indexOf(next);
      // the answers stay where they are, only what's new in them changes: what you've selected stays selected
      const [old, fresh] = [[...card.children], parts].map((list) => list.find((e) => e.matches(".body") && e.querySelector(":scope > .turns")));
      const stays = old && fresh && at > parts.indexOf(fresh) ? old : null;
      for (const el of [...card.children]) if (el !== foot && el !== stays) el.remove();
      if (stays) {
        const i = parts.indexOf(fresh);
        redrawText(stays, fresh);
        stays.before(...parts.slice(0, i));
        foot.before(...parts.slice(i + 1, at));
      } else foot.before(...parts.slice(0, at));
      foot.after(...parts.slice(at + 1));
    }
    const field = card.querySelector(".foot :is(input, textarea)");
    if (!foot && field) field.addEventListener("input", () => fitField(card));
    fitField(card);
    return field;
  }
  // The keys that scroll do that from an empty field too: the cursor being there never keeps you from reading on
  const READ_ON = [" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp"];
  const readsOn = (e) => {
    const at = e.composedPath()[0];
    return READ_ON.includes(e.key) && at.matches("input, textarea") && !at.value && !e.ctrlKey && !e.metaKey && !e.altKey;
  };
  // Where you are in a note. follow: your last question goes to the top as its answer fills in below,
  // and stays there to read from. Otherwise, and once you scroll yourself (ownScroll), you keep your place.
  // (grows: how much higher the note is still getting. What will fit then needs no scrolling now: it
  // went up and slid back down)
  function keepPlace(card, follow, readTo, grows = 0) {
    const body = card.querySelector(".body");
    const q = body && follow && [...body.querySelectorAll(".turns > .q")].pop();
    if (body) body.scrollTop = Math.min(q ? q.offsetTop - body.offsetTop - 2 : readTo || 0, body.scrollHeight - body.clientHeight - Math.max(0, grows));
  }
  const atEnd = (card, grows = 0) => {
    const body = card.querySelector(".body"); // (grows: how much higher it's still getting)
    return !body || body.scrollHeight - body.scrollTop - body.clientHeight - grows < 40;
  };
  function ownScroll(card, fn) {
    for (const t of ["wheel", "touchmove"]) card.addEventListener(t, fn, { passive: true });
    card.addEventListener("pointerdown", (e) => e.target.matches(".body") && e.offsetX >= e.target.clientWidth && fn()); // (its scrollbar)
    card.addEventListener("keydown", (e) => !e.target.matches("input, textarea") && /^(Page|Arrow|Home|End| )/.test(e.key) && fn());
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

  globalThis.MarginMd = { esc, tex, md, line, plain, inWords, signed, asCode, codeIn, dir, wordsIn, lengthOf, bare, composing, show, copying, copyNote, css, dress, bigNote, keepsCursor, problem, swirl, waits, queue, aboutHtml, aboutMd, redraw, fitField, keepSize, readsOn, keepPlace, atEnd, ownScroll, ends, wheels, caretIn };
})();
