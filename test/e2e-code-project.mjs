// Margin on the newer Claude Projects (claude.ai/code/project/<chan>?thread=<id>),
// whose threads are drawn by the Claude Code web UI: none of claude.ai's usual class
// names, a sidebar of threads, a bottom chat box. Also classic Projects: you start on
// /project/<uuid> and the site moves to /chat/<uuid> without a page load.
// Notes go through a normal claude.ai side chat (never typed into the project's own
// chat) with the conversation read from the page, and are kept per thread.
// Run: node test/e2e-code-project.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });

const CHAN = "chan_TEST";
const T1 = "cmsg_TEST";
const T2 = "cmsg_OTHER";
const T3 = "cmsg_EMPTY";
const PROJ = "0d0d0d0d-dddd-4ddd-8ddd-dddddddddddd";

// A stand-in for a Claude Code web UI thread page. Class names are made up (hashed,
// like CSS modules); nothing Margin knows by name. The page is a single-page app:
// clicking a thread in the sidebar changes ?thread= with history.pushState.
const CODE_PAGE = String.raw`<!doctype html>
<html><head><meta charset="utf-8"><title>Beam study</title>
<link rel="stylesheet" href="/__mock/katex.min.css"><script src="/__mock/katex.min.js"></script>
<style>
  html, body { margin: 0; height: 100%; background: #faf9f5; color: #29261b; font: 15px/1.6 system-ui, sans-serif; }
  .k1 { display: flex; height: 100%; }
  .k2 { width: 250px; flex: none; background: #f0eee6; border-right: 1px solid #e5e1d6; padding: 14px 10px; box-sizing: border-box; overflow-y: auto; }
  .k2 .k3 { font-weight: 600; padding: 4px 8px 10px; }
  .k2 a { display: block; padding: 7px 8px; border-radius: 8px; color: inherit; text-decoration: none; }
  .k2 a .k4 { margin: 0; font-size: 12px; color: #6b675c; }
  .k2 a.on { background: #e6e2d6; }
  .k5 { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .k6 { padding: 10px 18px; border-bottom: 1px solid #e5e1d6; font-weight: 600; }
  .k7 { flex: 1; overflow-y: auto; }
  .k8 { max-width: 720px; margin: 0 auto; padding: 24px 24px 80px; }
  .k9 { display: flex; justify-content: flex-end; margin: 18px 0; }
  .k10 { background: #ebe7dc; border-radius: 16px; padding: 8px 14px; max-width: 75%; }
  .k10 p { margin: 0; }
  .k11 { margin: 18px 0; }
  .k12 { display: inline-block; background: #ece9e0; border-radius: 6px; padding: 2px 8px; font-size: 12px; color: #6b675c; margin: 4px 0; }
  .k13 h3 { font-size: 17px; margin: 16px 0 6px; }
  .k13 p { margin: 8px 0; }
  .k13 pre { background: #2b2a27; color: #f5f3ec; border-radius: 8px; padding: 10px 12px; overflow-x: auto; }
  .k14 { border-top: 1px solid #e5e1d6; padding: 12px; }
  .k14 textarea { display: block; width: 100%; max-width: 700px; margin: 0 auto; box-sizing: border-box; border-radius: 14px; border: 1px solid #ddd8ca; padding: 10px 12px; font: inherit; resize: none; }
</style></head>
<body>
<div class="k1">
  <div class="k2" id="rail"><div class="k3">Beam study</div></div>
  <div class="k5">
    <div class="k6" id="title"></div>
    <div class="k7"><div class="k8" id="feed"></div></div>
    <div class="k14"><textarea id="box" rows="2" placeholder="Reply…"></textarea></div>
  </div>
</div>
<script>
const tex = (s) => s.replace(/\$\$([^$]+)\$\$/g, (_, t) => katex.renderToString(t, { displayMode: true, throwOnError: false })).replace(/\$([^$]+)\$/g, (_, t) => katex.renderToString(t, { throwOnError: false }));
const me = (html) => '<div class="k9"><div class="k10">' + html + '</div></div>';
const claude = (html, tool) => '<div class="k11">' + (tool ? '<div class="k12">' + tool + '</div>' : '') + '<div class="k13">' + tex(html) + '</div></div>';
const THREADS = {
  cmsg_TEST: { name: "Cantilever deflection", feed: [
    me("Derive the tip deflection of a cantilever beam with a point load P at the free end."),
    claude('<h3>Setup</h3><p>Put the fixed support at $x = 0$ and the free end at $x = L$.</p><h3>Bending moment</h3><p>Cut the beam at $x$ and look at the piece to the right:</p>$$M(x) = -P\\,(L - x)$$<h3>Boundary conditions</h3><p>At the fixed support there is no deflection and no slope, so $C_1 = C_2 = 0$.</p><ul><li>Deflection: $v(0) = 0$</li><li>Slope: $v\'(0) = 0$</li></ul><p>So the tip moves down by $\\delta = PL^3/(3EI)$.</p>', "Read notes/beams.md"),
    me("<p>Can you check it numerically?</p>"),
    claude('<p>Sure, with numbers plugged in:</p><pre><code>P, L, EI = 1000, 2.0, 2.1e7\nprint(P * L**3 / (3 * EI))</code></pre><p>That prints about 0.127 mm of tip deflection for the steel bar.</p>', "Ran python3"),
  ] },
  cmsg_OTHER: { name: "Fourier series HW 4", feed: [
    me("Why do only odd harmonics show up in the square wave?"),
    claude('<p>The square wave is odd and has half-wave symmetry, so every even cosine and sine coefficient cancels.</p><p>Only the odd terms survive: $b_n = 4/(n\\pi)$ for odd $n$.</p>'),
  ] },
  cmsg_EMPTY: { name: "New thread", feed: [me("Explain entropy in one line.")] },
};
function show() {
  const t = new URLSearchParams(location.search).get("thread") || "cmsg_TEST";
  const th = THREADS[t] || THREADS.cmsg_TEST;
  document.getElementById("title").textContent = th.name;
  document.getElementById("feed").innerHTML = th.feed.join("");
  for (const a of document.querySelectorAll("#rail a")) a.classList.toggle("on", a.dataset.t === t);
}
for (const [id, th] of Object.entries(THREADS)) {
  const a = document.createElement("a");
  a.href = location.pathname + "?thread=" + id;
  a.dataset.t = id;
  a.innerHTML = th.name + '<p class="k4">2 messages · today</p>';
  a.onclick = (e) => { e.preventDefault(); history.pushState(null, "", a.href); show(); };
  document.getElementById("rail").appendChild(a);
}
addEventListener("popstate", show);
show();
</script></body></html>`;

const sse = (text) => {
  let s = `data: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}` } })}\n\n`;
  for (const p of text.match(/.{1,18}/gs)) s += `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `data: {"type":"message_stop"}\n\n`;
};
const creates = []; // bodies of POST /chat_conversations
const bodies = []; // bodies of completions
const apiGets = []; // GET paths of claude.ai's API
const ANSWER = { slope: "Because the wall clamps the beam: no slope there.", odd: "Even terms cancel by half-wave symmetry.", hog: "It is the hogging sign convention." };

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-codeproj-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1500, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://claude.ai" });
await ctx.route("https://claude.ai/**", async (route) => {
  const req = route.request();
  const p = new URL(req.url()).pathname;
  if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
  if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  if (p.startsWith("/api/")) {
    if (req.method() === "POST" && /\/chat_conversations$/.test(p)) {
      const body = req.postDataJSON();
      creates.push(body);
      return route.fulfill({ json: { uuid: body.uuid, name: body.name, project_uuid: body.project_uuid || null } });
    }
    if (/\/completion$/.test(p)) {
      const body = req.postDataJSON();
      bodies.push(body);
      const q = (body.prompt.match(/My question about that part: (.*)/) || [null, body.prompt])[1];
      const a = /slope|wall/i.test(q) ? ANSWER.slope : /odd/i.test(q) ? ANSWER.odd : ANSWER.hog;
      await new Promise((r) => setTimeout(r, 300));
      return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(a) });
    }
    if (req.method() === "GET") apiGets.push(p);
    // classic chats: every chat here belongs to one Project
    const m = p.match(/\/chat_conversations\/([0-9a-f-]{36})$/);
    if (req.method() === "GET" && m) return route.fulfill({ json: { uuid: m[1], name: "chat", project_uuid: PROJ, project: { uuid: PROJ, name: "Statics" }, chat_messages: [] } });
    return route.fulfill({ json: {} });
  }
  if (p.startsWith("/code/")) return route.fulfill({ contentType: "text/html", body: CODE_PAGE });
  return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(here, "mock-claude.html"), "utf8") });
});

const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const stored = async (key) => (await new Promise((r) => setTimeout(r, 700)), sw.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), key));
await new Promise((r) => setTimeout(r, 800));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const S = (sel) => page.locator("margin-notes").locator(sel);
const shot = (name) => page.screenshot({ path: path.join(out, `code-project-${name}.png`) });
// the welcome card would sit over the page on a fresh install; this test is about the page
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true }));

async function hoverLine(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + Math.min(80, b.width / 2), b.y + b.height / 2, { steps: 6 });
  await page.waitForTimeout(350);
  return b;
}
async function askAbout(loc, question, expect) {
  const b = await hoverLine(loc);
  await page.mouse.dblclick(b.x + Math.min(80, b.width / 2), b.y + b.height / 2);
  await S(".compose textarea").waitFor({ timeout: 5000 });
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
  await S(`.card .a:has-text("${expect}")`).waitFor({ timeout: 30000 });
}
const url = (t) => `https://claude.ai/code/project/${CHAN}${t ? `?thread=${t}` : ""}`;
const key1 = `margin:claude:project_${CHAN}_${T1}`;
const key2 = `margin:claude:project_${CHAN}_${T2}`;

// 1) a thread of a newer Project: Margin turns on and finds the answers
await page.goto(url(T1));
await page.waitForSelector(".k13 .katex-display");
await page.waitForTimeout(1200);
ok(await page.evaluate(() => !!document.querySelector("margin-notes")), "Margin's UI is on the Project thread page");
const marked = await page.evaluate(() => [...document.querySelectorAll("[data-margin-answer]")].map((e) => e.className || e.tagName));
ok(marked.length === 2 && marked.every((c) => /k1[13]/.test(c)), `both of Claude's turns found as answers, nothing else (${JSON.stringify(marked)})`);
const line = page.locator(".k13 p", { hasText: "no deflection and no slope" });
await hoverLine(line);
ok((await S(".hover-mark.on").count()) === 1, "hovering a line of an answer highlights it");
await hoverLine(page.locator(".k10", { hasText: "Derive the tip deflection" }));
ok((await S(".hover-mark.on").count()) === 0, "your own message is not highlighted");
await hoverLine(page.locator("#rail a", { hasText: "Fourier" }));
ok((await S(".hover-mark.on").count()) === 0, "the sidebar of threads is not highlighted");
await shot("1-hover");

// 2) ask: the answer arrives through a normal claude.ai side chat, outside any project
await askAbout(line, "Why is the slope zero at the wall?", "clamps the beam");
await shot("2-answer");
const made = creates.filter((c) => /Margin notes/.test(c.name || ""));
ok(made.length === 1 && !made[0].project_uuid, `side chat made, outside any project (${JSON.stringify(made.map((c) => c.project_uuid || "none"))})`);
ok(!apiGets.some((g) => /chan_|cmsg_|project_/.test(g)), "the thread is never looked up through claude.ai's chat API");
ok((await page.locator("#box").inputValue()) === "", "nothing was typed into the project's own chat box");
const doc = ((bodies[0] && bodies[0].attachments) || [])[0]?.extracted_content || "";
ok(/## Me\n\nDerive the tip deflection/.test(doc) && /## You {2}← THE ANSWER MY QUESTION IS ABOUT\n\n[^]*no deflection and no slope/.test(doc), "the conversation is read from the page: your message, then the marked answer");
ok(/Can you check it numerically/.test(doc) && /0\.127 mm/.test(doc), "later turns go along too");
ok(!/Fourier series HW 4|2 messages · today|Read notes\/beams\.md/.test(doc), "sidebar and tool chips are left out of the conversation");
// Claude Code: notes know they sit beside a coding session, and hand work to it
const prompt0 = String(bodies[0].prompt || "");
ok(/Claude Code session/.test(prompt0) && /never say you can't pick up the work/.test(prompt0), "the note is told it sits beside a Claude Code session (no \"can't pick up that chat's work\")");
await S(".card .a").first().click().catch(() => {});
await page.waitForTimeout(400);
const chip = S(".card .more button.to-session");
ok((await chip.count()) === 1 && /Send to session/.test(await chip.textContent()), "the answered note offers Send to session");
await chip.click();
await page.waitForTimeout(300);
const boxVal = await page.locator("#box").inputValue();
ok(/^> .*no deflection and no slope/.test(boxVal) && /Why is the slope zero at the wall\?/.test(boxVal), `Send to session puts the line and the question into the session's chat box (${JSON.stringify(boxVal.slice(0, 60))})`);
ok(await page.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".toast, [class*=toast]")].some((t) => /Press Enter/.test(t.textContent))), "a toast says to press Enter (nothing is sent by itself)");
await shot("2b-send-to-session");
await page.locator("#box").fill("");
// the question box offers it too
{
  const b = await hoverLine(page.locator(".k13 p", { hasText: "Put the fixed support" }));
  await page.mouse.dblclick(b.x + Math.min(80, b.width / 2), b.y + b.height / 2);
  await S(".compose textarea").waitFor({ timeout: 5000 });
  await page.keyboard.type("Rename x to s everywhere");
  await S('.compose [data-act="main"]').click();
  await page.waitForTimeout(300);
  const v = await page.locator("#box").inputValue();
  ok(/Put the fixed support/.test(v) && /Rename x to s everywhere/.test(v) && (await S(".compose textarea").count()) === 0, "the question box's Send to session hands it over and closes");
  await page.locator("#box").fill("");
}
const saved1 = await stored(key1);
ok(saved1 && saved1.notes && saved1.notes.length === 1, `note saved for this thread (${key1})`);

// 3) reload: the note is still there
await page.reload();
await page.waitForSelector(".k13 .katex-display");
await S(`.card .a:has-text("clamps the beam")`).waitFor({ timeout: 8000 }).catch(() => {});
ok((await S(".card").count()) === 1, "after a reload the note is back");

// 4) another thread (pushState, no page load): its own, empty notebook; ask there too
await page.locator("#rail a", { hasText: "Fourier" }).click();
await page.waitForTimeout(1200);
ok(new URL(page.url()).searchParams.get("thread") === T2, "switched thread in place");
ok((await S(".card").count()) === 0, "the other thread doesn't show the first thread's notes");
await askAbout(page.locator(".k13 p", { hasText: "Only the odd terms survive" }), "Why only odd?", "half-wave");
const saved2 = await stored(key2);
ok(saved2 && saved2.notes && saved2.notes.length === 1 && saved2.sideConvId === saved1.sideConvId, "its note is saved under its own thread, and shares the one side chat (no clutter in your history)");
ok((await stored(key1)).notes.length === 1, "the first thread's notes are untouched");

// 5) back (popstate): the first thread's note shows again
await page.goBack();
await page.waitForTimeout(1200);
ok((await S(".card").count()) === 1 && (await S('.card .a:has-text("clamps the beam")').count()) === 1, "going back shows the first thread's note again");

// 6) a thread that waits for its first answer: nothing to warn about. But text that Margin can't
//    read as an answer (the site changed): your notes list says so and offers Copy debug info,
//    and what it copies is the page's structure, never chat text
await page.locator("#rail a", { hasText: "New thread" }).click();
await page.waitForTimeout(1500);
const hasBadge = () => S(".mb-bar").evaluate((b) => b.classList.contains("mb-has-badge"));
await S(".mb-pill").click();
await page.waitForTimeout(900);
ok(!(await hasBadge()) && !(await S(".mb-notice").isVisible()), "a thread waiting for its first answer: no warning, on the button or in the list");
await page.evaluate(() => {
  const said = ["Entropy counts in how many ways the parts of a thing can be arranged without you noticing a difference.", "A tidy room has few such arrangements, a messy one has very many of them.", "Left alone, things drift to where most of the arrangements are.", "That is why heat spreads out, and why it never gathers in one place again by itself."];
  document.getElementById("feed").append(Object.assign(document.createElement("div"), { innerHTML: said.map((t) => `<div>${t}</div>`).join("") }));
});
await S(".mb-notice-text").filter({ hasText: "Can't find" }).waitFor({ timeout: 6000 }).catch(() => {});
const noticeText = await S(".mb-notice-text").textContent().catch(() => "");
ok(/Can't find Claude's answers/.test(noticeText || "") && (await hasBadge()), `an answer Margin can't read: the notes list says so (${noticeText})`);
await page.evaluate(() => navigator.clipboard.writeText(""));
await page.evaluate(() => document.querySelector("margin-notes").shadowRoot.querySelector(".mb-notice-act").click());
await page.waitForTimeout(500);
const dbg = await page.evaluate(() => navigator.clipboard.readText());
ok(/path: \/code\/project\/chan_<id> \?thread/.test(dbg) && /chat key: project/.test(dbg), `debug info copied, with the page's shape (${dbg.split("\n").slice(1, 3).join(" | ")})`);
ok(!/entropy|Cantilever|Fourier|cmsg_EMPTY|chan_TEST/.test(dbg), "debug info has no chat text and no ids");
await shot("3-debug");

// 7) classic Projects: start on the project's page, send, and the site moves to
//    /chat/<uuid> without a page load. Margin turns on there, and the side chat goes
//    into the same project.
creates.length = 0;
await page.goto(`https://claude.ai/project/${PROJ}`);
await page.waitForTimeout(1200);
ok((await S(".card").count()) === 0, "project landing page: nothing to show yet");
ok(await S(".mb-power").isVisible(), "project landing page: ✎ is there, so Margin is visibly on");
const landingNotice = await S(".mb-notice-text").textContent().catch(() => "");
ok(/Open a chat in this project/.test(landingNotice || "") && !(await S(".mb-bar").evaluate((b) => b.classList.contains("mb-has-badge"))), `project landing page: the notes list says what to do, no warning badge (${landingNotice})`);
await shot("4-project-landing");
await page.locator(".ProseMirror").click();
await page.keyboard.type("Why is the moment negative?");
await page.locator("#send").click();
await page.waitForFunction(() => /^\/chat\//.test(location.pathname) && document.querySelector('[data-is-streaming="false"] .font-claude-response p'), null, { timeout: 10000 });
await page.waitForTimeout(1000);
const chatId = new URL(page.url()).pathname.split("/").pop();
await askAbout(page.locator(".font-claude-response p", { hasText: "sign convention" }), "Where does the minus come from?", "hogging");
const madeP = creates.filter((c) => /Margin notes/.test(c.name || ""));
ok(madeP.length === 1 && madeP[0].project_uuid === PROJ, `classic Project chat reached without a reload: Margin works, side chat in the same project (${JSON.stringify(madeP.map((c) => c.project_uuid || "none"))})`);
ok(!!(await stored(`margin:claude:${chatId}`)), "notes saved for that chat");

// the projects browse page is not a project
await page.goto("https://claude.ai/code/projects/browse");
await page.waitForTimeout(1000);
const dbg2 = await page.evaluate(async () => { await navigator.clipboard.writeText(""); const b = document.querySelector("margin-notes").shadowRoot.querySelector(".mb-notice-act"); if (b) b.click(); await new Promise((r) => setTimeout(r, 400)); return navigator.clipboard.readText(); });
ok(!/chat key: project/.test(dbg2), `projects browse page isn't taken for a project (${(dbg2.match(/chat key: \S+/) || ["no debug"])[0]})`);

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(" | ")})`);
await ctx.close();
