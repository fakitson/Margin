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
let plan = []; // what the next completions do: "ok" | "503" | "overloaded" | "reset" | "hang" | "404"
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const ANSWER = "Because the wall clamps the beam, so $C_1 = 0$.";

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
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) {
        creates.push(data);
        return json(200, { uuid: data.uuid, name: data.name });
      }
      if (p.endsWith("/completion")) {
        const rec = { conv: p.split("/").slice(-2)[0], body: data, closedEarly: false };
        completions.push(rec);
        const what = plan.shift() || "ok";
        if (what === "503") return json(503, { error: { message: "busy" } });
        if (what === "404") return json(404, { error: { message: "not found" } });
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }));
        if (what === "overloaded") return res.end(ev({ type: "content_block_delta", delta: { text: "Be" } }) + ev({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }));
        if (what === "reset" || what === "hang") {
          res.write(ev({ type: "content_block_delta", delta: { text: "Because the wall " } }));
          res.on("close", () => (rec.closedEarly = !res.writableEnded));
          if (what === "reset") setTimeout(() => req.socket.destroy(), 150);
          return; // "hang": never finishes
        }
        let s = "";
        for (const part of ANSWER.match(/.{1,12}/gs)) s += ev({ type: "content_block_delta", delta: { type: "text_delta", text: part } });
        return res.end(s + ev({ type: "message_stop" }));
      }
      const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && m) return json(200, { uuid: m[1], name: "chat" });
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
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP chatgpt.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port}`,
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

// 6) you deleted the side chat in claude.ai: Margin makes a new one and answers anyway
completions.length = 0;
plan = ["404", "ok"];
await ask("Where does the minus come from?");
await waitAnswer("clamps the beam");
const made2 = creates.filter((c) => /Margin notes/.test(c.name || ""));
ok(made2.length === 2 && completions.at(-1).conv === made2[1].uuid, `deleted side chat -> a new one, and the answer arrives (${made2.length})`);
const shared = await sw.evaluate(() => chrome.storage.local.get("sideChats").then((r) => r.sideChats));
ok(shared && shared._ === made2[1].uuid, "the new side chat is remembered for next time");

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(" | ")})`);
await ctx.close();
server.close();
console.log(process.exitCode ? "some checks FAILED" : "all checks passed");
