// Code in an answer: what you read, point at and ask about is one line of it, not the whole block
// (mocked, offline):
//  - the line under the mouse lights up, and only that one; not the language or the Copy button above
//  - double-click it: the box opens beside that line and quotes it, as code, whatever is in it ($, `)
//  - the AI is told which line it is, and gets the code with its lines as they are
//  - the note, its mark and its line in the notes list stay with that line: after a reload, when the
//    site's own button changes its words, in a small window, in a long script
//  - several lines you select are asked about as lines
//  - a formula or a table that scrolls sideways is tinted as far as you see it, as code is
// In the markup of Claude, ChatGPT, Gemini and of an editor, and on a website.
// Run: node test/e2e-code-lines.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "..");
// (a copy of Margin with "every website" already allowed: a test can't click the browser's own prompt)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-code-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${c || extra === undefined ? "" : ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})`}`);
  if (!c) process.exitCode = 1;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; ; await pause(60)) {
    const v = await fn();
    if (v || Date.now() > end) return v;
  }
};

// ---------- the code ----------
const PY = `import numpy as np

def deflection(P, L, E, I, n=50, **options):
    """Tip deflection of a cantilever, by adding up the slope."""
    x = np.linspace(0, L, n)
    M = -P * (L - x)
    theta = np.cumsum(M / (E * I)) * (L / n)
    v = np.cumsum(theta) * (L / n)

    if options.get("units") == "mm":
        v = [round(1000 * value, 3) for value in v]
    return v[-1]`;
const JS = 'const $box = $("#total");\nconst price = `$${(n * 1.2).toFixed(2)}`;\n$box.text(price).attr("title", "incl. tax");';
const LONG_LINE = `loads = [${Array.from({ length: 60 }, (_, i) => (i * 12.5).toFixed(1)).join(", ")}]\ntotal = sum(loads)`;
const SCRIPT = Array.from({ length: 160 }, (_, i) => `step_${String(i + 1).padStart(3, "0")} = solve(${i + 1})`).join("\n");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
// (coloured as the sites do it: every word its own <span>)
const span = (s) => esc(s).split(/("""[^"]*"""|"[a-z]+")/).map((t, i) => (i % 2 ? `<span class="s">${t}</span>` : t.replace(/\b(import|as|def|if|for|in|return)\b/g, '<span class="k">$1</span>'))).join("");
const CSS = "<style>.k{color:#a626a4}.s{color:#50a14f}pre{margin:0}code{font:13px/1.6 monospace}.box{border:1px solid #8883;border-radius:12px;background:#8881;margin:12px 0;position:relative}.box .top{font:12px sans-serif;color:#888;padding:10px 14px 0;display:flex;justify-content:space-between}.box button{font:12px sans-serif}</style>";
// what a code block is on each site, as far as we know, and in an editor (CodeMirror)
// (box: ChatGPT since autumn 2026, no <pre> and no <code>)
const BLOCK = {
  box: (c, lang = "python") => `<div class="box" data-code-block=""><div class="top"><span>${lang}</span><button aria-label="Copy">Copy code</button></div><div class="cm-editor"><div class="cm-announced" aria-live="polite"></div><div class="cm-scroller" style="overflow-x:auto;padding:14px"><div class="cm-content" contenteditable="false" role="textbox" aria-readonly="true" style="font:13px/1.6 monospace;white-space:pre">${c.split("\n").map((l) => `<div class="cm-line">${span(l) || "<br>"}</div>`).join("")}</div></div></div></div>`,
  claude: (c, lang = "python") => `<div class="box" role="group"><div class="top"><span>${lang}</span><button aria-label="Copy to clipboard">Copy</button></div><div style="overflow-x:auto"><pre style="padding:14px"><code class="language-${lang}" style="white-space:pre"><span>${c.split("\n").map((l) => `<span>${span(l)}\n</span>`).join("")}</span></code></pre></div></div>`,
  chatgpt: (c, lang = "python") => `<pre style="white-space:normal"><div class="box"><div class="top"><span>${lang}</span></div><div><div style="position:absolute;right:10px;top:8px"><button aria-label="Copy">Copy code</button></div></div><div dir="ltr" style="overflow-y:auto;padding:14px"><code class="language-${lang}" style="white-space:pre">${span(c)}\n</code></div></div></pre>`,
  gemini: (c, lang = "Python") => `<code-block><div class="code-block box"><div class="code-block-decoration top"><span>${lang}</span><div class="buttons"><button aria-label="Copy code">⧉</button></div></div><div class="formatted-code-block-internal-container"><pre style="padding:14px"><code role="text" class="code-container formatted">${span(c)}</code></pre></div></div></code-block>`,
  editor: (c, lang = "Python") => `<pre style="white-space:normal"><div class="box"><div class="top"><span>${lang}</span><button>Copy</button></div><div class="cm-editor"><div class="cm-scroller" style="overflow-x:auto"><div class="cm-content" style="padding:14px;white-space:pre;font:13px/1.6 monospace"><code>${c.split("\n").map(span).join("<br>")}</code></div></div></div></div></pre>`,
};
const TEXT = ["<p>Here's a small script that adds up the slope along the beam to get the deflection at its tip.</p>", "<p>Run it with your own numbers: the load P in newtons, the length L in metres.</p>"];
const answer = (kind, ...codes) => `${CSS}${TEXT[0]}${codes.map((c) => BLOCK[kind](...[c].flat())).join("<p>And then:</p>")}${TEXT[1]}`;
const SITE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Prices in the page</title><style>body{font:16px/1.6 sans-serif;margin:40px auto;max-width:700px}pre{background:#f4f4f4;padding:14px;font:13px/1.6 monospace}</style></head><body><article><h1>Prices in the page</h1><p>${"This guide shows how to write a total into the page once the numbers are known. ".repeat(6)}</p><pre id="js"><code>${esc(JS)}</code></pre><p>In Python the same thing takes a function:</p><pre id="py">${esc(PY)}</pre><p>${"Both do the same, and both are short. ".repeat(6)}</p></article></body></html>`;

// ---------- a browser with Margin, and stand-ins for the sites ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-code-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const asked = []; // what claude.ai was asked: { prompt, attachments }
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const ANSWER = "`cumsum` adds up the slope at every step, so each entry of `v` is the deflection up to there.\n\nSubject: Structures\nNote title: Why cumsum gives the deflection";
const MOCK = { "claude.ai": "mock-claude.html", "chatgpt.com": "mock-chatgpt.html", "gemini.google.com": "mock-gemini.html" };
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, "https://x").pathname;
  const json = (obj) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  const html = (t) => (res.writeHead(200, { "content-type": "text/html; charset=utf-8" }), res.end(t));
  if (host === "guide.example") return html(SITE);
  if (!MOCK[host]) return res.writeHead(404), res.end("{}");
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    return res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" }), res.end(fs.readFileSync(f));
  }
  if (host !== "claude.ai" || !p.startsWith("/api/")) return html(fs.readFileSync(path.join(here, MOCK[host]), "utf8"));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (req.method === "POST" && p.endsWith("/chat_conversations")) return json({ uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name });
    if (!p.endsWith("/completion")) return json({});
    asked.push(JSON.parse(raw));
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(event("message_start", { message: { uuid: `a-${asked.length}`, model: "claude-haiku-5-5" } }));
    for (const t of ANSWER.match(/[\s\S]{1,24}/g)) {
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } }));
      await pause(6);
    }
    res.end(event("message_stop", {}));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-code-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=${[...Object.keys(MOCK), "guide.example"].map((h) => `MAP ${h}:443 ${to}`).join(",")},MAP * ~NOTFOUND`],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await pause(1000);
await sw.evaluate(() => chrome.storage.local.set({ web: true, onboarded: true, welcomed: true, dblUses: 9 }));
await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length));

// ---------- helpers ----------
const ANSWER_IN = { "claude.ai": ".font-claude-response", "chatgpt.com": "div[data-response-body]", "gemini.google.com": "message-content .markdown" };
const chatUrl = (host, n) => `https://${host}/${{ "claude.ai": "chat", "chatgpt.com": "c", "gemini.google.com": "app" }[host]}/${n}1111111-2222-4333-8444-555555555555`;
// the answer of a chat, replaced by this one (again after each load)
const put = (page, host, html) =>
  page.evaluate(([sel, html]) => {
    const a = document.querySelector(sel);
    const policy = window.trustedTypes && trustedTypes.createPolicy ? trustedTypes.createPolicy(`t${Math.random()}`, { createHTML: (s) => s }) : { createHTML: (s) => s };
    a.innerHTML = policy.createHTML(html);
    document.querySelectorAll(".font-claude-response:not(#answer)").forEach((e) => e.remove());
  }, [ANSWER_IN[host], html]);
let chats = 0;
async function openChat(host, html) {
  const page = await ctx.newPage();
  await page.goto(chatUrl(host, ++chats));
  await put(page, host, html);
  await page.waitForFunction(() => !!document.querySelector("margin-notes"));
  await pause(900);
  return page;
}
// where these words are on the screen (not only what fits in its box)
const where = (page, words) =>
  page.evaluate((words) => {
    const walk = document.createTreeWalker(document.body, 4);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.data.indexOf(words);
      if (i < 0 || !n.parentElement.closest("pre, p, .box")) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + words.length);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    }
    return null;
  }, words);
const toward = async (page, at) => {
  await page.mouse.move(at.x - 30, at.y - 3);
  await page.mouse.move(at.x, at.y, { steps: 8 });
  await pause(300);
};
const inMargin = (page, fn, arg) => page.evaluate(`(${fn})(document.querySelector("margin-notes, margin-page").shadowRoot, ${JSON.stringify(arg === undefined ? null : arg)})`);
const box = (r) => r && { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height };
const lit = (page) =>
  inMargin(page, (s) => {
    const m = s.querySelector(".hover-mark.on");
    if (!m) return null;
    const r = m.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height };
  });
const cards = (page) =>
  inMargin(page, (s) =>
    [...s.querySelectorAll(".card")]
      .filter((c) => c.getBoundingClientRect().width && getComputedStyle(c).display !== "none")
      .map((c) => {
        const r = c.getBoundingClientRect();
        const q = c.querySelector(".quote");
        return { asks: c.classList.contains("composer") || c.classList.contains("asking"), left: r.left, top: r.top, right: r.right, bottom: r.bottom, quote: q && q.textContent, code: !!(q && q.querySelector(":scope > code")), text: (c.querySelector(".turns") || {}).textContent || "" };
      })
  );
const asking = async (page) => (await cards(page)).find((c) => c.asks) || null;
const marks = (page) =>
  inMargin(page, (s) =>
    [...s.querySelectorAll("svg.wires g.mk")].map((g) => {
      const rs = [...g.querySelectorAll("rect")].map((r) => r.getBoundingClientRect());
      return rs.length ? { left: Math.min(...rs.map((r) => r.left)), right: Math.max(...rs.map((r) => r.right)), top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)) } : null;
    }).filter(Boolean)
  );
const answered = (page, n = 1) => until(() => inMargin(page, (s, n) => s.querySelectorAll(".card .turns .a").length >= n && !s.querySelector(".card.busy, .card .turns .live"), n));
const dbl = async (page, at) => {
  await toward(page, at);
  await page.mouse.dblclick(at.x, at.y);
  await pause(450);
};
const on = (r, at, slack = 5) => !!r && r.top < at.y && r.bottom > at.y && r.top > at.top - slack - 3 && r.bottom < at.bottom + slack + 3;
const V = "np.cumsum(theta)";

// ---------- each site's markup: point, double-click ----------
for (const [kind, host] of [["claude", "claude.ai"], ["chatgpt", "chatgpt.com"], ["box", "chatgpt.com"], ["gemini", "gemini.google.com"], ["editor", "claude.ai"]]) {
  const page = await openChat(host, answer(kind, PY));
  const tag = `[${kind}]`;
  let at = await where(page, V);
  await toward(page, at);
  let m = await lit(page);
  ok(on(m, at), `${tag} the line of code under the mouse lights up, and only that one`, { m, at });
  ok(m && m.left < at.left && m.right > at.right + 100, `${tag} ...from one side of the code to the other`, { m, at });
  const next = await where(page, "np.linspace");
  await toward(page, next);
  m = await lit(page);
  ok(on(m, next), `${tag} ...and the next one you point at`, { m, next });
  // what the site puts around the code isn't code
  const head = await where(page, ["claude", "chatgpt", "box"].includes(kind) ? "python" : "Python");
  await toward(page, head);
  ok(!(await lit(page)), `${tag} its language, above the code, doesn't light up`, await lit(page));
  const copy = await page.evaluate(() => { const r = document.querySelector(".box button").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await dbl(page, copy);
  ok(!(await asking(page)), `${tag} the site's Copy button, pressed twice, opens nothing`, await asking(page));
  // an empty line of the code
  const [above, below] = [await where(page, V), await where(page, "options.get")];
  await toward(page, { x: above.x, y: (above.y + below.y) / 2 });
  ok(!(await lit(page)), `${tag} an empty line of code doesn't light up`, await lit(page));
  // ask about a line
  at = await where(page, V);
  await dbl(page, at);
  const c = await asking(page);
  const beside = c && (c.top > at.bottom || Math.abs(c.top + 24 - at.y) < 12); // (beside the line, or below the code where there's no room beside it)
  ok(!!c && beside, `${tag} double-click: the box opens beside that line`, { c, at });
  ok(!!c && c.quote === "v = np.cumsum(theta) * (L / n)" && c.code, `${tag} ...and quotes that line, as code`, c && c.quote);
  const mk = (await marks(page))[0];
  const line = await where(page, V);
  ok(!!mk && on(mk, line), `${tag} ...which is the one marked`, { mk, line });
  await page.close();
}

// ---------- in a Claude chat, all the way ----------
{
  const HTML = answer("claude", PY, [JS, "javascript"], LONG_LINE);
  const page = await openChat("claude.ai", HTML);
  await dbl(page, await where(page, V));
  await page.keyboard.type("Why add it up?");
  await page.keyboard.press("Enter");
  await answered(page);
  const [q] = asked;
  const said = q ? q.prompt : "";
  const doc = q ? [q.prompt, ...(q.attachments || []).map((a) => a.extracted_content || "")].join("\n") : "";
  ok(said.includes("<the_part_i_mean>\n`v = np.cumsum(theta) * (L / n)`\n</the_part_i_mean>"), "the AI is asked about that line, as code", said.slice(0, 900));
  ok(/It's line 8 of this code:\n```\nimport numpy as np\n\ndef deflection\(/.test(said) && said.includes("\n    M = -P * (L - x)\n    theta ="), "...and told which line of which code it is, with its lines as they are", said.slice(0, 1600));
  ok(doc.includes('```python\nimport numpy as np\n\ndef deflection(P, L, E, I, n=50, **options):\n    """Tip'), "the conversation it gets has the code as code: its language, lines and indentation", doc.slice(0, 1800));
  ok(!/pythonCopy|\nCopy\n|Copy```/.test(doc), "...without the words of the site's own buttons");

  // a second line of the same code: each note stays with its own
  await page.keyboard.press("Escape");
  await dbl(page, await where(page, "np.linspace"));
  let c = await asking(page);
  ok(!!c && c.quote === "x = np.linspace(0, L, n)", "another line of the same code opens a box of its own", c && c.quote);
  await page.keyboard.type("What does it do?");
  await page.keyboard.press("Enter");
  await answered(page, 2);
  await page.mouse.move(5, 880);
  await pause(500);
  const two = async () => {
    const at = [await where(page, "np.linspace"), await where(page, V)];
    const ms = (await marks(page)).sort((a, b) => a.top - b.top);
    return { ok: ms.length === 2 && on(ms[0], at[0]) && on(ms[1], at[1]), ms, at };
  };
  let t = await two();
  ok(t.ok, "both lines are marked, and nothing else", t);

  // the line's own note, not its neighbour's
  await inMargin(page, (s) => s.querySelectorAll('.card [data-act="fold"], .card [data-act="min"]').forEach((b) => b.click()));
  await pause(500);
  const v = await where(page, V);
  await page.mouse.click(v.x, v.y);
  await pause(700);
  let open = (await cards(page)).filter((x) => !x.asks && x.text.length > 20);
  ok(open.some((x) => /Why add it up/.test(x.text) || x.quote === "v = np.cumsum(theta) * (L / n)"), "a click on a line you asked about opens its note", open);
  // (the button says "Copied!" for a moment: every letter after it moves)
  await page.evaluate(() => (document.querySelector(".box button").textContent = "Copied to the clipboard!"));
  await pause(400);
  t = await two();
  ok(t.ok, "the marks stay on their lines when the site's own button changes its words", t);
  await toward(page, await where(page, "M = -P"));
  const m = await lit(page);
  ok(on(m, await where(page, "M = -P")), "a line you haven't asked about still lights up", m);

  // $ and ` in code are just that
  const js = await where(page, "$box = $");
  await page.evaluate(() => document.querySelectorAll(".box")[1].scrollIntoView({ block: "center" }));
  await pause(300);
  await dbl(page, await where(page, "$box = $"));
  c = await asking(page);
  ok(!!js && !!c && c.quote === 'const $box = $("#total");' && !(await inMargin(page, (s) => !!s.querySelector(".composer .quote .katex, .composer .quote .tex-src"))), "code with $ in it is quoted as it is, not as a formula", c && c.quote);
  await page.keyboard.press("Escape");
  await pause(300);
  await dbl(page, await where(page, "toFixed"));
  c = await asking(page);
  ok(!!c && c.quote === "const price = `$${(n * 1.2).toFixed(2)}`;", "...and so is code with ` in it", c && c.quote);
  await page.keyboard.press("Enter");
  await answered(page, 3);
  const last = asked.at(-1).prompt;
  ok(last.includes("``const price = `$${(n * 1.2).toFixed(2)}`;``"), "...also for the AI", last.slice(last.indexOf("<the_part"), last.indexOf("<the_part") + 200));

  // a line longer than its box
  await page.evaluate(() => document.querySelectorAll(".box")[2].scrollIntoView({ block: "center" }));
  await pause(400);
  const long = await where(page, "loads = [");
  await toward(page, { ...long, x: long.left + 20 });
  const [wide, inBox] = [await lit(page), await page.evaluate(() => { const r = document.querySelectorAll(".box")[2].getBoundingClientRect(); return { left: r.left, right: r.right }; })];
  ok(!!wide && wide.left >= inBox.left - 2 && wide.right <= inBox.right + 2, "a line longer than its box lights up inside the box", { wide, inBox });

  // several lines, selected
  await page.evaluate(() => document.querySelectorAll(".box")[0].scrollIntoView({ block: "start" }));
  await pause(400);
  await page.keyboard.press("Escape");
  const [from, till] = [await where(page, "M = -P"), await where(page, "return")];
  const end = await where(page, "[-1]");
  await page.mouse.move(from.left - 1, from.y);
  await page.mouse.down();
  await page.mouse.move(till.x, till.y, { steps: 6 });
  await page.mouse.move(end.right + 1, end.y, { steps: 3 });
  await page.mouse.up();
  await pause(500);
  const n = asked.length;
  await page.locator("margin-notes .sel-chip").click({ timeout: 3000 }).catch(() => {});
  await pause(500);
  await page.keyboard.type("Walk me through it");
  await page.keyboard.press("Enter");
  await until(() => asked.length > n);
  const lines = asked.length > n ? asked.at(-1).prompt : "";
  ok(lines.includes('<the_part_i_mean>\n```\nM = -P * (L - x)\ntheta = np.cumsum(M / (E * I)) * (L / n)\nv = np.cumsum(theta) * (L / n)\n\nif options.get("units") == "mm":\n    v = [round('), "several lines you select are asked about as lines, no further in than they need to be", lines.slice(lines.indexOf("<the_part"), lines.indexOf("<the_part") + 400));
  ok(/They're lines 6 to 12 of this code:/.test(lines), "...and the AI knows which ones", (lines.match(/(It's|They're) lines?[^\n]*/) || [""])[0]);
  await answered(page, 4);

  // come back later
  await pause(900);
  await page.reload();
  await put(page, "claude.ai", HTML);
  await page.waitForFunction(() => !!document.querySelector("margin-notes"));
  const back = await until(async () => {
    const at = [await where(page, "np.linspace"), await where(page, V)];
    const ms = await marks(page);
    return at[0] && ms.some((r) => on(r, at[0])) && ms.some((r) => on(r, at[1])) && { at, ms };
  });
  ok(!!back, "after a reload the marks are on the same lines", await marks(page));

  // what the notes page and a copy say
  const rec = await sw.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).find(([k, v]) => k.startsWith("margin:claude:") && v.notes && v.notes.length > 2));
  ok(!!rec && rec[1].notes.some((x) => x.quote === "`x = np.linspace(0, L, n)`"), "the line is kept as code", rec && rec[1].notes.map((x) => x.quote));
  await page.close();
  const book = await ctx.newPage();
  const id = new URL(sw.url()).host;
  await book.goto(`chrome-extension://${id}/src/notebook.html#q=${encodeURIComponent("cumsum")}`);
  const shown = await until(() => book.evaluate(() => { const q = [...document.querySelectorAll(".q > code")].map((x) => [x.textContent, getComputedStyle(x).fontStyle, getComputedStyle(x).fontFamily]); return q.length ? q : null; }));
  ok(!!shown && shown.some(([x, style, font]) => x === "const price = `$${(n * 1.2).toFixed(2)}`;" && style === "normal" && /mono/.test(font)), "your notes page shows the line as code too", shown);
  await book.close();
}

// ---------- code that's still being written ----------
{
  const page = await openChat("claude.ai", answer("claude", PY));
  await toward(page, await where(page, V));
  // (a new line, a word that changes in place, a line that's replaced)
  await page.evaluate(() => {
    const code = document.querySelector(".box code > span");
    const last = document.createElement("span");
    last.textContent = "print(deflection(1000, 2.0, 210e9, 8e-6))\n";
    code.append(last);
    const w = document.createTreeWalker(code, 4);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes("M = -P")) n.data = n.data.replace("M = -P * (L - x)", "moment = -P * (L - x)  # hogging");
    const theta = [...code.children].find((l) => l.textContent.includes("theta = "));
    const line = document.createElement("span");
    line.innerHTML = '    slope = np.cumsum(moment / <span class="s">EI</span>)\n';
    theta.replaceWith(line);
  });
  for (const [words, quote] of [["print(deflection", "print(deflection(1000, 2.0, 210e9, 8e-6))"], ["moment = -P", "moment = -P * (L - x)  # hogging"], ["slope = np", "slope = np.cumsum(moment / EI)"]]) {
    const at = await where(page, words);
    await toward(page, at);
    const m = await lit(page);
    await dbl(page, at);
    const c = await asking(page);
    ok(on(m, at) && !!c && c.quote === quote, `code that changes while you read it: "${words}…" lights up and is quoted as it is now`, { m, at, quote: c && c.quote });
    await page.keyboard.press("Escape");
    await pause(250);
  }
  await page.close();
}

// ---------- a small window, and a long script ----------
{
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto(chatUrl("claude.ai", ++chats));
  await put(page, "claude.ai", answer("chatgpt", PY));
  await page.waitForFunction(() => !!document.querySelector("margin-notes"));
  await pause(900);
  const at = await where(page, "np.linspace");
  await dbl(page, at);
  const c = await asking(page);
  const [now, foot] = [await where(page, "np.linspace"), await page.evaluate(() => document.querySelector(".box").getBoundingClientRect().bottom)];
  ok(!!c && c.top >= foot - 2, "in a small window the box opens below the code, over none of it", { c, foot });
  const dot = await inMargin(page, (s) => { const r = s.querySelector("svg.wires circle"); const b = r && r.getBoundingClientRect(); return b && { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  ok(!!dot && Math.abs(dot.y - now.y) < 6 && dot.x < now.left, "...and a line joins it to the line of code it's about", { dot, now });
  await page.close();
}
{
  const page = await openChat("claude.ai", answer("claude", SCRIPT));
  await page.evaluate(() => document.querySelector(".scroll").scrollTo(0, 0));
  const NEEDLE = "step_140 = solve";
  await page.evaluate(() => {
    const w = document.createTreeWalker(document.querySelector("pre"), 4);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes("step_140")) return n.parentElement.scrollIntoView({ block: "center" });
  });
  await pause(500);
  const at = await where(page, NEEDLE);
  await dbl(page, at);
  const c = await asking(page);
  ok(!!c && c.quote === "step_140 = solve(140)" && Math.abs(c.top + 24 - at.y) < 12, "far down a long script, the box opens beside the line you pressed", { c, at });
  await page.keyboard.type("Why 140?");
  await page.keyboard.press("Enter");
  await answered(page);
  const said = asked.at(-1).prompt;
  ok(/It's line 140 of this code:\n```\n\[…\]\nstep_128 = solve\(128\)/.test(said) && !said.includes("step_020"), "...and the AI gets the lines around it, not all of them twice", (said.match(/It's line[^]{0,120}/) || [""])[0]);
  await page.evaluate(() => document.querySelector(".scroll").scrollTo(0, 0));
  await pause(500);
  await page.locator("margin-notes .mb-pill").click();
  await page.locator("margin-notes .mb-item .mb-main").first().click();
  await pause(900);
  const b = await where(page, NEEDLE);
  ok(b.top > 60 && b.bottom < 700, "from the notes list you land on that line, not at the top of the script", b);
  await page.close();
}

// ---------- on a website ----------
{
  const page = await ctx.newPage();
  await page.goto("https://guide.example/prices");
  await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
  await pause(500);
  await dbl(page, await where(page, "$box = $"));
  const c = await asking(page);
  ok(!!c && c.quote === 'const $box = $("#total");' && c.code, "on a website, a line of code is quoted as code, $ and all", c);
  const n = asked.length;
  await page.keyboard.type("Why two dollar signs?");
  await page.keyboard.press("Enter");
  await until(() => asked.length > n);
  const said = asked.length > n ? asked.at(-1).prompt : "";
  ok(said.includes('<the_part_i_mean>\n`const $box = $("#total");`\n</the_part_i_mean>') && said.includes('⟦const $box = $("#total");⟧'), "...for the AI too, marked where it is in the page", said.slice(0, 200));
  ok(said.includes('**options):\n    """Tip deflection') && said.includes("\n\n    if options.get"), "...whose code keeps its lines and indentation", said.slice(said.indexOf("def deflection"), said.indexOf("def deflection") + 300));
  await answered(page);
  await pause(1200);
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
  const back = await until(() =>
    page.evaluate(() => {
      for (const [, h] of CSS.highlights) for (const r of h) if (/const \$box = \$\("#total"\);/.test(r.toString())) return r.toString();
      return "";
    })
  );
  ok(back === 'const $box = $("#total");', "after a reload its line is found again", back);
  await page.close();
}

// ---------- a formula and a table wider than the answer: they scroll sideways, like code ----------
await Promise.all(["claude.ai", "chatgpt.com"].map(async (host) => {
  const tag = `[${host}]`;
  const katex = createRequire(import.meta.url)(path.join(src, "vendor/katex/katex.min.js"));
  const css = fs.readFileSync(path.join(src, "vendor/katex/katex.min.css"), "utf8");
  const f = katex.renderToString(Array.from({ length: 40 }, (_, i) => `a_{${i}}x`).join(" + "), { displayMode: true });
  const cells = (t) => Array.from({ length: 24 }, (_, i) => `<${t}>value ${i * 7}</${t}>`).join("");
  const wide = host === "claude.ai" ? `<div class="far" style="overflow-x:auto">${f}</div>` : f.replace('class="katex-display"', 'class="katex-display far" style="overflow-x:auto"');
  const page = await openChat(host, `<style>${css}</style><p>First some words on the beam.</p>${wide}<p>Some text in between.</p><div class="far" style="overflow-x:auto"><table style="white-space:nowrap"><tr>${cells("th")}</tr><tr id="row">${cells("td")}</tr></table></div>`);
  for (const [i, q] of [".far .base:nth-of-type(4)", "#row td:nth-child(3)"].entries()) {
    const b = await page.locator(q).first().boundingBox();
    await dbl(page, { x: b.x + 12, y: b.y + b.height / 2 });
    await page.keyboard.type("Why?");
    await page.keyboard.press("Enter");
    await until(async () => (await marks(page)).length > i);
  }
  for (const by of [0, 150]) {
    await page.evaluate((by) => document.querySelectorAll(".far").forEach((e) => (e.scrollLeft = by)), by);
    await page.mouse.move(5, 5);
    await pause(600);
    const frames = await page.evaluate(() => [...document.querySelectorAll(".far")].map((e) => ((r) => ({ left: r.left, right: r.right }))(e.getBoundingClientRect())));
    const ms = await marks(page);
    ok(ms.length === 2 && ms.every((m, i) => Math.abs(m.left - frames[i].left) < 20 && Math.abs(m.right - frames[i].right) < 20), `${tag} a wide formula and a wide table${by ? ", scrolled sideways" : ""}: the tint is as wide as what you see of them`, { ms, frames });
  }
  await page.close();
}));

await ctx.close();
server.close();
