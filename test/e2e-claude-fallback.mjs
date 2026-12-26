// If claude.ai's private API breaks, Margin should still answer by asking in a
// background claude.ai tab. Serves a stand-in claude.ai over local HTTPS whose
// API refuses completions. Run: node test/e2e-claude-fallback.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-cl-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const hits = [];
let newChat = null; // the page a new chat gets (below)
let broken = "asking"; // what of its API doesn't work
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const p = new URL(req.url, "https://claude.ai").pathname;
  hits.push(`${req.method} ${req.url}`);
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  const orgs = [{ uuid: "org-1", capabilities: ["chat"] }];
  if (p === "/api/organizations") return json(200, broken === "list" ? { data: orgs } : orgs);
  if (broken === "page" && p.startsWith("/api/")) return res.writeHead(200, { "content-type": "text/html" }), res.end("<!doctype html><title>Claude</title><p>Something new</p>");
  if (p.endsWith("/chat_conversations")) return broken === "chats" ? json(500, { error: { message: "oops" } }) : json(200, { uuid: "side-1" });
  if (p.endsWith("/completion")) return broken === "refused" ? json(403, { error: { type: "permission_error", message: "Not for this app" } }) : json(400, { error: { message: "unknown field" } }); // the API "changed"
  if (p.startsWith("/api/")) return json(200, {});
  res.writeHead(200, { "content-type": "text/html" });
  res.end((p === "/new" && newChat) || fs.readFileSync(path.join(here, "mock-claude.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-cl-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${server.address().port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
// a fresh install opens a welcome tab: close it so the test page is the one in front
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
await page.goto("https://claude.ai/chat/11111111-2222-4333-8444-555555555555");
await page.waitForSelector(".font-claude-response .katex-display");
await page.waitForTimeout(1200);
const S = (sel) => page.locator("margin-notes").locator(sel);
const eq = page.locator(".font-claude-response .katex-display").first();
const b = await eq.boundingBox();
await page.mouse.move(b.x + 120, b.y + b.height / 2, { steps: 5 });
await page.waitForTimeout(300);
await page.keyboard.press("Alt+KeyQ");
await page.waitForTimeout(300);
ok(await S(".compose textarea").isVisible(), "Alt+Q opens the composer for the hovered line");
await page.keyboard.type("Where does the minus sign come from?");
await page.keyboard.press("Enter");
await S('.card .a:has-text("Via the helper tab")').waitFor({ timeout: 40000 });
ok(hits.some((h) => h.includes("/completion")), "tried claude.ai's API first");
ok(ctx.pages().some((p) => p.url().includes("/new")), "then asked in a background claude.ai tab");
ok((await S(".card .err").count()) === 0, "no error shown to you; the answer just arrived");

// other things of it that can break: its page still answers
for (const [what, says] of [["chats", "no chat for the question"], ["page", "a web page instead of data"], ["refused", "a no that isn't about your login"], ["list", "your organization, wrapped in something"]]) {
  broken = what;
  // (as on a new computer: no side chat yet)
  await page.goto("about:blank");
  await ctx.serviceWorkers()[0].evaluate(async () => chrome.storage.local.remove(Object.keys(await chrome.storage.local.get(null)).filter((k) => k === "sideChats" || k.startsWith("margin:claude:"))));
  await page.goto("https://claude.ai/chat/11111111-2222-4333-8444-555555555555");
  await page.waitForSelector(".font-claude-response .katex-display");
  await page.waitForTimeout(1200);
  const had = await S(".card[data-id]").count();
  await page.locator(".font-claude-response p").first().dblclick({ position: { x: 80, y: 14 } });
  await S(".compose textarea").waitFor();
  await page.keyboard.type("Why is that?");
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => { const c = [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card[data-id]")]; return c.length > n && c.every((x) => !x.matches(".busy")); }, had, { timeout: 30000 }).catch(() => {});
  const err = await S(".card .err").allInnerTexts();
  ok(!err.length && (await S('.card .a:has-text("Via the helper tab")').count()) === had + 1, `claude.ai gives ${says}: still an answer ${err.join()}`);
  await S(".card[data-id]").last().hover();
  await S('.card[data-id] [data-act="del"]').last().click();
  await page.waitForTimeout(400);
}
broken = "asking";
await page.reload();
await page.waitForSelector(".font-claude-response .katex-display");
await page.waitForTimeout(1200);

// claude.ai's page since autumn 2026 (mock-live.html), as an empty chat. Each question gets an answer
// longer than the screen, with folded rows about Claude's thinking and its search in it.
const inPage = () => {
  const say = live.say;
  live.say = (q) => {
    const n = live.chat.length + 1;
    return say(q, [`Answer ${n}: it's the sign convention.`, ...Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of answer ${n}.`), `The end of answer ${n}.`].join("\n\n"), { ms: 10, step: 60 });
  };
  const row = (says, folded) => {
    const el = document.createElement("div");
    el.setAttribute("data-cds", "TurnStatus");
    el.innerHTML = `<span>${says}</span><div hidden>${folded}</div>`;
    return el;
  };
  new MutationObserver(() => {
    for (const a of document.querySelectorAll('[data-cds="AssistantMessage"]:not(:has([data-cds="TurnStatus"]))'))
      a.prepend(row("Thought for 8s", "<p>The student wants to know about the sign.</p>"), row("Searched the web", '<a href="https://example.com/beams">Beams</a>'));
  }).observe(document.body, { childList: true, subtree: true });
};
newChat = fs
  .readFileSync(path.join(here, "mock-live.html"), "utf8")
  .replace("<body>", "<body><script>window.__live = { n: 0 }</script>")
  .replace("</body>", () => `<script>(${inPage})()</script></body>`);
await page.locator(".font-claude-response p").first().dblclick({ position: { x: 80, y: 14 } });
await S(".compose textarea").waitFor();
await page.keyboard.type("And why is that?");
await page.keyboard.press("Enter");
const note = S(".card[data-id]");
// what the note says once answer n is done, and whether that's all of it
const answer = async (n) => {
  await note.locator(`.turns > .a:has-text("Answer ${n}")`).waitFor({ timeout: 40000 }).catch(() => {});
  await S(".card.busy").waitFor({ state: "detached", timeout: 40000 }).catch(() => {});
  const said = (await note.locator(".turns > .a").last().innerText()).replace(/\s+/g, " ").trim();
  const lines = [`Answer ${n}: it's the sign convention.`, ...Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of answer ${n}.`), `The end of answer ${n}.`];
  return { said, whole: lines.every((l) => said.includes(l)) };
};
const one = await answer(1);
ok(one.whole, `the new claude.ai page: the whole answer is there (…${one.said.slice(-40)})`);
ok(one.said.startsWith("Answer 1") && !/Thought for|student|Searched|example\.com/.test(one.said), `...and nothing else, like "Thought for 8s" or "Searched the web" (${one.said.slice(0, 60)}…)`);
// Follow-ups, in the same tab: while the next answer is written, the page takes the ones before it
// out. That one is still read to its end, and only that one.
for (const n of [2, 3]) {
  await note.locator(".foot textarea").focus();
  await page.keyboard.type(`And question ${n}?`);
  await page.keyboard.press("Enter");
  const next = await answer(n);
  ok(next.whole, `...the answer to follow-up ${n - 1} is whole too (…${next.said.slice(-40)})`);
  ok(next.said.startsWith(`Answer ${n}`) && !new RegExp(`answer [^${n}]\\b`, "i").test(next.said), `...with nothing of the answers before it (${next.said.slice(0, 60)}…)`);
}
await ctx.close();
server.close();
