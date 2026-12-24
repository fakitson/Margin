// What the AI gets of a chat (src/context.js), without a browser: finding your line in the site's own
// copy, telling which message is which, remembering what a page that shows only a part has shown,
// and what goes along of a chat that's too long.
// Run: node test/unit-context.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${extra !== undefined && !cond ? ` (${JSON.stringify(extra).slice(0, 500)})` : ""}`);
  if (!cond) process.exitCode = 1;
};
const box = vm.createContext({ window: {}, console });
vm.runInContext(fs.readFileSync(path.join(here, "..", "src/context.js"), "utf8"), box, { filename: "context.js" });
const C = box.window.MarginContext;
const me = (text, more) => ({ role: "user", text, ...more });
const ai = (text, more) => ({ role: "assistant", text, ...more });

// ---------- your line in the site's text ----------
{
  const md = "Intro.\n\n## Boundary terms\n\nThe **key step** is that the *boundary terms* vanish because $u(0) = u(L) = 0$.\n\n- So $C_1 = 0$ and\n- $\\kappa = \\frac{EI}{GAL^2}$ stays.\n\n```python\nfor i in range(10):\n    v = np.cumsum(theta) * (L / n)\n```\n";
  const at = (q, words) => C.quoteAt(md, q) === md.indexOf(words);
  ok(at("The key step is that the boundary terms vanish because $u(0) = u(L) = 0$.", "The **key"), "your line is found in the site's Markdown (bold, italics, formulas)");
  ok(at("v = np.cumsum(theta) * (L / n)", "v = np"), "...a line of code too");
  ok(at("$\\kappa = \\frac{EI}{GAL^2}$ stays.", "\\kappa = \\frac") || at("$\\kappa = \\frac{EI}{GAL^2}$ stays.", "$\\kappa"), "...and one that starts with a formula");
  ok(C.quoteAt(md, "κ = EI/GAL² stays, whatever the load on this beam is, because $u(0) = u(L) = 0$") !== 0 && C.quoteAt(md, "nothing like this is in there at all") === -1, "...and it says so when it isn't there");
  const long = `${"filler words here. ".repeat(400)}Die Schubkorrektur für den Balken folgt aus der Energie, nicht aus dem Gleichgewicht.${" more filler.".repeat(300)}`;
  ok(C.quoteAt(long, "drawn in another way — Schubkorrektur für den Balken folgt aus der Energie, nicht aus dem Gleichgewicht.") > 7000, "...also when only its middle or its end reads the same");
}

// ---------- which message is which ----------
{
  const words = (n, seed) => Array.from({ length: n }, (_, i) => `w${(seed * 7919 + i * 104729) % 99991}`).join(" ");
  const all = [];
  for (let i = 0; i < 40; i++) all.push(me(`Question ${i}: ${words(12, i)}?`), ai(`**Answer ${i}.** ${words(120, i + 1000)}\n\nThat's all for this step.`));
  const page = (m) => ({ role: m.role, text: m.text.replace(/\*\*/g, "") });
  // the page shows messages 30 to 37 of 80
  const win = all.slice(30, 38).map(page);
  ok(win.every((_, k) => C.indexIn(all, win, k) === 30 + k), "each message on the page is found in the site's copy by what it says");
  let j = C.join(all, win, 3);
  ok(j.msgs === all && j.mark === 33, "...so the answer you asked about is marked, wherever the page has scrolled to", j.mark);
  // the chat went on since that copy
  const late = [...all.slice(76).map(page), me("One more: " + words(8, 555)), ai("Half an answ")];
  j = C.join(all, late, 5);
  ok(j.msgs.length === 82 && j.mark === 81 && j.msgs[80].text.startsWith("One more"), "what was said since that copy goes behind it", [j.msgs.length, j.mark]);
  j = C.join(all, late, 1);
  ok(j.msgs.length === 82 && j.mark === 77, "...also when you ask about an answer before that", [j.msgs.length, j.mark]);
  // you edited message 60: what came after it is gone
  const edited = [...all.slice(56, 60).map(page), me("Something else: " + words(9, 77)), ai("A new answer: " + words(80, 78))];
  j = C.join(all, edited, 5);
  ok(j.msgs.length === 62 && j.mark === 61 && !j.msgs.some((m) => m.text === all[70].text), "a message you changed: the old rest of the chat doesn't go along", [j.msgs.length, j.mark]);
  // the copy came while the answer was being written
  const half = [...all.slice(0, 41), ai(all[41].text.slice(0, 300))];
  j = C.join(half, all.slice(36, 42).map(page), 5);
  ok(j.msgs.length === 42 && j.mark === 41 && j.msgs[41].text.length > 700 && !C.has(half, all.slice(36, 42).map(page), 5), "an answer the copy has only the beginning of: the page's is taken", [j.msgs.length, j.mark, j.msgs[j.mark].text.length]);
  // an answer that's a drawing: the page shows its card
  const doc = all.map((m, i) => (i === 35 ? ai(`[Document: Beam]\n${words(400, 9)}`) : m));
  const card = all.slice(32, 38).map((m, i) => (i === 3 ? ai("Beam Document") : page(m)));
  j = C.join(doc, card, 3);
  ok(j.msgs === doc && j.mark === 35, "an answer that's a document on the side is told by its neighbours", j.mark);
  j = C.join(doc, card.slice(0, 4), 3);
  ok(j.msgs === doc && j.mark === 35, "...also as the last one the page shows", [j.msgs.length, j.mark]);
  // one that's drawn in quite another way: the copy's, if that was made after it; else what you see
  // (you may have had it written again since)
  const drawn = [...all.slice(30, 35).map(page), ai("Nothing of what it says is written like this in the copy, not one stretch of it, and that goes on for a good while longer, as answers do when there is something to explain.")];
  j = C.join(all.slice(0, 36), drawn, 5, true);
  ok(j.msgs.length === 36 && j.mark === 35 && j.msgs[35] === all[35], "...or one that's drawn in another way", [j.msgs.length, j.mark]);
  j = C.join(all.slice(0, 36), drawn, 5);
  ok(j.msgs.length === 36 && j.mark === 35 && j.msgs[35] === drawn[5], "an answer you had written again: the one you see", [j.msgs.length, j.mark]);
  // short ones that read the same
  const dup = [me("Go on"), ai("Sure. " + words(60, 1)), me("Go on"), ai("Sure. " + words(60, 2)), me("Go on"), ai("Sure. " + words(60, 3))];
  ok([0, 1, 2, 3].every((k) => C.indexIn(dup, dup.slice(0, 4), k) === k), "\"Go on\" said three times: told apart by what's next to it", [0, 1, 2, 3].map((k) => C.indexIn(dup, dup.slice(0, 4), k)));
  ok(C.indexIn([ai("x", { ids: ["a"] }), ai("y", { ids: ["b", "c"] })], [ai("zzz", { ids: ["c"] })], 0) === 1, "an id decides, when the page has one");
  j = C.join([me("another chat"), ai("entirely")], win, 3);
  ok(j.msgs === win && j.mark === 3, "nothing in common: what you see counts");
}

// ---------- what the page has shown ----------
// A page like today's: only a few messages are in it, new elements each time, and it can keep the last one.
{
  let bad = null;
  let holes = 0;
  let runs = 0;
  const rnd = ((s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff))(42);
  const say = ["Go on", "ok", "Why?", "Thanks"];
  for (let trial = 0; trial < 400 && !bad; trial++) {
    let n = 0;
    const write = (role) => ({ role, text: role === "user" && rnd() < 0.2 ? say[Math.floor(rnd() * say.length)] : `${role} ${trial} ${n} ${Math.floor(rnd() * 1e9)}`, id: `m${n++}` });
    let chat = [];
    for (let i = 0; i < 30; i++) chat.push(write("user"), write("assistant"));
    const ids = trial % 2 === 0; // (half the sites give each message an id)
    const pin = trial % 3 === 0; // (some keep the last answer in the page)
    const els = new Map();
    const same = (a, b) => a.el === b.el || (a.role === b.role && (ids ? a.id === b.id : a.text === b.text));
    let known = [];
    let [from, size, shift] = [52, 8, 0];
    for (let step = 0; step < 40; step++) {
      const r = rnd();
      size = 4 + Math.floor(rnd() * 8);
      if (r < 0.1) shift += 300; // (the site loads older ones above)
      else if (r < 0.45) from -= Math.floor(rnd() * 5);
      else if (r < 0.75) from += Math.floor(rnd() * 7);
      else if (r < 0.82) from = Math.floor(rnd() * chat.length); // a jump
      else if (r < 0.9) {
        // you change a message on the screen: what came after it is gone, and the page is at the end now
        const i = from + Math.floor(rnd() * 4);
        const u = chat[i] && chat[i].role === "user" ? i : i - 1;
        if (u > 2 && chat[u]) (chat = [...chat.slice(0, u), write("user"), write("assistant")]), (from = chat.length - size);
      } else if (r < 0.95) (chat = [...chat, write("user"), write("assistant")]), (from = chat.length - size);
      from = Math.max(0, Math.min(chat.length - 2, from));
      const win = [];
      for (let i = from; i < Math.min(chat.length, from + size); i++) win.push(i);
      if (pin && win.at(-1) < chat.length - 1) win.push(chat.length - 1);
      for (const [m] of els) if (!win.some((i) => chat[i] === m)) els.delete(m); // (out of the page: a new element next time)
      const now = win.map((i) => {
        if (!els.has(chat[i])) els.set(chat[i], {});
        return { ...chat[i], el: els.get(chat[i]), then: null, pos: shift + 100 * i + rnd() * 40 };
      });
      known = C.stitch(known, now, same, { near: (i) => win[i + 1] === win[i] + 1, reach: (m) => (ids || m.text.length > 9 ? Infinity : 60) });
      const was = known.filter((k) => now.some((w) => w.el === k.el));
      // what's kept is right: each once, those of the chat in its order, and a hole is known as one
      const place = known.map((k) => chat.findIndex((m) => m.id === k.id));
      const inChat = place.filter((p) => p >= 0);
      if (was.length !== now.length) bad = { trial, step, why: "one in the page is missing or doubled" };
      const long = known.filter((k) => ids || k.text.length > 9); // (a lone "ok" can't be told from another until its neighbours show)
      if (new Set(long.map((k) => k.id)).size !== long.length) bad = { trial, step, why: "one is there twice" };
      if (inChat.some((p, i) => i && p < inChat[i - 1])) runs++;
      known.forEach((k, i) => {
        if (k.then && place[i] >= 0 && place[i + 1] !== place[i] + 1) bad = { trial, step, why: "says two are next to each other that aren't", place, i };
        if (!k.then) holes++;
      });
    }
  }
  ok(!bad, "what the page has shown so far is put together right, whatever it takes out and puts back", bad);
  ok(runs <= 16000 * 0.03 && holes > 0, "...in the order of the chat (all but after far jumps back and forth)", runs);
}

// ---------- what's new since a note last looked ----------
{
  const chat = [me("First question"), ai("First answer, quite long. " + "x y z ".repeat(30)), me("Go on"), ai("Second answer. " + "a b c ".repeat(30))];
  const heard = C.heardOf(chat);
  ok(C.since(chat, heard).length === 0, "nothing new: nothing is sent again");
  const more = [...chat, me("Go on"), ai("Third answer. " + "d e f ".repeat(30))];
  ok(C.since(more, heard).length === 2 && C.since(more, heard)[1].text.startsWith("Third"), "what was said since, even after the same words of yours", C.since(more, heard).length);
  ok(C.since(more.slice(2), heard).length === 2, "...also when the page has let go of the beginning");
  const early = C.heardOf([...chat.slice(0, 3), ai("Second an")]);
  ok(C.since(chat, early).length === 1 && C.since(more, early).length === 3, "an answer that was still being written then goes along whole", [C.since(chat, early).length, C.since(more, early).length]);
  const said = C.heardOf([me("how long is it?"), ai("[a table]")]);
  ok(C.since([me("how long is it?"), ai("Length, in metres: 2.0. Load, in newtons: 1000. And so on, for a whole page of this.")], said).length === 0, "an answer that reads otherwise in the site's copy isn't told twice");
  ok(C.since([me("other"), ai("chat")], heard) === null, "a chat without that message: it can't be told");
}

// ---------- the same thing, written another way ----------
{
  const has = (a, b, k) => C.termsOf(a).has(k) && C.termsOf(b).has(k);
  ok(has("\\(\\kappa\\) is small", "why is κ small?", "kappa"), "\\kappa and κ are one symbol");
  ok(has("$C_{1} = 0$", "what is C_1", "C_1") && C.termsOf("$C_{1} = 0$").has("C_1="), "C_{1} and C_1 too, and it's seen where it's defined");
  ok(has("the beams", "a beam", "beam") && has("4,2 kN", "4.2 kN", "#4.2") && has("café", "cafe", "cafe"), "beams and beam, 4,2 and 4.2, café and cafe");
  ok(C.termsOf("def scale_rows(x):").has("scale_rows=") && C.termsOf("scale_rows(m)").has("scale_rows"), "a function's name, and where it's written");
  ok(C.termsOf("弯矩是什么").has("弯矩"), "Chinese, which has no spaces");
}

// ---------- a long chat, cut down ----------
const { MARK } = C;
{
  const msgs = Array.from({ length: 41 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `text of message ${i} ${"x ".repeat(400)}` }));
  const all = C.transcript(msgs.slice(0, 4), 1, 1e6);
  ok(all.startsWith("## Me\n\n") && all.includes(`## You${MARK}`) && all.split("## ").length === 5, "a chat that fits goes along whole, in order, with the answer marked");
  const cap = 12000;
  const t = C.transcript(msgs, 21, cap);
  ok(t.length <= cap, "a long one is never longer than the cap", t.length);
  ok(t.includes(MARK) && t.includes("text of message 21"), "the answer you asked about is always in it");
  ok(t.includes("text of message 0"), "...how the chat began");
  ok(t.includes("text of message 20") && t.includes("text of message 22"), "...and the messages right around it");
  ok(/\[… \d+ messages left out/.test(t) && !t.includes(`text of message 10 ${"x ".repeat(40)}`), "what's left out is said, not silently dropped");
  ok(/- Me: text of message \d+ /.test(t) && /- You: text of message \d+ /.test(t), "...and outlined in a line each");
  const order = [...t.matchAll(/text of message (\d+)/g)].map((m) => +m[1]);
  ok(order.every((n, i) => !i || n > order[i - 1]), "messages stay in order", order);
  const long = `Intro line. ${"filler ".repeat(2000)}THE LINE YOU **ASKED** ABOUT is here. ${"more ".repeat(2000)}`;
  const kept = C.transcript([me("q"), ai(long)], 1, 8000, { quote: "THE LINE YOU ASKED ABOUT is here." });
  ok(kept.includes("Intro line.") && kept.includes("THE LINE YOU **ASKED** ABOUT") && kept.length <= 8000, "a huge answer keeps its start and the part around your line", kept.length);
  const script = `Here it is:\n\n\`\`\`python\n${"x = step(x)\n".repeat(1500)}    v = np.cumsum(theta) * (L / n)\n${"y = step(y)\n".repeat(300)}\`\`\``;
  const near = C.transcript([me("q"), ai(script)], 1, 8000, { quote: "v = np.cumsum(theta) * (L / n)" });
  ok(near.includes("\n    v = np.cumsum(theta) * (L / n)\n") && near.length <= 8000, "...and so does one with a long script, around your line of code", near.length);
  for (const c of [3000, 6000, 12000]) ok(C.transcript(msgs, 31, c).length <= c, `never longer than ${c}`, C.transcript(msgs, 31, c).length);
  const one = C.transcript([ai("y".repeat(20000))], 0, 4000);
  ok(one.length <= 4000 && one.includes("[…]"), "one huge answer is cut too", one.length);
  const files = C.transcript([me("see file", { files: [{ name: "hw.pdf", text: "Problem 3" }], media: [{ kind: "picture", name: "a.png" }], pictures: 0 })], -1, 1e6);
  ok(files.includes("[file I attached: hw.pdf]\nProblem 3") && files.includes("[picture I attached: a.png]"), "files you attached go along");
  ok(C.transcript([me("a"), ai("b", { gap: true })], 1, 1e6).includes("missing"), "a hole in what the page has shown is said");
}
{
  // sixty exchanges on many things; what a question near the end needs was said long before it
  const topics = "cooking pasta,the French Revolution,sorting algorithms,houseplants,jazz chords,tax forms,marathon training,black holes,sourdough bread,chess openings".split(",");
  const talk = (i) => `Let's look at ${topics[i % 10]} (part ${i}). ${`One thing about ${topics[i % 10]} is that it rewards patience and careful preparation, more than people expect. `.repeat(14)}`;
  const msgs = [];
  for (let i = 0; i < 60; i++) msgs.push(me(`Tell me more about ${topics[i % 10]}, number ${i}`), ai(talk(i)));
  msgs[9].text += "\n\nLet $\\kappa = \\frac{EI}{GAL^2}$ be the shear flexibility: it compares bending with shear.";
  msgs[24].text = "For my beam use L = 4.2 m and a point load of 12 kN at midspan, please.";
  msgs[61].text += "\n\n```python\ndef clip_rows(m, limit):\n    return [min(r, limit) for r in m]\n```";
  msgs[113].text = "Now the deflection. Since κ is about 0.02 here, we can drop the shear term.\n\nThe midspan moment is $M = \\frac{PL}{4}$.\n\nThen call `clip_rows(result, 5)` to finish.";
  const about = (quote, question) => C.transcript(msgs, 113, 24000, { quote, line: quote, question });
  const a = about("Since κ is about 0.02 here, we can drop the shear term.", "what is kappa again?");
  ok(a.length <= 24000 && a.includes("be the shear flexibility"), "a symbol explained 100 messages ago goes along with your question about it", a.length);
  ok(about("The midspan moment is $M = \\frac{PL}{4}$.", "How much is that for my beam?").includes("12 kN at midspan"), "...and so do the numbers you gave");
  ok(about("Then call `clip_rows(result, 5)` to finish.", "What does this do?").includes("def clip_rows(m, limit):"), "...and the function that line uses");
  ok(a.includes("part 55") && /number 0\b/.test(a), "...with the messages around it and how the chat began");
  // what you said at the start and what you asked to keep to (no word of it is in the line you ask about)
  const said = msgs.map((m, i) => (i === 1 ? ai("Got it: a miss costs sixty times as much as a false alarm, so we count euros.") : i === 40 ? me("One thing: here a moment counts as positive when it bends the beam down. Please stick to that.") : m));
  const b = C.transcript(said, 113, 24000, { quote: "The midspan moment is $M = \\frac{PL}{4}$.", line: "The midspan moment is $M = \\frac{PL}{4}$.", question: "why is this moment positive?" });
  ok(b.includes("sixty times as much") && b.includes("counts as positive when"), "...what was settled at the start, and what you asked to keep to", b.length);
  // a short answer goes along whole, with the short question it was to
  const part = msgs.map((m, i) => (i === 30 ? me("How stiff is it?") : i === 31 ? ai(`Here's how $\\kappa$ enters.\n\n${"The bending part comes first. ".repeat(12)}\n\n- so it's 0.02 for steel`) : m));
  const c = C.transcript(part, 113, 24000, { quote: "Since κ is about 0.02 here, we can drop the shear term.", line: "Since κ is about 0.02 here, we can drop the shear term.", question: "what is kappa again?" });
  ok(c.includes("How stiff is it?") && c.includes("so it's 0.02 for steel"), "...a short answer whole, with your question it was to");
  const wide = msgs.map((m) => ({ ...m, text: "这一步我们先计算弯矩,然后再代入边界条件得到常数。".repeat(20) }));
  ok(C.roomFor(wide, 60000) < 24000 && C.roomFor(msgs, 60000) > 58000, "a chat in Chinese gets less characters: they take more room", [C.roomFor(wide, 60000), C.roomFor(msgs, 60000)]);
}
{
  // passages: all of the text, cut between lines only
  const text = `# Title\n\n${"A paragraph of some length here. ".repeat(12)}\n\n- one\n- two\n\n\`\`\`js\n${"const x = 1;\n".repeat(60)}\`\`\`\n\n${"Long line without a break. ".repeat(200)}\n\nEnd.`;
  const p = C.passagesOf(text);
  const solid = (s) => s.replace(/\s+/g, "");
  ok(solid(p.map((x) => text.slice(x.from, x.to)).join("")) === solid(text), "a message in passages: nothing is lost");
  ok(p.every((x) => x.to - x.from <= 2000) && p.length > 5, "...none too long", p.map((x) => x.to - x.from));
}
