// Study sessions (IDEAS step 10): you start one with a name, every note you make after that, in
// any chat, goes into it, "See all" shows them together on your notes page (each one leading back
// to its line), and it ends when you say so or after 2 hours without a new note.
// Serves a stand-in claude.ai over local HTTPS (tabs the extension opens itself can miss
// Playwright's request interception). Run: node test/e2e-sessions.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-sess-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const CONV_A = "aaaaaaaa-1111-4111-8111-111111111111";
const CONV_B = "bbbbbbbb-2222-4222-8222-222222222222";
const TITLES = { [CONV_A]: "Thermo lecture 5", [CONV_B]: "Problem sheet 5" };
const sse = (text) => {
  let s = `data: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}` } })}\n\n`;
  for (const p of text.match(/.{1,18}/gs)) s += `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `data: {"type":"message_stop"}\n\n`;
};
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
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name });
      if (p.endsWith("/completion")) {
        const prompt = String(data.prompt || "");
        const q = (prompt.match(/My question about that part: (.*)/) || [null, prompt])[1];
        res.writeHead(200, { "content-type": "text/event-stream" });
        if (/^Give each of these study notes a title/.test(prompt)) return res.end(sse("1. A note"));
        if (/tip moves|eight|8 times/i.test(q)) return res.end(sse("Since $\\delta \\propto L^3$, doubling $L$ gives $2^3 = 8$.\n\nNote title: Why length enters three times"));
        return res.end(sse("Because the wall clamps the beam, so $C_1 = C_2 = 0$.\n\nNote title: Why the constants vanish"));
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return json(200, { uuid: m[1], name: TITLES[m[1]] || "chat" });
      return json(200, {});
    });
    return;
  }
  const conv = (p.match(/\/chat\/([0-9a-f-]{36})/) || [])[1];
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8").replace(/<title>[^<]*<\/title>/, `<title>${TITLES[conv] || "Chat"} - Claude</title>`));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-sess-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1500, height: 900 },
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
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (key) => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key);
const sessions = () => get("sessions");
// wait until a check on the stored sessions holds (they're written a moment after a click)
async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await sessions();
    if (v && check(v)) return v;
    await sleep(100);
  }
  return v;
}

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const S = (sel) => page.locator("margin-notes").locator(sel);
async function askAbout(text, question, expect) {
  const shown = () => S(`.card .a:has-text("${expect}")`).evaluateAll((as) => as.filter((a) => a.getClientRects().length).length);
  const had = await shown();
  const line = page.locator(".font-claude-response p", { hasText: text });
  await line.scrollIntoViewIfNeeded();
  const b = await line.boundingBox();
  await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 5 });
  await page.waitForTimeout(300);
  await page.mouse.dblclick(b.x + 80, b.y + b.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
  const end = Date.now() + 30000;
  while ((await shown()) <= had) {
    if (Date.now() > end) throw new Error(`no answer with "${expect}" within 30 s`);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(700); // (saved a moment later)
}
const openClaude = async (conv) => {
  await page.goto(`https://claude.ai/chat/${conv}`);
  await page.waitForSelector(".font-claude-response .katex-display");
  await page.waitForTimeout(1000);
};
const openList = async () => {
  if (!(await S(".mb-bar.mb-open").count())) await S(".mb-pill").click();
  await page.waitForTimeout(250);
};
// ⋯ in the notes list, where a session starts
const openMore = async () => {
  await openList();
  if (!(await S(".mb-bar.mb-more-open").count())) await S(".mb-more").click();
  await page.waitForTimeout(250);
};
const closeList = async () => {
  if (await S(".mb-bar.mb-open").count()) await page.mouse.click(700, 60);
  await page.waitForTimeout(250);
};

// 1) Start a session from the notes list: one field for its name, then Enter
await openClaude(CONV_A);
ok((await get("sessions")) === undefined, "nothing is stored for sessions until you start one");
await openMore();
ok(!(await S(".mb-sess-start").isVisible()) && !(await S(".mb-sess").isVisible()), "sessions are part of Study mode: without it, nothing about them");
await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
await S(".mb-sess-start").waitFor({ timeout: 3000 }).catch(() => {});
ok((await S(".mb-sess-start").innerText()) === "Start a study session", "Study mode on: ⋯ in the notes list has Start a study session");
await S(".mb-sess-start").click();
ok((await S(".mb-sess-form input").isVisible()) && !(await S(".mb-bar.mb-more-open").count()), "...one field for its name");
await page.keyboard.type("Oops");
await page.keyboard.press("Escape");
ok((await S(".mb-sess").isHidden()) && (await S(".mb-bar.mb-open").count()) === 1, "Esc puts the name away, the list stays open");
await openMore();
await S(".mb-sess-start").click();
await page.keyboard.type("Thermo Chapter 5");
await page.keyboard.press("Enter");
let st = await until((v) => v.active);
const sid = st && st.active;
ok(sid && st.list.length === 1 && st.list[0].name === "Thermo Chapter 5" && st.list[0].notes.length === 0, "Enter starts it, with that name", st);
ok((await S(".mb-sess-name").innerText()) === "Thermo Chapter 5" && /0 notes/.test(await S(".mb-sess-n").innerText()) && (await S(".mb-sess-act:visible").count()) === 2, "the list shows ● its name · 0 notes · See all · End");
ok((await S(".mb-bar.mb-in-session").count()) === 1, "a small dot on the pill says a session is on");
await page.screenshot({ path: path.join(out, "sessions-list.png"), clip: { x: 1500 - 400, y: 900 - 420, width: 400, height: 420 } });
{
  const alarm = await sw.evaluate(() => chrome.alarms.get("session-close"));
  ok(alarm && Math.abs(alarm.scheduledTime - (st.list[0].startedAt + 2 * 3600e3 + 1000)) < 5000, "it will close by itself 2 hours after its last sign of life", alarm);
}
await closeList();

// 2) Notes in two chats go into it
await askAbout("no deflection and no slope", "Why are the constants zero?", "clamps");
st = await until((v) => v.list[0].notes.length === 1);
const savedA = await get(`margin:claude:${CONV_A}`);
ok(st.list[0].notes.length === 1 && st.list[0].notes[0].key === `margin:claude:${CONV_A}` && st.list[0].notes[0].site === "claude", "a note in this chat goes into the session", st.list[0].notes);
ok(savedA && savedA.notes[0].session === sid, "...and the note knows its session", savedA && savedA.notes[0].session);
await openClaude(CONV_B);
await openList();
ok(/Thermo Chapter 5/.test(await S(".mb-sess-name").innerText()) && /1 note\b/.test(await S(".mb-sess-n").innerText()), "another chat's notes list shows the same session");
await closeList();
await askAbout("tip moves down", "Why 8 times?", "doubling");
st = await until((v) => v.list[0].notes.length === 2);
ok(st.list[0].notes.length === 2 && st.list[0].notes[1].key === `margin:claude:${CONV_B}`, "a note in a second chat goes into it too");
await openList();
ok(/2 notes in 2 chats/.test(await S(".mb-sess-n").innerText()), `the line counts notes and chats (${await S(".mb-sess-n").innerText()})`);
await closeList();
// a ChatGPT chat's note (as ChatGPT notes are kept), in the same session
await sw.evaluate(async (sid) => {
  const now = Date.now();
  await chrome.storage.local.set({
    "margin:chatgpt:gpt-1": { chatTitle: "Entropy questions", url: "https://chatgpt.com/c/gpt-1", updated: now, notes: [{ id: "g1", quote: "dS = dQ/T", title: "Why entropy is a state function", importance: "key", turns: [{ q: "why?", a: "Because $\\oint dQ_{rev}/T = 0$ round any cycle." }, { q: "an example?", a: "A gas taken round a loop ends with the same $S$." }], createdAt: now, session: sid }] },
  });
  const r = await chrome.storage.local.get("sessions");
  await chrome.storage.local.set({ sessions: MarginSessions.addNote(r.sessions, sid, { id: "g1", key: "margin:chatgpt:gpt-1", site: "chatgpt" }, now).v });
}, sid);

// 3) See all: every note of the session on one page, grouped by chat, with the AI's name
await openList();
const opened = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await S('.mb-sess-act:has-text("See all")').click();
const nb = await opened;
ok(!!nb && /\/src\/notebook\.html#session=/.test(nb.url()), "See all opens your notes page on this session", nb && nb.url());
await nb.waitForSelector(".chat .note", { timeout: 8000 });
await nb.waitForTimeout(300);
ok((await nb.locator("h1").innerText()) === "Thermo Chapter 5" && /On now/.test(await nb.locator(".kicker").innerText()), "...its name, and that it's on now");
{
  const ais = await nb.locator(".chat .ai").allTextContents();
  const titles = await nb.locator(".chat .chat-t").allTextContents();
  ok(ais.join() === "Claude,Claude,ChatGPT" && titles.join() === "Thermo lecture 5,Problem sheet 5,Entropy questions", `grouped by chat, in order, with the AI's name (${ais} / ${titles})`);
  const meta = await nb.locator(".meta").innerText();
  ok(/3 notes in 3 chats · Claude, ChatGPT/.test(meta), `how many notes, chats and AIs (${meta})`);
  const notes = await nb.locator(".note .nt span:not(.star)").allTextContents();
  ok(notes.join("|") === "Why the constants vanish|Why length enters three times|Why entropy is a state function", `each note by its title (${notes.join("|")})`);
  ok((await nb.locator(".note .katex").count()) >= 3 && (await nb.locator(".note blockquote.q").count()) === 3, "the line it's about, and the maths typeset");
  ok((await nb.locator(".note details.more").count()) === 1 && /1 more question/.test(await nb.locator(".note details.more summary").innerText()), "follow-up questions fold away under the first answer");
  ok((await nb.locator(".s-item").count()) === 1 && (await nb.locator('.s-item[aria-current="true"] .dot').count()) === 1, "the sessions list on the left, this one marked as on");
}
await nb.screenshot({ path: path.join(out, "sessions-page.png") });

// 4) Show in chat: the chat that's open already comes to the front; one that isn't opens; the
// note opens beside its line either way
{
  const before = ctx.pages().length;
  await nb.locator(".chat").nth(1).locator(".go").click();
  await sleep(1500);
  ok(ctx.pages().length === before && !(await get("jumpOnOpen")), "the open chat is used (no new tab), and the note is shown there");
  const newTab = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
  await nb.locator(".chat").nth(0).locator(".go").click();
  const pa = await newTab;
  ok(!!pa && pa.url().includes(CONV_A), "a chat that isn't open opens", pa && pa.url());
  if (pa) {
    await pa.waitForSelector(".font-claude-response .katex-display").catch(() => {});
    let shown = false;
    for (let i = 0; i < 40 && !shown; i++) {
      await sleep(250);
      shown = await pa
        .locator("margin-notes")
        .locator(".card")
        .evaluateAll((cs) => cs.some((c) => /clamps/.test(c.textContent) && c.getClientRects().length && c.getBoundingClientRect().top >= 0 && c.getBoundingClientRect().top < innerHeight));
    }
    ok(shown && !(await get("jumpOnOpen")), "...and its note opens beside its line, in view");
    await pa.close();
  }
}

// 5) A note deleted leaves the session; Undo brings it back
await page.bringToFront();
await openList();
await S(".mb-item").first().hover();
await S(".mb-item .mb-del").first().click();
st = await until((v) => v.list[0].notes.length === 2);
ok(st.list[0].notes.length === 2 && !st.list[0].notes.some((n) => n.key === `margin:claude:${CONV_B}`), "deleting a note takes it out of the session");
await S('.toast button:has-text("Undo")').click();
st = await until((v) => v.list[0].notes.length === 3);
ok(st.list[0].notes.length === 3, "Undo puts it back in");
await closeList();

// 6) Rename on the notes page: every chat's notes list follows
await nb.bringToFront();
await nb.locator("#rename").click();
await nb.keyboard.type("Thermo ch. 5 (entropy)");
await nb.keyboard.press("Enter");
st = await until((v) => v.list[0].name === "Thermo ch. 5 (entropy)");
ok(st.list[0].name === "Thermo ch. 5 (entropy)" && (await nb.locator("h1").innerText()) === "Thermo ch. 5 (entropy)", "rename it on the notes page");
await page.bringToFront();
await openList();
ok((await S(".mb-sess-name").innerText()) === "Thermo ch. 5 (entropy)", "...and the notes list in the chat follows");

// 7) End: the notes stay, the line offers a new session; a note made now goes into none
await S('.mb-sess-act:has-text("End")').click();
st = await until((v) => !v.active);
ok(!st.active && st.list[0].endedAt > 0 && st.list[0].notes.length === 3, "End ends it and keeps every note", st.list[0]);
ok(/Session ended: 3 notes from 3 chats\./.test(await S(".toast").last().innerText()) && (await S(".toast .toast-act").last().innerText()) === "Make session notes", "...says how many notes it kept, and offers its session notes", await S(".toast").last().innerText());
await openMore();
ok((await S(".mb-sess-start").isVisible()) && !(await S(".mb-sess").isVisible()) && (await S(".mb-bar.mb-in-session").count()) === 0, "the list offers a new session again");
await page.keyboard.press("Escape");
await nb.waitForTimeout(500);
ok(/Session/.test(await nb.locator(".kicker").innerText()) && (await nb.locator("#resume").isVisible()), "the notes page shows it ended, with Continue it");
await closeList();
await askAbout("Evaluate at", "What does this step do?", "clamps");
{
  const b = await get(`margin:claude:${CONV_B}`);
  const last = b.notes[b.notes.length - 1];
  st = await sessions();
  ok(!last.session && st.list[0].notes.length === 3, "a note made after it ended goes into no session");
}

// 8) Margin's menu: start one there, and every chat's notes list shows it at once
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${extId}/src/popup.html`);
await pop.waitForSelector("#sess:not(.hide)");
ok((await pop.locator("#sessOff").isVisible()) && (await pop.locator("#allNotes").isVisible()), "the menu offers a new session, and your notes page");
await pop.locator("#sessName").fill("Micro problem set 3");
await pop.locator("#sessName").press("Enter");
await pop.waitForSelector("#sessOn:not(.hide)");
ok((await pop.locator("#sessTitle").innerText()) === "Micro problem set 3" && /0 notes/.test(await pop.locator("#sessMeta").innerText()), "...then shows it, with See all and End");
await pop.screenshot({ path: path.join(out, "sessions-menu.png"), clip: { x: 0, y: 0, width: 1500, height: 330 } });
await page.bringToFront();
await openList();
ok((await S(".mb-sess-name").innerText()) === "Micro problem set 3", "the chat's notes list shows it without a reload");
await closeList();
await pop.close();

// 9) 2 hours without a new note: it closes by itself, ending at its last note
{
  const at = Date.now() - 3 * 3600e3;
  await sw.evaluate(async (at) => {
    const r = await chrome.storage.local.get("sessions");
    const v = MarginSessions.clean(r.sessions);
    const s = v.list.find((x) => x.id === v.active);
    Object.assign(s, { startedAt: at, lastNoteAt: at + 30 * 60e3, notes: [{ id: "old", key: "margin:claude:old-chat", site: "claude", at: at + 30 * 60e3 }] });
    await chrome.storage.local.set({ sessions: v });
  }, at);
  await page.waitForTimeout(400);
  await openMore();
  ok((await S(".mb-sess-start").isVisible()) && !(await S(".mb-sess").isVisible()), "the notes list stops showing a session that ran out of time");
  await page.keyboard.press("Escape");
  await closeList();
  await sw.evaluate(() => chrome.alarms.create("session-close", { when: Date.now() + 100 }));
  st = await until((v) => !v.active, 40000);
  const s = st.list.find((x) => x.name === "Micro problem set 3");
  ok(!st.active && s && s.endedAt === at + 30 * 60e3, "it's ended by itself, at the time of its last note", s);
}

// 10) Remove a session from the notes page: its notes stay in their chats
await nb.bringToFront();
await nb.locator(".s-item", { hasText: "Thermo ch. 5" }).click();
await nb.locator("#forget").click();
ok(/Click again/.test(await nb.locator("#forget").innerText()), "removing asks once more");
await nb.locator("#forget").click();
st = await until((v) => !v.list.some((x) => /Thermo/.test(x.name)));
const a2 = await get(`margin:claude:${CONV_A}`);
ok(!st.list.some((x) => /Thermo/.test(x.name)) && a2 && a2.notes.length === 1, "removed, and the notes are still in their chats");

await ctx.close();
server.close();
