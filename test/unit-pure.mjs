// Fast checks of Margin's pure helpers, no browser: src/background.js (siteOf,
// cleanProject, newer) loaded in a vm with a stand-in `chrome`, and a few functions
// that live inside a script's closure (claudeKey, sentenceEnds…) cut out of the file by name.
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
vm.runInContext(read("src/study.js"), bg, { filename: "study.js" }); // (background.js loads it with importScripts)
vm.runInContext(read("src/background.js"), bg, { filename: "background.js" });
const { siteOf, cleanProject, newer, isTemporary } = vm.runInContext("({ siteOf, cleanProject, newer, isTemporary })", bg);
// (no ?q= link any more: ChatGPT only fills the chat box from one when you're logged in)
ok(vm.runInContext("typeof fitForUrl", bg) === "undefined", "background: the ?q= link fallback is gone");

ok(siteOf({ url: "https://chatgpt.com/c/1" }) === "chatgpt" && siteOf({ url: "https://gemini.google.com/app" }) === "gemini" && siteOf({ url: "https://claude.ai/chat/x" }) === "claude", "siteOf: tells the three sites apart");
ok(siteOf({ url: "https://chatgpt.com.evil.example/" }) === "claude", "siteOf: a look-alike host is not chatgpt.com");
ok(cleanProject("chatgpt", "g-p-abc123") === "g-p-abc123" && cleanProject("chatgpt", "g-p-../../x") === null, "cleanProject: only well-formed ChatGPT project ids");
ok(cleanProject("claude", "0123abcd-ef") === "0123abcd-ef" && cleanProject("claude", "<script>") === null && cleanProject("gemini", "g-p-abc") === null, "cleanProject: Claude ids; Gemini has none");
ok(newer("v0.17.0", "0.16.9") && !newer("0.16.0", "v0.16.0") && newer("1.0", "0.99.99") && !newer("0.9.9", "0.10.0"), "newer: compares versions number by number");
ok(isTemporary("https://chatgpt.com/?temporary-chat=true") && !isTemporary("https://chatgpt.com/"), "isTemporary");

// ---------- the website ----------
// GitHub serves it under the project's exact name: with a small m the address is a 404
{
  const files = ["README.md", "CONTRIBUTING.md", "docs/index.html", "docs/share.html", ...fs.readdirSync(path.join(here, "../src")).map((f) => `src/${f}`)];
  const links = files.flatMap((f) => [...read(f).matchAll(/https?:\/\/fakitson\.github\.io\/[^\s"')<`]*/g)].map((m) => `${f}: ${m[0]}`));
  ok(links.length > 4 && links.every((l) => /github\.io\/Margin\/(?:$|(?:social\.png|share\.html)$)/.test(l)), "website: every link to it is spelled as GitHub has it", links);
  const page = read("docs/index.html");
  const needs = [...page.matchAll(/(?:src|href|poster)="(?!https?:|#|data:|mailto:)([^"]+)"|github\.io\/Margin\/([\w.-]+)"/g)].map((m) => m[1] || m[2]);
  ok(needs.length > 2 && needs.every((f) => fs.existsSync(path.join(here, "../docs", f))), "website: everything its page shows is in docs/", needs);
}

// ---------- the parts of a chat's notes ----------
// the source of `function name(...) { ... }`, by matching braces (strings in these
// functions don't contain unbalanced braces)
function cut(name, src) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`no function ${name}`);
  let i = src.indexOf("{", start);
  for (let depth = 0; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}
const cs = vm.createContext({ URLSearchParams });
vm.runInContext(`${read("src/md.js")}\n${read("src/words.js")}\nconst { dir, wordsIn, bare, composing, codeIn, asCode } = MarginMd;`, cs);
vm.runInContext(`var otherNotes = [];\n${cut("claudeKey", read("src/site.js"))}\nvar window = globalThis;\n${read("src/quiz.js")}\nconst { quizStep, subjectStep, mcOf, quizShown } = MarginQuiz.create({ others: () => otherNotes, mathRule: "" });`, cs);
const { claudeKey, mcOf, quizShown } = vm.runInContext("({ claudeKey, mcOf, quizShown })", cs);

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
  const full = "Which is right?\nA) one\nB) two\nAnswer: B\nWhy: because.";
  // every moment of it arriving, letter by letter: the answer and why never show
  let leaked = "";
  for (let n = 1; n <= full.length; n++) {
    const shown = quizShown(full.slice(0, n), n < full.length);
    if (/\bAns|\bWhy|: B/.test(shown)) leaked = shown;
  }
  ok(!leaked && quizShown(full, false) === "Which is right?\nA) one\nB) two", "quizShown: while a question streams in, its answer and why never show", leaked);
}
{
  // Test me as real AIs write it (Claude, ChatGPT, Gemini), not only the asked format. Each:
  // the text, which option is right and how many options there are. "zq" marks the why, so
  // it can be looked for where it must never show.
  const Q = "Which is right?";
  const cases = [
    ["the asked format", `${Q}\nA) one\nB) two\nC) three\nD) four\nAnswer: B\nWhy: zq.`, "B", 4],
    ['"A." options', `${Q}\nA. one\nB. two\nC. three\nAnswer: C\nWhy: zq.`, "C", 3],
    ['"(A)" options', `${Q}\n(A) one\n(B) two\n(C) three\nAnswer: A\nWhy: zq.`, "A", 3],
    ['"A:" options', `${Q}\nA: one\nB: two\nC: three\nAnswer: C\nWhy: zq.`, "C", 3],
    ['"**A)**" bulleted options', `${Q}\n- **A)** one\n- **B)** two\n- **C)** three\n**Answer:** B\n**Why:** zq.`, "B", 3],
    ['"**A. one**" options in bold', `${Q}\n**A. one**\n**B. two**\n**C. three**\nAnswer: B\nWhy: zq.`, "B", 3],
    ['"* A)" star bullets and blank lines between', `${Q}\n\n* A) one\n\n* B) two\n\n* C) three\n\nAnswer: C\n\nWhy: zq.`, "C", 3],
    ["lowercase letters", `${Q}\na) one\nb) two\nc) three\nAnswer: b\nWhy: zq.`, "B", 3],
    ["options all on one line", `${Q}\nA) one  B) two  C) three  D) four\nAnswer: D\nWhy: zq.`, "D", 4],
    ["options on the question's line", `${Q} A) one B) two C) three\nAnswer: A\nWhy: zq.`, "A", 3],
    ['"Correct answer: B"', `${Q}\nA) one\nB) two\nC) three\nCorrect answer: B\nWhy: zq.`, "B", 3],
    ['"**Answer: B**"', `${Q}\nA) one\nB) two\nC) three\n**Answer: B**\n**Why:** zq.`, "B", 3],
    ['"**Correct Answer:** **C**"', `${Q}\nA) one\nB) two\nC) three\n**Correct Answer:** **C**\nWhy: zq.`, "C", 3],
    ['"Answer: (B)"', `${Q}\nA) one\nB) two\nC) three\nAnswer: (B)\nWhy: zq.`, "B", 3],
    ['"Answer: B) two" with the option\'s words', `${Q}\nA) one\nB) two\nC) three\nAnswer: B) two\nWhy: zq.`, "B", 3],
    ['"The answer is B."', `${Q}\nA) one\nB) two\nC) three\nThe answer is B.\nWhy: zq.`, "B", 3],
    ['"The correct answer is **B) two**."', `${Q}\nA) one\nB) two\nC) three\nThe correct answer is **B) two**.\nExplanation: zq.`, "B", 3],
    ['"Explanation:" for why', `${Q}\nA) one\nB) two\nC) three\nAnswer: A\nExplanation: zq.`, "A", 3],
    ['"Answer: Option C"', `${Q}\nA) one\nB) two\nC) three\nAnswer: Option C\nWhy: zq.`, "C", 3],
    ['"Correct option - B"', `${Q}\nA) one\nB) two\nC) three\nCorrect option - B\nWhy: zq.`, "B", 3],
    ["the letter on the line after Answer:", `${Q}\nA) one\nB) two\nC) three\n**Answer:**\nB\n**Why:** zq.`, "B", 3],
    ["the answer in words", `${Q}\nA) one\nB) two\nC) three\nAnswer: three\nWhy: zq.`, "C", 3],
    ['"Answer: All of the above" is the option, not the letter A', `${Q}\nA) one\nB) two\nC) three\nD) All of the above\nAnswer: All of the above\nWhy: zq.`, "D", 4],
    ["the answer before the options", `${Q}\nAnswer: C\nA) one\nB) two\nC) three\nWhy: zq.`, "C", 3],
    ["the answer on the last option's line", `${Q}\nA) one\nB) two\nC) three   **Answer: B**\nWhy: zq.`, "B", 3],
    ["five options", `${Q}\nA) one\nB) two\nC) three\nD) four\nE) five\nAnswer: E\nWhy: zq.`, "E", 5],
    ["trailing Note title and Importance lines", `${Q}\nA) one\nB) two\nC) three\nAnswer: B\nWhy: zq.\n\nImportance: key\nNote title: Ones and twos`, "B", 3],
    ["a heading and a bold Question: label", `### Quick check\n\n**Question:** ${Q}\n\nA) one\nB) two\nC) three\n\nAnswer: B\nWhy: zq.`, "B", 3],
    ["a preamble", `Here's a question to test your understanding:\n\n${Q}\nA) one\nB) two\nC) three\nAnswer: B\nWhy: zq.`, "B", 3],
    ['the why as a "Because…" line', `${Q}\nA) one\nB) two\nC) three\nAnswer: B\nBecause zq.`, "B", 3],
    ["the why on the answer line", `${Q}\nA) one\nB) two\nC) three\nAnswer: B — zq.`, "B", 3],
    ["the why after the option's words on the answer line", `${Q}\nA) one\nB) two\nC) three\nAnswer: B) two, because zq.`, "B", 3],
    ["the why over two lines", `${Q}\nA) one\nB) two\nC) three\nAnswer: B\nWhy: it is\nzq.`, "B", 3],
    ["a quoted block", `> ${Q}\n> A) one\n> B) two\n> C) three\n> Answer: B\n> Why: zq.`, "B", 3],
    ["✅ in front of the answer", `${Q}\nA) one\nB) two\nC) three\n✅ Answer: C\n💡 Why: zq.`, "C", 3],
  ];
  for (const [name, text, key, n] of cases) {
    const mc = mcOf(text);
    ok(mc && mc.key === key && mc.opts.length === n && mc.opts.every((o, i) => o.k === "ABCDE"[i]), `mcOf: ${name}`, mc);
    if (!mc) continue;
    ok(mc.stem.replace(/^> /, "") === Q, `mcOf: ${name}: the question is just the question`, mc.stem);
    ok(["one", "two", "three", "four", "five"].slice(0, n - (/All of/.test(text) ? 1 : 0)).every((w, i) => mc.opts[i].text === w), `mcOf: ${name}: the options' words, nothing more`, mc.opts);
    ok(/zq\.$/i.test(mc.why) && !/answer|note title|importance|\*|✅|💡/i.test(mc.why), `mcOf: ${name}: the why, and only the why`, mc.why);
    const shown = quizShown(text, false);
    ok(!/zq|answer:|correct answer|answer is|why:|explanation/i.test(shown) && shown.includes("one") && shown.includes("three"), `quizShown: ${name}: the question and options, not the answer`, shown);
    // every moment of it arriving, letter by letter: never the answer or the why, and never a
    // line that isn't part of the finished question
    const all = shown.replace(/\s+/g, "");
    let leaked = "";
    for (let i = 1; i < text.length && !leaked; i++) {
      const s = quizShown(text.slice(0, i), true);
      if (/zq|answer|correct|explan|because|why/i.test(s) || s.split("\n").some((l) => !all.includes(l.replace(/\s+/g, "")))) leaked = s;
    }
    ok(!leaked, `quizShown: ${name}: nothing given away while it streams`, leaked);
  }
  // what's in an option stays as the AI wrote it: math, numbers, bold
  const tex = mcOf("Which is the derivative of $x^2$?\nA) $x^2$\nB) \\(2x\\)\nC) $\\frac{1}{x}$\nD) 2\nAnswer: B\nWhy: The power rule.");
  ok(tex && tex.key === "B" && tex.opts[0].text === "$x^2$" && tex.opts[1].text === "\\(2x\\)" && tex.opts[2].text === "$\\frac{1}{x}$" && tex.opts[3].text === "2" && /\$x\^2\$/.test(tex.stem), "mcOf: LaTeX and numbers in options", tex);
  const nums = mcOf("How fast?\nA) 3.5 m/s\nB) 7 m/s\nC) 14 m/s\nAnswer: B\nWhy: Twice the drop time.");
  ok(nums && nums.key === "B" && nums.opts[0].text === "3.5 m/s", "mcOf: options that start with a number", nums);
  const boldText = mcOf(`${Q}\nA) **one**\nB) *two*\nAnswer: A`);
  ok(boldText && boldText.opts[0].text === "**one**" && boldText.opts[1].text === "*two*", "mcOf: bold inside an option stays bold", boldText);
  // a question that itself starts "A." is not an option, unless a B follows
  const smith = mcOf("A. Smith said markets clear on their own.\nWhat did he mean?\nA) Prices adjust\nB) Governments set prices\nC) Nothing changes\nAnswer: A\nWhy: Prices move until supply meets demand.");
  ok(smith && smith.key === "A" && smith.opts.length === 3 && smith.opts[0].text === "Prices adjust" && /^A\. Smith said/.test(smith.stem) && /What did he mean/.test(smith.stem), 'mcOf: a question starting "A. Smith said…" keeps it', smith);
  const smith2 = mcOf("A. Smith said markets clear on their own. What did he mean?\n\nA) Prices adjust\nB) Governments set prices\nAnswer: B");
  ok(smith2 && smith2.key === "B" && smith2.opts[0].text === "Prices adjust" && /Smith/.test(smith2.stem), "mcOf: ...also right before the options", smith2);
  ok(quizShown("A. Smith said markets clear.\nWhat did he mean?", false) === "A. Smith said markets clear.\nWhat did he mean?", 'quizShown: a question starting "A." shows whole');
  ok(mcOf("Consider plan a. and plan b. Which one wins?") === null, "mcOf: a. and b. in a sentence aren't options");
  const both = mcOf("Which one?\nA) Both (A) and (B)\nB) Neither\nAnswer: B");
  ok(both && both.opts.length === 2 && both.opts[0].text === "Both (A) and (B)", "mcOf: an option that names other options isn't split", both);
  // an option's second line
  const wrap = mcOf(`${Q}\nA) one that goes on\n   onto a second line\nB) two\nAnswer: A`);
  ok(wrap && wrap.opts[0].text === "one that goes on onto a second line" && wrap.opts.length === 2, "mcOf: an option's indented second line is part of it", wrap);
  // the right answer marked on the option itself, with no Answer: line
  const marked = mcOf(`${Q}\nA) one\nB) two ✅\nC) three`);
  ok(marked && marked.key === "B" && marked.opts[1].text === "two", "mcOf: an option marked ✅ is the answer", marked);
  ok(!/✅/.test(quizShown(`${Q}\nA) one\nB) two ✅\nC) three`, false)), "quizShown: ...and the mark doesn't show");
  // the styles of the three AIs, whole
  const chatgpt = mcOf("**Question:** If you double the sample size, what happens to the standard error?\n\nA) It halves  \nB) It drops by a factor of \\( \\sqrt{2} \\)  \nC) It doubles  \nD) It stays the same  \n\n**Correct Answer:** B) It drops by a factor of \\( \\sqrt{2} \\)\n\n**Explanation:** The standard error is \\( \\sigma/\\sqrt{n} \\), so doubling \\( n \\) divides it by \\( \\sqrt{2} \\), not 2.");
  ok(chatgpt && chatgpt.key === "B" && chatgpt.opts.length === 4 && chatgpt.opts[1].text === "It drops by a factor of \\( \\sqrt{2} \\)" && /^If you double/.test(chatgpt.stem) && /^The standard error/.test(chatgpt.why), "mcOf: the way ChatGPT writes it", chatgpt);
  const gemini = mcOf("Here's a question to check your understanding:\n\n**If a beam is twice as long, how does its tip deflection change?**\n\n* **A.** It doubles\n* **B.** It goes up four times\n* **C.** It goes up eight times\n* **D.** It stays the same\n\n**Correct Answer: C**\n\n**Why:** Deflection grows with $L^3$, and $2^3 = 8$; B is what you'd get if it grew with $L^2$.");
  ok(gemini && gemini.key === "C" && gemini.opts.length === 4 && gemini.opts[3].text === "It stays the same" && gemini.stem === "**If a beam is twice as long, how does its tip deflection change?**" && /^Deflection grows/.test(gemini.why), "mcOf: the way Gemini writes it", gemini);
  const claude = mcOf("Suppose the load doubles on the same beam. What happens to the tip deflection?\n\nA) It doubles\nB) It goes up four times\nC) It stays the same\nD) It halves\n\nAnswer: A\nWhy: Deflection is linear in the load; four times is the mistake of squaring it.");
  ok(claude && claude.key === "A" && claude.opts.length === 4 && /^Deflection is linear/.test(claude.why), "mcOf: the way Claude writes it", claude);
  // not multiple choice
  const open = "Answer in one sentence: why does the beam sag more in the middle?";
  ok(mcOf(open) === null && quizShown(open, false) === open, 'mcOf: an open question that says "Answer in…" isn\'t one, and shows whole');
  ok(mcOf(`${Q}\nA) one\nB) two\nAnswer: a bigger force`) === null, 'mcOf: "Answer: a bigger force" isn\'t the letter a');
  ok(mcOf(`${Q}\nA) one\nAnswer: A`) === null, "mcOf: one option isn't a choice");
  ok(mcOf(`${Q}\nA) one\nB) two\nC) three`) === null, "mcOf: no answer, no multiple choice (the AI checks what you type)");
  ok(mcOf("") === null && mcOf(undefined) === null, "mcOf: nothing");
  // a line still arriving that could become the answer is held back, wherever it is
  for (const part of ["Ans", "**Answ", "Correct ans", "**Correct Answer", "The answer i", "The correct answer is **", "Explan", "**Why", "✅ Ans", "- Answer", "**"]) {
    ok(quizShown(`${Q}\n${part}`, true) === Q, `quizShown: holds back "${part}" while it streams`, quizShown(`${Q}\n${part}`, true));
    ok(quizShown(`${Q}\nA) one\nB) two\n${part}`, true) === `${Q}\nA) one\nB) two`, `quizShown: ...and "${part}" after the options`);
  }
  ok(quizShown(`${Q}\nA) one\nB) two\nThat's the`, true) === `${Q}\nA) one\nB) two`, "quizShown: whatever follows the options is held back");
  ok(quizShown(`${Q}\nAnswer: C\nA) one\nB) two\nC) three\nWhy: zq.`, false) === `${Q}\nA) one\nB) two\nC) three`, "quizShown: the answer before the options: the options still show");
  ok(quizShown(`${Q}\nA) one\nB) two\nAnswer: B\nWhy: A) is wrong, zq.\nB) is right`, false) === `${Q}\nA) one\nB) two`, "quizShown: options named again in the why don't show");
  ok(quizShown(`${Q}\nA) one  B) two  C) three`, false) === `${Q}\nA) one  \nB) two  \nC) three`, "quizShown: options on one line show one per line");
}

// Test me's difficulty: right → a step harder; wrong once → same level; wrong twice → a step easier
{
  const step = (oks, nudge) => vm.runInContext(`quizStep({ tests: ${JSON.stringify(oks.map((ok) => ({ ok })))} }, ${nudge || 0})`, cs);
  ok(step([]) === 0, "quizStep: a first question is at course level");
  ok(step([true]) === 1 && step([true, true]) === 2 && step([true, true, true, true, true]) === 3, "quizStep: each right answer a step harder, up to exam-hard");
  ok(step([false]) === 0, "quizStep: one wrong answer: the same level again");
  ok(step([false, false]) === -1 && step([false, false, false, false]) === -2, "quizStep: two wrong in a row: a step easier (and again after two more)");
  ok(step([true, true, false]) === 2 && step([true, true, false, false]) === 1, "quizStep: after climbing, one slip keeps the level, two bring it down a step");
  ok(step([true], 1) === 2 && step([], -1) === -1 && step([true, true, true], 1) === 3, "quizStep: \"a harder one\" / \"an easier one\" moves it a step, within the range");
}

// The Topic line rides along with the first answer (like Subject): taken off, never shown
{
  const split = (t, ...how) => vm.runInContext(`MarginWords.splitTitle(${[t, ...how].map((x) => JSON.stringify(x)).join()})`, cs);
  const r = split("The answer.\n\nImportance: key\nTopic: double integrals\nSubject: Calculus\nNote title: Swapping the order of integration");
  ok(r.body === "The answer." && r.topic === "Double integrals" && r.subject === "Calculus" && r.importance === "key" && r.title === "Swapping the order of integration", "splitTitle: the Topic line is read and taken off the answer", JSON.stringify(r));
  const r2 = split("The answer.\n\n**Topic:** Bending moment\nNote title: Why it's negative");
  ok(r2.body === "The answer." && r2.topic === "Bending moment", "splitTitle: ...in bold, or without a subject", JSON.stringify(r2));
  ok(split("The answer.\n\nTop", true).body === "The answer." && split("The answer.\n\nTopic: Double int", true).body === "The answer.", "splitTitle: while it streams, a Topic line on its way is held back");
  ok(split("Topics in this course are many.\nNext line.").body === "Topics in this course are many.\nNext line." && split("One line.").topic === "", "splitTitle: no Topic line, nothing taken");
  const web = (t, streaming = false) => split(t, streaming, false); // (on a website, without Study mode's lines)
  const a = web("The answer.\n\nNote title: Why rates rise\nSubject: Economics");
  const b = web("The answer.\n\nSubject: Economics");
  ok([a, b].every((x) => x.body === "The answer." && x.subject === "Economics") && a.title === "Why rates rise", "splitTitle: the Subject line after the title, or without one, is taken too", [a, b]);
  const mail = "Subject: See you Friday\nHi Tom,\nsee you at 3.\n\nNote title: A mail to Tom";
  ok(web(mail).body === "Subject: See you Friday\nHi Tom,\nsee you at 3." && web(mail).subject === "", "splitTitle: a mail it wrote for you keeps its own Subject line", web(mail));
  ok(web("It covers two things.\nTopic: heat").body.endsWith("Topic: heat") && web("The answer.\n\nNote title: Why rates rise\nSubj", true).body === "The answer.", "splitTitle: on a website only what was asked for is taken");
}

// Test me's first question on a new note starts at your level for its subject
{
  const day = 864e5;
  const now = Date.now();
  const other = (subject, oks, ago = day) => ({ key: "margin:chatgpt:other", n: { id: Math.random(), subject, tests: oks.map((ok, i) => ({ at: now - ago + i * 1000, ok })) } });
  const lvl = (others, subject = "Statistics") => vm.runInContext(`subjectStep(${JSON.stringify({ id: "me", subject })}, ${JSON.stringify(others)})`, cs);
  ok(lvl([]) === 0, "subjectStep: no other notes: course level");
  ok(lvl([other("Statistics", [true, true, true])]) === 1, "subjectStep: right answers on the subject elsewhere: a step harder, no more");
  ok(lvl([other(" statistics ", [false, false, false, false])]) === -1, "subjectStep: wrong answers on the subject elsewhere: a step easier, no more");
  ok(lvl([other("Biology", [true, true, true])]) === 0, "subjectStep: another subject only: course level");
  ok(lvl([other("Statistics", [true, true, true], 31 * day)]) === 0, "subjectStep: answers older than 30 days don't count");
  ok(lvl([other("Statistics", [true, true])], "") === 0, "subjectStep: a note without a subject: course level");
  const first = vm.runInContext(`otherNotes = ${JSON.stringify([other("Statistics", [true, true])])}; const r = quizStep({ subject: "Statistics", tests: [] }); otherNotes = []; r`, cs);
  ok(first === 1, "quizStep: a note's first question starts at your level for its subject");
  const from = (step, at, oks) => vm.runInContext(`quizStep({ tests: ${JSON.stringify(oks.map((ok) => ({ ok })))}, testFrom: ${JSON.stringify({ step, at, when: Date.now(), subject: "statistics" })} })`, cs);
  ok(from(3, 2, [false, false]) === 3 && from(-1, 0, []) === -1, "quizStep: a level you picked (Exam, Easy) is where the questions are, whatever came before");
  ok(from(-1, 1, [false, true]) === 0 && from(3, 0, [false, false]) === 2, "quizStep: after a pick, the ladder carries on from it");
  const picked = (when, subject = "statistics", id = "x") => ({ n: { id, subject: "Statistics", tests: [{ ok: true, at: Date.now() }, { ok: true, at: Date.now() }], testFrom: { step: -1, at: 0, when, subject } } });
  ok(lvl([picked(Date.now() - day)]) === -1 && lvl([other("Statistics", [true, true, true]), picked(Date.now() - day)]) === -1, "subjectStep: a new note starts at the level you last picked on the subject");
  ok(lvl([picked(Date.now() - 31 * day)]) !== -1 && lvl([picked(Date.now(), "biology")]) === 1 && lvl([picked(Date.now(), "statistics", "me")]) === 0, "subjectStep: ...not if it's over 30 days old, another subject, or this note's own pick");
}

// "Report a problem" opens GitHub's bug form with the version and a short browser name filled in
{
  const pop = read("src/popup.js");
  const start = pop.indexOf("function issueLink(");
  ok(start >= 0, "popup: issueLink exists");
  let i = pop.indexOf("{", start), d = 0;
  for (; i < pop.length; i++) { if (pop[i] === "{") d++; else if (pop[i] === "}" && --d === 0) break; }
  const issueLink = vm.runInNewContext(`(${pop.slice(start, i + 1)})`, { URLSearchParams });
  const chrome = issueLink("1.1.0", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
  const u = new URL(chrome);
  ok(u.pathname === "/fakitson/margin/issues/new" && u.searchParams.get("template") === "bug.yml", "popup: the report link opens the bug form", chrome);
  ok(u.searchParams.get("version") === "v1.1.0" && u.searchParams.get("browser") === "Chrome 131", "popup: version and browser are filled in", chrome);
  const edge = new URL(issueLink("1.1.0", "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70"));
  ok(edge.searchParams.get("browser") === "Edge 131", "popup: Edge is named Edge, not Chrome");
  ok(!new URL(issueLink("1.1.0", "")).searchParams.has("browser"), "popup: an unknown browser is left for you to fill in");
  const form = read(".github/ISSUE_TEMPLATE/bug.yml");
  ok(/id: version\b/.test(form) && /id: browser\b/.test(form), "popup: the bug form has the fields the link fills in");
}

// Every answer is drawn by one file (src/md.js), so it reads the same in a chat, on a website and on
// Margin's own pages: it's loaded wherever answers are shown, before what uses it
{
  const all = JSON.parse(read("manifest.json")).content_scripts.map((c) => c.js).filter((js) => js.includes("src/content.js"));
  const before = (js) => js.indexOf("src/md.js") >= 0 && js.indexOf("src/md.js") < js.indexOf("src/ui-css.js") && js.indexOf("src/md.js") < js.indexOf("src/content.js");
  ok(all.length === 3 && all.every(before), "answers: every chat site loads src/md.js first");
  const web = (/js: \[(.*"src\/page\.js")\]/.exec(read("src/background.js")) || ["", ""])[1].replace(/"/g, "").split(", ");
  ok(web[0] === "src/md.js" && web.at(-1) === "src/page.js", "answers: ...and so does every website", web);
  // (what a file makes, "globalThis.MarginWords = …", is there before the file that uses it)
  const made = Object.fromEntries(fs.readdirSync(path.join(here, "../src")).filter((f) => f.endsWith(".js")).flatMap((f) => [...read(`src/${f}`).matchAll(/\b(?:globalThis|window|self)\.(Margin\w+) \+?= /g)].map((m) => [m[1], `src/${f}`])));
  const late = [...all, web].flatMap((js) => js.flatMap((f, i) => (f.startsWith("src/") ? [...new Set(read(f).match(/\bMargin[A-Z]\w+/g) || [])].filter((n) => made[n] && made[n] !== f && js.includes(made[n]) && js.indexOf(made[n]) > i).map((n) => `${f}: ${n}`) : [])));
  const gone = web.flatMap((f) => [...new Set(read(f).match(/\bglobalThis\.(Margin[A-Z]\w+)/g) || [])].map((n) => n.slice(11)).filter((n) => made[n] && !web.includes(made[n])));
  ok(Object.keys(made).length > 8 && !late.length && !gone.length, "every part of Margin is loaded before the parts that use it", { late, gone });
  // (and what of the site lies over its text is asked of one file too: src/layer.js)
  ok(all.every((js) => js.indexOf("src/layer.js") >= 0 && js.indexOf("src/layer.js") < js.indexOf("src/content.js")), "under a site's header and dialogs: every chat site loads src/layer.js before what uses it");
  const own = ["src/content.js", "src/page.js", "src/welcome.js", "src/notebook.js", "src/sheet.js", "src/share.js"].filter((f) => !/MarginMd/.test(read(f)) || /renderToString|<strong>\$1/.test(read(f)));
  ok(!own.length, `answers: ...and nothing draws them in its own way${own.length ? ` (${own})` : ""}`);
}

// Websites that tell their pages apart by "?…" or "#/…": which page a note is from (src/place.js),
// without what only counts visitors, and never with anything that could let someone in
{
  const g = vm.createContext({ URL, URLSearchParams });
  vm.runInContext(read("src/place.js"), g);
  const is = [
    ["https://www.youtube.com/watch?v=abc&t=12s&list=PL1&pp=x", "?v=abc"],
    ["https://moodle.example/mod/page/view.php?id=12&sesskey=k1", "?id=12"],
    ["https://forum.example/viewtopic.php?t=7&f=2&sid=s1", "?f=2&t=7"],
    ["https://news.example/a?utm_source=x&fbclid=1&ref=home", ""],
    ["https://www.google.com/search?q=tide+pool&ei=abc&ved=1", "?q=tide%20pool"],
    ["https://app.example/#/lesson/3?token=k1&tab=2", "#/lesson/3?tab=2"],
    ["https://x.example/reset?token=1&email=a@b.example&access_token=2&apiKey=3&Signature=4&X-Amz-Credential=5&PHPSESSID=6&code=7&pwd=8&otp=9&passcode=10", ""],
    ["https://moodle.example/mod/quiz.php?assessment=4&attempt=2", "?assessment=4&attempt=2"],
    ["https://en.wikipedia.org/wiki/Tide#History", ""],
    ["https://x.example/a#:~:text=hello", ""],
    ["not an address", ""],
  ].filter(([from, to]) => g.MarginPlace.at(from) !== to);
  ok(!is.length, "pages: told apart by what matters in their address", is.map(([from]) => [from, g.MarginPlace.at(from)]));
  ok(g.MarginPlace.at("https://x.example/?b=2&a=1") === g.MarginPlace.at("https://x.example/?a=1&b=2"), "pages: ...in whatever order it's written");

  // your notes page: each such page on its own, with its own title, link and subject
  vm.runInContext(read("src/folders.js"), g);
  const n = (id, at, pageTitle, subject) => ({ id, at, pageTitle, subject, turns: [{ q: "why?", a: "Because." }], createdAt: 1 });
  const its = g.MarginFolders.gather({
    "margin-web:https://v.example/watch": { title: "Kelp - Talks", url: "https://v.example/watch", notes: [n("a", "?v=1", "Crabs - Talks", "Biology"), n("b", "?v=1", "Crabs - Talks"), n("c", "?v=2", "Kelp - Talks")] },
    "margin-web:https://w.example/tide": { title: "Tide, updated", url: "https://w.example/tide", notes: [n("d", undefined, "Tide", "Sea"), n("e", "", "Tide", "")] },
  });
  const of = (id) => its.find((it) => it.id === id);
  ok(of("a").chat.title === "Crabs - Talks" && of("a").chat.url === "https://v.example/watch?v=1" && of("a").chat === of("b").chat && of("c").chat.url === "https://v.example/watch?v=2" && of("b").home === "Biology" && of("c").home === "", "pages: ...on your notes page too, each with its own title, link and subject", its.map((it) => [it.id, it.chat.title, it.chat.url, it.home]));
  ok(of("d").chat === of("e").chat && of("e").chat.title === "Tide, updated" && of("e").home === "Sea", "pages: a page with older notes stays one page", [of("d").chat, of("e").chat]);
}

// The tests only ever see their own copies of the sites, never the real ones
{
  const open = fs.readdirSync(here).filter((f) => f.endsWith(".mjs") && f !== "unit-pure.mjs").filter((f) => {
    const t = read(`test/${f}`);
    const n = (re) => (t.match(re) || []).length;
    return n(/--load-extension/g) > Math.min(n(/--no-proxy-server/g), n(/MAP \* ~NOTFOUND/g));
  });
  ok(!open.length, `tests: no test browser can reach a real site${open.length ? ` (${open})` : ""}`);
}

// How long answers are: the same follow-up rules in chats and on websites (src/words.js), Brief
// unless you say otherwise, and "More detail" always gives more.
{
  const chat = vm.runInContext("MarginWords", cs);
  const own = ["src/content.js", "src/page.js"].filter((f) => !/MarginWords\.followRule\(/.test(read(f)) || /unless I'm asking for more|Go deeper than before/.test(read(f)));
  ok(!own.length, "answer length: website notes and chat notes follow up by the same rules", own);
  const start = (f) => (read(f).match(/let defaultLen = (\d)/) || [])[1];
  ok(start("src/content.js") === "0" && start("src/page.js") === "0", "answer length: Brief unless you say otherwise, in chats and on websites", [start("src/content.js"), start("src/page.js")]);
  const more = ["More detail", "more details please", "can you go into more detail?", "Explain in more detail", "explain it in detail", "Go deeper", "elaborate", "expand on this", "Tell me more", "more"];
  const not = ["Why?", "Explain more simply", "Is that true?", "What are the details of the loan?", "Why is there more pressure?", "Is a longer beam weaker?", "How do I expand this?"];
  const wrong = [...more.filter((q) => !chat.wantsMore(q)), ...not.filter((q) => chat.wantsMore(q))];
  ok(!wrong.length, "answer length: asking for more detail is recognised, a normal question isn't mistaken for it", wrong);
  ok(/One or two sentences/.test(chat.FOLLOW_BY_LEN[0]) && chat.MORE_BY_LEN.every((r) => !/One or two sentences/.test(r) && /up to about \d{3} words/.test(r)), "answer length: with Brief notes, More detail isn't held to a sentence or two");
}

// Study mode (src/study.js): off as you download Margin, one switch, and nothing you used goes away
{
  const ST = vm.createContext({});
  vm.runInContext(read("src/study.js"), ST);
  const { mode, flip } = ST.MarginStudy;
  const is = (r) => {
    const m = mode(r);
    return ["on", "colors", "quiz", "cards"].filter((k) => m[k]).join("+") || "off";
  };
  ok(is({}) === "off" && is(undefined) === "off" && is({ studyPick: null }) === "off" && is({ studyPick: { colors: false } }) === "off", "Study mode: off as you download Margin");
  ok(is({ studyPick: { colors: true } }) === "on+colors" && is({ studyPick: { quiz: true, cards: true } }) === "on+quiz+cards", "Study mode: on for whoever already used the colours, Revise or flashcards, with just what they used");
  ok(is({ studyMode: false, studyPick: { colors: true } }) === "off" && is({ studyMode: true, studyPick: { colors: true } }) === "on+colors" && is({ studyMode: true }) === "on", "Study mode: once you flip the switch, the switch decides");
  const after = (r, on) => ({ ...r, ...flip(r, on) });
  ok(is(after({}, true)) === "on+colors+quiz+cards", "Study mode: turned on the first time, all of it is there to try");
  const mine = { studyMode: true, studyPick: { colors: true, quiz: false, cards: false } };
  ok(is(after(mine, false)) === "off" && is(after(after(mine, false), true)) === "on+colors", "Study mode: off and on again keeps your choice of parts");
  // an update, for people who used what needed no switch before (background.js, settingsFromModes)
  const update = async (had) => {
    const store = JSON.parse(JSON.stringify(had));
    const local = {
      get: async (k) => (k === null ? { ...store } : Object.fromEntries([].concat(k).filter((x) => x in store).map((x) => [x, store[x]]))),
      set: async (o) => void Object.assign(store, o),
      remove: async (k) => void [].concat(k).forEach((x) => delete store[x]),
    };
    const g = vm.createContext({ chrome: { storage: { local }, permissions: { contains: async () => false } }, EVERYWHERE: {} });
    vm.runInContext(`${read("src/study.js")}\nasync ${cut("settingsFromModes", read("src/background.js"))}`, g);
    await vm.runInContext("settingsFromModes()", g);
    return is(store);
  };
  const tested = (tests) => ({ "margin:claude:c1": { notes: [{ id: "a" }, { id: "b", tests }] } });
  const session = { sessions: { active: null, list: [{ id: "s1", name: "Thermo", notes: [] }] } };
  ok((await update(session)) === "on" && (await update(tested([{ at: 1, ok: true }]))) === "on", "Study mode: after an update, on for whoever had study sessions or used Test me");
  ok((await update({})) === "off" && (await update({ ...tested([]), sessions: { active: null, list: [] } })) === "off", "Study mode: ...and off for everyone else");
  ok((await update({ ...session, studyMode: false })) === "off" && (await update({ studyTools: true })) === "on+colors+cards", "Study mode: ...the switch still decides, and the old Study tools switch still counts");
}

{
  // flashcards: a line of a note you asked about stands with its question ("Explain this." alone says nothing)
  const src = `${read("src/md.js")}\nvar window = globalThis;\n${read("src/cards.js").replace("async function allChats() {", "async function allChats() { return given;")}`;
  const deck = await vm.runInNewContext(`${src}
    var given = [{ title: "Tides", notes: [{ title: "Pools", quote: "Pools are salty.", turns: [{ q: "Why?", a: "Sun." }, { q: "Explain this.", on: "Salt stays, $x^2$.", a: "Water leaves." }] }] }];
    MarginCards.create({ noteTitle: (n) => n.title, levelOf: () => 0, levels: () => [], signed: (t) => t, codeIn: () => null, esc: (t) => t, clip1: (t) => t, toastSeen: () => ({}), toast() {} }).exportCards().then(() => made);`,
    { Blob: class { constructor([t]) { made.text = t; } }, made: (globalThis.made = {}), URL: { createObjectURL: () => "", revokeObjectURL() {} }, setTimeout() {}, document: { createElement: () => ({ click() {}, remove() {} }), documentElement: { appendChild() {} } } }); // prettier-ignore
  ok(/<i>Salt stays, \\\(x\^2\\\)\.<\/i><br><b>Explain this\.<\/b><br>Water leaves\./.test(deck.text), "flashcards: a line of a note you asked about stands with its question", deck.text);
}

{
  // two computers save at once: a question the other copy doesn't have yet goes back in, each time you asked it
  const putBack = vm.runInNewContext(`const wrote = new Map([["n", 1000]]);\n${cut("putBack", read("src/note.js"))}\nputBack`);
  const T = (l) => l.split(" ").filter(Boolean).map((x) => ({ q: x.split("=")[0], a: x.split("=")[1] || "" }));
  const both = (mine, theirs) => { const r = putBack({ id: "n", turns: T(mine) }, { turns: T(theirs) }, 1001); return r && r.map((t) => `${t.q}=${t.a}`).join(" "); }; // prettier-ignore
  ok(both("Why=a Simpler=b Simpler=c", "Why=a Simpler=b") === "Why=a Simpler=b Simpler=c", "two computers: Simpler pressed twice: both answers stay", both("Why=a Simpler=b Simpler=c", "Why=a Simpler=b"));
  {
    const on = (l) => l.map(([q, on, a]) => ({ q, on, a }));
    const r = putBack({ id: "n", turns: on([["Why", undefined, "a"], ["Explain this.", "one", "b"]]) }, { turns: on([["Why", undefined, "a"], ["Explain this.", "two", "c"]]) }, 1001);
    ok(r && r.length === 3, "...two lines of a note explained at once: both answers stay", r);
  }
  ok(both("Why=a How=half", "Why=a How") === null && both("Why=a How=b", "Why=a When") === "Why=a How=b When=", "...a question that's asked again isn't there twice, and one that waits stays the last");
}

// The sentence you double-click in a long paragraph on a website (src/page.js): each list is a
// paragraph, one string per sentence, and it has to be split exactly there.
{
  const sentenceEnds = vm.runInNewContext(`${cut("sentenceEnds", read("src/words.js"))}\nsentenceEnds`);
  const split = (t) => sentenceEnds(t).map((end, i, all) => t.slice(i ? all[i - 1] : 0, end).trim());
  for (const [what, ...want] of [
    ["plain sentences", "The tide went out.", "Was it cold?", "Very!", "We stayed until dark."],
    ["a quote closed the French way", "Il a dit « oui. »", "Puis il est parti."],
    ["degrees and vitamins", "Water boils at 100 °C.", "Ice melts at 0 °C.", "Lemons have vitamin C.", "Then there is iron."],
    ["names that start small", "The iPhone sold well.", "iPads did too.", "eBay followed."],
    ["titles and initials", "Dr. Marsh met Prof. J. K. Lee and Mrs. Ito near St. Ives.", "They had never spoken before.", "Mr. Lee took notes."],
    ["short forms inside a sentence", "It was built c. 1931 for Smith & Co. by hand, e.g. the walls, the roof, etc. and it still stands.", "Few others do."],
    ["short forms that end a sentence", "They sold lamps, chairs, etc.", "The shop closed in May."],
    ["U.S., Ph.D., a.m.", "The U.S. Coast Survey opened at 9 a.m. on Monday with one Ph.D. student.", "He stayed for years."],
    ["a country at the end", "They moved to the U.S.", "The weather was better there."],
    ["numbers", "It weighs 3.5 kg and costs $1.50 more than in Fig. 3 or on p. 12.", "Version 2.0 is lighter."],
    ["footnotes", "Pools fill twice a day.[1][2]", "Some never do.[note 3]", "Others dry out.[citation needed]", "Nobody knows why."],
    ["footnote numbers without brackets", "The rock is old.12", "It formed slowly.3,4", "Then the sea came."],
    ["quotation marks and brackets", "\u201cWait for the tide.\u201d", "She waited (as she always did).", "\"It's here!\"", "He ran."],
    ["names with an exclamation mark", "Yahoo! was founded in 1994 and grew fast.", "It was sold later."],
    ["dots", "Well\u2026 it depends on the moon.", "And then... nothing happened for a week."],
    ["a numbered start", "1. Fill the bucket to the line.", "Then wait."],
    ["a label goes with its sentence", "Theorem 3.2. Let f be a continuous function on a closed interval.", "Then f is bounded."],
    ["a step", "Step 1. Find the derivative of the function.", "Step two is easier.", "Set it to zero."],
    ["a label with a name", "Definition 2.1 (Limit of a sequence). A number L is the limit of the terms.", "We write it like this."],
    ["a label of one word", "Proof. Assume the claim is false.", "Then there is a smallest counterexample.", "Look at it."],
    ["a label after a number", "4.2 Remark. The converse is not true.", "Take a circle."],
    ["a caption", "Fig. 3. The pump moves three sodium ions out.", "It costs one ATP."],
    ["a year isn't a label", "The great ship sank in 1912.", "Nobody had expected it."],
    ["companies", "Apple Inc. said it would, and Alphabet Inc. did not.", "Both rose."],
    ["German", "Am 3. Oktober war es z. B. in Bonn kalt.", "Dr. Weber blieb zu Hause.", "Das war klug."],
    ["French", "M. Dupont est arriv\u00e9 \u00e0 l'heure\u00a0!", "Personne ne l'attendait.", "Il est reparti."],
    ["Chinese, then a word in small Latin letters", "叶子里有很多水。", "pH值很重要。", "然后结束。"],
    ["dots LaTeX spaces out", "Let (Z1, . . . , Zn) be a sample from the model.", "The sum a1 + . . . + an is finite for i = 1, . . . , K.", "It goes on . . .", "The rest is clear."],
    ["Japanese", "\u6f6e\u304c\u5f15\u3044\u305f\u3002", "\u5ca9\u306e\u4e0a\u306b\u6c34\u304c\u6b8b\u308b\u3002", "\u9b5a\u3082\u3044\u308b\uff01"],
  ]) {
    const cjk = what === "Japanese";
    const got = split(want.join(cjk ? "" : " "));
    ok(JSON.stringify(got) === JSON.stringify(want), `sentences: ${what}`, got);
  }
  ok(split("The pool warms up.The tide then returns.[2]It cools again. She said “no.”Nobody spoke.").join("|") === "The pool warms up.|The tide then returns.[2]|It cools again.|She said “no.”|Nobody spoke.", "sentences: a site that forgot the space after a full stop");
  ok(split("Use Node.js or e.g.this one with Math.Random and example.com/The page.").length === 1, "sentences: ...but names with a dot inside stay whole");
  ok(JSON.stringify(Array.from(sentenceEnds("no full stop at all"))) === "[19]" && sentenceEnds("").length === 1, "sentences: text without an ending is one sentence");
}

// Your usage (src/usage.js): one counter for the 🔥 streak and the share card, honest numbers
{
  const U = (() => {
    const g = vm.createContext({ Date, Math, Number, String, Array, Set, Object, Promise });
    vm.runInContext(read("src/usage.js"), g);
    return vm.runInContext("globalThis.MarginUsage", g);
  })();
  const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
  let u = null;
  for (const d of [1, 2, 3]) u = U.add(u, { screens: 2.5, words: 12 }, at(2026, 12, d));
  ok(U.streak(u, at(2026, 12, 3)) === 3 && U.streak(u, at(2026, 12, 4)) === 3 && U.streak(u, at(2026, 12, 5)) === 0, "usage: days in a row; it lasts until the end of the next day, then starts again");
  ok(u.asked === 3 && u.screens === 15 && u.words === 36 && u.days.length === 3, "usage: questions, screens (down and back) and words add up; a day counts once");
  u = U.add(u, { screens: 500, words: 5000 }, at(2026, 12, 3, 18));
  ok(u.screens === 75 && u.words === 436 && u.days.length === 3, "usage: one question never counts more than 30 screens each way, or 400 words");
  ok(JSON.stringify(U.proud(u, at(2026, 12, 3))) === '{"key":"streak-3","kind":"streak","n":3}', "usage: a 3-day streak is a proud moment, the day it happens");
  ok(U.proud(u, at(2026, 12, 6)) === null, "usage: ...but never brought up days later");
  ok(U.proud(U.seen(u, "streak-3"), at(2026, 12, 3)) === null, "usage: once seen, never again");
  let v = null;
  for (let i = 0; i < 25; i++) v = U.add(v, {}, at(2026, 12, 10));
  ok(U.proud(v, at(2026, 12, 10)).key === "asked-25" && U.streak(v, at(2026, 12, 10)) === 1, "usage: 25 questions is a proud moment too");
  const l = U.cardLines(u, U.proud(u, at(2026, 12, 3)), at(2026, 12, 3));
  ok(l.head === "🔥 3 days in a row" && l.lead === "75 screens of scrolling saved" && l.back === "436 words I didn't have to retype" && l.foot === "4 questions asked", "usage: the card says it plainly, numbers rounded down", JSON.stringify(l));
  ok(U.cardText(u, null, at(2026, 12, 3)).startsWith("🔥 3 days in a row with Margin: 75 screens of scrolling saved"), "usage: ...and as text to paste anywhere");
  ok(U.streak(null) === 0 && U.proud({ days: "x", reached: 3 }) === null && U.add({ asked: "x" }, {}).asked === 1, "usage: a missing or damaged counter starts again, never breaks");
}

// Sessions (src/sessions.js, IDEAS step 10): you start one, every new note anywhere goes into it,
// it ends when you say so or after 2 hours without a new note
{
  const S = (() => {
    const g = vm.createContext({ Date, Math, Number, String, Array, Set, Object, Promise });
    vm.runInContext(read("src/sessions.js"), g);
    return vm.runInContext("globalThis.MarginSessions", g);
  })();
  const T = Date.UTC(2026, 11, 7, 14, 0);
  const H = 3600e3;
  const A = { id: "n1", key: "margin:claude:chat-a", site: "claude" };
  const B = { id: "n2", key: "margin:chatgpt:chat-b", site: "chatgpt" };
  const W = { id: "n3", key: "margin-web:https://example.com/x", site: "web" };
  let v = S.start(null, "  Studying   Thermo Chapter 5 ", T, "s1");
  ok(S.current(v, T + 1000).name === "Studying Thermo Chapter 5" && v.active === "s1", "sessions: one starts with the name you give it, tidied");
  let r = S.addNote(v, "active", A, T + 10 * 60e3);
  r = S.addNote(r.v, "s1", B, T + 20 * 60e3);
  r = S.addNote(r.v, "active", W, T + 30 * 60e3);
  v = r.v;
  ok(r.session && v.list[0].notes.length === 3 && new Set(v.list[0].notes.map((n) => n.site)).size === 3, "sessions: notes from Claude, ChatGPT and a website all go into it");
  ok(S.addNote(v, "active", A, T + 31 * 60e3).v.list[0].notes.length === 3, "sessions: the same note never counts twice");
  ok(S.info(v, T + H).count === 3 && S.info(v, T + H).chats === 3, "sessions: what the notes list shows: its name, notes and chats");
  ok(S.current(v, T + 30 * 60e3 + 2 * H - 1) && !S.current(v, T + 30 * 60e3 + 2 * H), "sessions: on until 2 hours after its last note, then not");
  const closed = S.settle(v, T + 5 * H);
  ok(!closed.active && closed.list[0].endedAt === T + 30 * 60e3, "sessions: closing by itself, it ends at its last note");
  ok(!S.addNote(v, "active", { id: "late", key: "margin:claude:chat-a" }, T + 5 * H).session && S.addNote(v, "active", { id: "late", key: "margin:claude:chat-a" }, T + 5 * H).v.list[0].notes.length === 3, "sessions: a note made after it closed doesn't go into it");
  const ended = S.end(v, T + H);
  ok(!ended.active && ended.list[0].endedAt === T + H && ended.list[0].notes.length === 3, "sessions: End keeps every note");
  ok(S.end(S.start(null, "Empty", T, "s0"), T + 60e3).list.length === 0, "sessions: one ended with no notes is simply dropped");
  const two = S.start(v, "Micro problem set", T + H, "s2");
  ok(two.active === "s2" && two.list.find((s) => s.id === "s1").endedAt === T + H, "sessions: starting another ends the one that was on");
  ok(!S.addNote(two, "s1", { id: "x", key: "margin:claude:c" }, T + H + 1).session, "sessions: a new note never goes into a session that has ended");
  const back = S.addNote(two, "s1", { id: "old", key: "margin:claude:c" }, T + H + 1, false);
  ok(back.session && back.session.id === "s1" && back.v.active === "s2", "sessions: ...but a note brought back from Recently deleted goes back into its own");
  const gone = S.removeNote(v, A.key, A.id);
  ok(gone.list[0].notes.length === 2 && !gone.list[0].notes.some((n) => n.id === "n1"), "sessions: a deleted note leaves its session");
  const res = S.resume(S.settle(v, T + 5 * H), "s1", T + 6 * H);
  ok(res.active === "s1" && !res.list[0].endedAt && S.current(res, T + 7 * H) && !S.current(res, T + 8 * H), "sessions: Continue picks an ended one up again, with 2 more hours");
  ok(S.rename(v, "s1", "Thermo ch. 5").list[0].name === "Thermo ch. 5" && S.rename(v, "s1", "   ").list[0].name === "Studying Thermo Chapter 5", "sessions: rename (never to nothing)");
  ok(S.forget(v, "s1").list.length === 0 && !S.forget(v, "s1").active, "sessions: forgetting one leaves its notes where they are");
  const junk = S.clean({ active: 3, list: [null, { id: "a", notes: [{ id: 1 }, { id: "z", key: "javascript:x" }, A] }, { id: "a" }, "x"] });
  ok(junk.list.length === 1 && junk.list[0].notes.length === 1 && junk.active === null && S.current(undefined) === null, "sessions: missing or damaged data starts again, never breaks");
  let many = null;
  for (let i = 0; i < S.MAX + 5; i++) many = S.addNote(S.start(many, `S${i}`, T + i * 1000, `m${i}`), "active", A, T + i * 1000 + 1).v;
  ok(many.list.length === S.MAX && many.list[0].name === "S5" && many.active === `m${S.MAX + 4}`, "sessions: the newest 300 are kept");
  ok(S.when(T, T + 60e3).startsWith("Today, ") && S.when(T, T + 864e5).startsWith("Yesterday, "), "sessions: when it started, in plain words");

  // its session notes (step 10 part 2)
  let sv = S.setSummary(ended, "s1", { making: T + 2 * H, engine: "claude" });
  ok(sv.list[0].summary.making === T + 2 * H && sv.list[0].summary.engine === "claude" && !sv.list[0].summary.text, "sessions: asking for its session notes marks them as being written");
  sv = S.setSummary(sv, "s1", { text: "## Key ideas\n- One.", at: T + 2.1 * H, count: 3, subject: " Thermodynamics ", making: undefined });
  const sum = sv.list[0].summary;
  ok(sum.text === "## Key ideas\n- One." && sum.count === 3 && sum.subject === "Thermodynamics" && !sum.making && sum.engine === "claude", "sessions: ...then kept with it: the notes, who wrote them, how many notes they cover, their subject", sum);
  ok(S.setSummary(sv, "s1", { making: T + 3 * H }).list[0].summary.text === sum.text, "sessions: made again, the ones it had stay until the new ones come");
  ok(!S.setSummary(sv, "s1", null).list[0].summary && S.setSummary(sv, "nope", { text: "x" }).list[0].summary.text === sum.text, "sessions: they can be cleared; another session's can't be touched");
  const lost = S.stopMaking(S.setSummary(ended, "s1", { making: T + 2 * H }), "It stopped.");
  const kept = S.stopMaking(S.setSummary(sv, "s1", { making: T + 3 * H }), "It stopped.");
  ok(lost.list[0].summary.error === "It stopped." && !lost.list[0].summary.making && kept.list[0].summary.text === sum.text && !kept.list[0].summary.making && !kept.list[0].summary.error, "sessions: notes still being written when Margin stopped: the reason (or the ones it had)");
  const bad = S.clean({ list: [{ id: "a", notes: [A], summary: { text: 5, engine: "evil", count: -2, making: "soon", error: "x".repeat(900), cut: "yes" } }, { id: "b", notes: [A], summary: "nope" }] });
  ok(JSON.stringify(bad.list[0].summary) === JSON.stringify({ error: "x".repeat(300) }) && !bad.list[1].summary, "sessions: damaged session notes are tidied or dropped, never break", bad.list[0].summary);
}

// Session notes (src/session-notes.js, IDEAS step 10 part 2): one request turns a session's notes
// into notes to revise from
{
  const g = vm.createContext({ Date, Math, Number, String, Array, Set, Map, Object, URL, JSON });
  for (const f of ["src/study.js", "src/folders.js", "src/session-notes.js", "src/md.js"]) vm.runInContext(read(f), g);
  const { MarginSessionNotes: SN, MarginFolders: F, MarginMd } = vm.runInContext("({ MarginSessionNotes, MarginFolders, MarginMd })", g);
  const T = Date.UTC(2026, 11, 7, 14, 0);
  const all = {
    "margin:claude:beam": {
      chatTitle: "Beam bending",
      notes: [
        { id: "b1", title: "Why the slope is zero", quote: "no slope at the wall", level: "focus", createdAt: T - 30, turns: [{ q: "Why?", a: "The wall holds it level." }, { q: "I don't get it", a: "A shelf bracket can't tilt." }] },
        { id: "b2", title: "Length cubed", topic: "Deflection", createdAt: T - 20, turns: [{ q: "Why the cube?", a: "Three integrations." }, { q: "Test me", a: "Q?", kind: "quiz" }] },
      ],
    },
    "margin:chatgpt:gpt": { chatTitle: "Beam questions", notes: [{ id: "g1", title: "EI", createdAt: T - 10, turns: [{ q: "What is EI?", a: "Bending stiffness." }] }] },
    "margin-web:https://example.com/b": { title: "Beams explained", notes: [{ id: "w1", title: "Cantilevers", engine: "ChatGPT", quote: "a cantilever", createdAt: T, turns: [{ q: "What is it?", a: "A beam held at one end." }] }] },
  };
  const items = F.gather(all, null);
  const s = { id: "s1", name: "Beams revision", startedAt: T - 3600e3, notes: [["b2", "margin:claude:beam"], ["b1", "margin:claude:beam"], ["gone", "margin:claude:beam"], ["g1", "margin:chatgpt:gpt"], ["w1", "margin-web:https://example.com/b"]].map(([id, key]) => ({ id, key })) };
  const list = SN.notesOf(s, items);
  ok(list.map((x) => x.it.id).join() === "b2,b1,g1,w1", "session notes: the session's notes in the order you made them (deleted ones left out)", list.map((x) => x.it.id).join());
  ok(SN.engineFor(list) === "chatgpt" && SN.engineFor(list.slice(0, 2)) === "claude" && SN.engineFor([]) === null, "session notes: written by the AI you used most (a web page counts for the AI that answered it)");
  ok(SN.engineFor([list[0], list[2]]) === "chatgpt" && SN.engineFor([list[2], list[0]]) === "claude", "session notes: ...on a tie, the one you used last");
  const p = SN.prompt(s, list, { day: "Mon Dec 07 2026" });
  ok(p.startsWith('These are my notes from a study session, "Beams revision" (Mon Dec 07 2026).') && /## Key ideas/.test(p) && /\*\*Stuck:\*\*/.test(p) && /## Check yourself/.test(p) && /Subject: /.test(p) && /never \$/.test(p), "session notes: the request asks for key ideas, a part per topic, Stuck: parts, Check yourself, maths that survives, a subject");
  ok(/### Note 2: Why the slope is zero \[STUCK: I marked it red, I said I didn't get it\]\nFrom: Beam bending \(Claude\)\nHighlighted: "no slope at the wall"\nQ: Why\?\nA: The wall holds it level\.\nQ: I don't get it/.test(p), "session notes: each note: where it's from, the line, every question and answer, and where you got stuck (and why)", p.match(/### Note 2[\s\S]{0,200}/)?.[0]);
  ok(/### Note 1: Length cubed\nFrom: Beam bending \(Claude\) · Topic: Deflection\nQ: Why the cube\?\nA: Three integrations\.\n\n/.test(p) && !/Test me/.test(p), "session notes: ...its topic, and Test me questions left out", p.match(/### Note 1[\s\S]{0,160}/)?.[0]);
  ok(/From: a web page, Beams explained/.test(p), "session notes: a web page's note says so");
  {
    const big = { "margin:claude:big": { chatTitle: "Big", notes: Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, title: `Note ${i}`, createdAt: T + i, turns: [{ q: `Q${i}?`, a: `${"word ".repeat(400)}end${i}` }] })) } };
    const bl = SN.notesOf({ notes: Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, key: "margin:claude:big" })) }, F.gather(big, null));
    const fit = SN.prompt({ name: "Big" }, bl, { budget: 12000 });
    ok(fit.length < 14000 && /\[…\]/.test(fit) && (fit.match(/### Note/g) || []).length === 12, "session notes: a long session fits: long answers are cut first, every note kept", fit.length);
    const tiny = SN.prompt({ name: "Big" }, bl, { budget: 2500 });
    ok(/\(the last \d+; \d+ earlier ones are left out\)/.test(tiny) && /Note 11/.test(tiny) && !/### Note 1: Note 0\n/.test(tiny), "session notes: ...and if it must, its earliest notes are left out (and it says so)", tiny.slice(0, 120));
  }
  const parsed = SN.parse("Here are your session notes:\n\n# Beams\n\n## Key ideas\n- One.\n\n## Check yourself\n1. Why?\n\n---\n\n**Subject:** Mechanics.\n");
  ok(parsed.text === "## Key ideas\n- One.\n\n## Check yourself\n1. Why?" && parsed.subject === "Mechanics", "session notes: the answer tidied: no opening words, title or closing rule; its subject taken off the last line", parsed);
  const typed = SN.parse("**Key ideas**\n\n- One.\n\n**Stuck:**\nWhy it tilts.\n\n**Entropy**\nIt grows. **Mind the sign.**\n\nSubject: Thermodynamics");
  ok(typed.text === "## Key ideas\n\n- One.\n\n**Stuck:**\nWhy it tilts.\n\n## Entropy\nIt grows. **Mind the sign.**" && typed.subject === "Thermodynamics", "session notes: headings read back from ChatGPT or Gemini as bold lines are headings again (Stuck: stays)", typed.text);
  const plainOne = SN.parse("A long first paragraph that is really part of the notes.\n\nAnd another one.\n\n## Key ideas\n- Two.");
  ok(plainOne.text.startsWith("A long first paragraph") && plainOne.subject === "", "session notes: ...but a real first paragraph stays, and no subject is no subject");
  ok(SN.markdown({ name: "Beams revision" }, { text: "## Key ideas\n- One.", engine: "claude" }, "7 December 2026") === "# Beams revision\n\n_Session notes · 7 December 2026 · written by Claude_\n\n## Key ideas\n- One.\n", "session notes: as a Markdown file: the session's name, when, who wrote them");
  {
    // the questions that wait while an answer is coming
    const { queue } = MarginMd;
    const n = {};
    for (const q of ["one", "two <b>", "three"]) queue.add(n, q);
    const html = queue.html(n);
    ok(queue.take(n, 1).q === "two <b>" && n.queue.map((x) => x.q).join() === "one,three" && /two &lt;b&gt;/.test(html), "the next questions: taken out by their place, and shown as plain text", { n, html });
    const was = queue.of(n);
    const t = { queue: [{ ...n.queue[0] }, { q: "from the other tab", id: "o" }] };
    queue.keep(t, was);
    ok(t.queue.map((x) => x.q).join() === "one,from the other tab,three", "...another tab's news: what you typed here still waits, and nothing twice", t.queue);
    queue.keep(t, { queue: [{ q: "read from storage", id: "s" }] });
    ok(t.queue.length === 3, "...and what this tab only had from storage isn't put back", t.queue);
    ok(queue.join(n, { queue: [] }) && n.queue.length === 2, "...one typed here that another tab saved over is saved again", n);
    const other = { queue: t.queue.slice(0, 2), took: [t.queue[2].id] };
    queue.join(t, other);
    ok(t.queue.map((x) => x.q).join() === "one,from the other tab" && !queue.join(t, other), "...one you took back in another tab goes here too", t);
    ok(queue.take(n).q === "one" && queue.take(n).q === "three" && !("queue" in n), "...none left: the note is as it was before", n);
    ok([null, {}, [], [{}], [null], "x"].every((q) => !("queue" in queue.tidy({ queue: q }))) && queue.tidy({ queue: [{ q: "ok" }, 5] }).queue.length === 1, "...odd ones in storage never keep a note off the page");
  }
  const html = MarginMd.md("# A\n## B\n### C", { levels: true });
  ok(html === "<h3>A</h3><h3>B</h3><h4>C</h4>" && MarginMd.md("## B") === "<h4>B</h4>", "session notes: their headings show as sections (answers keep small ones)", html);
  const sf = F.sessionFolders(
    [
      { id: "x", name: "Friday", notes: [{ key: "margin:claude:beam", id: "b1" }], summary: { subject: "mechanics" } },
      { id: "y", name: "Friday", notes: [{ key: "margin:claude:m", id: "m1" }], summary: { subject: "Economics" } },
    ],
    F.gather({ ...all, "margin:claude:m": { notes: [{ id: "m1", subject: "Mechanics", turns: [{ q: "q", a: "a" }] }] } }, null),
    null
  );
  ok(sf.get("x").name === "Mechanics" && sf.get("y").name === "Mechanics", "session notes: the subject the AI picked files a session nothing else could (as an existing folder is spelled)", [...sf.values()]);
}

// Folders (src/folders.js, IDEAS step 10 part 3): a folder is a subject; your renames and moves are
// laid over the notes, which never change
{
  const F = (() => {
    const g = vm.createContext({ Date, Math, Number, String, Array, Set, Map, Object, URL, JSON });
    vm.runInContext(read("src/folders.js"), g);
    return vm.runInContext("globalThis.MarginFolders", g);
  })();
  const T = Date.UTC(2026, 11, 7, 14, 0);
  const note = (id, subject, at, extra = {}) => ({ id, subject, createdAt: at, title: `Note ${id}`, turns: [{ q: `Why ${id}?`, a: `Because of ${id}.` }], ...extra });
  const all = {
    "margin:claude:thermo-1": { chatTitle: "Thermo lecture 5", url: "https://claude.ai/chat/thermo-1", updated: T, notes: [note("a1", "Thermodynamics", T - 50, { topic: "Entropy" }), note("a2", "", T - 40, { topic: "Heat engines" }), note("a3", "Thermodynamics", T - 30, { topic: "Entropy" })] },
    "margin:chatgpt:stats-1": { chatTitle: "Stats help", url: "https://chatgpt.com/c/stats-1", updated: T, notes: [note("b1", "statistics", T - 20), note("b2", "Statistics", T - 25)] },
    "margin-web:https://example.com/rates": { title: "Interest rates explained", url: "https://example.com/rates", updated: T, notes: [note("w1", "Economics", T - 10), note("w2", "Economics", T - 5, { turns: [{ q: "Busy?", a: "" }] })] },
    "margin:gemini:old-1": { chatTitle: "Old chat", url: "https://gemini.google.com/app/old-1", updated: T - 1e6, notes: [note("g1", "", T - 1e6)] },
    sessions: { list: [] },
  };
  const its = F.gather(all, undefined);
  const where = (list, id) => (list.find((it) => it.id === id) || {}).folder;
  ok(its.length === 7 && its[0].id === "w1" && its.every((it, i) => !i || its[i - 1].at >= it.at), "folders: every answered note, newest first (one still waiting for its answer is left out)", its.map((it) => it.id).join());
  ok(F.gather(all, undefined, { unanswered: true }).length === 8, "folders: ...the backup folder takes that one too");
  ok(where(its, "a2") === "Thermodynamics", "folders: a note without a subject goes where most of its chat's notes are");
  ok(where(its, "b1") === "statistics" && where(its, "b2") === "statistics", "folders: one folder whatever the case (on a tie, named as its newest note has it)");
  {
    const three = { "margin:claude:c": { notes: [note("x1", "organic chemistry", T), note("x2", "Organic chemistry", T - 1), note("x3", "Organic chemistry", T - 2)] } };
    const m3 = F.move(null, "margin:claude:c", "x2", "Physics");
    ok(where(F.gather(three, null), "x1") === "Organic chemistry" && where(F.gather(three, m3), "x1") === "Organic chemistry", "folders: ...else the spelling most of its notes have, even when one of them moves");
  }
  ok(where(its, "g1") === "", "folders: a note Margin couldn't give a subject is Not sorted");
  const list = F.list(its);
  ok(list.map((f) => `${f.name}:${f.count}`).join() === "Economics:1,statistics:2,Thermodynamics:3,:1", "folders: A to Z with how many notes, Not sorted last", list.map((f) => `${f.name}:${f.count}`).join());
  ok(list.find((f) => f.name === "Thermodynamics").chats === 1 && list.find((f) => f.name === "Economics").sites.join() === "web", "folders: ...and how many chats, on which AIs");

  let f = F.rename(null, "Thermodynamics", "Thermo");
  ok(where(F.gather(all, f), "a1") === "Thermo" && where(F.gather(all, f), "a2") === "Thermo" && all["margin:claude:thermo-1"].notes[0].subject === "Thermodynamics", "folders: rename one: its notes follow, and no note is rewritten");
  f = F.rename(f, "thermo", "Heat and Thermo");
  ok(where(F.gather(all, f), "a3") === "Heat and Thermo", "folders: a rename of a rename follows through");
  const merged = F.rename(f, "Heat and Thermo", "Economics");
  ok(F.list(F.gather(all, merged)).find((x) => x.name === "Economics").count === 4, "folders: renamed to another folder's name, the two become one");
  ok(where(F.gather(all, F.rename(null, "statistics", "Statistics")), "b1") === "Statistics", "folders: the name you choose wins over how notes spell it");

  let m = F.move(null, "margin:claude:thermo-1", "a1", "Economics");
  let moved = F.gather(all, m).find((it) => it.id === "a1");
  ok(moved.folder === "Economics" && moved.moved && moved.home === "Thermodynamics", "folders: move one note by hand (and it knows where it came from)");
  ok(where(F.gather(all, F.rename(m, "Economics", "Macro")), "a1") === "Macro", "folders: a moved note follows its new folder's rename");
  ok(where(F.gather(all, F.move(m, "margin:claude:thermo-1", "a1", "")), "a1") === "Thermodynamics", "folders: ...and goes back where it belongs by itself");
  ok(Object.keys(F.move(null, "javascript:alert(1)", "x", "Evil").moved).length === 0 && Object.keys(F.move(null, "margin:claude:c", "", "X").moved).length === 0, "folders: only real notes can be moved");
  const junk = F.clean({ names: { "": "x", a: "", b: 3, ok: " Fine  name " }, moved: { nope: "X", "margin:claude:c#": "Y", "margin:claude:c#n1": "Z" } });
  ok(JSON.stringify(junk) === JSON.stringify({ names: { b: "3", ok: "Fine name" }, moved: { "margin:claude:c#n1": "Z" } }) && JSON.stringify(F.clean(undefined)) === '{"names":{},"moved":{}}', "folders: missing or damaged data starts again, never breaks", JSON.stringify(junk));

  const thermo = its.filter((it) => it.folder === "Thermodynamics");
  const groups = F.byTopic(thermo);
  ok(groups.map((g) => `${g.topic}:${g.items.map((it) => it.id).join("")}`).join() === "Entropy:a3a1,Heat engines:a2", "folders: notes on the same topic together, the newest topic first", groups.map((g) => `${g.topic}:${g.items.length}`).join());
  ok(F.byTopic(its.filter((it) => it.folder === "statistics")).length === 1 && F.byTopic([]).length === 0, "folders: no topics to tell apart, one plain list");

  const names = ["Thermodynamics", "Microeconomics", "Statistics", "Probability", "Economics"];
  ok(F.nameMatch("Thermo Chapter 5", names) === "Thermodynamics" && F.nameMatch("Micro problem set 3", names) === "Microeconomics" && F.nameMatch("Stats revision", names) === "Statistics", "folders: a session's name points to its folder (Thermo → Thermodynamics)");
  ok(F.nameMatch("Problem set", names) === "" && F.nameMatch("Studying for Friday", names) === "" && F.nameMatch("", names) === "", "folders: ...and to none when it doesn't");
  const sess = [
    { id: "s1", name: "Thermo Chapter 5", notes: [] },
    { id: "s2", name: "Friday cram", notes: [{ key: "margin:chatgpt:stats-1", id: "b1" }, { key: "margin:chatgpt:stats-1", id: "b2" }, { key: "margin:claude:thermo-1", id: "a1" }] },
    { id: "s3", name: "Thermo again", folder: "Economics", notes: [] },
    { id: "s4", name: "Nothing yet", notes: [] },
  ];
  const sf = F.sessionFolders(sess, its, null);
  ok(sf.get("s1").name === "Thermodynamics" && !sf.get("s1").picked && sf.get("s2").name === "statistics" && sf.get("s3").name === "Economics" && sf.get("s3").picked && sf.get("s4").name === "", "folders: a session's folder: the one you picked, else its name's, else most of its notes'");
  ok(F.sessionFolder(sess[2], its, F.rename(null, "Economics", "Macro")).name === "Macro", "folders: ...and it follows a rename");

  ok(F.search(its, "because a3").map((it) => it.id).join() === "a3" && F.search(its, "  ").length === 0, "folders: search finds notes with every word you typed");
  const accent = F.gather({ "margin:claude:x": { chatTitle: "x", notes: [note("e1", "Physique", T, { turns: [{ q: "Entropie?", a: "L'entropie (énergie)" }] })] } }, null);
  ok(F.search(accent, "energie").length === 1 && F.search(its, "thermodynamics entropy").length === 2 && F.search(its, "stats help").length === 2, "folders: ...in answers, folders, topics and chat names, accents or not");
}

// Sort my notes into … (src/sort.js, IDEAS step 10 part 4): the AI puts each note in one of the
// names you type; what you keep is folder renames and moves, so no note is ever rewritten
{
  const g = vm.createContext({ Date, Math, Number, String, Array, Set, Map, Object, URL, JSON, RegExp });
  for (const f of ["src/folders.js", "src/sort.js"]) vm.runInContext(read(f), g);
  const { MarginSort: SO, MarginFolders: F } = vm.runInContext("({ MarginSort, MarginFolders })", g);
  const T = Date.UTC(2026, 11, 7, 20, 0);
  let t = 0;
  const note = (id, subject, topic, title, extra = {}) => ({ id, subject, topic, title, createdAt: T - ++t * 1000, turns: [{ q: `What about ${title.toLowerCase()}?`, a: `An answer on ${title}.` }], ...extra });
  const all = {
    "margin:claude:thermo": { chatTitle: "Thermo lecture", url: "https://claude.ai/chat/thermo", updated: T, notes: [note("e1", "Physics", "Entropy", "Entropy as disorder"), note("e2", "Physics", "Entropy", "Second law"), note("h1", "Physics", "Heat engines", "Carnot efficiency")] },
    "margin:claude:mech": { chatTitle: "Mechanics homework", url: "https://claude.ai/chat/mech", updated: T, notes: [note("t1", "Physics", "Torque", "Torque from a force"), note("t2", "Physics", "Torque", "Lever arm")] },
    "margin:chatgpt:econ": { chatTitle: "Econ 101", url: "https://chatgpt.com/c/econ", updated: T, notes: [note("s1", "Economics", "Supply and demand", "Why demand slopes down"), note("s2", "Economics", "Supply and demand", "Market equilibrium"), note("x1", "Economics", "Elasticity", "Price elasticity")] },
    "margin:gemini:heat": { chatTitle: "Heat transfer", url: "https://gemini.google.com/app/heat", updated: T, notes: [note("q1", "Heat", "", "Conduction"), note("q2", "Heat", "", "Convection")] },
    "margin:claude:hist": { chatTitle: "Random", url: "https://claude.ai/chat/hist", updated: T, notes: [note("r1", "History", "", "The French Revolution")] },
    "margin-web:https://example.com/momentum": { title: "Momentum explained", url: "https://example.com/momentum", updated: T, notes: [note("m1", "", "", "Momentum conservation")] },
  };
  const names = SO.courses("Thermodynamics, Microeconomics, Dynamics");
  ok(names.join("|") === "Thermodynamics|Microeconomics|Dynamics", "sort: the names you type, split at commas", names);
  ok(SO.courses(' thermodynamics ;  Statistics\nstatistics, , none, "Physics".', ["Thermodynamics"]).join("|") === "Thermodynamics|Statistics|Physics", "sort: ...each once, tidied, a folder you have spelled as it is when you type it in small letters");
  ok(SO.courses("Heat and Mass Transfer, Signals and Systems").length === 2 && SO.courses(Array.from({ length: 30 }, (_, i) => `Course ${i}`).join(",")).length === SO.MAX, "sort: ...never split at “and” (courses have it in their names), at most 20");

  const before = F.gather(all, null);
  const lines = SO.groups(before);
  ok(lines.length === 8, "sort: notes from one chat in one folder on one topic go on one line (12 notes, 8 lines)", lines.map((l) => l.text));
  ok(lines.map((l) => l.text.match(/now in: ([^·]+)$/)[1]).join("|") === "Economics|Economics|Heat|History|Physics|Physics|Physics|no folder", "sort: ...folder by folder, notes without one last", lines.map((l) => l.text.match(/now in: ([^·]+)$/)[1]));
  ok(/^2 notes: "Why demand slopes down"; "Market equilibrium" · from the chat "Econ 101" · topic: Supply and demand · now in: Economics$/.test(lines[1].text) && lines[1].refs.join() === "margin:chatgpt:econ#s1,margin:chatgpt:econ#s2", "sort: ...a line says its notes' titles, the chat, the topic and the folder now", lines[1].text);
  ok(/^"Momentum conservation" · asked: "What about momentum conservation\?" · from a web page, "Momentum explained" · now in: no folder$/.test(lines[7].text), "sort: ...one note alone says what you asked too; a web page says so", lines[7].text);
  {
    const many = F.gather({ "margin:claude:x": { chatTitle: "X", notes: ["a", "b", "c", "d", "e"].map((id) => note(id, "Biology", "Cells", `Cell ${id}`)) } }, null);
    ok(/^5 notes: "Cell \w"; "Cell \w"; "Cell \w" and 2 more · /.test(SO.groups(many)[0].text), "sort: ...a big group names three and counts the rest", SO.groups(many)[0].text);
  }
  const small = SO.chunks(lines, 250);
  ok(small.length > 1 && small.flat().length === 8 && small.flat().every((l, i) => l === lines[i]) && small.every((c) => c.length === 1 || c.reduce((a, l) => a + l.text.length + 8, 0) <= 250), "sort: more than fits in one request goes in the next, in order", small.map((c) => c.length));
  ok(SO.chunks(lines).length === 1, "sort: ...a usual number of notes is one request");
  const pr = SO.prompt(names, lines);
  ok(pr.startsWith("Sort my study notes into these folders: Thermodynamics, Microeconomics, Dynamics.") && /\n- 1: Thermodynamics\n- 2: none\n/.test(pr) && /\nMy notes:\n1\. "Price elasticity"/.test(pr) && /\n8\. "Momentum conservation"/.test(pr) && !/\n9\. /.test(pr), "sort: the request names your folders, shows how to answer, then the numbered lines", pr.slice(0, 300));

  // the AI's answer, however it's written
  const three = ["Thermodynamics", "Dynamics", "Physics 2"];
  const ans = (txt, n = 4) => Object.fromEntries(SO.parse(txt, three, n));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(ans("- 1: Thermodynamics\n- 2: dynamics\n- 3: none\n- 4: Physics 2"), { 1: "Thermodynamics", 2: "Dynamics", 3: "", 4: "Physics 2" }), "sort: reads the answer as asked (a name whatever its case, none)", ans("- 1: Thermodynamics\n- 2: dynamics\n- 3: none\n- 4: Physics 2"));
  ok(same(ans("1: Thermodynamics 2: Dynamics 3: none"), { 1: "Thermodynamics", 2: "Dynamics", 3: "" }), "sort: ...lines run together into one (a chat site's page)");
  ok(same(ans("**1:** Thermodynamics\n**2.** Dynamics\n```\n3) Thermodynamics\n```"), { 1: "Thermodynamics", 2: "Dynamics", 3: "Thermodynamics" }), "sort: ...numbers in bold, a code block");
  ok(same(ans('1. "Entropy as disorder" → Thermodynamics\n2. Lever arm: Dynamics (it\'s about torque)'), { 1: "Thermodynamics", 2: "Dynamics" }), "sort: ...a line that says more around the name");
  ok(same(ans("- 1: Thermodynamics\n- 1: Dynamics\n- 9: Dynamics\n- 2: Biology\n- 3: Dynamics or Thermodynamics?"), { 1: "Thermodynamics", 3: "Dynamics" }), "sort: ...the first answer for a number wins; a number it wasn't asked or a name you didn't give: left where it is");
  ok(same(ans("Here you go:\n\n1. Thermodynamics\n2. none\n\nLet me know!", 2), { 1: "Thermodynamics", 2: "" }) && SO.parse("", three, 3).size === 0, "sort: ...words around the list don't matter");
  ok(SO.covered(lines, new Map([[2, "Microeconomics"], [5, "Thermodynamics"]])) === 4, "sort: how many notes the lines answered so far hold");

  // what Keep writes, and how it comes out
  const answer = "- 1: Microeconomics\n- 2: Microeconomics\n- 3: Thermodynamics\n- 4: none\n- 5: Thermodynamics\n- 6: Thermodynamics\n- 7: Dynamics\n- 8: Dynamics";
  const picks = {};
  SO.parse(answer, names, lines.length).forEach((name, n) => lines[n - 1].refs.forEach((r) => (picks[r] = name)));
  const p = SO.plan(all, null, names, picks);
  ok(same(p.renames.map((r) => r.join(">")).sort(), ["Economics>Microeconomics", "Heat>Thermodynamics"]), "sort: a folder whose notes all go to one of your names is renamed to it", p.renames);
  ok(same(p.moves.map((m) => `${m[1]}>${m[2]}`).sort(), ["e1>Thermodynamics", "e2>Thermodynamics", "h1>Thermodynamics", "m1>Dynamics", "t1>Dynamics", "t2>Dynamics"]), "sort: ...a folder that splits, and notes without one, move note by note", p.moves.map((m) => `${m[1]}>${m[2]}`));
  const kept = SO.apply(null, p);
  const after = F.gather(all, kept);
  const where = (id, list = after) => list.find((it) => it.id === id).folder;
  ok(same(F.list(after).map((x) => `${x.name}:${x.count}`), ["Dynamics:3", "History:1", "Microeconomics:3", "Thermodynamics:5"]), "sort: kept, your notes are in your folders (and one that fits none stays where it was)", F.list(after).map((x) => `${x.name}:${x.count}`));
  ok(all["margin:claude:thermo"].notes[0].subject === "Physics" && !("folder" in all["margin:claude:thermo"].notes[0]), "sort: ...without a note being rewritten");
  {
    const more = { ...all, "margin:gemini:heat2": { chatTitle: "More heat", notes: [note("q3", "Heat", "", "Radiation")] }, "margin:chatgpt:econ2": { chatTitle: "Econ 102", notes: [note("s3", "economics", "", "Monopoly")] } };
    ok(where("q3", F.gather(more, kept)) === "Thermodynamics" && where("s3", F.gather(more, kept)) === "Microeconomics", "sort: ...and new notes on a renamed folder's subject go to your folder too");
  }
  const res = SO.result(before, after, names);
  ok(same(res.names.map((x) => [x.name, x.count, x.already, x.from]), [["Thermodynamics", 5, 0, [["Physics", 3], ["Heat", 2]]], ["Microeconomics", 3, 0, [["Economics", 3]]], ["Dynamics", 3, 0, [["Physics", 2], ["", 1]]]]) && same(res.stay, [["History", 1]]) && res.moved === 11 && res.total === 12, "sort: the preview says what goes where, from which folders, and what stays", res);
  ok(res.names[2].moved.map((m) => `${m.it.id}<${m.from}`).sort().join() === "m1<,t1<Physics,t2<Physics", "sort: ...and which notes move, from where");
  {
    // a folder called like one of your names keeps its name (it isn't renamed away), and gets notes
    const phys = SO.courses("Physics, Thermodynamics");
    const pk = {};
    for (const it of before) pk[`${it.key}#${it.id}`] = it.folder === "Physics" ? "Thermodynamics" : it.id === "m1" ? "Physics" : "";
    const p2 = SO.plan(all, null, phys, pk);
    const a2 = F.gather(all, SO.apply(null, p2));
    ok(!p2.renames.some((r) => r[0] === "Physics") && where("e1", a2) === "Thermodynamics" && where("m1", a2) === "Physics", "sort: a folder already called like one of your names is never renamed away: it stays yours to fill", p2);
  }
  {
    // an old rename of one of your names: undone (your name is a folder again), a note that fits none stays put
    const f0 = F.rename(null, "Physics", "Science");
    const pk = { "margin:claude:thermo#e1": "Physics", "margin:claude:thermo#e2": "" };
    const a3 = F.gather(all, SO.apply(f0, SO.plan(all, f0, ["Physics"], pk)));
    ok(where("e1", F.gather(all, f0)) === "Science" && where("e1", a3) === "Physics" && where("e2", a3) === "Science" && where("t1", a3) === "Science", "sort: one of your names you'd renamed before is a folder again; notes that fit none stay where they were", [where("e1", a3), where("e2", a3), where("t1", a3)]);
  }
  ok(same(SO.apply({ names: { x: "Y" }, moved: {} }, { courses: "nope", renames: [[1, 2], "x"], moves: [["javascript:1", "a", "B"], null] }), { names: { x: "Y" }, moved: {} }), "sort: a damaged plan changes nothing");
}

// Share my findings (src/findings.js, IDEAS step 11): a chat's notes, or a session's, as a short
// summary for others: the line, the question, the key part of the answer
{
  const g = vm.createContext({ Date, Math, Number, String, Array, Set, Map, Object, URL, JSON, RegExp });
  for (const f of ["src/study.js", "src/md.js", "src/folders.js", "src/session-notes.js", "src/findings.js"]) vm.runInContext(read(f), g);
  const { MarginFindings: FI, MarginFolders: F, MarginSessionNotes: SN } = vm.runInContext("({ MarginFindings, MarginFolders, MarginSessionNotes })", g);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // the key part of an answer
  ok(same(FI.keyAnswer("The wall holds it level."), { text: "The wall holds it level.", cut: false }), "findings: a short answer, whole");
  const long = `${"Entropy measures how spread out energy is. ".repeat(4)}\n\nMore detail that only matters later. ${"And more. ".repeat(40)}`;
  ok(same(FI.keyAnswer(long), { text: "Entropy measures how spread out energy is. ".repeat(4).trim(), cut: true }), "findings: a long answer, its opening part (cut: the rest is left out)", FI.keyAnswer(long));
  const lead = "Here's why:\n\n- The wall can't move, so $y(0) = 0$.\n- It can't tilt, so $y'(0) = 0$.\n\nSo both constants vanish, and that's it.";
  ok(FI.keyAnswer(lead).text === "Here's why:\n\n- The wall can't move, so $y(0) = 0$.\n- It can't tilt, so $y'(0) = 0$.\n\nSo both constants vanish, and that's it.", "findings: an opening that only leads in brings what follows", FI.keyAnswer(lead));
  const runOn = `${"This sentence is about twenty words long, give or take a few, and it keeps on going like this. ".repeat(9)}`;
  const k = FI.keyAnswer(runOn);
  ok(k.cut && k.text.length <= FI.KEY_MAX && /going like this\.$/.test(k.text), "findings: a paragraph too long is cut at the end of a sentence", k.text.slice(-60));
  const mathy = `Since $\\delta = PL^3/3EI. $ holds ${"for every load and every length of the beam here. ".repeat(14)}`;
  {
    const t = FI.keyAnswer(mathy).text;
    ok((t.match(/\$/g) || []).length % 2 === 0 && /beam here\.$/.test(t), "findings: ...never inside a formula (a full stop in one isn't a sentence end)", t.slice(0, 80));
    const tight = FI.keyAnswer(`Since $\\delta = PL^3/3EI. ${"x ".repeat(400)}$ holds.`, 120).text;
    ok(!/3EI\.$/.test(tight), "findings: ...not even when it's the only full stop in reach", tight.slice(0, 80));
  }
  ok(FI.keyAnswer("Use this:\n\n```\nprint(1)\n```\n\nThat's all.").text.includes("```\nprint(1)\n```"), "findings: code stays whole");
  ok(FI.keyAnswer(`${"word ".repeat(300)}`).text.endsWith(" …"), "findings: no sentence end at all: cut between words, marked …");
  {
    // an answer that opens with something too long to take whole still gives its start
    const bigItem = FI.keyAnswer(`- ${"The first point goes on and on about the beam and the wall and the load. ".repeat(12)}\n- Second point.`);
    ok(bigItem.cut && bigItem.text.startsWith("- The first point") && bigItem.text.length <= FI.KEY_MAX && /load\.$/.test(bigItem.text), "findings: a list whose first point is too long: that point, cut at a sentence end", bigItem.text.slice(-50));
    const code = FI.keyAnswer(`\`\`\`python\n${Array.from({ length: 80 }, (_, i) => `x${i} = ${i} * 2  # step ${i}`).join("\n")}\n\`\`\`\n\nThat doubles each one.`);
    ok(code.cut && code.text.startsWith("```python\nx0 = 0 * 2") && code.text.endsWith("\n…\n```") && code.text.length <= FI.KEY_MAX && !/^\*\*|step 79/.test(code.text), "findings: long code: its first lines, marked …, the block closed", code.text.slice(-40));
    const big = `$$\n${"a_{1} + ".repeat(120)}b\n$$`;
    ok(FI.keyAnswer(`${big}\n\nSo it adds up.`).text === big, "findings: a long formula on its own lines can't be cut: whole, when it's the answer's start");
    ok(FI.keyAnswer(`The rule:\n\n${big}`).text === `The rule:\n\n${big}`, "findings: ...or when all before it only leads in to it");
    ok(FI.keyAnswer(`It adds up, as the sum shows.\n\n${big}`).text === "It adds up, as the sum shows.", "findings: ...and left out after something to read");
    const eg = FI.keyAnswer(`Some materials, e.g. glass, conduct heat badly. ${"Air in the gap does the rest of the work here. ".repeat(14)}`, 80).text;
    ok(eg === "Some materials, e.g. glass, conduct heat badly.", "findings: \"e.g.\" isn't the end of a sentence", eg);
    const intro = FI.keyAnswer(`Good question. ${"Here is the whole idea in a paragraph that is long enough on its own. ".repeat(3)}\n\nThe steps:\n\n${"Step text that is quite long and goes on. ".repeat(30)}`);
    ok(!/The steps:$/.test(intro.text) && intro.text.startsWith("Good question."), "findings: what leads in to a part left out isn't the end", intro.text.slice(-40));
    const leadIn = FI.keyAnswer(`${"A paragraph long enough to be the opening on its own, really. ".repeat(3)}Here is how:\n\n- First, fix the wall.\n- Then load it.`);
    ok(leadIn.text.endsWith("- First, fix the wall.\n- Then load it."), "findings: an opening that ends leading in (\"Here is how:\") brings what follows, however long it is", leadIn.text.slice(-60));
  }

  // a chat's findings
  const T = Date.UTC(2026, 11, 7, 15, 0);
  const chat = {
    chatTitle: "Beam bending",
    url: "https://claude.ai/chat/beam",
    notes: [
      { id: "b1", title: "Why the slope is zero", quote: "no deflection and no slope at the wall", importance: "key", createdAt: T - 2000, turns: [{ q: "Why is the slope zero?", a: "The wall holds it level." }, { q: "I don't get it", a: "Think of a shelf bracket." }] },
      { id: "b2", title: "", quote: "δ ∝ L³", createdAt: T - 1000, turns: [{ q: "Why the cube?", a: "Since $\\delta \\propto L^3$, doubling $L$ gives $8$ times." }] },
      { id: "b3", title: "Waiting", quote: "x", createdAt: T, turns: [{ q: "Busy?", a: "" }] },
    ],
  };
  const doc = FI.fromChat(chat, "margin:claude:beam");
  ok(doc.title === "Beam bending" && doc.from === "From a chat with Claude" && doc.notes.length === 2, "findings: a chat's notes with an answer, named as the chat, from which AI", doc);
  ok(same(doc.notes[0], { ref: "margin:claude:beam#b1", title: "Why the slope is zero", quote: "no deflection and no slope at the wall", q: "Why is the slope zero?", a: "The wall holds it level.", cut: false, full: "The wall holds it level.", key: true }), "findings: each note: the line, your question, the key answer (follow-ups left out), a key idea marked", doc.notes[0]);
  ok(doc.notes[1].title === "Why the cube?", "findings: a note without a title is called by its question");
  const mdText = FI.markdown(doc);
  ok(mdText.startsWith("# Beam bending\n\n_From a chat with Claude · ") && /· 2 findings_\n\n## 1\. Why the slope is zero ★\n\n> no deflection and no slope at the wall\n\n\*\*Why is the slope zero\?\*\*\n\nThe wall holds it level\.\n\n## 2\. Why the cube\?/.test(mdText) && /\n---\n_Made with Margin, notes beside your AI chats: \[Margin\]\(https:\/\/fakitson\.github\.io\/Margin\/\)_\n$/.test(mdText), "findings: as Markdown: title, where from, then each finding, Margin last", mdText);
  const tx = FI.text(doc, doc.notes.slice(1));
  ok(/^Beam bending\nFrom a chat with Claude, .+\n\n1\. Why the cube\?\n“δ ∝ L³”\nQ: Why the cube\?\nA: Since δ ∝ L³, doubling L gives 8 times\.\n\nMade with Margin/.test(tx) && !/\*\*|^#/m.test(tx), "findings: as plain text for a group chat (no marks, formulas as you'd type them), only the notes you left in", tx);
  const h = FI.html(doc);
  ok(/^<h1>Beam bending<\/h1>/.test(h) && /<blockquote>no deflection and no slope at the wall<\/blockquote><p><b>Why is the slope zero\?<\/b><\/p><p>The wall holds it level\.<\/p>/.test(h) && /Since δ ∝ L³, doubling L gives 8 times\./.test(h) && !/katex|\$/.test(h), "findings: as rich text for a document, formulas as you'd type them", h.slice(0, 300));
  ok(FI.fromChat({ title: "Rates", url: "https://www.example.com/rates", notes: [{ id: "w", turns: [{ q: "Why?", a: "Because." }] }] }, "margin-web:https://www.example.com/rates").from === "From reading a web page (example.com)", "findings: a web page's notes say which site");
  {
    // an answer's own headings and marks
    const marked = { title: "T", from: "From a chat with Claude", day: "7 December 2026", notes: [{ ref: "r", title: "Heat", quote: "", q: "Why?", a: "## Short answer\n\n**Air** is a poor conductor, see [the notes](https://example.com/n).\n\n```bash\n# not a heading\n```", cut: false, full: "", key: false }] };
    const m = FI.markdown(marked);
    ok(/\n\*\*Short answer\*\*\n/.test(m) && /\n# not a heading\n/.test(m) && !/\n## Short/.test(m), "findings: Markdown: an answer's own headings become bold lines (code left alone)", m);
    const t = FI.text(marked);
    ok(/A: Short answer\nAir is a poor conductor, see the notes \(https:\/\/example\.com\/n\)\./.test(t) && /# not a heading/.test(t) && !/\*\*/.test(t), "findings: plain text: no heading or bold marks, links spelled out (code left alone)", t);
  }

  {
    // lines of code you asked about
    const FENCE = "`".repeat(3);
    const lines = `${FENCE}\nif x < $a:\n    y = $b\n${FENCE}`;
    const coded = FI.fromChat({ chatTitle: "Code", notes: [{ id: "c1", quote: "`const $a = $('#b');`", createdAt: T, turns: [{ q: "Why $?", a: "It's jQuery." }] }, { id: "c2", quote: lines, createdAt: T, turns: [{ q: "And this?", a: "A check." }] }] }, "margin:claude:code");
    const [t, h, m] = [FI.text(coded), FI.html(coded), FI.markdown(coded)];
    ok(t.includes("\nconst $a = $('#b');\nQ: Why $?") && t.includes("\nif x < $a:\n    y = $b\nQ: And this?"), "findings: as plain text, code you asked about is as it was written", t);
    ok(h.includes("<blockquote><code>const $a = $(&#39;#b&#39;);</code></blockquote>") && h.includes("<code>if x &lt; $a:<br>&nbsp; &nbsp; y = $b</code>"), "findings: ...in a document too, line by line", h);
    ok(m.includes("> `const $a = $('#b');`\n") && m.includes(`> ${FENCE}\n> if x < $a:\n>     y = $b\n> ${FENCE}\n`), "findings: ...and as a Markdown file", m);
  }

  // a session's findings, across chats and AIs
  const all = {
    "margin:claude:beam": chat,
    "margin:chatgpt:gpt": { chatTitle: "Beam questions", notes: [{ id: "g1", title: "What EI means", quote: "EI", createdAt: T - 1500, turns: [{ q: "What is EI?", a: "The beam's bending stiffness." }] }] },
    "margin-web:https://example.com/beams": { title: "Beams explained", url: "https://example.com/beams", notes: [{ id: "w1", engine: "Gemini", title: "Cantilevers", createdAt: T - 500, turns: [{ q: "What is a cantilever?", a: "A beam held at one end only." }] }] },
  };
  const s = { id: "s", name: "Beams revision", startedAt: T - 3000, notes: [{ key: "margin:claude:beam", id: "b1", at: T - 2000 }, { key: "margin:chatgpt:gpt", id: "g1", at: T - 1500 }, { key: "margin:claude:beam", id: "b2", at: T - 1000 }, { key: "margin-web:https://example.com/beams", id: "w1", at: T - 500 }] };
  const sd = FI.fromSession(s, SN.notesOf(s, F.gather(all, null)));
  ok(sd.title === "Beams revision" && sd.from === "From a study session across 3 chats with Claude, ChatGPT and Gemini" && sd.notes.map((f) => f.ref.split("#")[1]).join() === "b1,g1,b2,w1", "findings: a session's notes from every chat, in the order you made them", sd);

  // a folder's findings
  const folders = { names: {}, moved: { "margin:claude:beam#b1": "Mechanics", "margin:claude:beam#b2": "Mechanics", "margin:chatgpt:gpt#g1": "Mechanics", "margin-web:https://example.com/beams#w1": "Mechanics" } };
  const its = F.gather(all, folders).filter((it) => it.folder === "Mechanics");
  const fd = FI.fromFolder("Mechanics", its.slice().reverse());
  ok(fd.title === "Mechanics" && fd.from === "From 2 chats and a web page with Claude, ChatGPT and Gemini" && fd.notes.map((f) => f.ref.split("#")[1]).join() === "b1,g1,b2,w1", "findings: a folder's notes from every chat, in the order you made them", fd);
  ok(FI.fromFolder("Empty", []).notes.length === 0 && FI.fromFolder("Empty", []).from === "From your notes", "findings: an empty folder: nothing to share");
}


// Asking Claude from a website: background.js asks claude-proxy.js, in a claude.ai tab. (On a clock of
// its own: an answer here takes minutes.)
{
  const askOnce = async ({ send, dead = false, twice = false }, minutes) => {
    let now = 0;
    let n = 0;
    const due = new Map();
    const later = (f, ms, again) => (due.set(++n, { f, at: now + (ms || 0), again }), n);
    const clock = { setTimeout: (f, ms) => later(f, ms), clearTimeout: (id) => due.delete(id), setInterval: (f, ms) => later(f, ms, ms), clearInterval: (id) => due.delete(id), Date: { now: () => now } };
    const settle = () => new Promise((r) => setImmediate(r));
    const heard = new Set();
    let inTab = null;
    const event = () => ({ addListener: () => {}, removeListener: () => {} });
    const tab = vm.createContext({ ...clock, console, chrome: { storage: { local: { get: async () => ({ sideChats: { _i: "a", "_i~1": "b", "_i~2": "c" } }), set: async () => {} } }, runtime: { sendMessage: async (m) => void heard.forEach((f) => f(m, { tab: { id: 7 } })), onMessage: { addListener: (f) => (inTab = f) } } } });
    vm.runInContext("var window = globalThis; window.top = window;", tab);
    tab.MarginClaude = { send: (o) => send(o, { now: () => now, wait: (ms) => new Promise((r) => clock.setTimeout(r, ms)) }) };
    vm.runInContext(`${read("src/models.js")}\n${read("src/claude-proxy.js")}`, tab);
    const relayed = [];
    const back = vm.createContext({
      ...clock, relay: (_, m) => relayed.push(m), toClaudeTab: async (_, m) => (dead || inTab(m, {}, () => {}), { ok: true }),
      chrome: { runtime: { onMessage: { addListener: (f) => heard.add(f), removeListener: (f) => heard.delete(f) } }, tabs: { onRemoved: event(), onUpdated: event() } },
    });
    const bg = read("src/background.js"); // (with the two lines it leans on)
    vm.runInContext(`${bg.match(/^const passOn = .*$/m)[0]}\n${bg.match(/^const viaProxy = .*$/m)[0]}\n${cut("askViaProxy", bg)}`, back);
    let end = null;
    back.askViaProxy({ reqId: "r", fullPrompt: "why?" }, { id: 1 }, 7).then(() => (end = `answered: ${relayed.at(-1).text}`), (e) => (end = `no: ${e.message}`));
    if (twice) await settle(), inTab({ type: "proxy-ask", reqId: "r", fullPrompt: "why?" }, {}, () => {});
    for (await settle(); !end && now < minutes * 60e3; await settle()) {
      const [id, t] = [...due].sort((a, b) => a[1].at - b[1].at)[0] || [];
      if (!t) break;
      now = Math.max(now, t.at);
      if (t.again) t.at += t.again;
      else due.delete(id);
      t.f();
    }
    return end;
  };
  const long = await askOnce({ send: async (o, { wait }) => (await wait(5 * 60e3), { text: "a long one", convId: o.convId }) }, 8);
  ok(long === "answered: a long one", "websites: an answer Claude writes for five minutes comes too", long);
  const busy = await askOnce({ send: async (o, { now }) => { if (now() < 90e3) throw Object.assign(new Error("busy"), { status: 409 }); return { text: "at last" }; } }, 8);
  ok(busy === "answered: at last", "websites: all of Claude's side chats are busy for a while: your question waits", busy);
  let asks = 0;
  const again = await askOnce({ twice: true, send: async (o, { wait }) => (asks++, await wait(60e3), { text: "once", convId: o.convId }) }, 8);
  ok(again === "answered: once" && asks === 1, "websites: a question sent again while Claude is at it isn't asked twice", { again, asks });
  const dead = await askOnce({ dead: true }, 8);
  ok(dead === "no: timeout", "websites: a claude.ai tab that gives no sign of life isn't waited for", dead);
}

// ---------- animations ----------
// A busy browser starts an animation a moment late. Until then it has to show where it begins, or what
// glides jumps to its end for one frame and back (seen in 1 of 10 questions on a slow computer).
{
  const bare = [];
  for (const f of fs.readdirSync(path.join(here, "../src")).filter((f) => f.endsWith(".js"))) {
    const s = read(`src/${f}`);
    for (const m of s.matchAll(/\.animate\(.*/g)) if (!/fill: [^}]*"(backwards|both)"/.test(m[0])) bare.push(`${f}: ${m[0].slice(0, 90)}`);
    for (const m of s.matchAll(/fill: "forwards"/g)) bare.push(`${f}: ${m[0]}`);
    for (const m of s.matchAll(/animation: (?:chip|pop|compose-in|settle|up|drop|fade|box-in|ask-in|dot-in|card-in|toast-in) [^;]*;/g)) if (!/ (backwards|both);/.test(m[0])) bare.push(`${f}: ${m[0]}`);
  }
  ok(!bare.length, "what glides or fades in shows where it begins until it starts", bare);
}
