// The website's page for shared links (docs/share.html) shows notes with Margin's own code.
// GitHub Pages serves only docs/, so docs/share/ holds a copy. After changing src/md.js,
// src/share-link.js or vendor/katex: node scripts/site.mjs (test/check.mjs says when it's needed).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// [file in docs/share/, what it should hold] for each
export function siteFiles(root) {
  const read = (f) => fs.readFileSync(path.join(root, f));
  const css = read("vendor/katex/katex.min.css").toString().replaceAll("chrome-extension://__MSG_@@extension_id__/vendor/katex/", "");
  const fonts = [...new Set([...css.matchAll(/url\((fonts\/[\w-]+\.woff2)\)/g)].map((m) => m[1]))];
  return [
    ["md.js", read("src/md.js")],
    ["share-link.js", read("src/share-link.js")],
    ["katex.min.js", read("vendor/katex/katex.min.js")],
    ["mhchem.min.js", read("vendor/katex/contrib/mhchem.min.js")],
    ["katex.min.css", Buffer.from(css)],
    ["KATEX-LICENSE.txt", read("vendor/katex/LICENSE")],
    ...fonts.map((f) => [f, read(`vendor/katex/${f}`)]),
  ];
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [f, data] of siteFiles(root)) {
    const to = path.join(root, "docs/share", f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, data);
  }
  console.log("docs/share/ is up to date");
}
