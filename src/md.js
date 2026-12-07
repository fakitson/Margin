// A small Markdown renderer for answers, shared by the study sheet (sheet.js) and your notes page
// (notebook.js): paragraphs, lists, headings, bold/italic, code, and math ($…$, $$…$$, \(…\),
// \[…\]) typeset by KaTeX (load vendor/katex/katex.min.js first). Everything else is escaped.
// o.tex: formulas left as written ($…$), for rich text pasted into a document, which can't take
// typeset maths.
(() => {
  if (globalThis.MarginMd) return;
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function math(tex, display, o) {
    if (o && o.tex) return esc(display ? `$$${tex}$$` : `$${tex}$`);
    try {
      return katex.renderToString(tex, { displayMode: display, throwOnError: false });
    } catch {
      return esc(tex);
    }
  }
  function inline(text, o) {
    const keep = [];
    const stash = (html) => `\u0000${keep.push(html) - 1}\u0000`;
    let t = String(text)
      .replace(/`([^`]+)`/g, (_, c) => stash(`<code>${esc(c)}</code>`))
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => stash(math(m, true, o)))
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => stash(math(m, true, o)))
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => stash(math(m, false, o)))
      .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, a, m) => a + stash(math(m, false, o)));
    t = esc(t)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  }
  // o.levels: "#" and "##" headings as <h3> (sections), deeper ones as <h4> (else every one is <h4>)
  function md(src, o = {}) {
    const lines = String(src || "").replace(/\r/g, "").split("\n");
    const out = [];
    let para = [];
    let list = null; // { tag, items }
    const flush = () => {
      if (para.length) out.push(`<p>${inline(para.join(" "), o)}</p>`);
      para = [];
      if (list) out.push(`<${list.tag}>${list.items.map((x) => `<li>${inline(x, o)}</li>`).join("")}</${list.tag}>`);
      list = null;
    };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) {
        flush();
        const code = [];
        while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
        out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
        continue;
      }
      if (/^\s*\$\$\s*$/.test(l)) {
        flush();
        const m = [];
        while (++i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) m.push(lines[i]);
        out.push(math(m.join("\n"), true, o));
        continue;
      }
      const h = l.match(/^\s*(#{1,6})\s+(.*)$/);
      const ul = l.match(/^\s*[-*•]\s+(.*)$/);
      const ol = l.match(/^\s*\d+[.)]\s+(.*)$/);
      if (!l.trim()) flush();
      else if (h) {
        flush();
        const tag = o.levels && h[1].length <= 2 ? "h3" : "h4";
        out.push(`<${tag}>${inline(h[2], o)}</${tag}>`);
      } else if (ul || ol) {
        const tag = ul ? "ul" : "ol";
        if (para.length || (list && list.tag !== tag)) flush();
        if (!list) list = { tag, items: [] };
        list.items.push((ul || ol)[1]);
      } else if (list && /^\s{2,}/.test(l)) list.items[list.items.length - 1] += ` ${l.trim()}`;
      else {
        if (list) flush();
        para.push(l.trim());
      }
    }
    flush();
    return out.join("");
  }
  globalThis.MarginMd = { esc, math, inline, md };
})();
