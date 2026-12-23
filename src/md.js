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

  // The line a note is about, as it is on the page (it's no Markdown), its formulas typeset in the line.
  function line(q, o = {}) {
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
`;
  // Margin's own pages (your notes, the study sheet, sharing): the same looks, and the page's own rules win
  function dress(doc) {
    const style = doc.createElement("style");
    style.textContent = css;
    doc.head.prepend(style);
  }

  // Why no answer came, as a note says it: the button under it already says "Try again"
  const problem = (t) =>
    String(t)
      .replace(/(?:[,;]?\s+(?:then|or|and))?\s*\btry again\.?\s*$/i, "")
      .replace(/([^\s.!?…:"”)])\s*$/, "$1.");

  globalThis.MarginMd = { esc, tex, md, line, dir, wordsIn, lengthOf, bare, composing, show, css, dress, problem };
})();
