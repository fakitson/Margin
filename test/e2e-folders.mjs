// Folders and your notes page (IDEAS step 10, part 3): every note from every chat on every AI (and
// websites) sorted into folders by subject, on one page; "All notes" in a chat opens it on that
// chat's folder; search; Move to…; Rename (onto another folder's name: the two become one); a
// session's folder, guessed from its name; and the backup folder and the AI's subjects follow your
// names. Notes are never rewritten for any of it.
// Serves a stand-in claude.ai over local HTTPS, like e2e-sessions. Run: node test/e2e-folders.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-fold-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const CONV_A = "aaaaaaaa-1111-4111-8111-111111111111";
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
        res.writeHead(200, { "content-type": "text/event-stream" });
        if (/^Give each of these study notes a title/.test(String(data.prompt || ""))) return res.end(sse("1. A note"));
        return res.end(sse("Because the wall clamps the beam, so $C_1 = C_2 = 0$.\n\nTopic: Boundary conditions\nSubject: Mechanics\nNote title: Why the constants vanish"));
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return json(200, { uuid: m[1], name: "Beam bending" });
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8").replace(/<title>[^<]*<\/title>/, "<title>Beam bending - Claude</title>"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-fold-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1400, height: 900 },
  ignoreHTTPSErrors: true,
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
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (key) => sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key);
// wait until a check on something stored holds (the background writes it a moment after a click)
async function until(key, check, ms = 6000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await get(key);
    if (check(v)) return v;
    await sleep(100);
  }
  return v;
}

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());

// Notes from other chats and AIs, as Margin saves them (one long answer, one key idea, one
// older note without a subject)
const T = Date.now();
const H = 3600e3;
const long = Array.from({ length: 20 }, (_, i) => `Step ${i + 1}: the entropy change $\\Delta S_{${i + 1}}$ of this part of the cycle, worked through.`).join("\n\n");
const note = (id, subject, at, extra = {}) => ({ id, subject, createdAt: at, title: `Note ${id}`, quote: `the line of ${id}`, turns: [{ q: `What about ${id}?`, a: `About ${id}.` }], ...extra });
await sw.evaluate(
  (seed) => chrome.storage.local.set(seed),
  {
    "margin:chatgpt:gpt-thermo": {
      chatTitle: "Entropy questions",
      url: "https://chatgpt.com/c/gpt-thermo",
      updated: T - H,
      notes: [
        note("t1", "Thermodynamics", T - 5 * H, { topic: "Entropy", title: "Why entropy always grows", turns: [{ q: "Why does it grow?", a: long }] }),
        note("t2", "Thermodynamics", T - 4 * H, { topic: "Heat engines", title: "The Carnot limit" }),
        note("t3", "thermodynamics", T - 3 * H, { topic: "Entropy", title: "Entropy is a state function", importance: "key" }),
      ],
    },
    "margin:gemini:gem-micro": {
      chatTitle: "Supply and demand",
      url: "https://gemini.google.com/app/gem-micro",
      updated: T - H,
      notes: [note("m1", "Microeconomics", T - 2 * H, { topic: "Elasticity", title: "Price elasticity of demand" }), note("m2", "Microeconomics", T - 1.5 * H, { topic: "Supply", title: "", turns: [{ q: "Why supply slopes up", a: "Making more costs more." }] })],
    },
    "margin-web:https://example.com/rates": { title: "Interest rates explained", url: "https://example.com/rates", updated: T - H, notes: [note("w1", "Economics", T - H, { title: "Why banks raise rates" })] },
    "margin:claude:old-1": { chatTitle: "Old chat", url: "https://claude.ai/chat/old-1", updated: T - 30 * 24 * H, notes: [note("o1", "", T - 30 * 24 * H, { title: "A note from long ago" })] },
  }
);

// 1) A note made in a chat gets its subject from the answer: that's its folder
await page.bringToFront();
await page.goto(`https://claude.ai/chat/${CONV_A}`);
await page.waitForSelector(".font-claude-response .katex-display");
await page.waitForTimeout(1000);
const S = (sel) => page.locator("margin-notes").locator(sel);
{
  const line = page.locator(".font-claude-response p", { hasText: "no deflection and no slope" });
  await line.scrollIntoViewIfNeeded();
  const b = await line.boundingBox();
  await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 5 });
  await page.waitForTimeout(300);
  await page.mouse.dblclick(b.x + 80, b.y + b.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type("Why are the constants zero?");
  await page.keyboard.press("Enter");
  await S('.card .a:has-text("clamps")').first().waitFor({ timeout: 30000 });
}
const chat = await until(`margin:claude:${CONV_A}`, (v) => v && v.notes && v.notes[0] && v.notes[0].subject);
ok(chat && chat.notes[0].subject === "Mechanics" && chat.notes[0].topic === "Boundary conditions", "a new note gets its subject (its folder) and topic from the answer", chat && chat.notes[0]);

// 2) ⋯ → "Notes from all chats" in the chat's notes list: your notes page, on this chat's folder
if (!(await S(".mb-bar.mb-open").count())) await S(".mb-pill").click();
await page.waitForTimeout(300);
await S(".mb-more").click();
await page.waitForTimeout(250);
ok((await S(".mb-pop .mb-all").innerText()) === "Notes from all chats", "⋯ in the notes list has Notes from all chats (the simple version too)");
await page.screenshot({ path: path.join(out, "folders-list.png"), clip: { x: 1400 - 400, y: 900 - 420, width: 400, height: 420 } });
const opened = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => null);
await S(".mb-pop .mb-all").click();
const nb = await opened;
ok(!!nb && /\/src\/notebook\.html#chat=/.test(nb.url()), "it opens your notes page", nb && nb.url());
await nb.waitForSelector("main h1");
await nb.waitForFunction(() => /#folder=Mechanics$/.test(location.hash), null, { timeout: 5000 }).catch(() => {});
ok((await nb.locator("main h1").innerText()) === "Mechanics" && (await nb.locator(".kicker").innerText()) === "Folder" && /#folder=Mechanics$/.test(nb.url()), "...on this chat's folder", nb.url());
{
  const from = `${await nb.locator(".note .from .ai").first().innerText()} · ${await nb.locator(".note .from .ct").first().innerText()}`;
  ok(/^Claude · Beam bending$/i.test(from), "each note says which chat and AI it's from", from);
}

// 3) Folders on the left, A to Z with how many notes, Not sorted last
const sidebar = () => nb.locator(".f-item").evaluateAll((bs) => bs.map((b) => `${b.children[0].textContent}:${b.children[1].textContent}`).join(", "));
ok((await sidebar()) === "Economics:1, Mechanics:1, Microeconomics:2, Thermodynamics:3, Not sorted:1", "every folder, A to Z, with its notes, from every AI (Not sorted last)", await sidebar());

{
  await nb.locator(".f-item", { hasText: "Microeconomics" }).click();
  const untitled = nb.locator(".note", { hasText: "slopes up" });
  const shown = (await untitled.innerText()).split("Why supply slopes up").length - 1;
  ok(shown === 1, "a note without a title shows its question once", shown);
}

// 4) A folder: its notes by topic, newest topic first; a long answer shows its start, then Read more
await nb.locator(".f-item", { hasText: "Thermodynamics" }).click();
await nb.waitForFunction(() => document.querySelector("main h1").textContent === "Thermodynamics");
ok(/3 notes · ChatGPT/.test(await nb.locator(".meta").innerText()) && /#folder=Thermodynamics$/.test(nb.url()), "a folder: how many notes, from which AIs", await nb.locator(".meta").innerText());
{
  const topics = await nb.locator(".topic-h").evaluateAll((hs) => hs.map((h) => h.textContent).join(", "));
  ok(topics === "Entropy2, Heat engines1", "notes on the same topic sit together, the newest topic first", topics);
  const titles = await nb.locator(".note .nt span:not(.star)").allTextContents();
  ok(titles.join("|") === "Entropy is a state function|Why entropy always grows|The Carnot limit", "...the newest note first in each", titles.join("|"));
  ok((await nb.locator(".note .star").count()) === 1, "a key idea keeps its star");
  const longNote = nb.locator(".note", { hasText: "Why entropy always grows" });
  const h = await longNote.locator(".a").evaluate((a) => a.clientHeight);
  ok(h <= 310 && (await longNote.locator(".rm").isVisible()) && (await nb.locator(".rm:visible").count()) === 1, "a long answer shows its start, with Read more (short ones in full)", h);
  await longNote.locator(".rm").click();
  ok((await longNote.locator(".a").evaluate((a) => a.clientHeight)) > 420 && !(await longNote.locator(".rm").isVisible()), "Read more shows all of it");
}
await nb.screenshot({ path: path.join(out, "folders-page.png") });

// 4b) As you download it: folders, search and your notes. Study mode adds its own things at once
{
  const names = () =>
    nb.evaluate(() => {
      const seen = [...document.querySelectorAll("button, input, summary, .star")].filter((e) => e.checkVisibility() && !e.closest(".note .body"));
      const name = (e) => (e.matches(".star") ? "★" : e.textContent.trim() || e.getAttribute("aria-label") || e.placeholder || e.id);
      return [...new Set(seen.filter((e) => !e.closest(".f-item") && !e.matches(".f-item")).map(name))];
    });
  const STUDY = /session|study sheet|share|★/i;
  const plain = await names();
  ok(!plain.some((t) => STUDY.test(t)) && plain.length <= 10, `the simple version: nothing for studying on your notes page (${plain.join(", ")})`);
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
  await nb.locator("#sheet").waitFor({ timeout: 4000 }).catch(() => {});
  const study = await names();
  ok(["Study sheet", "Share findings", "★"].every((t) => study.some((x) => x.includes(t))) && study.some((t) => /session/i.test(t)), `Study mode: its study sheet, Share findings, sessions and ★ are there at once (${study.filter((t) => !plain.includes(t)).join(", ")})`);
  await sw.evaluate(() => chrome.storage.local.remove(["studyMode", "studyPick"]));
  await nb.locator("#sheet").waitFor({ state: "hidden", timeout: 4000 }).catch(() => {});
  ok(!(await names()).some((t) => STUDY.test(t)), "...and gone again with it");
  // everything as one file, folder by folder
  const [dl] = await Promise.all([nb.waitForEvent("download"), nb.locator("#saveAll").click()]);
  const md = fs.readFileSync(await dl.path(), "utf8");
  const heads = md.split("\n").filter((l) => /^# /.test(l)).map((l) => l.slice(2));
  const all = ["Why entropy always grows", "The Carnot limit", "Entropy is a state function", "Price elasticity of demand", "Why supply slopes up", "Why banks raise rates", "A note from long ago", "Why the constants vanish"];
  ok(/^Margin notes \d{4}-\d\d-\d\d\.md$/.test(dl.suggestedFilename()) && heads.join() === "Economics,Mechanics,Microeconomics,Thermodynamics,Not sorted" && all.every((t) => md.split(t).length === 2) && md.includes("$\\Delta S_{20}$"), `Save all as a file: every note once, folder by folder, answers in full (${dl.suggestedFilename()}: ${heads.join(", ")})`, md.slice(0, 400));
  ok(/^Saved 8 notes as a file\.$/.test((await nb.locator("#toastMsg, #toast").first().innerText()).split("\n")[0].trim()), "...and it says so", await nb.locator("#toast").innerText());
}

// 5) Search every note, as you type
await nb.locator("#q").fill("elasticity");
await nb.waitForFunction(() => document.querySelector(".kicker") && document.querySelector(".kicker").textContent === "Search");
ok((await nb.locator("main h1").innerText()) === "1 note" && /in Microeconomics/.test(await nb.locator(".meta").innerText()) && (await nb.locator(".note .nt span").first().innerText()) === "Price elasticity of demand", "search finds the note, and says which folder it's in");
await nb.locator("#q").fill("entropie state");
await nb.waitForTimeout(250);
ok((await nb.locator("main h1").innerText()) === "No notes", "...every word must be there");
await nb.locator("#q").press("Escape");
await nb.waitForTimeout(200);
ok((await nb.locator("main h1").innerText()) === "Thermodynamics" && !(await nb.locator("#q").inputValue()), "Esc clears it, back where you were");

// 6) Move to…: the note goes to another folder (it isn't rewritten), Undo brings it back
{
  const carnot = () => nb.locator(".note", { hasText: "The Carnot limit" });
  await carnot().locator(".mv").click();
  const menu = nb.locator(".menu");
  await menu.waitFor();
  const items = await menu.locator('button[role="menuitemradio"]').allTextContents();
  ok(items.join() === "Economics,Mechanics,Microeconomics,Thermodynamics" && (await menu.locator('button[aria-checked="true"]').innerText()) === "Thermodynamics", "Move to… lists your folders, this one ticked", items.join());
  await nb.screenshot({ path: path.join(out, "folders-move.png") });
  await menu.locator("button", { hasText: "Mechanics" }).click();
  await nb.waitForTimeout(250);
  ok((await carnot().count()) === 0 && /2 notes/.test(await nb.locator(".meta").innerText()), "the note leaves this folder at once");
  ok(/Moved to Mechanics\./.test(await nb.locator("#toast").innerText()), "...says where it went, with Undo");
  const f = await until("folders", (v) => v && v.moved && v.moved["margin:chatgpt:gpt-thermo#t2"] === "Mechanics");
  const stored = (await get("margin:chatgpt:gpt-thermo")).notes.find((n) => n.id === "t2");
  ok(f && f.moved["margin:chatgpt:gpt-thermo#t2"] === "Mechanics" && stored.subject === "Thermodynamics", "the move is kept apart; the note itself is untouched", f);
  ok((await sidebar()).includes("Mechanics:2"), "the folder it went to counts it");
  await nb.locator("#toastAct").click();
  await nb.waitForTimeout(250);
  const back = await until("folders", (v) => v && !v.moved["margin:chatgpt:gpt-thermo#t2"]);
  ok((await carnot().count()) === 1 && back && !back.moved["margin:chatgpt:gpt-thermo#t2"], "Undo puts it back");
  // into a new folder of its own
  await carnot().locator(".mv").click();
  await nb.locator(".menu input").fill("Heat");
  await nb.locator(".menu input").press("Enter");
  await nb.waitForTimeout(250);
  ok((await sidebar()).includes("Heat:1") && (await carnot().count()) === 0, "...or into a new folder, named as you type it");
  await nb.locator(".f-item", { hasText: "Heat" }).click();
  await carnot().locator(".mv").click();
  ok(/Back to Thermodynamics/.test(await nb.locator(".menu .back").innerText()), "a moved note can always go back where it came from");
  await nb.locator(".menu .back").click();
  await nb.waitForTimeout(300);
  ok(!(await sidebar()).includes("Heat"), "...and a folder with nothing left in it goes", await sidebar());
}

// 7) Rename a folder; renamed onto another folder's name, the two become one (with Undo)
await nb.locator(".f-item", { hasText: "Microeconomics" }).click();
await nb.locator("#rename").click();
await nb.locator("h1 input").fill("Micro");
await nb.locator("h1 input").press("Enter");
await nb.waitForTimeout(250);
ok((await nb.locator("main h1").innerText()) === "Micro" && /#folder=Micro$/.test(nb.url()) && (await sidebar()).includes("Micro:2"), "rename a folder: the page and the list follow");
let fo = await until("folders", (v) => v && v.names && v.names.microeconomics === "Micro");
ok(fo && fo.names.microeconomics === "Micro" && (await get("margin:gemini:gem-micro")).notes[0].subject === "Microeconomics", "...kept apart, the notes untouched", fo);
await nb.locator("#rename").click();
await nb.locator("h1 input").fill("economics");
await nb.locator("h1 input").press("Enter");
await nb.waitForTimeout(250);
ok((await nb.locator("main h1").innerText()) === "Economics" && /3 notes/.test(await nb.locator(".meta").innerText()) && !(await sidebar()).includes("Micro:"), "renamed to another folder's name, the two are one folder", await sidebar());
ok((await nb.locator(".meta").innerText()) === "3 notes from a chat and a web page · Gemini", "it says where its notes are from: a website isn't a chat", await nb.locator(".meta").innerText());
ok(/Micro and Economics are one folder now/.test(await nb.locator("#toast").innerText()), "...and it says so, with Undo");
await nb.locator("#toastAct").click();
await nb.waitForTimeout(300);
fo = await until("folders", (v) => v && v.names && v.names.micro !== "Economics");
ok((await nb.locator("main h1").innerText()) === "Micro" && (await sidebar()).includes("Micro:2") && (await sidebar()).includes("Economics:1"), "Undo splits them again", await sidebar());

// 8) What the AI is offered for new notes, and your backup folder, use your names
const subjects = await until("subjects", (v) => Array.isArray(v) && v.includes("Micro"), 10000);
ok(Array.isArray(subjects) && subjects.includes("Micro") && !subjects.includes("Microeconomics") && subjects.includes("Mechanics"), "the subjects offered to the AI for new notes follow your folder names", subjects);
const files = await sw.evaluate(async () => Object.keys(self.__marginVault.buildFiles(await chrome.storage.local.get(null), {}).files));
ok(files.includes("Subjects/Micro.md") && !files.includes("Subjects/Microeconomics.md") && files.includes("Subjects/Thermodynamics.md"), "the backup folder's files follow them too", files.filter((f) => f.startsWith("Subjects/")));

// 9) A session belongs in a folder: guessed from its name, yours to change
await sw.evaluate(async ([T, H]) => {
  let v = MarginSessions.start(null, "Thermo revision", T - 6 * H, "rev1");
  v = MarginSessions.addNote(v, "active", { id: "m1", key: "margin:gemini:gem-micro", site: "gemini" }, T - 5 * H).v;
  v = MarginSessions.end(v, T - 4 * H);
  await chrome.storage.local.set({ sessions: v });
}, [T, H]);
await nb.locator(".f-item", { hasText: "Thermodynamics" }).click();
await nb.waitForSelector(".card");
ok((await nb.locator(".card b").innerText()) === "Thermo revision", "a session shows in the folder its name points to (Thermo → Thermodynamics)");
await nb.locator(".card").click();
await nb.waitForFunction(() => document.querySelector("main h1").textContent === "Thermo revision");
ok((await nb.locator("#sfolder").innerText()) === "Folder: Thermodynamics", "its page says which folder it's in");
await nb.locator("#sfolder").click();
await nb.locator(".menu button", { hasText: "Micro" }).click();
await nb.waitForTimeout(250);
const st = await until("sessions", (v) => v && v.list && v.list[0] && v.list[0].folder === "Micro");
ok((await nb.locator("#sfolder").innerText()) === "Folder: Micro" && st && st.list[0].folder === "Micro", "pick another folder for it", st && st.list[0]);
await nb.locator(".f-item", { hasText: "Micro" }).click();
await nb.waitForTimeout(250);
ok((await nb.locator(".card b").innerText()) === "Thermo revision", "...and it shows there");
await nb.screenshot({ path: path.join(out, "folders-session-card.png") });

// 10) Margin's menu: Your notes opens the page (the tab that's open already)
{
  const pop = await ctx.newPage();
  await pop.goto(`chrome-extension://${extId}/src/popup.html`);
  await pop.waitForSelector("#allNotes:not(.hide)");
  await pop.locator("#allNotes").click();
  await sleep(1000);
  const notebooks = ctx.pages().filter((p) => p.url().includes("/src/notebook.html")).length;
  ok(notebooks === 1 && nb.url().endsWith("/src/notebook.html"), "Your notes in Margin's menu opens your notes page, in the tab it's in already", nb.url());
  await nb.waitForSelector("main h1");
  ok((await nb.locator("main h1").innerText()) === "Mechanics", "...on the folder of your newest note", await nb.locator("main h1").innerText());
  await pop.close().catch(() => {});
}

await ctx.close();
server.close();
