// What the AI gets of a chat: all of it, while it fits. A longer one is cut down to what the answer
// needs: the answer you asked about, what was said around it, how the chat began and, from anywhere
// else, the passages about the same things as your line and your question (a symbol defined forty
// messages ago, the numbers you gave at the start, "use n = 12 instead").
// Messages in, text out: no page and no network in here. A message is { role, text, ids, files:
// [{ name, text }], media: [{ kind, name }], pictures, gap: something is missing before it }.
window.MarginContext = (() => {
  const MARK = "  ← THE ANSWER MY QUESTION IS ABOUT";
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const trimTo = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
  // Only letters and digits: what stays the same between the page (Markdown and formulas drawn) and
  // the site's own copy (both as written)
  const letters = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

  // ---------- finding a line ----------
  // Where the line you asked about is in a message's text, or -1. (quote: the line as plain text; of
  // code, the code itself.) As it is, else by its letters: its start, its middle or its end, because
  // the page may draw a part of it in another way.
  function quoteAt(text, quote) {
    const t = String(text || "");
    const q = String(quote || "");
    if (!t || q.length < 4) return -1;
    const exact = t.indexOf(q.slice(0, 60));
    if (exact >= 0) return exact;
    const k = letters(q);
    const tries = [k.slice(0, 32), ...(k.length > 60 ? [k.substr((k.length >> 1) - 12, 24), k.slice(-24)] : [])].filter((x) => x.length >= 10);
    if (!tries.length) return -1;
    let plain = "";
    const at = [];
    let i = 0;
    for (const x of t) {
      const c = x.toLowerCase();
      if (/[\p{L}\p{N}]/u.test(c)) {
        const l = c.length > 1 ? letters(c) : c; // ("İ" is two in small)
        plain += l;
        for (let n = l.length; n; n--) at.push(i);
      }
      i += x.length;
    }
    for (const x of tries) {
      const i = plain.indexOf(x);
      if (i >= 0) return at[i];
    }
    return -1;
  }

  // The same, for a line that's in there more than once: the one with the lines you see around it (near)
  function placeOf(text, quote, near = []) {
    const first = quoteAt(text, quote);
    const q = String(quote || "").slice(0, 60);
    if (first < 0 || !near.length || text.indexOf(q, first + 1) < 0) return first;
    const around = near.flatMap((n) => String(n).split("\n")).map(letters).filter((l) => l.length > 5);
    let [best, most] = [first, -1];
    for (let i = text.indexOf(q), n = 0; i >= 0 && n < 200; i = text.indexOf(q, i + 1), n++) {
      const there = letters(text.slice(Math.max(0, i - 1200), i + 1200));
      const fit = around.filter((l) => there.includes(l)).length;
      if (fit > most) (best = i), (most = fit);
    }
    return best;
  }

  // ---------- the same message in two copies of a chat ----------
  // The page shows part of a chat (what's near the screen), the site's own copy has all of it. Which
  // message is which can't be counted: it's told by its id, else by what it says.
  const said = new Map(); // a message's text -> its letters (a long chat takes a moment to go through)
  const lettersOf = (m) => {
    const text = m.text || "";
    let l = said.get(text);
    if (l == null) {
      if (said.size > 3000) said.clear();
      said.set(text, (l = letters(text)));
    }
    return l;
  };
  // How much of a is in b, 0 to 1: a dozen short stretches of it, looked up
  function likeness(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const LEN = 18;
    if (a.length < LEN * 2) return b.includes(a) ? (a.length > b.length * 0.6 ? 0.95 : 0.4) : 0;
    const n = Math.min(12, Math.floor(a.length / LEN));
    let hit = 0;
    for (let i = 0; i < n; i++) if (b.includes(a.substr(Math.floor((i * (a.length - LEN)) / Math.max(1, n - 1)), LEN))) hit++;
    return hit / n;
  }
  const idsIn = new WeakMap(); // a copy -> all ids in it
  const idsOf = (all) => {
    if (!idsIn.has(all)) idsIn.set(all, new Set(all.flatMap((m) => m.ids || [])));
    return idsIn.get(all);
  };
  const known = (all, m) => !!m.ids && m.ids.some((id) => idsOf(all).has(id));
  // Does what was said just before here[k] stand before all[i] too? ("Go on" is said more than once, and
  // a message you changed leads to an answer much like the one before.) True when it can't be told.
  function follows(all, i, here, k) {
    for (let d = 1; d <= 3; d++) {
      const [a, b] = [here[k - d], all[i - d]];
      if (!a || !b || here[k - d + 1].gap || a.role !== b.role) return true;
      const [x, y] = [lettersOf(a), lettersOf(b)];
      if (a.role === "user") return !x || !y || likeness(x, y) >= 0.5;
      if (likeness(x, y) >= 0.5) return true;
      if (Math.min(x.length, y.length) >= 100) return false; // (a short one may be a card: see join)
    }
    return true;
  }
  // Where here[k] is in `all`, or -1. Two that read the same ("Done.", an answer you had written
  // again) are told apart by the messages next to them.
  function indexIn(all, here, k) {
    const m = here[k];
    if (!m) return -1;
    if (m.ids && m.ids.length) {
      if (known(all, m)) {
        const i = all.findIndex((x) => x.role === m.role && x.ids && x.ids.some((id) => m.ids.includes(id)));
        if (i >= 0) return i;
      }
      // (another one, where the page and the copy have the same ids)
      else if (here.some((x) => known(all, x))) return -1;
    }
    const mine = lettersOf(m);
    let best = -1;
    let top = 0;
    for (let i = 0; i < all.length; i++) {
      if (all[i].role !== m.role) continue;
      let s = likeness(mine, lettersOf(all[i]));
      if (s < 0.5 || !follows(all, i, here, k)) continue;
      for (const d of [-1, 1]) if (here[k + d] && all[i + d] && here[k + d].role === all[i + d].role) s += 0.2 * likeness(lettersOf(here[k + d]), lettersOf(all[i + d]));
      if (s >= top) (best = i), (top = s); // (as good: the later one)
    }
    return best;
  }
  // (a copy fetched while the answer was being written has the first part of it)
  const cutShort = (copy, page) => {
    const [c, p] = [lettersOf(copy), lettersOf(page)];
    return c.length < p.length * 0.7 && p.includes(c.slice(-30));
  };
  // Does that copy have here[k] as you see it: all of it, to the same question, with the line you picked?
  const has = (all, here, k, line = "") => {
    const i = indexIn(all, here, k);
    if (i < 0 || cutShort(all[i], here[k])) return false;
    const [a, b] = [here[k - 1], all[i - 1]];
    if (a && b && !here[k].gap && a.role === "user" && b.role === "user" && lettersOf(a) !== lettersOf(b)) return false;
    return !line || quoteAt(all[i].text, line) >= 0;
  };
  // The chat with all that's known of it: the site's copy, then what only the page has (what was said
  // since that copy, the answer that's still being written). mark: where here[k] is in it, or -1.
  // sure(n): that copy was made after here[n], so it's in there, however else it may read.
  function join(all, here, k, sure = () => false) {
    let j = here.length - 1; // the last one on the page that's in the copy…
    let i = -1; // …and where
    while (j >= 0 && (i = indexIn(all, here, j)) < 0) j--;
    if (i < 0) return { msgs: here, mark: k }; // (nothing in common: what you see counts)
    if (cutShort(all[i], here[j])) j--, i--;
    // An answer that's a drawing or a document reads otherwise on the page (a card) than in the copy
    // (all of it). Yours read the same in both: another one there means you changed it.
    const next = all[i + 1];
    if (next && here[j + 1] && next.role === here[j + 1].role && next.role !== "user" && sure(j + 1)) j++, i++;
    const msgs = j + 1 < here.length ? [...all.slice(0, i + 1), ...here.slice(j + 1)] : all;
    if (k < 0) return { msgs, mark: -1 };
    if (k > j) return { msgs, mark: i + k - j };
    let mark = indexIn(msgs, here, k);
    for (let n = k - 1; mark < 0 && n >= 0 && n > k - 6; n--) {
      const to = indexIn(msgs, here, n) + k - n; // (as far after one that's in both)
      if (to < k - n) continue;
      if (msgs[to] && msgs[to].role === here[k].role) mark = to;
      break;
    }
    if (mark < 0) return { msgs: here, mark: k };
    return { msgs: cutShort(msgs[mark], here[k]) ? msgs.map((m, n) => (n === mark ? here[k] : m)) : msgs, mark };
  }

  // ---------- what the page has shown so far ----------
  // The page holds only the messages near the screen. known: those it has shown so far, in order; each
  // knows the one right after it (then), so a hole is seen as one, and how far down the chat it was
  // (pos). now: those in the page at this moment (near(i): is now[i + 1] right after now[i]?).
  // same(a, b): do they read the same? reach(m): how far from where it was it can be and still be the
  // same one ("Go on" is said more than once). Returns all of them, in order.
  function stitch(known, now, same, { near = () => true, reach = () => Infinity } = {}) {
    const close = (k, w) => Math.abs(k.pos - w.pos) <= reach(w);
    const at = new Map(now.map((w, j) => [w, j]));
    const merge = (K, W, left, right) => {
      if (!W.length) return K;
      if (!K.length) return W;
      // Who's right next to a message they share?
      const wl = !!left && near(at.get(left.w));
      const wr = !!right && near(at.get(W.at(-1)));
      const kl = !!left && left.k.then === K[0];
      const kr = !!right && K.at(-1).then === right.k;
      let run = null; // the longest run they share
      for (let i = 0; i < K.length; i++)
        for (let j = 0; j < W.length; j++) {
          if (!same(K[i], W[j]) || (i && j && same(K[i - 1], W[j - 1]))) continue;
          let n = 1;
          while (i + n < K.length && j + n < W.length && same(K[i + n], W[j + n])) n++;
          if (run && n < run.n) continue;
          if (W.slice(j, j + n).some((w, x) => close(K[i + x], w)) || (!i && !j && wl && kl) || (i + n === K.length && j + n === W.length && wr && kr)) run = { i, j, n };
        }
      if (run) {
        const { i, j, n } = run;
        const both = K.slice(i, i + n);
        // (older ones came in above: all of it is further down now)
        const by = !left && !right && W[j].pos - K[i].pos;
        if (by) for (const k of K) k.pos += by;
        const [l, r] = [{ k: both[0], w: W[j] }, { k: both[n - 1], w: W[j + n - 1] }];
        both.forEach((k, x) => at.set(k, at.get(W[j + x])));
        const before = merge(K.slice(0, i), W.slice(0, j), left, l);
        const after = merge(K.slice(i + n), W.slice(j + n), r, right);
        both.forEach((k, x) => Object.assign(k, W[j + x], { then: k.then }));
        return [...before, ...both, ...after];
      }
      // Something else is there now
      if (wl && kl) return W; // the page is right: you edited, or asked again, and what came after it is gone
      if (wr && kr) return [...K.slice(0, -W.length), ...W];
      if (wl) return [...W, ...K];
      if (wr) return [...K, ...W];
      // (your first message is another one: you changed it, and all that came after it is gone)
      if (!left && !right && K[0].role === "user" && W[0].role === "user" && Math.max(K[0].pos, W[0].pos) < 200) return W;
      // (you jumped far: by where it is, but not between two that are next to each other)
      const shut = (n) => (n ? (n < K.length ? K[n - 1].then === K[n] : n === K.length && kr) : kl);
      let b = K.findIndex((k) => k.pos > W[0].pos);
      if (b < 0) b = K.length;
      let a = b;
      while (a >= 0 && shut(a)) a--;
      while (shut(b)) b++;
      const n = a < 0 || (b <= K.length && K[b - 1] && K[a] && K[b - 1].pos - W[0].pos < W[0].pos - K[a].pos) ? b : a;
      return n > K.length ? W : [...K.slice(0, n), ...W, ...K.slice(n)];
    };
    let out = merge(known, now, null, null);
    // (the page has it right: one that had been put in the wrong place after such a jump, or stands
    // between two that are next to each other, goes)
    const fresh = out.filter((m) => now.includes(m));
    let on = -1; // the last one of the page's before m
    out = out.filter((m) => {
      if (at.has(m)) return (on = at.get(m)), true;
      return !(on >= 0 && on + 1 < now.length && near(on)) && !fresh.some((f) => same(m, f) && close(m, f));
    });
    const place = [];
    for (const m of out) if (at.has(m)) place[at.get(m)] = m;
    for (let j = 0; j + 1 < now.length; j++) if (place[j] && place[j + 1]) place[j].then = near(j) ? place[j + 1] : null;
    out.forEach((m, i) => m.then && m.then !== out[i + 1] && (m.then = null));
    return out;
  }

  // ---------- how far a note has heard the chat ----------
  // Your last message by its words, the start of its answer, and how much of that was there
  // (one without a letter, "?" or only a picture, is a message too)
  const wordsOf = (m) => lettersOf(m).slice(0, 80) || `:${norm(m.text).slice(0, 80)}`;
  const heardOf = (msgs) => {
    const i = msgs.findLastIndex((m) => m.role === "user");
    const a = msgs.slice(i + 1).map(lettersOf).join("");
    return { q: i < 0 ? "" : wordsOf(msgs[i]), a: a.slice(0, 40), size: a.length };
  };
  // Where that was: { at: that message, n: what comes after its answer, text: that answer }. null: it can't be told.
  function heardAt(msgs, heard) {
    if (!heard) return null;
    const answerOf = (i) => {
      let n = i + 1;
      while (msgs[n] && msgs[n].role !== "user") n++;
      return { at: i, n, text: msgs.slice(i + 1, n).map(lettersOf).join("") };
    };
    if (!heard.q) return answerOf(-1);
    let last = null;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role !== "user" || wordsOf(msgs[i]) !== heard.q) continue;
      const it = answerOf(i);
      if (!heard.a || it.text.startsWith(heard.a)) return it; // (you say "go on" more than once: the one with that answer)
      last = last || it;
    }
    return heard.q.length < 9 ? null : last; // ("continue")
  }
  // What came after that. null: it can't be told (that message isn't here).
  function since(msgs, heard) {
    const it = heardAt(msgs, heard);
    if (!it) return null;
    // (its answer was still being written then: now it's all there. One that starts otherwise only reads
    // otherwise, on the page and in the site's copy: how long it is says nothing)
    const more = (!heard.a || it.text.startsWith(heard.a)) && it.text.length > heard.size * 1.2 + 40;
    return msgs.slice(more ? it.at + 1 : it.n);
  }

  // ---------- what a text is about ----------
  // Its words, symbols, names from code and numbers, each reduced to what stays the same however it's
  // written: "beams" and "beam", \kappa and κ, C_{1} and C_1, "4,2" and "4.2", café and cafe. Where a
  // text says what something is ("κ = 0.35", "let κ be", "def scale("), it's there with a "=" too.
  const GREEK = Object.fromEntries("α alpha β beta γ gamma δ delta ε epsilon ϵ epsilon ζ zeta η eta θ theta ϑ theta ι iota κ kappa λ lambda μ mu µ mu ν nu ξ xi π pi ρ rho σ sigma ς sigma τ tau υ upsilon φ phi ϕ phi χ chi ψ psi ω omega Γ Gamma Δ Delta Θ Theta Λ Lambda Ξ Xi Π Pi Σ Sigma Φ Phi Ψ Psi Ω Omega".match(/\S+ \S+/g).map((p) => p.split(" ")));
  const GREEK_RE = new RegExp(`[${Object.keys(GREEK).join("")}]`, "g");
  // TeX that shapes a formula and says nothing about what's in it
  const SHAPE = new Set("frac dfrac tfrac left right big bigg bigl bigr cdot cdots ldots dots times text textbf textit mathrm mathbf mathbb mathcal operatorname begin end quad qquad sum prod int iint oint partial nabla sqrt infty le ge leq geq ne neq approx sim simeq equiv to rightarrow leftarrow implies iff mapsto in notin subset cup cap forall exists overline underline hat bar tilde vec dot ddot underbrace overbrace label tag limits displaystyle aligned align cases matrix pmatrix bmatrix array hline boxed".split(" "));
  const TOKEN = /\\([A-Za-z]+)((?:_(?:\{[^{}\n]{1,16}\}|[A-Za-z0-9]))?)|([\p{L}_][\p{L}\p{M}\p{N}_]*)((?:_?\{[A-Za-z0-9,]{1,8}\})?)|(\d+(?:[.,]\d+)*)/gu;
  // scripts that put no spaces between words: every two characters count as a word
  const RUN_ON = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  const SAYS = /^\s*(?:\$|\\\)|\*\*|`|"|”|\))*\s*(?:\([^()\n]{0,24}\)\s*)?(?::=|=(?!=)|≈|:|(?:is|be|are|was|denotes?|means?|stands|refers|equals?|es|est|ist|é|è|son|são|sea|seja|será)\b)/i;
  const NAMES = /(?:\b(?:def|class|function|const|let|var|fn|func|type|struct|interface|enum|call(?:ed)?(?: it| this| that)?|denote(?:d)?(?: it)?(?: by| as)?|named?|llam\w+|cham\w+)\s+[$`"“*(\\]*)$/i;
  const stem = (w) => (w.length > 3 ? w.replace(/(?:['’]s|s)$/, "") : w).slice(0, 6);
  function termsOf(text) {
    const count = new Map(); // term -> how often
    const add = (k) => count.set(k, (count.get(k) || 0) + 1);
    const t = String(text || "").normalize("NFD").replace(/(?<=[A-Za-z])[\u0300-\u036f]+/g, "").normalize("NFC").replace(GREEK_RE, (c) => ` \\${GREEK[c]}`);
    for (const m of t.matchAll(TOKEN)) {
      const [, tex, texSub, word, wordSub, number] = m;
      let name = "";
      if (number) {
        const v = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(number) ? number.replace(/,/g, "") : number.replace(/,/g, ".");
        if (v.length > 1) add(`#${v}`); // (not a lone digit: they're everywhere)
        continue;
      }
      const sub = (texSub || wordSub || "").replace(/[_{}]/g, "");
      if (tex) {
        if (SHAPE.has(tex)) continue;
        add((name = tex));
        if (sub) add((name = `${tex}_${sub}`));
      } else if (RUN_ON.test(word)) {
        const c = [...word];
        if (c.length === 1) add(word);
        for (let i = 0; i + 1 < c.length; i++) add(c[i] + c[i + 1]);
        continue;
      } else if (!/\p{L}/u.test(word)) continue;
      else if (sub || word.length <= 2 || /[_\d]|\p{Ll}\p{Lu}/u.test(word)) {
        // a symbol or a name from code: as it's written, and the words it's made of
        name = sub ? `${word.replace(/_+$/, "")}_${sub}` : word;
        if (/^[aeiouy]$/i.test(name)) name = "";
        else add(name);
        if (word.length > 3) for (const p of word.split(/_|\d+|(?<=\p{Ll})(?=\p{Lu})/u)) if (p.length > 2) add(stem(p.toLowerCase()));
      } else add((name = stem(word.toLowerCase())));
      const end = m.index + m[0].length;
      if (name && (SAYS.test(t.slice(end, end + 40)) || NAMES.test(t.slice(Math.max(0, m.index - 28), m.index)))) add(`${name}=`);
    }
    return count;
  }

  // ---------- a message in passages ----------
  // Paragraphs, lists, tables, code: 250 to 1,200 characters each, cut only between lines (a line
  // longer than that: between sentences). [{ from, to }]
  function passagesOf(text) {
    const t = String(text || "");
    const out = [];
    let from = 0;
    let fence = "";
    const close = (to) => {
      if (t.slice(from, to).trim()) out.push({ from, to });
      from = to;
    };
    for (let at = 0; at < t.length; ) {
      let end = t.indexOf("\n", at) + 1 || t.length;
      const line = t.slice(at, end);
      const bit = line.trim();
      const f = (bit.match(/^(?:```+|~~~+)/) || [])[0];
      if (!fence && /^#{1,6}\s/.test(bit)) close(at);
      if (f && !fence) {
        if (at - from > 400) close(at);
        fence = f;
      } else if (fence && bit.startsWith(fence)) {
        fence = "";
        if (end - from > 250) close(end);
      } else if (!bit && end - from > (fence ? 900 : 250)) close(end);
      else if (line.length > 1400) {
        close(at);
        for (const s of line.matchAll(/[^.!?。！？]*(?:[.!?。！？]+\s*|$)/g)) {
          const to = at + s.index + s[0].length;
          while (to - from > 1900) close(from + 1200); // (data on one line)
          if (to - from > 700) close(to);
        }
      } else if (end - from > (fence ? 1600 : 1200)) close(end);
      at = end;
    }
    close(t.length);
    return out;
  }
  // Reading a message for that takes the time (a long chat: a tenth of a second), so each is read once.
  const reads = new Map(); // a message's text -> its passages, with their terms
  function read(text) {
    let r = reads.get(text);
    if (r) return r;
    r = passagesOf(text).map((p) => {
      const terms = termsOf(text.slice(p.from, p.to));
      let size = 0;
      for (const n of terms.values()) size += n;
      return { ...p, terms, size };
    });
    if (reads.size > 3000) reads.clear();
    reads.set(text, r);
    return r;
  }

  // ---------- which passages the question is about ----------
  // The words of a question that say nothing about what it's on
  const ASKING = new Set(termsOf("what why how when where which who whose does do did is are was were be been can could should would will the this that these those here there it its mean means meaning explain explained simpler simple again please pls help understand get got confused idk come comes came from exactly just really like about more detail details tell say said example and for but not with than then them they you your me my we our one thing part line step answer question use used using work works").keys());
  // list: all passages of the chat. texts: [{ text, w }], how much each says about what's asked.
  // Returns the passages that have to do with it, the best first.
  function about(list, texts, mark) {
    const N = list.length;
    const df = new Map();
    let all = 0;
    for (const p of list) {
      all += p.size;
      for (const k of p.terms.keys()) df.set(k, (df.get(k) || 0) + 1);
    }
    // a word that's everywhere says nothing
    const worth = (k) => {
      const d = df.get(k) || 0;
      return d && (N < 24 || d < N * 0.25) ? Math.log(1 + (N - d + 0.5) / (d + 0.5)) : 0;
    };
    const score = (want) => {
      const words = [...want].map(([k, w]) => [k, w * worth(k), false]).filter((x) => x[1]);
      return list.map((p) => {
        let s = 0;
        for (const x of words) {
          const tf = p.terms.get(x[0]);
          if (!tf) continue;
          // (where a word comes up first is usually where it was explained)
          s += (x[1] * tf * 2.2 * (x[2] ? 1 : 1.35)) / (tf + 1.2 * (0.6 + (0.4 * p.size * N) / all));
          x[2] = true;
        }
        return s;
      });
    };
    const want = new Map();
    const more = (k, w) => want.set(k, Math.max(want.get(k) || 0, w));
    for (const { text, w } of texts)
      for (const k of termsOf(text).keys()) {
        const key = k.replace(/=$/, "");
        if (ASKING.has(key)) continue;
        more(key, w);
        more(`${key}=`, w * 1.4); // …and wherever it's said what that is
      }
    const direct = score(want);
    // What the best of them lean on ("κ = EI/GAL²": what E, G and A are) counts a little too
    const top = direct.map((s, n) => [s, n]).filter(([s, n]) => s > 0 && list[n].i !== mark).sort((a, b) => b[0] - a[0]).slice(0, 4);
    const next = new Map();
    for (const [s, n] of top) for (const k of list[n].terms.keys()) if (/^#|=$|_|^.{1,2}$/.test(k) && !want.has(k)) next.set(/^#|=$/.test(k) ? k : `${k}=`, (0.3 * s) / top[0][0]);
    const indirect = score(next);
    return list
      .map((p, n) => ({ p, s: (direct[n] + indirect[n]) * (p.role === "user" ? 1.25 : 1) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
  }

  // ---------- the chat as text ----------
  const titleOf = (m, marked) => `## ${m.role === "user" ? "Me" : "You"}${marked ? MARK : ""}\n\n`;
  const fullOf = (m) => {
    let t = String(m.text || "");
    for (const f of m.files || []) t += `\n\n[file I attached: ${f.name}]\n${f.text}`;
    for (const f of m.media || []) t += `\n\n[${f.kind} I attached: ${f.name}]`;
    if (m.pictures) t += `\n\n[${m.pictures === 1 ? "a picture" : `${m.pictures} pictures`} I attached]`;
    return t;
  };
  const GAP = "[… some messages are missing here …]";
  const sizeOf = (msgs) => msgs.reduce((a, m) => a + fullOf(m).length + titleOf(m).length + 2 + (m.gap ? GAP.length + 2 : 0), MARK.length);
  // A chat in Chinese takes four times the room an English one takes for as many characters
  const roomFor = (msgs, cap) => {
    let n = 0;
    let wide = 0;
    let other = 0;
    for (const m of msgs) {
      const t = (m.text || "").slice(0, 2000);
      n += t.length;
      wide += (t.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/gu) || []).length;
      other += (t.match(/[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Greek}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}]/gu) || []).length;
    }
    return n ? Math.floor(cap / (1 + (2.4 * wide + 0.8 * other) / n)) : cap;
  };
  // mark: the answer you asked about (-1: none). cap: the most characters.
  // on: what you asked: { quote: the words you picked, line: the line they're in, question, near: the lines around it }.
  function transcript(msgs, mark, cap, on = {}) {
    if (sizeOf(msgs) <= cap) return msgs.map((m, i) => (m.gap ? `${GAP}\n\n` : "") + titleOf(m, i === mark) + fullOf(m)).join("\n\n");
    const full = msgs.map(fullOf);
    const budget = cap * 0.9; // the rest: a line on each message left out
    let used = 0;
    const kept = new Map(); // message -> the stretches of it that go along, in order: [[from, to], …]
    const costOf = (i, ranges) => ranges.reduce((a, [f, t]) => a + t - f + 8, 2 + titleOf(msgs[i], i === mark).length);
    // Adds a stretch of a message if there's room for it (limit: how much it may take)
    const add = (i, from, to, limit = budget) => {
      const was = kept.get(i) || [];
      let [f, t] = [Math.max(0, from), Math.min(full[i].length, to)];
      const now = was.filter((r) => r[1] < f - 1 || r[0] > t + 1 || (([f, t] = [Math.min(f, r[0]), Math.max(t, r[1])]), false));
      now.push([f, t]);
      now.sort((a, b) => a[0] - b[0]);
      const more = costOf(i, now) - (was.length ? costOf(i, was) : 0);
      if (used + more > budget || more > limit) return false;
      kept.set(i, now);
      used += more;
      return true;
    };
    const start = (i, n) => i >= 0 && i < msgs.length && (add(i, 0, full[i].length, n) || add(i, 0, n - 40, n));
    const line = String(on.line || on.quote || "");
    const at = mark < 0 ? -1 : Math.max(placeOf(full[mark], line, on.near), placeOf(full[mark], on.quote, on.near));
    let asked = mark - 1; // your message it answered
    while (asked > 0 && msgs[asked].role !== "user") asked--;
    if (mark >= 0) {
      // the answer you asked about; too long: its start, and the part around your line
      const n = Math.floor(cap * 0.4);
      if (add(mark, 0, full[mark].length, n)) {
      } else if (at < n * 0.6) add(mark, 0, n - 80);
      else add(mark, 0, n * 0.3), add(mark, at - n * 0.3, at + n * 0.35);
      start(asked, cap * 0.12);
      start(mark + 1, cap * 0.08);
    }
    // how the chat began: that's where you said what it's about
    const score = new Map(); // message -> how much it's about what you ask
    start(0, cap * 0.12);
    for (let i = 1, room = cap * 0.06; !msgs[0].gap && i < mark && (room -= full[i].length) > 0 && add(i, 0, full[i].length); i++);
    if (mark >= 0) {
      // from anywhere: what's about the same things
      const near = at < 0 ? full[mark].slice(0, 800) : full[mark].slice(Math.max(0, at - 500), at + line.length + 300);
      const list = full.flatMap((t, i) => read(t).map((p) => ({ i, role: msgs[i].role, ...p })));
      const found = about(list, [{ text: `${near}\n${(on.near || []).join("\n")}\n${asked >= 0 ? trimTo(full[asked], 600) : ""}`, w: 0.45 }, { text: line, w: 0.8 }, { text: on.quote || "", w: 1 }, { text: on.question || "", w: 1.2 }], mark);
      for (const { p, s } of found) if (!score.has(p.i)) score.set(p.i, s);
      const others = found.filter(({ p }) => p.i !== mark && p.i !== asked);
      const enough = used + cap * 0.34;
      const per = new Map();
      for (const { p, s } of others) {
        if (s < others[0].s * 0.2 || used > enough) break;
        if ((per.get(p.i) || 0) >= 4 + full[p.i].length / 8000) continue; // (more of a long file)
        // (a short message goes along whole, and so does the short question an answer was to)
        const whole = full[p.i].length < 1800;
        if (add(p.i, whole ? 0 : p.from, whole ? full[p.i].length : p.to)) per.set(p.i, (per.get(p.i) || 0) + 1);
        if (p.role !== "user" && p.i && full[p.i - 1].length < 400) add(p.i - 1, 0, full[p.i - 1].length);
      }
      // the messages around it, the nearest first: two before for one after
      let [b, a] = [mark - 1, mark + 1];
      for (let n = 0; ; n++) {
        const back = () => start(b, cap * 0.16) && b-- >= 0;
        const on = () => start(a, cap * 0.16) && a++ >= 0;
        if (!(n % 3 === 1 ? on() || back() : back() || on())) break;
      }
    } else for (let i = msgs.length - 1; start(i, cap * 0.3); i--);
    // One line on each message left out: your questions in full (they're short and say what the chat
    // was about), the answers by how they began. If even that doesn't fit: your questions that have most
    // to do with this one first, and the answers nearest to it
    const firstLine = (t) => norm(String(t || "").split("\n").find((l) => l.trim() && !/^```/.test(l.trim())) || "").replace(/^#+\s*/, "");
    const lineOf = (i) => (msgs[i].role === "user" ? `- Me: ${trimTo(norm(msgs[i].text), 240)}` : `- You: ${trimTo(firstLine(msgs[i].text), 140)}`);
    const outline = new Map();
    const left = msgs.map((_, i) => i).filter((i) => !kept.has(i));
    let room = cap - used - left.filter((i, k) => !k || left[k - 1] !== i - 1).length * 50; // (each gap says "[… N messages left out; in short: …]")
    const least = room * 0.4; // (your questions leave that much for how the answers began)
    left.sort((x, y) => Math.abs(x - mark) - Math.abs(y - mark));
    const byScore = [...left].sort((x, y) => (score.get(y) || 0) - (score.get(x) || 0));
    for (const mine of [true, false])
      for (const i of mine ? byScore : left) {
        if ((msgs[i].role === "user") !== mine) continue;
        const l = lineOf(i);
        if (l.length + 1 > room || (mine && room - l.length - 1 < least)) continue;
        outline.set(i, l);
        room -= l.length + 1;
      }
    const out = [];
    let gap = [];
    const flush = () => {
      if (!gap.length) return;
      const lines = gap.map((i) => outline.get(i)).filter(Boolean);
      out.push(`[… ${gap.length} message${gap.length > 1 ? "s" : ""} left out${lines.length ? `; in short:\n${lines.join("\n")}\n…]` : " …]"}`);
      gap = [];
    };
    msgs.forEach((m, i) => {
      if (m.gap) flush(), out.push(GAP);
      const ranges = kept.get(i);
      if (!ranges) return void gap.push(i);
      flush();
      const bits = ranges.map(([f, t]) => full[i].slice(f, t).replace(/^\n+|\s+$/g, ""));
      out.push(titleOf(m, i === mark) + (ranges[0][0] > 0 ? "[…]\n" : "") + bits.join("\n[…]\n") + (ranges.at(-1)[1] < full[i].trimEnd().length ? "\n[…]" : ""));
    });
    flush();
    return out.join("\n\n");
  }

  return { MARK, letters, quoteAt, indexIn, has, join, stitch, heardOf, heardAt, since, termsOf, passagesOf, read, about, sizeOf, fullOf, roomFor, transcript };
})();
