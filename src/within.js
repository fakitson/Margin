// A line inside a note: double-click it, and it sits above that note's own field. Enter explains it, or
// you type your question. The answer comes in the same note, under that line. (Never a note on a note.)
// The same in chats (content.js), on websites and in PDFs (page.js).
globalThis.MarginWithin = (() => {
  const { esc, dir, asCode, composing } = globalThis.MarginMd;
  const { sentenceEnds } = globalThis.MarginWords;
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const BLOCK = "tr, pre, .katex-display, .display[data-tex], p, li, h1, h2, h3, h4, h5, h6, blockquote";
  const SAYS = /[\p{L}\p{N}]/u;

  // What a block says, bit by bit: { n: a piece of text or a formula, at, s: its characters, code }, without
  // the blocks in it (the points under a point are lines of their own)
  function bitsOf(block) {
    const bits = [];
    let at = 0;
    const put = (n, s, code) => (bits.push({ n, s, at, code }), (at += s.length));
    (function read(el, code) {
      for (const c of el.childNodes) {
        if (c.nodeType === 3) put(c, block.matches("pre") ? c.data : c.data.replace(/\s/g, " "), code);
        else if (c.nodeType !== 1 || c.matches("button, svg")) continue;
        else if (c.tagName === "BR") put(null, "\n");
        else if (c.matches(`${BLOCK}, ul, ol, table`)) put(null, "\n");
        else if (c.hasAttribute("data-tex")) put(c, "\uFFFC");
        else read(c, code || c.matches("code"));
      }
    })(block, false);
    return bits;
  }
  const texOf = (el) => `$${el.getAttribute("data-tex")}$`;
  // Characters a to b of it: what they say (formulas as TeX), and where they are
  function piece(bits, a, b) {
    const own = bits.filter((x) => x.n && x.at < b && x.at + x.s.length > a);
    if (!own.length) return null;
    const cut = (x) => x.s.slice(Math.max(0, a - x.at), b - x.at);
    const says = own.map((x) => (x.n.nodeType === 1 ? texOf(x.n) : x.code && norm(cut(x)) ? asCode(cut(x)) : cut(x))).join("");
    const range = document.createRange();
    const [from, to] = [own[0], own.at(-1)];
    if (from.n.nodeType === 3) range.setStart(from.n, Math.max(0, a - from.at));
    else range.setStartBefore(from.n);
    if (to.n.nodeType === 3) range.setEnd(to.n, Math.min(to.s.length, b - to.at));
    else range.setEndAfter(to.n);
    return { on: norm(says), range };
  }
  // The line at this point of an answer: a sentence, a point of a list, a formula, a row of a table, a line of code
  function lineAt({ target, clientX: x, clientY: y }) {
    const answer = target.closest(".turns > .a");
    const block = answer && target.closest(BLOCK);
    if (!block || !answer.contains(block)) return null;
    const whole = document.createRange();
    whole.selectNodeContents(block);
    if (block.hasAttribute("data-tex")) return { on: `$${texOf(block)}$`, range: whole };
    if (block.matches("tr")) return { on: [...block.cells].map((c) => piece(bitsOf(c), 0, Infinity)?.on || "").join(" | "), range: whole };
    const bits = bitsOf(block);
    const text = bits.map((b) => b.s).join("");
    for (let from = 0, to; from < text.length; from = to + 1) {
      to = text.indexOf("\n", from);
      if (to < 0) to = text.length;
      const ends = block.matches("pre") ? [to - from] : sentenceEnds(text.slice(from, to));
      for (let i = 0; i < ends.length; i++) {
        let [a, b] = [from + (i ? ends[i - 1] : 0), from + ends[i]];
        while (a < b && /\s/.test(text[a])) a++;
        while (b > a && /\s/.test(text[b - 1])) b--;
        const got = a < b && piece(bits, a, b);
        if (!got || ![...got.range.getClientRects()].some((r) => x > r.left - 6 && x < r.right + 6 && y > r.top - 4 && y < r.bottom + 4)) continue;
        return block.matches("pre") ? { ...got, on: asCode(text.slice(a, b)) } : got;
      }
    }
    return null;
  }

  // may(note): can a line of it be asked about now? draw(note): draws it, with the cursor in its field
  function create({ hear, leaving, may, draw }) {
    const lines = new Map(); // note id -> { on, range, picked }
    const cards = new Map(); // note id -> { card, note() }
    const lit = typeof Highlight === "function" && CSS.highlights ? new Highlight() : null;
    if (lit) {
      CSS.highlights.set("margin-within", lit);
      // (turned off, or a newer Margin took over: that one has its own by now)
      leaving.signal.addEventListener("abort", () => CSS.highlights.get("margin-within") === lit && CSS.highlights.delete("margin-within"));
    }
    const light = () => {
      if (!lit) return;
      if (CSS.highlights.get("margin-within") !== lit) CSS.highlights.set("margin-within", lit); // (a site may clear them all)
      lit.clear();
      for (const { range } of lines.values()) if (range) lit.add(range);
    };
    const typedIn = (card) => norm(card.querySelector(".foot textarea")?.value);
    function take(note) {
      const was = lines.get(note.id);
      lines.delete(note.id);
      light();
      return was && was.on;
    }
    const drop = (id, focus) => {
      const { note } = cards.get(id) || {};
      if (!lines.delete(id)) return;
      light();
      if (note && note()) draw(note(), focus);
    };
    // Esc takes the line away, before it closes anything else
    hear(window, "keydown", (e) => {
      if (e.key !== "Escape" || composing(e)) return;
      const nowhere = e.composedPath()[0] === document.body; // (the cursor isn't anywhere)
      const [id] = [...lines.keys()].filter((id) => cards.get(id) && (nowhere || e.composedPath().includes(cards.get(id).card) || cards.get(id).card.matches(".big")));
      if (!id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      drop(id, true);
    }, true); // prettier-ignore
    // You go on with something else, and had typed nothing: it was just a look
    hear(window, "click", (e) => {
      for (const id of [...lines.keys()]) {
        const { card } = cards.get(id) || {};
        if (card && !e.composedPath().includes(card) && !typedIn(card)) setTimeout(drop, 0, id);
      }
    }, true); // prettier-ignore
    return {
      has: (note) => lines.has(note.id),
      of: (id) => lines.get(id)?.on || "",
      put: (id, on) => void (on && typeof on === "string" && lines.set(id, { on })),
      take,
      html: (note) => {
        const { on } = lines.get(note.id) || {};
        return on ? `<div class="asks-on">${globalThis.MarginMd.aboutHtml(on)}<button data-within="off" title="Not about this line (Esc)" aria-label="Not about this line">✕</button></div>` : "";
      },
      watch(id, card, note) {
        cards.set(id, { card, note });
        card.addEventListener("dblclick", (e) => {
          const n = note();
          if (!n || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.target.closest("a, button, .quiz, .skel") || !may(n)) return;
          const line = lineAt(e);
          if (!line || !SAYS.test(line.on)) return;
          const root = card.getRootNode();
          const sel = root.getSelection ? root.getSelection() : getSelection();
          line.picked = norm(String(sel));
          sel.removeAllRanges();
          if (line.on.length > 600) line.on = `${line.on.slice(0, 600)}…`;
          lines.set(id, line);
          light();
          draw(n, true);
        });
        card.addEventListener("click", (e) => {
          if (e.target.closest('[data-within="off"]')) drop(id, true);
          if (e.detail !== 3 || e.target.closest(".foot, .head")) return;
          // A third click selects the paragraph: you're copying. (All of it: the browser stops at a formula)
          if (!typedIn(card)) drop(id);
          const block = e.target.closest(".turns > .a") && e.target.closest(BLOCK);
          const root = card.getRootNode();
          if (block) (root.getSelection ? root.getSelection() : getSelection()).selectAllChildren(block);
        });
        // Ctrl+C still copies the word you double-clicked
        card.addEventListener("copy", (e) => {
          const { picked } = lines.get(id) || {};
          if (!picked || !e.target.matches(".foot textarea") || e.target.value) return;
          e.clipboardData.setData("text/plain", picked);
          e.preventDefault();
          drop(id);
        });
      },
      leave: (id) => void cards.delete(id),
    };
  }
  return { create, lineAt };
})();
