// Asking in Margin's background tab on the pages the sites have had since autumn 2026: only the
// messages near the screen are in the page, a ChatGPT turn holds your question and the answer, the
// chat box and its Send have no name (see mock-chatgpt-shell.html and mock-live.html).
// For every kind of page, also with all its names changed (then Margin goes by shape): the whole
// answer and nothing but the answer, a follow-up's own answer, however long, and no waiting around
// once the site is done. The first answer stops half-way for a while: that isn't its end, also
// where Margin can't read the Stop button (every name changed, or a language it doesn't know).
// Run: node test/e2e-new-pages.mjs   (--only=shell or --only=gemini: one kind of page)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
let ext = process.env.MARGIN_EXT || path.resolve(here, "..");
const only = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7);
// All of them: a few at a time, each in a browser of its own.
if (!only) {
  const kinds = ["shell", "response", "twice", "list", "gemini", "claude", "long", "slow"];
  const one = (kind) =>
    new Promise((done) => {
      const p = spawn(process.execPath, [fileURLToPath(import.meta.url), `--only=${kind}`], { stdio: ["ignore", "pipe", "inherit"] });
      let said = "";
      p.stdout.on("data", (d) => (said += d));
      p.on("exit", (code) => (process.stdout.write(said), done(code)));
    });
  const codes = [];
  await Promise.all([1, 2, 3].map(async () => { while (kinds.length) codes.push(await one(kinds.shift())); }));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
const read = (f) => fs.readFileSync(path.join(here, f), "utf8");
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};

// Models that think for minutes, in seconds: a copy of Margin whose clocks run fast.
if (only === "slow") {
  const fast = fs.mkdtempSync(path.join(os.tmpdir(), "margin-fast-"));
  fs.cpSync(path.join(ext, "manifest.json"), path.join(fast, "manifest.json"));
  for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(ext, f), path.join(fast, f), { recursive: true });
  for (const [file, name, value] of [
    ["helper.js", "NO_START_MS", 3000],
    ["helper.js", "HANG_MS", 9000],
    ["background.js", "IDLE_MINUTES", 0.1],
  ]) {
    const f = path.join(fast, "src", file);
    const was = fs.readFileSync(f, "utf8");
    const now = was.replace(new RegExp(`const ${name} = [^;]+;`), `const ${name} = ${value};`);
    if (was === now) throw new Error(`no ${name} in ${file}`);
    fs.writeFileSync(f, now);
  }
  ext = fast;
}

// The new ChatGPT page as if it had renamed everything: attributes, classes and labels.
const RENAMED = ["data-app-action-timeline-scroll", "data-turn-key", "data-chatgpt-search-unit-key", "data-content-search-unit-key", "data-chatgpt-search-message-ids", "data-user-message-bubble", "data-markdown-text-style", "data-chatgpt-assistant-response", "data-response-body", "data-final-response", "data-message-role", "data-message-complete", "data-assistant-markdown-root", "data-code-block", "data-mobile-composer", "data-chatgpt-composer", "data-composer-placement", "data-composer-submit", "thread-scroll-container", "ProseMirror", "'prompt'", "'Send'", "'Stop answering'", "sr-only"];
const rename = (html) => RENAMED.reduce((s, name, i) => s.replaceAll(name, /^'/.test(name) ? `'x${i}'` : `${name.startsWith("data-") ? "data-" : ""}x${i}`), html);

// what a fresh chat's page is, for each site
let page2 = { layout: "shell", renamed: false };
const shell = () => {
  const html = read("mock-chatgpt-shell.html").replace('<html class="light">', `<html class="light" data-layout="${page2.layout}"${page2.max ? ` data-max="${page2.max}" data-refuse="${page2.refuse}"` : ""}>`);
  return page2.renamed ? rename(html) : html;
};
// Gemini and claude.ai: an empty chat on the shared stand-in, with answers of our own
const live = (site) =>
  read("mock-live.html")
    .replaceAll("'Stop response'", page2.renamed ? "'Durdur'" : "'Stop response'")
    .replace("<script>\nconst opt", `<script>window.__live = ${JSON.stringify({ site, chat: [], ...(page2.renamed ? { kind: "bare" } : {}) })}</script>\n<script>\nconst opt`)
    .replace(
      "</body>",
      `<script>{
        const say = live.say;
        let longs = 0;
        live.say = async (q) => {
          Object.assign(window, { __lastQ: q, __finishedAt: 0 });
          const mine = q.split("My question about that part:").pop();
          if (q.length > ${page2.max || Infinity}) return void document.body.append(Object.assign(document.createElement("div"), { textContent: "Your message is too long. Shorten it and try again." }));
          if (!/[0-9a-f-]{16}$/.test(location.pathname)) history.replaceState(null, "", "${site === "gemini" ? "/app/9f8e7d6c5b4a3f2e" : "/chat/99999999-2222-4333-8444-555555555555"}");
          if (/LONG/.test(mine)) longs++;
          const a = /LONG/.test(mine) ? Array.from({ length: 60 }, (_, i) => "Line " + (i + 1) + " of long answer " + longs + ".").join("\\n\\n") + "\\n\\nEnd of long answer " + longs + "."
            : "Because $(-1)^n = 1$ for even $n$, so $1 - (-1)^n = 0$.\\n\\n$$b_n = \\\\frac{2}{n\\\\pi}(1 - (-1)^n)$$\\n\\nThat gives **$b_n = 4/(n\\\\pi)$**.";
          await say(q, a, { ms: /SLOWLY/.test(mine) ? 70 : 25, step: /LONG/.test(mine) ? 60 : 9, hold: /PAUSE/.test(mine) ? 2500 : 0 });
          window.__finishedAt = Date.now();
        };
      }</script></body>`
    );

// the chat you're reading, with a dozen long answers before its last one (for the questions that are too long)
const longer = (html) => {
  if (!page2.max) return html;
  const each = (body) => `for (let i = 1; i <= 12; i++) { const words = '<p>' + ('Step ' + i + ' of the derivation, written out in full. ').repeat(90) + '</p>'; ${body} }\n  `;
  return html
    .replace("  const { body } = addTurn();", `  ${each("addUser('And step ' + i + '?'); const t = addTurn(); t.body.innerHTML = words; t.turn.setAttribute('data-final-response', '');")}const { body } = addTurn();`)
    .replace("document.querySelector('div[data-chatgpt-assistant-response]').setAttribute", "[...document.querySelectorAll('div[data-chatgpt-assistant-response]')].at(-1).setAttribute")
    .replace("  const c = turn('What is", `  ${each("answer(turn('And step ' + i + '?'), words);")}const c = turn('What is`);
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-new-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const u = new URL(req.url, `https://${host}`);
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (u.pathname.startsWith("/__mock/")) {
    const f = path.join(here, "..", "vendor/katex", path.basename(u.pathname));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  // (claude.ai's own way of asking doesn't work: Margin asks in a tab)
  if (u.pathname === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
  if (u.pathname.endsWith("/completion")) return json(400, { error: { message: "unknown field" } });
  if (u.pathname.startsWith("/api/")) return json(200, { uuid: "side-1" });
  res.writeHead(200, { "content-type": "text/html" });
  if (host === "chatgpt.com") return res.end(u.pathname === "/" ? shell() : longer(read("mock-chatgpt.html")));
  if (host === "gemini.google.com") return res.end(u.pathname === "/app" ? live("gemini") : longer(read("mock-gemini.html")));
  res.end(u.pathname === "/new" ? live("claude") : read("mock-claude.html"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-new-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP chatgpt.com:443 127.0.0.1:${port},MAP gemini.google.com:443 127.0.0.1:${port},MAP claude.ai:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));

const SITES = {
  chatgpt: { url: "https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890", answer: "div[data-response-body]" },
  gemini: { url: "https://gemini.google.com/app/1a2b3c4d5e6f7a8b", answer: "model-response" },
  claude: { url: "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", answer: ".font-claude-response" },
};
async function open(name) {
  const site = SITES[name];
  const page = await ctx.newPage();
  await page.bringToFront();
  await page.goto(site.url);
  await page.waitForSelector(`${site.answer} .katex-display`);
  await page.waitForTimeout(1000);
  const S = (sel) => page.locator("margin-notes").locator(sel);
  const helpers = () => ctx.pages().filter((p) => p !== page && p.url().includes(new URL(site.url).host));
  // how the note stands once its answer is in (or an error), and how long after the site itself
  // had finished; seen: everything it showed meanwhile
  // (meanwhile: [words, what happens in Margin's tab once the note shows them])
  async function answered(card, turn, meanwhile = []) {
    const t0 = Date.now();
    const seen = new Set();
    for (;;) {
      const st = await card
        .evaluate((c) => ({ turns: c.querySelectorAll(".turns > .a").length, text: ((a) => (a && !a.querySelector(".skel") ? a.innerText : ""))([...c.querySelectorAll(".turns > .a")].at(-1)), err: (c.querySelector(".err-msg") || {}).innerText || "", busy: c.classList.contains("busy") }))
        .catch(() => ({}));
      if (st.turns === turn && st.text) seen.add(st.text);
      if (st.turns === turn && meanwhile.length && (st.text || "").includes(meanwhile[0][0])) {
        const [, what] = meanwhile.shift();
        for (const p of helpers()) await p.evaluate(what).catch(() => {});
      }
      if ((st.turns === turn && !st.busy && (st.text || st.err)) || Date.now() - t0 > 60000) {
        const now = Date.now();
        // (0: the page is only just getting to it)
        const end = Math.max(0, ...(await Promise.all(helpers().map((p) => p.evaluate(() => window.__finishedAt || 0).catch(() => 0)))));
        return { text: st.text || "", err: st.err || (now - t0 > 60000 ? "(no answer within a minute)" : ""), late: end ? now - end : 0, seen: [...seen] };
      }
      await page.waitForTimeout(20);
    }
  }
  async function ask(q) {
    const had = await S(".card[data-id]").evaluateAll((cs) => cs.map((c) => c.dataset.id));
    const line = page2.max ? page.locator(`${site.answer} p`, { hasText: "cosine coefficient" }).first() : page.locator(`${site.answer} p`).nth(1);
    await line.dblclick({ position: { x: 60, y: 12 } });
    await S(".compose textarea").waitFor();
    await page.keyboard.type(q);
    await page.keyboard.press("Enter");
    let id = null;
    while (!id) id = (await S(".card[data-id]").evaluateAll((cs) => cs.map((c) => c.dataset.id))).find((x) => !had.includes(x));
    const card = S(`.card[data-id="${id}"]`);
    return { id, card, ...(await answered(card, 1)) };
  }
  async function follow(note, q, turn, meanwhile) {
    await note.card.locator(".foot textarea").click();
    await page.keyboard.type(q);
    await page.keyboard.press("Enter");
    return answered(note.card, turn, meanwhile);
  }
  // how many questions Margin's tab has sent since it was loaded
  const sent = async () => (await Promise.all(helpers().map((p) => p.evaluate(() => window.__sends || 0).catch(() => 0)))).reduce((a, b) => a + b, 0);
  // the answer as Margin keeps it
  const kept = async (id) => {
    await page.waitForTimeout(400);
    return sw.evaluate(async (id) => {
      for (const v of Object.values(await chrome.storage.local.get(null))) for (const n of (v && v.notes) || []) if (n.id === id) return n.turns.at(-1).a;
      return "";
    }, id);
  };
  // (a fresh tab for the next kind of page)
  const close = async () => {
    await page.close();
    for (const p of helpers()) await p.close().catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
  };
  return { page, S, ask, follow, kept, helpers, sent, close };
}
// What pages do while an answer is written: every message in the page gets a new element…
const anew = () => {
  if (window.live) return live.here().forEach((i) => live.redraw(i));
  for (const r of rows) r.els.forEach((e) => e.remove()), (r.els = []);
  near();
};
// …and someone looks at Margin's tab and scrolls up: the answer leaves the page, older ones come back.
const up = () => {
  const box = window.live ? live.sc : scroller;
  box.scrollTop = -1e6;
  box.dispatchEvent(new Event("scroll"));
};
const flat = (s) => s.replace(/\s+/g, " ").trim();
// words that belong to the site, not to the answer
const SITES_OWN = /Worked for|Searched the web|sn çalıştı|Thinking|Düşünüyor|said:|dedi ki|Copy|Kopyala|Show more|can make mistakes|hata yapabilir|memories|on your mind/i;
const whole = (s, n) => new RegExp(`^Line 1 of long answer ${n}\\b`).test(s) && [...s.matchAll(/Line (\d+) of long answer (\d+)/g)].map((m) => m[2] === String(n) && +m[1]).join() === Array.from({ length: 60 }, (_, i) => i + 1).join() && s.endsWith(`End of long answer ${n}.`);
const short = (r) => (r.err ? `error: ${r.err.slice(0, 160)}` : `…${flat(r.text).slice(-70)}`);

const KINDS = [
  ...["shell", "response", "twice", "list"].flatMap((layout) => [false, true].map((renamed) => ({ site: "chatgpt", layout, renamed }))),
  ...["gemini", "claude"].flatMap((site) => [false, true].map((renamed) => ({ site, layout: site, renamed }))),
].filter((k) => !only || k.layout === only);

for (const kind of KINDS) {
  page2 = kind;
  const name = `${kind.site === "chatgpt" ? `ChatGPT "${kind.layout}"` : SITES[kind.site] && { gemini: "Gemini", claude: "claude.ai" }[kind.site]}${kind.renamed ? ", every name changed" : ""}`;
  const T = await open(kind.site);
  const one = await T.ask("PAUSE why do only odd n survive?");
  ok(!one.err && /^Because .*for even.*That gives/.test(flat(one.text)) && !SITES_OWN.test(one.text), `${name}: the answer, and only the answer (${short(one)})`);
  ok(!one.seen.some((s) => SITES_OWN.test(s)), `...nothing of the site's own shows while it's on its way (${one.seen.map(flat).find((s) => SITES_OWN.test(s))?.slice(0, 60) || "clean"})`);
  ok(!one.err && one.late < 1600, `...done ${one.late} ms after ChatGPT itself`.replace("ChatGPT", kind.site === "chatgpt" ? "ChatGPT" : name));
  const two = await T.follow(one, "LONG, please", 2);
  ok(!two.err && whole(flat(two.text), 1), `...a follow-up's answer, several screens long, is all there (${short(two)})`);
  ok(!two.err && two.late < 1600, `...done ${two.late} ms after the site`);
  const three = await T.follow(one, "LONG SLOWLY, once more", 3, [["Line 10 of", anew], ["Line 25 of", up]]);
  // (with every name changed, Margin may lose sight of it here: then it has to say so)
  ok(whole(flat(three.text), 2) || (kind.renamed && /cut off part way/.test(three.err)), `...and so is the next one's, with nothing of the one before, when the page draws it anew and someone scrolls up meanwhile (${short(three)})`);
  const before = await T.sent();
  if (kind.site === "chatgpt") {
    if (kind.layout === "shell" || kind.layout === "response") {
      const apart = await T.ask("LONG APART please");
      const text = flat(apart.text);
      ok(!apart.err && /^First, a look at the coefficients\./.test(text) && whole(text.replace(/^First, a look at the coefficients\. /, ""), 1), `...its first part stays, also when the site takes it out of the page while the second grows (${text.slice(0, 50)}${short(apart)})`);
    }
    // (your question is out of the page before Margin has seen it there)
    const fast = await T.ask("LONG AT ONCE please");
    ok(!fast.err && /End of long answer \d+\.$/.test(flat(fast.text)) && /^Line 1 of/.test(flat(fast.text)) && fast.late < 4000, `...a long answer that's there at once is found too, ${fast.late} ms after the site (${short(fast)})`);
    const rich = await T.ask("RICH TWOPARTS show me the code");
    const md = await T.kept(rich.id);
    ok(!rich.err && /^First, a look at the coefficients\.\n\nHere is code/.test(md) && /Done here\.$/.test(md.trim()), `...an answer in two parts comes whole (${rich.err || JSON.stringify(md.slice(0, 60))})`);
    ok(md.includes("```python\ndef b(n):\n    if n % 2 == 0:\n        return 0\n\n    return 4 / (n * pi)\n```"), `...its code as code, line by line (${JSON.stringify((md.match(/def b[\s\S]{0,60}/) || [md.slice(0, 80)])[0])})`);
    ok(/- one \$x\^2\$\n- two/.test(md) && /\| a \| b \|/.test(md) && !SITES_OWN.test(md) && !/\b1\s*2\s*3\s*4\s*5\b/.test(md), "...with its list, formula and table, and nothing of the site's own");
  }
  // (the last question, a new note's, had a fresh page)
  const after = await T.sent();
  if (kind.site === "chatgpt") ok(before === 3 && after === 1, `...and each question was sent once (${before} + ${after})`);
  await T.close();
}

// ---------------- a long chat: more than the site takes ----------------
// Margin asks again by itself, with less of the chat.
if (only === "long") {
  for (const [name, site, kind] of [
    ["ChatGPT says it was too long", "chatgpt", { layout: "shell", max: 15000 }],
    ["ChatGPT's Send stays off, without a word", "chatgpt", { layout: "response", max: 15000, refuse: "off" }],
    ["...and with a plain text field", "chatgpt", { layout: "list", max: 15000, refuse: "off" }],
    ["Gemini says it was too long", "gemini", { layout: "gemini", max: 15000 }],
  ]) {
    page2 = kind;
    const T = await open(site);
    const t0 = Date.now();
    const r = await T.ask("Why do only odd n survive?");
    const q = (await Promise.all(T.helpers().map((p) => p.evaluate(() => window.__lastQ || "").catch(() => "")))).sort((a, b) => b.length - a.length)[0];
    ok(!r.err && /That gives/.test(r.text), `${name}: asked again with less of the chat, and answered (${Date.now() - t0} ms, ${short(r)})`);
    ok(q.length > 6000 && q.length <= 15000 && /every cosine coefficient vanishes/.test(q) && /My question about that part: Why do only odd n survive\?/.test(q), `...with your line and your question in it (${q.length} characters)`);
    await T.close();
  }
  // a slow page: Send turns on late, and nothing is too long
  {
    page2 = { layout: "shell", max: 1e6, refuse: "late" };
    const T = await open("chatgpt");
    const r = await T.ask("Why do only odd n survive?");
    const q = (await Promise.all(T.helpers().map((p) => p.evaluate(() => window.__lastQ || "").catch(() => "")))).sort((a, b) => b.length - a.length)[0];
    ok(!r.err && /That gives/.test(r.text) && q.length > 40000, `Send only turns on after 2 s: the question goes out with all of the chat (${q.length} characters, ${short(r)})`);
    await T.close();
  }
  // nothing gets through, however little of the chat goes along
  page2 = { layout: "shell", max: 300, refuse: "off" };
  const T = await open("chatgpt");
  const r = await T.ask("Why do only odd n survive?");
  ok(/too long/.test(r.err) && r.err.split("\n")[0].length < 90, `never short enough: one line says so (${JSON.stringify(r.err)})`);
  await T.close();
}

// ---------------- a model that takes its time ----------------
// Never given up on while the site shows it's at it. When it really hangs: one line, and Try again.
if (only === "slow") {
  for (const layout of ["response", "shell"]) {
    page2 = { layout };
    const T = await open("chatgpt");
    const long = await T.ask("THINK why do only odd n survive?");
    ok(!long.err && /That gives/.test(long.text), `${layout === "response" ? "in Turkish" : "in English"}: a long think, and then the whole answer (${short(long)})`);
    const pause = await T.ask("PAUSE7 why do only odd n survive?");
    ok(!pause.err && /That gives/.test(pause.text), `...a long pause half-way too (${short(pause)})`);
    if (layout === "shell") {
      const hang = await T.ask("HANG why do only odd n survive?");
      ok(hang.err.split("\n")[0].length < 60 && /stopped answering/.test(hang.err), `never a word, and nothing moves: one line says so (${JSON.stringify(hang.err)})`);
      const stall = await T.ask("STALL why do only odd n survive?");
      ok(/cut off part way/.test(stall.err) && /^Because/.test(flat(stall.text)), `half an answer, then nothing: it's kept, and said to be cut off (${short(stall)})`);
    }
    await T.close();
  }
}
await ctx.close();
server.close();
