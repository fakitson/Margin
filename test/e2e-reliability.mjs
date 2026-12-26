// Margin keeps answering when claude.ai misbehaves: busy errors are retried, an answer
// cut off half-way keeps what arrived, deleting a note stops its answer, and side chats
// don't pile up in your history (one shared "✎ Margin notes" chat).
// Serves a stand-in claude.ai over local HTTPS. Run: node test/e2e-reliability.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-rel-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });


const CONV_X = "aaaaaaaa-1111-4111-8111-111111111111";
const CONV_Y = "bbbbbbbb-2222-4222-8222-222222222222";
const creates = [];
const completions = []; // { conv, body, closedEarly }
const pages = [];
let plan = []; // what the next completions do: "ok" | "503" | "overloaded" | "reset" | "hang" | "404" | "slow" | "409" | "413" | "html" | "parent404" | "model403" | "nostop" | "think"
let limitEnds = 0; // when your usage limit ends (seconds), as claude.ai says it
let convDelay = 0; // how long claude.ai takes to send its copy of the main chat
let project = null; // the Claude Project the main chat is in
const never = {}; // how many more requests of a kind get no answer at all: { orgs, chat, list, create } (a question: plan "never")
const streaming = new Set(); // side chats answering right now: claude.ai says 409 to a second message
let elsewhere = 0; // until then every side chat is busy with another tab's notes
let slowMs = 2500; // how long a "slow" answer takes
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const ANSWER = "Because the wall clamps the beam, so $C_1 = 0$.";
const SOURCE = "It's in [any beam textbook](https://chatgpt.com/a-source), because the wall clamps the beam.";

const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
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
      const kind = p === "/api/organizations" ? "orgs" : p.endsWith("/chat_conversations") ? (req.method === "POST" ? "create" : "list") : req.method === "GET" && /\/chat_conversations\/[^/]+$/.test(p) ? "chat" : "";
      if (never[kind] > 0) return void never[kind]--;
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) {
        creates.push(data);
        return json(200, { uuid: data.uuid, name: data.name });
      }
      if (p.endsWith("/completion")) {
        const rec = { conv: p.split("/").slice(-2)[0], body: data, closedEarly: false, at: Date.now() };
        completions.push(rec);
        if (streaming.has(rec.conv) || Date.now() < elsewhere) return (rec.status = 409), json(409, { error: { type: "conflict", message: "Conversation is busy" } });
        const what = plan.shift() || "ok";
        rec.what = what;
        if (what === "never") return;
        if (what === "503") return json(503, { error: { message: "busy" } });
        if (what === "404") return json(404, { error: { message: "not found" } });
        if (what === "limit") return json(429, { type: "error", error: { type: "rate_limit_error", message: JSON.stringify({ type: "exceeded_limit", resetsAt: limitEnds, remaining: null }) } });
        if (what === "drop") return req.socket.destroy();
        if (what === "409") return json(409, { error: { type: "conflict", message: "Conversation is busy" } });
        if (what === "413") return json(413, { error: { type: "invalid_request_error", message: "Prompt is too long" } });
        if (what === "parent404") return json(404, { error: { type: "not_found_error", message: "Parent message not found" } });
        if (what === "model403") return data.model ? (plan.unshift("ok"), json(403, { error: { type: "permission_error", message: "Your plan doesn't include this model" } })) : json(500, {});
        if (what === "html") return res.writeHead(200, { "content-type": "text/html" }), res.end("<!doctype html><html><body><a href=/login>Log in</a></body></html>");
        res.writeHead(200, { "content-type": "text/event-stream" });
        streaming.add(rec.conv);
        res.on("close", () => streaming.delete(rec.conv));
        if (what === "nostop") return res.end(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }) + ev({ type: "content_block_delta", delta: { text: "Because the wall " } }));
        if (what === "think") return res.end(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }) + ev({ type: "content_block_delta", delta: { type: "thinking_delta", thinking: "Let me think" } }) + ev({ type: "message_stop" }));
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }));
        if (what === "overloaded") return res.end(ev({ type: "content_block_delta", delta: { text: "Be" } }) + ev({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }));
        if (what === "reset" || what === "hang") {
          res.write(ev({ type: "content_block_delta", delta: { text: "Because the wall " } }));
          res.on("close", () => (rec.closedEarly = !res.writableEnded));
          if (what === "reset") setTimeout(() => req.socket.destroy(), 150);
          return; // "hang": never finishes
        }
        let s = "";
        for (const part of (what === "source" ? SOURCE : ANSWER).match(/.{1,12}/gs)) s += ev({ type: "content_block_delta", delta: { type: "text_delta", text: part } });
        if (what === "slow") return setTimeout(() => res.end(s + ev({ type: "message_stop" })), slowMs);
        return res.end(s + ev({ type: "message_stop" }));
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return setTimeout(() => json(200, { uuid: m[1], name: "chat", ...(project ? { project_uuid: project } : {}) }), convDelay);
      return json(200, {});
    });
    return;
  }
  pages.push(`https://${host}${req.url}`);
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, "mock-claude.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-rel-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
// notes are saved a moment after they change
const stored = async (key) => (await new Promise((r) => setTimeout(r, 600)), sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key));

// a fresh install opens a welcome tab: close it so the test page is the one in front
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const S = (sel) => page.locator("margin-notes").locator(sel);
// double-click a line of the answer, ask, and wait for the answer to contain `expect`
async function askAbout(lineLoc, question, expect) {
  await lineLoc.scrollIntoViewIfNeeded();
  const b = await lineLoc.boundingBox();
  await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 5 });
  await page.waitForTimeout(300);
  await page.mouse.dblclick(b.x + 80, b.y + b.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
  await S(`.card .a:has-text("${expect}")`).waitFor({ timeout: 60000 }).catch(async (e) => {
    console.log("DIAG bubble:", await S(".card").first().innerText().catch(() => "(none)"));
    for (const p of ctx.pages()) console.log("DIAG tab:", p.url());
    throw e;
  });
}
const openClaude = async (conv) => {
  await page.goto(`https://claude.ai/chat/${conv}`);
  await page.waitForSelector(".font-claude-response .katex-display");
  await page.waitForTimeout(1000);
};
const claudeLine = () => page.locator(".font-claude-response p", { hasText: "no deflection and no slope" });


const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
async function ask(question) {
  const lineLoc = claudeLine();
  await lineLoc.scrollIntoViewIfNeeded();
  const b = await lineLoc.boundingBox();
  await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 5 });
  await page.waitForTimeout(300);
  await page.mouse.dblclick(b.x + 80, b.y + b.height / 2);
  await S(".compose textarea").waitFor();
  answeredBefore = await S('.card .a:has-text("clamps the beam")').count();
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
}
// waits for one more note with this answer than there were when you asked
let answeredBefore = 0;
const waitAnswer = async (text, timeout = 20000) => {
  const want = answeredBefore + 1;
  await page.waitForFunction(
    ([t, n]) => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card .a")].filter((a) => a.textContent.includes(t)).length >= n,
    [text, want],
    { timeout }
  );
};
const deleteAll = async () => {
  while (await S(".card:not(.composer)").count()) {
    await S('.card:not(.composer) [data-act="del"]').first().click({ force: true });
    await page.waitForTimeout(150);
  }
};

// a chat you haven't asked in yet, with nothing left from the check before
const chat = (n) => `cccccccc-3333-4333-8333-${String(n).padStart(12, "0")}`;
const fresh = async (n) => {
  await deleteAll();
  completions.length = creates.length = 0;
  plan = [];
  await openClaude(chat(n));
};

// 1) claude.ai busy twice (HTTP 503, then an "overloaded" stream error): Margin waits and tries again
await openClaude(CONV_X);
plan = ["503", "overloaded", "ok"];
await ask("Why are the constants zero?");
await waitAnswer("clamps the beam");
ok(completions.length === 3, `busy twice -> asked 3 times, then answered (${completions.length} tries)`);
ok((await S(".card .err").count()) === 0, "no error left on the note");
ok(!pages.some((u) => u.includes("/new")), "no helper tab for a busy claude.ai");

// 2) the prompt makes the side chat answer like a tutor, about the part, without doubting it
const prompt = completions.at(-1).body.prompt;
ok(/Be my tutor/.test(prompt) && /Take that conversation as given/.test(prompt) && /don't say you can't see that chat/.test(prompt), "prompt: tutor about the part, trusts the conversation");
ok(prompt.includes(`Today is ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`), "prompt says today's date (no outdated answers)");

// 3) every try cut off half-way: the note keeps what arrived and says it was cut off
completions.length = 0;
plan = ["reset", "reset", "reset"];
await ask("What does the minus sign mean?");
await S(".card .err").first().waitFor({ timeout: 20000 });
const cut = await S(".card").last().innerText();
ok(completions.length === 3, `connection lost 3 times -> 3 tries (${completions.length})`);
ok(/Because the wall/.test(cut) && /cut off/i.test(cut), "keeps the part that arrived and says the answer was cut off");
ok((await S('.card [data-act="retry"]').count()) >= 1, "Try again is offered");

// 4) deleting a note while its answer is arriving stops the request
await deleteAll();
completions.length = 0;
plan = ["hang"];
await ask("Hang on, why?");
await S('.card .a:has-text("Because the wall")').waitFor({ timeout: 10000 });
await S('.card:not(.composer) [data-act="del"]').first().click({ force: true });
await page.waitForTimeout(800);
ok(completions.length === 1 && completions[0].closedEarly, "deleting the note cancels its answer (request closed)");
ok(errors.length === 0, `no page errors so far (${errors.slice(0, 2).join(" | ")})`);

// 5) a second chat shares the same side chat: history gets one "✎ Margin notes", not one per chat
const madeBefore = creates.filter((c) => /Margin notes/.test(c.name || "")).length;
await openClaude(CONV_Y);
completions.length = 0;
plan = ["ok"];
await ask("Why are the constants zero?");
await waitAnswer("clamps the beam");
const made = creates.filter((c) => /Margin notes/.test(c.name || ""));
ok(madeBefore === 1 && made.length === 1, `two chats, one side chat in your history (${made.length})`);
ok(completions[0].conv === made[0].uuid, "the second chat's note asked in that same side chat");
ok(made[0].is_temporary === true && !made[0].project_uuid, "outside a Project, that side chat is incognito: claude.ai keeps it out of your chat list");
ok((await S('.card a[href^="/chat/"]').count()) === 0, "a note answered in an incognito side chat doesn't offer ↗ (claude.ai may not open it later)");

// 6) you deleted the side chat in claude.ai: Margin makes a new one and answers anyway
completions.length = 0;
plan = ["404", "ok"];
await ask("Where does the minus come from?");
await waitAnswer("clamps the beam");
const made2 = creates.filter((c) => /Margin notes/.test(c.name || ""));
ok(made2.length === 2 && completions.at(-1).conv === made2[1].uuid, `deleted side chat -> a new one, and the answer arrives (${made2.length})`);
const shared = await sw.evaluate(() => chrome.storage.local.get("sideChats").then((r) => r.sideChats));
ok(shared && shared._i === made2[1].uuid && made2[1].is_temporary === true, "the new side chat is incognito too, and remembered for next time");

// 6b) a chat that had Margin's normal "✎ Margin notes" from before: its next note goes to the
// incognito one, not the old chat in your list
await sw.evaluate(async (k) => {
  const r = await chrome.storage.local.get(k);
  await chrome.storage.local.set({ [k]: { ...(r[k] || { notes: [] }), sideConvId: "old-normal-side-chat", sideProject: null, sideSlot: undefined } });
}, `margin:claude:${CONV_Y}`);
await openClaude(CONV_Y);
completions.length = 0;
plan = ["ok"];
await ask("And why is the slope zero?");
await waitAnswer("clamps the beam");
ok(completions.length >= 1 && completions.at(-1).conv === made2[1].uuid, `a chat's old normal side chat isn't used for new notes: the incognito one is (${completions.at(-1) && completions.at(-1).conv})`);

// 7) speed: what a question needs is fetched while you type, so Enter sends at once
await deleteAll();
await openClaude(CONV_X);
convDelay = 1500; // a slow claude.ai copy of the chat
completions.length = 0;
plan = ["ok"];
{
  const lineLoc = claudeLine();
  await lineLoc.scrollIntoViewIfNeeded();
  const b = await lineLoc.boundingBox();
  await page.mouse.move(b.x + 80, b.y + b.height / 2, { steps: 5 });
  await page.waitForTimeout(300);
  await page.mouse.dblclick(b.x + 80, b.y + b.height / 2);
  await S(".compose textarea").waitFor();
  await page.keyboard.type("Why are the constants zero?");
  await page.waitForTimeout(2000); // you type for a couple of seconds
  const t = Date.now();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 200 && !completions.length; i++) await page.waitForTimeout(10);
  const ms = completions.length ? completions[0].at - t : 1e9;
  ok(ms < 800, `Enter -> question sent in ${ms} ms (the chat copy and the side chat were ready)`);
}
await S('.card .a:has-text("clamps the beam")').waitFor({ timeout: 20000 });
// claude.ai's copy never comes: the page's own copy is used after at most ~3 s
await deleteAll();
convDelay = 60000;
completions.length = 0;
await openClaude(CONV_Y);
{
  const t = Date.now();
  await ask("Why are the constants zero?");
  for (let i = 0; i < 300 && !completions.length; i++) await page.waitForTimeout(25);
  const ms = completions.length ? completions[0].at - t : 1e9;
  ok(ms < 6000, `claude.ai's copy of the chat hangs -> sent anyway from the page (${ms} ms after opening the box)`);
}
await S('.card .a:has-text("clamps the beam")').waitFor({ timeout: 20000 });
convDelay = 0;

// 8) two notes at once: the busy side chat isn't asked again (no 409); a spare side chat answers the second
await deleteAll();
completions.length = 0;
creates.length = 0;
plan = ["slow", "ok"];
await ask("Why are the constants zero?");
for (let i = 0; i < 100 && !completions.length; i++) await page.waitForTimeout(25);
await ask("Why are the constants zero? (again)");
await page.waitForFunction(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card .a")].filter((a) => a.textContent.includes("clamps the beam")).length >= 2, null, { timeout: 20000 });
ok(completions.length === 2 && completions[0].conv !== completions[1].conv && !completions.some((c) => c.status === 409), `second note went to a spare side chat, no busy error (${completions.map((c) => c.status || c.what).join(",")})`);
ok(creates.some((c) => /Margin notes 2/.test(c.name || "")), "the spare is one more side chat, made once");
ok((await S(".card .err").count()) === 0, "both notes answered, no error");
// another tab is using the side chat (claude.ai says 409): the spare answers instead
completions.length = 0;
plan = ["409", "ok"];
answeredBefore = 2;
await ask("What does the minus sign mean?");
answeredBefore = 2;
await waitAnswer("clamps the beam");
ok(completions.length === 2 && completions[0].conv !== completions[1].conv && (await S(".card .err").count()) === 0, `busy side chat (409) -> answered in another one right away (${completions.length} tries)`);
const spareMade = creates.filter((c) => /Margin notes 2/.test(c.name || "")).length;
ok(spareMade === 1, `the spare side chat is reused (${spareMade} made)`);

// 9) too long (413): the conversation is shrunk and sent again; if it never fits, a clear message
await deleteAll();
completions.length = 0;
plan = ["413", "ok"];
await ask("Why are the constants zero?");
await waitAnswer("clamps the beam");
ok(completions.length === 2 && completions[1].body.attachments.length === 1, "413 -> sent again with a shorter conversation, answered");
await deleteAll();
completions.length = 0;
plan = ["413", "413", "413", "413", "ok"];
await ask("Why are the constants zero?");
await waitAnswer("clamps the beam");
ok((await S(".card .err").count()) === 0 && /only the part of the answer around my line/.test(completions[completions.length - 1].body.attachments[0].extracted_content), "a very long chat: shrunk down to the part around the line, still answered");
await deleteAll();
completions.length = 0;
plan = Array(12).fill("413");
await ask("Why are the constants zero?");
await S(".card .err").first().waitFor({ timeout: 20000 });
ok(/too long for Claude/i.test(await S(".card .err").first().innerText()) && !pages.some((u) => u.includes("/new")), "never fits -> 'too long' message, no helper tab");

// 10) a web page instead of an answer (logged out): a short human message, no retries
await deleteAll();
completions.length = 0;
plan = ["html"];
await ask("Why are the constants zero?");
await S(".card .err").first().waitFor({ timeout: 20000 });
ok(/logged out/i.test(await S(".card .err").first().innerText()) && completions.length === 1, "login page -> 'not logged in', asked once");

// 11) a stream that stops without finishing, and one with only thinking: tried again, answered
for (const kind of ["nostop", "think"]) {
  await deleteAll();
  completions.length = 0;
  plan = [kind, "ok"];
  await ask("Why are the constants zero?");
  await waitAnswer("clamps the beam");
  ok(completions.length === 2 && (await S(".card .err").count()) === 0, `${kind === "nostop" ? "stream ended without message_stop" : "only thinking, no text"} -> tried again and answered`);
}

// 12) a follow-up whose earlier answer is gone (parent not found): asked afresh in the same side chat
completions.length = 0;
const madeBefore12 = creates.length;
plan = ["parent404", "ok"];
{
  const card = S(".card:not(.composer)").last();
  await card.locator(".foot textarea").focus();
  await page.keyboard.type("And the slope?");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card .a")].filter((a) => a.textContent.includes("clamps the beam")).length >= 2, null, { timeout: 20000 });
}
ok(completions.length === 2 && completions[0].body.parent_message_uuid !== completions[1].body.parent_message_uuid && completions[1].body.attachments.length === 1 && /Now: /.test(completions[1].body.prompt), "parent not found -> fresh branch with the whole context and the earlier turns");
ok(creates.length === madeBefore12 && (await S(".card .err").count()) === 0, "no new side chat, no error");

// 13) a model your plan doesn't have: your usual model answers, and it isn't tried again
await sw.evaluate(() => chrome.storage.local.set({ model: "claude-opus-5-5" }));
await page.waitForTimeout(200);
await deleteAll();
completions.length = 0;
plan = ["model403"];
await ask("Why are the constants zero?");
await waitAnswer("clamps the beam");
ok(completions.length === 2 && completions[0].body.model === "claude-opus-5-6" && !completions[1].body.model && (await S(".card .err").count()) === 0, "model refused -> answered with the usual model");
await deleteAll();
completions.length = 0;
await ask("What does the minus sign mean?");
await waitAnswer("clamps the beam");
ok(completions.length === 1 && !completions[0].body.model, "the refused model isn't tried again on every note");
await sw.evaluate(() => chrome.storage.local.set({ model: "" }));

// 14) no answer: the note says why in plain words, with only what can help, and nothing empty below
const errorNote = () =>
  S(".card:has(.err)").last().evaluate((c) => {
    const box = c.getBoundingClientRect();
    return { says: c.querySelector(".err-msg").innerText, can: [...c.querySelectorAll(".err-acts > *")].map((b) => b.innerText), under: Math.round(box.bottom - c.querySelector(".foot .field").getBoundingClientRect().bottom) };
  });
for (const [name, ends] of [["today", new Date(Date.now() + 9e5)], ["another day", new Date(Date.now() + 50 * 36e5)]]) {
  await deleteAll();
  completions.length = 0;
  limitEnds = Math.floor(ends / 1000);
  plan = ["limit"];
  await ask("Why are the constants zero?");
  await S(".card .err").first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  const e = await errorNote();
  const [local, today, weekday] = await page.evaluate((t) => [new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "\u00a0"), new Date(t).toDateString() === new Date().toDateString(), new Date(t).toLocaleDateString("en", { weekday: "long" })], limitEnds * 1000);
  ok(e.says === `You've hit your Claude usage limit for now. It resets ${today ? "" : `on ${weekday} `}at ${local}.` && completions.length === 1, `usage limit: the note says when it resets, ${name} (${e.says})`);
  if (name === "today") {
    ok(e.can.join() === "Try again", `...and offers only what can help: the main chat has the same limit (${e.can.join(", ")})`);
    ok(e.under <= 18, `...with no empty strip under it (${e.under} px)`);
  }
}
await deleteAll();
completions.length = 0;
plan = Array(12).fill("drop"); // (the browser itself tries a lost request again)
await ask("Why are the constants zero?");
await S(".card .err").first().waitFor({ timeout: 20000 });
{
  const e = await errorNote();
  plan = [];
  ok(e.says === "Couldn't reach Claude. Check your internet connection." && e.can.join() === "Try again", `claude.ai can't be reached: said as that, not as "Claude is busy" (${e.says})`);
}

// ...an answer that names its source: the link opens in a new tab, and the note stays as you left it
await deleteAll();
plan = ["source"];
await ask("Where's this from?");
await waitAnswer("clamps the beam");
await page.waitForTimeout(600);
{
  const at = () => S(".card:not(.composer)").last().evaluate((c) => (({ x, y, width, height }) => [x, y, width, height].map(Math.round).join())(c.getBoundingClientRect()));
  const was = await at();
  const other = ctx.waitForEvent("page", { timeout: 6000 }).catch(() => null);
  await S(".card .a a").first().click({ timeout: 3000 }).catch(() => {});
  const tab = await other;
  if (tab) await tab.waitForLoadState().catch(() => {});
  ok(tab && pages.at(-1) === "https://chatgpt.com/a-source" && page.url().includes("claude.ai/chat"), `a link in an answer opens in a new tab (${pages.at(-1)})`);
  if (tab) await tab.close();
  await page.bringToFront();
  await page.waitForTimeout(300);
  ok((await at()) === was, `...and the note stays as you left it (${was} -> ${await at()})`);
}

// 15) you're offline: the note says so at once, and asks by itself when you're back
await deleteAll();
completions.length = 0;
plan = ["ok"];
await ctx.setOffline(true);
{
  const t = Date.now();
  await ask("Why are the constants zero?");
  await S(".card .err").first().waitFor({ timeout: 20000 }).catch(() => {});
  const e = await errorNote().catch(() => ({ says: "(no error)", can: [] }));
  ok(e.says === "You're offline. Margin asks as soon as you're back." && !completions.length, `offline: the note says so (${e.says}, ${Date.now() - t} ms after opening the box)`);
}
await ctx.setOffline(false);
await waitAnswer("clamps the beam", 10000).catch(() => {});
ok(completions.length === 1 && (await S('.card .a:has-text("clamps the beam")').count()) === 1 && (await S(".card .err").count()) === 0, `...back online: it's asked and answered without a click (${completions.length} asked)`);

// 16) a request claude.ai never answers: the note goes on by itself, or says so in one line
{
  // (Margin's time limits, made short here: they're in its own world in the page)
  const SHORT = { readMs: 1500, extraMs: 800, projectMs: 1500, copyMs: 3000, firstMs: 1500, idleMs: 2500 };
  const cdp = await ctx.newCDPSession(page);
  cdp.on("Runtime.executionContextCreated", ({ context: c }) => {
    if (c.origin.startsWith("chrome-extension://")) cdp.send("Runtime.evaluate", { contextId: c.id, expression: `setTimeout(function go() { window.MarginClaude ? Object.assign(window.MarginClaude.LIMITS, ${JSON.stringify(SHORT)}) : setTimeout(go, 5); })` }).catch(() => {});
  });
  await cdp.send("Runtime.enable");
  const outcome = async (ms = 12000) => {
    const t = Date.now();
    const card = S(".card[data-id]").last();
    await card.waitFor({ timeout: 5000 });
    for (; Date.now() - t < ms && (await card.evaluate((c) => c.classList.contains("busy"))); ) await page.waitForTimeout(50);
    const r = await card.evaluate((c) => ({ busy: c.classList.contains("busy"), a: [...c.querySelectorAll(".turns > .a")].at(-1).innerText.trim(), says: c.querySelector(".err-msg")?.innerText || "", can: [...c.querySelectorAll(".err-acts > *")].map((b) => b.innerText).join() }));
    return { ...r, good: !r.busy && !r.says && /clamps the beam/.test(r.a), told: `${r.busy ? "still waiting" : r.says || "answered"} after ${Date.now() - t} ms` };
  };

  never.orgs = 1;
  await fresh(1);
  await ask("Why are the constants zero?");
  let r = await outcome();
  ok(r.good, `your organization isn't told the first time -> asked again by itself, answered (${r.told})`);

  await sw.evaluate(() => chrome.storage.local.remove("sideChats"));
  never.create = 1;
  await fresh(2);
  await ask("Why are the constants zero?");
  r = await outcome();
  ok(r.good, `the side chat isn't made the first time -> made again by itself, answered (${r.told})`);

  project = "dddddddd-4444-4444-8444-444444444444";
  never.chat = 99;
  await fresh(3);
  await ask("Why are the constants zero?");
  r = await outcome();
  ok(r.good, `the copy of the chat and its Project never come -> answered without them (${r.told})`);
  never.chat = 0;
  await ask("And why is the slope zero?");
  await outcome();
  ok(creates.some((c) => c.project_uuid === project), `...and the next note looks for the Project again, and is answered in it (${creates.map((c) => c.project_uuid || "none").join()})`);
  project = null;

  await fresh(4);
  plan = ["never", "never", "never"];
  await ask("Why are the constants zero?");
  r = await outcome();
  ok(completions.length === 2 && r.says === "Claude stopped answering. Try again in a moment." && /^Try again/.test(r.can), `Claude never writes a word -> asked once more by itself, then one line and Try again (${completions.length} asked, ${r.told}, ${r.can})`);

  never.orgs = 99;
  await fresh(5);
  await ask("Why are the constants zero?");
  r = await outcome();
  ok(r.says === "Claude stopped answering. Try again in a moment." && /^Try again/.test(r.can), `claude.ai answers nothing at all -> one line and Try again (${r.told}, ${r.can})`);
  never.orgs = 0;
  await S('.card [data-act="retry"]').last().click({ timeout: 3000 }).catch(() => {});
  r = await outcome();
  ok(r.good, `...which answers it once claude.ai is back (${r.told})`);
  await cdp.detach();
}

// 17) more questions at once than side chats: each waits for its turn by itself, and is answered
{
  const all = () =>
    S(".card[data-id]").evaluateAll((cs) =>
      cs.map((c) => {
        const say = c.querySelector(".turns > .a:last-child > .skel .say");
        return { busy: c.classList.contains("busy"), good: /clamps the beam/.test([...c.querySelectorAll(".turns > .a")].at(-1).innerText), err: c.querySelector(".err-msg")?.innerText || "", says: say ? [...say.children].filter((x) => x.className !== "out").map((x) => x.textContent).join() : "" };
      })
    );
  const settled = async (ms) => {
    for (const t = Date.now(); Date.now() - t < ms && (await all()).some((c) => c.busy); ) await page.waitForTimeout(100);
    return all();
  };
  const told = (cs) => cs.map((c) => (c.busy ? "still waiting" : c.err || (c.good ? "answered" : "nothing"))).join(" | ");
  const asked = () => completions.filter((c) => c.status !== 409).map((c) => (c.body.prompt.match(/\bQ\d\b/g) || ["?"]).at(-1)).join(" ");
  const busy = () => completions.filter((c) => c.status === 409).length;

  slowMs = 8000; // (longer than Margin kept trying before)
  await sw.evaluate(() => chrome.storage.local.remove("sideChats"));
  await fresh(10);
  plan = Array(6).fill("slow");
  for (let i = 1; i <= 6; i++) await ask(`Q${i}`);
  await page.waitForTimeout(2200); // (each word stays long enough to be read)
  const meanwhile = await all();
  let cs = await settled(30000);
  ok(cs.length === 6 && cs.every((c) => c.good && !c.err), `6 questions at once: all answered, no error, no button to press (${told(cs)})`);
  ok(creates.length === 3 && !busy() && asked() === "Q1 Q2 Q3 Q4 Q5 Q6", `...three at a time, first come first served, with no more side chats than before (${creates.length} made, ${busy()} refused; ${asked()})`);
  ok(meanwhile.slice(3).every((c) => c.busy && c.says === "Next in line"), `...and the ones that wait say "Next in line" (${meanwhile.map((c) => c.says || "-").join(" | ")})`);

  // you delete one that waits: it's never asked, and the one behind it gets its turn
  slowMs = 4500;
  await fresh(11);
  plan = Array(5).fill("slow");
  for (let i = 1; i <= 5; i++) await ask(`Q${i}`);
  await S('.card[data-id] [data-act="del"]').nth(3).evaluate((b) => b.click());
  cs = await settled(20000);
  ok(cs.length === 4 && cs.every((c) => c.good && !c.err) && asked() === "Q1 Q2 Q3 Q5", `you delete one that waits: it's never asked, the one behind it is (${asked()}; ${told(cs)})`);

  // another tab's notes keep every side chat busy
  await fresh(12);
  elsewhere = Date.now() + 9000;
  await ask("Q1");
  cs = await settled(25000);
  ok(cs.length === 1 && cs[0].good && !cs[0].err && busy() >= 3 && busy() <= 12, `every side chat busy in another tab for 9 s: it waits, then it's answered (${told(cs)}; asked ${completions.length} times)`);
  elsewhere = 0;

  // you go on to another chat while one waits: it's still answered in the side chat of its own Project
  project = "eeeeeeee-5555-4555-8555-555555555555";
  await fresh(13);
  plan = Array(4).fill("slow");
  for (let i = 1; i <= 4; i++) await ask(`Q${i}`);
  await page.evaluate((c) => history.pushState(null, "", `/chat/${c}`), chat(14));
  for (const t = Date.now(); Date.now() - t < 15000 && !asked().includes("Q4"); ) await page.waitForTimeout(100);
  await page.waitForTimeout(slowMs);
  const inProject = creates.filter((c) => c.project_uuid === project).map((c) => c.uuid);
  const there = await stored(`margin:claude:${chat(13)}`);
  ok(asked() === "Q1 Q2 Q3 Q4" && inProject.length === 3 && completions.every((c) => inProject.includes(c.conv)), `you go on to another chat: the one that waits is asked in its own Project's side chat (${asked()}; ${completions.map((c) => inProject.indexOf(c.conv)).join()})`);
  ok(there && there.notes.length === 4 && there.notes.every((n) => /clamps the beam/.test(n.turns[0].a)), `...and its answer is kept with its chat (${there && there.notes.map((n) => n.turns[0].a.length).join()})`);
  project = null;
  slowMs = 2500;
}

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(" | ")})`);
await ctx.close();
server.close();
console.log(process.exitCode ? "some checks FAILED" : "all checks passed");
