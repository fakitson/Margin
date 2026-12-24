// The chat you're in, read for the AI: from the site's own copy of it (claude.ai, ChatGPT), and from
// what this page has shown of it. What goes along of a long one is picked in context.js.
// Reads only: nothing on the page changes, and what it reads stays in memory.
(() => {
  if (window.MarginChat) return;
  const C = window.MarginContext;
  const { letters } = C;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 5000 }) : (f) => setTimeout(() => f({ timeRemaining: () => 10 }), 300);
  const COPY_MS = 10 * 60e3; // how long the site's copy is good for, while you ask about what's in it

  // site: the page's adapter; host: Margin's own layer. copy: what reads the site's own copy (or
  // nothing). cap: how long a chat can be before it's cut down. key(), gen(): the chat that's open,
  // and a number that goes up when the page changes. moved(): the chat that was here without an
  // address has this one now. The rest reads a line, a code block and the lines of an answer.
  function create({ site, host, copy, cap, key, gen, moved, linesOf, lineText, codeText, scrollerOf }) {
    // ---------- what the page has shown ----------
    // The page holds only the messages near the screen: the others are taken out as you scroll, and
    // come back as new elements. So what it has shown of this chat is kept here, in order.
    // A message: { role, el, ids, pos: how far down the chat it was, then: the one right after it }
    // and, once it has left the page, what was in it: { said, look, pictures }.
    let shown = { key: null, list: [], now: [], answers: [], mine: [], before: new Map() };
    const messageOf = new WeakMap(); // an element -> its message
    const others = new WeakMap(); // …of one that Margin doesn't know as an answer

    const ASIDE = ".sr-only, .cdk-visually-hidden"; // "You said:", for screen readers
    const texts = new WeakMap(); // an element -> { size, text }
    function textOf(role, el) {
      const size = (el.textContent || "").length;
      const was = texts.get(el);
      if (was && was.size === size) return was.text;
      let text = "";
      if (role === "assistant") text = linesOf(el).filter((l) => !l.closest(ASIDE)).map((l) => (l.matches("pre, [data-code-block]") ? codeText(l) : (l.matches("li") ? "- " : "") + lineText(l))).join("\n\n");
      else {
        // (read the same whether it's still in the page or not: its lines are its blocks)
        const c = el.cloneNode(true);
        c.querySelectorAll(`${ASIDE}, button, [role="button"], svg, style`).forEach((b) => b.remove());
        c.querySelectorAll("p, div, li, br, pre, h1, h2, h3, h4").forEach((b) => b.after("\n"));
        text = c.textContent.replace(/[^\S\n]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      }
      texts.set(el, { size, text });
      return text;
    }
    // Pictures you put in your message: the AI is told they were there (it can't see them this way),
    // so it doesn't guess what was in them.
    function picturesIn(role, el) {
      if (role !== "user") return 0;
      const turn = el.closest('[data-message-author-role="user"], user-query, [data-testid^="conversation-turn"], [data-chatgpt-search-unit-key$=":user"]') || el;
      return [...turn.querySelectorAll("img")].filter((i) => !host.contains(i) && Math.max(i.naturalWidth || 0, i.width || 0) >= 48).length;
    }
    const idsOf = (el) => {
      const a = el.closest("[data-message-id], [data-chatgpt-search-message-ids]");
      return a ? String(a.getAttribute("data-message-id") || a.getAttribute("data-chatgpt-search-message-ids")).split(/[\s,]+/).filter(Boolean) : [];
    };
    // How a message starts: enough to know it again
    const looks = new WeakMap(); // an element -> { gen, look }
    function lookOf(m) {
      if (!m.el) return m.look;
      const was = looks.get(m.el);
      if (was && (was.gen === gen() || !m.el.isConnected)) return was.look;
      const look = letters((m.el.textContent || "").slice(0, 400)).slice(0, 160);
      looks.set(m.el, { gen: gen(), look });
      return look;
    }
    const same = (a, b) => a.el === b.el || (a.role === b.role && (a.ids.length && b.ids.length ? a.ids.some((id) => b.ids.includes(id)) : !!lookOf(a) && lookOf(a) === lookOf(b)));

    // Called on every change of the page: other answers in it, or a while since the last look?
    let checked = { key: null, answers: null, at: 0 };
    function watch() {
      if (checked.key !== key() || checked.answers !== site.assistantMessages() || performance.now() - checked.at > 1000) seen();
    }
    // The messages so far
    function seen() {
      const k = key();
      const answers = site.assistantMessages();
      const mine = site.userMessages();
      const alike = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
      checked = { key: k, answers, at: performance.now() };
      if (shown.key === k && alike(answers, shown.answers) && alike(mine, shown.mine)) return shown.list;
      if (site.convKey() !== k && shown.key === k) return shown.list; // (you're on your way to another chat)
      // Another chat: for a moment the page still shows the one before it, which isn't part of this one
      if (shown.key !== k)
        shown = moved() === k ? { ...shown, key: k } : { key: k, list: [], now: [], answers: [], mine: [], before: new Map(shown.now.map((m) => [m.el, lookOf(m)])), till: performance.now() + 10000 };
      const els = [...answers, ...mine.filter((el) => !host.contains(el) && !mine.some((o) => o !== el && o.contains(el)) && !answers.some((a) => a.contains(el) || el.contains(a)))];
      const box = els.length && scrollerOf(els[0]);
      // where the chat begins on the screen (a chat that's drawn from its end up counts its scrolling back from there)
      const start = box ? box.getBoundingClientRect().top - box.scrollTop - (/reverse/.test(getComputedStyle(box).flexDirection) ? box.scrollHeight - box.clientHeight : 0) : -scrollY;
      const is = new Set(answers);
      const now = els
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { role: is.has(el) ? "assistant" : "user", el, ids: idsOf(el), pos: r.top - start, end: r.bottom - start, then: null };
        })
        .filter((m) => !shown.before.size || performance.now() > shown.till || shown.before.get(m.el) !== lookOf(m))
        .sort((x, y) => (x.end > x.pos && y.end > y.pos && Math.round(x.pos - y.pos)) || (x.el.compareDocumentPosition(y.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      const list = C.stitch(shown.list, now, same, {
        near: (i) => !!now[i + 1] && now[i + 1].pos - now[i].end < 1200, // (more room between them: others are missing there)
        reach: (m) => (m.ids.length || lookOf(m).length > 40 ? Infinity : lookOf(m).length > 12 ? 2000 : 60),
      });
      for (const m of list) if (m.el) messageOf.set(m.el, m);
      const left = shown.now.filter((m) => m.el && !m.el.isConnected);
      if (left.length && !leaving.length) idle(readLeaving);
      leaving.push(...left);
      const below = (box ? box.scrollHeight : document.documentElement.scrollHeight) - Math.max(0, ...now.map((m) => m.end));
      shown = { ...shown, list, answers, mine, now: list.filter((m) => m.el && m.el.isConnected), above: now.length ? now[0].pos : 0, below, least: Math.min(below, shown.least ?? Infinity) };
      return list;
    }

    // ---------- for finding a note's line again ----------
    // Does the page hold all of the chat? Not if there's room for more messages above its first one or below its
    // last one. (A page leaves some room of its own there, a screen at most: then what has been seen of the chat
    // tells. Gemini leaves none: it opens a chat with its last ten or so.)
    const away = (m) => !!m && !(m.el && m.el.isConnected);
    function whole() {
      const list = seen();
      const { now, answers, above, below, least } = shown;
      if (!now.length) return false;
      const some = innerHeight + 200;
      const rows = document.querySelector('[data-testid="transcript-row"], [data-turn-key], [data-app-action-timeline-scroll]'); // (a list known to hold a part only)
      if (above > (rows || away(list[0]) ? 140 : some) || below > (away(list.at(-1)) ? least + 100 : some)) return false;
      return site.name !== "gemini" || (answers.length < 10 && !away(list[0]) && !away(list.at(-1)));
    }
    // How your message starts that this answer came after ("": not known)
    const askedOf = (el) => askedAt(seen().indexOf(messageOf.get(el)));
    function askedAt(i) {
      const m = shown.list[i - 1];
      return m && m.role === "user" && m.then === shown.list[i] ? lookOf(m) || "" : "";
    }
    // How many answers say this line, besides the ones in the page: { gone: that the page has shown before, all: in the
    // site's copy (0 too if there's none, or it says it in another way) }. Nothing yet: the copy is on its way (then: came).
    const lineSets = new WeakMap(); // a message -> { text, lines: the letters of each }
    function saysIn(m, text, line) {
      let s = lineSets.get(m);
      if (!s || s.text !== text) {
        const lines = text.split(/\n{2,}/).flatMap((b) => [b, ...b.split("\n")]);
        lineSets.set(m, (s = { text, lines: new Set(lines.map((l) => letters(l.replace(/^\s*(?:[-*+>]|\d+[.)])\s+/, "").replace(/\]\([^)\s]*\)/g, "]")))) }));
      }
      return s.lines.has(line);
    }
    function goneWith(line) {
      const list = seen();
      const has = (m) => (m.el ? letters(m.el.textContent).includes(line) : saysIn(m, m.said || "", line));
      const gone = list.flatMap((m, i) => (m.role === "assistant" && away(m) && has(m) ? [{ m, i }] : []));
      // (Gemini loads older ones in above, so where one is changes: the same answer can be known twice)
      const twice = (a, b) => a.m !== b.m && lookOf(a.m) === lookOf(b.m) && (askedAt(a.i) && askedAt(b.i) ? askedAt(a.i) === askedAt(b.i) : (lookOf(a.m) || "").length > 40);
      const here = gone.length ? list.flatMap((m, i) => (m.role === "assistant" && !away(m) ? [{ m, i }] : [])) : [];
      return gone.filter((x, n) => !here.some((y) => twice(x, y)) && !gone.slice(0, n).some((y) => twice(x, y))).map((x) => x.m);
    }
    // Where the page last showed the answer with this line, that isn't in it now: how far down the chat (null: not known).
    // Of several: the one after your message that `its` says yes to.
    function shownAt(text, its) {
      const all = goneWith(letters(text));
      const m = all.find((m) => its(askedAt(shown.list.indexOf(m))));
      return m || all.length === 1 ? (m || all[0]).pos : null;
    }
    let looked = {}; // { key, done }: the chat whose copy was asked for, for its notes
    function saying(text, came) {
      if (hasCopy() && looked.key !== key()) {
        const me = (looked = { key: key(), done: !!copied() });
        if (!me.done) fetchCopy(COPY_MS, 4000).finally(() => ((me.done = true), came()));
      }
      if (hasCopy() && !looked.done) return null;
      const line = letters(text);
      if (!line) return { gone: 0, all: 0 };
      const gone = goneWith(line);
      const all = (copied() || []).filter((m) => m.role === "assistant" && saysIn(m, m.text || "", line));
      return { gone: gone.length, all: all.length };
    }
    // One that left the page is read when nothing else is going on, and its element let go of.
    const leaving = [];
    function readLeaving(time) {
      while (leaving.length) {
        const m = leaving.pop();
        if (m.el && !m.el.isConnected) Object.assign(m, { said: textOf(m.role, m.el), look: lookOf(m), pictures: picturesIn(m.role, m.el), el: null });
        if (time.timeRemaining() < 5) break;
      }
      if (leaving.length) idle(readLeaving);
    }
    // As the AI gets them. (Their text is read only once it's needed: that's the slow part.)
    const reading = (m, gap) => ({
      role: m.role,
      ids: m.ids,
      gap,
      of: m,
      get text() {
        return (this.was ??= m.el ? textOf(m.role, m.el) : m.said);
      },
      get pictures() {
        return m.el ? picturesIn(m.role, m.el) : m.pictures;
      },
    });
    const plainly = (m) => ({ role: m.role, text: m.text || "", files: m.files, media: m.media, pictures: m.pictures, gap: m.gap });
    const here = () => seen().map((m, i, all) => reading(m, i > 0 && all[i - 1].then !== m));

    // ---------- the site's own copy ----------
    // All of the chat, with the files you attached. Fetched when you point at a line or open the
    // question box; again only when you ask about something it doesn't have yet, not because you scrolled.
    const hasCopy = () => !!copy && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key() || "");
    // chat -> { all, at, had: the messages the page had shown by then, end: the last of them, size: how much
    // of that was there (-1: it was still being written) }
    const copies = new Map();
    let asking = null; // the one that's on its way: { key, promise }
    const copied = () => (copies.get(key()) || {}).all || null;
    function askCopy() {
      const k = key();
      if (asking && asking.key === k) return asking.promise;
      const list = shown.key === k ? shown.list : [];
      const end = list.at(-1);
      const c = { at: Date.now(), had: new Set(list), end, size: end && end.el && !site.isStreaming(end.el) ? end.el.textContent.length : -1 };
      const me = { key: k };
      asking = me;
      me.promise = copy
        .transcript(k, 1000)
        .then((all) => {
          if (!all || !all.length) return;
          if (copies.size > 3) copies.clear();
          copies.set(k, { ...c, all });
        })
        .catch(() => {})
        .finally(() => asking === me && (asking = null));
      return me.promise;
    }
    async function fetchCopy(maxAge, wait) {
      const c = copies.get(key());
      if (c && Date.now() - c.at < maxAge) return c.all;
      await within(askCopy(), wait).catch(() => {});
      return copied();
    }
    // Was that answer there, complete, when the copy was made? Then it's in the copy, also when it reads otherwise on the page.
    function sure(m) {
      const c = copies.get(key());
      if (!c || !m || !c.had.has(m.of)) return false;
      return m.of !== c.end || (c.size >= 0 && (!m.of.el || m.of.el.textContent.length === c.size));
    }
    async function copyFor(msgs, at, wait) {
      const all = await fetchCopy(COPY_MS, wait);
      const m = msgs[at];
      if (!all || !m || sure(m) || C.has(all, msgs, at) || (m.of.el && site.isStreaming(m.of.el))) return all;
      // (once for each answer, unless there's more of it since)
      if (m.of.tried === m.text.length) return all;
      m.of.tried = m.text.length;
      return fetchCopy(0, wait);
    }

    // ---------- the chat for a question ----------
    // All that's known of it: { msgs, mark: where the answer you asked about is (-1: none), heard }.
    // wait: how long the site's copy may take before what the page has shown is used instead (0: use what's here).
    async function conversation(msg, wait = 3000) {
      const known = here();
      let at = msg ? known.findIndex((m) => m.of === messageOf.get(msg)) : -1;
      if (msg && at < 0) {
        const m = others.get(msg) || { role: "assistant", el: msg, ids: [] };
        others.set(msg, m);
        at = known.push(reading(m, true)) - 1;
      }
      const all = !hasCopy() ? null : wait ? await copyFor(known, at, wait) : copied();
      const { msgs, mark } = all ? C.join(all, known, at, sure(known[at])) : { msgs: known, mark: at };
      // Does it go on above the first one? (The sites open a long chat at its end, and load the last ten or so.)
      const begins = all ? all.whole !== false : !(known[0] && known[0].of.pos > 1200) && known.filter((m) => m.role === "user").length < 10;
      const list = msgs.map(plainly);
      if (!begins && list[0]) list[0].gap = true;
      // A long one is read for what's in it now, a bit at a time, so the page isn't held up
      if (C.sizeOf(list) > cap) {
        let t = performance.now();
        for (const m of list) {
          C.read(C.fullOf(m));
          if (performance.now() - t < 8) continue;
          await sleep(0);
          t = performance.now();
        }
      }
      return { msgs: list, mark, heard: C.heardOf(list) };
    }
    // Started when the question box opens, so pressing Enter sends at once.
    let ready = null; // { msg, state, promise }
    function prepare(msg) {
      if (!msg) return null;
      const end = seen().at(-1);
      const state = [key(), shown.list.length, msg.textContent.length, end && end.el ? end.el.textContent.length : 0].join();
      if (ready && ready.msg === msg && ready.state === state) return ready.promise;
      if (hasCopy()) fetchCopy(COPY_MS, 0); // the slow part, started right now
      // the page is read a moment later, so the question box appears first
      const promise = sleep(0).then(() => conversation(msg, 8000));
      promise.catch(() => {});
      ready = { msg, state, promise };
      return promise;
    }
    // For a question you just asked: what was prepared, if it's ready in time; else what's known by now.
    async function gather(msg) {
      try {
        return await within(prepare(msg), hasCopy() && !copied() ? 3000 : 900);
      } catch {
        return conversation(msg, 0);
      }
    }
    // For a note whose line isn't on the page right now: the answer it's in, by its words.
    async function find(line, quote) {
      const conv = await conversation(null);
      for (const q of [line, quote]) {
        const mark = conv.msgs.findLastIndex((m) => m.role === "assistant" && C.quoteAt(m.text, q) >= 0);
        if (mark >= 0) return { ...conv, mark };
      }
      return null;
    }
    // What was said since a note last heard of the chat: { msgs, heard }. (None, too, when it can't be told.)
    async function since(heard) {
      let msgs = here();
      if (!heard) return { msgs: [], heard: C.heardOf(msgs) }; // (a note from before Margin kept that)
      let news = C.since(msgs, heard);
      if ((!news || news.some((m) => m.gap)) && hasCopy()) {
        const all = await fetchCopy(15000, 1500);
        const whole = all && C.join(all, msgs, -1).msgs;
        const more = whole && C.since(whole, heard);
        if (more) (msgs = whole), (news = more);
      }
      if (!news || !news.length) return { msgs: [], heard };
      return { msgs: news.map(plainly), heard: C.heardOf(msgs) };
    }
    // You point at a line: the site's copy is fetched now, so a quick question doesn't wait for it.
    const warm = () => void (hasCopy() && fetchCopy(COPY_MS, 0));

    return { watch, conversation, prepare, gather, find, since, warm, whole, askedOf, saying, shownAt, remembers: (text) => goneWith(letters(text)).length > 0 };
  }

  window.MarginChat = { create };
})();
