// Sort my notes into … (IDEAS step 10, part 4): on your notes page you type your courses, the AI
// you use most (here Claude, through a background claude.ai tab) puts each note in one of them,
// and you see where everything would go (on the page and in your folders) before anything
// changes. Undo leaves everything as it was; Keep renames whole folders and moves single notes,
// with Undo after. Also: it can't be done (Claude's limit), and ChatGPT doing it in a background
// ChatGPT tab. Serves stand-ins for claude.ai and chatgpt.com over local HTTPS.
// Run: node test/e2e-sort.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-sort-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const event = (x) => `data: ${JSON.stringify(x)}\n\n`;
// an answer written a little at a time, like the real thing (so it can be watched arriving)
async function slowly(res, text, ms) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(event({ type: "message_start", message: { uuid: `a-${Date.now()}` } }));
  for (const p of text.match(/.{1,12}/gs)) {
    res.write(event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } }));
    await sleep(ms);
  }
  res.end('data: {"type":"message_stop"}\n\n');
}
// Where a line goes, by its words (as an AI would put it)
const pick = (t) => (/entropy|second law|carnot|conduction|convection|radiation|heat/i.test(t) ? "Thermodynamics" : /demand|equilibrium|elasticity|econ/i.test(t) ? "Microeconomics" : /torque|lever|momentum/i.test(t) ? "Dynamics" : "none");
function sortAnswer(prompt) {
  const names = (prompt.match(/^Sort my study notes into these folders: (.+)\.$/m) || [])[1].split(", ");
  const lines = [...prompt.matchAll(/^(\d+)\. (.+)$/gm)].map((m) => `- ${m[1]}: ${names.includes(pick(m[2])) ? pick(m[2]) : "none"}`);
  return `Here's where each one goes:\n\n${lines.join("\n")}`;
}
const prompts = []; // sort requests the stand-in claude.ai got
let plan = []; // what the next sort requests do: "ok" | "limit"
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
        if (/^Sort my study notes into these folders:/.test(prompt)) {
          prompts.push(prompt);
          if ((plan.shift() || "ok") === "limit") return json(429, { error: { type: "rate_limit_error", message: "You have reached your message limit" } });
          return void slowly(res, sortAnswer(prompt), 60);
        }
        return void slowly(res, "Fine.", 1);
      }
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  if (host === "chatgpt.com") return res.end(fs.readFileSync(path.join(here, "mock-chatgpt.html"), "utf8"));
  res.end(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-sort-")), {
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

await sleep(800);
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());

// Twelve notes from four chats on three AIs and a web page, in the folders their subjects give:
// Economics, Heat, History, Physics (thermodynamics and dynamics mixed), and one not sorted
const T = Date.now();
await sw.evaluate(async (T) => {
  let t = 0;
  const note = (id, subject, topic, title) => ({ id, subject, topic, title, createdAt: T - ++t * 60e3, turns: [{ q: `What about ${title.toLowerCase()}?`, a: `An answer on ${title}.` }] });
  await chrome.storage.local.set({
    syncOn: false, // (this test takes notes away further on; sync would bring them back)
    "margin:claude:thermo": { chatTitle: "Thermo lecture", url: "https://claude.ai/chat/thermo", updated: T, notes: [note("e1", "Physics", "Entropy", "Entropy as disorder"), note("e2", "Physics", "Entropy", "Second law"), note("h1", "Physics", "Heat engines", "Carnot efficiency")] },
    "margin:claude:mech": { chatTitle: "Mechanics homework", url: "https://claude.ai/chat/mech", updated: T, notes: [note("t1", "Physics", "Torque", "Torque from a force"), note("t2", "Physics", "Torque", "Lever arm")] },
    "margin:chatgpt:econ": { chatTitle: "Econ 101", url: "https://chatgpt.com/c/econ", updated: T, notes: [note("s1", "Economics", "Supply and demand", "Why demand slopes down"), note("s2", "Economics", "Supply and demand", "Market equilibrium"), note("x1", "Economics", "Elasticity", "Price elasticity")] },
    "margin:gemini:heat": { chatTitle: "Heat transfer", url: "https://gemini.google.com/app/heat", updated: T, notes: [note("q1", "Heat", "", "Conduction"), note("q2", "Heat", "", "Convection")] },
    "margin:claude:hist": { chatTitle: "Random", url: "https://claude.ai/chat/hist", updated: T, notes: [note("r1", "History", "", "The French Revolution")] },
    "margin-web:https://example.com/momentum": { title: "Momentum explained", url: "https://example.com/momentum", updated: T, notes: [note("m1", "", "", "Momentum conservation")] },
  });
}, T);
const nav = () => page.locator("#folders .f-item").evaluateAll((bs) => bs.map((b) => `${b.children[0].textContent}:${b.children[1].textContent}`).join(", "));
const BEFORE = "Economics:3, Heat:2, History:1, Physics:5, Not sorted:1";
const AFTER = "Dynamics:3, History:1, Microeconomics:3, Thermodynamics:5";

// 1) Sort my notes into …: in the list of folders, it opens a page to type your courses
await page.goto(`chrome-extension://${extId}/src/notebook.html`);
await page.waitForSelector("#folders .f-item");
ok((await nav()) === BEFORE, "your folders, as their subjects give them", await nav());
ok(await page.locator("#sortGo").isVisible(), "under them: Sort my notes into…");
await page.locator("#sortGo").click();
await page.waitForSelector("#sortIn");
ok(page.url().endsWith("#sort") && (await page.locator("main h1").innerText()) === "Sort my notes", "it opens a page of its own (#sort)", page.url());
ok(/^Type your courses or subjects\. Claude puts each of your 12 notes in one of them, and you see where everything goes before anything changes\.$/.test(await page.locator("main .meta").innerText()), "...saying in plain words what happens, and which AI (the one you use most)", await page.locator("main .meta").innerText());
ok((await page.evaluate(() => document.activeElement.id)) === "sortIn" && (await page.locator("#sortRun").isDisabled()), "...ready to type in; nothing to sort into yet");
await page.locator("#sortIn").pressSequentially("Thermodynamics, Microeconomics, Dynamics", { delay: 5 });
ok((await page.locator("#chips").innerText()).replace(/\s+/g, " ").trim() === "Into 3 folders: Thermodynamics Microeconomics Dynamics" && !(await page.locator("#sortRun").isDisabled()), "as you type, the folders it will sort into", await page.locator("#chips").innerText());
await page.screenshot({ path: path.join(out, "sort-type.png") });

// 2) Sort: the AI puts each note in one of them, and you see how far it has got
plan = ["ok"];
await page.locator("#sortRun").click();
await page.waitForSelector("#sortSaid");
ok((await page.locator("#sortRun").innerText()) === "Sorting…" && (await page.locator("#sortIn").isDisabled()), "Sort: it's on its way (nothing to press twice)");
let sawCount = false;
for (let i = 0; i < 300 && !sawCount; i++) {
  sawCount = /^Claude is sorting your notes… \d+ of 12$/.test(await page.locator("#sortSaid").innerText().catch(() => ""));
  if (!sawCount) await sleep(40);
}
ok(sawCount, "...Claude saying how far it has got as its answer arrives");
await page.screenshot({ path: path.join(out, "sort-busy.png") });

// 3) Where everything would go, before anything changes
await page.waitForSelector(".sorted", { timeout: 20000 });
ok((await page.locator("main h1").innerText()) === "Your notes, sorted" && /^11 of 12 notes move\. Nothing has changed yet/.test(await page.locator("main .meta").innerText()), "then where everything would go, and that nothing has changed yet", await page.locator("main .meta").innerText());
const cards = await page.locator(".srt").evaluateAll((ss) => ss.map((s) => `${s.querySelector(".srt-h").innerText.replace(/\s+/g, " ")} | ${s.querySelector("p").innerText}`));
ok(cards.join("\n") === ["Thermodynamics 5 notes | From Physics (3), Heat (2)", "Microeconomics 3 notes | From Economics (3)", "Dynamics 3 notes | From Physics (2), Not sorted (1)", "Stay where they are 1 note | History (1)"].join("\n"), "...each of your folders with how many notes and from where; what fits none stays where it is", cards);
const dyn = page.locator(".srt").filter({ has: page.locator(".srt-go", { hasText: /^Dynamics$/ }) });
await dyn.locator("summary").click();
ok((await dyn.locator("li").allInnerTexts()).map((x) => x.replace(/\s+/g, " ")).sort().join(" | ") === "Lever arm from Physics | Momentum conservation from Not sorted | Torque from a force from Physics", "...and which notes move, from where");
ok((await page.locator("#pvBar").isVisible()) && (await page.locator("#pvText").innerText()) === "Sorted into 3 folders. Nothing has changed yet." && (await page.locator("#pvKeep").innerText()) === "Keep" && (await page.locator("#pvUndo").innerText()) === "Undo", "Keep or Undo, at the bottom of the page");
ok((await nav()) === AFTER, "your folders on the left show it too", await nav());
ok((await get("folders")) === undefined, "nothing is written yet");
await page.screenshot({ path: path.join(out, "sort-preview.png"), fullPage: true });
{
  const pr = prompts[0] || "";
  ok(pr.startsWith("Sort my study notes into these folders: Thermodynamics, Microeconomics, Dynamics.") && /\n- 1: Thermodynamics\n- 2: none\n/.test(pr), "the request: your folders, and how to answer", pr.slice(0, 200));
  ok(/\n5\. 2 notes: "Entropy as disorder"; "Second law" · from the chat "Thermo lecture" · topic: Entropy · now in: Physics\n/.test(pr) && /\n8\. "Momentum conservation" · asked: .+ · from a web page, "Momentum explained" · now in: no folder$/.test(pr) && !/\n9\. /.test(pr), "...then a line per chat and topic (12 notes, 8 lines): titles, where from, topic, folder now", pr.split("My notes:\n")[1]);
}

// 4) Look at a folder as it would be: its notes, no moving them meanwhile
await page.locator(".srt-go", { hasText: /^Thermodynamics$/ }).click();
await page.waitForFunction(() => document.querySelector("main h1").textContent === "Thermodynamics");
ok((await page.locator("main .note").count()) === 5 && (await page.locator("#pvBar").isVisible()), "a folder opens as it would be, Keep or Undo still there");
ok(!(await page.locator(".note .mv").first().isVisible()) && !(await page.locator("#rename").isVisible()), "...nothing moved or renamed meanwhile");

// 5) Undo: as it was, nothing written, and your names still typed to change them
await page.locator("#pvUndo").click();
await page.waitForFunction((b) => [...document.querySelectorAll("#folders .f-item")].map((x) => `${x.children[0].textContent}:${x.children[1].textContent}`).join(", ") === b, BEFORE, { timeout: 3000 }).catch(() => {});
ok((await nav()) === BEFORE && !(await page.locator("#pvBar").isVisible()), "Undo: your folders as they were", await nav());
ok((await get("folders")) === undefined, "...nothing written");
await page.locator("#sortGo").click();
await page.waitForSelector("#sortIn");
ok((await page.locator("#sortIn").inputValue()) === "Thermodynamics, Microeconomics, Dynamics", "...and the names you typed are still there, to change them", await page.locator("#sortIn").inputValue());

// 6) Sort again and Keep: whole folders renamed, single notes moved, no note rewritten
plan = ["ok"];
await page.locator("#sortRun").click();
await page.waitForSelector(".sorted", { timeout: 20000 });
await page.locator("#pvKeep").click();
const kept = await until("folders", (f) => f && Object.keys(f.moved || {}).length === 6);
ok(kept && kept.names.heat === "Thermodynamics" && kept.names.economics === "Microeconomics" && !kept.names.physics, "Keep: a folder whose notes all go to one of yours is renamed to it", kept);
ok(kept && Object.entries(kept.moved).map(([k, v]) => `${k.split("#")[1]}>${v}`).sort().join() === "e1>Thermodynamics,e2>Thermodynamics,h1>Thermodynamics,m1>Dynamics,t1>Dynamics,t2>Dynamics", "...the rest move one by one", kept && kept.moved);
ok((await get("margin:claude:thermo")).notes[0].subject === "Physics", "...and no note is rewritten");
await page.waitForFunction(() => document.querySelector("main h1").textContent === "Thermodynamics");
ok((await nav()) === AFTER && !(await page.locator("#pvBar").isVisible()) && (await page.locator("main .note").count()) === 5, "your folders are your courses now; it opens on the first", await nav());
ok((await page.locator("#toastText").innerText()) === "Your notes are sorted into 3 folders." && (await page.locator("#toastAct").innerText()) === "Undo", "...saying so, with Undo");
await page.screenshot({ path: path.join(out, "sort-kept.png") });

// 7) A new note on a renamed folder's subject goes to your folder by itself
await sw.evaluate(async (T) => {
  await chrome.storage.local.set({ "margin:gemini:heat2": { chatTitle: "More heat", url: "https://gemini.google.com/app/heat2", updated: T, notes: [{ id: "q3", subject: "Heat", title: "Radiation", createdAt: T, turns: [{ q: "And radiation?", a: "Heat carried by light." }] }] } });
}, T);
await page.waitForFunction(() => document.querySelectorAll("main .note").length === 6, null, { timeout: 3000 }).catch(() => {});
ok((await page.locator("main .note").count()) === 6 && (await nav()).includes("Thermodynamics:6"), "a new note on Heat goes to Thermodynamics by itself", await nav());

// 8) Undo after Keep: as it was
await page.locator("#toastAct").click();
const back = await until("folders", (f) => f && !Object.keys(f.moved).length && !Object.keys(f.names).length);
ok(back && !Object.keys(back.moved).length && !Object.keys(back.names).length, "Undo after Keep: your folders as they were", back);
await page.waitForFunction(() => [...document.querySelectorAll("#folders .f-item")].some((x) => x.children[0].textContent === "Physics"), null, { timeout: 3000 }).catch(() => {});
ok((await nav()) === "Economics:3, Heat:3, History:1, Physics:5, Not sorted:1", "...on the page too", await nav());

// 9) It can't be done (Claude's limit): it says why, and nothing changes
plan = ["limit"];
await page.locator("#sortGo").click();
await page.waitForSelector("#sortIn");
await page.locator("#sortIn").fill("Thermodynamics, Dynamics");
await page.locator("#sortRun").click();
await page.waitForSelector(".sort-err", { timeout: 15000 }).catch(() => {});
ok(/^Couldn't sort them: You've hit your Claude usage limit/.test(await page.locator(".sort-err").innerText().catch(() => "")) && (await page.locator("#sortRun").innerText()) === "Try again", "when the AI can't, it says why, with Try again", await page.locator("main").innerText());
ok((await nav()) === "Economics:3, Heat:3, History:1, Physics:5, Not sorted:1" && !(await page.locator("#pvBar").isVisible()), "...and nothing changes");

// 10) Notes made mostly on ChatGPT: ChatGPT sorts them, in a background ChatGPT tab (its answer
// comes back as one paragraph, the lines run together)
await sw.evaluate(async () => {
  const all = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(Object.keys(all).filter((k) => /^margin(:|-web:)/.test(k) && k !== "margin:chatgpt:econ" && k !== "margin:claude:hist"));
  const now = Date.now();
  await chrome.storage.local.set({ "margin:chatgpt:market": { chatTitle: "Markets", url: "https://chatgpt.com/c/market", updated: now, notes: [{ id: "k1", subject: "Business", topic: "Markets", title: "Price and demand", createdAt: now, turns: [{ q: "What sets a price?", a: "Supply and demand." }] }] } });
});
await page.waitForFunction(() => document.querySelectorAll("#folders .f-item").length === 3, null, { timeout: 3000 }).catch(() => {});
await page.locator("#sortIn").fill("Microeconomics");
await page.waitForFunction(() => /ChatGPT puts each of your 5 notes/.test(document.querySelector("main .meta").textContent), null, { timeout: 3000 }).catch(() => {});
ok(/ChatGPT puts each of your 5 notes/.test(await page.locator("main .meta").innerText()), "notes made mostly on ChatGPT: ChatGPT sorts them", await page.locator("main .meta").innerText());
await page.locator("#sortRun").click();
await page.waitForSelector(".sorted", { timeout: 60000 }).catch(() => {});
const gptCards = await page.locator(".srt").evaluateAll((ss) => ss.map((s) => `${s.querySelector(".srt-h").innerText.replace(/\s+/g, " ")} | ${s.querySelector("p").innerText}`));
ok(gptCards.join("\n") === ["Microeconomics 4 notes | From Economics (3), Business (1)", "Stay where they are 1 note | History (1)"].join("\n"), "...in a background ChatGPT tab, its answer read even with its lines run together", gptCards);
await page.locator("#pvKeep").click();
const kept2 = await until("folders", (f) => f && f.names.economics === "Microeconomics");
ok(kept2 && kept2.names.economics === "Microeconomics" && kept2.names.business === "Microeconomics", "...and kept the same way", kept2);

await ctx.close();
server.close();
