// What the AI gets to read of a PDF (src/pdf-text.js), no browser: every slide's title, without what stands on
// every page, your part marked, and of a long one the pages that matter for your question.
// Run: node test/unit-pdf-text.mjs
import { glance, titlesOf, isSlides, tidied, placeOf, lecture, partOf, spell } from "../src/pdf-text.js";

const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && extra !== undefined ? `  ${JSON.stringify(extra).slice(0, 600)}` : ""}`);
  if (!c) process.exitCode = 1;
};
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);

// words on a page, as PDF.js hands them over: [text, size, x, how far down, font]
const SLIDE = { width: 960, height: 540, transform: [1, 0, 0, -1, 0, 540] };
const SHEET = { width: 595, height: 842, transform: [1, 0, 0, -1, 0, 842] };
const items = (view, list) => list.map(([str, size, x, y, fontName = "f1"]) => ({ str, transform: [size, 0, 0, size, x, view.height - y], width: str.length * size * 0.5, height: size, fontName, hasEOL: true }));
const page = (view, ...list) => glance(items(view, list), view);
const foot = () => ["Data course", 12, 40, 520];

// ---------- letters older LaTeX hides ----------
{
  const say = (...list) => spell(list.map(([str, fontName]) => ({ str, fontName })), { text: new Set(), old: new Set() }).map((i) => i.str);
  same(say(["The de\x1cnition of e\x1bect, su\x1ecient", "a"]), ["The definition of effect, sufficient"], "older LaTeX: the joined letters fi, ff, ffi are read");
  same(say(["\x10walk up\x11, pages 3\x155", "a"], ["De\x0cne every word", "b"]), ["“walk up”, pages 3–5", "Define every word"], "...its quotes and dashes, and the still older fonts");
  same(say(["Begri\x1b, groÿ", "a"], ["Louÿs lived there", "b"]), ["Begriff, groß", "Louÿs lived there"], "...the German ß, and a real ÿ stays");
  same(say(["text of the page", "a"], ["\x12", "m"], ["x\x0c", "m"]), ["text of the page", "\x12", "x\x0c"], "...in a formula's own fonts nothing is touched");
}

// ---------- titles ----------
{
  const deck = [
    page(SLIDE, ["Descriptive statistics", 44, 300, 260], ["Week 2 of the data course", 20, 300, 310], foot()),
    page(SLIDE, ["Mean, median and mode", 32, 40, 60], ["The mean is the sum divided by the number of values", 18, 60, 130], ["The median is the one in the middle of the row", 18, 60, 160], foot()),
    page(SLIDE, ["A very long title that needs", 32, 40, 50], ["two lines on its slide", 32, 40, 88], ["Some words about it, in the size of the text", 18, 60, 160], foot()),
    page(SLIDE, ["Text that comes first, above all the rest of the slide", 18, 60, 30], ["The boxplot", 32, 40, 70], ["It shows five numbers at once, for a quick look", 18, 60, 160], foot()),
    page(SLIDE, ["1", 18, 60, 300], ["2", 18, 90, 300], foot()),
  ];
  const t = titlesOf(deck);
  ok(isSlides(deck), "wide pages with few words are slides");
  same(t[0], "Descriptive statistics", "a deck's first slide: its big line in the middle is its title");
  same(t[1], "Mean, median and mode", "a slide's title is its biggest line at the top");
  same(t[2], "A very long title that needs two lines on its slide", "a title on two lines is one title");
  same(t[3], "The boxplot", "...the biggest one, not the first one");
  same(t[4], "", "no title there: none is made up");
}
{
  const text = (y) => ["A line of a paper's text, as long as such lines are in one column of it.", 10, 60, y];
  const paper = [
    page(SHEET, ["A small study of sales", 18, 60, 80], text(140), text(152), ["1 Introduction", 13, 60, 200], text(230), text(242)),
    page(SHEET, text(80), text(92), ["2.1. Data processing", 10, 60, 130, "bold"], text(160), text(172)),
    page(SHEET, text(80), text(92), text(104), text(116), ["ΔS = ∫ dQ/T ≥ 0", 16, 200, 300]),
  ];
  const t = titlesOf(paper);
  ok(!isSlides(paper), "a paper's pages aren't slides");
  ok(/A small study of sales/.test(t[0]) && /1 Introduction/.test(t[0]), "a paper: its headings are what a page is called", t);
  same(t[1], "2.1. Data processing", "...also a numbered one no bigger than the text, by its other font");
  same(t[2], "", "...a formula set big is no heading, and a page without one has none");
  same(titlesOf(paper, [{ title: "Methods", level: 0, page: 2 }])[1], "Methods", "a PDF with a table of contents: what it says there");
}
{
  const deck = Array.from({ length: 10 }, (_, i) => page(SLIDE, ["Foundations of Data", 30, 40, 40], [`Topic number ${"abcdefghij"[i]}`, 26, 40, 90], ["Words about it in the size of the text on this slide", 16, 60, 200]));
  same(titlesOf(deck)[3], "Topic number d", "a big line that stands on every slide (the course) is no title");
}

{
  const deck = Array.from({ length: 8 }, (_, i) => page(SLIDE, [`Exercise ${i + 1}`, 30, 40, 40], [`Compute the mean of these ${i + 4} numbers, and then the median`, 18, 60, 200]));
  same(titlesOf(deck)[4], "Exercise 5", "Exercise 1, Exercise 2, …: every slide keeps its own title");
}

// ---------- without what stands on every page ----------
{
  const texts = Array.from({ length: 8 }, (_, i) => `Topic ${"abcdefgh"[i]}\nWords about it: ${i * 3 + 2} of them\nStatistics course · Week 2\n${i + 1} / 8`);
  const t = tidied(texts);
  const feet = tidied(Array.from({ length: 8 }, (_, i) => `Topic ${"abcdefgh"[i]}\nMore words\nEven more\nLinear algebra · ${i + 14}`));
  ok(feet[0].endsWith("Linear algebra · 14") && feet.slice(1).every((x) => !/Linear algebra/.test(x)), "...also when the number stands with the course's name", feet);
  const exam = Array.from({ length: 8 }, (_, i) => `Question ${i + 1} (10 points)\nSomething about it\nand more\nand more still ${"abcdefgh"[i]}\nto the end ${"abcdefgh"[i]}\nof it ${"abcdefgh"[i]}`);
  same(tidied(exam), exam.map((x, i) => (i ? x.replace("Something about it\nand more\n", "") : x)), "Question 3 at the top of a page stays: that's no page number");
  ok(!/\d \/ 8/.test(t.join("\n")), "page numbers in the foot are gone (they'd read as the wrong slide)", t);
  ok(t.filter((x) => x.includes("Statistics course")).length === 1 && t[0].includes("Statistics course"), "the course's name stays once, where it first stands", t);
  ok(t.every((x, i) => x.includes(`Topic ${"abcdefgh"[i]}`) && x.includes(`${i * 3 + 2} of them`)), "...and nothing else is touched", t);
  same(tidied(["a\n1", "b\n2"]), ["a\n1", "b\n2"], "two pages: too few to tell, so it stays as it is");
  const table = Array.from({ length: 6 }, (_, i) => `Grades ${"abcdef"[i]}\n7\n${40 - i * 5}\nThe end of ${"abcdef"[i]}`);
  same(tidied(table), table, "numbers that aren't page numbers stay");
}

// ---------- your part, marked ----------
{
  const quiz = Array.from({ length: 8 }, (_, i) => `Which of these is true?\nAnswer ${"abcdefgh"[i]}\nQuiz week 2\n${i + 1}`);
  const mine = lecture({ texts: quiz, page: 5, words: "Answer e" });
  ok(mine.includes("[p. 5]\nWhich of these is true?\n⟦Answer e⟧\nQuiz week 2\n5") && mine.includes("[p. 6]\nAnswer f\n"), "of your own page nothing is left out, whatever stands on every page", mine);
}
{
  const texts = ["First slide\nHello there", "The mean\nThe mean follows\noutliers. The median does not.", "The mean again\nThe mean follows outliers."];
  const titles = ["First slide", "The mean", "The mean again"];
  same(placeOf(texts[1], "The mean follows outliers."), [9, 35], "your words are found however the PDF breaks its lines");
  const t = lecture({ texts, titles, page: 2, words: "The mean follows outliers." });
  same(t, "[p. 1: First slide]\nFirst slide\nHello there\n\n[p. 2: The mean]\nThe mean\n⟦The mean follows outliers.⟧ The median does not.\n\n[p. 3: The mean again]\nThe mean again\nThe mean follows outliers.", "a short lecture goes along whole, slide by slide with its title, your part marked on your slide");
  ok(/\[p\. 3: The mean again\]\n⟦the graph I mean is on this slide⟧\nThe mean again/.test(lecture({ texts, titles, page: 3, say: "the graph I mean is on this slide" })), "a graph has no words: its slide is marked instead");
  ok(/⟦Hello there⟧/.test(lecture({ texts, titles, page: 3, words: "Hello there" })), "not on that slide after all: it's marked where it is");
  ok(!/⟦/.test(lecture({ texts, titles, page: 2, words: "Nowhere at all" })), "nowhere: nothing is marked");
  ok(/\[p\. 2\]\n⟦this is the page I mean⟧/.test(lecture({ texts: ["Some words", "", "More words"], page: 2, say: "this is the page I mean" })), "a page without words (a scan) is still there when it's the one you mean");
  same(lecture({ texts: ["Costs (2.5 * x) + [a]? go up", "b"], page: 1, words: "Costs (2.5 * x) + [a]? go up" }).slice(0, 38), "[p. 1]\n⟦Costs (2.5 * x) + [a]? go up⟧\n".slice(0, 38), "signs in your part are just signs");
}

// ---------- a book: what your question needs ----------
{
  const filler = (n) => Array.from({ length: 30 }, (_, i) => `Line ${i} of page ${n} says something ordinary about the day.`).join("\n");
  const N = 300;
  const texts = Array.from({ length: N }, (_, i) => `${filler(i + 1)}${i === 11 ? "\nA hysteresis loop is defined as the path a magnet takes." : ""}${i === 199 ? "\nHere the hysteresis loop of iron is narrow." : ""}`);
  const titles = texts.map((_, i) => (i % 10 === 0 ? `Chapter ${i / 10 + 1}` : ""));
  const outline = titles.flatMap((title, i) => (title ? [{ title, level: 0, page: i + 1 }] : []));
  const t0 = performance.now();
  const t = lecture({ texts, titles, outline, page: 200, words: "Here the hysteresis loop of iron is narrow." });
  const took = performance.now() - t0;
  ok(t.length <= 61000 && t.length > 45000, "a book is cut to what fits in one question", t.length);
  ok(/⟦Here the hysteresis loop of iron is narrow\.⟧/.test(t), "your line is in it, marked");
  ok([1, 2, 197, 198, 199, 201, 202].every((n) => t.includes(`Line 3 of page ${n} `)), "...with the pages around it, and the start of the book");
  ok(/A hysteresis loop is defined as/.test(t), "...and the page, far back, where that thing is explained");
  ok(/\[Left out here: [^\]]*p\. 31 Chapter 4/.test(t) && !t.includes("Line 3 of page 31 "), "of the pages left out, their titles say what's there", (t.match(/\[Left out here:[^\]]{0,200}/) || [])[0]);
  const at = [...t.matchAll(/^\[p\. (\d+)/gm)].map((m) => +m[1]);
  ok(at.length > 10 && at.every((n, i) => !i || n > at[i - 1]), "all in the order of the book", at);
  ok(took < 1500, `in no time (${Math.round(took)} ms)`);
  const long = lecture({ texts: [`${"Words and more words here. ".repeat(4000)}THE PART ${"and after it even more. ".repeat(4000)}`, "b"], page: 1, words: "THE PART" });
  ok(long.length <= 61000 && /⟦THE PART⟧/.test(long), "one endless page: the piece around your line", long.length);
}

// ---------- where a page is in the whole ----------
{
  const outline = [{ title: "Fourier  series", level: 0, page: 3 }, { title: "Convergence", level: 1, page: 5 }, { title: "Filters", level: 0, page: 9 }, { title: "Broken link", level: 0, page: 0 }];
  same([partOf(2, outline), partOf(3, outline), partOf(7, outline), partOf(20, outline), partOf(4, [])], ["", "Fourier series", "Fourier series › Convergence", "Filters", ""], "the part of the PDF's own contents a page is in");
}
