// Formulas on websites: double-click a line with a formula that MathJax 3 or MathML drew, and the
// box shows the whole line, the assistant gets the formula, and the note finds its line again.
// Run: node test/e2e-web-math.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CSS, LINES, MATHML } from "./mathjax3.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.resolve(here, "..");
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-math-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions; // ("every website", as if you'd said yes)
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-math-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const R = String.raw;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGE = `<!doctype html><meta charset="utf-8"><title>Beams</title><style>${CSS}
body{font:17px/28px Georgia,serif;margin:0}main{width:640px;margin:40px 0 300px 120px}</style><main><h1>Beams</h1>${LINES.join("")}<p id="ml">The mean is <math><mfrac><mrow><msub><mi>x</mi><mn>1</mn></msub><mo>+</mo><msub><mi>x</mi><mn>2</mn></msub></mrow><mn>2</mn></mfrac></math> for two of them.</p></main>`;
// one that's wider than the text: in a line it wraps (KaTeX keeps a copy for screen readers that
// doesn't), on a line of its own it scrolls sideways, as long code does
const katex = createRequire(import.meta.url)(path.join(here, "../vendor/katex/katex.min.js"));
const SUM = Array.from({ length: 14 }, (_, i) => `a_{${i}}x_{${i}}`).join(" + ");
const WIDE = `<!doctype html><meta charset="utf-8"><title>Sums</title><style>${fs.readFileSync(path.join(here, "../vendor/katex/katex.min.css"), "utf8")}
body{font:17px/28px Georgia,serif;margin:0}main{width:560px;margin:40px 0 300px 60px}.far{overflow-x:auto}pre{font:14px/20px monospace}</style><main><h1>Sums</h1><p id="in">In words the whole sum is ${katex.renderToString(SUM)} and that's all.</p>
<div class="far" id="own">${katex.renderToString(`${SUM} + ${SUM.replace(/a/g, "b")}`, { displayMode: true })}</div><p>Some text between the two of them.</p><pre class="far" id="code"><code>total = 0
for beam in beams: total = total + beam.length * beam.width * beam.height * density_of(beam.material) * gravity * safety
print(total)</code></pre></main>`;
// a long list of references in two columns; the 70th or so starts in one and goes on in the next
const REFS = Array.from({ length: 140 }, (_, i) => `<li>Miller, J. (${1900 + i}). "On the slope of beam number ${i}, and how it was measured in the field over many years". <i>Journal of Beams${i % 9 ? "" : " and other things that bend under a load in some way or other, sooner or later"}</i>.</li>`).join("");
const COLUMNS = `<!doctype html><meta charset="utf-8"><title>References</title><style>body{font:14px/21px sans-serif;margin:0}main{width:760px;margin:30px 0 300px 40px}ol{columns:2;column-gap:32px;margin:0}</style><main><h1>References</h1><ol>${REFS}</ol></main>`;
// text wrapped by hand: a .txt file as the browser shows it, and an old page with a <br> per line
const WRAPPED = `3.1.  How a tide is measured

   A gauge on the pier writes down the height of the water every six
   minutes, day and night. The numbers are sent ashore by radio, where
   somebody (usually a machine) throws out the ones that a passing boat
   has spoiled. What is left over is called the clean record.

   o  A float rises and falls in a pipe that is open only at the bottom,
      so that waves are kept out and only the slow tide comes in.
   o  A sensor on the sea floor weighs the water that is above it now.

   for h in heights: total = total + clean(h) * weight[station] * 60
   print(total / number_of_heights, station, "metres above the datum")

   The sea is calm tonight and slow
   The moon lies fair upon the straits

   Station          Height          Hours
   North pier       2.41            06:12
`;
const TXT = `<!doctype html><html><head><meta charset="utf-8"><title>tides.txt</title></head><body><pre style="word-wrap: break-word; white-space: pre-wrap;">${WRAPPED}</pre></body></html>`;
const OLD = `<!doctype html><meta charset="utf-8"><title>Tides</title><body style="font:16px serif;margin:30px"><h1>Tides</h1>
The moon pulls on the water, and the water on the near side of<br>
the earth is pulled the hardest. That is why there is a bulge of<br>
water under the moon, and another one on the far side.<br>
<br>
Harbour Office for the Northern Coast and Islands<br>
Pier Road 14, second floor, ring twice please<br>
</body>`;
// styles of a site that could hide Margin, or move it
const ODD = { "/hides": ":empty,:not(:defined){display:none!important;visibility:hidden!important;opacity:0!important}", "/moved": "html{position:relative;margin:32px 0 0 24px!important}" }; // (the second: WordPress's own bar)
const odd = (css) => `<!doctype html><meta charset="utf-8"><title>Tides</title><style>body{font:18px/1.6 sans-serif;margin:40px;width:620px}${css}</style><h1>Tides</h1>${"<p>The moon pulls on the water, and the water follows it around.</p>".repeat(30)}`;
const asked = [];
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  if (host === "maths.example") return res.writeHead(200, { "content-type": "text/html" }), res.end(req.url === "/wide" ? WIDE : req.url === "/columns" ? COLUMNS : req.url === "/txt" ? TXT : req.url === "/old" ? OLD : ODD[req.url] ? odd(ODD[req.url]) : PAGE);
  if (host !== "claude.ai") return res.writeHead(404), res.end();
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const p = new URL(req.url, "https://claude.ai").pathname;
    const json = (o) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
    if (!p.startsWith("/api/")) return res.writeHead(200, { "content-type": "text/html" }), res.end("<!doctype html><title>Claude</title>");
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (!p.endsWith("/completion")) return json(req.method === "POST" ? { uuid: JSON.parse(body || "{}").uuid || "side" } : {});
    asked.push(JSON.parse(body).prompt);
    const ev = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    res.writeHead(200, { "content-type": "text/event-stream" });
    ev({ type: "message_start", message: { uuid: `a-${asked.length}` } });
    ev({ type: "content_block_delta", delta: { type: "text_delta", text: `Because the wall holds it. That's answer ${asked.length}.` } });
    ev({ type: "message_stop" });
    res.end();
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;

let failed = 0;
const ok = (c, name, info) => {
  if (!c) failed++;
  console.log(`${c ? "PASS" : "FAIL"}  ${name}${c || info === undefined ? "" : `  ${JSON.stringify(info).slice(0, 700)}`}`);
};
const until = async (f, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) if (await f()) return true;
  return false;
};

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-web-math-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP maths.example:443 ${to},MAP claude.ai:443 ${to},MAP * ~NOTFOUND`],
});
try {
  // ---------- MathML, written as LaTeX ----------
  const lab = await ctx.newPage();
  for (const f of ["vendor/katex/katex.min.js", "src/mathml.js"]) if (fs.existsSync(path.join(ext, f))) await lab.addScriptTag({ path: path.join(ext, f) });
  const wrong = await lab.evaluate((all) => all.map(([t, m, want]) => {
    const d = document.createElement("div");
    d.innerHTML = m;
    const got = globalThis.MarginMathML ? MarginMathML(d.firstElementChild) : "";
    let drawn = false;
    try {
      katex.renderToString(got, { throwOnError: true, strict: false });
      drawn = !!got;
    } catch {}
    return got === want && drawn ? null : [t, got, want];
  }).filter(Boolean), MATHML);
  ok(!wrong.length, `MathML: ${MATHML.length} formulas are read as they were written, and can all be drawn`, wrong.slice(0, 4));
  const deep = await lab.evaluate(() => Promise.race(["munder", "mover", "munderover", "mmultiscripts", "msup", "mfrac"].map((k) => {
    const d = document.createElement("div");
    d.innerHTML = `<math>${`<${k}>`.repeat(24)}<mi>x</mi>${`<mo>-</mo><mo>-</mo></${k}>`.repeat(24)}</math>`;
    const t = performance.now();
    if (globalThis.MarginMathML) MarginMathML(d.firstElementChild);
    return performance.now() - t;
  }).sort((a, b) => b - a)));
  ok(deep < 300, "...also one inside the other inside the other, in no time", deep);
  await lab.close();

  // ---------- double-click such a line ----------
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true, web: true, summaryChip: false }));
  const page = await ctx.newPage();
  await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "margin-page")));
  await page.goto("https://maths.example/");
  await page.waitForSelector("margin-page", { state: "attached", timeout: 8000 }).catch(() => {});
  await pause(400);
  const spot = (n, word) => page.evaluate(([n, word]) => {
    const el = [...document.querySelectorAll("main > :not(h1)")][n];
    let b = (el.querySelector("mjx-math, math") || el).getBoundingClientRect();
    if (word) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t; (t = w.nextNode()); ) {
        const i = t.data.indexOf(word);
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(t, i);
        r.setEnd(t, i + word.length);
        b = r.getBoundingClientRect();
        break;
      }
    }
    return [b.left + b.width / 2, b.top + b.height / 2];
  }, [n, word]);
  const box = () => page.evaluate(() => {
    const q = document.querySelector("margin-page")?.shadowRoot.querySelector(".card.asking .quote");
    if (!q) return null;
    const c = q.cloneNode(true);
    for (const f of c.querySelectorAll("[data-tex]")) f.replaceWith(`$${f.dataset.tex}$`);
    return c.textContent.replace(/\s+/g, " ").trim();
  });
  const ask = async (n, word) => {
    await page.mouse.dblclick(...(await spot(n, word)));
    await until(box, 1500);
    const quote = await box();
    if (!quote) return { quote };
    const before = asked.length;
    await page.keyboard.type("Why?");
    await page.keyboard.press("Enter");
    await until(() => asked.length > before);
    await until(() => page.evaluate((n) => document.querySelector("margin-page").shadowRoot.textContent.includes(`answer ${n}.`), before + 1));
    return { quote, sent: asked[before] || "" };
  };
  const one = await ask(0, "deflection");
  ok(one.quote === R`The deflection at the free end is $δ=\frac{PL^{3}}{3EI}$ for a point load.`, "MathJax 3: a line with a formula is the whole line, formula and all", one.quote);
  ok((one.sent || "").includes(R`free end is $δ=\frac{PL^{3}}{3EI}$ for a point`), "...and the assistant gets the formula", (one.sent || "").slice(-500));
  ok((one.sent || "").includes(R`v=\sqrt{2gh}`), "...also the ones in the rest of the page");
  const two = await ask(1, "depends");
  ok(two.quote === R`The time it takes depends on $A_{1}/A_{2}$ and on the height $h_{0}$ you start with, which is why a tall thin tank empties so much faster at first.`, "MathJax 3: in a longer paragraph it's the sentence, across its formulas", two.quote);
  const three = await ask(2);
  ok(three.quote === R`$\int_{0}^{L}M(x)\,dx=-\frac{wL^{3}}{6}$`, "MathJax 3: a formula on a line of its own can be asked about", three.quote);
  const four = await ask(3, "mean");
  ok(four.quote === R`The mean is $\frac{x_{1}+x_{2}}{2}$ for two of them.`, "MathML: a line with a formula is the whole line, formula and all", four.quote);

  // ---------- the tint ----------
  const bare = await page.evaluate(() => {
    const boxes = [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".wires .sum:not(.foot)")].map((e) => e.getBoundingClientRect());
    return [...document.querySelectorAll("#ml math, main mjx-math")].slice(0, 6).map((f) => {
      const q = f.getBoundingClientRect();
      const on = boxes.filter((b) => b.left <= q.left + 2 && b.right >= q.right - 2 && b.top <= q.top + 2 && b.bottom >= q.bottom - 2).length;
      return on === 1 ? null : [f.textContent.slice(0, 20), on];
    }).filter((x, i) => x && i !== 1); // (the second: in the sentence you didn't ask about)
  });
  ok(!bare.length, "the tint on a line covers its formulas too, each in one piece", bare);
  const signs = await page.evaluate(() => [...CSS.highlights.get("margin-note")].filter((r) => [...document.querySelectorAll("mjx-container, math")].some((f) => r.intersectsNode(f))).length);
  ok(!signs, "...and the browser doesn't tint their signs one by one", signs);

  // ---------- the notes find their lines again ----------
  const beside = () => page.evaluate(() => {
    const cards = [...(document.querySelector("margin-page")?.shadowRoot.querySelectorAll(".card:not(.asking)") || [])].filter((c) => c.getBoundingClientRect().height > 10);
    return cards.map((c) => Math.round(c.getBoundingClientRect().top));
  });
  await page.reload();
  await until(async () => (await beside()).length === 4);
  await pause(300);
  const tops = await beside();
  const lines = await page.evaluate(() => [...document.querySelectorAll("main > :not(h1)")].map((e) => Math.round(e.getBoundingClientRect().top)));
  ok(tops.length === 4 && Math.abs(Math.min(...tops) - lines[0]) < 40, "after a reload all four notes are back, from the first line on", { tops, lines });

  // ---------- wider than the text ----------
  await page.goto("https://maths.example/wide");
  await page.waitForSelector("margin-page", { state: "attached", timeout: 8000 }).catch(() => {});
  await pause(400);
  for (const at of ["#in", "#own .base", "#code"]) {
    const before = asked.length;
    const b = await page.locator(at).first().boundingBox();
    await page.mouse.dblclick(b.x + 30, at === "#in" ? b.y + 14 : b.y + b.height / 2);
    await until(box, 1500);
    await page.keyboard.type("Why?");
    await page.keyboard.press("Enter");
    await until(() => page.evaluate((n) => document.querySelector("margin-page").shadowRoot.textContent.includes(`answer ${n}.`), before + 1));
  }
  // (the notes and the arrows' starts, from the text's right edge)
  const drawn = () => page.evaluate(() => {
    const root = document.querySelector("margin-page").shadowRoot;
    const end = document.querySelector("main").getBoundingClientRect().right;
    const from = (q) => [...root.querySelectorAll(q)].map((c) => Math.round(c.getBoundingClientRect().left - end));
    return { notes: from(".card:not(.asking)"), arrows: from(".wires circle") };
  });
  const right = ({ notes, arrows }) => notes.length === 3 && arrows.length === 3 && notes.every((x) => x > 0 && x < 60) && arrows.every((x) => x < 20);
  const still = await drawn();
  ok(right(still), "a formula or code wider than the text: the note is beside the text, the arrow starts at its line", still);
  await page.evaluate(() => document.querySelectorAll(".far").forEach((e) => (e.scrollLeft = 150)));
  await pause(500);
  const slid = await drawn();
  ok(right(slid), "...also when you scroll it sideways", slid);

  // ---------- text set in columns ----------
  await page.goto("https://maths.example/columns");
  await page.waitForSelector("margin-page", { state: "attached", timeout: 8000 }).catch(() => {});
  await pause(400);
  const split = await page.evaluate(() => {
    const ol = document.querySelector("ol");
    const over = () => [...ol.children].findIndex((e) => e.getClientRects().length > 1);
    for (let i = 0; i < 8 && over() < 0; i++) ol.lastElementChild.append(" And a few more words on this one, so that the columns end somewhere else.");
    return over();
  });
  for (const n of [2, split]) {
    const before = asked.length;
    const at = await page.evaluate((n) => {
      const t = document.querySelectorAll("li")[n].firstChild;
      const r = document.createRange();
      r.setStart(t, 0), r.setEnd(t, 6);
      scrollBy(0, r.getBoundingClientRect().top - 330);
      const b = r.getBoundingClientRect();
      return [b.left + b.width / 2, b.top + b.height / 2];
    }, n);
    await pause(200);
    await page.mouse.dblclick(...at);
    await until(box, 1500);
    const y = await page.evaluate(() => document.querySelector("margin-page").shadowRoot.querySelector(".card.asking").getBoundingClientRect().top);
    if (n === split) ok(Math.abs(y - at[1]) < 60, "in columns: the question box opens beside the line, also when that runs on into the next column", { y, at });
    await page.keyboard.type("Why?");
    await page.keyboard.press("Enter");
    await until(() => page.evaluate((n) => document.querySelector("margin-page").shadowRoot.textContent.includes(`answer ${n}.`), before + 1));
  }
  await pause(500);
  const cols = await page.evaluate((split) => {
    const root = document.querySelector("margin-page").shadowRoot;
    const top = (e) => Math.round(e.getBoundingClientRect().top + scrollY);
    const starts = [2, split].map((n) => { const r = document.createRange(); r.setStart(document.querySelectorAll("li")[n].firstChild, 0); r.setEnd(r.startContainer, 6); return top(r); });
    return { split, notes: [...root.querySelectorAll(".card:not(.asking)")].map(top).sort((a, b) => a - b), starts };
  }, split);
  ok(split > 0 && cols.notes.length === 2 && cols.notes.every((y, i) => Math.abs(y - cols.starts[i]) < 60), "a sentence that runs on into the next column: its note and the others stay beside their lines", cols);
  // ---------- text wrapped by hand ----------
  const handWrapped = async (url, tries) => {
    await page.goto(`https://maths.example${url}`);
    await page.waitForSelector("margin-page", { state: "attached", timeout: 8000 }).catch(() => {});
    await pause(300);
    for (const [word, want, name] of tries) {
      const at = await page.evaluate((word) => {
        const w = document.createTreeWalker(document.body, 4);
        for (let n; (n = w.nextNode()); ) {
          const i = n.data.indexOf(word);
          if (i < 0) continue;
          const r = document.createRange();
          r.setStart(n, i), r.setEnd(n, i + word.length);
          const b = r.getBoundingClientRect();
          return [b.left + b.width / 2, b.top + b.height / 2];
        }
      }, word);
      await page.mouse.dblclick(...at);
      await until(box, 1500);
      const got = await page.evaluate(() => (document.querySelector("margin-page").shadowRoot.querySelector(".card.asking .quote, .card.asking .q") || {}).textContent || "");
      ok(got === want, name, { got, want });
      if (word === "waves") {
        const lefts = await page.evaluate(() => [...CSS.highlights].filter(([k]) => k.startsWith("margin-note")).flatMap(([, h]) => [...h]).flatMap((r) => [...r.getClientRects()]).filter((q) => q.width > 1).map((q) => Math.round(q.left)));
        ok(lefts.length >= 2 && Math.min(...lefts) > 25, "...and the tint leaves out the empty space at the left", lefts);
      }
      await page.keyboard.press("Escape");
      await pause(150);
    }
  };
  await handWrapped("/txt", [
    ["ashore", "The numbers are sent ashore by radio, where somebody (usually a machine) throws out the ones that a passing boat has spoiled.", "a .txt page, its lines broken by hand: the whole sentence"],
    ["waves", "o A float rises and falls in a pipe that is open only at the bottom, so that waves are kept out and only the slow tide comes in.", "...an item of its list, not the next one"],
    ["clean(h", "for h in heights: total = total + clean(h) * weight[station] * 60", "...a line of code stays a line"],
    ["calm", "The sea is calm tonight and slow", "...so does a line of a poem"],
    ["2.41", "North pier 2.41 06:12", "...and a row of numbers"],
  ]);
  // ...and dragging over some of it: sentences are sentences, code is code
  for (const [from, to, want, code, name] of [
    ["The numbers", "has spoiled.", "The numbers are sent ashore by radio, where somebody (usually a machine) throws out the ones that a passing boat has spoiled.", false, "dragging over wrapped lines of a .txt page: a sentence, not code"],
    ["A gauge", "weighs the water", /^A gauge on the pier .* o A sensor on the sea floor weighs the water$/, false, "...over a paragraph and a list, too"],
    ["for h", '"metres above the datum")', /^for h in heights: .*datum"\)$/s, true, "...code stays code, line by line"],
    ["The sea is calm", "upon the straits", /^The sea is calm tonight and slow\n\s*The moon lies fair upon the straits$/, true, "...and a poem keeps its lines"],
  ]) {
    const [p, q] = await page.evaluate(([from, to]) => {
      const t = document.querySelector("pre").firstChild;
      const spot = (i, right) => {
        const r = document.createRange();
        r.setStart(t, i), r.setEnd(t, i + 1);
        const b = r.getBoundingClientRect();
        return [right ? b.right : b.left, b.top + b.height / 2];
      };
      const i = t.data.indexOf(from);
      return [spot(i), spot(t.data.indexOf(to, i) + to.length - 1, true)];
    }, [from, to]);
    await page.mouse.move(...p);
    await page.mouse.down();
    await page.mouse.move(...q, { steps: 5 });
    await page.mouse.up();
    await page.locator("margin-page").locator(".pill .ask").click({ timeout: 2000 });
    await until(box, 1500);
    const got = await page.evaluate(() => {
      const el = document.querySelector("margin-page").shadowRoot.querySelector(".card.asking .quote");
      return { text: el.textContent, code: !!el.querySelector("pre, code") || el.matches(".code") };
    });
    ok((want.test ? want.test(got.text) : got.text === want) && got.code === code, name, got);
    await page.keyboard.press("Escape");
    await page.mouse.click(900, 700);
    await pause(150);
  }
  const asks = asked.length;
  const word1 = await page.evaluate(() => {
    const t = document.querySelector("pre").firstChild;
    const r = document.createRange();
    r.setStart(t, t.data.indexOf("ashore")), r.setEnd(t, t.data.indexOf("ashore") + 6);
    const b = r.getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  });
  await page.mouse.dblclick(...word1);
  await until(box, 1500);
  await page.keyboard.type("Why?");
  await page.keyboard.press("Enter");
  await until(() => page.evaluate((n) => document.querySelector("margin-page").shadowRoot.textContent.includes(`answer ${n}.`), asks + 1));
  const place = () => page.evaluate(() => {
    const c = document.querySelector("margin-page")?.shadowRoot.querySelector(".card:not(.asking)");
    const lit = [...CSS.highlights].filter(([k]) => k.startsWith("margin-note")).flatMap(([, h]) => [...h]).map(String).join(" / ");
    return c && c.getBoundingClientRect().height > 20 && { top: Math.round(c.getBoundingClientRect().top), open: getComputedStyle(c).visibility === "visible", lit };
  });
  await pause(600);
  const was = await place();
  await page.reload();
  const again = (await until(place, 6000)) && (await pause(500), await place());
  ok(was && again && again.open && Math.abs(again.top - was.top) < 3 && again.lit.endsWith(was.lit.split(" / ").at(-1)) && /^The numbers.*spoiled\.$/.test(again.lit), "...and after a reload the note is open beside that sentence, not folded to a dot", { was, again });
  await handWrapped("/old", [
    ["bulge", "That is why there is a bulge of water under the moon, and another one on the far side.", "an old page with a break at the end of every line: the whole sentence"],
    ["Islands", "Harbour Office for the Northern Coast and Islands", "...a line of an address stays a line"],
  ]);
  for (const [at, what] of [["/hides", "a site that hides empty or unknown elements: Margin still shows"], ["/moved", "a page that starts further down (WordPress's own bar): the box and its arrow are at the line"]]) {
    await page.goto(`https://maths.example${at}`);
    await page.mouse.wheel(0, 200);
    await pause(500);
    const line = await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelectorAll("p")[9]);
      const b = r.getBoundingClientRect();
      return { right: b.right, mid: b.top + b.height / 2, x: b.left + 60 };
    });
    await page.mouse.dblclick(line.x, line.mid);
    await until(box, 1500);
    await pause(400);
    const is = await page.evaluate(() => {
      const r = document.querySelector("margin-page").shadowRoot;
      const at = (q) => { const b = r.querySelector(q)?.getBoundingClientRect(); return b && { left: b.left, top: b.top, width: b.width }; };
      return { card: at(".card.asking"), arrow: at(".wires g.on path") };
    });
    ok(is.card && is.card.width > 250 && is.card.left > line.right && Math.abs(is.card.top - line.mid) < 60 && is.arrow && Math.abs(is.arrow.top - line.mid) < 3 && Math.abs(is.arrow.left - line.right) < 12, what, { line, is });
    await page.keyboard.press("Escape");
    await pause(150);
  }
} catch (e) {
  ok(false, "the test ran to its end", String(e && e.stack));
} finally {
  await ctx.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : "\nall good");
process.exit(failed ? 1 : 0);
