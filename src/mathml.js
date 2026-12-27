// A formula on a website, read from its MathML and written as LaTeX. For sites that keep no LaTeX of
// their own beside what they show: MathJax 3, and pages written in MathML. Used by page.js, so the
// assistant gets \frac{a}{b}, not "ab". Loaded before it.
(() => {
  // letters set in a style of their own (𝐊, ℝ, 𝓛): [first, last, how LaTeX says it]
  const STYLED = [
    [0x1d400, 0x1d433, "mathbf"], [0x1d468, 0x1d49b, "boldsymbol"], [0x1d49c, 0x1d503, "mathcal"], [0x1d504, 0x1d537, "mathfrak"], [0x1d538, 0x1d56b, "mathbb"],
    [0x1d56c, 0x1d59f, "mathfrak"], [0x1d5a0, 0x1d66f, "mathsf"], [0x1d670, 0x1d6a3, "mathtt"], [0x1d6a8, 0x1d6e1, "boldsymbol"], [0x1d71c, 0x1d755, "boldsymbol"], [0x1d7ce, 0x1d7d7, "mathbf"], [0x1d7d8, 0x1d7e1, "mathbb"],
  ];
  for (const [how, all] of Object.entries({ mathbb: "ℂℍℕℙℚℝℤ", mathcal: "ℬℰℱℋℐℒℳℛℯℊℴ", mathfrak: "ℭℌℑℜℨ" })) for (const c of all) STYLED.push([c.codePointAt(0), c.codePointAt(0), how]);
  const VARIANT = { bold: "mathbf", "bold-italic": "boldsymbol", "double-struck": "mathbb", script: "mathcal", "bold-script": "mathcal", "-tex-calligraphic": "mathcal", fraktur: "mathfrak", "bold-fraktur": "mathfrak", "sans-serif": "mathsf", monospace: "mathtt" };
  const NAMED = /^(?:arc(?:sin|cos|tan)|(?:sin|cos|tan|cot)h?|sec|csc|log|ln|lg|exp|lim|max|min|sup|inf|arg|det|dim|ker|gcd|deg|hom|Pr)$/;
  const SIGNS = {
    "−": "-", "∑": "\\sum ", "∏": "\\prod ", "∐": "\\coprod ", "∫": "\\int ", "∬": "\\iint ", "∭": "\\iiint ", "∮": "\\oint ", "⋃": "\\bigcup ", "⋂": "\\bigcap ", "⨁": "\\bigoplus ", "⨂": "\\bigotimes ", "⋁": "\\bigvee ", "⋀": "\\bigwedge ",
    "…": "\\ldots ", "⋯": "\\cdots ", "⋮": "\\vdots ", "⋱": "\\ddots ", "‖": "\\|", "∥": "\\|", "∣": "\\mid ", "′": "'", "″": "''", "‴": "'''", "∗": "*", "≔": ":=", "∂": "\\partial ", "∞": "\\infty ", "ℏ": "\\hbar ", "ℓ": "\\ell ", "√": "\\surd ",
    "{": "\\{", "}": "\\}", "%": "\\%", "#": "\\#", "&": "\\&", _: "\\_", "~": "\\sim ", "^": "\\wedge ", "\\": "\\backslash ", "⟨": "\\langle ", "⟩": "\\rangle ", "〈": "\\langle ", "〉": "\\rangle ", "≠": "\\ne ", "∉": "\\notin ", "↦": "\\mapsto ",
    "\u00a0": " ", "\u2061": "", "\u2062": "", "\u2063": "", "\u2064": "",
  };
  const BIG = /^\\(?:sum|prod|coprod|i*int|oint|big[a-z]+|lim|max|min|sup|inf|det|gcd|Pr|operatorname\{[^{}]*\}) *$/;
  const OPEN = "([{⟨⌊⌈|∣‖〈", CLOSE = ")]}⟩⌋⌉|∣‖〉";
  const OVER = { "¯": "overline", "‾": "overline", "―": "overline", "_": "overline", "ˉ": "overline", "^": "widehat", "ˆ": "widehat", "~": "widetilde", "˜": "widetilde", "→": "overrightarrow", "⃗": "overrightarrow", "←": "overleftarrow", "↔": "overleftrightarrow", "˙": "dot", ".": "dot", "¨": "ddot", "ˇ": "check", "˘": "breve", "´": "acute", "`": "grave", "˚": "mathring", "⃛": "dddot", "⃜": "ddddot", "⏞": "overbrace", "⎴": "overbracket", "⏜": "overgroup" };
  const SMALL = { overline: "bar", widehat: "hat", widetilde: "tilde", overrightarrow: "vec" };
  const UNDER = { "¯": "underline", "‾": "underline", "_": "underline", "̲": "underline", "―": "underline", "⏟": "underbrace", "⎵": "underbracket", "⏝": "undergroup" };
  const ARROW = { "→": "xrightarrow", "⟶": "xrightarrow", "←": "xleftarrow", "⟵": "xleftarrow", "⇒": "xRightarrow", "⇐": "xLeftarrow", "↔": "xleftrightarrow", "⇌": "xrightleftharpoons", "↦": "xmapsto" };
  const STRUCK = { box: "boxed", roundedbox: "boxed", updiagonalstrike: "cancel", downdiagonalstrike: "bcancel", horizontalstrike: "sout", top: "overline", bottom: "underline" };

  const kids = (el) => [...el.children].filter((k) => !/^annotation/.test(k.localName));
  const words = (el) => el.textContent.replace(/[ \t\r\n]+/g, " ").trim();
  const group = (t) => `{${t.trim()}}`;
  // x² is x^{2}, but (a+b)² needs its own braces
  // (chemistry hangs a script on nothing: H{}₂, see NONE below)
  const NONE = "\u0001", SPACE = "\u0002"; // SPACE: one that's inside words
  const base = (t) => (!t.trim() ? NONE : /^(?:[^\\{}^_]|\\[A-Za-z]+ ?|\\[A-Za-z]+\{[^{}]*\}|\\[^A-Za-z])$/u.test(t) || BIG.test(t) ? t : group(t));
  const inText = (t) => (t.trim() ? `\\text{${t.replace(/[{}%#&_]/g, "\\$&").replace(/ /g, SPACE)}}` : t && " ");

  function letters(el) {
    const t = words(el);
    const how = VARIANT[(el.getAttribute("mathvariant") || el.getAttribute("data-mjx-variant") || "").toLowerCase()];
    if (NAMED.test(t)) return `\\${t} `;
    let out = "";
    let style = "";
    let run = "";
    const end = () => ((out += style && run ? `\\${style}{${run}}` : run), (run = ""));
    for (const c of t) {
      const n = c.codePointAt(0);
      const own = STYLED.find(([a, b]) => n >= a && n <= b);
      const s = how || (own && own[2]) || "";
      if (s !== style) end(), (style = s);
      run += own || n > 0x1d3ff ? c.normalize("NFKC") : SIGNS[c] ?? c;
    }
    end();
    if (style || how || [...t].length < 2) return /^[A-Za-z]$/.test(t) && el.getAttribute("mathvariant") === "normal" ? `\\mathrm{${t}}` : out;
    if (el.localName !== "mi" || !/^\p{L}+$/u.test(t)) return out;
    const next = el.nextElementSibling;
    return `\\${el.dataset.mjxTexclass === "OP" || (next && /^[\u2061(]$/.test(words(next))) ? "operatorname" : "mathrm"}{${t}}`; // (a function's name, or just upright letters: SO₄, kg)
  }
  const sign = (el) => {
    const t = words(el);
    if (t === "∥" && el.dataset.mjxTexclass === "REL") return "\\parallel ";
    return NAMED.test(t) ? `\\${t} ` : /^\p{L}{2,}$/u.test(t) ? `\\operatorname{${t}}` : [...t].map((c) => SIGNS[c] ?? c).join("");
  };
  const isSign = (el, of) => !!el && el.localName === "mo" && (!of || of.includes(words(el)));
  // what's in here, through whatever is wrapped around it; the one sign it is
  const inside = (el) => {
    while (/^(?:mrow|mstyle|mpadded)$/.test(el.localName) && kids(el).length === 1) el = kids(el)[0];
    return el;
  };
  const lone = (el) => {
    el = el && inside(el);
    return el && /^m[oi]$/.test(el.localName) ? words(el) : "";
  };
  const TALL = "mfrac, mtable, munder, mover, munderover, msqrt, mroot";
  const fence = (el, side) => `\\${side}${words(el) ? (words(el) === "∣" ? "|" : sign(el).trim()) : "."} `;

  function row(all) {
    // ( … ) around something tall grows with it; { with nothing at its end is a list of cases
    const [a, z] = [all[0], all[all.length - 1]];
    const tall = (x) => x.matches(TALL) || x.querySelector(TALL);
    if (all.length > 1 && a !== z && isSign(a) && isSign(z)) {
      const [o, c] = [words(a), words(z)];
      if ((o || c) && (!o || OPEN.includes(o)) && (!c || CLOSE.includes(c)) && (!o || !c || all.slice(1, -1).some(tall)) && !all.slice(1, -1).some((x) => /^[|∣‖]$/.test(o) && isSign(x, o))) return `${fence(a, "left")}${row(all.slice(1, -1))}${fence(z, "right")}`;
    }
    if (all.length === 2 && isSign(a, "{") && z.localName === "mtable") return `${fence(a, "left")}${tex(z)}\\right. `;
    return all.map(tex).join("");
  }
  function table(el) {
    const rows = kids(el).filter((r) => /^m(?:labeled)?tr$/.test(r.localName)).map((r) => kids(r).slice(r.localName === "mlabeledtr" ? 1 : 0).map((c) => row(kids(c)).trim()));
    const wide = Math.max(0, ...rows.map((r) => r.length));
    const sides = (el.getAttribute("columnalign") || "").trim().split(/\s+/);
    if (wide < 2 && rows.length < 2) return rows.flat().join(""); // (a formula with a number, or on a line of its own)
    const lined = (name, i) => {
      const all = (el.getAttribute(name) || "").trim().split(/\s+/);
      return /solid|dashed/.test(all[Math.min(i, all.length - 1)]);
    };
    const ruled = rows.map((r, i) => i < rows.length - 1 && lined("rowlines", i));
    const body = rows.map((r, i) => r.join(" & ") + (i < rows.length - 1 ? ` \\\\ ${ruled[i] ? "\\hline " : ""}` : "")).join("");
    const bars = Array.from({ length: wide }, (_, i) => i < wide - 1 && lined("columnlines", i)); // (the bar in [A|b])
    if (bars.some(Boolean) || ruled.some(Boolean)) return `\\begin{array}{${bars.map((bar, i) => (/^(?:left|right)$/.test(sides[i]) ? sides[i][0] : "c") + (bar ? "|" : "")).join("")}}${body}\\end{array}`;
    if (sides[0] === "right") return `\\begin{aligned}${body}\\end{aligned}`;
    if (sides[0] !== "left") return `\\begin{matrix}${body}\\end{matrix}`;
    return `\\begin{array}{${Array.from({ length: wide }, (_, i) => (sides[i] || sides[sides.length - 1])[0]).join("")}}${body}\\end{array}`;
  }
  function above(b, o) {
    if (/⇀/.test(o.textContent) && /↽/.test(b.textContent)) return "\\rightleftharpoons ";
    const s = OVER[lone(o)];
    if (!s) return `\\overset${group(tex(o))}${group(tex(b))}`;
    const t = tex(b).trim();
    return `\\${(SMALL[s] && [...words(b)].length < 2 && SMALL[s]) || s}{${t}}`;
  }
  function below(b, u) {
    const s = UNDER[lone(u)];
    return s ? `\\${s}${group(tex(b))}` : `\\underset${group(tex(u))}${group(tex(b))}`;
  }
  const brace = (it, el = inside(it)) => /^m(?:under|over)$/.test(el.localName) && /[⏞⏟⎴⎵⏜⏝]/.test(lone(kids(el)[1]));
  // (only a single sign is looked at: reading all of it twice at every level would never end)
  const takesLimits = (el) => (!kids(inside(el)).length && BIG.test(tex(inside(el)))) || brace(el);

  const HOW = {
    mi: letters,
    mn: letters,
    mo: sign,
    ms: (el) => inText(words(el)),
    mtext: (el) => inText(el.textContent.replace(/[\s\u00a0]+/g, " ")),
    mspace: (el) => {
      if (el.getAttribute("linebreak") === "newline") return "\\\\ ";
      const w = parseFloat(el.getAttribute("width"));
      return w >= 1.5 ? "\\qquad " : w >= 0.9 ? "\\quad " : w > 0.1 ? "\\," : "";
    },
    mphantom: () => "",
    mfrac: (el, [a, b]) => (/^0(?!\.\d*[1-9])/.test(el.getAttribute("linethickness") || "") ? `\\genfrac{}{}{0pt}{}${group(tex(a))}${group(tex(b))}` : `\\frac${group(tex(a))}${group(tex(b))}`),
    msqrt: (el, all) => `\\sqrt${group(row(all))}`,
    mroot: (el, [a, n]) => `\\sqrt[${tex(n).trim()}]${group(tex(a))}`,
    msup: (el, [b, s]) => {
      const p = tex(s).trim();
      const [, marks, rest] = /^('*)([^]*)$/.exec(p);
      return `${base(tex(b))}${marks}${rest ? `^${group(rest)}` : ""}`;
    },
    msub: (el, [b, s]) => `${base(tex(b))}_${group(tex(s))}`,
    msubsup: (el, [b, s, p]) => {
      const up = tex(p).trim();
      return `${base(tex(b))}${/^'+$/.test(up) ? up : ""}_${group(tex(s))}${/^'+$/.test(up) ? "" : `^${group(up)}`}`;
    },
    munder: (el, [b, u]) => (ARROW[lone(b)] ? `\\${ARROW[lone(b)]}[${tex(u).trim()}]{}` : takesLimits(b) ? `${tex(b)}_${group(tex(u))}` : below(b, u)),
    mover: (el, [b, o]) => (ARROW[lone(b)] ? `\\${ARROW[lone(b)]}${group(tex(o))}` : takesLimits(b) ? `${tex(b)}^${group(tex(o))}` : above(b, o)),
    munderover: (el, [b, u, o]) => (ARROW[lone(b)] ? `\\${ARROW[lone(b)]}[${tex(u).trim()}]${group(tex(o))}` : takesLimits(b) ? `${tex(b)}_${group(tex(u))}^${group(tex(o))}` : `\\underset${group(tex(u))}${group(above(b, o))}`),
    mmultiscripts: (el, [b, ...all]) => {
      const pre = all.findIndex((x) => x.localName === "mprescripts");
      const put = (list) => {
        let out = "";
        for (let i = 0; i < list.length; i += 2) for (const [s, t] of [["_", tex(list[i]).trim()], ["^", tex(list[i + 1]).trim()]]) if (t) out += s + group(t);
        return out;
      };
      return `${pre < 0 ? "" : `{}${put(all.slice(pre + 1))}`}${base(tex(b))}${put(pre < 0 ? all : all.slice(0, pre))}`;
    },
    menclose: (el, all) => (el.getAttribute("notation") || "").split(/\s+/).reduce((t, n) => (STRUCK[n] ? `\\${STRUCK[n]}{${t}}` : t), row(all).trim()),
    mfenced: (el, all) => {
      const say = (s) => (s ? [...s].map((c) => SIGNS[c] ?? c).join("").trim() : ".");
      const by = [...(el.getAttribute("separators") ?? ",").replace(/\s/g, "")];
      return `\\left${say(el.getAttribute("open") ?? "(")} ${all.map((k, i) => tex(k) + (i < all.length - 1 && by.length ? SIGNS[by[Math.min(i, by.length - 1)]] ?? by[Math.min(i, by.length - 1)] : "")).join("")}\\right${say(el.getAttribute("close") ?? ")")} `;
    },
    mtable: table,
    semantics: (el, [a]) => tex(a),
    maction: (el, all) => tex(all[(+el.getAttribute("selection") || 1) - 1] || all[0]),
    none: () => "",
    mprescripts: () => "",
  };
  function tex(el) {
    if (!el) return "";
    const all = kids(el);
    const how = Object.hasOwn(HOW, el.localName) && HOW[el.localName];
    return how ? how(el, all) : all.length ? row(all) : "";
  }

  // The LaTeX of a <math>, or "" when there's nothing in it.
  globalThis.MarginMathML = (math) => {
    try {
      return tex(math)
        .replace(/ {2,}/g, " ")
        .replace(/ (?=[_^}])/g, "")
        .replace(/\(\\genfrac\{\}\{\}\{0pt\}\{\}(\{[^{}]*\})(\{[^{}]*\})\)/g, "\\binom$1$2")
        .replace(/(\\mathrm\{[A-Za-z]+\}|\))\u0001(_\{[^{}]*\})(?:\u0001(?=\^))?/g, "$1$2")
        .replace(/(\\mathrm\{[A-Za-z]+\}|\))\u0001(?=\^)/g, "$1")
        .replace(/\u0001/g, "{}")
        .replace(/\u0002/g, " ")
        .trim();
    } catch {
      return "";
    }
  };
})();
