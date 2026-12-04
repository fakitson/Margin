// Fast checks of Margin's pure helpers, no browser: src/background.js (fitForUrl,
// siteOf, cleanProject, newer) loaded in a vm with a stand-in `chrome`, and a few
// functions from src/content.js (transcriptMd, claudeKey) cut out of the file by name
// (they live inside the content script's closure).
// Run: node test/unit-pure.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, "..", f), "utf8");
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${extra !== undefined && !cond ? ` (${JSON.stringify(extra).slice(0, 300)})` : ""}`);
  if (!cond) process.exitCode = 1;
};

// ---------- background.js ----------
// any chrome.* call does nothing and resolves to {}
const stub = new Proxy(function () {}, {
  get: (t, k) => (k === "then" ? undefined : stub),
  apply: () => Promise.resolve({}),
});
const bg = vm.createContext({ chrome: stub, console, setTimeout, clearTimeout, fetch: () => Promise.reject(new Error("offline")), URL, URLSearchParams, encodeURIComponent });
vm.runInContext(read("src/background.js"), bg, { filename: "background.js" });
const { fitForUrl, siteOf, cleanProject, newer, isTemporary } = vm.runInContext("({ fitForUrl, siteOf, cleanProject, newer, isTemporary })", bg);

{
  const short = "Why is the sky blue?";
  ok(fitForUrl(short) === short, "fitForUrl: a short question is left alone");
  const msgs = Array.from({ length: 40 }, (_, i) => `## ${i % 2 ? "You" : "Me"}${i === 25 ? "  ← THE ANSWER MY QUESTION IS ABOUT" : ""}\n\n${`message ${i} `.repeat(60)}`);
  const prompt = `Context first.\n<conversation>\n${msgs.join("\n\n")}\n</conversation>\nMy question about that part: why?`;
  const out = fitForUrl(prompt);
  ok(encodeURIComponent(out).length <= 7000, "fitForUrl: a long prompt fits in a URL", encodeURIComponent(out).length);
  ok(out.includes("THE ANSWER MY QUESTION IS ABOUT") && out.includes("message 25"), "fitForUrl: the marked answer is kept");
  ok(out.includes("earlier messages left out") && !out.includes("message 3 "), "fitForUrl: other messages are dropped, and it says so");
  ok(out.endsWith("My question about that part: why?"), "fitForUrl: the question itself survives");
  const huge = fitForUrl("x".repeat(50000), 1000);
  ok(encodeURIComponent(huge).length <= 1000 && huge.length > 200, "fitForUrl: a prompt with no conversation block is cut to fit");
  const uni = fitForUrl("∫∑√ ".repeat(3000));
  ok(encodeURIComponent(uni).length <= 7000, "fitForUrl: counts encoded length (non-ASCII text)");
  ok(fitForUrl(undefined) === "", "fitForUrl: nothing in, nothing out");
}
ok(siteOf({ url: "https://chatgpt.com/c/1" }) === "chatgpt" && siteOf({ url: "https://gemini.google.com/app" }) === "gemini" && siteOf({ url: "https://claude.ai/chat/x" }) === "claude", "siteOf: tells the three sites apart");
ok(siteOf({ url: "https://chatgpt.com.evil.example/" }) === "claude", "siteOf: a look-alike host is not chatgpt.com");
ok(cleanProject("chatgpt", "g-p-abc123") === "g-p-abc123" && cleanProject("chatgpt", "g-p-../../x") === null, "cleanProject: only well-formed ChatGPT project ids");
ok(cleanProject("claude", "0123abcd-ef") === "0123abcd-ef" && cleanProject("claude", "<script>") === null && cleanProject("gemini", "g-p-abc") === null, "cleanProject: Claude ids; Gemini has none");
ok(newer("v0.17.0", "0.16.9") && !newer("0.16.0", "v0.16.0") && newer("1.0", "0.99.99") && !newer("0.9.9", "0.10.0"), "newer: compares versions number by number");
ok(isTemporary("https://chatgpt.com/?temporary-chat=true") && !isTemporary("https://chatgpt.com/"), "isTemporary");

// ---------- content.js ----------
const content = read("src/content.js");
// the source of `function name(...) { ... }`, by matching braces (strings in these
// functions don't contain unbalanced braces)
function cut(name) {
  const start = content.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`no function ${name} in content.js`);
  let i = content.indexOf("{", start);
  for (let depth = 0; i < content.length; i++) {
    if (content[i] === "{") depth++;
    else if (content[i] === "}" && --depth === 0) return content.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}
const MARK_SRC = (content.match(/const MARK = ("[^"]*");/) || [])[1];
const MARK = MARK_SRC && JSON.parse(MARK_SRC);
ok(!!MARK, "content.js still has its answer MARK");
const cs = vm.createContext({ URLSearchParams });
vm.runInContext(`const MARK = ${MARK_SRC};\nconst norm = (s) => (s || "").replace(/\\s+/g, " ").trim();\nconst trimTo = (t, n) => (t.length > n ? \`\${t.slice(0, n)}…\` : t);\n${cut("quoteAt")}\n${cut("transcriptMd")}\n${cut("claudeKey")}\n${cut("mcOf")}\n${cut("quizShown")}`, cs);
const { transcriptMd, claudeKey, mcOf, quoteAt, quizShown } = vm.runInContext("({ transcriptMd, claudeKey, mcOf, quoteAt, quizShown })", cs);

{
  const msgs = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `text of message ${i} `.repeat(40) }));
  const all = transcriptMd(msgs.slice(0, 4), 1, 1e6);
  ok(all.startsWith("## Me\n\n") && all.includes(`## You${MARK}`) && all.split("## ").length === 5, "transcriptMd: everything, in order, with the answer marked, when it fits");
  const cap = 5000;
  const t = transcriptMd(msgs, 21, cap);
  ok(t.length <= cap + 200, "transcriptMd: a long chat is cut to about the cap", t.length);
  ok(t.includes(MARK) && t.includes("text of message 21"), "transcriptMd: the marked answer is always kept");
  ok(t.includes("text of message 0"), "transcriptMd: the start of the chat is kept");
  ok(t.includes("text of message 20") && t.includes("text of message 22"), "transcriptMd: and the messages right around the marked one");
  ok(/\[… \d+ messages left out/.test(t) && !t.includes("text of message 10 ".repeat(40)), "transcriptMd: what's left out is said, not silently dropped");
  ok(/- Me: text of message \d+ /.test(t) && /- You: text of message \d+ /.test(t), "transcriptMd: ...and outlined in a line each (what you asked, how each answer began)", t.slice(-700));
  const order = [...t.matchAll(/text of message (\d+)/g)].map((m) => +m[1]).filter((n, i, a) => a.indexOf(n) === i);
  ok(order.every((n, i) => i === 0 || n > order[i - 1]), "transcriptMd: kept messages stay in order", order);
  // a huge answer, your line near its end: its start and the part around your line are kept
  const long = `Intro line.\n${"filler words here. ".repeat(1500)}\nTHE LINE YOU ASKED ABOUT is here.\n${"more after. ".repeat(50)}`;
  const kept = transcriptMd([{ role: "user", text: "q" }, { role: "assistant", text: long }], 1, 8000, "THE LINE YOU ASKED ABOUT is here.");
  ok(kept.includes("Intro line.") && kept.includes("THE LINE YOU ASKED ABOUT") && kept.length <= 8200, "transcriptMd: a huge answer keeps its start and the part around your line", kept.length);
  const big = transcriptMd([{ role: "assistant", text: "y".repeat(20000) }], 0, 4000);
  ok(big.length <= 4000 && big.includes("[…]"), "transcriptMd: one huge answer is cut too", big.length);
  const files = transcriptMd([{ role: "user", text: "see file", files: [{ name: "hw.pdf", text: "Problem 3" }] }], -1, 1e6);
  ok(files.includes("[file I attached: hw.pdf]\nProblem 3"), "transcriptMd: attached files go along");
}
{
  const k = (u) => claudeKey(new URL(u));
  ok(k("https://claude.ai/chat/11111111-2222-4333-8444-555555555555") === "11111111-2222-4333-8444-555555555555", "claudeKey: classic chat");
  ok(k("https://claude.ai/code/session_ABCdef123456") === "session_ABCdef123456", "claudeKey: Claude Code session");
  ok(k("https://claude.ai/code/project/chan1?thread=t42") === "project_chan1_t42", "claudeKey: a thread of a newer Project");
  ok(k("https://claude.ai/code/projects/browse") === null, "claudeKey: the projects list is not a project");
  ok(k("https://claude.ai/new") === null && k("https://claude.ai/settings") === null, "claudeKey: pages that aren't chats");
  ok(!/[^A-Za-z0-9_-]/.test(k("https://claude.ai/code/project/a%22b<c>?thread=x'y") || ""), "claudeKey: odd characters never get into the key");
}
{
  const q = "If the beam were **half** as long, what happens to the tip deflection?\n\nA) It halves\nB) It drops to an eighth\nC) It stays the same\nD) It doubles\n\nAnswer: B\nWhy: Deflection goes with $L^3$, so half the length gives $1/8$.";
  const mc = mcOf(q);
  ok(mc && mc.opts.length === 4 && mc.key === "B" && /half/.test(mc.stem) && !/Answer/.test(mc.stem) && /L\^3/.test(mc.why), "mcOf: a question, four options, the answer and why", mc);
  const bold = mcOf("Which is right?\n- **A)** one\n- **B)** two\n- **C)** three\n**Answer:** C\n**Why:** because.");
  ok(bold && bold.key === "C" && bold.opts[2].text === "three" && bold.why === "because.", "mcOf: bold letters and bullets", bold);
  ok(mcOf("What would happen if the load doubled?") === null, "mcOf: a plain question isn't multiple choice");
  ok(mcOf("Q?\nA) x\nB) y\nAnswer: E") === null, "mcOf: an answer that isn't one of the options doesn't count");
}
{
  const md = "Intro.\n\nThe **key step** is that the  *boundary* terms vanish, so $C_1 = 0$.";
  ok(quoteAt(md, "The key step is that the boundary terms vanish") === md.indexOf("The **key"), "quoteAt: finds your line in the site's Markdown (bold, italics, spacing)");
  ok(quoteAt(md, "something that isn't there at all") === -1, "quoteAt: and says so when it isn't there");
  const long = `Intro.\n${"filler words here. ".repeat(1500)}\nThe **line you asked** about is here.\n${"more after. ".repeat(50)}`;
  const kept = transcriptMd([{ role: "user", text: "q" }, { role: "assistant", text: long }], 1, 8000, "The line you asked about is here.");
  ok(kept.includes("line you asked"), "transcriptMd: a huge answer keeps the part around your line, even when it's bold in the Markdown");
  const msgs = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `message ${i} `.repeat(30) }));
  for (const cap of [3000, 6000, 12000]) {
    const t = transcriptMd(msgs, 31, cap);
    ok(t.length <= cap, `transcriptMd: never longer than the cap (${t.length} of ${cap})`);
  }
}
{
  const full = "Which is right?\nA) one\nB) two\nAnswer: B\nWhy: because.";
  // every moment of it arriving, letter by letter: the answer and why never show
  let leaked = "";
  for (let n = 1; n <= full.length; n++) {
    const shown = quizShown(full.slice(0, n), n < full.length);
    if (/\bAns|\bWhy|: B/.test(shown)) leaked = shown;
  }
  ok(!leaked && quizShown(full, false) === "Which is right?\nA) one\nB) two", "quizShown: while a question streams in, its answer and why never show", leaked);
}
