// Your main chat hears what you asked in your notes: they go along with your next message, where you
// can see them. Checked with a plain chat box and a <textarea>; with LAB=<folder of unpacked npm
// packages> also with the real editors of Claude and ChatGPT (ProseMirror) and Gemini (Quill).
// (Offline.) Run: node test/e2e-tell.mjs [BOXES=plain,textarea,prosemirror,quill]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const LAB = process.env.LAB || "";
const CONV = "11111111-2222-4333-8444-555555555555";
let bad = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 700) : ""}`);
  if (!cond) bad++;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 5000) => {
  for (const end = Date.now() + ms; ; await wait(50)) {
    const v = await Promise.resolve(f()).catch(() => null);
    if (v || Date.now() > end) return v;
  }
};

// The box: what it holds is read the way that editor's site does, and sent by Enter or by the button
const BOX = {
  plain: `box.contentEditable = "true"; box.className = "ProseMirror"; read = () => box.innerText; clear = () => (box.textContent = "");`,
  textarea: `const t = document.createElement("textarea"); t.id = "prompt-textarea"; t.rows = 2; t.style.width = "100%"; box.append(t); let v = ""; t.addEventListener("input", () => (v = t.value)); read = () => v; clear = () => (t.value = v = "");`,
  prosemirror: `const { EditorState } = await import("prosemirror-state"); const { EditorView } = await import("prosemirror-view"); const { schema } = await import("prosemirror-schema-basic"); const { keymap } = await import("prosemirror-keymap"); const { baseKeymap } = await import("prosemirror-commands");
    const fresh = () => EditorState.create({ schema, plugins: [keymap({ Enter: () => (window.mode === "newline" ? false : (send(), true)) }), keymap(baseKeymap)] });
    const view = new EditorView(box, { state: fresh() }); read = () => view.state.doc.textBetween(0, view.state.doc.content.size, "\\n", "\\n"); clear = () => view.updateState(fresh()); own = true;`,
  quill: `await new Promise((r) => { const s = document.createElement("script"); s.src = "/lab/quill/package/dist/quill.js"; s.onload = r; document.head.append(s); }); const q = new Quill(box, { modules: { keyboard: { bindings: { enter: { key: "Enter", handler: () => (send(), false) } } } } }); q.root.setAttribute("role", "textbox"); read = () => q.getText(); clear = () => q.setText(""); own = true;`,
};
const MODS = ["model", "state", "view", "transform", "keymap", "commands", "schema-basic"].map((m) => `prosemirror-${m}`).concat("orderedmap", "w3c-keyname", "rope-sequence");
const pageOf = (kind) => `<!doctype html><html data-mode="light"><head><meta charset="utf-8"><title>Beams - Claude</title>
<script type="importmap">${JSON.stringify({ imports: Object.fromEntries(MODS.map((m) => [m, `/lab/${m}/package/${m === "w3c-keyname" ? "" : "dist/"}index.js`])) })}</script>
<style>html,body{margin:0;height:100%;font:16px/1.6 Georgia;background:#faf9f5}.app{display:flex;flex-direction:column;height:100%}.scroll{flex:1;overflow:auto}.col{width:680px;margin:0 auto;padding:28px 0 90px}.frame{width:680px;box-sizing:border-box;margin:0 auto 16px;background:#fff;border:1px solid #ddd8ca;border-radius:18px;padding:12px 16px}#box{min-height:24px}[contenteditable]{outline:none;white-space:pre-wrap}[contenteditable] p{margin:0}</style></head><body><div class="app"><div class="scroll"><div class="col" id="col">
<div data-margin-user>Why does a beam bend?</div><div data-is-streaming="false"><div class="font-claude-response"><p>The top fibres get shorter and the bottom ones get longer.</p><p>The neutral axis is where neither happens.</p><p>Stress grows with the distance from it.</p></div></div>
</div></div><form class="frame"><div id="box"></div><button type="button" aria-label="Send message" id="send">↑</button></form></div>
<script type="module">let read, clear, own = false; const box = document.getElementById("box"); window.sent = [];
const send = () => { const t = read().trim(); if (!t || window.mode === "busy") return; window.sent.push(t); if (window.mode === "late") return void setTimeout(clear, 1500); clear(); if (location.pathname === "/new") setTimeout(() => history.replaceState(null, "", "/chat/22222222-2222-4333-8444-555555555555"), 300); const u = document.createElement("div"); u.setAttribute("data-margin-user", ""); u.textContent = t; document.getElementById("col").append(u); };
${BOX[kind]}
if (!own) box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && window.mode !== "newline") e.preventDefault(), send(); });
document.getElementById("send").onclick = send; window.ready = true;</script></body></html>`;

let kind = "plain";
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-tell-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 860 },
  deviceScaleFactor: process.env.SHOT ? 2 : 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
await ctx.route("https://claude.ai/**", (route) => {
  const p = new URL(route.request().url()).pathname;
  if (LAB && p.startsWith("/lab/")) return route.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(LAB, path.normalize(p.slice(5)))) });
  if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  if (p.endsWith("/completion")) {
    const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    return route.fulfill({ contentType: "text/event-stream", body: event("message_start", { message: { uuid: "a-1", model: "claude-haiku-5-5" } }) + event("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Both sides balance there." } }) + event("message_stop", {}) });
  }
  if (p.endsWith("/chat_conversations")) return route.fulfill({ json: route.request().method() === "GET" ? [] : { uuid: route.request().postDataJSON().uuid, name: "", is_temporary: true } });
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: pageOf(kind) });
});
await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await wait(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const KEY = `margin:claude:${CONV}`;
const note = (id, quote, q, a, more = {}) => ({ id, quote, state: "open", mode: "dock", createdAt: Date.now(), turns: [{ q, a }], ...more });
const NOTES = () => [
  note("a", "The neutral axis is where neither happens.", "Why there?", "It's in the **middle** because both sides balance. There's more to it."),
  note("b", "Stress grows with the distance from it.", "How fast?", "Linearly, so $\\sigma = \\frac{My}{I}$ and the outer fibre gets the most of it whatever the shape of the cross section may be, as long as it's elastic."),
  note("old", "The top fibres get shorter and the bottom ones get longer.", "An old one?", "From last week.", { createdAt: Date.now() - 7 * 864e5 }),
];
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const S = (sel) => page.locator("margin-notes").locator(sel);
const sent = () => page.evaluate(() => window.sent);
const inBox = () => page.evaluate(() => { const t = document.querySelector("#box textarea"); return t ? t.value : document.getElementById("box").innerText; }); // prettier-ignore
const told = async (id) => (await sw.evaluate((k) => chrome.storage.local.get(k), KEY))[KEY].notes.find((n) => n.id === id)?.told;
const INTRO = "✎ My Margin notes, just so you know (no need to answer them):";
async function open(k, notes = NOTES(), more = {}) {
  kind = k;
  await page.goto("about:blank");
  await wait(400);
  await sw.evaluate((v) => chrome.storage.local.set(v), { [KEY]: { notes }, welcomed: true, tellChat: true, studyMode: false, ...more });
  await page.goto(`https://claude.ai/chat/${CONV}`);
  await page.waitForFunction(() => window.ready);
  await until(async () => (await S(".card").count()) >= notes.length);
  await wait(500);
  await page.locator("#box textarea, #box[contenteditable=true], #box [contenteditable=true]").first().click();
}

for (const k of process.env.BOXES ? process.env.BOXES.split(",") : ["plain", "textarea", ...(LAB ? ["prosemirror", "quill"] : [])]) {
  await open(k);
  ok(!(await S(".tell").isVisible()), `${k}: nothing over the chat box until you type`);
  await page.keyboard.type("And a steel one?");
  await until(() => S(".tell").isVisible());
  await wait(350);
  const at = await page.evaluate(() => { const a = document.querySelector("margin-notes").shadowRoot.querySelector(".tell").getBoundingClientRect(); const b = document.querySelector(".frame").getBoundingClientRect(); return [Math.round(b.top - a.bottom), Math.round(a.left - b.left)]; }); // prettier-ignore
  ok((await S(".tell-n").innerText()) === "2 notes go along" && at[0] >= 4 && at[0] <= 14 && at[1] === 10, `${k}: you type: "2 notes go along" over the box (today's, not last week's)`, { at, says: await S(".tell-n").innerText() });
  if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, `tell-${k}.png`) });
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length);
  const [m] = await sent();
  ok(m.startsWith("And a steel one?") && m.includes(INTRO) && /1\. On "The neutral axis is where neither happens\.": I asked "Why there\?" and was told: It's in the middle because both sides balance\./.test(m) && /2\. On "Stress grows/.test(m), `${k}: Enter: your message first, then what you asked`, m);
  ok((m.match(/\$/g) || []).length % 2 === 0 && !/last week|more to it/.test(m), `${k}: ...short, and never half a formula`, m);
  ok((await until(async () => (await told("a")) === 1 && (await told("b")) === 1)) && !(await inBox()).trim() && !(await S(".tell").isVisible()), `${k}: ...sent: the box is empty, the line is gone`, [await told("a"), await inBox()]);
  await page.keyboard.type("Thanks");
  await wait(600);
  ok(!(await S(".tell").isVisible()), `${k}: ...and they never go twice`);
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length > 1);
  ok((await sent())[1] === "Thanks", `${k}: ...the next message is just yours`, await sent());
  // the button; ✕; a look first
  await open(k);
  await page.keyboard.type("With the button");
  await S(".tell").waitFor();
  await page.locator("#send").click();
  await until(async () => (await sent()).length);
  ok((await sent()).length === 1 && (await sent())[0].startsWith("With the button") && (await sent())[0].includes(INTRO), `${k}: the send button: the same`, await sent());
  await open(k);
  await page.keyboard.type("Without");
  await S(".tell").waitFor();
  await S(".tell-x").click();
  await page.keyboard.type(" them");
  await wait(500);
  ok(!(await S(".tell").isVisible()), `${k}: ✕: they stay out`);
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length);
  ok((await sent())[0] === "Without them", `${k}: ...and you just type on`, await sent());
  await open(k);
  await page.keyboard.type("Let me see");
  await S(".tell").waitFor();
  await S(".tell-go").click();
  await wait(300);
  ok((await inBox()).includes(INTRO) && !(await sent()).length, `${k}: press the line: there they are in your box, nothing sent`, await inBox());
  await page.locator("#send").click();
  await until(async () => (await sent()).length);
  ok((await sent())[0].split(INTRO).length === 2, `${k}: ...and they go once`, await sent());
  // not sent after all
  await open(k);
  await page.evaluate(() => (window.mode = "busy"));
  await page.keyboard.type("Too soon");
  await S(".tell").waitFor();
  await page.locator("#send").click();
  await wait(5500);
  ok((await inBox()).trim() === "Too soon" && !(await sent()).length && !(await told("a")), `${k}: the site didn't take it: your words stay, the notes are out again`, [await inBox(), await told("a")]);
  await page.evaluate(() => (window.mode = ""));
  await page.keyboard.type(", now");
  await S(".tell").waitFor({ timeout: 3000 }).catch(() => {});
  await page.locator("#send").click();
  await until(async () => (await sent()).length);
  ok(/^Too soon, now\s+✎/.test((await sent())[0]), `${k}: ...and go with it when it does`, await sent());
  // the site doesn't take it (the AI is still answering), and you go on before the notes are out again
  const trim = (t) => t.replace(/\n+/g, "\n").trim();
  const mode = (m) => page.evaluate((m) => (window.mode = m), m);
  await open(k);
  await mode("busy");
  await page.keyboard.type("Wait");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await wait(300);
  await page.keyboard.type("s, i", { delay: 40 });
  ok(trim(await inBox()) === "Wais, it", `${k}: not taken, and you type on: your words stay together, where you were`, await inBox());
  await mode("");
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length);
  ok(/^Wais, it\n/.test((await sent())[0]) && (await sent())[0].includes(INTRO), `${k}: ...Enter again: taken, and your notes go along`, await sent());
  // the AI is still answering: they don't go in at all, and the line says so by not being there
  await open(k);
  await mode("busy");
  await page.evaluate(() => { const b = document.createElement("button"); b.type = "button"; b.ariaLabel = "Stop response"; b.id = "stop"; b.textContent = "■"; document.querySelector(".frame").append(b); }); // prettier-ignore
  await page.keyboard.type("Soon");
  await page.keyboard.press("Enter");
  await wait(300);
  ok(trim(await inBox()) === "Soon" && !(await S(".tell").isVisible()), `${k}: the AI is still answering: your notes stay out of it`, await inBox());
  await page.evaluate(() => document.getElementById("stop").remove());
  await mode("");
  const again = await S(".tell").waitFor({ timeout: 2000 }).then(() => true, () => false);
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length);
  ok(again && /^Soon\n/.test((await sent())[0]) && (await sent())[0].includes(INTRO), `${k}: ...it's done: the line is there, and they go along`, await sent());
  // a slow site: it has your message, and empties its box only later. You're typing already
  await open(k);
  await mode("late");
  await page.keyboard.type("First");
  await page.keyboard.press("Enter");
  await wait(400);
  await page.keyboard.type(" and", { delay: 40 });
  await until(async () => !trim(await inBox()), 3000);
  await wait(400);
  ok((await sent()).length === 1 && (await told("a")) === 1, `${k}: a slow site: they went along, and don't go twice`, [await sent(), await told("a")]);
  // it wasn't taken, and you put something before it: they still wait for your next message
  await open(k);
  await mode("busy");
  await page.keyboard.type("now");
  await page.keyboard.press("Enter");
  await wait(200);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("Right ", { delay: 40 });
  await wait(800);
  ok(trim(await inBox()) === "Right now" && !(await told("a")) && (await S(".tell").isVisible()), `${k}: not taken, and you type before it: your notes still wait`, [await inBox(), await told("a")]);
  // ...or went on typing somewhere else
  await open(k);
  await mode("busy");
  await page.evaluate(() => document.querySelector(".col").insertAdjacentHTML("beforebegin", '<input id="find">'));
  await page.keyboard.type("Later");
  await page.keyboard.press("Enter");
  await page.locator("#find").click();
  await page.keyboard.type("half a question here, slowly typed on and on", { delay: 130 });
  ok(trim(await inBox()) === "Later" && (await page.locator("#find").inputValue()) === "half a question here, slowly typed on and on", `${k}: ...and you typed on somewhere else: every letter lands there`, [await inBox(), await page.locator("#find").inputValue()]);
  // ...or selected something to ask about: it stays selected
  await open(k);
  await mode("busy");
  await page.keyboard.type("Later");
  await page.keyboard.press("Enter");
  await wait(300);
  const inThere = (await inBox()).includes(INTRO);
  await page.evaluate(() => getSelection().selectAllChildren(document.querySelector(".font-claude-response p")));
  await until(async () => !(await inBox()).includes(INTRO), 6500);
  const chosen = await page.evaluate(() => String(getSelection()));
  ok(inThere && trim(await inBox()) === "Later" && chosen.startsWith("The top fibres"), `${k}: ...what you selected in an answer stays selected`, [inThere, chosen, await inBox()]);
  // Ctrl+Z puts them back in some editors: they go once all the same
  await mode("");
  await page.locator("#box textarea, #box[contenteditable=true], #box [contenteditable=true]").first().click();
  await page.keyboard.press("Control+z");
  await wait(200);
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length);
  await until(() => told("a"), 1500);
  ok((await sent()).length === 1 && (await sent())[0].split(INTRO).length === 2 && (await told("a")) === 1, `${k}: ...they go once, also after Ctrl+Z`, [await sent(), await told("a")]);
  // a message you paste
  await open(k);
  await page.evaluate(() => navigator.clipboard.writeText("Pasted words"));
  await page.keyboard.press("Control+v");
  const line = await S(".tell").waitFor({ timeout: 1500 }).then(() => true, () => false);
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length);
  ok(line && /^Pasted words\n/.test((await sent())[0]) && (await sent())[0].includes(INTRO), `${k}: a message you paste: the line is there, and they go along`, [line, await sent()]);
  // it isn't taken, and the site puts something in your text (an emoji button): no message was sent
  await open(k);
  await mode("busy");
  await page.keyboard.type("Hello");
  await page.keyboard.press("Enter");
  await wait(300);
  await page.keyboard.type(" you");
  await wait(150);
  await page.evaluate(() => { const t = document.querySelector("#box textarea"); if (t) return void (t.value += "☺"); const b = document.querySelector("#box[contenteditable=true], #box [contenteditable=true]"); (b.querySelector("p") || b).append("☺"); }); // prettier-ignore
  await wait(800);
  ok(/Hello you/.test(await inBox()) && !(await told("a")), `${k}: not taken, and the site changes your text: your notes still wait`, [await inBox(), await told("a")]);
  // a picture or a name at the end of your message, and one behind a code block
  if (k === "plain") {
    for (const [what, end] of [["picture", '<img id="mine" width="20" height="20" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'], ["name", '<span id="mine" contenteditable="false">@Ana</span>']]) {
      await open(k);
      await mode("busy");
      await page.keyboard.type("See ");
      await page.evaluate((end) => { const b = document.getElementById("box"); b.innerHTML = `See ${end}`; b.dispatchEvent(new Event("input", { bubbles: true })); getSelection().selectAllChildren(b); getSelection().collapseToEnd(); }, end); // prettier-ignore
      await page.locator("#send").click();
      const went = await until(async () => (await inBox()).includes(INTRO), 1000);
      await until(async () => !(await inBox()).includes(INTRO), 6500);
      const left = await page.evaluate(() => [!!document.getElementById("mine"), document.getElementById("box").innerText.trim()]);
      ok(went && left[0] && left[1] === (what === "name" ? "See @Ana" : "See"), `${k}: a ${what} at the end of your message stays when it isn't taken`, [went, left]);
    }
    await open(k);
    await page.keyboard.type("x");
    await S(".tell").waitFor();
    await page.evaluate(() => { const b = document.getElementById("box"); b.innerHTML = "<p>This?</p><pre><code>a = 1</code></pre>"; b.dispatchEvent(new Event("input", { bubbles: true })); }); // prettier-ignore
    ok(!(await S(".tell").isVisible()), `${k}: your message ends in code: they wait, and don't end up in it`);
  }
  // Enter makes a new line for you
  if (k !== "quill") {
    await open(k);
    await mode("newline");
    await page.keyboard.type("OneTwo");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await wait(300);
    await page.keyboard.type("x");
    ok(trim(await inBox()) === "One\nxTwo", `${k}: Enter makes a new line there: you get it, where you were`, await inBox());
  }
}

// ---------- a small window: it lies over a note there ----------
await page.setViewportSize({ width: 520, height: 700 });
await open("plain");
await page.addStyleTag({ content: ".col, .frame { width: auto !important; margin-left: 16px !important; margin-right: 16px !important; }" });
await page.keyboard.type("Hello");
await S(".tell").waitFor();
await wait(400);
const bg = await S(".tell").evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).opacity]);
ok(!/rgba|\//.test(bg[0]) && bg[1] === "1", "small window: no words of a note shine through the line", bg);
await page.setViewportSize({ width: 1440, height: 860 });

// ---------- a new chat, without an address yet. It gets one as you send ----------
kind = "plain";
await page.goto("https://claude.ai/new");
await page.waitForFunction(() => window.ready);
await wait(1200);
{
  const l = await page.locator('p:has-text("The neutral axis")').boundingBox();
  await page.mouse.move(l.x + 60, l.y + 12, { steps: 4 });
  await wait(150);
  await page.mouse.dblclick(l.x + 60, l.y + 12);
  await S(".card.composer textarea").waitFor({ timeout: 4000 });
  await page.keyboard.type("Why there?");
  await page.keyboard.press("Enter");
  await S('.card .a:has-text("Both sides balance")').waitFor({ timeout: 8000 });
  await page.locator("#box").click();
  await page.keyboard.type("And a steel one?");
  await S(".tell").waitFor({ timeout: 3000 }).catch(() => {});
  ok((await S(".tell").isVisible()) && (await S(".tell-n").innerText()) === "1 note goes along", "a new chat: your note goes along there too");
  await page.keyboard.press("Enter");
  await until(async () => (await sent()).length && /\/chat\/2222/.test(page.url()));
  ok((await sent())[0]?.includes('I asked "Why there?" and was told: Both sides balance there.'), "...with your message", await sent());
  await wait(1500);
  await page.keyboard.type("Thanks");
  await wait(700);
  ok(!(await S(".tell").isVisible()), "...the chat has its address now: it doesn't go twice");
  await wait(2500); // (a new chat's notes are saved once it has kept its address for 3 s)
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await until(async () => await S(".card").count());
  await page.locator("#box").click();
  await page.keyboard.type("Hello again");
  await wait(900);
  ok((await S(".card").count()) > 0 && !(await S(".tell").isVisible()), "...nor after you load it again", await S(".card").count());
}

// ---------- when they don't ----------
await open("plain");
await page.evaluate(() => { const l = document.createElement("div"); l.setAttribute("role", "listbox"); l.textContent = "@file"; document.body.append(l); window.mode = "newline"; }); // prettier-ignore
await page.keyboard.type("@fi");
await S(".tell").waitFor();
await page.keyboard.press("Enter");
await wait(300);
ok(!(await inBox()).includes(INTRO), "the site's own list is open: Enter picks from it, nothing else");
await open("plain", NOTES(), { tellChat: false });
await page.keyboard.type("Hello");
await wait(600);
ok(!(await S(".tell").isVisible()), "switched off in Settings: no line");
await page.keyboard.press("Enter");
await until(async () => (await sent()).length);
ok((await sent())[0] === "Hello", "...and nothing goes along", await sent());
await open("plain", [note("e", "Stress grows with the distance from it.", "Why?", "", { error: "x" }), NOTES()[2]]);
await page.keyboard.type("Hello");
await wait(600);
ok(!(await S(".tell").isVisible()), "nothing new, or no answer yet: no line");
// ---------- ChatGPT and Gemini: their own pages, boxes and send buttons ----------
const read = (f) => fs.readFileSync(path.join(here, f), "utf8");
let html = "";
for (const site of ["https://chatgpt.com/**", "https://gemini.google.com/**"])
  await ctx.route(site, (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.startsWith("/__mock/")) return route.fulfill({ contentType: p.endsWith(".css") ? "text/css" : "text/javascript", body: fs.readFileSync(path.join(ext, "vendor/katex", path.basename(p))) });
    return /^\/(c|app)\//.test(p) ? route.fulfill({ contentType: "text/html", body: html }) : route.fulfill({ status: 404, body: "" });
  });
const CHATGPT = ["chatgpt", "https://chatgpt.com/c/", "abcdef12-3456-7890-abcd-ef1234567890"];
const shell = (layout) => read("mock-chatgpt-shell.html").replace('<html class="light">', `<html class="light" data-layout="${layout}">`);
for (const [name, [key, at, id], body, box, button] of [
  ["ChatGPT", CHATGPT, read("mock-chatgpt.html"), "[data-composer-markdown]", "#send"],
  ["ChatGPT, newer page", CHATGPT, shell("response"), "form .box", "form .send"],
  ["ChatGPT, a plain field", CHATGPT, shell("list"), "form textarea", "form .send"],
  ["Gemini", ["gemini", "https://gemini.google.com/app/", "1a2b3c4d5e6f7a8b"], read("mock-gemini.html"), ".ql-editor", ".send-button"],
])
  for (const how of ["Enter", "the button"]) {
    html = body;
    await page.goto("about:blank");
    await wait(300);
    await sw.evaluate((v) => chrome.storage.local.set(v), { [`margin:${key}:${id}`]: { notes: NOTES() }, tellChat: true });
    await page.goto(at + id);
    await until(async () => await S(".card, .mb-pill").count());
    await wait(600);
    await page.locator(box).first().click();
    await page.keyboard.type("And a steel one?");
    await S(".tell").waitFor({ timeout: 3000 }).catch(() => {});
    await wait(350);
    if (process.env.SHOT && how === "Enter") await page.screenshot({ path: path.join(process.env.SHOT, `tell-${name.replace(/\W+/g, "-")}.png`) });
    const says = (await S(".tell").isVisible()) && (await S(".tell-n").innerText());
    if (how === "Enter") await page.keyboard.press("Enter");
    else await page.locator(button).first().click({ timeout: 3000 }).catch((e) => console.log(e.message.split("\n")[0]));
    const went = await until(() => page.evaluate(() => window.__lastTyped || window.__lastQ), 4000);
    ok(says === "2 notes go along" && /^And a steel one\?/.test(went || "") && went.includes(INTRO) && went.split("2. On").length === 2, `${name}, ${how}: your notes go along`, { says, went });
    await wait(300);
    const over = await until(() => page.evaluate((q) => { const b = document.querySelector(q); return !(b.value ?? b.innerText).trim(); }, box), 3000);
    ok(over && !(await S(".tell").isVisible()), `${name}, ${how}: ...the box is empty, the line is gone`);
  }
ok(!errors.length, "no errors on any page", errors);
await ctx.close();
console.log(bad ? `\n${bad} failed` : "\nall good");
process.exit(bad ? 1 : 0);
