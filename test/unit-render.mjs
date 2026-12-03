// How a note's answer is drawn, on odd and hostile input: renderMd (copied out of
// src/content.js at run time) with the real KaTeX and Margin's real styles, in a plain page.
//  - never throws, never takes long, never leaves broken or crossed tags
//  - every prefix of an answer (as it streams in) renders, and an open ``` fence or $$ doesn't flash raw text
//  - long words, URLs, tables, code and formulas stay inside a note's width
// Run: node test/unit-render.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const content = fs.readFileSync(path.join(ext, "src/content.js"), "utf8");
const slice = (from, to) => {
  const a = content.indexOf(from);
  const b = content.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`marker not found: ${a < 0 ? from : to}`);
  return content.slice(a, b);
};
const SRC = [
  slice("  const norm = ", "  const h = "),
  slice("  // ---------- markdown + math rendering for notes", "  // ---------- state ----------"),
  "return { renderMd, quoteHtml };",
].join("\n");

const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
await page.addScriptTag({ path: path.join(ext, "vendor/katex/katex.min.js") });
await page.addScriptTag({ path: path.join(ext, "src/ui-css.js") });
await page.evaluate(
  ({ src, katexCss }) => {
    window.M = new Function(src)();
    // a real note: Margin's styles in a shadow root, 340px wide (the narrowest a note gets)
    const host = document.createElement("div");
    document.body.appendChild(host);
    const sh = host.attachShadow({ mode: "open" });
    sh.innerHTML = `<style>${katexCss}${window.MarginCSS}</style><div class="root"><div class="card" style="width:340px;position:relative"><div class="body"><div class="turns"><div class="a"></div></div></div></div></div>`;
    window.A = sh.querySelector(".a");
    window.BODY = sh.querySelector(".body");
  },
  { src: SRC, katexCss: fs.readFileSync(path.join(ext, "vendor/katex/katex.min.css"), "utf8").replace(/@font-face\{[^}]*\}/g, "") }
);

// Every tag renderMd makes must open and close in order (crossed tags are "fixed" by the
// browser into something else), and the browser must build exactly the elements written.
const check = (inputs, live) =>
  page.evaluate(
    ({ inputs, live }) => {
      const OURS = ["p", "strong", "em", "ul", "ol", "li", "table", "tr", "td", "th", "pre", "code", "blockquote", "hr"];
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
        if (tpl.content.querySelector("script, img, iframe, svg[onload], [onerror], [onload], a, style")) problems.push("unsafe element");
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
ok(!errors.length, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
await browser.close();
