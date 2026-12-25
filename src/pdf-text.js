// What the AI gets to read of a PDF, so that its answer fits this very lecture: all of its text, page by
// page, each page with its title. A long one (a book) is cut to what your question needs: the pages around
// your line, the start, the pages where the same things come up. Of the rest it gets the titles.
// (Plain data in, plain text out, nothing of the viewer: test/unit-pdf-text.mjs)
import { linesOf } from "./figures.js";

const letters = (t) => (t.match(/\p{L}/gu) || []).length;
const flat = (t) => String(t || "").replace(/\s+/g, " ").trim();
const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : t);
const add = (map, k, n = 1) => map.set(k, (map.get(k) || 0) + n);
const most = (map) => ([...map].sort((a, b) => b[1] - a[1])[0] || [])[0];
const masked = (t) => flat(t).replace(/\d+/g, "#").toLowerCase(); // (a page number counts as the same)

// ---------- letters older LaTeX hides ----------
// Its fonts can be pictures of letters, with only a number for each: "fi" is 28, so "definition" came as
// "de", an invisible sign, "nition". For text the numbers are always the same (LaTeX's T1, and the older OT1
// for the joined letters), so they're put back. Not in a formula's fonts: there they mean something else.
const T1 = { "\x10": "“", "\x11": "”", "\x12": "„", "\x13": "«", "\x14": "»", "\x15": "–", "\x16": "—", "\x17": "", "\x1b": "ff", "\x1c": "fi", "\x1d": "fl", "\x1e": "ffi", "\x1f": "ffl", "\x7f": "-" };
const OT1 = { "\x0b": "ff", "\x0c": "fi", "\x0d": "fl", "\x0e": "ffi", "\x0f": "ffl" };
// items: a page's words as PDF.js gives them, changed in place. known: this file's fonts so far, { text, old }
export function spell(items, known) {
  for (const { str, fontName } of items) if (str && /[a-z]{3}/i.test(str)) known.text.add(fontName);
  for (const { str, fontName } of items) if (str && known.text.has(fontName) && /[\x10-\x16\x1b-\x1f]/.test(str)) known.old.add(fontName);
  for (const i of items) {
    if (!i.str || !known.text.has(i.fontName)) continue;
    i.str = i.str.replace(/[\x10-\x17\x1b-\x1f\x7f]/g, (c) => T1[c]).replace(/(?<=\p{L})[\x0b-\x0f]|[\x0b-\x0f](?=\p{L})/gu, (c) => OT1[c]);
    if (known.old.has(i.fontName)) i.str = i.str.replace(/(?<=\p{Ll})ÿ/gu, "ß"); // (the same number)
  }
  return items;
}

// ---------- a page's title ----------
// Nothing says "title" in a PDF. But it's bigger than the text, it's at the top, and it isn't what stands
// on every page (the course, the date).

// What a page's title is found from: its biggest lines (all that's kept of where its words are)
export function glance(items, view) {
  const lines = linesOf(items, view).filter((l) => l.flat && l.size > 0);
  const [sizes, fonts] = [new Map(), new Map()];
  for (const l of lines) add(sizes, Math.round(l.size * 2) / 2, letters(l.text)), add(fonts, l.font, letters(l.text));
  const wide = view.width > 1.15 * view.height;
  const [body, font, biggest] = [most(sizes) || 0, most(fonts), Math.max(0, ...lines.map((l) => l.size))];
  const may = lines
    .map((l, at) => ({ text: l.text, size: l.size, top: l.t / view.height, bottom: l.b / view.height, font: l.font, at }))
    .filter((l) => WORD.test(l.text) && (l.size >= body * 1.08 || l.size > biggest * 0.97 || (wide && l.top < 0.35) || (l.font !== font && NUMBERED.test(l.text))));
  // (in the order you read them: a slide from its top, a page with columns as its words come)
  return { wide, sizes: [...sizes], font, letters: lines.reduce((n, l) => n + letters(l.text), 0), may: may.sort((a, b) => b.size - a.size).slice(0, 14).sort((a, b) => (wide ? a.top - b.top : a.at - b.at)) };
}
const WORD = /\p{L}{3,}|[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]{2,}/u; // (a formula set big has none)
// "2.1. Data processing": a heading, also when it's no bigger than the text
const NUMBERED = /^(?:\d{1,2}(?:\.\d{1,2}){0,3}\.?|[A-H]\.\d{1,2}\.?|[IVX]{1,5}\.)\s+\p{Lu}[^.!?;]{2,80}$/u;

// Is it slides? (wide pages with few words)
export const isSlides = (seen) => seen.length > 0 && seen.filter((p) => p.wide).length > seen.length * 0.6 && seen.reduce((n, p) => n + p.letters, 0) / seen.length < 1100;

// seen: the pages' glances; outline: the PDF's own contents, [{ title, page }] → a title for each page ("": none)
export function titlesOf(seen, outline = []) {
  const sizes = new Map();
  for (const p of seen) for (const [s, n] of p.sizes) add(sizes, s, n);
  const body = most(sizes) || 0;
  const heads = new Map();
  for (const p of seen) for (const k of new Set(p.may.map((l) => l.text))) add(heads, k);
  const always = (l) => seen.length > 3 && heads.get(l.text) > Math.max(2, seen.length * 0.6);
  const own = new Map();
  for (const o of outline) if (o.page && letters(o.title || "") > 1) own.set(o.page, [...(own.get(o.page) || []), flat(o.title)]);
  const slides = isSlides(seen);
  return seen.map((p, i) => {
    const said = (own.get(i + 1) || []).slice(0, 3).join(" · ");
    if (said && !slides) return cut(said, 110);
    const may = p.may.filter((l) => !always(l));
    const biggest = (list) => Math.max(0, ...list.map((l) => l.size));
    let from;
    if (p.wide) {
      // a slide: the biggest line in its upper part, or one in the middle if that's far bigger (a new chapter)
      const upper = may.filter((l) => l.top < 0.35);
      from = biggest(upper) * 1.35 > biggest(may) ? upper : may;
      const [top] = from;
      if (from.length > 3 && from.every((l) => l.size > biggest(from) * 0.97)) from = top.text.length < 60 ? [top] : []; // (nothing is bigger than the rest)
      from = from.filter((l) => l.size > biggest(from) * 0.97);
    } else from = may.filter((l) => l.text.length < 110 && /^[\p{L}\p{N}“"'(]/u.test(l.text) && (l.size >= body * 1.12 || (l.font !== p.font && NUMBERED.test(l.text))));
    const out = [];
    let last = null;
    for (const l of from) {
      // (a title on two lines is one title)
      if (last && Math.abs(l.size - last.size) < 0.5 && l.top >= last.top && l.top - last.bottom < (last.bottom - last.top) * 0.9) out[out.length - 1] += ` ${l.text}`;
      else if (p.wide && out.length) break;
      else out.push(l.text);
      last = l;
    }
    return cut(flat(out.slice(0, 3).join(" · ")), 110) || cut(said, 110);
  });
}

// ---------- its text ----------
// Without what stands on every page: "Statistics 1 — 12 / 45" is noise, and its number is often another one
// than the page's own. (The first time it stays: it may be the only place that names the course. And
// "Question 3" at the top of a page is no page number.)
// a foot with a number in it that counts along with the pages ("Week 2 · 12"): its words, and how far it's off
const numbered = (l, n) => [...flat(l).matchAll(/\d{1,4}/g)].map((m) => `${masked(l)}|${m[0] - n}`);
const tidy = new WeakMap(); // (a book takes a moment: once)
export function tidied(texts) {
  if (!tidy.has(texts)) tidy.set(texts, withoutFurniture(texts));
  return tidy.get(texts);
}
function withoutFurniture(texts) {
  const pages = texts.map((t) => t.split("\n"));
  const there = texts.filter(Boolean).length;
  if (there < 4) return texts;
  const ends = (r) => r.map((_, i) => i).filter((i) => i < 3 || i >= r.length - 3);
  const [words, along, totals, runs] = [new Map(), new Map(), new Map(), new Map()];
  const number = (l) => (letters(l) > 1 || l.length > 24 ? null : l.match(/^\D{0,8}?(\d{1,4})(?:\s*(?:\/|of|von|de|sur|van|\|)\s*(\d{1,4}))?\D{0,4}$/i));
  pages.forEach((r, n) => {
    const at = ends(r);
    for (const k of new Set(at.filter((i) => letters(r[i]) > 1).map((i) => flat(r[i])))) add(words, k);
    for (const k of new Set(at.filter((i) => i && i >= r.length - 3 && letters(r[i]) > 1).flatMap((i) => numbered(r[i], n)))) add(runs, k);
    const found = at.map((i) => number(r[i])).filter(Boolean);
    for (const k of new Set(found.map((m) => m[1] - n))) add(along, k);
    for (const k of new Set(found.filter((m) => m[2]).map((m) => m[2]))) add(totals, k);
  });
  const often = (map, k) => (map.get(k) || 0) > Math.max(3, there * 0.4);
  const runsAlong = (l, i, r, n) => i > 0 && i >= r.length - 3 && numbered(l, n).some((k) => often(runs, k));
  const met = new Set();
  return pages.map((r, n) => {
    const at = new Set(ends(r));
    return r
      .filter((l, i) => {
        if (!at.has(i)) return true;
        const m = number(l);
        if (m) return !(often(along, m[1] - n) || (m[2] && often(totals, m[2])));
        if (letters(l) < 2 || !(often(words, flat(l)) || runsAlong(l, i, r, n))) return true;
        const k = masked(l);
        return !met.has(k) && !!met.add(k);
      })
      .join("\n");
  });
}

// Where some words are in a text, however its lines break: [from, to] (null: not there)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function placeOf(text, words) {
  const w = flat(words).split(" ").filter(Boolean).slice(0, 60);
  const m = w.length ? new RegExp(w.map(esc).join("\\s*")).exec(text) : null;
  return m && [m.index, m.index + m[0].length];
}

// ---------- what goes along with a question ----------
// texts, titles: of every page. page: the one it's about; words: the part you mean, to mark it ⟦like this⟧;
// say: what to put at the top of that page instead (a picture has no words). At most cap letters.
export function lecture({ texts, titles = [], outline = [], page = 0, words = "", say = "", cap = 60000 }) {
  const label = (n) => `[p. ${n}${titles[n - 1] ? `: ${titles[n - 1]}` : ""}]`;
  const all = tidied(texts).map((t, i) => (i + 1 === page ? texts[i] : t)); // (your own page: all that's on it)
  // your part: on its own page, else wherever it is
  let spot = null;
  if (words) {
    const from = page || 1;
    const order = [...all.keys()].map((i) => i + 1).sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b);
    for (const n of order) {
      const t = texts[n - 1];
      const there = placeOf(t, words);
      if (!there) continue;
      page = n;
      all[n - 1] = `${t.slice(0, there[0])}⟦${flat(t.slice(...there))}⟧${t.slice(there[1])}`;
      spot = there[0];
      break;
    }
  }
  if (say && page) all[page - 1] = `⟦${say}⟧\n${all[page - 1] || ""}`.trim();
  const has = (n) => !!all[n - 1] || n === page;
  const whole = (n) => `${label(n)}\n${all[n - 1]}`.trim();
  const pages = [...all.keys()].map((i) => i + 1).filter(has);
  if (pages.reduce((sum, n) => sum + whole(n).length + 2, 0) <= cap) return pages.map(whole).join("\n\n");

  // too long for one question
  const take = new Map();
  let room = cap;
  // the titles come first: they say what the whole thing is about, and where (the chapters', and those nearby)
  const chapter = new Set(outline.filter((o) => !o.level).map((o) => o.page));
  const near = (a, b) => Math.abs(a - page) - Math.abs(b - page);
  const named = new Set();
  let left = cap * 0.15;
  for (const n of pages.filter((n) => titles[n - 1]).sort((a, b) => chapter.has(b) - chapter.has(a) || near(a, b))) {
    left -= titles[n - 1].length + 12;
    if (left < 0) break;
    named.add(n);
  }
  room -= cap * 0.15 - Math.max(0, left);
  const put = (n, longest) => {
    if (take.has(n) || !has(n)) return true;
    let t = whole(n);
    if (t.length > longest) {
      const at = n === page && spot != null ? label(n).length + 1 + spot : 0;
      const from = at < longest * 0.6 ? 0 : at - Math.floor(longest * 0.5);
      t = `${from ? `${label(n)}\n[…]\n` : ""}${t.slice(from, from + longest)}\n[…]`;
    }
    if (t.length + 2 > room) return false;
    room -= t.length + 2;
    take.set(n, t);
    return true;
  };
  put(page || 1, cap * 0.4);
  put(1, cap * 0.08);
  put(2, cap * 0.05);
  // the pages around yours, more of what came before than of what comes after…
  const around = [];
  for (let d = 1; d < all.length; d++) around.push(page - 2 * d + 1, page + d, page - 2 * d);
  const beside = (until) => {
    for (const n of around) if (n > 0 && n <= all.length && (room < until || !put(n, cap * 0.3))) break;
  };
  beside(cap * 0.4);
  // …the pages where the same things come up, the first time above all (that's where they're explained)…
  const about = `${words} ${titles[page - 1] || ""} ${say ? (all[page - 1] || "").slice(0, 600) : ""}`.toLowerCase();
  const keys = new Set(about.match(/\p{L}[\p{L}\p{N}’'-]{3,}|[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]{2}/gu) || []);
  const low = all.map((t) => t.toLowerCase());
  const score = new Map();
  for (const k of [...keys].sort((a, b) => b.length - a.length).slice(0, 24)) {
    const on = low.flatMap((t, i) => (t.includes(k) ? [i + 1] : []));
    if (!on.length || on.length > Math.max(4, all.length * 0.3)) continue;
    const rare = Math.log(all.length / on.length);
    on.forEach((n, i) => add(score, n, rare * (i ? 1 : 2)));
  }
  for (const [n] of [...score].sort((a, b) => b[1] - a[1]).slice(0, 12)) put(n, cap * 0.15);
  // …and more of what's around, till it's full
  beside(0);
  const out = [];
  let gone = [];
  const skipped = () => {
    if (!gone.length) return;
    const bits = [];
    for (const n of gone) {
      const last = bits[bits.length - 1];
      if (named.has(n)) bits.push({ from: n, to: n, title: titles[n - 1] });
      else if (last && !last.title) last.to = n;
      else bits.push({ from: n, to: n });
    }
    out.push(`[Left out here: ${bits.map((b) => `p. ${b.from}${b.to > b.from ? `–${b.to}` : ""}${b.title ? ` ${b.title}` : ""}`).join("; ")}]`);
    gone = [];
  };
  for (const n of pages) {
    if (!take.has(n)) gone.push(n);
    else skipped(), out.push(take.get(n));
  }
  skipped();
  return out.join("\n\n");
}

// Where a page is in the whole: the parts of the PDF's own contents it's in ("Fourier series › Convergence")
export function partOf(page, outline = []) {
  const chain = [];
  for (const o of outline) {
    if (!o.page || o.page > page) continue;
    chain.length = Math.min(chain.length, o.level);
    chain[o.level] = flat(o.title);
  }
  return chain.filter(Boolean).map((t) => cut(t, 80)).join(" › ");
}
