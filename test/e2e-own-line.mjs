// A note in a long chat stands beside its own line, or nowhere: also when the code next to that line is drawn
// otherwise (ChatGPT holds only a part of long code), and when the site is slow to hand over its copy of the chat.
// Run: node test/e2e-own-line.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(import.meta.url)("playwright");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const ok = (c, m, x) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${c || x === undefined ? "" : `  (${JSON.stringify(x)})`}`);
  if (!c) failed = true;
};

// A long chat on the stand-in page, which holds only the messages near the screen
async function open({ home, chat, notes, init = "", copyAfter, asked = () => {} }) {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-own-")), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 860 },
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  await ctx.route(/^https:\/\/(claude\.ai|chatgpt\.com)\//, async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.startsWith("/__mock/")) return route.fulfill({ path: path.join(ROOT, "vendor/katex", path.basename(p)) });
    if (p === "/api/organizations") return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
    if (/\/chat_conversations\/[\w-]+$/.test(p) && copyAfter != null) {
      await pause(copyAfter);
      const said = chat.flatMap(({ q, a }, i) => [[`t${i}-u`, "human", q], [`t${i}-a`, "assistant", a]]);
      const chat_messages = said.map(([uuid, sender, text], i) => ({ uuid, index: i, sender, parent_message_uuid: i ? said[i - 1][0] : "00000000-0000-4000-8000-000000000000", content: [{ type: "text", text }] }));
      return route.fulfill({ json: { uuid: "c", name: "", current_leaf_message_uuid: said.at(-1)[0], chat_messages } }).catch(() => {});
    }
    if (p.endsWith("/completion")) asked();
    if (p.endsWith("/chat_conversations")) return route.fulfill({ json: route.request().method() === "POST" ? { uuid: "side-1" } : [] });
    if (/^\/(api|backend-api)\//.test(p)) return route.fulfill({ json: {} });
    const page = /^\/(chat|c)\/[\w-]{8,}/.test(p) ? "mock-live.html" : home.includes("claude") ? "mock-claude.html" : "mock-chatgpt.html";
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(ROOT, "test", page), "utf8") });
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const site = home.includes("claude") ? "claude" : "chatgpt";
  await sw.evaluate(([k, notes]) => chrome.storage.local.set({ welcomed: true, onboarded: true, helperExplained: true, dblUses: 9, ...(notes ? { [k]: { sideConvId: null, notes, chatTitle: "x", updated: Date.now() - 1e6 } } : {}) }), [`margin:${site}:${home.split("/").pop()}`, notes]);
  await pause(600);
  const page = await ctx.newPage();
  await page.addInitScript(`window.__live = ${JSON.stringify({ chat })};${init}`);
  const load = async () => {
    await page.goto(home);
    await page.waitForFunction(() => window.live && live.ready, null, { timeout: 40000 });
  };
  await load();
  // where the line with these words is, and the note with that question (null: it isn't shown)
  const see = (i, words, q) =>
    page.evaluate(
      ({ i, words, q }) => {
        const e = [...live.answer(i).querySelectorAll("p")].find((e) => e.textContent.includes(words)).getBoundingClientRect();
        const c = [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card[data-id]")].find((c) => c.textContent.includes(q));
        return { x: e.left, line: Math.round(e.top), note: c && c.style.display !== "none" ? Math.round(c.getBoundingClientRect().top) : null };
      },
      { i, words, q }
    );
  const until = async (look, good, ms) => {
    for (const t0 = Date.now(); ; await pause(100)) {
      const v = await look();
      if (good(v) || Date.now() - t0 > ms) return v;
    }
  };
  return { ctx, page, load, see, until };
}

{
  const code = (i) => Array.from({ length: 60 }, (_, k) => `step_${i}_${k} = load * ${k} + wall`).join("\n");
  const chat = Array.from({ length: 30 }, (_, i) => ({
    q: `Question number ${i} about the beam, please?`,
    a: i % 2 ? `Here's the script for number ${i} you wanted:\n\n\`\`\`python\n${code(i)}\n\`\`\`\n\nIt ends with the wall of ${i}.` : `The beam of part ${i} bends a little more at every step from the wall to its end.\n\nAnd so on for ${i}.`,
  }));
  // (how much of the code is drawn)
  const init = `new MutationObserver(() => {
    for (const c of document.querySelectorAll(".cm-content, pre code")) {
      const l = [...c.querySelectorAll(".cm-line")];
      if (!c.__cut && l.length > 45) (c.__cut = 1), l.slice(+sessionStorage.__part || 30).forEach((e) => e.remove());
    }
  }).observe(document, { childList: true, subtree: true });`;
  const T = await open({ home: "https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890", chat, init });
  const go = () => T.page.evaluate(() => live.go(25, "Here's the script"));
  await pause(700);
  await go();
  await pause(300);
  const at = await T.see(25, "Here's the script", "why this?");
  await T.page.mouse.move(at.x + 34, at.line + 12, { steps: 2 });
  await T.page.mouse.dblclick(at.x + 40, at.line + 12);
  await pause(400);
  await T.page.keyboard.type("why this?");
  await T.page.keyboard.press("Enter");
  await pause(2500);
  for (const [part, what] of [[30, "opened again, the note is beside its line"], [45, "...also with more of the code below it drawn"]]) {
    await T.page.evaluate((n) => (sessionStorage.__part = n), part);
    await T.load();
    await pause(700);
    await go();
    const s = await T.until(() => T.see(25, "Here's the script", "why this?"), (s) => s.note != null, 6000);
    ok(s.note != null && Math.abs(s.note - s.line) < 60, `a line just above long code: ${what}`, s);
  }
  await T.ctx.close();
}
{
  // an older note, whose line a later answer says too; its own answer isn't in the page
  const LINE = "So the slope at the wall is zero.";
  const chat = Array.from({ length: 30 }, (_, i) => ({ q: `Question number ${i}?`, a: `Part ${i} of the beam bends a little.\n\n${i === 3 || i === 29 ? `${LINE}\n\n` : ""}And so on for ${i}, ${"with a few more words ".repeat(20)}.` }));
  const notes = [{ id: "n1", msgIndex: 3, lineText: LINE, quote: LINE, turns: [{ q: "why zero?", a: "Because the wall holds it." }], title: "Zero", state: "open", mode: "dock", createdAt: Date.now() - 1e6 }];
  const T = await open({ home: "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", chat, notes, copyAfter: 5500 });
  await pause(7000);
  const s = await T.until(() => T.see(29, LINE, "why zero?"), (s) => s.note == null, 3000);
  ok(s.note == null, "Claude slow to hand over the chat: an older note doesn't stay beside another answer that says the same", s);
  await T.ctx.close();
}
{
  // you left while an answer was on its way, and its line is far up: it's asked for as soon as the chat is there
  const chat = Array.from({ length: 30 }, (_, i) => ({ q: `Question number ${i}?`, a: `Part ${i} of the beam bends a little.\n\nAnd so on for ${i}, ${"with a few more words ".repeat(20)}.` }));
  const line = "Part 3 of the beam bends a little.";
  const notes = [{ id: "n1", msgIndex: 3, lineText: line, quote: line, turns: [{ q: "why?", a: "" }], unfinished: Date.now(), title: "", state: "open", mode: "dock", createdAt: Date.now() }];
  let at = 0;
  const T = await open({ home: "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", chat, notes, copyAfter: 0, asked: () => (at = at || Date.now()) });
  const t0 = Date.now();
  await T.until(() => at, Boolean, 12000);
  ok(at && at - t0 < 5000, "back in a long chat, an answer that was on its way comes at once, also for a line far up", at ? `${at - t0} ms` : "never asked");
  await T.ctx.close();
}
process.exit(failed ? 1 : 0);
