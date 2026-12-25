// Which line of the chat a note belongs to. It's found again by its words and what's around it: the
// page is drawn anew all the time, and today's chat sites keep only what's near the screen in it.
// chat(): the whole chat (chat.js). gen, changedAt: how often, and when, the page changed.
// openedAt: when you came to this chat; settleUntil: till then its messages may still be coming in.
window.MarginAnchors = {
  create({ site, chat, gen, changedAt, openedAt, settleUntil, schedule, barSoon, CODE_SEL, linesOf, hasUnder, lineText, looseLine, sayLine, codeIn }) {
    const anchorCache = new Map(); // note id -> element
    const anchorMiss = new Map(); // note id -> { gen, ver, t, n } when last not found
    const hiddenLook = new Map(); // note id -> when its line, found but not shown, was last looked for elsewhere
    // Notes whose line isn't there (a few seconds after the chat opened): the notes list says so,
    // and opening one there shows it on screen anyway. Not one that's only scrolled away.
    const lostIds = new Map(); // note id -> "gone", or "which" (several lines say the same)
    const sought = new Set(); // note ids the whole chat was gone through for, in vain
    let lostTimer = 0;
    const whyLost = (note) => (unsure.has(note) ? "which" : sought.has(note.id) || chat().whole() ? "gone" : "");
    function setLost(note, lost = "") {
      if (lost && performance.now() - openedAt() < 3000) {
        if (!lostTimer) lostTimer = setTimeout(() => ((lostTimer = 0), schedule()), 3000 - (performance.now() - openedAt()) + 50);
        return;
      }
      if (lost === (lostIds.get(note.id) || "")) return;
      if (lost) lostIds.set(note.id, lost);
      else lostIds.delete(note.id);
      barSoon();
    }
    let missTimer = 0;
    const lineTextCache = new WeakMap();
    const lineTextNow = (el) => {
      // (a line whose raw text is the same is taken as unchanged: lines of earlier answers aren't
      // read again, formulas and all, every time the page changes; comparing is cheap)
      const raw = el.textContent;
      const c = lineTextCache.get(el);
      if (c && (c.gen === gen() || c.raw === raw)) return c.t;
      const t = lineText(el);
      lineTextCache.set(el, { gen: gen(), raw, t });
      return t;
    };
    // An answer's text without spaces, for a quick check before looking at its lines one by one.
    const looseCache = new WeakMap();
    const looseText = (msg) => {
      const c = looseCache.get(msg);
      if (c && c.gen === gen()) return c.t;
      const t = looseLine(msg.textContent);
      looseCache.set(msg, { gen: gen(), t });
      return t;
    };
    // Lines that are the note's line, in one format or another (exact, cut short, spaced differently).
    function exactLine(note, msg, probe) {
      if (probe.length >= 8 && !looseText(msg).includes(probe)) return null;
      const lines = linesOf(msg);
      const shown = (pred) => {
        let first = null;
        for (const l of lines) if (pred(l)) {
          if (l.getClientRects().length) return l; // (a copy the site keeps hidden is a last resort)
          first = first || l;
        }
        return first;
      };
      const loose = looseLine(note.lineText);
      return shown((l) => lineTextNow(l) === note.lineText) || shown((l) => lineTextNow(l).startsWith(note.lineText.slice(0, 60))) || shown((l) => looseLine(lineTextNow(l)) === loose);
    }
    // The same line drawn a little differently: a formula's TeX spaced or sized differently
    // (\dfrac or \frac, \left( or (, \, or nothing), or the line split from or joined with
    // the text next to it (a display formula that was part of its paragraph when the note
    // was made). The line that shares the most with the note's line, if it shares enough.
    const texKey = (t) =>
      String(t || "")
        .replace(/\\(?:left|right|[bB]igg?)[lr]?(?![A-Za-z])\.?/g, "")
        .replace(/\\(?:displaystyle|textstyle|scriptstyle|limits|nolimits)(?![A-Za-z])/g, "")
        .replace(/\\[dt]frac(?![A-Za-z])/g, "\\frac")
        .replace(/\\(?:q?quad)(?![A-Za-z])|\\[,;:!> ]/g, "")
        .replace(/[\s|$​]/g, "");
    function bigrams(s) {
      const m = new Map();
      for (let i = 0; i < s.length - 1; i++) {
        const b = s.slice(i, i + 2);
        m.set(b, (m.get(b) || 0) + 1);
      }
      return m;
    }
    // 0..1: one line inside the other (by how much of it), or nearly the same characters
    // (pairs of characters in common); 0 when they don't share enough to be the same line
    function likeness(a, aPairs, b) {
      if (a === b) return 1;
      const [s, l] = a.length <= b.length ? [a, b] : [b, a];
      if (s.length < 12) return 0; // too short to tell lines apart
      if (l.includes(s)) return s.length / l.length;
      if (s.length < l.length * 0.7) return 0;
      let common = 0;
      for (const [g, n] of bigrams(b)) common += Math.min(n, aPairs.get(g) || 0);
      const d = (2 * common) / (a.length + b.length - 2);
      return d >= 0.85 ? d : 0;
    }
    function closeLine(note, msgs) {
      const key = texKey(note.lineText);
      const pairs = bigrams(key);
      const q = String(codeIn(note.quote) ?? (note.quote || ""));
      const qKey = q && !q.startsWith("“") && q !== note.lineText ? texKey(q) : "";
      let best = null;
      let score = 0;
      const all = chat().whole();
      const near = nearOf(note);
      const within = new Set(); // the answers with such a line
      msgs.forEach((m, mi) => {
        const here = all && mi === note.msgIndex;
        for (const l of linesOf(m)) {
          const k = texKey(lineTextNow(l));
          let s = likeness(key, pairs, k);
          if (s < 0.5 && qKey.length >= 12 && k.includes(qKey)) s = 0.5; // the words you selected are on this line
          if (s < 0.5 || (near && !here && agrees(near, l, m) <= 0)) continue;
          // (a page with a part of the chat: "case 38" isn't "case 8", whose answer just isn't in it now)
          if (!all && !sameWords(note.lineText, lineTextNow(l))) continue;
          within.add(m);
          if (here) s += 0.01; // the same answer as before wins a tie
          if (s > score) (best = l), (score = s);
        }
      });
      return all || near || within.size < 2 ? best : null;
    }
    // The same words and numbers, however the formulas are drawn (or one line is a part of the other)
    function sameWords(a, b) {
      const [s, l] = [a, b].map((t) => t.replace(/\\[A-Za-z]+/g, "").replace(/[^\p{L}\p{N}]+/gu, "")).sort((x, y) => x.length - y.length);
      const i = l.indexOf(s);
      const cut = (x, y) => /^\d\d$/.test(`${x}${y}`); // (in the middle of a number)
      return !!s && i >= 0 && !cut(l[i - 1], s[0]) && !cut(s.at(-1), l[i + s.length]);
    }
    // Many answers hold the same words: they end alike, or all have a "Step 1". So a line is also known by what's
    // around it: its answer's first line, the one before it, the one after, and your message before that answer, each
    // as a short print. ("^", "$": there's none; "": not known, because the answer is still being written)
    const print = (t) => {
      let x = 5381;
      for (const c of t) x = (x * 33) ^ c.charCodeAt(0);
      return (x >>> 0).toString(36);
    };
    const printOf = (l) => (l.matches(CODE_SEL) ? `{${print(texKey(sayLine(l)))}` : print(texKey(lineTextNow(l)))); // (code without its "Copied!")
    function aroundOf(line, msg, lines = linesOf(msg)) {
      const i = lines.indexOf(line);
      if (i < 0) return null;
      const end = lines.length - 1;
      const writing = site.isStreaming(msg) || (msg === site.assistantMessages().at(-1) && performance.now() - changedAt() < 1500);
      const asked = chat().askedOf(msg);
      return [i > 1 ? printOf(lines[0]) : "", i ? printOf(lines[i - 1]) : "^", i < end - writing ? printOf(lines[i + 1]) : writing ? "" : "$", asked && print(asked)];
    }
    // 4 … -4: is that around this line too? Below 0: it's another one with the same words. 0: nothing's known.
    function agrees(near, line, msg) {
      const s = agrees0(near, aroundOf(line, msg));
      // (notes from before main points were lines of their own: what's around it without those)
      const lines = near && s < 4 ? linesOf(msg) : [];
      return lines.some(hasUnder) && !hasUnder(line) ? Math.max(s, agrees0(near, aroundOf(line, msg, lines.filter((l) => !hasUnder(l))))) : s;
    }
    function agrees0(near, now) {
      if (!near || !now) return 0;
      const code = (p) => p[0] === "{"; // (of long code the page may hold a part, another one each time)
      const same = now.map((p, i) => (!p || !near[i] || (p === near[i] && p.length < 2) || (p !== near[i] && code(p) && code(near[i])) ? 0 : p === near[i] ? 1 : -1));
      return same.reduce((a, b) => a + b, 0) || (same.some(Boolean) ? -0.5 : 0);
    }
    // Older notes don't have it saved. Found on a page that held the whole chat, it's known while you're here.
    const learned = new Map(); // note id -> what's around its line
    const nearOf = (note) => note.near || learned.get(note.id);
    // The note's line, of all that say the same: the one with the same around it. Where nothing's known of that, its
    // answer's place among the others tells, as long as the page holds all of them. Today's pages hold a part of the
    // chat: there it has to be the only line known to say so.
    const unsure = new WeakSet(); // notes whose line can't be told from others that say the same
    const byWords = new WeakMap(); // notes placed because no other line is known to say it -> what was known then
    let news = 0;
    const known = () => (site._ver || 0) + news;
    const copyCame = () => (news++, anchorMiss.clear(), schedule());
    // (undefined: it can't be told yet)
    function ownLine(note, msgs, probe) {
      const all = chat().whole();
      const near = nearOf(note);
      const here = all ? msgs[note.msgIndex] : null;
      const loose = looseLine(note.lineText);
      let found = [];
      unsure.delete(note);
      byWords.delete(note);
      for (const m of msgs) {
        if (probe.length >= 8 && !looseText(m).includes(probe)) continue;
        for (const l of linesOf(m)) {
          const t = lineTextNow(l);
          const how = t === note.lineText ? 3 : looseLine(t) === loose ? 2 : t.startsWith(note.lineText.slice(0, 60)) ? 1 : 0;
          if (how) found.push({ l, m, how, a: near ? agrees(near, l, m) : 0, seen: l.getClientRects().length > 0 });
        }
      }
      if (found.some((x) => x.seen)) found = found.filter((x) => x.seen); // (a copy the site keeps hidden is a last resort)
      const best = (list) => list.sort((x, y) => y.a - x.a || (y.m === here) - (x.m === here) || y.how - x.how)[0];
      const like = found.filter((x) => x.a > 0);
      if (like.length) {
        const top = best(like);
        if (top.m === here || !like.some((x) => x.a === top.a && x.m !== top.m)) return top.l;
        return unsure.add(note), null;
      }
      const mine = found.filter((x) => x.m === here); // (nothing's known, or its answer was written anew)
      if (mine.length) return best(mine).l;
      const rest = found.filter((x) => (all || !x.a) && (x.how > 1 || note.lineText.length >= 60)); // (a few words more lines may start with)
      if (near && !rest.length) return null;
      const more = all ? { gone: 0, all: 0 } : chat().saying(note.lineText, copyCame);
      if (!more) return undefined;
      if (new Set(rest.map((x) => x.m)).size + more.gone > 1 || more.all > 1) return unsure.add(note), null;
      if (!rest.length) return null;
      if (!all) byWords.set(note, known());
      return best(rest).l;
    }
    function exactAnywhere(note, msgs) {
      const probe = looseLine(note.lineText.split("$")[0]).slice(0, 20);
      if (note.near || !chat().whole()) return ownLine(note, msgs, probe);
      unsure.delete(note);
      const mine = msgs[note.msgIndex];
      let el = mine && exactLine(note, mine, probe);
      if (el) learned.set(note.id, aroundOf(el, mine));
      else for (const m of msgs) if ((el = exactLine(note, m, probe))) break;
      return el || null;
    }
    // (sets closeOnly when only a line like it was found)
    function locate(note, force) {
      const msgs = site.assistantMessages();
      const el = exactAnywhere(note, msgs);
      if (el) {
        closeOnly.delete(note.id);
        return el;
      }
      if (el === undefined || unsure.has(note)) return null;
      // reading every line of a long chat closely takes a while: at most every few seconds
      // (while a reply streams the page changes all the time), and when other answers turn up
      const last = closeAt.get(note.id);
      const now = performance.now();
      if (!force && last && last.ver === site._ver && now - last.t < 4000) return null;
      closeAt.set(note.id, { t: now, ver: site._ver });
      const near = closeLine(note, msgs);
      if (near) closeOnly.set(note.id, site._ver);
      return near;
    }
    const closeOnly = new Map(); // note id -> answers version, for notes placed by a line like theirs
    const closeAt = new Map(); // note id -> { t, ver } when its line was last looked for closely
    // force: look now (you asked for this note), whenever it was last looked for
    function findAnchor(note, force) {
      let cached = anchorCache.get(note.id);
      // (placed by its words alone: until another answer turns up that says the same)
      if (cached && byWords.has(note) && byWords.get(note) !== known()) {
        cached = exactAnywhere(note, site.assistantMessages()) || null;
        if (cached) anchorCache.set(note.id, cached);
        else anchorCache.delete(note.id);
      }
      if (cached && cached.isConnected) {
        const shown = cached.getClientRects().length > 0;
        const close = closeOnly.get(note.id);
        if (shown && (close === undefined || (close === site._ver && performance.now() > settleUntil()))) return cached;
        // Its line is on the page but not shown (the site keeps a hidden copy, or drew the
        // answer again), or it was placed by a line like its own while the chat is still
        // coming in: now and then, look for its own line, shown.
        const t = hiddenLook.get(note.id) || 0;
        if (!force && performance.now() - t < 1000) return cached;
        hiddenLook.set(note.id, performance.now());
        if (close !== undefined) closeOnly.set(note.id, site._ver);
        const el = exactAnywhere(note, site.assistantMessages());
        if (el && el.getClientRects().length) {
          anchorCache.set(note.id, el);
          closeOnly.delete(note.id);
        }
        return anchorCache.get(note.id);
      }
      // A note whose line is gone (answer regenerated or edited) is looked for again at
      // most once a second: while a reply streams, the page changes on every token.
      const miss = anchorMiss.get(note.id);
      const ver = site._ver;
      if (miss && !force) {
        if (miss.gen === gen()) return null; // nothing changed since
        // and the longer it stays lost, the less often (1 s, 2 s, 4 s, up to 8 s); but at once
        // when other answers turn up, and often while the chat is opening
        const now = performance.now();
        const wait = miss.ver !== ver ? 0 : now < settleUntil() ? 1000 : Math.min(8000, 1000 * 2 ** miss.n);
        if (now - miss.t < wait) {
          if (!missTimer) missTimer = setTimeout(() => ((missTimer = 0), schedule()), wait - (now - miss.t) + 20);
          return null;
        }
      }
      const el = locate(note);
      if (el) {
        anchorCache.set(note.id, el);
        anchorMiss.delete(note.id);
      } else anchorMiss.set(note.id, { gen: gen(), ver, t: performance.now(), n: miss ? Math.min(miss.n + 1, 3) : 0 });
      return el || null;
    }
    // You go to another chat
    function forget() {
      for (const all of [anchorCache, anchorMiss, closeOnly, hiddenLook, lostIds, sought]) all.clear();
    }

    return {
      anchorCache, lostIds, sought, unsure, whyLost, setLost, exactAnywhere, findAnchor, print,
      aroundOf, agrees, nearOf, copyCame, forget,
    };
  },
};
