// How an answer is drawn (src/md.js: the same in notes beside a chat and on websites, on your notes
// page, on the study sheet and in what you share), with the real KaTeX and Margin's real styles:
//  - each kind of text becomes what it should: lists in lists with the right numbers, tables, quotes,
//    links (never a script), code, crossed-out words, and a * or _ that's only a character stays one
//  - odd and hostile input never throws, never takes long, never leaves broken or crossed tags
//  - every prefix of an answer (as it streams in) renders, and no raw mark flashes by
//  - an answer that's still arriving only gains what's new: what's there stays in place
//  - long words, addresses, tables, code and formulas stay inside a note's width
//  - Arabic, Hebrew and the like read from right to left, with their formulas, code and English names
//    the right way round; words are counted in languages that write no spaces between them
//  - what you copy out of a note pastes the way it reads: formulas as you'd type them (δ = PL³/(3EI)),
//    lists, tables, quotes and links kept, and none of the note's own font, size and colours
// Run: node test/unit-render.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FORMULAS, ONLY_TEX } from "./formulas.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};

const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
await page.addScriptTag({ path: path.join(ext, "vendor/katex/katex.min.js") });
await page.addScriptTag({ path: path.join(ext, "vendor/katex/contrib/mhchem.min.js") });
await page.addScriptTag({ path: path.join(ext, "src/md.js") });
await page.addScriptTag({ path: path.join(ext, "src/ui-css.js") });
await page.evaluate(
  ({ katexCss }) => {
    window.M = { renderMd: (s, live) => MarginMd.md(s, { note: true, live }) };
    // a real note: Margin's styles in a shadow root, 340px wide (the narrowest a note gets)
    const host = document.createElement("div");
    document.body.appendChild(host);
    const sh = host.attachShadow({ mode: "open" });
    sh.innerHTML = `<style>${katexCss}${window.MarginCSS}</style><div class="root"><div class="card" style="width:340px;position:relative"><div class="body"><div class="turns"><div class="a"></div></div></div></div></div>`;
    window.A = sh.querySelector(".a");
    window.BODY = sh.querySelector(".body");
  },
  { katexCss: fs.readFileSync(path.join(ext, "vendor/katex/katex.min.css"), "utf8").replace(/@font-face\{[^}]*\}/g, "") }
);

// Every tag renderMd makes must open and close in order (crossed tags are "fixed" by the
// browser into something else), and the browser must build exactly the elements written.
const check = (inputs, live) =>
  page.evaluate(
    ({ inputs, live }) => {
      const OURS = ["p", "strong", "em", "del", "a", "sub", "sup", "ul", "ol", "li", "table", "tr", "td", "th", "pre", "code", "blockquote", "hr", "br", "bdi"];
      const VOID = new Set(["hr", "br"]);
      return inputs.map((src) => {
        const t0 = performance.now();
        let html;
        try {
          html = window.M.renderMd(src, live);
        } catch (e) {
          return { src, err: `threw ${e}` };
        }
        const ms = performance.now() - t0;
        const problems = [];
        if (typeof html !== "string") problems.push("not a string");
        if (/\u0000/.test(html)) problems.push("leaked a placeholder");
        if (/undefined/.test(html) && !/undefined/.test(src)) problems.push("says undefined");
        // our tags (outside KaTeX's own markup) open and close in order
        const plain = html.replace(/<span class="katex[\s\S]*?<\/annotation>[\s\S]*?(?=<\/span><\/span>)/g, "");
        const stack = [];
        for (const m of plain.matchAll(/<(\/?)([a-z0-9]+)\b[^>]*>/g)) {
          const [, close, tag] = m;
          if (!OURS.includes(tag) || VOID.has(tag)) continue;
          if (!close) stack.push(tag);
          else if (stack.pop() !== tag) {
            problems.push(`crossed or stray </${tag}>`);
            break;
          }
        }
        if (stack.length) problems.push(`unclosed <${stack.join("><")}>`);
        const tpl = document.createElement("template");
        tpl.innerHTML = html;
        for (const tag of OURS) {
          const written = (html.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length;
          const built = tpl.content.querySelectorAll(tag).length;
          if (written !== built) problems.push(`<${tag}>: wrote ${written}, browser built ${built}`);
        }
        if (tpl.content.querySelector("script, img, iframe, svg[onload], [onerror], [onload], style")) problems.push("unsafe element");
        for (const a of tpl.content.querySelectorAll("a")) {
          const names = a.getAttributeNames().join();
          if (!(live && !names) && (!/^https?:\/\//.test(a.getAttribute("href")) || names !== "href,target,rel" || a.rel !== "noopener noreferrer")) problems.push(`a link that isn't one: ${a.outerHTML.slice(0, 120)}`);
        }
        return { src: src.length > 80 ? src.slice(0, 80) + "…" : src, problems, ms };
      });
    },
    { inputs, live }
  );

const NASTY = [
  "",
  " ",
  "\n\n\n",
  "**unclosed bold",
  "unclosed *italic",
  "**bold *italic inside* still bold**",
  "*italic **bold inside** still italic*",
  "**a *b** c*",
  "*a **b* c**",
  "***both***",
  "** not bold **",
  "a * b * c and 2*3*4",
  "price $5 and $10",
  "unclosed $x^2 + y",
  "unclosed $$\\int_0^1",
  "\\[ unclosed display",
  "$$ $$",
  "$$",
  "$",
  "```",
  "```python\nprint('hi')\nx = 1 * 2 * 3",
  "text\n```js\nconst a = `b`;\n```\nmore **text**",
  "```\n<script>alert(1)</script>\n```",
  "`unclosed inline code",
  "``",
  "| a | b |\n|---|---|\n| 1 |",
  "| unclosed table row",
  "|",
  "||||",
  "- item\n  - nested\n1. one\n2) two\n\n3. three",
  "# Heading\n## **Bold heading**\n####### seven",
  "> a quote\n> more",
  "---",
  "a\n\n---\n\nb",
  "\u0000\u00001\u0000 placeholder",
  "\\$ \\* \\_ \\| \\` \\# \\\\",
  "<b>html</b> & \"quotes\" 'single'",
  "x".repeat(5000),
  "https://example.com/" + "very-long-path-segment/".repeat(40),
  "$" + "a+".repeat(400) + "b$",
  "$$\\begin{bmatrix}" + Array.from({ length: 30 }, (_, i) => Array.from({ length: 30 }, (_, j) => i * j).join(" & ")).join(" \\\\ ") + "\\end{bmatrix}$$",
  "| " + Array.from({ length: 40 }, (_, i) => `col${i}`).join(" | ") + " |\n|" + "---|".repeat(40) + "\n" + Array.from({ length: 200 }, (_, r) => "| " + Array.from({ length: 40 }, (_, i) => `${r}.${i}`).join(" | ") + " |").join("\n"),
  "$".repeat(3000),
  "*".repeat(3000),
  "`".repeat(3000),
  "|".repeat(3000),
  "_".repeat(3000),
  "\\(".repeat(2000),
  "$a".repeat(2000),
  "**a".repeat(2000),
  "[link](javascript:alert(1)) <img src=x onerror=alert(1)>",
  "[a](JaVaScRiPt:alert(1)) [b](data:text/html,<script>alert(1)</script>) [c]( vbscript:x ) [d](//evil.example)",
  '[x](https://a.example/"onmouseover="alert(1)) https://a.example/"onclick="alert(1) <https://a.example/\'"><script>>',
  "[**crossed](https://a.example) bold** and *[a*](https://b.example)*",
  "![picture](https://a.example/p.png) ![](x) !![](https://a.example)",
  "[](https://a.example) []() [a]() [a](<>) [a]( ) [[a]](https://a.example) [a][1]",
  "[".repeat(3000),
  "[a](".repeat(1500),
  "[a](" + "(a".repeat(1500) + " b",
  "[a](https://" + "(a".repeat(1500),
  "https://a.example/" + ")".repeat(3000),
  "https://".repeat(800),
  "> ".repeat(2000) + "deep",
  "- ".repeat(2000) + "deep",
  Array.from({ length: 200 }, (_, i) => " ".repeat(i * 2) + "- deeper").join("\n"),
  Array.from({ length: 200 }, (_, i) => " ".repeat(i * 3) + "1. deeper").join("\n"),
  "*a ".repeat(2000) + "b* ".repeat(2000),
  "_a **b ".repeat(1500),
  "~~a ".repeat(2000),
  "&lt;script&gt;alert(1)&lt;/script&gt; &#60;img src=x onerror=alert(1)&#62; &nbsp; &bogus;",
  "<br><BR/><sub>2</sub><sup onclick=x>3</sup><sub><script></sub>",
  "- \n-\n1.\n#\n>\n|\n```",
  "1. a\n\n\n\n      far\n b\n- c\n> q\n1) d",
  "$\\href{javascript:alert(1)}{x}$",
  "emoji 🧮 and RTL שלום and zero​width",
];
for (const live of [false, true]) {
  const res = await check(NASTY, live);
  for (const r of res) {
    if (r.err || r.problems.length) ok(false, `${live ? "live " : ""}renderMd(${JSON.stringify(r.src)}): ${r.err || r.problems.join("; ")}`);
  }
  ok(res.every((r) => !r.err && !r.problems.length), `${live ? "while streaming: " : ""}${res.length} odd inputs render without throwing or broken tags`);
  const slow = res.filter((r) => r.ms > 150);
  ok(!slow.length, `${live ? "while streaming: " : ""}each renders fast${slow.length ? ` (slow: ${slow.map((r) => `${JSON.stringify(r.src)} ${Math.round(r.ms)}ms`).join(", ")})` : ""}`);
}

// ---- an answer streaming in: every prefix renders, and nothing flashes raw ``` or $$ ----
const ANSWER = [
  "It's the **sign convention**: sagging-positive moment, so $M(x) = -P(L-x)$.",
  "",
  "$$EI\\,\\frac{d^2v}{dx^2} = M(x)$$",
  "",
  "In code:",
  "```python",
  "def M(x, P=1, L=2):",
  "    return -P * (L - x)",
  "```",
  "",
  "| x | M |",
  "|---|---|",
  "| 0 | -PL |",
  "| L | 0 |",
  "",
  "- *first* point",
  "- second point with `code`",
].join("\n");
const prefixes = Array.from({ length: ANSWER.length }, (_, i) => ANSWER.slice(0, i + 1));
const pres = await check(prefixes, true);
const badPrefix = pres.filter((r) => r.err || r.problems.length);
ok(!badPrefix.length, `every one of ${prefixes.length} streaming prefixes renders cleanly${badPrefix.length ? `: ${JSON.stringify(badPrefix[0])}` : ""}`);
const flashes = await page.evaluate((prefixes) => {
  const seen = [];
  for (const p of prefixes) {
    const d = document.createElement("div");
    d.innerHTML = window.M.renderMd(p, true);
    const text = d.textContent;
    if (/```/.test(text)) seen.push(["```", p.length]);
    if (/\$\$|\\\[/.test(text)) seen.push(["$$", p.length]);
  }
  return seen;
}, prefixes);
ok(!flashes.length, `while streaming, an open code fence or display formula never shows as raw text${flashes.length ? ` (${JSON.stringify(flashes.slice(0, 3))})` : ""}`);
// ...nor does any other mark, and what's shown only ever grows: no word disappears again
const RICH = [
  "## What it means",
  "It's the **sign convention** (see [Euler and Bernoulli](https://en.wikipedia.org/wiki/Euler%E2%80%93Bernoulli_beam_theory)), which is *only* a ~~rule~~ choice.",
  "",
  "1. **First point**",
  "   - a `sub` point",
  "   - another, with $E I$ in it",
  "2. Second, from https://example.com/beams.",
  "",
  "| Load | Moment |",
  "|:-----|-------:|",
  "| tip | **-PL** |",
  "| even | $-qL^2/2$ |",
  "",
  "> Mind the sign.",
  "",
  "---",
  "",
  "```js",
  "const m = -P * L;",
  "```",
  "",
  "Done.",
].join("\n");
const richPrefixes = Array.from({ length: RICH.length }, (_, i) => RICH.slice(0, i + 1));
const richBad = (await check(richPrefixes, true)).filter((r) => r.err || r.problems.length);
ok(!richBad.length, `an answer with everything in it: every one of ${richPrefixes.length} stages renders cleanly${richBad.length ? `: ${JSON.stringify(richBad[0])}` : ""}`);
const raw = await page.evaluate((prefixes) => {
  const seen = [];
  let before = "";
  for (const p of prefixes) {
    const d = document.createElement("div");
    d.innerHTML = window.M.renderMd(p, true);
    d.querySelectorAll(".tex-wait, .katex, .katex-display").forEach((e) => e.replaceWith(""));
    const code = [...d.querySelectorAll("pre")].map((e) => (e.remove(), e.textContent)).join("");
    const text = d.textContent;
    const mark = text.match(/\*|_|~|`|\||#|\[|\]|\$|<|>|https?|^-|\(ht/);
    if (mark) seen.push([mark[0], p.slice(-24)]);
    // (a letter less for a moment is fine: an address loses its "www." or its last dot)
    const all = text + code;
    if (all.length < before.length - 1) seen.push([`"${before.slice(-20)}" became "${all.slice(-20)}"`, p.slice(-24)]);
    before = all;
  }
  return seen;
}, richPrefixes);
ok(!raw.length, `...and no raw mark flashes by, no word disappears again${raw.length ? ` (${raw.length}: ${JSON.stringify(raw.slice(0, 5))})` : ""}`);

// ---- each kind of text, and what it becomes ----
const A = (to, words = to.replace(/^https?:\/\/(www\.)?/, "")) => `<a href="${to}" target="_blank" rel="noopener noreferrer">${words}</a>`;
const KINDS = [
  // lists
  ["points under a number", "1. First\n   - a\n   - b\n2. Second", "<ol><li>First<ul><li>a</li><li>b</li></ul></li><li>Second</li></ol>"],
  ["...indented by two", "1. First\n  - a\n    - deep\n  - b\n2. Second", "<ol><li>First<ul><li>a<ul><li>deep</li></ul></li><li>b</li></ul></li><li>Second</li></ol>"],
  ["...not indented at all, as models often write them", "1. **First**\n- a\n- b\n2. **Second**\n- c", "<ol><li><strong>First</strong><ul><li>a</li><li>b</li></ul></li><li><strong>Second</strong><ul><li>c</li></ul></li></ol>"],
  ["...with blank lines between", "1. First\n\n   - a\n\n   - b\n\n2. Second", "<ol><li>First<ul><li>a</li><li>b</li></ul></li><li>Second</li></ol>"],
  ["steps in points", "- Morning\n  1. up\n  2. out\n- Night", "<ul><li>Morning<ol><li>up</li><li>out</li></ol></li><li>Night</li></ul>"],
  ["indented by four", "* a\n    * b\n        * c\n* d", "<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>"],
  ["a second paragraph in a point", "1. One\n\n   More on it.\n2. Two", "<ol><li>One<p>More on it.</p></li><li>Two</li></ol>"],
  ["a line that belongs to its point", "1. **One**\nWhat it is.\n2. **Two**\nWhat that is.", "<ol><li><strong>One</strong><br>What it is.</li><li><strong>Two</strong><br>What that is.</li></ol>"],
  ["code in a point", "1. Run:\n   ```sh\n   ls\n     -a\n   ```\n2. Look", "<ol><li>Run:<pre><code>ls\n  -a</code></pre></li><li>Look</li></ol>"],
  ["...not indented", "1. Run:\n```\nls\n```\n2. Look", "<ol><li>Run:<pre><code>ls</code></pre></li><li>Look</li></ol>"],
  ["numbers go on after something in between", "1. One\n\nA word.\n\n2. Two", '<ol><li>One</li></ol><p>A word.</p><ol start="2"><li>Two</li></ol>'],
  ["a number left out stays left out", "3. c\n5. e\n6. f", '<ol start="3"><li>c</li><li value="5">e</li><li>f</li></ol>'],
  ["1. 1. 1. counts up", "1. a\n1. b\n1. c", "<ol><li>a</li><li>b</li><li>c</li></ol>"],
  ["text after a list", "- a\n- b\n\nAfter.", "<ul><li>a</li><li>b</li></ul><p>After.</p>"],
  ["a list right under its line", "Two things:\n- a\n- b", "<p>Two things:</p><ul><li>a</li><li>b</li></ul>"],
  ["things to tick off", "- [ ] open\n- [x] done", "<ul><li>☐ open</li><li>☑ done</li></ul>"],
  ["a year is no list", "1999. A good year", "<p>1999. A good year</p>"],
  // tables
  ["a table", "| a | b |\n|---|--:|\n| 1 | 2 |", '<table><tr><th>a</th><th class="r">b</th></tr><tr><td>1</td><td class="r">2</td></tr></table>'],
  ["...without its outer lines", "a | b\n--- | :-:\n1 | 2\n\nafter", '<table><tr><th>a</th><th class="c">b</th></tr><tr><td>1</td><td class="c">2</td></tr></table><p>after</p>'],
  ["...with bold, code and a formula in it", "| a | b |\n|---|---|\n| **x** | `a|b` |", "<table><tr><th>a</th><th>b</th></tr><tr><td><strong>x</strong></td><td><code>a|b</code></td></tr></table>"],
  ["...a cell with two lines, one with a |, one missing", "| a | b |\n|---|---|\n| 1<br>2 | x \\| y |\n| 3 |", "<table><tr><th>a</th><th>b</th></tr><tr><td>1<br>2</td><td>x | y</td></tr><tr><td>3</td><td></td></tr></table>"],
  ["...right under a line of text", "So:\n| a | b |\n|---|---|\n| 1 | 2 |\nDone.", "<p>So:</p><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table><p>Done.</p>"],
  ["|x| is no table", "|x| is never negative\n\n|x|", "<p>|x| is never negative</p><p>|x|</p>"],
  // quotes, lines, headings, lines of text
  ["a quote with a list in it", "> Said:\n> - a\n> - b\n\nAfter", "<blockquote><p>Said:</p><ul><li>a</li><li>b</li></ul></blockquote><p>After</p>"],
  ["a line between parts, none at the end", "a\n\n---\n\nb\n\n---", "<p>a</p><hr><p>b</p>"],
  ["headings are bold lines", "# One\n## **Two** ##\n**Three**\ntext", '<p class="h"><strong>One</strong></p><p class="h"><strong>Two</strong></p><p><strong>Three</strong><br>text</p>'],
  ["lines of one paragraph", "Roses are red,\\\nviolets  \nare blue", "<p>Roses are red,<br>violets<br>are blue</p>"],
  // marks
  ["bold, italic, both, crossed out", "**b** *i* ***bi*** _i_ __Both of them__ ~~no~~", "<p><strong>b</strong> <em>i</em> <em><strong>bi</strong></em> <em>i</em> <strong>Both of them</strong> <del>no</del></p>"],
  ["italic in bold, bold in italic", "**a *b*** and *a **b** c* and **a *b* c**", "<p><strong>a <em>b</em></strong> and <em>a <strong>b</strong> c</em> and <strong>a <em>b</em> c</strong></p>"],
  ["bold right against its word", "**Note:**so. **重点：**内容", "<p><strong>Note:</strong>so. <strong>重点：</strong>内容</p>"],
  ["a * or _ that's only a character", "2*3*4, 2 * 3, x**2 + y**2, snake_case_name, __init__, 5* hotel, a_b", "<p>2*3*4, 2 * 3, x**2 + y**2, snake_case_name, __init__, 5* hotel, a_b</p>"],
  ["tags never cross", "**a *b** c*", "<p><strong>a *b</strong> c*</p>"],
  ["small letters below and above", "H<sub>2</sub>O, x<sup>2</sup>, <b>x</b>", "<p>H<sub>2</sub>O, x<sup>2</sup>, &lt;b&gt;x&lt;/b&gt;</p>"],
  ["a formula typed without its signs", "x^2 + y^2 = r^2, 10^-3 m/s^2, e^(-x) and 2^n, x_1 and H_2O", "<p>x<sup>2</sup> + y<sup>2</sup> = r<sup>2</sup>, 10<sup>-3</sup> m/s<sup>2</sup>, e<sup>-x</sup> and 2<sup>n</sup>, x<sub>1</sub> and H<sub>2</sub>O</p>"],
  ["...and what isn't one", "`x^2`, a ^ b, ^_^, file_1, my_x_1, [^a], a^b@c.d, v_1.2, USB_2, PIN_1", "<p><code>x^2</code>, a ^ b, ^_^, file_1, my_x_1, [^a], a^b@c.d, v_1.2, USB_2, PIN_1</p>"],
  ["...all of it, never half", "x^0.5, x^-1.5, |x|^2, e^-x, e^-kt, log_2(8), ∫_0^1, x^2+y", "<p>x<sup>0.5</sup>, x<sup>-1.5</sup>, |x|<sup>2</sup>, e<sup>-x</sup>, e<sup>-kt</sup>, log<sub>2</sub>(8), ∫<sub>0</sub><sup>1</sup>, x<sup>2</sup>+y</p>"],
  ["...in chemistry", "CO_2, C_6H_12O_6, Ca^2+, Na^+ and SO_4^2-.", "<p>CO<sub>2</sub>, C<sub>6</sub>H<sub>12</sub>O<sub>6</sub>, Ca<sup>2+</sup>, Na<sup>+</sup> and SO<sub>4</sub><sup>2-</sup>.</p>"],
  ["keys, underlined, marked", "Press <kbd>Ctrl</kbd>+<kbd>C</kbd>, <u>now</u>, ==this== and <mark>that</mark>", "<p>Press <code>Ctrl</code>+<code>C</code>, <u>now</u>, <strong>this</strong> and <strong>that</strong></p>"],
  ["...only when it's that", "a == b == c, if x==1 or y==2, `==a==`, <u onclick=x>y</u>", "<p>a == b == c, if x==1 or y==2, <code>==a==</code>, &lt;u onclick=x&gt;y&lt;/u&gt;</p>"],
  ["footnotes", "It grew.[^1]\n\n[^1]: A report", "<p>It grew.<sup>1</sup></p><p><sup>1</sup> A report</p>"],
  ["a quote that's a tip", "> [!TIP]\n> Rest well", "<blockquote><p><strong>Tip</strong><br>Rest well</p></blockquote>"],
  ["&nbsp; and the like", "a&nbsp;b &lt;br&gt; AT&T R&D;", "<p>a&nbsp;b &lt;br&gt; AT&amp;T R&amp;D;</p>"],
  // links
  ["a link", "See [Beam theory](https://a.example/b_(c)?x=1&y=2 \"Title\").", `<p>See ${A("https://a.example/b_(c)?x=1&amp;y=2", "Beam theory")}.</p>`],
  ["...in bold, with bold in it", "**[Euler](https://a.example)** [*x* `y`](https://b.example)", `<p><strong>${A("https://a.example", "Euler")}</strong> ${A("https://b.example", "<em>x</em> <code>y</code>")}</p>`],
  ["a bare address, without the dot after it", "From https://www.a.example/some_page_here/. And (www.b.example), <https://c.example/x>", `<p>From ${A("https://www.a.example/some_page_here/", "a.example/some_page_here")}. And (${A("https://www.b.example", "b.example")}), ${A("https://c.example/x")}</p>`],
  ["a long address is shown short", `https://a.example/${"x".repeat(80)}`, `<p>${A(`https://a.example/${"x".repeat(80)}`, `a.example/${"x".repeat(41)}…`)}</p>`],
  ["an address reads as people write it", "https://de.wikipedia.org/wiki/Tr%C3%A4ger", `<p>${A("https://de.wikipedia.org/wiki/Tr%C3%A4ger", "de.wikipedia.org/wiki/Träger")}</p>`],
  ["a picture is a link to it, by its description", "![A beam](https://a.example/b.png)", `<p>${A("https://a.example/b.png", "A beam")}</p>`],
  ["what's no web page keeps only its words", "[here](#part-2), [run](javascript:alert(1)), [file](sandbox:/mnt/x.csv)", "<p>here, run, file</p>"],
  ["f[i](x) is no link", "f[i](x) and a[0](1) and [see below] and [1, 2](3)", "<p>f[i](x) and a[0](1) and [see below] and [1, 2](3)</p>"],
  ["an address in code stays code", "`https://a.example`", "<p><code>https://a.example</code></p>"],
  // code
  ["code with ticks in it, a fence right after a word", "``a`b`` and this: ```js\nx = 1\n```\nafter", "<p><code>a`b</code> and this:</p><pre><code>x = 1</code></pre><p>after</p>"],
  ["a fence closed at the end of its last line", "```\na\nb```\n\nafter", "<pre><code>a\nb</code></pre><p>after</p>"],
  // languages that read from right to left
  ["an answer in Arabic", "مرحبًا **بالعالم**.\n\n## عنوان\n\n1. أولًا\n   - تفصيل\n2. ثانيًا\n\n> اقتباس", '<p dir="rtl">مرحبًا <strong>بالعالم</strong>.</p><p class="h" dir="rtl"><strong>عنوان</strong></p><ol dir="rtl"><li>أولًا<ul><li>تفصيل</li></ul></li><li>ثانيًا</li></ol><blockquote dir="rtl"><p>اقتباس</p></blockquote>'],
  ["...in Hebrew, starting with English names", "TCP/IP (Transmission Control Protocol) הוא אוסף של פרוטוקולים שמאפשרים למחשבים לדבר זה עם זה.", '<p dir="rtl">TCP/IP (Transmission Control Protocol) הוא אוסף של פרוטוקולים שמאפשרים למחשבים לדבר זה עם זה.</p>'],
  ["...with a point, a cell and a sentence in English", "الأوامر التالية تكفي هنا:\n\n- اضغط الزر\n- Press **Enter**.\n\n| الحمل | Load |\n|---|---|\n| ثقيل | 5 kN |\n\nPress Enter to go on.", '<p dir="rtl">الأوامر التالية تكفي هنا:</p><ul dir="rtl"><li>اضغط الزر</li><li><bdi dir="ltr">Press <strong>Enter</strong>.</bdi></li></ul><table dir="rtl"><tr><th>الحمل</th><th><bdi dir="ltr">Load</bdi></th></tr><tr><td>ثقيل</td><td><bdi dir="ltr">5 kN</bdi></td></tr></table><p>Press Enter to go on.</p>'],
  ["an Arabic word in an English answer", "The word السواحل means *coasts*.\n\n- السواحل: coasts, plural\n- البحر: the sea", "<p>The word السواحل means <em>coasts</em>.</p><ul><li>السواحل: coasts, plural</li><li>البحر: the sea</li></ul>"],
  ["an Arabic sentence in an English answer", "He wrote:\n\nهذه جملة كاملة بالعربية.\n\nThat is all, and the rest of this answer is in English.", '<p>He wrote:</p><p dir="rtl">هذه جملة كاملة بالعربية.</p><p>That is all, and the rest of this answer is in English.</p>'],
];
const kinds = await page.evaluate((K) => K.map(([, src]) => window.M.renderMd(src)), KINDS);
KINDS.forEach(([name, , want], i) => ok(kinds[i] === want, `${name}${kinds[i] === want ? "" : `\n      is     ${kinds[i]}\n      wanted ${want}`}`));
const cleanKinds = (await check(KINDS.map(([, src]) => src))).filter((r) => r.err || r.problems.length);
ok(!cleanKinds.length, `...every tag opened is closed, every link safe${cleanKinds.length ? `: ${JSON.stringify(cleanKinds[0])}` : ""}`);
// ...and none of their signs show while the answer arrives
const half = await page.evaluate(() => {
  const s = "Press <kbd>Ctrl</kbd> or <u>now</u>, ==this one== and H<sub>2</sub>O.[^1]\n\n> [!TIP]\n> Rest";
  return [...s].map((_, i) => MarginMd.md(s.slice(0, i + 1), { live: true })).filter((h) => /&lt;|==|\[/.test(h));
});
ok(!half.length, `no half-written sign while it arrives${half.length ? `: ${half.slice(0, 4).join("  ")}` : ""}`);
// small raised letters in a note's quote don't push its lines apart
const tall = await page.evaluate(() => {
  const d = document.body.appendChild(document.createElement("div"));
  d.innerHTML = `<style>${MarginMd.css}</style><div class="quote" style="font: 13px/18px sans-serif">${MarginMd.line("x^2 and H_2O")}</div>`;
  const h = d.lastChild.getBoundingClientRect().height;
  d.remove();
  return h;
});
ok(tall === 18, `a quote with x² in it is as tall as any other (${tall})`);
// Margin's own pages: headings are headings; into a document, formulas go as written
ok((await page.evaluate(() => MarginMd.md("## A\n### B", { levels: true }) + MarginMd.md("## A"))) === "<h3>A</h3><h4>B</h4><h4>A</h4>", "on Margin's own pages a heading is a heading");
ok((await page.evaluate(() => MarginMd.md("It costs $5 and $10, $x<y$ \\[z\\]", { tex: true }))) === "<p>It costs $5 and $10, $x&lt;y$ $$z$$</p>", "for a document, formulas stay as written and prices stay prices");

// a formula where nothing can be typeset: as you'd type it, or its TeX where that can't be
{
  const same = (a, b) => a.normalize("NFC") === b.normalize("NFC");
  const inWords = (list) => page.evaluate((list) => list.map((t) => MarginMd.inWords(`\\(${t}\\)`)), list);
  const got = await inWords(FORMULAS.map(([t]) => t));
  const off = FORMULAS.map(([t, want], i) => (same(got[i], want) ? "" : `\n      ${t}\n      is     ${got[i]}\n      wanted ${want}`)).filter(Boolean);
  ok(!off.length, `${FORMULAS.length} formulas read as you'd type them${off.length ? `, ${off.length} don't:${off.slice(0, 8).join("")}` : ""}`);
  const kept = await inWords(ONLY_TEX);
  ok(ONLY_TEX.every((t, i) => kept[i] === `\\(${t}\\)`), `what can't be typed stays TeX (${kept.join(", ")})`);
  const rest = await page.evaluate(() => MarginMd.inWords("It costs $5 and $10, $x^2$ too: `$a$` and\n```\n$b^2$\n```\n$c^2$"));
  ok(rest === "It costs $5 and $10, x² too: `$a$` and\n```\n$b^2$\n```\nc²", `prices and code are left alone (${JSON.stringify(rest)})`);
  // cut off anywhere, or nonsense: never an error, never a wait
  const odd = await page.evaluate((all) => {
    const bits = ["{", "}", "\\frac", "\\left(", "\\right)", "^", "_", "&", "\\\\", "\\begin{cases}", "\\end{cases}", "\\sqrt[", "]", "|", "\\", "x", "2", " ", "\\text{", "\\hat"];
    let seed = 7;
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    const list = all.flatMap((t) => Array.from({ length: t.length }, (_, i) => t.slice(0, i)));
    for (let i = 0; i < 4000; i++) list.push(Array.from({ length: 1 + rnd(14) }, () => bits[rnd(bits.length)]).join(""));
    let slowest = 0;
    for (const t of list) {
      const t0 = performance.now();
      let s;
      try {
        s = MarginMd.plain(`$$${t}$$`);
      } catch (e) {
        return { t, e: String(e) };
      }
      slowest = Math.max(slowest, performance.now() - t0);
      if (typeof s !== "string" || /undefined|\[object|NaN|\u0000/.test(s)) return { t, s };
    }
    return { n: list.length, slowest: Math.round(slowest) };
  }, FORMULAS.map(([t]) => t));
  ok(odd.n > 8000 && odd.slowest < 120, `...cut off anywhere or nonsense, a formula never fails (${JSON.stringify(odd)})`);
}

// ---------- copying out of a note ----------
{
  // copies what is selected in a note with this answer, as Ctrl+C would
  await page.evaluate(() => {
    const root = window.A.getRootNode();
    MarginMd.copying(root);
    root.querySelector(".card").classList.add("picking"); // (as when you press in it)
    window.copyOf = (src, from, to, end) => {
      window.A.innerHTML = window.M.renderMd(src);
      const r = document.createRange();
      const find = (words, after) => {
        const w = document.createTreeWalker(window.A, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes(words)) return [n, n.data.indexOf(words) + (after ? words.length : 0)];
      };
      if (!from) r.selectNodeContents(window.A);
      else if (typeof from === "string" && !to) r.selectNodeContents(window.A.querySelector(from));
      else r.setStart(...find(from)), r.setEnd(...find(to, true));
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      const e = new ClipboardEvent("copy", { bubbles: true, composed: true, cancelable: true, clipboardData: new DataTransfer() });
      window.A.dispatchEvent(e);
      const out = { text: e.clipboardData.getData("text/plain"), html: e.clipboardData.getData("text/html"), ours: e.defaultPrevented };
      s.removeAllRanges();
      window.A.innerHTML = "";
      return out;
    };
  });
  const BOX = ' border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse"';
  const NOTE = "The deflection is $\\delta = \\frac{PL^3}{3EI}$, so it's **eight *times*** bigger.\n\n$$M(x) = -P(L - x)$$\n\n1. Find $M$ first.\n2. Then `integrate`:\n   - once\n   - twice\n3. Done.";
  const COPIES = [
    ["a line with a formula", [NOTE, "p"], "The deflection is δ = PL³/(3EI), so it's eight times bigger.", "The deflection is δ = PL³/(3EI), so it's <strong>eight <em>times</em></strong> bigger."],
    ["...starting in the middle of the formula: all of it", [NOTE, "E", "bigger"], "δ = PL³/(3EI), so it's eight times bigger", "δ = PL³/(3EI), so it's <strong>eight <em>times</em></strong> bigger"],
    ["a few words of a bold part stay bold", [NOTE, "igh", "tim"], "ight tim", "<strong>ight <em>tim</em></strong>"],
    ["a whole answer: lines, a formula of its own, a list in a list", [NOTE], "The deflection is δ = PL³/(3EI), so it's eight times bigger.\n\nM(x) = -P(L - x)\n\n1. Find M first.\n2. Then integrate:\n   - once\n   - twice\n3. Done.", "<p>The deflection is δ = PL³/(3EI), so it's <strong>eight <em>times</em></strong> bigger.</p><p>M(x) = -P(L - x)</p><ol><li>Find M first.</li><li>Then <code>integrate</code>:<ul><li>once</li><li>twice</li></ul></li><li>Done.</li></ol>"],
    ["part of a list keeps its numbers", [NOTE, "integrate", "Do"], "2. integrate:\n   - once\n   - twice\n3. Do", '<ol start="2"><li><code>integrate</code>:<ul><li>once</li><li>twice</li></ul></li><li>Do</li></ol>'],
    ["...a point in it has none", [NOTE, "Find", "first"], "Find M first", "Find M first"],
    ["a table goes into a spreadsheet, or a table in a document", ["| Load | $\\delta$ |\n|---|--:|\n| Point $P$ | $\\frac{PL^3}{3EI}$ |\n| Even | a<br>b |", "table"], "Load\tδ\nPoint P\tPL³/(3EI)\nEven\ta b", `<table${BOX}><tr><th>Load</th><th align="right">δ</th></tr><tr><td>Point P</td><td align="right">PL³/(3EI)</td></tr><tr><td>Even</td><td align="right">a<br>b</td></tr></table>`],
    ["code as it is, a quote, a link", ["```\nif x:\n    y = 1\n\n    z = 2\n```\n\n> One\n>\n> Two\n\nSee [the *notes*](https://a.example/n), https://a.example/a-page and `f(x)`."], "if x:\n    y = 1\n\n    z = 2\n\n> One\n>\n> Two\n\nSee the notes, https://a.example/a-page and f(x).", '<pre><code>if x:\n    y = 1\n\n    z = 2</code></pre><blockquote><p>One</p><p>Two</p></blockquote><p>See <a href="https://a.example/n">the <em>notes</em></a>, <a href="https://a.example/a-page">a.example/a-page</a> and <code>f(x)</code>.</p>'],
    ["several lines of a formula", ["So:\n\n$$\\begin{aligned} a &= b^2 \\\\ c &= d \\end{aligned}$$\n\nand on."], "So:\n\na = b²\nc = d\n\nand on.", "<p>So:</p><p>a = b²<br>c = d</p><p>and on.</p>"],
    ["what can't be typed comes as TeX", ["Here $\\widehat{ABC}$ goes."], "Here $\\widehat{ABC}$ goes.", "Here $\\widehat{ABC}$ goes."],
    ["an answer in Arabic", ["العزم **سالب** ($M < 0$).\n\n- أولًا"], "العزم سالب (M < 0).\n\n- أولًا", '<p dir="rtl">العزم <strong>سالب</strong> (M &lt; 0).</p><ul dir="rtl"><li>أولًا</li></ul>'],
  ];
  for (const [name, args, text, html] of COPIES) {
    const got = await page.evaluate((args) => window.copyOf(...args), args);
    got.html = got.html.replace(/&#39;/g, "'");
    ok(got.ours && got.text === text && got.html === html, `copying: ${name}${got.text === text ? "" : `\n      is     ${JSON.stringify(got.text)}\n      wanted ${JSON.stringify(text)}`}${got.html === html ? "" : `\n      is     ${got.html}\n      wanted ${html}`}`);
  }
  // nothing selected in it, or a text field: the browser's own copy
  const own = await page.evaluate(() => {
    const field = document.createElement("input");
    window.BODY.append(field);
    const fire = (el) => {
      const e = new ClipboardEvent("copy", { bubbles: true, composed: true, cancelable: true, clipboardData: new DataTransfer() });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    getSelection().removeAllRanges();
    const none = fire(window.A);
    window.A.innerHTML = "<p>words</p>";
    getSelection().selectAllChildren(window.A);
    const inField = fire(field);
    field.remove();
    window.A.innerHTML = "";
    return { none, inField };
  });
  ok(!own.none && !own.inField, "copying: with nothing selected, or in a text field, the browser does it");
}

// the line a note is about is no Markdown: it reads as it does on the page
ok((await page.evaluate(() => MarginMd.line("1. a *b* `c` [d](https://a.example) <e> $5"))) === "1. a *b* `c` [d](https://a.example) &lt;e&gt; $5", "the line a note is about reads as it is on the page");

// ...and code you asked about is kept, and shown, as code: whatever is in it
{
  const codes = ["x = 1", "const $a = $('#b'), c = $d;", "`a ${b}`", "say ``x``", "`", " indented", "def f(x):\n    return x", "```\nx\n```", "a\n"];
  const back = await page.evaluate((l) => l.map((s) => [s, MarginMd.codeIn(MarginMd.asCode(s))]), codes);
  ok(back.every(([s, t]) => s === t), "a line of code comes back as it was, ticks, spaces and all", back.filter(([s, t]) => s !== t));
  const not = await page.evaluate(() => ["`a` and `b`", "a `b`", "``", "```", "", null, "`x`y", "plain", "`a``"].map((q) => MarginMd.codeIn(q)));
  ok(not.every((t) => t === null), "...and words with some code in them aren't taken for code", not);
  const said = await page.evaluate(() => {
    const { asCode, line, plain } = MarginMd;
    const js = asCode("const $a = $('#b'), c = $d;");
    return { line: line(js), plain: plain(js), lines: plain(asCode("a = 1\n  b = $c$")), cut: line(asCode("x".repeat(50)), { max: 10 }), text: line("a <b> cdefghij", { max: 10 }), short: line("a <b>", { max: 10 }) };
  });
  ok(said.line === `<code dir="ltr">const $a = $(&#39;#b&#39;), c = $d;</code>` && said.plain === "const $a = $('#b'), c = $d;" && said.lines === "a = 1 b = $c$", "...it's shown as code, and its $ are no formula", said);
  ok(said.cut === `<code dir="ltr">${"x".repeat(9)}…</code>` && said.text === "a &lt;b&gt; cde…" && said.short === "a &lt;b&gt;", "...a long one is cut where the page asks for it", said);
}

// which way a title or a question reads, and how many words there are, also where nothing is between them
const texts = await page.evaluate(() => {
  const M = MarginMd;
  return {
    dir: ["لماذا العزم سالب؟", "מה זה TCP?", "كتاب (kitāb): book", "Why?", "What does “السواحل” mean?", "¿Por qué?", "$\\text{سالب}$", "負の理由", "", null].map((t) => (M.dir(t) ? "rtl" : "ltr")).join(" "),
    words: ["Why is it negative", "  one ", "", null, "力矩", "力矩为负的原因", "モーメントが負になる理由", "คณิตศาสตร์เป็นวิชาที่ยาก", "모멘트가 음수인 이유", "عزم الانحناء", "5 kN"].map(M.wordsIn),
    bare: ["“Why it's negative.”", "「負の理由」。", "«Le moment»", "U.S. beams", "यह क्या है।"].map(M.bare).join(" | "),
  };
});
ok(texts.dir === "rtl rtl rtl ltr ltr ltr ltr ltr ltr ltr", `a title in Arabic or Hebrew reads from right to left, an English one with such a word in it doesn't (${texts.dir})`);
const [en, one, none, nil, zh1, zh, ja, th, ko, ar, unit] = texts.words;
ok(en === 4 && one === 1 && !none && !nil && ko === 3 && ar === 2 && unit === 2 && zh1 <= 2 && zh >= 3 && ja >= 4 && th >= 3, `words are counted in Chinese, Japanese and Thai too, which write no spaces (${texts.words.join(", ")})`);
ok(texts.bare === "Why it's negative | 負の理由 | Le moment | U.S. beams | यह क्या है", `a title loses the quotes around it and the full stop after it, in any language (${texts.bare})`);

// an Arabic answer as it's drawn: it starts at the right, its numbers and its quote's line stand
// there, the first column too, and formulas, code and English names read from left to right
const RTL = "لأن الحمل يثني الكمرة إلى الأسفل يكون العزم **سالبًا** ($M < 0$).\n\n1. استخدم `a - b` كما هو.\n2. ثانيًا\n\n> اقتباس قصير\n\n| الحمل | الهبوط |\n|---|---|\n| ثقيل | كبير |\n\n```\nx = 1\n```\n\n$$a + b$$";
const drawn = await page.evaluate((src) => {
  window.A.innerHTML = window.M.renderMd(src);
  const box = window.A.getBoundingClientRect();
  const at = (node, from, to) => {
    const r = document.createRange();
    r.setStart(node, from);
    r.setEnd(node, to);
    return r.getBoundingClientRect();
  };
  const letters = (el, ...texts) => {
    const walk = document.createTreeWalker(el, 4);
    const out = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const t of texts) if (n.data.includes(t) && !out[texts.indexOf(t)]) out[texts.indexOf(t)] = at(n, n.data.indexOf(t), n.data.indexOf(t) + t.length);
    return out;
  };
  const q = (s) => window.A.querySelector(s);
  const first = at(q("p").firstChild, 0, 2);
  const li = at(q("li").firstChild, 0, 2);
  const [m, less] = letters(q("p .katex-html"), "M", "<");
  const [a, b] = letters(q("li code"), "a", "b");
  const [th1, th2] = [...window.A.querySelectorAll("th")].map((e) => e.getBoundingClientRect());
  const quote = q("blockquote");
  const pre = at(q("pre code").firstChild, 0, 1);
  return {
    first: Math.round(box.right - first.right),
    numbers: Math.round(box.right - li.right),
    formula: m.left < less.left,
    code: a.left < b.left,
    columns: th1.left > th2.left,
    line: getComputedStyle(quote).borderRightWidth + " " + getComputedStyle(quote).borderLeftWidth,
    pre: Math.round(pre.left - q("pre").getBoundingClientRect().left),
    wide: window.BODY.scrollWidth - window.BODY.clientWidth,
  };
}, RTL);
ok(drawn.first <= 1, `an Arabic answer starts at the right edge of the note (${drawn.first} px from it)`);
ok(drawn.numbers >= 18 && drawn.numbers <= 26, `...its numbers stand at the right of their points (${drawn.numbers} px for them)`);
ok(drawn.columns && drawn.line === "2px 0px", `...the first column of a table and a quote's line are at the right (${drawn.columns}, ${drawn.line})`);
ok(drawn.formula && drawn.code && drawn.pre < 20, `...and formulas and code still read from left to right (${drawn.formula}, ${drawn.code}, ${drawn.pre} px in)`);
ok(drawn.wide === 0, `...without anything to scroll sideways (${drawn.wide} px)`);
// while it arrives: it doesn't turn around again and again
const turns = await page.evaluate((T) => T.map((src) => {
  const seen = [];
  for (let i = 1; i <= src.length; i++) {
    const d = document.createElement("div");
    d.innerHTML = window.M.renderMd(src.slice(0, i), true);
    const p = d.querySelector("p");
    const to = p && (p.getAttribute("dir") || "ltr");
    if (to && seen[seen.length - 1] !== to) seen.push(to);
  }
  return seen.join(" ");
}), [RTL, "TCP/IP (Transmission Control Protocol) הוא אוסף של פרוטוקולים שמאפשרים למחשבים לדבר זה עם זה.", "The word السواحل means coasts, and البحر is the sea."]);
ok(turns.join(" | ") === "rtl | ltr rtl | ltr", `while an answer arrives, it settles on one side (${turns.join(" | ")})`);

// why no answer came, above a button that says "Try again": no sentence breaks off
const said = await page.evaluate((T) => T.map((t) => MarginMd.problem(t)), [
  "ChatGPT says you've hit a limit: \"x\". Wait until it resets, then try again.",
  "It never started writing: open the ChatGPT tab to see, or try again.",
  "Claude didn't write an answer. Try again.",
  "Claude is busy right now. Try again in a moment.",
  "ChatGPT got stuck sending your question. (editor: x)",
]);
ok(said.join(" | ") === "ChatGPT says you've hit a limit: \"x\". Wait until it resets. | It never started writing: open the ChatGPT tab to see. | Claude didn't write an answer. | Claude is busy right now. Try again in a moment. | ChatGPT got stuck sending your question. (editor: x)", `why no answer came reads as whole sentences (${said.join(" | ")})`);

// ---- an answer still arriving: what's there already stays where it is ----
const stays = await page.evaluate((prefixes) => {
  const el = document.createElement("div");
  document.body.append(el);
  let first = null;
  let link = null;
  let li = null;
  const lost = [];
  let same = 0;
  for (const p of prefixes) {
    const html = window.M.renderMd(p, true);
    MarginMd.show(el, html);
    const t = document.createElement("div");
    t.innerHTML = html;
    if (t.innerHTML === el.innerHTML) same++;
    else if (lost.length < 3) lost.push(`differs at ${JSON.stringify(p.slice(-20))}: ${el.innerHTML.slice(-120)} / ${t.innerHTML.slice(-120)}`);
    first = first || el.querySelector("p strong");
    link = link || el.querySelector("a[href]");
    li = li || el.querySelector("li");
    // something selected in the first line, from the moment it's complete
    if (p.endsWith("means") && first) getSelection().selectAllChildren(first);
    if (first && !first.isConnected) lost.push("the heading was made anew"), (first = null);
    if (link && !link.isConnected) lost.push("the link was made anew"), (link = null);
    if (li && !li.isConnected) lost.push("the first point was made anew"), (li = null);
  }
  const picked = String(getSelection());
  el.remove();
  return { same, n: prefixes.length, lost, picked, had: !!(first && link && li) };
}, richPrefixes);
ok(stays.same === stays.n && stays.had && !stays.lost.length, `while an answer arrives, what's there stays in place (${stays.same} of ${stays.n} stages right${stays.lost.length ? `; ${stays.lost.slice(0, 3).join(" · ")}` : ""})`);
ok(stays.picked === "What it means", `...and what you selected in it stays selected (${JSON.stringify(stays.picked)})`);

// a finished answer with a fence that never closed still reads as code
// slightly broken TeX from a model still comes out typeset, not as raw source
for (const [src, what] of [
  ["$\\frac{a}{b$", "an unclosed brace"],
  ["$\\frac{1}{2}}$", "a stray closing brace"],
  ["$\\\\frac{1}{2}$", "doubled backslashes"],
  ["$\\left( x + 1$", "a \\left with no \\right"],
  ["$x ≤ 2 · y$", "Unicode signs"],
]) {
  const html = await page.evaluate((s) => window.M.renderMd(s), src);
  ok(/class="katex/.test(html) && !/tex-src/.test(html), `broken TeX is repaired: ${what} (${src})`);
}
ok(await page.evaluate(() => /<pre><code>x = 1/.test(window.M.renderMd("```\nx = 1"))), "a code fence that never closed still shows as code");
ok(await page.evaluate(() => /<strong>bold <em>it<\/em> on<\/strong>/.test(window.M.renderMd("**bold *it* on**"))), "italic inside bold");
ok(await page.evaluate(() => /<blockquote>/.test(window.M.renderMd("> quoted"))), "> quotes are quotes");

// ---- nothing is wider than the note ----
const WIDE = {
  "a long word": "Supercalifragilistic".repeat(12),
  "a long URL": "See https://example.com/" + "a-very-long-path/".repeat(20) + "?q=1 for more.",
  "inline code": "Use `" + "someVeryLongIdentifierName_".repeat(8) + "` here.",
  "a code block": "```\n" + "const x = someFunction(argumentOne, argumentTwo, argumentThree, argumentFour);\n".repeat(3) + "```",
  "a wide table": "| " + Array.from({ length: 14 }, (_, i) => `column ${i}`).join(" | ") + " |\n|" + "---|".repeat(14) + "\n| " + Array.from({ length: 14 }, (_, i) => `value${i}`).join(" | ") + " |",
  "a long inline formula": "So $" + Array.from({ length: 30 }, (_, i) => `x_{${i}}`).join("+") + "$ in the end.",
  "a long unbreakable inline formula": "So $\\underbrace{" + "a".repeat(80) + "}_{n}$ in the end.",
  "a long display formula": "$$" + Array.from({ length: 40 }, (_, i) => `x_{${i}}`).join("+") + "$$",
  "a long word in a point": "- Supercalifragilistic" + "expialidocious".repeat(12) + "\n  - and `" + "someVeryLongIdentifierName_".repeat(8) + "`",
  "a wide table in a point": "1. So:\n   | " + Array.from({ length: 14 }, (_, i) => `column ${i}`).join(" | ") + " |\n   |" + "---|".repeat(14) + "\n   | " + Array.from({ length: 14 }, (_, i) => `value${i}`).join(" | ") + " |",
  "a wide matrix": "$$\\begin{pmatrix}" + Array.from({ length: 3 }, () => Array.from({ length: 20 }, (_, j) => j * 1000).join(" & ")).join(" \\\\ ") + "\\end{pmatrix}$$",
};
for (const [name, md] of Object.entries(WIDE)) {
  const r = await page.evaluate((md) => {
    window.A.innerHTML = window.M.renderMd(md);
    const box = window.BODY.getBoundingClientRect();
    // what sticks out past the note's text column (scrolling boxes inside are fine)
    let worst = 0;
    for (const el of window.A.querySelectorAll("*")) {
      let p = el.parentElement;
      let clipped = false;
      while (p && p !== window.A) {
        const o = getComputedStyle(p).overflowX;
        if (o === "auto" || o === "scroll" || o === "hidden") {
          clipped = true;
          break;
        }
        p = p.parentElement;
      }
      if (clipped) continue;
      const o = getComputedStyle(el).overflowX;
      const r = el.getBoundingClientRect();
      if (o === "auto" || o === "scroll") worst = Math.max(worst, r.right - (box.right - 14));
      else worst = Math.max(worst, r.right - (box.right - 14));
    }
    return { worst: Math.round(worst), bodyScroll: window.BODY.scrollWidth - window.BODY.clientWidth };
  }, md);
  ok(r.worst <= 1 && r.bodyScroll <= 1, `${name} stays inside the note (sticks out ${r.worst}px, note scrolls sideways ${r.bodyScroll}px)`);
}
// Formulas in a sentence, in notes of many widths: in one piece, the bracket or full stop that
// touches them on the same line. One wider than a note may break, but not inside its brackets.
{
  const r = await page.evaluate(() => {
    const SHORT = ["M(x) = -P(L - x)", "E = mc^2", "\\frac{PL^3}{3EI}", "x", "\\int_0^L (L-x)\\,dx"];
    const LONG = ["f(x) = a_0 + a_1x + a_2x^2 + a_3x^3 + a_4x^4 + a_5x^5 + a_6x^6 + a_7x^7", "S = 2\\pi r(h + r) + 4(a + b)(c - d) + 3(x + y)"];
    const seen = { cut: [], alone: [], brackets: [], out: [], broke: 0 };
    const at = (n, i) => {
      const g = document.createRange();
      g.setStart(n, i);
      g.setEnd(n, i + 1);
      return g.getBoundingClientRect();
    };
    for (const f of [...SHORT, ...LONG]) {
      window.A.innerHTML = window.M.renderMd(`Hogging moments count as negative here, so $${f}$. Then again, ($${f}$) and so on, "$${f}$", which is why it bends.\n\n- It's **$${f}$**.`);
      const nodes = [];
      for (let w = document.createTreeWalker(window.A, 4), n; (n = w.nextNode()); ) if (!n.parentElement.closest(".katex-mathml")) nodes.push(n);
      for (let w = 200; w <= 320; w += 6) {
        window.A.style.width = `${w}px`;
        const right = window.A.getBoundingClientRect().right;
        for (const k of window.A.querySelectorAll(".katex")) {
          const parts = [...k.querySelectorAll(".base")];
          const b = parts.map((e) => e.getBoundingClientRect());
          const newLine = (i) => i > 0 && b[i].left < b[i - 1].left;
          const breaks = b.filter((_, i) => newLine(i)).length;
          if (breaks && SHORT.includes(f)) seen.cut.push(`${f} at ${w}`);
          else seen.broke += breaks;
          if (b.some((x) => x.right > right + 1)) seen.out.push(`${f} at ${w}`);
          let deep = 0;
          parts.forEach((e, i) => {
            if (deep > 0 && newLine(i)) seen.brackets.push(`${f} at ${w}`);
            deep += e.querySelectorAll('[class="mopen"]').length - e.querySelectorAll('[class="mclose"]').length;
          });
          const mine = nodes.filter((n) => k.contains(n));
          const next = nodes[nodes.indexOf(mine.at(-1)) + 1];
          const before = nodes[nodes.indexOf(mine[0]) - 1];
          if (next && /^[.,)"]/.test(next.data) && at(next, 0).left < b.at(-1).left) seen.alone.push(`${next.data[0]} after ${f} at ${w}`);
          if (before && /[("]$/.test(before.data) && at(before, before.data.length - 1).left > b[0].right) seen.alone.push(`${before.data.at(-1)} before ${f} at ${w}`);
        }
      }
    }
    window.A.style.width = "";
    return seen;
  });
  const few = (l) => (l.length ? ` (${l.length}: ${l.slice(0, 3).join("; ")})` : "");
  ok(!r.cut.length, `a formula in a sentence is never cut in two${few(r.cut)}`);
  ok(!r.alone.length, `its bracket, quote mark or full stop is on the same line${few(r.alone)}`);
  ok(r.broke > 0 && !r.brackets.length && !r.out.length, `one wider than the note goes on in the next line, not in the middle of its brackets${few(r.brackets)}${few(r.out)}`);
}
// A formula too wide for a narrow note, also in a point: its own line scrolls, never the note.
// Words written as a formula are words: they go on in the next line.
{
  const r = await page.evaluate(async () => {
    const root = "\\sqrt{(x_1 - x_2)^2 + (y_1 - y_2)^2 + (z_1 - z_2)^2 + \\epsilon}";
    const card = window.BODY.closest(".card");
    card.style.width = "248px";
    window.MarginMd.show(window.A, window.M.renderMd(`The distance is $${root}$, so.\n\n- First $${root}$, then more.\n- Second, short.\n  1. Under it: $${root}$.\n- Short: $x$.`));
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); // (what doesn't fit is marked in the next frame)
    const lines = [...window.A.querySelectorAll(".katex")].filter((k) => k.dataset.tex === root).map((k) => k.closest("p"));
    const own = lines.map((p) => !!p && p.scrollWidth > p.clientWidth && getComputedStyle(p).overflowX === "auto" && getComputedStyle(p).maskImage !== "none");
    const note = window.BODY.scrollWidth - window.BODY.clientWidth;
    const plain = !window.A.querySelector(":scope > ul > li:last-child p");
    window.A.innerHTML = window.M.renderMd("So $\\text{where every load on the beam is counted only once}$.\n\n- And $\\text{the same words, but in a point of a list}$.");
    const words = window.BODY.scrollWidth - window.BODY.clientWidth;
    const inLine = [...window.A.querySelectorAll("p")].every((p) => p.scrollWidth <= p.clientWidth);
    card.style.width = "340px";
    return { own, note, plain, words, inLine, said: window.A.innerText };
  });
  ok(r.own.length === 3 && r.own.every(Boolean) && r.note <= 0 && r.plain, `a formula too wide for the note: only its own line scrolls, fading at the edge (${JSON.stringify([r.own, r.note, r.plain])})`);
  ok(r.words <= 0 && r.inLine && /counted only once\./.test(r.said), `words written as a formula go on in the next line (${r.words}px too wide)`);
}
// A formula on a line of its own, too long for a narrow note: it goes on in the next line after an
// = or a ⟹ (in a long sum after a +), so its result is in sight. With room it stays on one line.
{
  const r = await page.evaluate(() => {
    const card = window.BODY.closest(".card");
    const at = (f, w) => {
      card.style.width = `${w}px`;
      window.A.innerHTML = window.M.renderMd(`So:\n\n$$${f}$$\n\nDone.`);
      const d = window.A.querySelector(".katex-display");
      const b = [...d.querySelectorAll(".base")];
      const box = b.map((e) => e.getBoundingClientRect());
      const ends = b.filter((_, i) => i < b.length - 1 && box[i + 1].left < box[i].left).map((e) => e.textContent.replace(/[\s\u200b]/g, "").slice(-1));
      let deep = 0;
      const inside = b.some((e, i) => ((deep += e.querySelectorAll('[class="mopen"]').length - e.querySelectorAll('[class="mclose"]').length), deep > 0 && i < b.length - 1 && box[i + 1].left < box[i].left));
      return { over: d.scrollWidth - d.clientWidth, ends: ends.join(""), inside };
    };
    const F = {
      "a result after ⟹": "\\frac{d}{dx}\\left(ax^2 + bx + c\\right) = 2ax + b = 0 \\implies x = -\\frac{b}{2a}",
      "a row of =": "\\sigma = \\frac{M y}{I} = \\frac{12 \\cdot 10^6 \\cdot 150}{4.5 \\cdot 10^7} = 40\\ \\mathrm{N/mm^2} < 235\\ \\mathrm{N/mm^2}",
      "a long sum": "S = a_1 + a_2 + a_3 + a_4 + a_5 + a_6 + a_7 + a_8 + a_9 + a_{10}",
      "= inside brackets": "P(A = 1, B = 2, C = 3, D = 4) = P(A = 1) P(B = 2)",
    };
    const out = Object.entries(F).map(([n, f]) => [n, at(f, 248), at(f, 700)]);
    card.style.width = "340px";
    return out;
  });
  for (const [name, narrow, roomy] of r)
    ok(narrow.over <= 0 && /^[=<>⟹+]+$/.test(narrow.ends) && !narrow.inside && roomy.over <= 0 && !roomy.ends, `a long formula goes on in the next line, whole and in sight: ${name} (${JSON.stringify([narrow, roomy])})`);
}
// Reactions too: after the arrow, in a long side after a +, and before a remark like "ΔH = …".
// Where there's room they look exactly as KaTeX draws them.
{
  const r = await page.evaluate(() => {
    const card = window.BODY.closest(".card");
    const at = (f, w) => {
      card.style.width = `${w}px`;
      window.A.innerHTML = window.M.renderMd(`So:\n\n$$${f}$$\n\nDone.`);
      const d = window.A.querySelector(".katex-display");
      const b = [...d.querySelectorAll(".base")];
      const box = b.map((e) => e.getBoundingClientRect());
      const last = (e) => (e.lastElementChild.previousElementSibling?.matches(".x-arrow") ? "→" : /^[12]em$/.test(e.lastElementChild.style.marginRight) ? "_" : e.textContent.replace(/[\s\u200b]/g, "").slice(-1));
      const ends = b.filter((_, i) => i < b.length - 1 && box[i + 1].left < box[i].left).map(last).join("");
      return { over: d.scrollWidth - d.clientWidth, ends, wide: Math.round(box.at(-1).right - box[0].left), text: d.querySelector(".katex-html").textContent };
    };
    const F = {
      "an ion too many": ["\\ce{MnO4- + 8H+ + 5Fe^{2+} -> Mn^{2+} + 5Fe^{3+} + 4H2O}", "→"],
      "both ways": ["\\ce{CH3COOH + H2O <=> CH3COO^- + H3O^+}", "→"],
      "with its heat": ["\\ce{N2(g) + 3H2(g) <=>[Fe][450\\,°C] 2NH3(g)} \\quad \\Delta H = -92\\ \\text{kJ/mol}", "_"],
      "an arrow with words": ["6\\,\\mathrm{CO_2(g)} + 6\\,\\mathrm{H_2O(l)} \\xrightarrow{\\text{light}} \\mathrm{C_6H_{12}O_6(aq)} + 6\\,\\mathrm{O_2(g)}", "→"],
      "a long side": ["\\ce{A2B3C4 + D2E3F4 + G2H3I4 + J2K3L4 + M2N3O4 -> P}", "+"],
    };
    const out = Object.entries(F).map(([n, [f, end]]) => {
      const narrow = at(f, 248);
      const roomy = at(f, 700);
      window.A.innerHTML = katex.renderToString(f, { displayMode: true, output: "html" });
      const b = [...window.A.querySelectorAll(".base")].map((e) => e.getBoundingClientRect());
      const same = Math.abs(roomy.wide - (b.at(-1).right - b[0].left)) < 1.5 && roomy.text === window.A.querySelector(".katex-html").textContent;
      return { n, over: narrow.over, ends: narrow.ends, right: narrow.ends.includes(end), roomy: roomy.over <= 0 && !roomy.ends, same };
    });
    card.style.width = "340px";
    return out;
  });
  for (const x of r) ok(x.over <= 0 && x.right && x.roomy && x.same, `a long reaction goes on in the next line, whole and in sight: ${x.n} (${JSON.stringify(x)})`);
}
// Crossed-out formulas show their line, and code that goes on in the next line does it at a / or
// a dot, with its rounded edges on both lines. Its text stays the same (for copying).
{
  const r = await page.evaluate(() => {
    const card = window.BODY.closest(".card");
    card.style.width = "248px";
    const path = "/Users/you/Library/Application Support/App/config.json";
    window.A.innerHTML = window.M.renderMd(`No: ~~$\\sin(2x) = \\cos(2x)$~~\n\nThe file is at \`${path}\`, not in \`a/b\`.`);
    const struck = [...window.A.querySelectorAll("del .katex .base")].map((e) => getComputedStyle(e).backgroundImage);
    const code = window.A.querySelector("code");
    const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    let last = null;
    let ch = "";
    const cuts = [];
    for (let n; (n = walk.nextNode()); )
      for (let i = 0; i < n.length; i++) {
        const g = document.createRange();
        g.setStart(n, i);
        g.setEnd(n, i + 1);
        const top = Math.round(g.getBoundingClientRect().top);
        if (last !== null && top > last + 5) cuts.push(ch);
        last = top;
        ch = n.data[i];
      }
    const out = { struck, cuts: cuts.join(""), same: code.textContent === path, edges: getComputedStyle(code).webkitBoxDecorationBreak, short: window.A.querySelectorAll("code")[1].innerHTML };
    card.style.width = "340px";
    return out;
  });
  ok(r.struck.length > 0 && r.struck.every((b) => b.includes("gradient")), `a crossed-out formula is shown crossed out (${JSON.stringify(r.struck).slice(0, 80)})`);
  ok(r.cuts && /^[/. ]+$/.test(r.cuts) && r.same && r.short === "a/b", `a long path goes on in the next line after a / or a dot, its text unchanged (${JSON.stringify(r)})`);
  ok(r.edges === "clone", `code over two lines keeps its rounded edges (${r.edges})`);
}
// Answers full of formulas, sign by sign, in a narrow note: no $ flashes by, nothing shown goes away
// again, and the note only ever grows. (A price keeps its $.)
{
  const T = [
    "It depends on the **boundary conditions**:\n\n1. **Fixed end:** $v(0) = 0$ and $v'(0) = 0$\n2. **Free end:** $M(L) = 0$, $V(L) = P$\n3. **Pinned:** $v = 0$, $M = 0$\n\n**Tip:** draw the shape first.",
    "Yes. Take the derivative and set it to zero:\n\n$$\\frac{d}{dx}\\left(ax^2 + bx + c\\right) = 2ax + b = 0 \\implies x = -\\frac{b}{2a}$$\n\nThis is the **vertex**, the lowest point if $a > 0$.",
    "1. Start with the equation:\n\n   $$EI\\frac{d^2v}{dx^2} = M(x)$$\n\n2. Integrate once:\n\n   $$EI\\frac{dv}{dx} = \\int M(x)\\,dx + C_1$$\n\n3. Use $v'(0)=0$, so $C_1 = 0$.\n\n✅ **Done**",
    "Your step is **wrong**: you forgot the chain rule.\n\n~~$\\frac{d}{dx}\\sin(2x) = \\cos(2x)$~~\n\n$$\\frac{d}{dx}\\sin(2x) = 2\\cos(2x)$$\n\nThe inner function $2x$ gives the extra **2**.",
    "| Feature | TCP | UDP | Best for |\n|---|:-:|:-:|---|\n| Reliable | ✅ | ❌ | Files, web pages |\n| Fast | ❌ | ✅ | Games, video calls |\n\n**Bottom line:** need every byte? TCP.",
    "The integral is \\(\\int_0^1 x^2\\,dx = \\tfrac{1}{3}\\).\n\n\\[\n\\sigma = \\frac{M y}{I} = \\frac{12 \\cdot 10^6 \\cdot 150}{4.5 \\cdot 10^7} = 40\\ \\mathrm{N/mm^2} < 235\\ \\mathrm{N/mm^2}\n\\]\n\nSo it holds.",
    "$$\\begin{aligned}\n2x + 3 &= 7 \\\\\n2x &= 4 \\\\\nx &= 2\n\\end{aligned}$$\n\nCheck: $2 \\cdot 2 + 3 = 7$ ✓",
    "The matrix $A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$ has determinant $\\det A = 1\\cdot4 - 2\\cdot3 = -2$, so it's *invertible*.",
    "It costs $20 a month, or $200 a year. That's $40 less.",
  ];
  const r = await page.evaluate((T) => {
    const card = window.BODY.closest(".card");
    const busy = card.classList.contains("busy");
    card.classList.add("busy");
    card.style.width = "248px";
    const a = window.A;
    const seen = [];
    for (const t of T) {
      let high = 0;
      let long = 0;
      for (let i = 1; i <= t.length; i++) {
        a.innerHTML = window.M.renderMd(t.slice(0, i), i < t.length);
        const c = a.cloneNode(true);
        c.querySelectorAll(".katex-mathml").forEach((e) => e.replaceWith(""));
        const x = c.textContent;
        const h = Math.round(a.getBoundingClientRect().height);
        const at = t.slice(Math.max(0, i - 20), i);
        if (/\\[a-zA-Z([]|\*\*|~~|\$(?!\d)/.test(x) || (!t.includes("costs") && x.includes("$"))) seen.push(["raw", at]);
        if (h < high - 2) seen.push([`${high}→${h}px`, at]);
        if (x.length < long - 3) seen.push(["gone", at]);
        high = h;
        long = x.length;
      }
      if (t.includes("costs") && !a.textContent.includes("$20 a month, or $200 a year. That's $40 less.")) seen.push(["price", a.textContent]);
    }
    if (!busy) card.classList.remove("busy");
    card.style.width = "340px";
    return seen;
  }, T);
  ok(!r.length, `answers with formulas arrive without a flash or a jump (${r.length}: ${JSON.stringify(r.slice(0, 6))})`);
}
// Where a note goes on, it fades: exactly there, always. (Margin marks what doesn't fit.)
{
  const css = fs.readFileSync(path.join(ext, "vendor/katex/katex.min.css"), "utf8");
  const faces = (css.match(/@font-face\{[^}]*\}/g) || []).join("\n").replace(/url\([^)]*fonts\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(ext, "vendor/katex/fonts", f)).toString("base64")})`);
  const r = await page.evaluate(async (faces) => {
    const root = window.BODY.closest(".root");
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const draw = (a, s, live) => window.MarginMd.show(a, window.M.renderMd(s, live));
    const note = () => {
      const c = document.createElement("div");
      c.className = "card";
      c.style.cssText = "width:340px;position:relative;animation:none";
      c.innerHTML = `<div class="head"><div class="title">T</div></div><div class="body"><div class="turns"><div class="a"></div></div></div><div class="foot"><div class="queue"></div><div class="field"><input></div></div>`;
      root.append(c);
      return c;
    };
    const fades = (el) => getComputedStyle(el).maskImage !== "none";
    const over = (el) => el.scrollWidth > el.clientWidth + 1;
    const out = {};
    // a wide formula you've scrolled, while the answer goes on under it
    let c = note();
    const a = c.querySelector(".a");
    const wide = "$$\\sqrt{(x_1 - x_2)^2 + (y_1 - y_2)^2 + (z_1 - z_2)^2 + (w_1 - w_2)^2 + (v_1 - v_2)^2}$$";
    draw(a, `Hi.\n\n${wide}\n\nmore`, true);
    await wait(80);
    const k = a.querySelector(".katex-display");
    k.scrollLeft = 30;
    draw(a, `Hi.\n\n${wide}\n\nmore and more`, true);
    const now = a.querySelector(".katex-display");
    out.arriving = { over: over(now), same: now === k, left: now.scrollLeft, fades: fades(now) };
    c.remove();
    // a table from right to left that fits
    c = note();
    draw(c.querySelector(".a"), "| اسم | قيمة |\n|---|---|\n| حمل | قوة |");
    await wait(80);
    const t = c.querySelector("table");
    out.rtl = { over: over(t), rtl: getComputedStyle(t).direction === "rtl", fades: fades(t) };
    c.remove();
    // a note you made as high as its text, then a question waits under it: less room for the text
    c = note();
    draw(c.querySelector(".a"), "A line of words that says something here. ".repeat(8));
    await wait(80);
    c.classList.add("sized");
    c.style.height = `${c.offsetHeight + 4}px`;
    await wait(80);
    const b = c.querySelector(".body");
    const before = fades(b);
    c.querySelector(".queue").innerHTML = "<button>Next question</button>";
    await wait(80);
    out.sized = { before, over: b.scrollHeight > b.clientHeight + 1, fades: fades(b) };
    c.remove();
    // the formulas' own letters load after the note is drawn: wider ones
    const cards = Array.from({ length: 34 }, (_, i) => {
      const n = note();
      draw(n.querySelector(".a"), `Text.\n\n$$\\sqrt{${"xyabMgh".repeat(9).slice(0, i + 26)}}$$\n\nMore.`);
      return n.querySelector(".katex-display");
    });
    await wait(120);
    const was = cards.map(over);
    const st = document.createElement("style");
    st.textContent = faces;
    document.head.append(st);
    await wait(150);
    await document.fonts.ready;
    await wait(150);
    out.fonts = { grew: cards.filter((k, i) => over(k) && !was[i]).length, wrong: cards.filter((k) => over(k) !== fades(k)).length };
    st.remove();
    for (const k of cards) k.closest(".card").remove();
    return out;
  }, faces);
  ok(r.arriving.over && r.arriving.same && r.arriving.left === 30 && r.arriving.fades, `a wide formula you've scrolled stays as it is while the answer goes on (${JSON.stringify(r.arriving)})`);
  ok(r.rtl.rtl && !r.rtl.over && !r.rtl.fades, `a right-to-left table that fits doesn't fade (${JSON.stringify(r.rtl)})`);
  ok(!r.sized.before && r.sized.over && r.sized.fades, `less room for the text in a note you sized: it fades where it goes on (${JSON.stringify(r.sized)})`);
  ok(r.fonts.grew > 0 && !r.fonts.wrong, `formulas that get wider once their letters load fade too (${JSON.stringify(r.fonts)})`);
}
ok(!errors.length, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
await browser.close();
