// Share my findings (IDEAS step 11): a chat's notes (notes list → Share), or a study session's or a
// folder's (your notes page → Share findings), as a short summary for people who weren't there:
// for each note the line, the question and the key part of the answer. Untick what you'd rather
// keep to yourself, give it a title, then Copy (rich text and plain text), Save .md or Print.
// Made from what's saved, with no AI. Also the study sheet for a session or a folder (step 10: it
// used to be for one chat only), made the same way. Serves a stand-in claude.ai over local HTTPS.
// Run: node test/e2e-share.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-share-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const CONV = "aaaaaaaa-2222-4222-8222-222222222222";
const KEY = `margin:claude:${CONV}`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (host === "claude.ai" && p.startsWith("/api/")) {
    if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
    const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
    if (req.method === "GET" && m) return json(200, { uuid: m[1], name: "Beam bending" });
    return json(200, {});
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8").replace(/<title>[^<]*<\/title>/, "<title>Beam bending - Claude</title>"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-share-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 900 },
  ignoreHTTPSErrors: true,
  acceptDownloads: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700)}`);
  if (!c) process.exitCode = 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());

// Notes from a two-hour chat with Claude (one with a long answer, one without an answer yet), a
// ChatGPT chat and a web page; a study session across all three; and all of them in Mechanics.
const T = Date.now();
const M = 60e3;
const longAnswer = [
  "Because the deflection adds up the bending all along the beam: $\\delta = \\dfrac{PL^3}{3EI}$. Twice as long means eight times as far.",
  "The load's moment grows with $L$, the curvature with the moment, and the slope and the deflection each take one more length on top.",
  "In practice: halve the span or double the depth, and the beam is stiff again.",
].join("\n\n");
const turns = (q, a) => [{ q, a }];
await sw.evaluate(
  (seed) => chrome.storage.local.set(seed),
  {
    syncOn: false,
    [KEY]: {
      chatTitle: "Beam bending",
      url: `https://claude.ai/chat/${CONV}`,
      updated: T,
      notes: [
        { id: "b1", subject: "Mechanics", title: "Why the slope is zero", quote: "no deflection and no slope at the wall", importance: "key", createdAt: T - 50 * M, turns: [{ q: "Why is the slope zero at the wall?", a: "The wall holds the beam level, so it can't turn there: $y'(0) = 0$." }, { q: "I don't get it", a: "Think of a shelf bracket." }] },
        { id: "b2", subject: "Mechanics", title: "Why the deflection grows as L³", quote: "δ = PL³/3EI", createdAt: T - 40 * M, turns: turns("Why the cube?", longAnswer) },
        { id: "b3", subject: "Mechanics", title: "Still asking", quote: "EI", createdAt: T - 30 * M, turns: turns("Busy?", "") },
      ],
    },
    "margin:chatgpt:gpt-beam": { chatTitle: "Beam questions", url: "https://chatgpt.com/c/gpt-beam", updated: T, notes: [{ id: "g1", subject: "Mechanics", title: "What EI means", quote: "EI", createdAt: T - 45 * M, turns: turns("What is EI?", "The beam's **bending stiffness**: $E$ for the material, $I$ for the shape.") }] },
    "margin-web:https://example.com/beams": { title: "Beams explained", url: "https://example.com/beams", updated: T, notes: [{ id: "w1", subject: "Mechanics", engine: "Gemini", title: "Cantilevers", quote: "held at one end", createdAt: T - 35 * M, turns: turns("What is a cantilever?", "A beam held at one end only.") }] },
    studyMode: true, // (Share findings and the study sheet are Study mode's)
    sessions: {
      active: null,
      list: [
        {
          id: "s-beams",
          name: "Beams revision",
          startedAt: T - 55 * M,
          endedAt: T - 20 * M,
          notes: [
            { key: KEY, id: "b1", site: "claude", at: T - 50 * M },
            { key: "margin:chatgpt:gpt-beam", id: "g1", site: "chatgpt", at: T - 45 * M },
            { key: KEY, id: "b2", site: "claude", at: T - 40 * M },
            { key: "margin-web:https://example.com/beams", id: "w1", site: "web", at: T - 35 * M },
          ],
        },
      ],
    },
  }
);

// 1) In the chat: ⋯ in the notes list has Share a summary, which opens the share page next to it
await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector(".font-claude-response");
await page.waitForTimeout(1200);
const S = (sel) => page.locator("margin-notes").locator(sel);
if (!(await S(".mb-bar.mb-open").count())) await S(".mb-pill").click();
await page.waitForTimeout(400);
await S(".mb-more").click();
await page.waitForTimeout(250);
ok((await S(".mb-pop .mb-share").innerText()) === "Share a summary", "⋯ in the notes list has Share a summary");
ok(/short summary for your group/.test((await S(".mb-share").getAttribute("title")) || ""), "...saying what it makes, for whom", await S(".mb-share").getAttribute("title"));
await page.screenshot({ path: path.join(out, "share-list.png"), clip: { x: 1400 - 420, y: 900 - 520, width: 420, height: 520 } });
const opened = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await S(".mb-pop .mb-share").click();
const sp = await opened;
ok(!!sp && sp.url() === `chrome-extension://${extId}/src/share.html#${encodeURIComponent(KEY)}`, "Share opens the share page for this chat, in a tab of its own", sp && sp.url());
await sp.waitForSelector(".f");
await sp.setViewportSize({ width: 1100, height: 1000 });

// 2) Made at once from what's saved: the chat's name, where it's from, then each note
const day = new Date(T - 30 * M).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
ok((await sp.locator("#title").inputValue()) === "Beam bending" && (await sp.title()) === "Share · Beam bending · Margin", "titled as the chat (it's yours to change)", await sp.locator("#title").inputValue());
ok((await sp.locator("#sub").innerText()) === `From a chat with Claude · ${day}`, "...from which AI, and when", await sp.locator("#sub").innerText());
const heads = () => sp.locator(".f .ft").allInnerTexts();
ok((await heads()).join(" | ") === "1. Why the slope is zero ★ | 2. Why the deflection grows as L³", "each note with an answer, numbered, a key idea starred (one still waiting for its answer isn't there)", await heads());
const f1 = sp.locator(".f").nth(0);
ok((await f1.locator(".q").innerText()) === "no deflection and no slope at the wall" && (await f1.locator(".ask").innerText()) === "Why is the slope zero at the wall?", "...the line you highlighted, then your question");
ok((await f1.locator(".a .katex").count()) === 1 && !/\$/.test(await f1.locator(".a").innerText()) && !/shelf bracket/.test(await f1.locator(".body").innerText()), "...then the answer, formulas typeset; follow-ups left out (it's the main finding)");
const f2 = sp.locator(".f").nth(1);
ok(/^Because the deflection adds up/.test(await f2.locator(".a").innerText()) && !/In practice/.test(await f2.locator(".a").innerText()) && (await f2.locator(".whole").innerText()) === "Whole answer", "a long answer: just its key part, with Whole answer", await f2.locator(".a").innerText());
await sp.screenshot({ path: path.join(out, "share-chat.png") });

// 3) Whole answer, and back
await f2.locator(".whole").click();
ok(/In practice: halve the span/.test(await f2.locator(".a").innerText()) && (await f2.locator(".whole").innerText()) === "Just the key part", "Whole answer shows all of it (and offers the key part again)");
await f2.locator(".whole").click();
ok(!/In practice/.test(await f2.locator(".a").innerText()) && (await f2.locator(".whole").innerText()) === "Whole answer", "...Just the key part puts it back");

// 4) Untick what you'd rather keep to yourself: the rest are numbered again
ok((await sp.locator("#tip").innerText()) === "Untick anything you'd rather keep to yourself.", "it says you can leave things out");
await f1.locator(".tick").click();
ok((await f1.getAttribute("class")).includes("off") && (await f1.locator(".tick").getAttribute("aria-checked")) === "false" && (await heads()).join(" | ") === "Why the slope is zero ★ | 1. Why the deflection grows as L³", "untick a note: it's dimmed and the rest are numbered again", await heads());
ok((await sp.locator("#tip").innerText()) === "1 of 2 notes will be shared.", "...and it says how many will be shared", await sp.locator("#tip").innerText());

// 5) Copy: plain text for a group chat, rich text for a document, without what you left out
await sp.evaluate(() => {
  window.__copied = null;
  navigator.clipboard.write = async (items) => {
    window.__copied = { text: await (await items[0].getType("text/plain")).text(), html: await (await items[0].getType("text/html")).text() };
  };
});
await sp.locator("#copy").click();
await sp.waitForFunction(() => window.__copied, null, { timeout: 3000 }).catch(() => {});
const copied = await sp.evaluate(() => window.__copied);
ok(!!copied && copied.text.startsWith(`Beam bending\nFrom a chat with Claude, ${day}\n\n1. Why the deflection grows as L³\n“δ = PL³/3EI”\nQ: Why the cube?\nA: Because the deflection adds up`) && !/slope is zero|In practice/.test(copied.text) && /\nMade with Margin, notes beside your AI chats: https:\/\/fakitson\.github\.io\/margin\/\n$/.test(copied.text), "Copy: as plain text (title, each finding, Margin last), only what you left in", copied && copied.text);
ok(!!copied && /^<h1>Beam bending<\/h1>/.test(copied.html) && /<blockquote>δ = PL³\/3EI<\/blockquote>/.test(copied.html) && /\$\\delta = \\dfrac\{PL\^3\}\{3EI\}\$/.test(copied.html) && !/katex/.test(copied.html) && /<a href="https:\/\/fakitson\.github\.io\/margin\/">Margin<\/a>/.test(copied.html), "...and as rich text for a document (formulas as written)", copied && copied.html.slice(0, 400));
ok((await sp.locator("#said").innerText()) === "Copied 1 finding. Paste it in your group chat or a document.", "...saying what it did and where to paste it", await sp.locator("#said").innerText());

// 6) Your own title, and Save .md (whole answer where you asked for it)
await sp.locator("#title").fill("Beams: what we found");
ok((await sp.title()) === "Share · Beams: what we found · Margin", "you can retitle it");
await f2.locator(".whole").click();
const [dl] = await Promise.all([sp.waitForEvent("download", { timeout: 5000 }).catch(() => null), sp.locator("#save").click()]);
const file = dl ? fs.readFileSync(await dl.path(), "utf8") : "";
ok(!!dl && dl.suggestedFilename() === "Beams what we found (findings).md", "Save .md: a Markdown file named after your title", dl && dl.suggestedFilename());
ok(file.startsWith(`# Beams: what we found\n\n_From a chat with Claude · ${day} · 1 finding_\n\n## 1. Why the deflection grows as L³\n\n> δ = PL³/3EI\n\n**Why the cube?**\n\nBecause the deflection adds up`) && /In practice: halve the span/.test(file) && !/slope is zero/.test(file) && /_Made with Margin, notes beside your AI chats: \[Margin\]\(https:\/\/fakitson\.github\.io\/margin\/\)_\n$/.test(file), "...with your title, the whole answer you asked for, nothing you left out", file);
ok((await sp.locator("#said").innerText()) === "Saved to your Downloads.", "...saying where it went");

// 7) Print: the page as it reads, without the buttons or what you left out
await sp.evaluate(() => {
  window.__printed = 0;
  window.print = () => window.__printed++;
});
await sp.locator("#print").click();
ok((await sp.evaluate(() => window.__printed)) === 1, "Print prints it");
await sp.emulateMedia({ media: "print" });
ok(!(await sp.locator(".bar").isVisible()) && !(await f1.isVisible()) && (await f2.isVisible()) && !(await f2.locator(".tick").isVisible()), "...without the buttons, the ticks or what you left out");
await sp.emulateMedia({ media: "screen" });

// 8) Nothing left in: nothing to copy, save or print. A tick works from the keyboard too
await f2.locator(".tick").focus();
await sp.keyboard.press("Space");
ok((await sp.locator("#tip").innerText()) === "0 of 2 notes will be shared." && (await sp.locator("#copy").isDisabled()) && (await sp.locator("#save").isDisabled()) && (await sp.locator("#print").isDisabled()), "untick everything (Space works too): Copy, Save .md and Print wait", await sp.locator("#tip").innerText());
await sp.close();

// 9) A study session on your notes page: Share findings, across its chats and AIs
await page.bringToFront();
const nb = await ctx.newPage();
await nb.goto(`chrome-extension://${extId}/src/notebook.html#session=s-beams`);
await nb.waitForSelector("main h1");
ok(await nb.locator("#share").isVisible(), "a session on your notes page has Share findings");
let next = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await nb.locator("#share").click();
let sp2 = await next;
ok(!!sp2 && sp2.url().endsWith(`/src/share.html#${encodeURIComponent("session=s-beams")}`), "...which opens the share page for the session", sp2 && sp2.url());
await sp2.waitForSelector(".f");
ok((await sp2.locator("#title").inputValue()) === "Beams revision" && /^From a study session across 3 chats with Claude, ChatGPT and Gemini · /.test(await sp2.locator("#sub").innerText()), "...titled as the session, from every chat and AI in it", await sp2.locator("#sub").innerText());
ok((await sp2.locator(".f .ft").allInnerTexts()).join(" | ") === "1. Why the slope is zero ★ | 2. What EI means | 3. Why the deflection grows as L³ | 4. Cantilevers", "...its notes in the order you made them", await sp2.locator(".f .ft").allInnerTexts());
ok((await sp2.locator(".f").nth(1).locator(".a strong").innerText().catch(() => "")) === "bending stiffness" && (await sp2.locator(".f").nth(1).locator(".a .katex").count()) === 2, "...answers keep their bold and formulas");
await sp2.setViewportSize({ width: 1100, height: 1300 });
await sp2.screenshot({ path: path.join(out, "share-session.png") });
await sp2.close();

// 10) A folder: Share findings too
await nb.goto(`chrome-extension://${extId}/src/notebook.html#folder=Mechanics`);
await nb.waitForFunction(() => document.querySelector("main h1") && document.querySelector("main h1").textContent === "Mechanics");
ok(await nb.locator("#share").isVisible(), "a folder on your notes page has Share findings");
next = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await nb.locator("#share").click();
sp2 = await next;
await sp2.waitForSelector(".f");
ok((await sp2.locator("#title").inputValue()) === "Mechanics" && /^From 2 chats and a web page with Claude, ChatGPT and Gemini · /.test(await sp2.locator("#sub").innerText()) && (await sp2.locator(".f").count()) === 4, "...the folder's notes from every chat, the same way", await sp2.locator("#sub").innerText());
await sp2.close();

// 11) The study sheet for a session or a folder: its notes from every chat, where you got stuck
// first, each saying which chat it's from
const sheetOf = async (sheet) => {
  await sheet.waitForSelector("h2", { timeout: 5000 }).catch(() => {});
  return sheet.evaluate(() => [...document.querySelectorAll("h2")].map((h) => {
    const notes = [];
    for (let el = h.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) notes.push(`${el.querySelector(".t").textContent} (${(el.querySelector(".src") || {}).textContent || ""})`);
    return `${h.firstChild.textContent.trim()}: ${notes.join(", ")}`;
  }));
};
await nb.goto(`chrome-extension://${extId}/src/notebook.html#session=s-beams`);
await nb.waitForSelector("main h1");
ok(await nb.locator("#sheet").isVisible(), "a session on your notes page has Study sheet");
next = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await nb.locator("#sheet").click();
let sheet = await next;
ok(!!sheet && sheet.url().endsWith(`/src/sheet.html#${encodeURIComponent("session=s-beams")}`), "...which opens the study sheet for the whole session", sheet && sheet.url());
let parts = await sheetOf(sheet);
ok((await sheet.locator("h1").innerText()) === "Study sheet · Beams revision" && /^Mechanics · 3 chats with Claude, ChatGPT, Gemini · 4 notes · /.test(await sheet.locator("#sub").innerText()), "...named after the session: its subject, its chats and AIs, how many notes", await sheet.locator("#sub").innerText());
ok(parts.join(" | ") === "Where you got stuck: ★ Why the slope is zero (Claude · Beam bending) | Your notes: What EI means (ChatGPT · Beam questions), Why the deflection grows as L³ (Claude · Beam bending), Cantilevers (Gemini · Beams explained (example.com))", "...where you got stuck first, then the rest in the order you made them, each saying which chat it's from", parts);
ok((await sheet.locator(".katex").count()) > 0, "...formulas typeset");
await sheet.setViewportSize({ width: 1000, height: 1200 });
await sheet.screenshot({ path: path.join(out, "sheet-session.png") });
await sheet.close();
await nb.goto(`chrome-extension://${extId}/src/notebook.html#folder=Mechanics`);
await nb.waitForFunction(() => document.querySelector("main h1") && document.querySelector("main h1").textContent === "Mechanics");
next = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await nb.locator("#sheet").click();
sheet = await next;
parts = await sheetOf(sheet);
ok(!!sheet && (await sheet.locator("h1").innerText()) === "Study sheet · Mechanics" && /^3 chats with Claude, ChatGPT, Gemini · 4 notes · /.test(await sheet.locator("#sub").innerText()) && parts.length === 2 && /^Your notes: What EI means \(ChatGPT/.test(parts[1]), "a folder has Study sheet too: its notes from every chat, the same way", [await sheet.locator("#sub").innerText().catch(() => ""), ...parts]);
await sheet.close();

// 12) A session that's gone: says so, nothing to do
const gone = await ctx.newPage();
await gone.goto(`chrome-extension://${extId}/src/share.html#${encodeURIComponent("session=nope")}`);
await gone.waitForSelector(".empty");
ok((await gone.locator("#title").inputValue()) === "This session isn't here any more" && (await gone.locator(".empty").innerText()) === "No notes with an answer here yet." && (await gone.locator("#copy").isDisabled()) && !(await gone.locator("#tip").isVisible()), "a session that's gone: it says so, and there's nothing to copy");
await gone.close();
await nb.close();

await ctx.close();
server.close();
