// Session notes (IDEAS step 10, part 2: the "final boss note"): on a session's page, Make session
// notes asks the AI you used most in the session (here Claude, through a background claude.ai tab)
// to turn its notes into proper notes: key ideas, a part per topic, where you got stuck explained
// again, questions to check yourself. They arrive as you watch, are kept with the session, copy as
// Markdown, go into the backup folder, and can be made again. Also the offer when you end a
// session in a chat. Serves a stand-in claude.ai over local HTTPS. Run: node test/e2e-session-notes.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-sn-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONV_A = "aaaaaaaa-1111-4111-8111-111111111111";
const event = (x) => `data: ${JSON.stringify(x)}\n\n`;
const sse = (text) => event({ type: "message_start", message: { uuid: `a-${Date.now()}` } }) + text.match(/.{1,18}/gs).map((p) => event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })).join("") + 'data: {"type":"message_stop"}\n\n';
// an answer written a little at a time, like the real thing (so it can be watched arriving)
async function slowly(res, text, ms) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(event({ type: "message_start", message: { uuid: `a-${Date.now()}` } }));
  for (const p of text.match(/.{1,24}/gs)) {
    res.write(event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } }));
    await sleep(ms);
  }
  res.end('data: {"type":"message_stop"}\n\n');
}
const NOTES_V1 = [
  "Here are your session notes:",
  "",
  "## Key ideas",
  "- A clamped end has no deflection and no slope, so both constants vanish.",
  "- Deflection grows with the cube of the length.",
  "",
  "## Boundary conditions",
  "At the wall the beam can't move or tilt, so $C_1 = C_2 = 0$.",
  "",
  "**Stuck:** why the slope is zero at the wall. The wall holds the beam level, like a shelf bracket: it can't tilt there.",
  "",
  "## Check yourself",
  "1. Why do both constants vanish at a clamped end?",
  "2. What happens to the deflection if the length doubles?",
  "",
  "Subject: Mechanics",
].join("\n");
const NOTES_V2 = "## Key ideas\n- Version two of these notes.\n\n## Check yourself\n1. Still with me?\n\nSubject: Mechanics";
const prompts = []; // session-notes requests the stand-in claude.ai got
let plan = []; // what the next session-notes requests do: "v1" | "v2" | "limit"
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
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "GET" && p.endsWith("/chat_conversations")) return json(200, []);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name });
      if (p.endsWith("/completion")) {
        const prompt = String(data.prompt || "");
        if (/^These are my notes from a study session/.test(prompt)) {
          prompts.push(prompt);
          const what = plan.shift() || "v1";
          if (what === "limit") return json(429, { error: { type: "rate_limit_error", message: "You have reached your message limit" } });
          return void slowly(res, what === "v2" ? NOTES_V2 : NOTES_V1, what === "v1" ? 90 : 20);
        }
        res.writeHead(200, { "content-type": "text/event-stream" });
        if (/^Give each of these study notes a title/.test(prompt)) return res.end(sse("1. A note"));
        return res.end(sse("Because the wall clamps the beam, so $C_1 = C_2 = 0$.\n\nTopic: Boundary conditions\nSubject: Mechanics\nNote title: Why the constants vanish"));
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return json(200, { uuid: m[1], name: "Beam bending" });
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  if (host === "chatgpt.com") return res.end(fs.readFileSync(path.join(here, "mock-chatgpt.html"), "utf8"));
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8").replace(/<title>[^<]*<\/title>/, "<title>Beam bending - Claude</title>"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-sn-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 900 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 600)}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
const get = (key) => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key);
async function until(key, check, ms = 8000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await get(key);
    if (check(v)) return v;
    await sleep(100);
  }
  return v;
}
const summaryOf = (v, id) => ((v && v.list) || []).find((s) => s.id === id)?.summary;

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());

// A session that has ended, with notes from a Claude chat (one you got stuck on: marked red, and
// "I don't get it"), a ChatGPT chat, and a web page Claude answered
const T = Date.now();
const H = 3600e3;
await sw.evaluate(
  async ([T, H]) => {
    await chrome.storage.local.set({
      "margin:claude:beam": {
        chatTitle: "Beam bending",
        url: "https://claude.ai/chat/beam",
        updated: T - H,
        notes: [
          { id: "b1", subject: "Mechanics", topic: "Boundary conditions", title: "Why the slope is zero", quote: "no deflection and no slope at the wall", level: "focus", createdAt: T - 3 * H, turns: [{ q: "Why is the slope zero?", a: "The wall holds it level." }, { q: "I don't get it", a: "Think of a shelf bracket: it can't tilt." }] },
          { id: "b2", subject: "Mechanics", topic: "Deflection", title: "Length cubed", quote: "δ ∝ L³", createdAt: T - 2.5 * H, turns: [{ q: "Why the cube?", a: "Since $\\delta \\propto L^3$, doubling $L$ gives $8$ times." }] },
        ],
      },
      "margin:chatgpt:gpt-beam": { chatTitle: "Beam questions", url: "https://chatgpt.com/c/gpt-beam", updated: T - H, notes: [{ id: "g1", subject: "Mechanics", title: "What EI means", quote: "EI", createdAt: T - 2 * H, turns: [{ q: "What is EI?", a: "The beam's bending stiffness." }] }] },
      "margin-web:https://example.com/beams": { title: "Beams explained", url: "https://example.com/beams", updated: T - H, notes: [{ id: "w1", subject: "Mechanics", title: "Cantilevers", quote: "a cantilever", engine: "Claude", createdAt: T - 1.5 * H, turns: [{ q: "What is a cantilever?", a: "A beam held at one end only." }] }] },
    });
    let v = MarginSessions.start(null, "Beams revision", T - 3.2 * H, "sbeam");
    for (const [id, key, site, at] of [
      ["b1", "margin:claude:beam", "claude", T - 3 * H],
      ["b2", "margin:claude:beam", "claude", T - 2.5 * H],
      ["g1", "margin:chatgpt:gpt-beam", "chatgpt", T - 2 * H],
      ["w1", "margin-web:https://example.com/beams", "web", T - 1.5 * H],
    ])
      v = MarginSessions.addNote(v, "active", { id, key, site }, at).v;
    v = MarginSessions.end(v, T - H);
    await chrome.storage.local.set({ sessions: v });
  },
  [T, H]
);

// 1) The session's page offers its session notes
await page.goto(`chrome-extension://${extId}/src/notebook.html#session=sbeam`);
await page.waitForSelector("#sn");
await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => void (window.copied = t) } }));
ok((await page.locator("#sn.offer b").innerText()) === "Session notes" && (await page.locator("#snMake").innerText()) === "Make session notes", "a session's page offers Make session notes");
ok(/key ideas, each topic in order, and what you got stuck on/.test(await page.locator("#sn .sn-t span").innerText()), "...saying in a line what they are");
await page.screenshot({ path: path.join(out, "session-notes-offer.png") });

// 2) Make them: the AI you used most in the session writes them, and you watch them arrive
plan = ["v1"];
await page.locator("#snMake").click();
await page.waitForSelector("#sn.making", { timeout: 3000 }).catch(() => {});
ok((await page.locator("#sn.making .sn-by").innerText()) === "Claude is writing them…", "Claude writes them (used most in this session, a web page it answered included)", await page.locator("#sn .sn-by").innerText().catch(() => ""));
let sawLive = false;
let sawPreamble = false;
for (let i = 0; i < 150 && !sawLive; i++) {
  const now = await page.evaluate(() => (document.querySelector("#sn.making .sn-body") || {}).textContent || "");
  sawLive = /Key ideas/.test(now);
  sawPreamble = sawPreamble || /Here are your/.test(now);
  if (!sawLive) await sleep(50);
}
ok(sawLive, "...arriving as you watch (the start of them shows while the rest is written)");
ok(!sawPreamble, "...tidied as they arrive (the AI's opening words never show)");
await page.screenshot({ path: path.join(out, "session-notes-writing.png") });
let v = await until("sessions", (x) => summaryOf(x, "sbeam") && summaryOf(x, "sbeam").text, 20000);
let sum = summaryOf(v, "sbeam");
ok(sum && sum.text.startsWith("## Key ideas") && !/Subject:/.test(sum.text) && !/Here are your/.test(sum.text), "kept with the session, tidied (no preamble, no subject line)", sum);
ok(sum && sum.engine === "claude" && sum.count === 4 && sum.subject === "Mechanics" && !sum.making && !sum.error, "...with who wrote them, how many notes they cover and their subject", sum);
await page.waitForSelector("#sn:not(.making) .sn-acts", { timeout: 5000 }).catch(() => {});
{
  const heads = await page.locator("#sn .sn-body h3").allTextContents();
  ok(heads.join("|") === "Key ideas|Boundary conditions|Check yourself", "shown on the session's page: key ideas first, a part per topic, Check yourself last", heads.join("|"));
  ok(/Stuck:/.test(await page.locator("#sn .sn-body").innerText()) && (await page.locator("#sn .sn-body .katex").count()) >= 1, "...what you got stuck on marked, the maths typeset");
  ok(/^Written by Claude · Today, /.test(await page.locator("#sn .sn-by").innerText()), "...and who wrote them, when", await page.locator("#sn .sn-by").innerText());
  ok((await page.locator('h3.sub:has-text("From your chats") + .chat').count()) === 1, "the session's own notes follow, under From your chats");
}
await page.screenshot({ path: path.join(out, "session-notes.png"), fullPage: true });

// 3) What the AI was asked: every note (the line, your questions, the answers), where you got stuck, and how
{
  const pr = prompts[0] || "";
  ok(/"Beams revision"/.test(pr) && /no deflection and no slope at the wall/.test(pr) && /Q: What is EI\?/.test(pr) && /A: A beam held at one end only\./.test(pr), "the request has the session's name and every note: the line, the question, the answer", pr.slice(0, 400));
  ok(/### Note 1: Why the slope is zero \[STUCK: I marked it red, I said I didn't get it\]/.test(pr) && !/Note 2: Length cubed \[STUCK/.test(pr), "...and marks where you got stuck, and why", pr.match(/### Note 1:[^\n]*/)?.[0]);
  ok(/## Key ideas/.test(pr) && /\*\*Stuck:\*\*/.test(pr) && /## Check yourself/.test(pr) && /Subject: /.test(pr), "...asking for key ideas, a part per topic, Stuck: parts, Check yourself, and a subject");
  ok(/From: Beam questions \(ChatGPT\)/.test(pr) && /From: a web page, Beams explained/.test(pr), "...saying where each note is from");
}

// 4) Copy: the session notes as Markdown
await page.locator("#snCopy").click();
await sleep(200);
{
  const copied = await page.evaluate(() => window.copied || "");
  ok(/^# Beams revision\n\n_Session notes · .+ · written by Claude_\n\n## Key ideas/.test(copied), "Copy gives them as Markdown, with the session's name", copied.slice(0, 120));
  ok((await page.locator("#snSaid").innerText()) === "Copied.", "...and says so");
}

// 5) In the backup folder, and marked in the folder's list of sessions
{
  const files = await sw.evaluate(async () => self.__marginVault.buildFiles(await chrome.storage.local.get(null), {}).files);
  const name = Object.keys(files).find((f) => f.startsWith("Session notes/"));
  ok(!!name && /^Session notes\/Beams revision \(\d{1,2} \w+ \d{4}\)\.md$/.test(name) && files[name].includes("## Check yourself") && /Session notes\//.test(files["About this folder.md"]), "the backup folder gets them as a file of their own", name);
}
await page.locator(".f-item", { hasText: "Mechanics" }).click();
await page.waitForSelector(".card");
ok(/Session notes/.test(await page.locator(".card small").innerText()), "the folder's list of sessions says this one has session notes", await page.locator(".card small").innerText());
await page.locator(".card").click();
await page.waitForSelector("#sn .sn-body h3");

// 6) More notes since: Update them. Made again, the old ones stay in view until the new ones arrive
await sw.evaluate(async (T) => {
  const r = await chrome.storage.local.get(["margin:claude:beam", "sessions"]);
  const chat = r["margin:claude:beam"];
  chat.notes.push({ id: "b3", subject: "Mechanics", title: "Point loads", quote: "a point load P", createdAt: T - 0.5 * 3600e3, turns: [{ q: "And a point load?", a: "Then $\\delta = PL^3/3EI$." }] });
  const v = MarginSessions.addNote(r.sessions, "sbeam", { id: "b3", key: "margin:claude:beam", site: "claude" }, T - 0.5 * 3600e3, false).v;
  await chrome.storage.local.set({ "margin:claude:beam": chat, sessions: v });
}, T);
await page.waitForFunction(() => /1 new note since/.test((document.querySelector("#sn .sn-warn") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
ok(/1 new note since they were written/.test(await page.locator("#sn .sn-warn").innerText().catch(() => "")) && (await page.locator("#snMake").innerText()) === "Update them", "a note added since: it says so, with Update them");
plan = ["v2"];
await page.locator("#snMake").click();
ok((await page.locator("#sn.making.old .sn-body h3").count()) >= 1 || (await page.locator("#sn.making .sn-body h3").count()) >= 1, "while they're made again, the old ones stay in view");
v = await until("sessions", (x) => /Version two/.test((summaryOf(x, "sbeam") || {}).text || ""), 15000);
sum = summaryOf(v, "sbeam");
ok(sum && /Version two/.test(sum.text) && sum.count === 5, "...then the new ones take their place (5 notes now)", sum);
await page.waitForFunction(() => /Version two/.test((document.querySelector("#sn .sn-body") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
ok(/Version two/.test(await page.locator("#sn .sn-body").innerText()) && (await page.locator("#sn .sn-warn").count()) === 0, "...on the page too");

// 7) It can't be made (Claude's limit): it says why, and what you had stays
plan = ["limit"];
await page.locator("#snMake").click();
v = await until("sessions", (x) => (summaryOf(x, "sbeam") || {}).error, 15000);
sum = summaryOf(v, "sbeam");
ok(sum && /usage limit/.test(sum.error) && /Version two/.test(sum.text) && !sum.making, "when the AI can't write them, it says why, and the notes you had stay", sum);
await page.waitForFunction(() => /Couldn't make them again/.test((document.querySelector("#sn .sn-warn") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
ok(/Couldn't make them again: You've hit your Claude usage limit/.test(await page.locator("#sn .sn-warn").innerText().catch(() => "")), "...on the page too", await page.locator("#sn").innerText().catch(() => ""));

// 8) Ending a session in a chat offers its session notes in one tap
await sw.evaluate(async (T) => {
  const r = await chrome.storage.local.get("sessions");
  let v = MarginSessions.start(r.sessions, "Shear forces", Date.now() - 60e3, "sshear");
  v = MarginSessions.addNote(v, "active", { id: "b2", key: "margin:claude:beam", site: "claude" }, Date.now() - 30e3).v;
  await chrome.storage.local.set({ sessions: v });
}, T);
plan = ["v2"];
const chat = await ctx.newPage();
await chat.goto(`https://claude.ai/chat/${CONV_A}`);
await chat.waitForSelector(".font-claude-response .katex-display");
await chat.waitForTimeout(800);
const S = (sel) => chat.locator("margin-notes").locator(sel);
if (!(await S(".mb-bar.mb-open").count())) await S(".mb-pill").click();
await S('.mb-sess-act:has-text("End")').click();
await S(".toast").last().waitFor();
ok(/^Session ended: 1 note\./.test(await S(".toast").last().innerText()) && (await S(".toast .toast-act").last().innerText()) === "Make session notes", "ending a session in a chat offers Make session notes", await S(".toast").last().innerText());
await page.close(); // (your notes page opens again, on the session)
const opened = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await S(".toast .toast-act").last().click();
const nb = await opened;
ok(!!nb && /#session=sshear$/.test(nb.url()), "...which opens your notes page on that session", nb && nb.url());
v = await until("sessions", (x) => (summaryOf(x, "sshear") || {}).text, 15000);
ok(/Version two/.test((summaryOf(v, "sshear") || {}).text || ""), "...and its session notes are written", summaryOf(v, "sshear"));
if (nb) {
  await nb.waitForFunction(() => /Version two/.test((document.querySelector("#sn .sn-body") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
  ok(/Version two/.test(await nb.locator("#sn .sn-body").innerText().catch(() => "")), "...and shown there");
}

// 9) A session spent on ChatGPT: ChatGPT writes them, in a background ChatGPT tab (its headings,
// read back from the page as bold lines, are headings again)
await sw.evaluate(async () => {
  const now = Date.now();
  await chrome.storage.local.set({
    "margin:chatgpt:gpt-entropy": {
      chatTitle: "Entropy questions",
      url: "https://chatgpt.com/c/gpt-entropy",
      updated: now,
      notes: [
        { id: "e1", subject: "Thermodynamics", title: "Entropy grows", quote: "dS ≥ 0", createdAt: now - 3e5, turns: [{ q: "Why does it grow?", a: "Because heat spreads out." }] },
        { id: "e2", subject: "Thermodynamics", title: "Local decrease", quote: "a fridge", createdAt: now - 2e5, turns: [{ q: "Can it fall?", a: "Locally, if heat leaves." }] },
      ],
    },
  });
  const r = await chrome.storage.local.get("sessions");
  let v = MarginSessions.start(r.sessions, "Entropy night", now - 4e5, "sentropy");
  v = MarginSessions.addNote(v, "active", { id: "e1", key: "margin:chatgpt:gpt-entropy", site: "chatgpt" }, now - 3e5).v;
  v = MarginSessions.addNote(v, "active", { id: "e2", key: "margin:chatgpt:gpt-entropy", site: "chatgpt" }, now - 2e5).v;
  await chrome.storage.local.set({ sessions: MarginSessions.end(v, now - 1e5) });
});
if (nb) {
  await nb.evaluate(() => (location.hash = "session=sentropy"));
  await nb.waitForFunction(() => document.querySelector("main h1") && document.querySelector("main h1").textContent === "Entropy night");
  await nb.locator("#snMake").click();
  ok((await nb.locator("#sn.making .sn-by").innerText().catch(() => "")) === "ChatGPT is writing them…", "a session spent on ChatGPT: ChatGPT writes them");
  v = await until("sessions", (x) => (summaryOf(x, "sentropy") || {}).text || (summaryOf(x, "sentropy") || {}).error, 60000);
  sum = summaryOf(v, "sentropy") || {};
  ok(sum.engine === "chatgpt" && /^## Key ideas\n/.test(sum.text || "") && /\n## Check yourself\n/.test(sum.text || "") && /\*\*Stuck:\*\*/.test(sum.text || "") && sum.subject === "Thermodynamics", "...asked in a background ChatGPT tab, its headings kept as headings", sum);
  await nb.waitForSelector("#sn:not(.making) .sn-body h3", { timeout: 5000 }).catch(() => {});
  ok((await nb.locator("#sn .sn-body h3").allTextContents()).join("|") === "Key ideas|Entropy|Check yourself", "...and shown like any others", await nb.locator("#sn").innerText().catch(() => ""));
}

await ctx.close();
server.close();
