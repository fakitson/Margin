// Review script (not part of the test suite): feeds hostile model output through
// Margin's own renderer (src/md.js, with the real bundled KaTeX) and checks that nothing
// executable comes out.
// Run: node test/review-xss.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = { console, URL, Intl };
sandbox.globalThis = sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ["vendor/katex/katex.min.js", "vendor/katex/contrib/mhchem.min.js", "src/md.js"]) vm.runInContext(fs.readFileSync(path.join(here, "..", f), "utf8"), sandbox);
const { md, line } = sandbox.MarginMd;

const attacks = [
  "<img src=x onerror=alert(1)>",
  "<script>alert(1)</script>",
  "**<svg onload=alert(1)>**",
  "`<b>x</b>` and ```\n<iframe src=javascript:alert(1)>\n```",
  "$\\href{javascript:alert(1)}{click}$",
  "$$\\url{javascript:alert(1)}$$",
  "$\\htmlData{x=1}{y}$ $\\class{x}{y}$ $\\includegraphics{https://evil/x.png}$",
  "\u00000\u0000 and \u00005\u0000 placeholder injection",
  "- <a href=javascript:alert(1)>x</a>\n1. \"quoted\" 'single' & amp",
  "# <img src=x onerror=alert(1)>",
  "[link](javascript:alert(1))",
  "$<img src=x onerror=alert(1)>$",
  "\\(<img src=x onerror=alert(1)>\\)",
  "*a **b* c** <em>",
  "$x$<img src=x onerror=alert(1)>$y$",
];
const bad = /<(script|img|iframe|svg|object|embed|a)\b|\son\w+\s*=|(href|src)\s*=\s*["']?\s*javascript:|<style|url\(/i;
let fails = 0;
for (const a of attacks) {
  for (const [name, fn] of [["an answer", (s) => md(s)], ["an answer arriving", (s) => md(s, { live: true })], ["a quote", (s) => line(s)]]) {
    const out = fn(a);
    // text content is fine: only flag the pattern when it appears as real markup (not &lt;...)
    const markup = out.replace(/&lt;[^]*?&gt;/g, "").replace(/<annotation[^]*?<\/annotation>/g, "");
    const hit = markup.match(bad);
    if (hit) {
      fails++;
      console.log(`FLAG ${name}: ${JSON.stringify(a)}\n   -> ${hit[0]} in ${markup.slice(Math.max(0, hit.index - 80), hit.index + 80)}`);
    }
    if (/undefined/.test(out) && !/undefined/.test(a)) console.log(`NOTE ${name}: ${JSON.stringify(a)} renders "undefined": ${out.slice(0, 160)}`);
  }
}
console.log(fails ? `${fails} suspicious outputs` : "no executable markup came out of renderMd/quoteHtml");
