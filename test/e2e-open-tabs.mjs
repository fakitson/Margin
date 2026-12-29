// Nothing to reload, and nothing lost. Chats and websites that are open while Margin is installed,
// updated or turned on again have it at once; an old copy steps aside for the new one, and turned
// off, Margin leaves the page. An answer that was on its way when a page went away still comes when
// you're back, without the question being asked twice.
// Serves stand-in sites over local HTTPS. Run: node test/e2e-open-tabs.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-open-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

// ---------- the extension's folder, as on your computer: what's in it changes ----------
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-open-ext-"));
const write = (manifest) => fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
const real = JSON.parse(fs.readFileSync(path.join(repo, "manifest.json"), "utf8"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(repo, f), path.join(ext, f), { recursive: true });
fs.writeFileSync(path.join(ext, "empty.js"), "");
// (first an extension that does nothing: to the pages you open now, Margin isn't there yet)
write({ manifest_version: 3, name: "Nothing yet", version: "0.1", permissions: ["storage"], background: { service_worker: "empty.js" } });

// ---------- the sites ----------
const asked = []; // every question claude.ai got
let hold = 0; // how long claude.ai takes in the middle of an answer
let limit = false; // claude.ai says you've used up your messages
let breaks = 0; // how many of its next answers break off half-way
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(repo, "vendor/katex", path.basename(p));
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
        asked.push(data.prompt);
        if (limit) return json(429, { error: { type: "rate_limit_error", message: "Exceeded limit" } });
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }) + ev({ type: "content_block_delta", delta: { type: "text_delta", text: "Because the wall " } }));
        if (breaks) return breaks--, void setTimeout(() => res.end(), 300); // (without saying it's done)
        return void setTimeout(() => res.end(ev({ type: "content_block_delta", delta: { type: "text_delta", text: "clamps the beam." } }) + ev({ type: "message_stop" })), hold);
      }
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, { "claude.ai": "mock-claude.html", "chatgpt.com": "mock-chatgpt.html", "gemini.google.com": "mock-gemini.html" }[host] || "mock-wiki.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "margin-open-"));
// Developer mode, as for everyone who loads Margin's folder: without it the browser turns such an extension off when it's reloaded
fs.mkdirSync(path.join(profile, "Default"));
fs.writeFileSync(path.join(profile, "Default", "Preferences"), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=${["claude.ai", "chatgpt.com", "gemini.google.com", "api.github.com", "wiki.example"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(",")},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, more) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && more !== undefined ? ` (${typeof more === "string" ? more : JSON.stringify(more)})` : ""}`);
  if (!c) process.exitCode = 1;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// The browser's extensions page: ↻ and the on/off switch
const admin = ctx.pages()[0] || (await ctx.newPage());
await admin.goto("chrome://extensions");
const id = await admin.evaluate(() => chrome.developerPrivate.getExtensionsInfo().then((l) => l.find((e) => e.name === "Nothing yet").id));
const reload = async (manifest) => {
  if (manifest) write(manifest);
  await admin.evaluate((i) => chrome.developerPrivate.reload(i, { failQuietly: true }), id);
};
const turn = (on) => admin.evaluate(([i, o]) => chrome.management.setEnabled(i, o), [id, on]);
// something of Margin's own to look into its storage with
const inMargin = async (fn, arg) => {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/src/popup.html`);
  const r = await p.evaluate(fn, arg);
  await p.close();
  return r;
};

const errors = [];
const open = async (url) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${new URL(url).host}: ${e.message} ${(String(e.stack).match(/src\/\S+/g) || []).slice(0, 4).join(" < ")}`));
  await p.goto(url);
  await p.evaluate(() => (window.since = performance.now())); // (gone if the page is ever loaded again)
  await p.waitForTimeout(400);
  return p;
};
const sameLoad = (page) => page.evaluate(() => !!window.since);
// From here on, and after the page is loaded again: every state a note goes through, however short,
// where it only says what went wrong and what had arrived of its answer is gone
const watchBare = async (page) => {
  const watch = () => {
    window.bare = [];
    const seen = new WeakSet();
    setInterval(() => {
      for (const { shadowRoot: root } of document.querySelectorAll("margin-notes, margin-page")) {
        if (!root || seen.has(root)) continue;
        seen.add(root);
        new MutationObserver(() => {
          for (const card of root.querySelectorAll(".card:has(.err)")) {
            const last = [...card.querySelectorAll(".a")].at(-1);
            if (last && !last.textContent.trim()) window.bare.push(card.querySelector(".err-msg").textContent);
          }
        }).observe(root, { subtree: true, childList: true, characterData: true });
      }
    }, 5);
  };
  await page.addInitScript(watch);
  await page.evaluate(watch);
};
const bare = (page) => page.evaluate(() => window.bare);
// what's on a page of Margin's: its two kinds of layers, question boxes, notes and their answers, and any plain words of its own
const look = (page) =>
  page.evaluate(() => {
    const roots = [...document.querySelectorAll("margin-notes, margin-page")].map((e) => e.shadowRoot);
    const all = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]);
    return {
      copies: roots.length,
      boxes: all(".card:not(:has(.turns))").filter((e) => e.checkVisibility()).length,
      notes: all(".card:has(.turns)").filter((e) => e.checkVisibility()).length,
      answers: all(".card .a").map((e) => e.innerText.trim()),
      errors: all(".card .err").map((e) => e.innerText.trim()),
      spacers: document.querySelectorAll("[data-margin-spacer]").length,
      loose: [...document.querySelectorAll("html > div")].map((e) => e.textContent),
    };
  });
const until = async (page, test, ms = 8000) => {
  const t0 = Date.now();
  let l = await look(page);
  while (!test(l) && Date.now() - t0 < ms) await pause(60), (l = await look(page));
  return { ...l, took: Date.now() - t0 };
};
const dbl = async (page, line) => {
  await page.bringToFront();
  await line.scrollIntoViewIfNeeded();
  const b = await line.boundingBox();
  await page.mouse.move(b.x + 60, b.y + Math.min(12, b.height / 2), { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.dblclick(b.x + 60, b.y + Math.min(12, b.height / 2));
};
const ask = async (page, question) => {
  await page.waitForTimeout(150);
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
};

// ---------- installed with your chats open ----------
const claude = await open("https://claude.ai/chat/11111111-2222-4333-8444-555555555555");
const chatgpt = await open("https://chatgpt.com/c/22222222-2222-4333-8444-555555555555");
const gemini = await open("https://gemini.google.com/app/3333333333333333");
const lineOf = {
  claude: claude.locator(".font-claude-response p", { hasText: "no deflection and no slope" }),
  chatgpt: chatgpt.locator("[data-response-body] p", { hasText: "every cosine coefficient" }),
  gemini: gemini.locator("message-content p").first(),
};
ok((await look(claude)).copies === 0, "(before: nothing of Margin in the chat)");
await reload(real);
for (const [name, page] of [["Claude", claude], ["ChatGPT", chatgpt], ["Gemini", gemini]]) {
  const there = await until(page, (l) => l.copies === 1);
  await page.waitForTimeout(300);
  await dbl(page, lineOf[name.toLowerCase()]);
  const box = await until(page, (l) => l.boxes === 1, 2000);
  const writing = await page.evaluate(() => { const r = document.querySelector("margin-notes"); return !!(r && r.shadowRoot.activeElement && r.shadowRoot.activeElement.matches("textarea")); });
  ok(there.copies === 1 && box.boxes === 1 && writing, `a ${name} chat that was open when you installed Margin: double-click a line and ask, no reload`, { there: there.took, box: box.boxes, writing });
  await page.keyboard.press("Escape");
}
await dbl(claude, lineOf.claude);
await ask(claude, "why?");
const first = await until(claude, (l) => l.answers.some((a) => /clamps the beam\.$/.test(a)));
ok(first.answers.length === 1 && asked.length === 1, "...and the answer comes", first);
ok((await sameLoad(claude)) && (await sameLoad(chatgpt)) && (await sameLoad(gemini)), "...and none of these chats was loaded again");

// ---------- updated with your chats open ----------
const other = claude.locator(".font-claude-response p").first();
await pause(700); // (notes are saved a moment after they change)
await reload({ ...real, version: "99.0" });
await pause(300);
const back = await until(claude, (l) => l.copies === 1 && l.notes === 1);
await pause(1500); // (time for anything left over to show up)
const after = await look(claude);
ok(back.notes === 1 && after.copies === 1 && after.notes === 1 && /clamps the beam\.$/.test(after.answers[0]), "Margin is updated: your chat has the new one, your note included, and only once", after);
ok(!after.loose.length && !after.errors.length, "...and nothing asks you to reload", after.loose);
const yours = await inMargin(() => chrome.storage.local.get("lastChatSite").then((r) => r.lastChatSite));
ok(yours === "claude", "...and websites still ask the AI you last asked, with three chats open", yours);
await dbl(claude, other);
const again = await until(claude, (l) => l.boxes > 0, 2000);
await pause(300);
ok(again.boxes === 1 && (await look(claude)).boxes === 1, "...a double-click opens one question box, not two", again);
await ask(claude, "and here?");
const second = await until(claude, (l) => l.answers.filter((a) => /clamps the beam\.$/.test(a)).length === 2);
ok(second.notes === 2 && asked.length === 2, "...the question goes out once, and is answered", { notes: second.notes, asked: asked.length });

// ...in the middle of typing a question
const typed = (page) => page.evaluate(() => [...document.querySelectorAll("margin-notes, margin-page")].flatMap((e) => [...e.shadowRoot.querySelectorAll(".card.composer textarea, .card.asking textarea")]).map((t) => t.value));
const halfTyped = async (page, line, name, manifest) => {
  await dbl(page, line);
  await until(page, (l) => l.boxes === 1, 2000);
  await page.keyboard.type("What if the");
  await pause(700);
  await reload(manifest);
  await pause(300);
  const back = await until(page, (l) => l.copies === 1 && l.boxes === 1, 5000);
  await pause(1200);
  const l = await look(page);
  ok(back.boxes === 1 && l.copies === 1 && l.boxes === 1 && (await typed(page)).join() === "What if the", `${name}: updated while you're typing a question: the box is still there, with your words`, { boxes: l.boxes, copies: l.copies, typed: await typed(page) });
  await page.locator("margin-notes, margin-page").locator(".card.composer textarea, .card.asking textarea").first().click({ timeout: 2000 }).catch(() => {});
  await page.keyboard.press("Escape");
  await pause(500);
  await reload(manifest);
  await pause(300);
  await until(page, (l) => l.copies === 1, 5000);
  await pause(1200);
  ok(!(await typed(page)).length, `${name}: ...closed, it doesn't come back with the next update`, await typed(page));
};
await halfTyped(claude, claude.locator(".font-claude-response p").nth(1), "chat");

// ...in the middle of an answer
hold = 2500;
await dbl(claude, claude.locator(".font-claude-response p").nth(1));
await ask(claude, "what about this one?");
await until(claude, (l) => l.answers.some((a) => /^Because the wall$/.test(a)));
await pause(500);
await reload();
await until(claude, (l) => l.copies === 1 && l.notes === 3, 5000);
const mid = await until(claude, (l) => l.answers.filter((a) => /clamps the beam\.$/.test(a)).length === 3 || l.errors.length > 0, 15000);
ok(mid.copies === 1 && mid.notes === 3 && mid.answers.filter((a) => /clamps the beam\.$/.test(a)).length === 3, "updated in the middle of an answer: the note is there, and its answer comes", mid);

// ---------- the page goes away in the middle of an answer ----------
const whole = (l) => l.answers.filter((a) => /clamps the beam\.$/.test(a)).length;
const half = (l) => l.answers.some((a) => /^Because the wall$/.test(a));
const CHAT = "https://claude.ai/chat/11111111-2222-4333-8444-555555555555";
{
  await dbl(claude, claude.locator(".font-claude-response h3").nth(1));
  await ask(claude, "and this one?");
  await until(claude, half);
  const before = asked.length;
  await claude.reload();
  const there = await until(claude, (l) => l.notes === 4);
  const came = await until(claude, (l) => whole(l) === 4 || l.errors.length > 0, 15000);
  ok(there.notes === 4 && !there.errors.length && whole(came) === 4, "a chat reloaded in the middle of an answer: your question is there, and its answer still comes", { there, came });
  ok(asked.length === before + 1, "...asked once more, not twice", asked.length - before);

  // the same chat in a second tab, while the first one is still getting the answer
  await dbl(claude, claude.locator(".font-claude-response h3").nth(2));
  await ask(claude, "what about the second?");
  await until(claude, half);
  const n = asked.length;
  await pause(500); // (saved a moment after you ask)
  const twin = await open(CHAT);
  const waits = await until(twin, (l) => l.notes === 5);
  const both = await until(twin, (l) => whole(l) === 5 || l.errors.length > 0, 15000);
  ok(waits.notes === 5 && !waits.errors.length && whole(both) === 5 && whole(await look(claude)) === 5, "the same chat in a second tab meanwhile: it waits, and has the answer too", { waits, both });
  ok(asked.length === n, "...from the first tab, without asking again", asked.length - n);
  await twin.close();

  // another chat in the same tab, and back
  await dbl(claude, claude.locator(".font-claude-response h3").nth(4));
  await ask(claude, "and the third?");
  await until(claude, half);
  const m = asked.length;
  const go = (id) => claude.evaluate((i) => history.pushState(null, "", `/chat/${i}`), id);
  await go("99999999-2222-4333-8444-555555555555");
  await until(claude, (l) => l.notes === 0);
  await go("11111111-2222-4333-8444-555555555555");
  const again = await until(claude, (l) => l.notes === 6);
  const home = await until(claude, (l) => whole(l) === 6 || l.errors.length > 0, 15000);
  ok(again.notes === 6 && !again.errors.length && whole(home) === 6 && asked.length === m, "you look at another chat and come back: the answer is still on its way, and comes", { again, home, asked: asked.length - m });

  // it can't be asked again: what had arrived is kept, and the note says why there's no more
  await dbl(claude, claude.locator(".font-claude-response p").last());
  await ask(claude, "one more?");
  await until(claude, half);
  limit = true;
  await watchBare(claude);
  await claude.reload();
  const kept = await until(claude, (l) => l.errors.length > 0, 15000);
  await pause(400);
  ok(half(kept) && /limit/i.test(kept.errors.join()), "no luck asking again: what had arrived is kept, and the note says why", kept);
  ok(!(await bare(claude)).length, "...it isn't gone for a moment either", await bare(claude));
  {
    // ...and no luck with Try again
    const n = asked.length;
    await claude.evaluate(() => document.querySelector(".scroll").scrollTo(0, 1e6));
    await pause(400);
    await claude.locator("margin-notes").getByRole("button", { name: "Try again" }).click();
    for (let i = 0; i < 60 && asked.length === n; i++) await pause(50);
    const still = await until(claude, (l) => l.errors.length > 0, 15000);
    await pause(400);
    ok(asked.length > n && half(still) && half(await look(claude)) && !(await bare(claude)).length, "...Try again without luck: it's still there", { asked: asked.length - n, still, bare: await bare(claude) });
  }
  limit = false;

  // you've seen that it failed: from here it's up to you, also when you open the chat again
  await pause(700);
  const tries = asked.length;
  await claude.reload();
  const told = await until(claude, (l) => l.errors.length > 0);
  await pause(1500);
  ok(half(told) && /cut off part way/.test(told.errors.join()) && asked.length === tries, "...opened again: nothing is asked behind your back, it waits for your Try again", { told, asked: asked.length - tries });

  // the same when it was cut off long ago
  await inMargin((k) => chrome.storage.local.get(k).then((r) => (r[k].notes.forEach((x) => x.unfinished && (x.unfinished = Date.now() - 20 * 60e3)), chrome.storage.local.set(r))), "margin:claude:11111111-2222-4333-8444-555555555555");
  await claude.reload();
  const old = await until(claude, (l) => l.errors.length > 0);
  await pause(1500);
  ok(half(old) && /cut off part way/.test(old.errors.join()) && asked.length === tries, "cut off long ago: the note says so, and waits for your Try again", { old, asked: asked.length - tries });
  await claude.evaluate(() => document.querySelector(".scroll").scrollTo(0, 1e6));
  await pause(400);
  await claude.locator("margin-notes").getByRole("button", { name: "Try again" }).click();
  ok(whole(await until(claude, (l) => whole(l) === 7, 8000)) === 7, "...which gets the whole answer");
}
hold = 0;
{
  // ChatGPT (and Gemini): the answer is being written in Margin's own tab, and goes on there
  const sends = () => ctx.pages().filter((p) => /chatgpt\.com\/\?.*temporary-chat/.test(p.url())).reduce(async (sum, p) => (await sum) + (await p.evaluate(() => window.__sends || 0)), Promise.resolve(0));
  const done = (l) => l.answers.some((a) => /line up with it\.$/.test(a));
  await dbl(chatgpt, lineOf.chatgpt);
  await ask(chatgpt, "SLOWLY why?");
  await until(chatgpt, (l) => l.answers.some((a) => a.length > 10), 20000);
  await chatgpt.reload();
  const there = await until(chatgpt, (l) => l.notes === 1);
  const came = await until(chatgpt, (l) => done(l) || l.errors.length > 0, 30000);
  ok(there.notes === 1 && !there.errors.length && done(came), "ChatGPT, reloaded in the middle of an answer: it goes on", { there, came });
  ok((await sends()) === 1, "...the question was sent once", await sends());

  // closed, and opened again when the answer is long there
  const lines = chatgpt.locator("[data-response-body] p");
  await dbl(chatgpt, lines.first());
  await ask(chatgpt, "SLOWLY and here?");
  await until(chatgpt, (l) => l.answers.filter((a) => a.length > 10).length === 2, 20000);
  await chatgpt.close();
  await pause(6000);
  const back = await open("https://chatgpt.com/c/22222222-2222-4333-8444-555555555555");
  const all = await until(back, (l) => l.answers.filter((a) => /line up with it\.$/.test(a)).length === 2 || l.errors.length > 0, 30000);
  ok(all.notes === 2 && !all.errors.length && all.took < 5000 && (await sends()) === 1, "closed and opened again: the answer that was finished meanwhile is there", { all, sends: await sends() });
  await back.close();
}

// ---------- turned off, and on again ----------
await claude.evaluate(() => (window.since = performance.now()));
await turn(false);
const off = await until(claude, (l) => !l.copies && !l.loose.length, 4000);
await pause(1000);
const gone = await look(claude);
ok(!off.copies && !gone.copies && !gone.spacers && !gone.loose.length, "turned off: everything of Margin's leaves the chat, without a word", gone);
await turn(true);
const on = await until(claude, (l) => l.copies === 1 && l.notes === 7);
ok(on.notes === 7, "...turned on again: it's back with your notes", on);
await dbl(claude, claude.locator(".font-claude-response p").last());
ok((await until(claude, (l) => l.boxes === 1, 2000)).boxes === 1, "...and works");
await claude.keyboard.press("Escape");
ok(await sameLoad(claude), "...all without loading the chat again");

// ---------- websites, for those who use Margin there ----------
await inMargin(() => chrome.storage.local.set({ web: true, everywhere: true }));
let wiki = await open("https://wiki.example/Tide_pool");
ok((await look(wiki)).copies === 0, "(before: nothing of Margin on the website)");
await reload({ ...real, version: "99.1", host_permissions: [...real.host_permissions, ...real.optional_host_permissions] });
await until(wiki, (l) => l.copies === 1);
await wiki.waitForTimeout(500);
await dbl(wiki, wiki.locator("#lead"));
const webBox = await until(wiki, (l) => l.boxes === 1, 2000);
ok(webBox.boxes === 1, "a website that was open: double-click a line and ask, no reload", webBox);
await ask(wiki, "why?");
const webNote = await until(wiki, (l) => l.answers.some((a) => /clamps the beam\.$/.test(a)), 15000);
ok(webNote.notes === 1, "...and the answer comes", webNote);
await pause(700);
await reload({ ...real, version: "99.2", host_permissions: [...real.host_permissions, ...real.optional_host_permissions] });
await pause(300);
await until(wiki, (l) => l.copies === 1 && l.notes === 1);
await pause(1500);
const webAfter = await look(wiki);
ok(webAfter.copies === 1 && webAfter.notes === 1 && !webAfter.errors.length, "updated: the website has the new one, your note included, and only once", webAfter);
await dbl(wiki, wiki.locator("#lead ~ p").first());
await until(wiki, (l) => l.boxes > 0, 2000);
await pause(300);
ok((await look(wiki)).boxes === 1, "...a double-click opens one question box", await look(wiki));
await wiki.keyboard.press("Escape");
await halfTyped(wiki, wiki.locator("#lead ~ p").nth(1), "website");
ok(await sameLoad(wiki), "...all without loading it again");
// ...the page goes away in the middle of an answer
await inMargin(() => chrome.storage.local.set({ pageEngine: "claude" }));
hold = 4000;
{
  const last = (l) => l.answers.at(-1) || "";
  await dbl(wiki, wiki.locator("#lead ~ p").first());
  await ask(wiki, "and this?");
  await until(wiki, (l) => /^Because the wall$/.test(last(l)), 15000);
  const n = asked.length;
  await wiki.reload();
  const there = await until(wiki, (l) => l.notes > 0);
  const came = await until(wiki, (l) => /clamps the beam\.$/.test(last(l)) || l.errors.length > 0, 15000);
  ok(there.notes > 0 && !there.errors.length && /clamps the beam\.$/.test(last(came)), "a website reloaded in the middle of an answer: your note is open, and the answer still comes", { there, came });
  ok(asked.length === n, "...without asking again", asked.length - n);

  await dbl(wiki, wiki.locator("#lead ~ p").nth(1));
  await ask(wiki, "and what about this?");
  await until(wiki, (l) => /^Because the wall$/.test(last(l)), 15000);
  await wiki.close();
  await pause(5000);
  const again = await open("https://wiki.example/Tide_pool");
  const all = await until(again, (l) => /clamps the beam\.$/.test(last(l)) || l.errors.length > 0, 15000);
  ok(/clamps the beam\.$/.test(last(all)) && all.took < 3000 && asked.length === n + 1, "...closed, and opened again: the answer that was finished meanwhile is there", { all, asked: asked.length - n });
  wiki = again;

  // a question that failed: it's kept with its page, and asked again only when you say so
  await pause(700);
  limit = true;
  await dbl(wiki, wiki.locator("#lead"));
  await ask(wiki, "what does it hold?");
  const failed = await until(wiki, (l) => l.errors.length > 0, 15000);
  limit = false;
  await pause(700);
  const tried = asked.length;
  await wiki.reload();
  const kept = await until(wiki, (l) => l.errors.length > 0);
  await pause(1500);
  ok(failed.notes === kept.notes && kept.errors.length === 1 && asked.length === tried, "a question that couldn't be answered is still there after a reload, and isn't asked behind your back", { failed, kept, asked: asked.length - tried });
  const card = wiki.locator("margin-page .card", { hasText: "what does it hold?" });
  await card.locator(".title").click();
  await pause(300);
  await card.getByRole("button", { name: "Try again" }).click();
  const rest = kept.notes - 1; // (the first one was answered by ChatGPT, in other words)
  const then = await until(wiki, (l) => !l.errors.length && whole(l) === rest, 15000);
  ok(!then.errors.length && whole(then) === rest && asked.length === tried + 1, "...one click on Try again answers it", { then, asked: asked.length - tried });

  // an answer that breaks off (the connection closes before claude.ai says it's done) is asked for once more
  hold = 0;
  const line = wiki.locator("#lead ~ p").nth(2);
  const b4 = asked.length;
  breaks = 1;
  await dbl(wiki, line);
  await ask(wiki, "and why is that?");
  const mended = await until(wiki, (l) => whole(l) === rest + 1, 15000);
  ok(!mended.errors.length && asked.length === b4 + 2 && whole(mended) === rest + 1, "an answer that broke off: Margin asks once more by itself, and the whole answer comes", { mended, asked: asked.length - b4 });

  // ...both times: it doesn't pass for the whole answer
  breaks = 2;
  const tabs = ctx.pages().length;
  await dbl(wiki, wiki.locator("#lead ~ p").nth(3));
  await ask(wiki, "what comes next?");
  const broke = await until(wiki, (l) => l.errors.length > 0, 15000);
  const halfCard = wiki.locator("margin-page .card", { hasText: "what comes next?" });
  ok(half(broke) && /cut off part way/.test(broke.errors.join()) && asked.length === b4 + 4 && ctx.pages().length === tabs, "...twice: the note keeps what arrived, and says it was cut off", { broke, asked: asked.length - b4, tabs: ctx.pages().length - tabs });

  // ...no luck with Try again, or after a reload: what had arrived stays
  limit = true;
  await halfCard.getByRole("button", { name: "Try again" }).click();
  await until(wiki, (l) => /limit/i.test(l.errors.join()), 15000);
  await pause(300);
  ok(half(await look(wiki)), "...Try again without luck: it's still there", await look(wiki));
  limit = false;
  await halfCard.getByRole("button", { name: "Try again" }).click();
  const mend = await until(wiki, (l) => !l.errors.length && whole(l) === rest + 2, 15000);
  ok(!mend.errors.length && whole(mend) === rest + 2, "...and with luck, the whole answer", mend);

  // ...you left in the middle of an answer, and when you're back Margin has no luck asking again
  hold = 4000;
  await watchBare(wiki);
  await dbl(wiki, wiki.locator("#lead ~ p").nth(4));
  await ask(wiki, "and then what?");
  await until(wiki, half, 15000);
  await wiki.goto("about:blank");
  limit = true;
  await reload(); // (so the background doesn't have it any more)
  await pause(500);
  await wiki.goto("https://wiki.example/Tide_pool");
  const later = await until(wiki, (l) => l.errors.length > 0, 20000);
  await pause(300);
  ok(/limit/i.test(later.errors.join()) && half(later) && half(await look(wiki)) && !(await bare(wiki)).length, "...you left in the middle of an answer, and there's no luck asking again when you're back: what had arrived is never gone", { later, bare: await bare(wiki) });
  limit = false;
}
await turn(false);
const webOff = await until(wiki, (l) => !l.copies, 5000);
const marks = await wiki.evaluate(() => [...CSS.highlights.keys()].join());
ok(!webOff.copies && !marks, "turned off: everything of Margin's leaves the website", { copies: webOff.copies, marks });

ok(!errors.length, "no errors on any page", errors.slice(0, 4));
await ctx.close();
server.close();
