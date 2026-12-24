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
    for (let i = 0; i < t.length; i++) {
      const c = t[i].toLowerCase();
      if (!/[\p{L}\p{N}]/u.test(c)) continue;
      plain += c;
      for (let n = c.length; n; n--) at.push(i);
    }
    for (const x of tries) {
      const i = plain.indexOf(x);
      if (i >= 0) return at[i];
    }
    return -1;
  }

  // ---------- the same message in two copies of a chat ----------
  // The page shows part of a chat (what's near the screen), the site's own copy has all of it. Which
  // message is which can't be counted: it's told by its id, else by what it says.
  const squashed = new WeakMap(); // a message -> { text, letters }
  const squash = (m) => {
    const text = m.text;
    const was = squashed.get(m);
    if (was && was.text === text) return was.letters;
    const now = { text, letters: letters(text) };
    squashed.set(m, now);
    return now.letters;
  };
  // How much of `said` is in `whole`, 0 to 1: a dozen short stretches of it, looked up
  function likeness(said, whole) {
    if (!said || !whole) return 0;
    if (said === whole) return 1;
    const LEN = 18;
    if (said.length < LEN * 2) return whole.includes(said) ? (said.length > whole.length * 0.6 ? 0.95 : 0.4) : 0;
    const n = Math.min(12, Math.floor(said.length / LEN));
    let hit = 0;
    for (let i = 0; i < n; i++) if (whole.includes(said.substr(Math.floor((i * (said.length - LEN)) / Math.max(1, n - 1)), LEN))) hit++;
    return hit / n;
  }
  // Where here[k] is in `all`, or -1. Two that read the same ("Done.", an answer you had written
  // again) are told apart by the messages next to them.
  function indexIn(all, here, k) {
    const m = here[k];
    if (!m) return -1;
    if (m.ids && m.ids.length) {
      const i = all.findIndex((x) => x.role === m.role && x.ids && x.ids.some((id) => m.ids.includes(id)));
      if (i >= 0) return i;
    }
    const said = squash(m);
    let best = -1;
    let top = 0;
    for (let i = 0; i < all.length; i++) {
      if (all[i].role !== m.role) continue;
      let s = likeness(said, squash(all[i]));
      if (s < 0.5) continue;
      for (const d of [-1, 1]) if (here[k + d] && all[i + d] && here[k + d].role === all[i + d].role) s += 0.2 * likeness(squash(here[k + d]), squash(all[i + d]));
      if (s >= top) (best = i), (top = s); // (as good: the later one)
    }
    return best;
  }
  // The chat with all that's known of it: the site's copy, then what only the page has (the answer
  // that's still being written). mark: where here[k] is in it.
  function join(all, here, k) {
    const at = indexIn(all, here, k);
    if (at >= 0) return { msgs: all, mark: at };
    for (let j = k - 1; j >= 0; j--) {
      const i = indexIn(all, here, j);
      if (i < 0) continue;
      // (an answer that's a document or a drawing: the page shows its card, the copy has what's in it)
      const twin = j === k - 1 && all[i + 1];
      if (twin && twin.role === here[k].role && twin.text.length > 2 * here[k].text.length) return { msgs: all, mark: i + 1 };
      return { msgs: [...all.slice(0, i + 1), ...here.slice(j + 1)], mark: i + k - j };
    }
    return { msgs: here, mark: k };
  }

  // ---------- what the page has shown so far ----------
  // The page holds only the messages near the screen. known: those it has shown, in order. now: those
  // in it at this moment, one right after the other. Returns all of them in order; each knows the one
  // right after it (then), so a gap is seen as one. same(a, b): is it the same message? Nothing in
  // common (you jumped far): they go before what was in the page last (up), or after it.
  function stitch(known, now, same, { last = [], up = false } = {}) {
    const merge = (K, W, left, right) => {
      if (!W.length) return K;
      if (!K.length) return W;
      let run = null; // the longest run they share
      for (let i = 0; i < K.length; i++)
        for (let j = 0; j < W.length; j++) {
          if (!same(K[i], W[j]) || (i && j && same(K[i - 1], W[j - 1]))) continue;
          let n = 1;
          while (i + n < K.length && j + n < W.length && same(K[i + n], W[j + n])) n++;
          if (!run || n >= run.n) run = { i, j, n };
        }
      if (run) {
        const { i, j, n } = run;
        const both = K.slice(i, i + n);
        both.forEach((k, x) => Object.assign(k, W[j + x], { then: k.then }));
        return [...merge(K.slice(0, i), W.slice(0, j), left, both[0]), ...both, ...merge(K.slice(i + n), W.slice(j + n), both[n - 1], right)];
      }
      // Something else is there now. Right next to a message they share it takes the place of what was
      // there (you edited, or asked again: what came after it is gone too); past a gap, both stay.
      if (left && right) return W;
      if (left) return left.then === K[0] ? W : [...W, ...K];
      if (right) return K.at(-1).then === right ? [...K.slice(0, -W.length), ...W] : [...K, ...W];
      const at = known.indexOf(up ? last[0] : last.at(-1));
      return at < 0 ? (up ? [...W, ...K] : [...K, ...W]) : [...K.slice(0, up ? at : at + 1), ...W, ...K.slice(up ? at : at + 1)];
    };
    const out = merge(known, now, null, null);
    const here = out.filter((m) => now.some((w) => w === m || w.el === m.el));
    here.forEach((m, i) => here[i + 1] && (m.then = here[i + 1]));
    out.forEach((m, i) => m.then && m.then !== out[i + 1] && (m.then = null));
    return out;
  }

  // ---------- how far a note has heard the chat ----------
  // Your last message by its words, and how many came after it: enough to tell later what's new
  const heardOf = (msgs) => {
    const i = msgs.findLastIndex((m) => m.role === "user");
    return { q: i < 0 ? "" : squash(msgs[i]).slice(0, 80), after: msgs.length - 1 - i, size: msgs.length ? squash(msgs.at(-1)).length : 0 };
  };
  // What came after that. null: it can't be told (that message isn't here).
  function since(msgs, heard) {
    if (!heard) return null;
    let i = heard.q ? msgs.findLastIndex((m) => m.role === "user" && squash(m).slice(0, 80) === heard.q) : -1;
    if (i < 0 && heard.q) return null;
    i += heard.after;
    // (the last one was still being written then: now it's all there)
    if (heard.after && msgs[i] && squash(msgs[i]).length > heard.size * 1.2 + 40) i--;
    return msgs.slice(i + 1);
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
        name = sub ? `${word}_${sub}` : word;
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
        for (const s of line.matchAll(/[^.!?。！？]*(?:[.!?。！？]+\s*|$)/g)) if (at + s.index + s[0].length - from > 700) close(at + s.index + s[0].length);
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
      const t = m.text || "";
      n += t.length;
      wide += (t.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/gu) || []).length;
      other += (t.match(/[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Greek}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}]/gu) || []).length;
    }
    return n ? Math.floor(cap / (1 + (2.4 * wide + 0.8 * other) / n)) : cap;
  };
  // mark: the answer you asked about (-1: none). cap: the most characters.
  // on: what you asked: { line, question, near: the lines around it }.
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
    const line = String(on.line || "");
    const at = mark < 0 ? -1 : quoteAt(full[mark], line);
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
    start(0, cap * 0.12);
    if (mark >= 0) {
      // from anywhere: what's about the same things
      const near = at < 0 ? full[mark].slice(0, 800) : full[mark].slice(Math.max(0, at - 500), at + line.length + 300);
      const list = full.flatMap((t, i) => read(t).map((p) => ({ i, role: msgs[i].role, ...p })));
      const found = about(list, [{ text: `${near}\n${(on.near || []).join("\n")}\n${asked >= 0 ? trimTo(full[asked], 600) : ""}`, w: 0.45 }, { text: line, w: 1 }, { text: on.question || "", w: 1.2 }], mark);
      const enough = used + cap * 0.34;
      const per = new Map();
      for (const { p, s } of found) {
        if (s < found[0].s * 0.22 || used > enough) break;
        if ((per.get(p.i) || 0) < 4 && add(p.i, p.from, p.to)) per.set(p.i, (per.get(p.i) || 0) + 1);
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
    // was about), the answers by how they began; the nearest first if even that doesn't fit
    const firstLine = (t) => norm(String(t || "").split("\n").find((l) => l.trim() && !/^```/.test(l.trim())) || "").replace(/^#+\s*/, "");
    const lineOf = (i) => (msgs[i].role === "user" ? `- Me: ${trimTo(norm(msgs[i].text), 240)}` : `- You: ${trimTo(firstLine(msgs[i].text), 140)}`);
    const outline = new Map();
    const left = msgs.map((_, i) => i).filter((i) => !kept.has(i));
    let room = cap - used - left.filter((i, k) => !k || left[k - 1] !== i - 1).length * 50; // (each gap says "[… N messages left out; in short: …]")
    const least = room * 0.4; // (your questions leave that much for how the answers began)
    left.sort((x, y) => Math.abs(x - mark) - Math.abs(y - mark));
    for (const mine of [true, false])
      for (const i of left) {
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

  return { MARK, letters, quoteAt, indexIn, join, stitch, heardOf, since, termsOf, passagesOf, read, about, sizeOf, fullOf, roomFor, transcript };
})();
