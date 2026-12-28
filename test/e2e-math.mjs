// Math end to end: ChatGPT (and Gemini) answers full of formulas must come out right
// everywhere Margin shows or sends them. Run: node test/e2e-math.mjs
//  1. unit checks, in a plain page with KaTeX: renderMd on a table of tricky inputs, the
//     helper's HTML -> Markdown (toMd) on the real KaTeX DOM shapes (MathML + aria-hidden
//     HTML copies, html-only, katex-error, Gemini data-math, lists, tables), lineText,
//     selectionText on a selection that starts inside a formula, and the list preview plain().
//  2. the real thing on a mocked chatgpt.com: a math-heavy answer through the helper tab
//     (streamed), checked in the note, the quote, the notes list, Copy all and the context sent;
//     and an answer whose formulas the page typesets only a moment after it's complete, or never.
//  3. reopening a long math chat on a mocked claude.ai (test/mock-claude-long-math.html): notes
//     on \boxed display formulas, \dfrac lines and a table row come back beside their lines
//     after a reload, a slow load and leaving the chat and coming back; a lost note stays reachable.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import https from "node:https";
import { execFileSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const read = (f) => fs.readFileSync(path.join(ext, f), "utf8");
// the source between two markers (start included, end excluded)
const slice = (src, from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`marker not found: ${a < 0 ? from : to}`);
  return src.slice(a, b);
};
const content = read("src/content.js");
const helper = read("src/helper.js");
const UNIT_SRC = [
  read("src/lines.js"), // (the lines of an answer, as Margin reads them)
  "const { lineText, lineSaid, selectionText, mathToTex } = window.MarginLines.create(() => 0);",
  read("src/note.js"),
  "const { norm, trimTo } = globalThis.MarginNote.create();",
  slice(content, "  const esc = ", "  const h = "),
  slice(content, "  // ---------- answers (drawn by src/md.js", "  // ---------- state ----------"),
  'const SITE = { body: "div[data-response-body], .markdown, message-content" };', // toMd's stand-in for the site's answer bodies
  slice(helper, "    const TEX = ", "    // The answer's text: every body"),
  "return { renderMd, quoteHtml, lineText, lineSaid, selectionText, mathToTex, toMd, plain: MarginMd.plain };",
].join("\n");

// ---------------------------------------------------------------- 1. unit checks
{
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 2400 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;margin:16px"><div id="host"></div></body>');
  await page.addStyleTag({ path: path.join(ext, "vendor/katex/katex.min.css") });
  await page.addScriptTag({ path: path.join(ext, "vendor/katex/katex.min.js") });
  await page.addScriptTag({ path: path.join(ext, "vendor/katex/contrib/mhchem.min.js") });
  await page.addScriptTag({ path: path.join(ext, "src/md.js") });
  await page.evaluate((src) => (window.M = new Function(src)()), UNIT_SRC);

  // A short formula never breaks over two lines, wherever the line ends; a long one may.
  const broken = await page.evaluate(() => {
    const css = document.head.appendChild(document.createElement("style"));
    css.textContent = MarginMd.css;
    const box = document.getElementById("host").appendChild(document.createElement("div"));
    box.className = "a";
    const lines = (md, w) => {
      box.style.width = `${w}px`;
      box.innerHTML = M.renderMd(md);
      return new Set([...box.querySelectorAll(".base")].map((b) => Math.round(b.getBoundingClientRect().bottom / 12))).size;
    };
    const out = [];
    for (const t of ["C_1 = 0", "x < y", "a^2 + b^2 = c^2", "\\alpha \\to \\beta"]) for (let w = 150; w < 330; w += 5) if (lines(`The answer is in the wall, since $${t}$.`, w) > 1) out.push(`${t} at ${w}`);
    const long = lines("Since $a_1 + a_2 + a_3 + a_4 + a_5 + a_6 + a_7 + a_8 + a_9 = b_1 + b_2 + b_3 + b_4$.", 200);
    box.remove();
    css.remove();
    return { out, long };
  });
  ok(!broken.out.length && broken.long > 1, `a short formula stays on one line, a long one wraps ${broken.out.length ? JSON.stringify(broken).slice(0, 200) : ""}`);

  // renderMd: input -> { tex: the formulas KaTeX rendered (in order), text: what must read,
  // not: what must not appear in the visible text, html: what the HTML must contain, src: raw-TeX fallbacks }
  const CASES = [
    ["inline $", "Area is $\\pi r^2$ here.", { tex: ["\\pi r^2"], text: ["Area is", "here."] }],
    ["display $$", "Sum:\n$$\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}$$\ndone", { tex: ["\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}"], html: ["katex-display"] }],
    ["\\( \\) and \\[ \\]", "So \\(a_n = 0\\) and \\[b_n = \\frac{4}{n\\pi}\\]", { tex: ["a_n = 0", "b_n = \\frac{4}{n\\pi}"] }],
    ["currency stays money", "It costs $5 and $10 now.", { tex: [], text: ["It costs $5 and $10 now."] }],
    ["currency next to math", "Pay $5 and you get $x^2$ apples", { tex: ["x^2"], text: ["Pay $5 and you get"] }],
    ["price range", "between $5-$10 per unit, or $3.50", { tex: [], text: ["between $5-$10 per unit, or $3.50"] }],
    ["escaped dollars", "Tickets are \\$5 and \\$7, so $p = 12$.", { tex: ["p = 12"], text: ["Tickets are $5 and $7"], not: ["\\$"] }],
    ["underscores/asterisks inside math", "Let $a_i * b_i$ and $x_1 + x_2$ be *real*", { tex: ["a_i * b_i", "x_1 + x_2"], html: ["<em>real</em>"] }],
    ["math in bold", "**Result: $E = mc^2$**", { tex: ["E = mc^2"], html: ["<strong>"] }],
    ["math in list items", "- first $x^2$\n- second $\\sqrt{y}$\n- third", { tex: ["x^2", "\\sqrt{y}"], html: ["<ul><li>", "</li><li>"] }],
    ["display math inside a list item", "1. Start\n2. Then $$\\int_0^1 x\\,dx = \\tfrac12$$ follows", { tex: ["\\int_0^1 x\\,dx = \\tfrac12"], html: ["<ol><li>Start</li><li>Then <span class=\"katex-display\""] }],
    ["ordered list keeps its start", "3. three\n4. four", { html: ['<ol start="3">'] }],
    ["loose list stays one list", "1. a\n\n2. b\n\n3. c", { html: ["<ol><li>a</li><li>b</li><li>c</li></ol>"] }],
    ["math spanning lines", "where $a +\nb$ holds", { tex: ["a +\nb"] }],
    ["multi-line display", "$$\n\\begin{aligned}\nf(x) &= x^2 \\\\\n&= x \\cdot x\n\\end{aligned}\n$$", { tex: ["\\begin{aligned}\nf(x) &= x^2 \\\\\n&= x \\cdot x\n\\end{aligned}"] }],
    ["cases", "$$f(x)=\\begin{cases}1 & x>0\\\\0 & \\text{otherwise}\\end{cases}$$", { tex: ["f(x)=\\begin{cases}1 & x>0\\\\0 & \\text{otherwise}\\end{cases}"] }],
    ["matrix", "$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$", { tex: ["\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}"] }],
    ["bare environment", "\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}", { tex: ["\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}"] }],
    ["align (display-only env) inline", "$\\begin{align} a&=b \\end{align}$", { tex: ["\\begin{align} a&=b \\end{align}"] }],
    ["\\text, \\operatorname, \\boldsymbol, \\mathbb", "$\\operatorname{rank}(A) = \\boldsymbol{v} \\in \\mathbb{R}^n \\text{ if } n>0$", { tex: ["\\operatorname{rank}(A) = \\boldsymbol{v} \\in \\mathbb{R}^n \\text{ if } n>0"] }],
    ["unicode minus", "$x \u2212 1 = 0$", { tex: ["x \u2212 1 = 0"] }],
    ["\\label is dropped, not an error", "$$x = 1 \\label{eq:1}$$", { tex: ["x = 1 \\label{eq:1}"], src: 0 }],
    // (v0.19.1: a missing brace is repaired, so it's typeset instead of shown as source)
    ["broken TeX is repaired", "Bad $\\frac{1}{$ but then $y$", { tex: ["\\frac{1}{", "y"], src: 0 }],
    ["an environment that doesn't exist: what's in it", "Bad $\\begin{bogus} x+1 \\end{bogus}$ but then $y$", { tex: ["\\begin{bogus} x+1 \\end{bogus}", "y"], not: ["bogus"] }],
    ["cut off in the middle of a display formula", "Partial $$\\int_0^", { tex: ["\\int_0^"], not: ["$"] }],
    ["cut off right after its equals sign", "First $a$ then \\[ x = ", { tex: ["a", "x ="], not: ["["] }],
    ["two formulas side by side", "$a$ $b$ and $c$$d$", { tex: ["a", "b", "c", "d"] }],
    ["math inside table", "| n | $b_n$ |\n|---|---|\n| 1 | $\\frac{4}{\\pi}$ |\n| 2 | $0$ |", { tex: ["b_n", "\\frac{4}{\\pi}", "0"], html: ["<table>", "<th>", "<td>"] }],
    ["absolute value pipes in a table", "| x | $|x|$ |\n|---|---|\n| -2 | 2 |", { tex: ["|x|"], html: ["<th>"] }],
    ["code is not math", "Run `echo $HOME $PATH` and `a$b$c`", { tex: [], html: ["<code>echo $HOME $PATH</code>", "<code>a$b$c</code>"] }],
    ["fenced code keeps backslashes", "```python\nx = '\\\\frac'  # $5\n```", { tex: [], html: ["<pre><code>"], text: ["x = '\\\\frac'  # $5"] }],
    ["backslashes kept", "$\\{x \\mid x > 0\\}$ and $\\,a\\;b\\!c$", { tex: ["\\{x \\mid x > 0\\}", "\\,a\\;b\\!c"] }],
    ["star math is not emphasis", "5 * 3 * 2 = 30", { tex: [], text: ["5 * 3 * 2 = 30"] }],
    ["HTML in text is escaped", "a <b>x</b> & $x<y$", { tex: ["x<y"], text: ["a <b>x</b> &"], not: [] }],
  ];
  const res = await page.evaluate((cases) => {
    const host = document.getElementById("host");
    return cases.map(([name, src]) => {
      let html = "";
      let threw = null;
      try {
        html = M.renderMd(src);
      } catch (e) {
        threw = String(e);
      }
      const d = document.createElement("div");
      d.className = "case";
      d.innerHTML = `<div style="font:600 12px system-ui;color:#888;margin-top:12px">${name}</div>` + html;
      host.appendChild(d);
      const tex = [...d.querySelectorAll("[data-tex]")].map((e) => e.getAttribute("data-tex"));
      const clone = d.cloneNode(true);
      clone.querySelectorAll(".katex, .katex-display").forEach((k) => k.replaceWith("⟨math⟩"));
      return { name, html, threw, tex, text: clone.textContent, src: d.querySelectorAll(".tex-src").length, errs: d.querySelectorAll(".katex-error").length };
    });
  }, CASES);
  CASES.forEach(([name, , want], i) => {
    const r = res[i];
    const bad = [];
    if (r.threw) bad.push(`threw ${r.threw}`);
    if (want.tex && JSON.stringify(r.tex) !== JSON.stringify(want.tex.map((t) => t.trim()))) bad.push(`tex ${JSON.stringify(r.tex)}`);
    for (const t of want.text || []) if (!r.text.includes(t)) bad.push(`missing text ${JSON.stringify(t)} in ${JSON.stringify(r.text)}`);
    for (const t of want.not || []) if (r.text.includes(t)) bad.push(`unwanted ${JSON.stringify(t)}`);
    for (const t of want.html || []) if (!r.html.includes(t)) bad.push(`html lacks ${JSON.stringify(t)}: ${r.html.slice(0, 200)}`);
    if ((want.src || 0) !== r.src) bad.push(`${r.src} raw-TeX fallbacks`);
    if (r.errs) bad.push(`${r.errs} red KaTeX errors`);
    ok(!bad.length, `renderMd: ${name}${bad.length ? ` -> ${bad.join("; ")}` : ""}`);
  });
  const q = await page.evaluate(() => M.quoteHtml("Then $$b_n = \\frac{4}{n\\pi}$$ and \\[x\\]"));
  ok(!q.includes("katex-display") && (q.match(/data-tex/g) || []).length === 2, "quote: display math is shown inline in the one-line quote");

  // ---- the helper's HTML -> Markdown on real KaTeX DOM shapes ----
  const ex = await page.evaluate(() => {
    const K = (t, display, output = "htmlAndMathml") => katex.renderToString(t, { displayMode: display, throwOnError: false, output });
    const G = (t, display) => (display ? `<div class="math-block" data-math="${t}">${K(t, true)}</div>` : `<span class="math-inline" data-math="${t}">${K(t, false)}</span>`);
    const box = document.createElement("div");
    // chatgpt.com: inline KaTeX (MathML with the TeX annotation + aria-hidden HTML copy),
    // display math as span.katex-display, sometimes html-only, an error span, money, lists, tables, code
    box.innerHTML = [
      `<p>Let ${K("f(x) = x^2", false)} on ${K("[0, 1]", false)}; it costs $5 and $10.</p>`,
      `<p>Then:</p>${K("\\int_0^1 x^2\\,dx = \\frac{1}{3}", true)}`,
      `<p>An html-only formula ${K("y^2", false, "html")} and a broken one <span class="katex-error" title="ParseError" style="color:#cc0000">\\frac{1}{</span>.</p>`,
      `<ol start="3"><li><p>Step with ${K("a_n", false)}</p>${K("a_n = \\frac{2}{n}", true)}</li><li><p><strong>Bold ${K("E=mc^2", false)}</strong></p></li></ol>`,
      `<ul><li>outer<ul><li>inner ${K("\\{x \\mid x>0\\}", false)}</li></ul></li></ul>`,
      `<table><thead><tr><th>n</th><th>${K("b_n", false)}</th></tr></thead><tbody><tr><td>1</td><td>${K("\\frac{4}{\\pi}", false)}</td></tr><tr><td>a|b</td><td>${K("|x|", false)}</td></tr></tbody></table>`,
      `<pre><div>python</div><div><button>Copy code</button></div><div><code class="language-python">print("$5")\n</code></div></pre>`,
      `<p>Raw text math ChatGPT left alone: $y = mx + b$.</p>`,
    ].join("");
    const md = M.toMd(box);
    // the same answer shape from Gemini (data-math wrappers)
    const gbox = document.createElement("div");
    gbox.innerHTML = `<p>Let ${G("f(x) = x^2", false)} on ${G("[0, 1]", false)}; it costs $5 and $10.</p>${G("\\int_0^1 x^2\\,dx = \\frac{1}{3}", true)}`;
    const gmd = M.toMd(gbox);
    const d = document.createElement("div");
    d.innerHTML = M.renderMd(md);
    document.getElementById("host").appendChild(d);
    return { md, gmd, tex: [...d.querySelectorAll("[data-tex]")].map((e) => e.getAttribute("data-tex")), text: d.textContent, html: d.innerHTML };
  });
  const md = ex.md;
  const count = (s, x) => s.split(x).length - 1;
  ok(md.includes("Let $f(x) = x^2$ on $[0, 1]$; it costs $5 and $10."), `toMd: inline KaTeX -> $TeX$ once, money kept (${JSON.stringify(md.split("\n")[0])})`);
  ok(count(md, "x^2") === 1 + count(md, "\\int_0^1 x^2") && !/x2x\^2|f\(x\)=x2/.test(md), "toMd: no duplicated MathML/HTML text");
  ok(md.includes("\n$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n"), "toMd: display math -> $$TeX$$ on its own line");
  ok(/html-only formula y2 and a broken one \$\\frac\{1\}\{\$/.test(md), `toMd: html-only KaTeX keeps one visible copy; katex-error keeps its TeX (${JSON.stringify(md.split("\n").find((l) => l.includes("html-only")))})`);
  ok(md.includes("3. Step with $a_n$ $$a_n = \\frac{2}{n}$$") && md.includes("4. **Bold $E=mc^2$**"), "toMd: ordered list keeps its numbers, display math stays in its item, bold around math");
  ok(md.includes("- outer\n  - inner $\\{x \\mid x>0\\}$"), "toMd: nested list, backslashes kept");
  ok(md.includes("| n | $b_n$ |\n| --- | --- |\n| 1 | $\\frac{4}{\\pi}$ |\n| a\\|b | $|x|$ |"), "toMd: table rows with math, pipes in text escaped");
  ok(md.includes('```python\nprint("$5")\n```') && !md.includes("Copy code"), "toMd: code block without the site's label and Copy button");
  ok(JSON.stringify(ex.tex) === JSON.stringify(["f(x) = x^2", "[0, 1]", "\\int_0^1 x^2\\,dx = \\frac{1}{3}", "\\frac{1}{", "a_n", "a_n = \\frac{2}{n}", "E=mc^2", "\\{x \\mid x>0\\}", "b_n", "\\frac{4}{\\pi}", "|x|", "y = mx + b"]), `toMd + renderMd: every formula rendered once, in order (${ex.tex.length}) ${JSON.stringify(ex.tex)}`);
  ok(ex.text.includes("it costs $5 and $10.") && ex.text.includes("a|b"), "toMd + renderMd: money and escaped pipes read as written");
  // ...and everything else an answer has in it: links keep their addresses (and only real ones),
  // a source's little button becomes a link to it, quotes, dividers, code in a list, two-line cells
  const TO_MD = [
    ["a link", '<p>See <a href="https://en.wikipedia.org/wiki/Beam_(structure)?utm_source=chatgpt.com">Beam [structure]</a>.</p>', "See [Beam (structure)](https://en.wikipedia.org/wiki/Beam_%28structure%29).", '<p>See <a href="https://en.wikipedia.org/wiki/Beam_%28structure%29" target="_blank" rel="noopener noreferrer">Beam (structure)</a>.</p>'],
    ["...in bold, with bold in it, and a bare one", '<p><strong><a href="https://a.example/x?a=1&amp;b=2">One</a></strong> <a href="https://b.example"><em>two</em></a> <a href="https://c.example/d">https://c.example/d</a></p>', "**[One](https://a.example/x?a=1&b=2)** [*two*](https://b.example) https://c.example/d"],
    ["...by way of Google", '<p><a href="https://www.google.com/url?sa=E&amp;q=https%3A%2F%2Fa.example%2Fp">it</a></p>', "[it](https://a.example/p)"],
    ["...to nowhere on the web", '<p><a href="#part">here</a>, <a href="/c/123">chat</a>, <a href="javascript:alert(1)">run</a>, <a>none</a></p>', "here, chat, run, none"],
    ["a source's button, named once", '<p>He showed it in 1671.<span data-testid="webpage-citation-pill"><a href="https://en.wikipedia.org/wiki/Prism?utm_source=chatgpt.com"><span>Wikipedia</span><span>+1</span></a></span></p><p>Twice.<span data-testid="webpage-citation-pill"><a href="https://en.wikipedia.org/wiki/Prism"><span>Wikipedia</span></a></span></p>', "He showed it in 1671. [en.wikipedia.org](https://en.wikipedia.org/wiki/Prism)\n\nTwice."],
    ["a quote and a divider", "<blockquote><p>One.</p><p>Two.</p></blockquote><p>So.</p><hr><p>Then.</p>", "> One.\n>\n> Two.\n\nSo.\n\n---\n\nThen."],
    ["crossed out, below and above", "<p><del>zone 1</del> H<sub>2</sub>O x<sup>2</sup></p>", "~~zone 1~~ H<sub>2</sub>O x<sup>2</sup>"],
    ["points under a number", "<ol><li><p>First</p><ul><li>a</li><li>b</li></ul></li><li><p>Second</p><p>More on it.</p></li></ol>", "1. First\n  - a\n  - b\n2. Second\n\n   More on it.", "<ol><li>First<ul><li>a</li><li>b</li></ul></li><li>Second<p>More on it.</p></li></ol>"],
    ["code whose lines end in a <br>", '<pre><div>python</div><div><button>Copy code</button></div><div><code class="language-python"><span>a = 1</span><br><br><span>if a:</span><br><span>    b = 2</span></code></div></pre>', "```python\na = 1\n\nif a:\n    b = 2\n```", "<pre><code>a = 1\n\nif a:\n    b = 2</code></pre>"],
    ["code in a point keeps its columns", '<ol><li><p>Run:</p><pre><code class="language-sh">a    1\nbb   2\n</code></pre><p>Then look.</p></li><li>Done</li></ol>', "1. Run:\n   ```sh\n   a    1\n   bb   2\n   ```\n\n   Then look.\n2. Done", "<ol><li>Run:<pre><code>a    1\nbb   2</code></pre><p>Then look.</p></li><li>Done</li></ol>"],
    ["a cell with two lines", "<table><tr><th>a</th></tr><tr><td>1<br>2</td></tr></table>", "| a |\n| --- |\n| 1<br>2 |"],
    ["things to tick off", '<ul><li><input type="checkbox" checked disabled> done</li><li><input type="checkbox" disabled> open</li></ul>', "- [x] done\n- [ ] open"],
  ];
  const conv = await page.evaluate((C) => C.map(([, html]) => { const d = document.createElement("div"); d.innerHTML = html; const md = M.toMd(d); return [md, M.renderMd(md)]; }), TO_MD);
  TO_MD.forEach(([name, , want, drawn], i) => ok(conv[i][0] === want && (!drawn || conv[i][1] === drawn), `toMd: ${name}${conv[i][0] === want ? "" : `\n      is     ${JSON.stringify(conv[i][0])}\n      wanted ${JSON.stringify(want)}`}${!drawn || conv[i][1] === drawn ? "" : `\n      drawn  ${conv[i][1]}`}`));
  ok(ex.gmd === "Let $f(x) = x^2$ on $[0, 1]$; it costs $5 and $10.\n\n$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$", `Gemini's data-math gives the same Markdown (${JSON.stringify(ex.gmd)})`);

  // ---- lines and selections on the page ----
  const ln = await page.evaluate(() => {
    const K = (t, display, output = "htmlAndMathml") => katex.renderToString(t, { displayMode: display, throwOnError: false, output });
    const box = document.createElement("div");
    box.innerHTML = `<p id="l1">Let ${K("f(x) = x^2", false)} and ${K("y^2", false, "html")} too.</p>${K("b_n = \\frac{4}{n\\pi}", true)}<table><tr id="tr"><td>1</td><td>${K("\\frac{4}{\\pi}", false)}</td></tr></table><p id="l2">Price ${K("p", false)} is high.</p><p id="l3">Next line.</p>`;
    document.getElementById("host").appendChild(box);
    const disp = box.querySelector(".katex-display");
    // a selection that starts inside the KaTeX HTML of f(x) = x^2 and ends inside "too."
    const l1 = box.querySelector("#l1");
    const start = l1.querySelector(".katex .katex-html .mord");
    const r = document.createRange();
    r.setStart(start.firstChild, 0);
    r.setEnd(l1.lastChild, 3);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    const s1 = M.selectionText(sel);
    // across two paragraphs
    const r2 = document.createRange();
    r2.setStart(box.querySelector("#l2").lastChild, 1);
    r2.setEnd(box.querySelector("#l3").firstChild, 4);
    sel.removeAllRanges();
    sel.addRange(r2);
    const s2 = M.selectionText(sel);
    // a couple of symbols inside one formula: just those, with the formula as context
    const ks = l1.querySelector(".katex").querySelectorAll(".katex-html .mord");
    const r3 = document.createRange();
    r3.setStart(ks[ks.length - 1].firstChild || ks[ks.length - 1], 0);
    r3.setEnd(ks[ks.length - 1].firstChild || ks[ks.length - 1], 1);
    sel.removeAllRanges();
    sel.addRange(r3);
    const s3 = M.selectionText(sel);
    sel.removeAllRanges();
    // line breaks inside a line (AIs love them in table cells)
    const brs = document.createElement("div");
    brs.innerHTML = "<table><tbody><tr><td>Wall</td><td>fixed<br>no slope</td><td><ul><li>one</li><li>two</li></ul></td></tr></tbody></table><p>Cut the beam.<br>Sum the moments.</p><blockquote><p>First.</p><p>Second.</p></blockquote>";
    const breaks = ["tr", "p", "blockquote"].map((q) => M.lineText(brs.querySelector(q))).join(" / ");
    // a source's pill in a sentence, as ChatGPT and Gemini draw them
    const src = document.createElement("div");
    const pill = (n) => `<span data-testid="webpage-citation-pill"><a href="#"><span>${n}</span><span>+2</span></a></span>`;
    src.innerHTML = `<p>The code says so ${pill("Wikipedia")} and it is used. ${pill("BBC")}</p><p>It was 1671<source-footnote><sup>1</sup></source-footnote>, they say.</p><p>${pill("Only")}</p>`;
    document.body.append(src);
    const said = [...src.children].map((p) => M.lineSaid(p)).join(" / ");
    r3.selectNodeContents(src.firstChild);
    sel.removeAllRanges();
    sel.addRange(r3);
    const saidSel = M.selectionText(sel);
    // a footnote's little number, and the arrow back from the footnote
    src.innerHTML = '<p>Tides slow the Earth down<sup><a href="#fn-1" data-footnote-ref>1</a></sup> a tiny bit<sup><a href="#fn-2" data-footnote-ref>2</a></sup>.</p><p>Pugh, 1987. <a href="#ref-1" data-footnote-backref>↩</a></p><p>x<sup>2</sup> stays.</p>';
    const noted = [...src.children].map((p) => M.lineSaid(p)).join(" / ");
    // from a main point into the point under it
    src.innerHTML = "<ul><li>Main point<ul><li>Dead load</li><li>Live load</li></ul></li></ul>";
    r3.selectNodeContents(src.firstChild);
    sel.removeAllRanges();
    sel.addRange(r3);
    const nested = M.selectionText(sel);
    sel.removeAllRanges();
    src.remove();
    return { said, noted, saidSel, nested, breaks, l1: M.lineText(l1), disp: M.lineText(disp), tr: M.lineText(box.querySelector("#tr")), s1, s2, s3 };
  });
  ok(/^“.+” in \$f\(x\) = x\^2\$$/.test(ln.s3), `a symbol inside a formula: just that symbol, with its formula for context (${ln.s3})`);
  ok(ln.l1 === "Let $f(x) = x^2$ and y2 too.", `lineText: TeX once, html-only formula once (${ln.l1})`);
  ok(ln.disp === "$$b_n = \\frac{4}{n\\pi}$$", `lineText: display line (${ln.disp})`);
  ok(ln.tr === "1 | $\\frac{4}{\\pi}$", `lineText: table row reads cell | cell (${ln.tr})`);
  ok(ln.said === "The code says so and it is used. / It was 1671, they say. / Only+2" && ln.saidSel === "The code says so and it is used.", `a source's little pill isn't part of what a line says (${ln.said}; selected: ${ln.saidSel})`);
  ok(ln.noted === "Tides slow the Earth down a tiny bit. / Pugh, 1987. / x2 stays.", `nor is a footnote's little number (${ln.noted})`);
  ok(ln.nested === "Main point Dead load Live load", `selectionText: a main point and the points under it keep a space between them (${ln.nested})`);
  ok(ln.breaks === "Wall | fixed no slope | one two / Cut the beam. Sum the moments. / First. Second.", `lineText: words on either side of a line break stay apart (${ln.breaks})`);
  ok(ln.s1 === "$f(x) = x^2$ and y2 to", `selectionText: a selection starting inside a formula takes the whole formula (${ln.s1})`);
  ok(ln.s2 === "is high. Next", `selectionText: paragraphs keep a space between them (${ln.s2})`);

  // ---- the notes list preview ----
  const P = [
    ["$b_n = \\frac{4}{n\\pi}$", "bₙ = 4/(nπ)"],
    ["\\(x^{2}\\) and \\[y_{1}\\]", "x² and y₁"],
    ["$e^{-x}$ and $e^{i\\pi}$", "e^(-x) and e^(iπ)"],
    ["$\\mathbb{R}^n \\to \\mathcal{L}$", "ℝⁿ → L"],
    ["$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$", "a = b; c = d"],
    ["costs \\$5", "costs $5"],
    ["$\\{x \\mid x>0\\}$", "{x | x > 0}"],
    ["$\\left( \\sqrt{2} \\right)$", "(√2)"],
    ["$\\hat{\\beta}_1 = \\operatorname{argmin}$", "β\u0302₁ = argmin"],
    ["$\\theta = 90^\\circ$ and $\\frac{1}{\\pi}$", "θ = 90° and 1/π"],
    ["$$G = \\boxed{\\dfrac{1}{2\\sqrt{\\pi\\tau}}\\, e^{-x^2/(4\\tau)}}$$", "G = 1/(2√(πτ))·e^(-x²/(4τ))"],
    ["$$\\boxed{u_0(x) = \\left(e^{\\frac{k+1}{2}x} - e^{\\frac{k-1}{2}x}\\right)^+}$$", "u₀(x) = (e^((k+1)/2·x) - e^((k-1)/2·x))⁺"],
    // (a line that was cut in the middle of a formula, prices, TeX that lost its dollar signs)
    ["The tip moves $\\delta = \\frac{PL^3}{3E", "The tip moves δ = PL³/(3E)"],
    ["$$\\int_0^1 x^2 dx = \\frac{1}{3}$$ and then \\[ y = \\sqrt{2", "∫₀¹ x² dx = 1/3 and then y = √2"],
    ["It costs $5 and $10, not \\$7", "It costs $5 and $10, not $7"],
    ["the stiffness \\frac{EI}{L} matters", "the stiffness EI/L matters"],
    ["what \\cancel{x} does", "what x\u0336 does"],
  ];
  const pl = await page.evaluate((P) => P.map(([s]) => M.plain(s)), P);
  P.forEach(([s, want], i) => ok(pl[i] === want, `plain: ${s} -> ${pl[i]}${pl[i] === want ? "" : ` (want ${want})`}`));
  ok(!errors.length, `no page errors (${errors.join(" | ")})`);
  await page.locator("#host").screenshot({ path: path.join(out, "math-unit.png") });
  await browser.close();
}

// ---------------------------------------------------------------- 2. on (mocked) chatgpt.com
// The mock's helper-tab model answers a MATHTEST question with a math-heavy reply in
// chatgpt.com's KaTeX markup (MathML + TeX annotation + aria-hidden HTML), streamed.
const MATH_REPLY = `<script>
window.__mathReply = () => {
  const K = (t, d) => katex.renderToString(t, { displayMode: d, throwOnError: false });
  return [
    '<p>Using ' + K('b_n = \\\\frac{2}{\\\\pi}\\\\int_0^{\\\\pi} \\\\sin(nx)\\\\,dx', false) + ' we get:</p>',
    K('b_n = \\\\frac{2}{n\\\\pi}\\\\left(1 - (-1)^n\\\\right)', true),
    '<ol><li><p>For even ' + K('n', false) + ': ' + K('(-1)^n = 1', false) + ', so</p>' + K('b_n = 0', true) + '</li>',
    '<li><p><strong>For odd ' + K('n', false) + '</strong>: ' + K('b_n = \\\\frac{4}{n\\\\pi}', false) + '.</p></li></ol>',
    '<table><thead><tr><th>' + K('n', false) + '</th><th>' + K('b_n', false) + '</th></tr></thead><tbody><tr><td>1</td><td>' + K('\\\\frac{4}{\\\\pi}', false) + '</td></tr><tr><td>2</td><td>' + K('0', false) + '</td></tr></tbody></table>',
    '<p>Sets: ' + K('\\\\{x \\\\mid \\\\sin x > 0\\\\}', false) + '. A tutor costs $5 and a book $10.</p>',
  ].join('');
};
</script>`;
// An answer the page doesn't typeset: its Markdown took the \ before every sign, and made a heading of
// what stands above a line that's only "=". LATE in the question: it's typeset after all, a moment
// after the answer is complete (‖v‖ can't be read from what's left of it: only waiting helps).
const EATEN = String.raw`<p>The equation is (m\ddot q-(-kq)=0), so (m\ddot q+kq=0).</p>
<h1>[
\frac{\partial L}{\partial q}</h1>
<p>-kq
]</p>
<p>The length is (|v|=\sqrt{x^2}).</p>`;
const TYPESET = String.raw`<p>The equation is ⟨m\ddot q-(-kq)=0⟩, so ⟨m\ddot q+kq=0⟩.</p>⟦\frac{\partial L}{\partial q} = -kq⟧<p>The length is ⟨\|v\|=\sqrt{x^2}⟩.</p>`;
const EATEN_REPLY = `<script>
window.__eaten = ${JSON.stringify(EATEN)};
window.__typeset = () => ${JSON.stringify(TYPESET)}.replace(/⟨(.*?)⟩|⟦(.*?)⟧/g, (_, a, b) => katex.renderToString(a || b, { displayMode: !!b }));
</script>`;
const WANT_TEX = ["b_n = \\frac{2}{\\pi}\\int_0^{\\pi} \\sin(nx)\\,dx", "b_n = \\frac{2}{n\\pi}\\left(1 - (-1)^n\\right)", "n", "(-1)^n = 1", "b_n = 0", "n", "b_n = \\frac{4}{n\\pi}", "n", "b_n", "\\frac{4}{\\pi}", "0", "\\{x \\mid \\sin x > 0\\}"];
const DISPLAY_TEX = "b_n = \\frac{2}{\\pi}\\int_0^{\\pi} \\sin(nx)\\,dx = \\frac{2}{n\\pi}\\left(1 - (-1)^n\\right)";
{
  const mock = fs
    .readFileSync(path.join(here, "mock-chatgpt.html"), "utf8")
    .replace("let i = 0; const full = inl(reply);", "let i = 0; const full = /EATEN|LATE/.test(asked(q)) ? window.__eaten : /MATHTEST/.test(q) ? window.__mathReply() : inl(reply);")
    .replace("turn.setAttribute('data-final-response', ''); } }, 80);", "turn.setAttribute('data-final-response', ''); window.__finalAt = Date.now(); if (/LATE/.test(asked(q))) setTimeout(() => (body.innerHTML = window.__typeset()), 700); } }, 80);")
    .replace("</body>", `${MATH_REPLY}${EATEN_REPLY}</body>`);
  if (!mock.includes("__mathReply() : inl(reply)") || !mock.includes("window.__typeset()), 700)")) throw new Error("mock-chatgpt.html changed: update the MATHTEST and LATE hooks");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-math-cert-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=chatgpt.com"], { stdio: "ignore" });
  const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
    const p = new URL(req.url, "https://chatgpt.com").pathname;
    if (p.startsWith("/repos/")) {
      res.writeHead(404, { "content-type": "application/json", "access-control-allow-origin": "*" });
      return res.end("{}");
    }
    if (p.startsWith("/__mock/")) {
      const f = path.join(ext, "vendor/katex", path.basename(p));
      res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
      return res.end(fs.readFileSync(f));
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(mock);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-math-")), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1680, height: 940 },
    ignoreHTTPSErrors: true,
    permissions: ["clipboard-read", "clipboard-write"],
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
  });
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
  const page = ctx.pages()[0] || (await ctx.newPage());
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.bringToFront();
  await page.goto("https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890");
  await page.waitForSelector("div[data-response-body] .katex-display");
  // one more line in the page's answer: a table row with a formula in it
  await page.evaluate(() => {
    const t = document.createElement("table");
    t.innerHTML = `<tbody><tr><td>n = 1</td><td>${katex.renderToString("\\frac{4}{\\pi}", { throwOnError: false })}</td></tr></tbody>`;
    document.querySelector("div[data-response-body]").appendChild(t);
  });
  await page.waitForTimeout(1200);
  const S = (sel) => page.locator("margin-notes").locator(sel);

  // a selection that starts in the middle of a formula asks about the whole formula
  await page.evaluate(() => {
    const p = [...document.querySelectorAll("div[data-response-body] p")].find((e) => e.textContent.includes("cosine coefficient"));
    const k = p.querySelector(".katex .katex-html .mord");
    const r = document.createRange();
    r.setStart(k.firstChild, 0);
    r.setEnd(p.lastChild, p.lastChild.textContent.length);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, detail: 1 }));
  });
  await page.waitForTimeout(300);
  if (await S(".sel-chip").isVisible()) {
    await S(".sel-chip").click();
    await S(".compose textarea").waitFor();
    const qt = await S(".quote [data-tex]").evaluateAll((e) => e.map((x) => x.getAttribute("data-tex")));
    ok(JSON.stringify(qt) === '["a_n = 0"]', `selected formula: the quote shows it rendered, once (${JSON.stringify(qt)})`);
    await page.mouse.click(30, 500);
    await page.waitForTimeout(300);
  } else ok(false, "selecting inside a formula offers 'Ask about this'");

  // a few words selected with the mouse: the note is about those words, and only they are marked
  {
    const pw = await page.evaluate(() => {
      const p = [...document.querySelectorAll("div[data-response-body] p")].find((e) => e.textContent.includes("cosine coefficient"));
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) if (n.data.includes("cosine")) break;
      const i = n.data.indexOf("cosine");
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + "cosine".length);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, detail: 1 }));
      return p.getBoundingClientRect().width;
    });
    await page.waitForTimeout(300);
    await S(".sel-chip").click();
    await S(".compose textarea").waitFor();
    await page.waitForTimeout(200);
    const q = (await S(".card.composer .quote").innerText()).trim();
    const widest = await page.evaluate(() => Math.max(0, ...[...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg.wires rect")].map((r) => +r.getAttribute("width"))));
    ok(q === "cosine", `selected words: the quote is just those words (${q})`);
    ok(widest > 10 && widest < pw * 0.4, `...and only they are marked, not the whole line (${Math.round(widest)}px of ${Math.round(pw)}px)`);
    await page.mouse.click(30, 500);
    await page.waitForTimeout(300);
  }

  // double-click the display formula: the quote is that formula, rendered
  const disp = page.locator("div[data-response-body] .katex-display").first();
  const db = await disp.boundingBox();
  await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2, { steps: 4 });
  await page.waitForTimeout(300);
  await page.mouse.dblclick(db.x + db.width / 2, db.y + db.height / 2);
  await S(".compose textarea").waitFor();
  const qTex = await S(".quote [data-tex]").evaluateAll((e) => e.map((x) => x.getAttribute("data-tex")));
  ok(JSON.stringify(qTex) === JSON.stringify([DISPLAY_TEX]), `display line: quote is its TeX, rendered (${JSON.stringify(qTex)})`);
  await page.keyboard.type("MATHTEST where does b_n come from?");
  await page.keyboard.press("Enter");
  // while it streams in, partial formulas never show as red errors
  let streamBad = 0;
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    const st = await page.evaluate(() => {
      const r = document.querySelector("margin-notes").shadowRoot;
      const a = r.querySelector(".card .a");
      return { errs: a ? a.querySelectorAll(".katex-error").length : 0, done: !!(a && !a.closest(".busy") && a.querySelectorAll("[data-tex]").length) };
    });
    streamBad += st.errs;
    if (st.done) break;
    await page.waitForTimeout(150);
  }
  ok(streamBad === 0, "no red KaTeX errors while the answer streams in");
  const note = await S(".card .a").last().evaluate((a) => {
    const c = a.cloneNode(true);
    c.querySelectorAll(".katex, .katex-display").forEach((k) => k.replaceWith("⟨m⟩"));
    return {
      tex: [...a.querySelectorAll("[data-tex]")].map((e) => e.getAttribute("data-tex")),
      text: c.textContent,
      src: a.querySelectorAll(".tex-src, .katex-error").length,
      ol: a.querySelectorAll("ol > li").length,
      rows: a.querySelectorAll("table tr").length,
      th: a.querySelectorAll("table th [data-tex]").length,
      liDisplay: a.querySelectorAll("li .katex-display").length,
    };
  });
  ok(JSON.stringify(note.tex) === JSON.stringify(WANT_TEX), `note: every formula rendered once, in order (${note.tex.length}/${WANT_TEX.length})`);
  if (JSON.stringify(note.tex) !== JSON.stringify(WANT_TEX)) console.log("     got", JSON.stringify(note.tex));
  ok(note.src === 0, "note: no raw-TeX fallbacks or KaTeX errors");
  ok(note.text.includes("A tutor costs $5 and a book $10."), `note: money reads as money (${JSON.stringify(note.text.slice(-60))})`);
  ok(!/​|b_nb_n|\$\$/.test(note.text), "note: no leftover KaTeX HTML text, duplicates or delimiters");
  ok(note.ol === 2 && note.liDisplay === 1, `note: numbered steps, with the display formula inside its step (${note.ol}, ${note.liDisplay})`);
  ok(note.rows === 3 && note.th === 2, `note: the table keeps its header and math cells (${note.rows}, ${note.th})`);

  // the context ChatGPT was sent: TeX, not KaTeX's letters
  const helperTab = ctx.pages().find((p) => p.url().includes("temporary-chat"));
  const sent = helperTab ? await helperTab.evaluate(() => window.__lastQ || "") : "";
  ok(sent.includes(`$$${DISPLAY_TEX}$$`) && sent.includes("n = 1 | $\\frac{4}{\\pi}$") && sent.includes("$a_n = 0$"), "context sent: formulas as TeX, table row as cells");
  ok(!/​/.test(sent) && !/a_n = 0\$\s*an=0/.test(sent), "context sent: no duplicated MathML/HTML text");
  ok(sent.includes("\\(...\\) inline"), "ChatGPT is asked for math in the delimiters it typesets");

  await page.mouse.move(1500, 900);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, "math-chatgpt.png") });
  // copied out of the note, every formula reads as you'd type it, and nothing of the note's looks comes along
  const copied = async (act) => {
    await page.evaluate(() => navigator.clipboard.writeText("(nothing)"));
    await act();
    await page.waitForTimeout(200);
    return page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const get = async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : "");
      return { text: await get("text/plain"), html: await get("text/html") };
    });
  };
  const READS = "Using bₙ = 2/π ∫₀^π sin(nx) dx we get:\n\nbₙ = 2/(nπ)·(1 - (-1)ⁿ)\n\n1. For even n: (-1)ⁿ = 1, so\n   bₙ = 0\n2. For odd n: bₙ = 4/(nπ).\n\nn\tbₙ\n1\t4/π\n2\t0\n\nSets: {x | sin x > 0}. A tutor costs $5 and a book $10.";
  const first = await S(".card .a p").first().boundingBox();
  const picked = await copied(async () => {
    await page.mouse.click(first.x + 6, first.y + 8);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+c");
  });
  ok(picked.text === READS, "select all in the note and copy: every formula as you'd type it, steps numbered, the table in cells", picked.text);
  if (picked.text !== READS) console.log(`     is     ${JSON.stringify(picked.text)}\n     wanted ${JSON.stringify(READS)}`);
  ok(/^<p>Using bₙ = /.test(picked.html) && /<strong>For odd n<\/strong>/.test(picked.html) && !/class=|<span|font-|color:/.test(picked.html), "...and as rich text, without the note's font, size and colours");
  const byButton = await copied(async () => {
    await S(".card .head").first().hover();
    await S('.card [data-act="copy"]').first().click();
  });
  ok(byButton.text.startsWith(`> bₙ = 2/π ∫₀^π sin(nx) dx = 2/(nπ)·(1 - (-1)ⁿ)\n\n`) && byButton.text.endsWith(READS) && /^<blockquote>bₙ = /.test(byButton.html), `Copy this note: the line, your question and the answer, the same way (${JSON.stringify(byButton.text.slice(0, 80))}…)`);
  await page.mouse.click(5, 5);

  // the notes list shows the quote as readable text
  await S(".mb-pill").click();
  await S(".mb-item .mb-quote").first().waitFor({ timeout: 5000 }).catch(() => {});
  const lq = await S(".mb-item .mb-quote").first().innerText().catch(() => "");
  ok(lq && !/[$\\{}]/.test(lq) && lq.includes("bₙ") && lq.includes("π"), `notes list: quote as plain text (${lq})`);
  // Copy all notes: Markdown with the TeX
  await S(".mb-more").click();
  await S(".mb-pop .mb-copy").click();
  await page.waitForTimeout(400);
  const md = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  ok(md.includes(`> $$${DISPLAY_TEX}$$`) && md.includes("$$b_n = \\frac{2}{n\\pi}\\left(1 - (-1)^n\\right)$$") && md.includes("| $n$ | $b_n$ |") && md.includes("2. **For odd $n$**") && md.includes("costs $5 and a book $10"), "Copy all notes: Markdown keeps every formula as TeX");
  if (!md.includes("| $n$ | $b_n$ |")) console.log("     copied:", JSON.stringify(md.slice(0, 600)));
  await page.screenshot({ path: path.join(out, "math-chatgpt-list.png") });
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);

  // the page typesets its formulas a moment after the answer is complete, or never: in the note they're formulas
  const askAt = async (words, q) => {
    const p = page.locator("div[data-response-body] p", { hasText: words }).first();
    await p.scrollIntoViewIfNeeded();
    const b = await p.boundingBox();
    await page.mouse.dblclick(b.x + 30, b.y + 10);
    await S(".compose textarea").waitFor();
    await page.keyboard.type(q);
    await page.keyboard.press("Enter");
    const card = S(".card").filter({ has: page.locator(".q", { hasText: q }) }).last();
    // (raw TeX, at any moment?)
    let raw = "";
    for (const until = Date.now() + 40000; Date.now() < until; await page.waitForTimeout(60)) {
      const now = await card.evaluate((c) => {
        const a = c.querySelector(".a:last-of-type") || c.querySelector(".a");
        const t = a ? a.cloneNode(true) : document.createElement("div");
        t.querySelectorAll("[data-tex]").forEach((k) => k.replaceWith("◆"));
        return { text: t.textContent, done: !!(a && !c.matches(".busy") && a.querySelector("[data-tex]")) };
      }).catch(() => null);
      if (now && /\\[a-z]|\[\s*$/.test(now.text)) raw = raw || now.text;
      if (now && now.done) break;
    }
    const tabs = ctx.pages().filter((x) => x.url().includes("temporary-chat"));
    const finals = await Promise.all(tabs.map((x) => x.evaluate(() => window.__finalAt || 0)));
    const took = Date.now() - Math.max(...finals);
    return { tex: await card.locator(".a [data-tex]").evaluateAll((e) => e.map((x) => x.getAttribute("data-tex").replace(/\s+/g, " "))), text: await card.locator(".a").last().innerText(), raw, took };
  };
  const WANTED = [String.raw`m\ddot q-(-kq)=0`, String.raw`m\ddot q+kq=0`, String.raw`\frac{\partial L}{\partial q} = -kq`];
  const late = await askAt("Take the odd square wave", "LATE what's the equation?");
  ok(JSON.stringify(late.tex) === JSON.stringify([...WANTED, String.raw`\|v\|=\sqrt{x^2}`]) && !late.raw, `formulas typeset only after the answer was complete: the note waits for them (${JSON.stringify(late.tex)}, ${late.took} ms)${late.raw ? ` raw: ${late.raw}` : ""}`);
  const never = await askAt("Because it is odd", "EATEN and again?");
  ok(JSON.stringify(never.tex) === JSON.stringify([...WANTED, String.raw`|v|=\sqrt{x^2}`]) && !never.raw && !/[=\[\]]/.test(never.text.replace(/\s/g, "").replace(/[^[\]]/g, "")), `formulas never typeset, their signs eaten: in the note each one is drawn (${JSON.stringify(never.tex)}, ${never.took} ms)${never.raw ? ` raw: ${never.raw}` : ""}`);
  ok(never.took < 2300, `...without a long wait (${never.took} ms after the answer was complete)`);
  await page.screenshot({ path: path.join(out, "math-chatgpt-eaten.png") });
  ok(!errors.length, `no page errors (${errors.join(" | ")})`);
  await ctx.close();
  server.close();
}

// ---------------------------------------------------------------- 3. reopening a long math chat on (mocked) claude.ai
// Notes on formula lines (display math with \boxed, inline \dfrac, a table row) must come
// back beside their lines when the chat is opened again: after a reload, when the chat comes
// in slowly (newest turn first, the math typeset seconds later) and after leaving for another
// chat and coming back. A note whose line is gone stays reachable from the notes list.
{
  const CHAT = "22222222-3333-4444-8555-666666666666";
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-math-claude-")), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1680, height: 940 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  await ctx.route("https://claude.ai/**", async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
    if (p.startsWith("/api/")) return route.fulfill({ json: p === "/api/organizations" ? [{ uuid: "org-1", capabilities: ["chat"] }] : {} });
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude-long-math.html"), "utf8") });
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
  const page = ctx.pages()[0] || (await ctx.newPage());
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.bringToFront();
  await page.goto(`https://claude.ai/chat/${CHAT}`);
  await page.waitForSelector(".font-claude-response .katex-display");
  const S = (sel) => page.locator("margin-notes").locator(sel);

  // the lines to note, read the way Margin reads them (src/lines.js)
  const LINES = {
    boxedKernel: (t) => t.startsWith("$$G(x,\\tau)") && t.includes("\\boxed{"),
    dfracThen: (t) => t.startsWith("Then $\\dfrac{(x-s)^2}{4\\tau}"),
    boxedInitial: (t) => t.startsWith("$$\\boxed{u_0(x)"),
    tableRow: (t) => t.startsWith("Initial condition at tau zero |"),
    earlyInline: (t) => t.startsWith("Start from the Black-Scholes equation"),
    earlyDisplay: (t) => t.startsWith("$$\\alpha = -\\frac{k-1}{2}"),
  };
  // (in the page: Margin's own lineText, and the answers' lines)
  const finder = `(() => {
    if (!window.MarginMd) new Function(${JSON.stringify(read("src/md.js"))})();
    const M = new Function(${JSON.stringify(UNIT_SRC)})();
    const msgs = [...document.querySelectorAll(".font-claude-response")];
    const lines = (m) => [...m.querySelectorAll("p, .katex-display, tr")].filter((e) => !(e.parentElement && e.parentElement.closest(".katex-display")));
    return { M, msgs, lines };
  })()`;
  const seeds = await page.evaluate(
    ({ finder, LINES }) => {
      const { M, msgs, lines } = eval(finder);
      const tests = Object.fromEntries(Object.entries(LINES).map(([k, f]) => [k, eval(f)]));
      const found = {};
      msgs.forEach((m, mi) =>
        lines(m).forEach((el) => {
          const t = M.lineText(el);
          for (const [k, f] of Object.entries(tests)) if (!found[k] && f(t)) found[k] = { msgIndex: mi, lineText: t };
        })
      );
      return found;
    },
    { finder, LINES: Object.fromEntries(Object.entries(LINES).map(([k, f]) => [k, String(f)])) }
  );
  ok(Object.keys(seeds).length === Object.keys(LINES).length, `found every line to note (${Object.keys(seeds).join(", ")})`);
  const notes = Object.entries(seeds).map(([k, s], i) => ({
    id: `n-${k}`,
    msgIndex: s.msgIndex,
    lineText: s.lineText,
    quote: s.lineText,
    turns: [{ q: `What about ${k}?`, a: `An answer about ${k}.` }],
    title: `Note ${i + 1}: ${k}`,
    state: "folded",
    mode: "dock",
    createdAt: Date.now() - 1000 * (10 - i),
  }));
  // one made while the page drew the \boxed display formula as part of its paragraph: it
  // goes beside that formula's line now
  if (seeds.boxedInitial) {
    const lineText = `For a call the initial data is ${seeds.boxedInitial.lineText}`;
    notes.push({ id: "n-joined", msgIndex: 2, lineText, quote: lineText, target: seeds.boxedInitial.lineText, turns: [{ q: "And this?", a: "An answer." }], title: "Note on the paragraph with the formula", state: "folded", mode: "dock", createdAt: Date.now() - 500 });
  }
  // and one whose line is no longer in the chat (the answer was edited since)
  notes.push({ id: "n-lost", msgIndex: 2, lineText: "A line that was edited away since.", quote: "A line that was edited away since.", turns: [{ q: "Lost?", a: "Still here." }], title: "Note on a line that's gone", state: "folded", mode: "dock", createdAt: Date.now() });
  await sw.evaluate(([k, notes]) => chrome.storage.local.set({ welcomed: true, [k]: { sideConvId: null, notes, chatTitle: "Heat equation", updated: Date.now() } }), [`margin:claude:${CHAT}`, notes]);

  // Is each note's card shown beside its line? (each line scrolled into view in turn)
  const placed = async () => {
    const res = {};
    for (const n of notes.filter((n) => n.id !== "n-lost")) {
      res[n.id] = await page.evaluate(
        async ({ finder, lineText, id }) => {
          const { M, msgs, lines } = eval(finder);
          const el = msgs.flatMap(lines).find((e) => M.lineText(e) === lineText);
          if (!el) return "line not on the page";
          el.scrollIntoView({ block: "center" });
          await new Promise((r) => setTimeout(r, 250));
          // Margin moves its notes on the next frame after a scroll: wait until the page has
          // drawn two, however long they take (a slow test machine once took over 250 ms, and the
          // card was measured where the last scroll had left it, 265 px off)
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const card = document.querySelector("margin-notes").shadowRoot.querySelector(`.card[data-id="${id}"]`);
          if (!card) return "no card";
          const c = card.getBoundingClientRect();
          const l = el.getBoundingClientRect();
          if (getComputedStyle(card).display === "none" || !c.height) return "card not shown";
          return Math.abs(c.top - l.top) < 260 && c.left > l.right - 4 ? "ok" : `card away from its line (${Math.round(c.top - l.top)}px)`;
        },
        { finder, lineText: n.target || n.lineText, id: n.id }
      );
    }
    return res;
  };
  const report = (res) =>
    Object.entries(res)
      .filter(([, v]) => v !== "ok")
      .map(([k, v]) => `${k}: ${v}`)
      .join("; ");

  await page.reload();
  await page.waitForSelector(".font-claude-response .katex-display");
  await page.waitForTimeout(1500);
  let res = await placed();
  ok(Object.values(res).every((v) => v === "ok"), `after a reload, every note is back beside its line: \\boxed display formulas, \\dfrac lines, a table row, an early answer, a formula drawn apart from its paragraph (${report(res) || "all placed"})`);

  // the chat comes in slowly: the newest turn's frame, then the earlier ones, their text and formulas at ~8.5 s
  await page.evaluate(() => sessionStorage.setItem("slow", "1"));
  await page.reload();
  await page.waitForFunction(() => window.__typesetAt, null, { timeout: 15000 });
  await page.waitForTimeout(2000);
  res = await placed();
  ok(Object.values(res).every((v) => v === "ok"), `a long chat that renders slowly (math typeset late): every note comes back within 2 s of the math (${report(res) || "all placed"})`);

  // leave for another chat and come back (no reload): the notes come back again
  await page.evaluate(() => window.__leave());
  await page.waitForTimeout(1500);
  ok((await S(".card").count()) === 0, "another chat shows none of this chat's notes");
  await page.evaluate(() => ((window.__typesetAt = 0), window.__back()));
  await page.waitForFunction(() => window.__typesetAt, null, { timeout: 15000 });
  await page.waitForTimeout(2000);
  res = await placed();
  ok(Object.values(res).every((v) => v === "ok"), `closing the chat and opening it again: every note comes back beside its line (${report(res) || "all placed"})`);

  // the note whose line is gone: the list says so, and clicking it shows the note anyway
  await S(".mb-pill").click();
  await S('.mb-item[data-id="n-lost"]').waitFor({ timeout: 5000 });
  const lostRow = await S('.mb-item[data-id="n-lost"] .mb-status').innerText();
  ok(/line not found/i.test(lostRow), `notes list: a note whose line is gone says so (${JSON.stringify(lostRow)})`);
  const foundRow = await S('.mb-item[data-id="n-boxedKernel"] .mb-status').innerText();
  ok(!/line not found/i.test(foundRow), "...and the notes that were placed don't");
  await S('.mb-item[data-id="n-lost"] .mb-main').click();
  await page.waitForTimeout(600);
  const lostCard = await page.evaluate(() => {
    const c = document.querySelector("margin-notes").shadowRoot.querySelector('.card[data-id="n-lost"]');
    const r = c && c.getBoundingClientRect();
    return !!c && getComputedStyle(c).display !== "none" && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
  });
  ok(lostCard, "clicking it in the list shows the note on screen, instead of nothing");
  ok(!errors.length, `no page errors (${errors.join(" | ")})`);
  await page.screenshot({ path: path.join(out, "math-claude-reopen.png") });
  await ctx.close();
}
