// Chats without an address of their own: temporary chats, ChatGPT without a login, the first
// moments of a new chat, and chats someone shared with you. A double-click works there like
// anywhere else. The notes live as long as the chat does; when it gets its address, they go along.
// Serves stand-in sites over local HTTPS. Run: node test/e2e-no-address.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-temp-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const asked = []; // every question claude.ai got
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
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
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name, is_temporary: !!data.is_temporary });
      if (p.endsWith("/completion")) {
        asked.push(data.prompt);
        res.writeHead(200, { "content-type": "text/event-stream" });
        return res.end(ev({ type: "message_start", message: { uuid: `a-${Date.now()}` } }) + ev({ type: "content_block_delta", delta: { type: "text_delta", text: "Because the moon pulls on the sea." } }) + ev({ type: "message_stop" }));
      }
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(fs.readFileSync(path.join(here, { "claude.ai": "mock-claude.html", "gemini.google.com": "mock-gemini.html" }[host] || "mock-chatgpt.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-temp-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=${["claude.ai", "chatgpt.com", "gemini.google.com", "api.github.com"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(",")},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
const ok = (c, m, more) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && more !== undefined ? ` (${typeof more === "string" ? more : JSON.stringify(more)})` : ""}`);
  if (!c) process.exitCode = 1;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await sw.evaluate(() => chrome.storage.local.set({ welcomed: true, onboarded: true }));
await pause(1000);
for (const p of ctx.pages()) if (/popup\.html/.test(p.url())) await p.close();
// the notes Margin has saved: { chat: [question, …] }
const saved = () =>
  sw.evaluate(async () => Object.fromEntries(Object.entries(await chrome.storage.local.get(null)).filter(([k, v]) => /^margin:/.test(k) && v && v.notes && v.notes.length).map(([k, v]) => [k, v.notes.map((n) => n.turns.map((t) => `${t.q}${t.a ? "" : " (no answer)"}`).join(" / "))])));

const errors = [];
const open = async (url) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${new URL(url).host}: ${e.message}`));
  await p.goto(url);
  await p.bringToFront();
  const x = p.getByRole("button", { name: /close|continue/i }); // ChatGPT's own words about temporary chats
  if (/temporary/.test(url)) await x.first().click({ timeout: 1500 }).catch(() => {});
  await p.waitForTimeout(400);
  return p;
};
// one question of yours and its answer in the chat on the page
const say = (page, q, lines) =>
  page.evaluate(
    ([q, lines]) => {
      const html = lines.map((l) => `<p>${l}</p>`).join("");
      if (window.addTurn) return addUser(q), void (addTurn().body.innerHTML = html);
      if (window.turn) return void answer(turn(q), html);
      const col = document.getElementById("col");
      const u = Object.assign(document.createElement("div"), { textContent: q });
      u.setAttribute("data-margin-user", "");
      col.append(u, Object.assign(document.createElement("div"), { className: "font-claude-response", innerHTML: html }));
    },
    [q, lines]
  );
// (another chat, or a new one: what's on the page goes)
const clear = (page) => page.evaluate(() => (document.getElementById("col") || document.getElementById("chat-history")).replaceChildren());
const go = (page, to) => page.evaluate((u) => history.pushState(null, "", u), to);
const TIDES = ["The moon pulls on the sea, and the water nearest to it bulges out.", "There is a second bulge on the far side of the earth.", "So most coasts have two high tides a day, a little later each day."];
const BREAD = ["Yeast eats the sugar in the flour and gives off gas.", "Gluten is the net that keeps the gas in.", "That is why the dough has to rest."];
const look = (page) =>
  page.evaluate(() => {
    const r = (document.querySelector("margin-notes") || document.createElement("p").attachShadow({ mode: "open" }).host).shadowRoot; // (not there yet: nothing to see)
    const cards = [...r.querySelectorAll(".card:has(.turns)")].filter((e) => e.checkVisibility());
    const field = r.querySelector(".card:not(:has(.turns)) textarea");
    return { box: field ? field.value : null, notes: cards.map((c) => ({ q: [...c.querySelectorAll(".q")].map((e) => e.innerText.trim()).join(" / "), a: [...c.querySelectorAll(".a")].map((e) => e.innerText.trim()).join(" / "), err: (c.querySelector(".err") || {}).innerText || "" })) };
  });
const until = async (page, test, ms = 9000) => {
  const t0 = Date.now();
  let l = await look(page);
  while (!test(l) && Date.now() - t0 < ms) await pause(60), (l = await look(page));
  return l;
};
const lineIn = (page, words) => page.locator("[data-response-body] p, message-content p, .font-claude-response p", { hasText: words }).last();
const dbl = async (page, words) => {
  await page.bringToFront();
  const b = await lineIn(page, words).boundingBox();
  await page.mouse.move(b.x + 60, b.y + 12, { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.dblclick(b.x + 60, b.y + 12);
  return until(page, (l) => l.box !== null, 1500);
};
const answered = (l, n) => l.notes.length === n && l.notes.every((x) => x.a.length > 10 && !x.err);
const ask = async (page, question, n) => {
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
  return until(page, (l) => answered(l, n), 20000);
};
const list = async (page) => {
  const pill = page.locator("margin-notes").locator(".mb-pill");
  await pill.click();
  await page.waitForTimeout(500);
  const t = await page.locator("margin-notes").locator(".mb-tray").innerText();
  await pill.click();
  return t;
};

// ---------- a temporary chat ----------
{
  const page = await open("https://chatgpt.com/?temporary-chat=true");
  await say(page, "Why are there tides?", TIDES);
  await page.waitForTimeout(900);
  const box = await dbl(page, "second bulge");
  ok(box.box !== null, "a temporary chat on ChatGPT: double-click a line, and the question box is there", box);
  const one = await ask(page, "why two?", 1);
  ok(answered(one, 1), "...the answer comes in the note", one);
  await dbl(page, "two high tides");
  const two = await ask(page, "how much later?", 2);
  ok(answered(two, 2), "...and so does the next one", two);
  await page.waitForTimeout(600);
  ok(!Object.keys(await saved()).length, "it isn't kept, like the chat itself", await saved());
  const says = await list(page);
  ok(/isn't kept/.test(says), "...and the notes list says so", says);
  // "New chat": the page empties, its address stays
  await clear(page);
  await page.waitForTimeout(2600);
  const gone = await look(page);
  ok(!gone.notes.length && !(await page.locator("[data-margin-spacer]").count()), "a new chat starts without them", gone);
  await say(page, "Why does dough rise?", BREAD);
  await page.waitForTimeout(900);
  await dbl(page, "Gluten");
  const fresh = await ask(page, "what net?", 1);
  ok(answered(fresh, 1), "...and has notes of its own", fresh);

  // from there to a chat of yours that has notes
  const HOME = "https://chatgpt.com/c/aaaaaaaa-2222-4333-8444-555555555555";
  const other = await open(HOME);
  await dbl(other, "every cosine coefficient");
  await ask(other, "why odd?", 1);
  for (const t0 = Date.now(); /no answer/.test(JSON.stringify(await saved())) && Date.now() - t0 < 8000; ) await pause(100);
  const before = await saved();
  await other.close();
  await page.bringToFront();
  await go(page, "/c/aaaaaaaa-2222-4333-8444-555555555555");
  await page.waitForTimeout(400); // (the site is loading it)
  await clear(page);
  await page.waitForTimeout(700);
  await say(page, "What is the Fourier series of a square wave?", ["Take the odd square wave.", "Because it is odd, every cosine coefficient vanishes: a_n = 0.", "So only odd n survive."]);
  const there = await until(page, (l) => l.notes.some((n) => /why odd/.test(n.q)), 5000);
  await page.waitForTimeout(4000);
  const later = await look(page);
  ok(there.notes.some((n) => /why odd/.test(n.q)) && later.notes.length === 1 && JSON.stringify(await saved()) === JSON.stringify(before), "you open one of your chats from there: its notes come up, the temporary chat's stay behind", { there, later, saved: await saved(), before });
  await page.close();
}

// ---------- ChatGPT without a login: the chat stays on the start page's address ----------
{
  const page = await open("https://chatgpt.com/");
  await page.evaluate(() => (window.noAddress = true));
  const idle = await dbl(page, "nothing here").catch(() => null);
  ok(!idle || idle.box === null, "(ChatGPT's start page: nothing to ask about yet)");
  await say(page, "Why are there tides?", TIDES);
  await page.waitForTimeout(900);
  const box = await dbl(page, "second bulge");
  ok(box.box !== null, "ChatGPT without a login: a double-click works too", box);
  const one = await ask(page, "why two?", 1);
  ok(answered(one, 1), "...and is answered", one);

  // ---------- …or a new chat, which gets its address a little later ----------
  await dbl(page, "two high tides");
  await page.keyboard.type("how much");
  await page.evaluate(() => history.replaceState(null, "", "/c/WEB:bbbbbbbb-2222-4333-8444-555555555555"));
  await page.waitForTimeout(900);
  await page.evaluate(() => history.replaceState(null, "", "/c/bbbbbbbb-2222-4333-8444-555555555555"));
  await page.waitForTimeout(1500);
  const mid = await look(page);
  ok(mid.box === "how much" && answered(mid, 1), "a new chat gets its address while you type: the box stays, with your words in it, and so does the first note", mid);
  const both = await ask(page, " later?", 2);
  await page.waitForTimeout(3800);
  const kept = await saved();
  ok(answered(both, 2) && JSON.stringify(kept["margin:chatgpt:bbbbbbbb-2222-4333-8444-555555555555"]) === '["why two?","how much later?"]', "...and both notes are kept with the chat", { both, kept });
  await page.reload();
  await say(page, "Why are there tides?", TIDES);
  const back = await until(page, (l) => l.notes.length === 2);
  ok(answered(back, 2), "...so they're there when you open it again", back);
  await page.close();
}

// ---------- a chat that takes a moment to fill in, or waits for its first answer ----------
{
  // (what Margin's round button says from the first moment on: a "?" there means something's wrong)
  const watch = (page, ms) =>
    page.evaluate(async (ms) => {
      const seen = new Set();
      for (const t0 = performance.now(); performance.now() - t0 < ms; await new Promise(requestAnimationFrame)) {
        const b = (document.querySelector("margin-notes") || { shadowRoot: null }).shadowRoot;
        const badge = b && b.querySelector(".mb-badge");
        if (badge && badge.checkVisibility()) seen.add(badge.innerText);
        if (b && b.querySelector(".mb-power")) seen.add("(there)");
      }
      return [...seen].join(" ");
    }, ms);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`loading: ${e.message}`));
  await page.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      const col = document.getElementById("col");
      const chat = [...col.childNodes];
      col.replaceChildren();
      setTimeout(() => col.append(...chat), 1800);
    })
  );
  await page.goto("https://claude.ai/chat/cccccccc-3333-4333-8444-555555555555");
  const loading = await watch(page, 2600);
  await clear(page);
  await page.evaluate(() => {
    const u = Object.assign(document.createElement("div"), { textContent: "Why are there tides?" });
    u.setAttribute("data-margin-user", "");
    document.getElementById("col").append(u);
  });
  const waiting = await watch(page, 2500);
  ok(loading === "(there)" && waiting === "(there)", 'a chat that is still loading, or waits for its first answer: no "?" on Margin\'s button', { loading, waiting });
  await page.close();
}

// ---------- the address comes while an answer is on its way ----------
{
  const page = await open("https://chatgpt.com/");
  await page.evaluate(() => (window.noAddress = true));
  await say(page, "Why are there tides?", TIDES);
  await page.waitForTimeout(900);
  await dbl(page, "second bulge");
  await page.keyboard.type("SLOWLY why two?");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await page.evaluate(() => history.replaceState(null, "", "/c/cccccccc-2222-4333-8444-555555555555"));
  const done = await until(page, (l) => answered(l, 1), 25000);
  await page.waitForTimeout(3500);
  const kept = (await saved())["margin:chatgpt:cccccccc-2222-4333-8444-555555555555"];
  ok(answered(done, 1) && kept && kept[0] === "SLOWLY why two?", "the chat gets its address while an answer is on its way: it arrives, and is kept", { done, kept });
  await page.close();
}

// ---------- Gemini's temporary chats ----------
{
  const page = await open("https://gemini.google.com/app");
  await say(page, "Why are there tides?", TIDES);
  await page.waitForTimeout(900);
  const box = await dbl(page, "second bulge");
  const one = box.box !== null ? await ask(page, "why two?", 1) : box;
  ok(box.box !== null && answered(one, 1), "a temporary chat on Gemini works too", one);
  await page.close();
}

// ---------- Claude's incognito chats ----------
{
  const page = await open("https://claude.ai/new?incognito");
  await say(page, "Why are there tides?", TIDES);
  await page.waitForTimeout(900);
  const box = await dbl(page, "second bulge");
  const one = box.box !== null ? await ask(page, "why two?", 1) : box;
  ok(box.box !== null && answered(one, 1), "an incognito chat on Claude works too", one);
  ok(/far side of the earth/.test(asked.at(-1) || "") && /moon pulls/.test(asked.at(-1) || ""), "...the question takes the chat along", (asked.at(-1) || "").slice(0, 200));
  const n = asked.length;
  await page.locator('margin-notes [data-more="Simpler"]').first().click();
  for (const t0 = Date.now(); asked.length === n && Date.now() - t0 < 5000; ) await pause(50);
  ok(/^Simpler/.test(asked.at(-1)) && /Stay in the language of your last answer/.test(asked.at(-1)), "...and tapping Simpler keeps to the language of the answer", asked.at(-1));
  await page.close();
}

// ---------- a chat someone shared with you ----------
for (const [name, url] of [
  ["ChatGPT", "https://chatgpt.com/share/dddddddd-2222-4333-8444-555555555555"],
  ["Claude", "https://claude.ai/share/dddddddd-2222-4333-8444-555555555555"],
  ["Gemini", "https://gemini.google.com/share/d1d2d3d4d5d6"],
]) {
  const page = await open(url);
  await clear(page);
  await say(page, "Why are there tides?", TIDES);
  await page.waitForTimeout(900);
  const box = await dbl(page, "second bulge");
  const one = box.box !== null ? await ask(page, "why two?", 1) : box;
  await page.waitForTimeout(500);
  await page.reload();
  await clear(page);
  await say(page, "Why are there tides?", TIDES);
  const back = await until(page, (l) => answered(l, 1), 6000);
  ok(box.box !== null && answered(one, 1) && answered(back, 1), `a chat shared from ${name}: ask about its lines, and find your notes there again`, { box, one, back });
  await page.close();
}

ok(!errors.length, "no errors on any of the pages", errors);
await ctx.close();
server.close();
process.exit(process.exitCode || 0);
