// A PDF, asked about with your Project (offline): your course is a Project in Claude or ChatGPT, open in a tab.
// The question box says "With <Project>", the question is asked in there, and the end of your latest chat goes
// along (Claude). ✕ leaves it out, for this PDF. No Project ever open: all as before. None open now: Margin
// remembers them, uses the one the folder's other PDFs are asked with, and else only offers.
// Run: node test/e2e-pdf-course.mjs   (SHOT=<folder>: pictures of it)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..");
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-course-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = [...manifest.host_permissions, ...manifest.optional_host_permissions];
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && extra !== undefined ? `  -> ${JSON.stringify(extra).slice(0, 900)}` : ""}`);
  if (!c) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; ; await wait(40)) {
    const v = await Promise.resolve(fn()).catch(() => null);
    if (v || Date.now() > end) return v;
  }
};

const maker = await chromium.launch();
const mk = await maker.newPage();
await mk.setContent(`<title>Week 3: Spread</title><style>body{margin:0;font:28px/1.5 sans-serif}section{width:1280px;height:720px;padding:48px 64px;box-sizing:border-box;break-after:page}</style>${["Variance", "Dice"].map((t) => `<section><h1>${t}</h1><p>The variance says how far the values lie from their mean.</p></section>`).join("")}`);
const PDF = await mk.pdf({ width: "1280px", height: "720px", printBackground: true });
await maker.close();

const id = (d) => `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
const [STATS, CHEM, SHUT] = [id("a"), id("b"), id("c")];
const [CHAT, CHEM_CHAT, SHUT_CHAT, LOOSE] = [id("1"), id("2"), id("3"), id("4")];
const CHATS = {
  [CHAT]: { project_uuid: STATS, project: { uuid: STATS, name: "Data Analytics" } },
  [CHEM_CHAT]: { project_uuid: CHEM, project: { uuid: CHEM, name: "Chemistry" } },
  [SHUT_CHAT]: { project_uuid: SHUT, project: { uuid: SHUT, name: "Old course" } },
  [LOOSE]: { project_uuid: null, project: null },
};
const SAID = "The binomial variance is NOT on the formula sheet, so memorise it.";
const made = []; // the side chats made
const asked = []; // { conv, prompt }
const gpt = []; // the ChatGPT pages loaded
let gone = false; // its Project was deleted
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-course-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const sse = (text) =>
  [["message_start", { message: { uuid: `a-${asked.length}`, model: "claude-haiku-5-5" } }], ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }], ["message_stop", {}]].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join("");
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, "https://x").pathname;
  const json = (code, o) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
  const html = (f) => (res.writeHead(200, { "content-type": "text/html" }), res.end(fs.readFileSync(path.join(here, f))));
  const parts = [];
  req.on("data", (c) => parts.push(c));
  req.on("end", () => {
    const body = Buffer.concat(parts).toString();
    if (p.startsWith("/__mock/")) return res.writeHead(200, { "content-type": p.endsWith(".css") ? "text/css" : "text/javascript" }), res.end(fs.readFileSync(path.join(src, "vendor/katex", path.basename(p))));
    if (host === "chatgpt.com" && gone && p.startsWith("/g/")) return res.writeHead(302, { location: "/" }), res.end();
    if (host === "chatgpt.com") return /^\/(backend|api|favicon)/.test(p) ? json(404, {}) : (gpt.push(req.url), html("mock-chatgpt.html"));
    if (host !== "claude.ai") return res.writeHead(200, { "content-type": "application/pdf" }), res.end(PDF);
    if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
    if (/\/upload/.test(p)) return json(500, {});
    if (p.endsWith("/chat_conversations") && req.method === "GET") return json(200, []);
    if (p.endsWith("/chat_conversations")) {
      const b = JSON.parse(body);
      if (b.project_uuid === SHUT) return json(403, { error: { message: "no" } });
      made.push(b);
      return json(200, { uuid: b.uuid, name: b.name, ...(b.is_temporary ? { is_temporary: true } : {}) });
    }
    if (p.endsWith("/completion")) {
      asked.push({ conv: p.split("/").at(-2), ...JSON.parse(body) });
      return setTimeout(() => (res.writeHead(200, { "content-type": "text/event-stream" }), res.end(sse("Know it by heart: it isn't on your formula sheet.\n\nSubject: Statistics\nNote title: Know the variance"))), 150);
    }
    const chat = CHATS[p.split("/").pop()];
    if (p.startsWith("/api/") && chat) return json(200, { ...chat, uuid: p.split("/").pop(), name: "Exam plan", current_leaf_message_uuid: "m2", chat_messages: [{ uuid: "m1", sender: "human", text: "What do I need to know by heart?" }, { uuid: "m2", parent_message_uuid: "m1", sender: "assistant", text: SAID }] });
    if (p.startsWith("/api/")) return json(200, {});
    html("mock-claude.html");
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-course-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 860 },
  deviceScaleFactor: process.env.SHOT ? 2 : 1,
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=${["claude.ai", "chatgpt.com", "school.example"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(",")},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await waitFor(() => ctx.pages().some((p) => /welcome|popup/.test(p.url())), 4000);
const errors = [];
const tab = async (url) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url);
  await wait(500);
  return p;
};
const first = await ctx.newPage();
for (const p of ctx.pages()) if (p !== first) await p.close();
const set = (v) => sw.evaluate((v) => chrome.storage.local.set(v), v);
await set({ web: true, onboarded: true, pageEngine: "claude", pdfAsked: true });
const pdf = async (name) => {
  const p = await tab(`chrome-extension://${sw.url().split("/")[2]}/src/pdf.html?file=${encodeURIComponent(`https://school.example/${name}.pdf`)}`);
  await p.waitForFunction(() => window.__marginPdf && window.__marginPdf.textReady && document.querySelector("margin-page"), null, { timeout: 20000 });
  return p;
};
const M = (p, sel) => p.locator("margin-page").locator(sel);
const dbl = async (p, n = 1) => {
  await p.bringToFront();
  const at = await p.evaluate((n) => { const w = document.createTreeWalker(document.querySelector(`.page[data-page="${n}"] .textLayer`), NodeFilter.SHOW_TEXT); for (let x = w.nextNode(); x; x = w.nextNode()) if (/variance says/.test(x.data)) { const r = document.createRange(); r.selectNodeContents(x); const b = r.getBoundingClientRect(); return [b.left + 80, b.top + b.height / 2]; } }, n); // prettier-ignore
  await p.mouse.dblclick(...at);
  await M(p, ".card.asking").waitFor();
};
const says = async (p) => (await M(p, ".course").count()) && (await M(p, ".course").first().innerText()).trim();
const ask = async (p, q) => {
  const n = asked.length;
  await p.keyboard.type(q);
  await p.keyboard.press("Enter");
  await waitFor(() => asked.length > n, 15000);
  await waitFor(async () => !(await M(p, ".card.busy").count()), 10000);
  return asked.at(-1);
};
const projectOf = (conv) => { const m = made.find((x) => x.uuid === conv); return m && (m.project_uuid || (m.is_temporary ? "incognito" : "loose")); }; // prettier-ignore

// ---------- no Project open: as before ----------
const loose = await tab(`https://claude.ai/chat/${LOOSE}`);
let p = await pdf("none");
await dbl(p);
await wait(900);
ok(!(await says(p)), "no project open: the question box says nothing about one", await says(p));
let a = await ask(p, "Do I need to know this by heart?");
ok(projectOf(a.conv) === "incognito" && !/project/.test(a.prompt.split("</the_pdf>")[1]) && /Everything you need is below/.test(a.prompt), "...and it's asked as before", { in: projectOf(a.conv) });
await p.close();

// ---------- your course is open ----------
const course = await tab(`https://claude.ai/chat/${CHAT}`);
p = await pdf("week3");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "With Data Analytics", 4000), "your project is open in a tab: the question box says so", await says(p));
await p.keyboard.type("Do I need to ");
if (process.env.SHOT) await wait(500), await p.screenshot({ path: path.join(process.env.SHOT, "course.png") });
a = await ask(p, "know this by heart?");
ok(projectOf(a.conv) === STATS, "it's asked in there", { in: projectOf(a.conv) });
ok(/asking this inside my project/.test(a.prompt) && a.prompt.includes(SAID) && a.prompt.indexOf("<my_open_chat>") < a.prompt.indexOf("<the_pdf>") && /My question about that part: Do I need to know this by heart\?/.test(a.prompt), "...with what you said in your open chat, and your whole question", a.prompt.slice(0, 400));
ok(!(await M(p, ".course").count()) && !(await M(p, ".nopic").count()), "the answer is a note like any other");
await p.locator("margin-page").locator(".card .field textarea").first().click();
const f = await ask(p, "And the mean?");
ok(f.conv === a.conv && f.parent_message_uuid && !/my_open_chat/.test(f.prompt), "a follow-up goes on in the same place", { conv: f.conv, prompt: f.prompt.slice(0, 200) });

// ---------- your tab is closed: this PDF still knows ----------
await course.close();
await p.reload();
await p.waitForFunction(() => window.__marginPdf && window.__marginPdf.textReady && document.querySelector("margin-page"));
await dbl(p, 2);
ok(await waitFor(async () => (await says(p)) === "With Data Analytics", 4000), "the project's tab is closed: this PDF still knows its course", await says(p));

// ---------- ✕ ----------
await p.keyboard.type("Half a");
await M(p, '.course [data-act="course-off"]').click();
ok((await waitFor(async () => (await says(p)) === "Use Data Analytics", 2000)) && (await M(p, ".asking textarea").inputValue()) === "Half a", "✕: without it, and your words stay", [await says(p), await M(p, ".asking textarea").inputValue()]);
await M(p, ".asking textarea").focus();
a = await ask(p, " question");
ok(projectOf(a.conv) === "incognito" && !/my project|my_open_chat/.test(a.prompt), "...it's asked outside your project", { in: projectOf(a.conv) });
await p.close();

// ---------- two courses open ----------
const chem = await tab(`https://claude.ai/chat/${CHEM_CHAT}`);
const again = await tab(`https://claude.ai/chat/${CHAT}`);
p = await pdf("two");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "With Data Analytics", 4000), "two courses open: the one you used last", await says(p));
await p.keyboard.type("Half a ");
await M(p, '[data-act="course-list"]').click();
ok((await M(p, ".course button").allInnerTexts()).join() === "Data Analytics,Chemistry", "...press it: your projects", await M(p, ".course button").allInnerTexts());
if (process.env.SHOT) await wait(300), await p.screenshot({ path: path.join(process.env.SHOT, "pick.png") });
await M(p, '.course button:has-text("Chemistry")').click();
ok((await waitFor(async () => (await says(p)) === "With Chemistry", 2000)) && (await p.evaluate(() => { const f = document.querySelector("margin-page").shadowRoot.activeElement; return f && f.value; })) === "Half a ", "...pick one, and type on", await says(p));
a = await ask(p, "Why?");
ok(projectOf(a.conv) === CHEM, "...and that's where it's asked", { in: projectOf(a.conv) });
await p.close();
await chem.close();
await again.close();

// ---------- claude.ai won't have it ----------
const shut = await tab(`https://claude.ai/chat/${SHUT_CHAT}`);
p = await pdf("shut");
await dbl(p);
await waitFor(async () => (await says(p)) === "With Old course", 4000);
a = await ask(p, "Why?");
ok(projectOf(a.conv) === "incognito" && !/my project|my_open_chat/.test(a.prompt), "the project can't be used: you still get your answer", { in: projectOf(a.conv) });
ok(/Answered without your project/.test(await M(p, ".card").first().innerText()), "...and the note says so", await M(p, ".card").first().innerText());
await p.close();
await shut.close();
await loose.close();

// ---------- nothing of Claude open: Margin remembers ----------
const claudes = () => sw.evaluate(async () => (await chrome.tabs.query({ url: "https://claude.ai/*" })).length);
const fresh = async () => { for (const t of ctx.pages()) if (/claude\.ai|chatgpt\.com/.test(t.url())) await t.close(); await wait(200); };
await fresh();
await sw.evaluate(() => chrome.storage.local.remove(["pdfCourse", "courses"]));
const visit = await tab(`https://claude.ai/chat/${CHAT}`);
ok(await waitFor(() => sw.evaluate(async () => ((await chrome.storage.local.get("courses")).courses || []).some((c) => c.name === "Data Analytics")), 8000), "you open a chat of your project: it's remembered");
await visit.close();
await fresh();
p = await pdf("courses/12/files/week4");
await dbl(p);
ok((await waitFor(async () => (await says(p)) === "Use Data Analytics", 4000)) && !(await claudes()), "no Claude tab, a new PDF: your project is offered, not just used", [await says(p), await claudes()]);
a = await ask(p, "Why?");
ok(projectOf(a.conv) === "incognito" && !/my project/.test(a.prompt), "...you ask on: without it", { in: projectOf(a.conv) });
await dbl(p, 2);
await M(p, '.course [data-act="course-pick"]').click();
ok(await waitFor(async () => (await says(p)) === "With Data Analytics", 2000), "...one press: with it", await says(p));
a = await ask(p, "By heart?");
ok(projectOf(a.conv) === STATS && a.prompt.includes(SAID), "...asked in there, with your latest chat, though you have neither open", { in: projectOf(a.conv) });
await p.close();
await fresh();
p = await pdf("courses/12/files/week5");
await dbl(p);
ok((await waitFor(async () => (await says(p)) === "With Data Analytics", 4000)) && !(await claudes()), "the next PDF of that course: nothing to press", await says(p));
await p.close();
p = await pdf("courses/77/files/week1");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "Use Data Analytics", 4000), "a PDF of another course: only offered", await says(p));
await p.close();

// ---------- your course is open, but this folder's is another ----------
const chem2 = await tab(`https://claude.ai/chat/${CHEM_CHAT}`);
p = await pdf("courses/12/files/week6");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "With Data Analytics", 4000), "another project is open in a tab: the PDF's own course counts", await says(p));
await p.close();
await chem2.close();
p = await pdf("courses/88/files/a");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "Use a project", 4000), "more than one, and nothing says which: you pick", await says(p));
await M(p, ".course button").click();
if (process.env.SHOT) await wait(300), await p.screenshot({ path: path.join(process.env.SHOT, "use.png") });
await M(p, '.course button:has-text("Chemistry")').click();
ok(await waitFor(async () => (await says(p)) === "With Chemistry", 2000), "...two presses", await says(p));
await p.close();

// ---------- ChatGPT ----------
await set({ pageEngine: "chatgpt" });
const G = "g-p-0123456789abcdef-data-analytics";
const mine = await tab(`https://chatgpt.com/g/${G}/c/abcdef12-3456-7890-abcd-ef1234567890`);
p = await pdf("gpt");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "With Data analytics", 4000), "ChatGPT: your project, by its name", await says(p));
gpt.length = 0;
await p.keyboard.type("Do I need to know this by heart?");
await p.keyboard.press("Enter");
ok(await waitFor(() => p.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelector(".card:not(.busy) .a"); return c && c.innerText.length > 10; }), 25000), "...you get your answer"); // prettier-ignore
ok(gpt.length && gpt.every((u) => u.startsWith(`/g/${G}/project`)), "...asked in there", gpt);
await p.close();
await mine.close();

// ---------- a hiccup ----------
p = await pdf("hiccup");
await dbl(p);
await p.keyboard.type("FAILONCE why?");
await p.keyboard.press("Enter");
await waitFor(() => p.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelector(".card:not(.busy):not(.asking)"); return !!c; }), 25000); // prettier-ignore
ok(!(await M(p, ".err").count()) && /square wave/.test(await M(p, ".card").first().innerText()), "ChatGPT hiccups once: asked again by itself, as everywhere else", await M(p, ".card").first().innerText());
await p.close();

// ---------- your course is in ChatGPT, but you last used Claude ----------
await fresh();
await set({ pageEngine: "auto", lastChatSite: "chatgpt" });
await sw.evaluate(() => chrome.storage.local.remove("pdfCourse"));
p = await pdf("courses/5/files/a");
await dbl(p);
await waitFor(async () => says(p), 4000);
if (await M(p, '[data-act="course-list"]').count()) await M(p, '[data-act="course-list"]').click();
await M(p, '.course button:has-text("ChatGPT")').click();
await p.keyboard.type("Why?");
await p.keyboard.press("Enter");
const answered = () => p.evaluate(() => { const c = document.querySelector("margin-page").shadowRoot.querySelector(".card:not(.busy):not(.asking) .a"); return c && c.innerText.length > 10; }); // prettier-ignore
await waitFor(answered, 25000);
await p.close();
await set({ lastChatSite: "claude" });
p = await pdf("courses/5/files/b");
await dbl(p);
ok(await waitFor(async () => (await says(p)) === "With Data analytics", 4000), "your course is in ChatGPT, you last used Claude: still that one", await says(p));
gpt.length = 0;
const n0 = asked.length;
await p.keyboard.type("Why?");
await p.keyboard.press("Enter");
ok((await waitFor(answered, 25000)) && asked.length === n0 && gpt.every((u) => u.startsWith(`/g/${G}/project`)), "...and ChatGPT answers, in there", { claude: asked.length - n0, gpt });
await p.close();

// ---------- that project is deleted ----------
await fresh();
gone = true;
p = await pdf("courses/5/files/c");
await dbl(p);
await waitFor(async () => (await says(p)) === "With Data analytics", 4000);
await p.keyboard.type("Why?");
await p.keyboard.press("Enter");
await waitFor(answered, 25000);
ok(/Answered without your project: ChatGPT/.test(await M(p, ".card").first().innerText()), "the project is gone: you get your answer, and the note says so", await M(p, ".card").first().innerText());
ok(!(await sw.evaluate(async () => (await chrome.storage.local.get("courses")).courses.some((c) => c.engine === "chatgpt"))), "...and Margin doesn't offer it any more");
ok(!errors.length, "no errors on any page", errors);
await ctx.close();
server.close();
process.exit();
