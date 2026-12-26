// What the AI gets of a chat, on pages as they are now: only the messages near the screen are in the
// page (mock-live.html). The answer you asked about is the one that's marked, all of the chat goes
// along, and a follow-up brings only what's new. claude.ai and ChatGPT: from the site's own copy;
// Gemini, and ChatGPT when its copy can't be read: from what the page has shown.
// Run: node test/e2e-context.mjs [--site=claude|chatgpt|gemini]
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-ctx-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const only = (process.argv.find((a) => a.startsWith("--site=")) || "").slice(7);

const ID = "aaaaaaaa-1111-4111-8111-111111111111";
const KEY = "key-of-this-login";
let chat = []; // what the sites' own copies say: [{ q, a }]
let broken = false; // the sites' own copies can't be read
const reads = []; // each time the copy of the main chat was asked for
const asked = []; // what was sent to claude.ai: { prompt, doc }
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const url = new URL(req.url, `https://${host}`);
  const p = url.pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (host === "chatgpt.com" && p === "/api/auth/session") return broken ? json(403, {}) : json(200, { accessToken: KEY, user: { id: "u" }, account: { id: "acc", structure: "personal" } });
  if (host === "chatgpt.com" && p.startsWith("/backend-api/")) {
    reads.push(req.url);
    if (broken || !p.includes(ID) || req.headers.authorization !== `Bearer ${KEY}`) return json(404, { detail: "not found" });
    if (!p.startsWith("/backend-api/conversations/")) return json(404, {});
    // the newest turns first, older ones a page at a time
    const end = url.searchParams.get("before") ? +url.searchParams.get("before") : chat.length;
    const from = Math.max(0, end - Math.min(25, +url.searchParams.get("num_turns") || 10));
    const messages = chat.slice(from, end).flatMap((x, i) => [
      { id: `m${from + i}-u`, author: { role: "user" }, content: { content_type: "text", parts: [x.q] }, metadata: {} },
      { id: `m${from + i}-t`, author: { role: "assistant" }, recipient: "all", channel: "commentary", content: { content_type: "thoughts", thoughts: [{ content: "SECRET THINKING" }] }, metadata: {} },
      { id: `m${from + i}-a`, author: { role: "assistant" }, recipient: "all", channel: "final", content: { content_type: "text", parts: [x.a] }, metadata: {} },
    ]);
    return json(200, { conversation_id: ID, messages, page_info: { has_previous_page: from > 0, start_cursor: String(from) } });
  }
  if (host === "claude.ai" && p.startsWith("/api/")) {
    let body = "";
    req.on("data", (c) => (body += c));
    return req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (p.endsWith("/completion")) {
        asked.push({ prompt: data.prompt, doc: ((data.attachments || [])[0] || {}).extracted_content || "" });
        res.writeHead(200, { "content-type": "text/event-stream" });
        return res.end(ev({ type: "message_start", message: { uuid: `a-${asked.length}` } }) + ev({ type: "content_block_delta", delta: { type: "text_delta", text: `Note answer ${asked.length}.` } }) + ev({ type: "message_stop" }));
      }
      if (req.method === "GET" && p.endsWith(`/chat_conversations/${ID}`)) {
        if (!url.searchParams.get("tree")) return json(200, { uuid: ID, name: "chat" });
        reads.push(req.url);
        if (broken) return json(500, {});
        const msgs = chat.flatMap((x, i) => [
          { uuid: `m${i}-u`, parent_message_uuid: i ? `m${i - 1}-a` : "root", sender: "human", index: 2 * i, content: [{ type: "text", text: x.q }] },
          { uuid: `m${i}-a`, parent_message_uuid: `m${i}-u`, sender: "assistant", index: 2 * i + 1, content: [{ type: "text", text: x.a }] },
        ]);
        return json(200, { uuid: ID, name: "chat", current_leaf_message_uuid: msgs.at(-1).uuid, chat_messages: msgs });
      }
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name });
      return json(200, {});
    });
  }
  const helper = (host === "chatgpt.com" && url.searchParams.has("temporary-chat")) || (host === "gemini.google.com" && !/\/app\/\w+/.test(p));
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, helper ? (host === "chatgpt.com" ? "mock-chatgpt.html" : "mock-gemini.html") : "mock-live.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const hosts = ["claude.ai", "chatgpt.com", "gemini.google.com", "api.github.com"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(",");
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-ctx-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=${hosts},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${extra !== undefined && !c ? ` (${JSON.stringify(extra).slice(0, 400)})` : ""}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => {
  self.__asked = [];
  chrome.runtime.onMessage.addListener((m) => void (m && m.type === "gpt-ask" && self.__asked.push(m)));
});
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const S = (sel) => page.locator("margin-notes").locator(sel);
const wait = (ms) => page.waitForTimeout(ms);
const solid = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const MARK = "THE ANSWER MY QUESTION IS ABOUT";

async function open(site, address, live) {
  await page.addInitScript((o) => (window.__live = o), live || {});
  await page.goto(address);
  await page.waitForFunction(() => window.live && window.live.ready, null, { timeout: 15000 });
  chat = await page.evaluate(() => live.chat.map(({ q, a }) => ({ q, a })));
  await wait(1200);
}
const go = (i, words) => page.evaluate(([i, words]) => live.go(i, words), [i, words]);
// Ask about the line with these words in answer i, and wait for the note's answer
async function ask(i, words, question) {
  await go(i, words);
  await wait(500);
  const at = await page.evaluate(([i, words]) => {
    const el = [...live.answer(i).querySelectorAll("p, li, h3")].filter((e) => e.textContent.includes(words)).at(-1);
    const r = el.getBoundingClientRect();
    return { x: r.left + Math.min(60, r.width / 2), y: r.top + Math.min(12, r.height / 2) };
  }, [i, words]);
  await page.mouse.move(at.x, at.y, { steps: 4 });
  await wait(300);
  await page.mouse.dblclick(at.x, at.y);
  await S(".compose textarea").waitFor({ timeout: 8000 });
  const n = await count();
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
  for (let t = 0; t < 100 && (await count()) === n; t++) await wait(100);
  await page.waitForFunction(() => ![...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card")].some((c) => c.classList.contains("busy")), null, { timeout: 45000 }).catch(() => {});
  return last();
}
let site = "";
const count = async () => (site === "claude" ? asked.length : sw.evaluate(() => self.__asked.length));
// the last question that went out: { doc: the chat that went along, prompt }
async function last() {
  if (site === "claude") return asked.at(-1) || { doc: "", prompt: "" };
  const m = await sw.evaluate(() => self.__asked.at(-1));
  const all = (m && (m.fullPrompt || m.prompt)) || "";
  return { prompt: (m && m.prompt) || "", doc: (all.match(/<conversation>\n([\s\S]*?)\n<\/conversation>/) || [])[1] || "" };
}
// The answer that's marked in what went along: which one of the chat is it?
const marked = (doc) => {
  const text = solid((doc.split(MARK)[1] || "").split(/\n\n## (?:Me|You)/)[0]);
  return chat.findIndex((x) => text.length > 40 && solid(x.a).slice(0, 60) === text.slice(0, 60));
};
// Which of the chat's questions are in it, in the order they come
const inDoc = (doc) => {
  const said = doc.split(/(?:^|\n\n)## Me\n\n/).slice(1).map((t) => solid(t.split("\n\n")[0]));
  return said.map((s) => chat.findIndex((x) => solid(x.q) === s));
};
const inOrder = (a) => a.every((n, i) => n >= 0 && (!i || n > a[i - 1]));

// ---------- claude.ai ----------
if (!only || only === "claude") {
  site = "claude";
  await open(site, `https://claude.ai/chat/${ID}`);
  const first = await ask(12, "Integrate twice", "why twice?");
  ok(marked(first.doc) === 12, "claude.ai, scrolled up in a long chat: the answer you asked about is the one that's marked", marked(first.doc));
  ok(inDoc(first.doc).length === 40 && inOrder(inDoc(first.doc)), "...and all of the chat goes along, though the page holds only a part of it", inDoc(first.doc).length);
  const n = reads.length;
  for (const i of [30, 5, 22]) await go(i), await wait(250);
  const other = await ask(18, "Integrate twice", "and here?");
  ok(marked(other.doc) === 18, "a question somewhere else: that answer is marked", marked(other.doc));
  ok(reads.length === n, "claude.ai isn't asked for the chat again just because you scrolled", [n, reads.length]);
  // the chat goes on: a follow-up in a note brings what's new, once
  const say = async (q, a) => (await page.evaluate(([q, a]) => live.say(q, a, { ms: 5, step: 60 }), [q, a]), chat.push({ q, a }), wait(500));
  await say("What about a beam with two supports?", "With two supports the moment is $M(x) = Rx$ near the end.\n\nThe largest deflection is in the middle.\n\nLet me know if you'd like me to go through any step in more detail.");
  const follow = async (words) => {
    const k = asked.length;
    await S(".card .foot textarea").last().click();
    await page.keyboard.type(words);
    await page.keyboard.press("Enter");
    for (let t = 0; t < 100 && asked.length === k; t++) await wait(100);
    await wait(500);
    return asked.at(-1).prompt;
  };
  await go(18, "Integrate twice");
  await wait(600);
  let more = await follow("Does that change with two supports?");
  ok(/<new_messages>/.test(more) && more.includes("two supports the moment is") && !more.includes(chat[39].a.slice(0, 40)) && (more.match(/## (Me|You)/g) || []).length === 2, "a follow-up brings what was said in the chat since then, and only that", more.slice(0, 500));
  more = await follow("Thanks, and why?");
  ok(!/<new_messages>/.test(more), "...once");
  const late = await ask(40, "largest deflection", "why the middle?");
  ok(marked(late.doc) === 40 && inDoc(late.doc).length === 41, "an answer that came since claude.ai's copy was read: marked, with the whole chat", [marked(late.doc), inDoc(late.doc).length]);
  // claude.ai doesn't give its copy: what this page has shown goes along
  broken = true;
  await page.reload();
  await page.waitForFunction(() => window.live && window.live.ready);
  chat = chat.slice(0, 40);
  await wait(1200);
  for (let i = 38; i >= 27; i -= 2) await go(i), await wait(200);
  const seen = await ask(24, "Integrate twice", "why?");
  const got = inDoc(seen.doc);
  ok(marked(seen.doc) === 24 && inOrder(got) && got.length >= 14 && got.at(-1) === 39, "without claude.ai's copy: what the page has shown so far goes along, in order", [marked(seen.doc), got]);
  ok(/missing/.test(seen.doc.slice(0, 80)), "...and it says that the beginning is missing", seen.doc.slice(0, 80));
  broken = false;
}

// ---------- ChatGPT ----------
if (!only || only === "chatgpt") {
  site = "chatgpt";
  reads.length = 0;
  await open(site, `https://chatgpt.com/c/${ID}`);
  const first = await ask(12, "Integrate twice", "why twice?");
  ok(marked(first.doc) === 12, "ChatGPT, scrolled up in a long chat: the answer you asked about is the one that's marked", marked(first.doc));
  ok(inDoc(first.doc).length === 40 && inOrder(inDoc(first.doc)), "...and all of the chat goes along", inDoc(first.doc));
  ok(!first.doc.includes("SECRET THINKING"), "...without ChatGPT's thinking");
  const n = reads.length;
  for (const i of [30, 5]) await go(i), await wait(250);
  await ask(18, "Integrate twice", "and here?");
  ok(reads.length === n && n <= 4, "ChatGPT isn't asked for the chat again just because you scrolled", [n, reads.length]);
  ok(!JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes(KEY), "the key ChatGPT's page uses is never saved");
  broken = true;
  reads.length = 0;
  await page.goto(`https://chatgpt.com/c/${ID.replace("aaaaaaaa", "bbbbbbbb")}`);
  await page.waitForFunction(() => window.live && window.live.ready);
  await wait(1200);
  for (let i = 38; i >= 27; i -= 2) await go(i), await wait(200);
  const seen = await ask(24, "Integrate twice", "why?");
  const got = inDoc(seen.doc);
  ok(marked(seen.doc) === 24 && inOrder(got) && got.length >= 14 && got.at(-1) === 39, "when its copy can't be read: what the page has shown so far goes along, in order", [marked(seen.doc), got]);
  ok(reads.length <= 4, "...and it isn't tried over and over", reads.length);
  broken = false;
}

// ---------- Gemini ----------
if (!only || only === "gemini") {
  site = "gemini";
  await open(site, "https://gemini.google.com/app/1a2b3c4d5e6f7a8b", { keep: 14 });
  for (const i of [36, 30, 26, 22, 18, 14]) await go(i), await wait(300);
  const first = await ask(12, "Integrate twice", "why twice?");
  const got = inDoc(first.doc);
  ok(marked(first.doc) === 12, "Gemini, scrolled up: the answer you asked about is the one that's marked", marked(first.doc));
  ok(inOrder(got) && got.at(-1) === 39 && got.length >= 26, "...with all that the page has shown, also what it has let go of since", got);
}

await ctx.close();
server.close();
