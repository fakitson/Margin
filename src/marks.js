// What Margin draws over a chat: the noted text, tinted in the note's colour, and the line that leads
// from it to its note. All of it is SVG text: the layout (content.js) puts it into wires.
window.MarginMarks = {
  create({ wires, sameLine, R, UNSORTED, OK_COLOR, CODE_SEL, ATOMIC_SEL, partRange, viewOf, seenOf, onRow }) {
    // What Margin draws on the page: the noted text, highlighted and underlined in
    // the note's colour, and wires from the line to its note. Wires stay in the
    // margins where they can, so they don't cross text.
    const wash = (r, el) => {
      const out = el && el.matches(CODE_SEL) ? 0 : 8; // (a line of code stays inside its block)
      return { x: r.left - out, y: r.top - 3, w: r.width + 2 * out, h: r.height + 6 };
    };
    // A line with a note is marked the way Apple Books or Notes mark a passage: an airy
    // tint behind exactly the noted text (the words you drag-selected, or the whole line
    // on a double-click) that deepens softly towards a fine hairline at its foot, in
    // Claude orange (or the note's colour when colour-coding sorts it). One band per
    // visual line, rounded and padded a touch, so it hugs the words. How strong each part
    // is lives in the stylesheet (.mk), so the note you're on and the line under your
    // mouse can glow a little brighter, with a short fade.
    const MARK_ORANGE = { light: "#d97757", dark: "#f0a07e" };
    // on a dark page a deep colour reads muddy as a faint tint: lift it towards white
    const liftCache = new Map();
    function lift(hex) {
      let v = liftCache.get(hex);
      if (!v) {
        const n = parseInt(hex.slice(1), 16);
        const ch = (c) => Math.round(c + (255 - c) * 0.36).toString(16).padStart(2, "0");
        v = OK_COLOR.test(hex) ? `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}` : hex;
        liftCache.set(hex, v);
      }
      return v;
    }
    // one soft vertical gradient per colour, shared by every band in it
    const markGrad = (c) => `<linearGradient id="mk${c.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".42"/><stop offset=".72" stop-color="${c}" stop-opacity=".8"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
    const BAND_PAD = 2; // how much higher a band is than its words
    function textBands(el, range) {
      const code = el.matches(CODE_SEL);
      const cut = !code && seenOf(el); // (a long formula: only as far as you see it)
      const box = code ? viewOf(el) : cut || el.getBoundingClientRect();
      const bands = [];
      // the boxes of the text itself (an element's box can be far wider than its words:
      // a centred formula sits in a full-width block)
      const rects = [];
      if (code) for (const { left, right, top, bottom } of range.getClientRects()) rects.push(new DOMRect(Math.max(left, box.left), top, Math.max(0, Math.min(right, box.right) - Math.max(left, box.left)), bottom - top));
      const w = document.createTreeWalker(code ? document.createTextNode("") : el, NodeFilter.SHOW_TEXT);
      const sub = document.createRange();
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.data.trim() || !range.intersectsNode(n) || (n.parentElement && n.parentElement.closest(".katex-mathml"))) continue;
        sub.selectNodeContents(n);
        if (n === range.startContainer) sub.setStart(n, range.startOffset);
        if (n === range.endContainer) sub.setEnd(n, range.endOffset);
        for (const r of sub.getClientRects()) rects.push(cut ? new DOMRect(Math.max(r.left, cut.left), r.top, Math.max(0, Math.min(r.right, cut.right) - Math.max(r.left, cut.left)), r.height) : r);
      }
      for (const r of rects) {
        // skip specks (a formula's hidden MathML) and boxes outside the line
        if (r.width < 2 || r.height < 4 || r.bottom <= box.top || r.top >= box.bottom || r.right <= box.left || r.left >= box.right) continue;
        const b = bands.find((x) => r.top < x.bottom - 2 && r.bottom > x.top + 2);
        if (b) Object.assign(b, { left: Math.min(b.left, r.left), right: Math.max(b.right, r.right), top: Math.min(b.top, r.top), bottom: Math.max(b.bottom, r.bottom) });
        else bands.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
      // (a tall formula reaches a little into the row below it: its band ends where that one starts,
      // so its hairline doesn't run through the words there)
      bands.sort((a, b) => a.top - b.top);
      bands.forEach((b, i) => i && (bands[i - 1].bottom = Math.min(bands[i - 1].bottom, Math.max(bands[i - 1].top + 4, b.top - BAND_PAD))));
      return bands;
    }
    const markLeft = new WeakMap(); // where each line's mark starts, so a wire leaves from it
    let markEls = []; // { el, part }: what each mark drawn is on (in order), so hovering it can brighten it
    let markHover = null; // the noted line under the mouse
    const lit = ({ el, part }) => !!markHover && markHover.el === el && (!markHover.row || onRow(el, markHover.row, part));
    const markGrads = new Set(); // colours drawn this frame (each needs its gradient)
    function markFor(el, part, color, strong, dark) {
      markLeft.delete(el);
      if (color === UNSORTED) color = dark ? MARK_ORANGE.dark : MARK_ORANGE.light;
      else if (dark) color = lift(color);
      const cls = `mk${strong ? " on" : ""}${lit({ el, part }) ? " hv" : ""}`;
      markEls.push({ el, part });
      // a code block, table row or quote is a block: mark the block, not every row inside it
      if (!part && el.matches(ATOMIC_SEL) && !el.matches(".katex-display")) return markSvg((!el.matches(CODE_SEL) && seenOf(el)) || el.getBoundingClientRect(), color, cls);
      let range = partRange(el, part) || partRange(el);
      if (!range) {
        range = document.createRange();
        range.selectNodeContents(el);
      }
      let bands;
      try {
        bands = textBands(el, range);
      } catch {
        bands = [];
      }
      if (!bands.length && el.matches(CODE_SEL)) return `<g class="${cls}"></g>`; // (that line of the code is scrolled out of its box)
      if (!bands.length) return markSvg(el.getBoundingClientRect(), color, cls);
      markGrads.add(color);
      markLeft.set(el, Math.min(...bands.map((b) => b.left)) - 2);
      let out = `<g class="${cls}">`;
      for (const b of bands) {
        const x = b.left - 2, w = b.right - b.left + 4;
        const y = b.top - 0.5, hh = b.bottom - b.top + BAND_PAD;
        const rx = Math.min(4.5, hh / 4);
        out +=
          `<rect class="t" x="${R(x)}" y="${R(y)}" width="${R(w)}" height="${R(hh)}" rx="${R(rx)}" fill="url(#mk${color.slice(1)})"/>` +
          // a fine hairline along its foot, tucked inside the rounded ends
          `<rect class="u" x="${R(x + rx - 1)}" y="${R(y + hh - 1)}" width="${R(Math.max(0, w - 2 * rx + 2))}" height="1" rx=".5" fill="${color}"/>`;
      }
      return out + "</g>";
    }
    // a block (code, table row, quote): the same airy tint as a rounded box, with a hairline along its foot
    function markSvg(r, color, cls) {
      const { x, y, w, h: hh } = wash(r);
      const rad = Math.min(10, hh / 2);
      return (
        `<g class="${cls}"><rect class="b" x="${R(x)}" y="${R(y)}" width="${R(w)}" height="${R(hh)}" rx="${rad}" fill="${color}"/>` +
        `<rect class="u" x="${R(x + rad)}" y="${R(y + hh - 1)}" width="${R(Math.max(0, w - 2 * rad))}" height="1" rx=".5" fill="${color}"/></g>`
      );
    }
    // the mouse moved onto (or off) a noted line: brighten its mark, without redrawing anything
    function setMarkHover(hit) {
      if (hit === markHover || sameLine(hit, markHover)) return;
      markHover = hit;
      const gs = wires.querySelectorAll("g.mk");
      for (let i = 0; i < gs.length; i++) gs[i].classList.toggle("hv", !!markEls[i] && lit(markEls[i]));
    }
    const wire = (d, x1, y1, color, strong) => `<path class="w${strong ? " on" : ""}" d="${d}" stroke="${color}"/><circle cx="${R(x1)}" cy="${R(y1)}" r="2.5" fill="${color}"${strong ? "" : ' opacity=".6"'}/>`;
    // an S-curve sideways, from the edge of a line to a note beside it
    const curve = (x1, y1, x2, y2, color, strong) => {
      const far = Math.abs(x2 - x1);
      const dx = Math.min(far, Math.max(16, far / 2)) * (x2 >= x1 ? 1 : -1);
      return wire(`M${R(x1)},${R(y1)} C${R(x1 + dx)},${R(y1)} ${R(x2 - dx)},${R(y2)} ${R(x2)},${R(y2)}`, x1, y1, color, strong);
    };
    // straight down (or up) the margin, then across to the note, with a rounded corner
    const elbow = (x1, y1, x2, y2, color, strong, dot = true) => {
      const rr = Math.max(0, Math.min(8, Math.abs(y2 - y1) / 2, Math.abs(x2 - x1)));
      const sy = y2 >= y1 ? 1 : -1;
      const sx = x2 >= x1 ? 1 : -1;
      const d = x1 === x2 ? `M${R(x1)},${R(y1)} L${R(x2)},${R(y2)}` : `M${R(x1)},${R(y1)} L${R(x1)},${R(y2 - sy * rr)} Q${R(x1)},${R(y2)} ${R(x1 + sx * rr)},${R(y2)} L${R(x2)},${R(y2)}`;
      return dot ? wire(d, x1, y1, color, strong) : `<path class="w${strong ? " on" : ""}" d="${d}" stroke="${color}"/>`;
    };
    // A new frame: nothing is drawn yet
    const noMarks = () => (markGrads.clear(), (markEls = []));
    const defs = () => (markGrads.size ? `<defs>${[...markGrads].map(markGrad).join("")}</defs>` : "");
    // where a wire leaves from under a line
    const markStart = (el) => markLeft.get(el);
    return { noMarks, markFor, markStart, defs, wash, curve, elbow, setMarkHover };
  },
};
