// The lines of an answer: what you double-click and ask about. A paragraph, a bullet, a formula, a
// row of a table, and in a block of code each line of it. What a line says (formulas as TeX), where
// it is on the screen, and the few words of it you may have picked. (In chats. On a website a line
// is a sentence: page.js.)
// gen: how often the page has changed so far (what's read of it is kept until it does).
window.MarginLines = {
  create(gen) {
    const { asCode } = globalThis.MarginMd;
    const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
    const CODE_SEL = "pre, [data-code-block]"; // (ChatGPT's newest pages: an editor in a box)
    const LINE_SEL = `p, li, h1, h2, h3, h4, h5, h6, ${CODE_SEL}, blockquote, .katex-display, tr`;
    const ATOMIC_SEL = `${CODE_SEL}, .katex-display, tr, blockquote`;
    // blocks of text (never a whole chat turn), and what makes a part of the page an answer
    const BLOCK_SEL = `${LINE_SEL}, ol, ul, table, thead, tbody`;
    const PROSE_SEL = `p, ${CODE_SEL}, ol, ul, blockquote, table, h1, h2, h3, h4, h5, h6, .katex`;

    // Math on the page -> its TeX, exactly once: $…$ inline, $$…$$ display. KaTeX keeps the
    // TeX in a MathML annotation beside an aria-hidden HTML copy, and Gemini also in
    // data-math. A formula with no TeX kept keeps only its visible copy (never both, so no
    // "x2x2"); one the site couldn't render (.katex-error) is its own TeX already.
    const MATH_SEL = "[data-math], .katex-display, .katex, .katex-error";
    const texDelim = (t, display) => ((t = String(t || "").trim()) ? (display ? ` $$${t}$$ ` : `$${t}$`) : "");
    function mathToTex(root) {
      for (const k of root.querySelectorAll(MATH_SEL)) {
        if (!root.contains(k)) continue; // inside a formula already replaced
        let t;
        if (k.hasAttribute("data-math")) t = texDelim(k.getAttribute("data-math"), k.matches(".math-block, div"));
        else if (k.matches(".katex-error")) t = texDelim(k.textContent, !!k.closest(".katex-display"));
        else {
          const a = k.querySelector('annotation[encoding="application/x-tex"]');
          const vis = k.querySelector(".katex-html");
          t = a ? texDelim(a.textContent, k.matches(".katex-display") || !!k.closest(".katex-display")) : ` ${(vis || k).textContent} `;
        }
        k.replaceWith(document.createTextNode(t));
      }
    }
    // A main point with points under it, a step with code under it: a line too. What it says, and where it is,
    // is without what's under it. (A formula in the middle of its sentence belongs to it.)
    const UNDER_SEL = `ol, ul, table, p, li, h1, h2, h3, h4, h5, h6, blockquote, ${CODE_SEL}`;
    const NOT_SAID = 'button, [role="button"], svg, style, script';
    const holds = (el) => !el.matches(ATOMIC_SEL) && !!el.querySelector(UNDER_SEL);
    const ownWords = (el, skip) => document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => (n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : n.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP));
    const SAYS = /[\p{L}\p{N}]/u;
    function saysMore(el) {
      const w = ownWords(el, `${UNDER_SEL}, ${NOT_SAID}, .katex-display`);
      for (let n = w.nextNode(); n; n = w.nextNode()) if (SAYS.test(n.data)) return true;
      return false;
    }
    const ownSeen = new WeakMap(); // a line -> { gen, r }
    function ownRange(el) {
      const c = ownSeen.get(el);
      if (c && c.gen === gen()) return c.r;
      let r = null;
      if (holds(el)) {
        const under = [...el.querySelectorAll(UNDER_SEL)];
        const w = ownWords(el, `${UNDER_SEL}, ${NOT_SAID}`);
        let last = null;
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          if (last && under.some((u) => last.compareDocumentPosition(u) & 4 && u.compareDocumentPosition(n) & 4)) break; // (what's after it again isn't beside it)
          if (!SAYS.test(n.data) && !r) continue;
          if (!r) (r = document.createRange()).setStart(n, 0);
          r.setEnd(n, n.data.length);
          last = n;
        }
      }
      ownSeen.set(el, { gen: gen(), r });
      return r;
    }

    // A line break, or a list in a table's cell, stands between two words: they're never glued together.
    const BREAK_SEL = "br, li, p, div";
    function spaced(root) {
      for (const b of root.querySelectorAll(BREAK_SEL)) b.after(" ");
      return root;
    }
    function lineText(el) {
      const wrap = el.parentElement && el.parentElement.closest("[data-math]");
      if (wrap) return norm(`$$${wrap.getAttribute("data-math")}$$`);
      const row = el.tagName === "TR";
      const under = holds(el) && saysMore(el);
      if (!row && !under && !el.querySelector(`${MATH_SEL}, ${BREAK_SEL}`)) return norm(el.textContent); // plain text: no copy needed
      const clone = el.cloneNode(true);
      if (under) for (const u of clone.querySelectorAll(`${UNDER_SEL}, ${NOT_SAID}`)) u.replaceWith(" ");
      mathToTex(clone);
      spaced(clone);
      // a table row reads "cell | cell", not the cells run together
      return row ? [...clone.children].map((c) => norm(c.textContent)).join(" | ") : norm(clone.textContent);
    }

    // The site's own bits inside a sentence: a source's little pill ("Wikipedia +2"), words for screen readers.
    // They aren't part of what the line says. (A note still finds its line by all that's in it: lineText.)
    const LABEL_SEL = ".sr-only, sup:has(> [data-footnote-ref]), [data-footnote-ref], [data-footnote-backref], .visually-hidden, .cdk-visually-hidden, sup[data-turn-source-index], source-footnote, sources-carousel-inline, [data-testid*='citation' i], [class*='citation' i], [class*='source-chip' i]";
    function unlabel(root) {
      for (const b of root.querySelectorAll(LABEL_SEL)) {
        const [was, next] = [b.previousSibling, b.nextSibling];
        if (was && was.nodeType === 3 && /^($|[\s.,;:!?)])/.test(next ? next.textContent : "")) was.data = was.data.trimEnd();
        b.remove();
      }
      return root;
    }
    const lineSaid = (el) => (el.querySelector(LABEL_SEL) && lineText(unlabel(el.cloneNode(true)))) || lineText(el);

    // ---------- code ----------
    // On the page a code block is one element. What you read, and double-click, is one line of it.
    // What the site puts around the code (its language, Copy) isn't part of it.
    const NOT_CODE = "button, [role=button], svg, style, script, [data-margin-spacer]";
    const CODE_IN = "code, .cm-content"; // the code itself, in its block
    const codeSeen = new Map(); // a code block -> { bits, text, rows, box, views }, until something in it changes (codeChanged)
    function codeOf(pre) {
      const was = codeSeen.get(pre);
      if (was) return was;
      const bits = []; // { n: a piece of text, len, at: where it starts in the code, raw: …and in all the block says }
      let text = "";
      let raw = 0;
      // (each word is an element, thousands in a long script: how one is shown is asked once per tag, class and style)
      const kinds = new Map();
      const under = (map, k) => map.get(k) || (map.set(k, new Map()), map.get(k));
      const kindOf = (el) => {
        const same = under(under(kinds, el.tagName), el.className);
        const style = el.getAttribute("style");
        // (code that has left the page: by what it is)
        if (!same.has(style)) same.set(style, el.isConnected ? getComputedStyle(el).display : /^(DIV|P|LI|TR|PRE)$/.test(el.tagName) ? "block" : "inline");
        return same.get(style);
      };
      const newLine = () => void (text && !text.endsWith("\n") && (text += "\n"));
      const named = !!pre.querySelector(CODE_IN);
      const read = (el, on) => {
        for (let c = el.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3) {
            if (on && c.length) bits.push({ n: c, len: c.length, at: text.length, raw }), (text += c.data);
            else if (c.data.includes("\n")) newLine(); // (between two <code>s, each a line)
            raw += c.length;
          } else if (c.nodeType !== 1) continue;
          else if (c.tagName === "BR") on && (text += "\n");
          else {
            const inside = on || c.matches(CODE_IN);
            const kind = c.matches(NOT_CODE) ? "none" : inside ? kindOf(c) : "";
            if (kind === "none") {
              raw += c.textContent.length;
              continue;
            }
            const own = inside && !/^(inline|contents|ruby)/.test(kind); // a line of its own
            if (own) newLine();
            read(c, inside);
            if (own) newLine();
          }
        }
      };
      read(pre, !named);
      const rows = []; // the lines that say something: { no: 1, 2, …, from, to: the whole line, a, b: without the space around it }
      let from = 0;
      text.split("\n").forEach((l, i) => {
        const a = l.search(/[^\s\u200b]/);
        if (a >= 0) rows.push({ no: i + 1, from, to: from + l.length, a: from + a, b: from + l.trimEnd().length });
        from += l.length + 1;
      });
      // what holds all of it, and the boxes it scrolls in (what sticks out of them isn't on the screen)
      let box = bits.length ? bits[0].n.parentElement : pre;
      while (box !== pre && !box.contains(bits.at(-1).n)) box = box.parentElement;
      const views = [pre];
      for (let el = box; el && el !== pre && el !== document.body; el = el.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowX)) views.push(el);
      const outer = pre.parentElement;
      if (outer && /auto|scroll|hidden|clip/.test(getComputedStyle(outer).overflowX)) views.push(outer);
      const code = { bits, text, rows, box, views };
      if (codeSeen.size > 60) codeSeen.clear(); // (each is quick to read again)
      codeSeen.set(pre, code);
      return code;
    }
    // The first piece of its text that ends after character a, and the last one that starts before b
    function ends(code, a, b) {
      const seek = (past) => {
        let lo = 0;
        let hi = code.bits.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (past(code.bits[mid])) hi = mid;
          else lo = mid + 1;
        }
        return lo;
      };
      return [code.bits[seek((x) => x.at + x.len > a)], code.bits[seek((x) => x.at >= b) - 1]];
    }
    // Characters a to b of the code, as a stretch of the page
    function stretch(code, a, b, r = document.createRange()) {
      const [first, last] = ends(code, a, b);
      r.setStart(first.n, Math.max(0, a - first.at));
      r.setEnd(last.n, Math.min(last.len, b - last.at));
      return r;
    }
    // …and where they are in all the block says
    const rawOf = (code, a, b) => {
      const [first, last] = ends(code, a, b);
      return { s: first.raw + Math.max(0, a - first.at), e: last.raw + Math.min(last.len, b - last.at) };
    };
    // What you see of a code block: a long line goes on under its edge
    function viewOf(pre) {
      let { left, right, top, bottom } = pre.getBoundingClientRect();
      for (const v of codeOf(pre).views) {
        const r = v.getBoundingClientRect();
        (left = Math.max(left, r.left)), (right = Math.min(right, r.right)), (top = Math.max(top, r.top)), (bottom = Math.min(bottom, r.bottom));
      }
      return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
    }
    const ruler = document.createRange(); // (one for all measuring: the page keeps every range it's given up to date)
    const rowRect = (code, row) => stretch(code, row.a, row.b, ruler).getBoundingClientRect();
    // The line of code at this height, or null: an empty one, or above or below the code
    function rowAt(pre, y) {
      const code = codeOf(pre);
      const first = code.rows[0];
      if (!first) return null;
      const near = Math.min(6, rowRect(code, first).height * 0.3); // (half the space between two lines)
      let lo = 0;
      let hi = code.rows.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (rowRect(code, code.rows[mid]).top - near <= y) lo = mid;
        else hi = mid - 1;
      }
      const r = rowRect(code, code.rows[lo]);
      return r.height && y >= r.top - near && y <= r.bottom + near ? code.rows[lo] : null;
    }
    // The language, where the site only writes it over the code
    function langOver(pre, box) {
      const tw = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t && !box.contains(t); t = tw.nextNode()) {
        const w = norm(t.data);
        if (w && !t.parentElement.closest(NOT_CODE)) return /^[\w+#.-]{1,20}$/.test(w) ? w.toLowerCase() : "";
      }
      return "";
    }
    // A code block for the AI, with its lines as they are
    function codeText(pre) {
      const box = pre.querySelector(CODE_IN) || pre;
      const lang = (/(?:^|\s)lang(?:uage)?-([\w+#.-]+)/.exec(box.getAttribute("class") || "") || [])[1] || (box.matches(".cm-content") ? langOver(pre, box) : "");
      const s = asCode(`${codeOf(pre).text.replace(/^\n+|\s+$/g, "")}\n`).replace(/\n\n(`+)$/, "\n$1");
      return lang ? s.replace(/^`+/, (t) => t + lang) : s;
    }

    // loose form of a line, to find a note's line again when lineText's format changed
    const looseLine = (t) => String(t || "").replace(/[\s|$]/g, "");

    const linesCache = new WeakMap();
    // Selected text, with math turned back into TeX instead of KaTeX's jumbled letters.
    // A selection that starts or ends inside a formula takes the whole formula.
    function selectionText(sel) {
      try {
        const r = sel.getRangeAt(0).cloneRange();
        const whole = (n) => {
          let m = (n && (n.nodeType === 1 ? n : n.parentElement)) || null;
          m = m && m.closest(MATH_SEL);
          while (m && m.parentElement && m.parentElement.closest(MATH_SEL)) m = m.parentElement.closest(MATH_SEL);
          return m;
        };
        const a = whole(r.startContainer);
        const b = whole(r.endContainer);
        if (a && a === b) {
          // a few symbols inside one formula: those symbols, with the formula they're in for context
          const part = document.createElement("div");
          part.appendChild(r.cloneContents());
          part.querySelectorAll(".katex-mathml, annotation").forEach((x) => x.remove());
          const picked = norm(part.textContent);
          const f = document.createElement("div");
          f.appendChild(a.cloneNode(true));
          mathToTex(f);
          const formula = norm(f.textContent);
          if (picked && formula && picked !== formula && norm(r.toString()) !== norm(a.textContent)) return `“${picked}” in ${formula}`;
        }
        if (a) r.setStartBefore(a);
        if (b) r.setEndAfter(b);
        const div = document.createElement("div");
        div.appendChild(r.cloneContents());
        const all = norm(div.textContent);
        unlabel(div);
        if (all && !norm(div.textContent)) return all; // (just the label: then you mean that)
        mathToTex(div);
        // blocks and table cells keep a space between them ("end.Next" -> "end. Next")
        div.querySelectorAll("p, li, div, h1, h2, h3, h4, h5, h6, td, th, tr, br, pre, blockquote").forEach((e) => (e.before(" "), e.after(" ")));
        const t = norm(div.textContent);
        if (t) return t;
      } catch {}
      return norm(sel.toString());
    }

    // What you selected of an answer. Code stays code: its lines as they are, but no further in than they need to be.
    function pickedText(sel, hit) {
      const r = sel.getRangeAt(0);
      if (isCode(hit) && hit.el.contains(r.endContainer)) {
        const code = codeOf(hit.el);
        const at = (n, i) => {
          ruler.setStart(hit.el, 0);
          ruler.setEnd(n, i);
          const raw = ruler.toString().length;
          const bit = code.bits.findLast((b) => b.raw <= raw) || code.bits[0];
          return bit ? bit.at + Math.max(0, Math.min(bit.len, raw - bit.raw)) : 0;
        };
        let a = at(r.startContainer, r.startOffset);
        const b = at(r.endContainer, r.endOffset);
        const line = code.text.lastIndexOf("\n", a - 1) + 1;
        if (!code.text.slice(line, a).trim()) a = line; // (from the first word of a line: that line's own indent counts)
        const lines = code.text.slice(a, b).split("\n");
        while (lines.length && !lines[0].trim()) lines.shift();
        while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
        const said = lines.map((l) => l.slice(indent).trimEnd()).join("\n");
        if (said) return asCode(said.length > 1500 ? `${said.slice(0, 1500)}…` : said);
      }
      return selectionText(sel).slice(0, 600);
    }
    // The exact part of a line you selected, as character offsets in the line (kept with the
    // note), so the note marks those words and not the whole line. null = the whole line.
    function partOf(lineEl, range) {
      try {
        if (!lineEl.contains(range.startContainer) || !lineEl.contains(range.endContainer)) return null;
        const raw = range.toString();
        if (!norm(raw) || norm(raw) === norm(lineEl.textContent)) return null;
        const pre = document.createRange();
        pre.setStart(lineEl, 0);
        pre.setEnd(range.startContainer, range.startOffset);
        const s = pre.toString().length;
        return { s, e: s + raw.length, raw: raw.slice(0, 600) };
      } catch {
        return null;
      }
    }
    // Where those words are in the line now, as a range. The line may have changed a little (a code
    // block's "Copy" says "Copied!" for a moment): then they're looked for again. null: it says
    // something else now, and all of it is marked instead.
    const partSeen = new WeakMap(); // a part -> { el, r }
    // A selection over more lines: what of the first one is in it, and the ones after it.
    // more: [{ d: how many lines further, t: how that line starts, part: the bit of it (none: all of it) }]
    function overLines(first, lines, range) {
      const from = lines.indexOf(first);
      if (from < 0 || first.contains(range.endContainer) && !hasUnder(first)) return { part: partOf(first, range), more: null };
      const bitOf = (l) => {
        const r = document.createRange();
        const own = ownRange(l);
        if (own) (r.setStart(own.startContainer, own.startOffset), r.setEnd(own.endContainer, own.endOffset));
        else r.selectNodeContents(l);
        if (r.compareBoundaryPoints(Range.START_TO_START, range) < 0) r.setStart(range.startContainer, range.startOffset);
        if (r.compareBoundaryPoints(Range.END_TO_END, range) > 0) r.setEnd(range.endContainer, range.endOffset);
        const said = norm(r.toString());
        const all = own ? norm(own.toString()) : norm(l.textContent);
        return said && { part: said === all ? null : partOf(l, r) };
      };
      try {
        const more = [];
        for (let d = 1; d <= 12 && from + d < lines.length; d++) {
          const l = lines[from + d];
          if (!range.intersectsNode(l)) break;
          if (l.matches(".katex-display") && first.contains(l)) continue; // (in the middle of its sentence)
          const bit = bitOf(l);
          if (bit) more.push({ d, t: lineText(l).slice(0, 40), ...(bit.part ? { part: bit.part } : {}) });
        }
        const bit = more.length && bitOf(first);
        return more.length ? { part: bit ? bit.part : null, more } : { part: partOf(first, range), more: null };
      } catch {
        return { part: partOf(first, range), more: null };
      }
    }
    // …and those lines now: [{ el, part }] (one that says something else by now is left out)
    function moreLines(first, lines, more) {
      const from = lines.indexOf(first);
      if (from < 0 || !Array.isArray(more)) return [];
      return more.flatMap((m) => {
        const el = m && lines[from + m.d];
        return el && lineText(el).startsWith(m.t) ? [{ el, part: m.part || null }] : [];
      });
    }
    function partRange(lineEl, part) {
      if (!lineEl) return null;
      if (!part) return ownRange(lineEl);
      const same = (r) => r.startContainer.isConnected && r.toString().slice(0, 600) === part.raw;
      const was = partSeen.get(part);
      if (was && was.el === lineEl && same(was.r)) return was.r;
      partSeen.delete(part);
      try {
        const all = lineEl.textContent;
        let s = part.s;
        if (!all.startsWith(part.raw, s)) {
          s = -1;
          for (let i = all.indexOf(part.raw); i >= 0; i = all.indexOf(part.raw, i + 1)) if (s < 0 || Math.abs(i - part.s) < Math.abs(s - part.s)) s = i;
        }
        const e = s + part.e - part.s;
        if (s >= 0 && e <= all.length) {
          const r = document.createRange();
          const w = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
          let from = 0;
          let started = false;
          for (let n = w.nextNode(); n; n = w.nextNode()) {
            const len = n.data.length;
            if (!started && s < from + len) r.setStart(n, s - from), (started = true);
            if (started && e <= from + len) {
              r.setEnd(n, e - from);
              if (!same(r)) return null;
              partSeen.set(part, { el: lineEl, r });
              return r;
            }
            from += len;
          }
        }
      } catch {}
      return null;
    }
    // What you see of a line in a box that scrolls sideways (a long formula, a wide table): it goes on
    // under the box's edges. Null where nothing scrolls.
    const slides = new WeakMap(); // line -> the boxes around it that could
    function seenOf(el) {
      let boxes = slides.get(el);
      if (!boxes || !boxes.every((b) => b.contains(el))) {
        boxes = [];
        for (let p = el, i = 0; p && p !== document.body && i < 5; p = p.parentElement, i++) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) boxes.push(p);
        slides.set(el, boxes);
      }
      boxes = boxes.filter((b) => b.scrollWidth > b.clientWidth + 1);
      if (!boxes.length) return null;
      const r = el.getBoundingClientRect();
      let left = r.left - el.scrollLeft;
      let right = Math.max(r.right, left + el.scrollWidth); // (a formula can be wider than the box it's in)
      for (const b of boxes.map((b) => b.getBoundingClientRect())) (left = Math.min(Math.max(left, b.left), b.right)), (right = Math.max(Math.min(right, b.right), b.left));
      return new DOMRect(left, r.top, Math.max(0, right - left), r.height);
    }
    // Where a note's line is on the screen: of a long paragraph or a code block, the words it's about
    function boxOf(el, part) {
      const r = (!el.matches(CODE_SEL) && seenOf(el)) || el.getBoundingClientRect();
      const range = partRange(el, part) || partRange(el);
      const q = range && range.getBoundingClientRect();
      if (!q || !q.height) return r;
      const top = Math.min(Math.max(r.top, q.top), r.bottom);
      return new DOMRect(r.left, top, r.width, Math.max(0, Math.min(r.bottom, q.bottom) - top));
    }

    function linesOf(msg) {
      const c = linesCache.get(msg);
      if (c && c.gen === gen()) return c.lines;
      const lines = computeLines(msg);
      linesCache.set(msg, { gen: gen(), lines });
      return lines;
    }
    function computeLines(msg) {
      try {
        return computeLines0(msg);
      } catch {
        return []; // markup Margin can't read: no ✎ on this answer, never an error
      }
    }
    const holders = new WeakSet(); // lines with other lines in them
    const hasUnder = (el) => holders.has(el);
    function computeLines0(msg) {
      const all = [...msg.querySelectorAll(LINE_SEL)];
      return all.filter((el) => {
        if (el.parentElement && el.parentElement.closest(ATOMIC_SEL) && msg.contains(el.parentElement.closest(ATOMIC_SEL))) return false;
        if (el.matches(ATOMIC_SEL)) return true;
        // leaf-ish: skip containers that only hold other line blocks (e.g. <li><p>..</p></li>)
        holders.delete(el);
        if (!el.querySelector(LINE_SEL)) return true;
        return saysMore(el) && !!holders.add(el);
      }).filter((el) => norm(el.textContent).length > 0);
    }
    // The page changed: code that did is read again (code it was put back with, too)
    function codeChanged(records) {
      if (records.length > 200) codeSeen.clear();
      else for (const pre of codeSeen.keys()) if (!pre.isConnected || records.some((r) => pre.contains(r.target) || [...r.addedNodes].some((n) => n.contains(pre)))) codeSeen.delete(pre);
    }
    const isCode = (hit) => !!hit && hit.el.matches(CODE_SEL);
    // Is this part on that line of the code?
    const onRow = (el, row, part) => {
      const r = partRange(el, part);
      const own = r && stretch(codeOf(el), row.a, row.b, ruler);
      return !!r && r.compareBoundaryPoints(Range.START_TO_END, own) > 0 && r.compareBoundaryPoints(Range.END_TO_START, own) < 0;
    };

    return {
      CODE_SEL, LINE_SEL, ATOMIC_SEL, BLOCK_SEL, PROSE_SEL, NOT_CODE, linesOf, hasUnder, lineText, lineSaid, looseLine,
      isCode, codeOf, codeText, codeChanged, rowAt, rowRect, onRow, viewOf, rawOf, partOf, partRange, overLines, moreLines,
      boxOf, seenOf, pickedText,
      selectionText, mathToTex, // (for the checks)
    };
  },
};
