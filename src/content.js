// Margin: double-click any line of a Claude, ChatGPT or Gemini answer, ask about
// just that line, and get a short answer right next to it.
var __marginMain = () => {
  if (window !== window.top || window.__marginLoaded) return; // frames run nothing here
  window.__marginLoaded = true;

  // Margin was updated with this chat open? The background puts the new copy into the tab, and the
  // one from before steps aside as soon as it hears this (retire).
  const NEW_COPY = "margin-new-copy";
  document.dispatchEvent(new Event(NEW_COPY));
  // (Copies up to v1.3.0 don't know that word. They notice by themselves within a second or so, and
  // then ask you to reload the tab. No need any more: that message goes as soon as it comes.)
  const olderAsks = (e) => e.localName === "div" && /^✎ Margin was updated\. Reload/.test(e.textContent);
  const older = [...document.querySelectorAll("margin-notes, html > div")].filter((e) => e.localName === "margin-notes" || olderAsks(e));
  if (older.length) {
    older.forEach((e) => e.remove());
    new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach((e) => olderAsks(e) && e.remove()))).observe(document.documentElement, { childList: true });
  }
  // What Margin listens to on the page: all of it ends together when this copy steps aside
  const leaving = new AbortController();
  const hear = (where, type, fn, opts) => where.addEventListener(type, fn, { ...(typeof opts === "object" ? opts : { capture: !!opts }), signal: leaving.signal });

  const API = window.MarginClaude;
  const STUDY = globalThis.MarginStudy;
  // Study mode and its parts (src/study.js). Off: just your questions and their answers.
  let study = { on: false, colors: false, quiz: false, cards: false };
  // How well you understand a note, like ticking it off: red = focus on this, amber = take
  // another look, green = got it. A note starts unsorted, in Margin's own colour. The names
  // and colours can be changed in Settings ("levels" in storage).
  const UNSORTED = "#c96442";
  const LEVEL_IDS = ["focus", "review", "got"];
  const LEVEL_DEFAULTS = {
    focus: { name: "Focus", hint: "Important. Focus on this", color: "#d6443a" },
    review: { name: "Review", hint: "Take another look", color: "#e09a14" },
    got: { name: "Got it", hint: "Understood", color: "#2e9c5a" },
  };
  const OK_COLOR = /^#[0-9a-f]{6}$/i;
  let levels = LEVEL_DEFAULTS;
  function setLevels(custom) {
    const c = custom && typeof custom === "object" ? custom : {};
    levels = Object.fromEntries(
      LEVEL_IDS.map((id) => {
        const d = LEVEL_DEFAULTS[id];
        const x = c[id] || {};
        return [id, { name: String(x.name || "").trim().slice(0, 24) || d.name, hint: d.hint, color: OK_COLOR.test(x.color) ? x.color : d.color }];
      })
    );
  }
  chrome.storage.local.get("levels").then((r) => {
    setLevels(r.levels);
    store.notes.forEach((n) => renderNote(n));
  }).catch(() => {});
  const levelOf = (n) => (n && LEVEL_IDS.includes(n.level) ? n.level : null);
  // (its colour shows only with Study mode's colours on; what you marked is kept either way)
  const shownLevel = (n) => (study.colors ? levelOf(n) : null);
  const colorOf = (n) => (shownLevel(n) ? levels[n.level].color : UNSORTED);
  // the colours notes had before levels (v0.17 and older) that mean the same thing
  const OLD_COLOR_LEVEL = { "#c2413b": "focus", "#b5832a": "review", "#2f7d6d": "got" };
  const CODE_SEL = "pre, [data-code-block]"; // (ChatGPT's newest pages: an editor in a box)
  const LINE_SEL = `p, li, h1, h2, h3, h4, h5, h6, ${CODE_SEL}, blockquote, .katex-display, tr`;
  const ATOMIC_SEL = `${CODE_SEL}, .katex-display, tr, blockquote`;
  // blocks of text (never a whole chat turn), and what makes a part of the page an answer
  const BLOCK_SEL = `${LINE_SEL}, ol, ul, table, thead, tbody`;
  const PROSE_SEL = `p, ${CODE_SEL}, ol, ul, blockquote, table, h1, h2, h3, h4, h5, h6, .katex`;
  const MORE = ["Simpler", "More detail"]; // one-click follow-ups under an answer
  const QUICK = ["Why?", "Explain simply", "Where's this from?"]; // quick questions in the question box: one short row (in a slim box the first two)
  const JUST_ENTER = "Explain this."; // Enter without a question…
  const MEANS_Q = "What does this mean here?"; // …about a word or two
  // Typing in Margin's own boxes stays there: the site must not see these events
  // (a paste reaches the page as a paste on <margin-notes>, which it may take for its own chat box).
  const INPUT_EVENTS = ["keypress", "keyup", "input", "beforeinput", "paste", "cut", "copy", "compositionstart", "compositionupdate", "compositionend"];

  // ---------- site adapter (the only DOM knowledge about the host site) ----------
  // name: "claude" | "chatgpt" | "gemini". usesHelper: the site has no API Margin can
  // use, so questions always go through a background tab of the site (helper.js).

  // Which claude.ai chat this page shows (notes are saved per chat), or null:
  //   /chat/<uuid>                                classic chats, also chats in a classic Project
  //   /code/session_<id>                          a Claude Code session (newer Projects' threads)
  //   /code/project/<chan>?thread=<id>            a thread of a newer Project -> project_<chan>_<id>
  //   /code/project/<chan>                        that Project's own chat     -> project_<chan>
  //   /code/<…>/<id>, /code/…?thread=<id>         other Claude Code pages showing a chat -> code_<id>
  // Only the first kind can be read through claude.ai's chat API (isChatId below);
  // the others are read from the page.
  function claudeKey(loc) {
    const path = loc.pathname;
    const q = new URLSearchParams(loc.search);
    const safe = (s) => String(s || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
    const chat = path.match(/\/chat\/([0-9a-f-]{36})(?:[/?#]|$)/i);
    if (chat) return chat[1];
    if (!/^\/code(\/|$)/.test(path)) return null;
    const segs = path.split("/").filter(Boolean).slice(1).map(safe);
    const after = (word) => {
      const i = segs.findIndex((s) => s.toLowerCase() === word);
      return i >= 0 && segs[i + 1] ? segs[i + 1] : "";
    };
    const thread = safe(q.get("thread") || q.get("threadId") || q.get("thread_id") || after("thread") || after("threads"));
    const session = segs.find((s) => /^session_[A-Za-z0-9]{8,}$/.test(s)) || (safe(q.get("session")).match(/^session_[A-Za-z0-9]{8,}$/) || [])[0];
    // /code/projects/browse, /code/project/new and the like are pages, not projects
    const NOT_IDS = /^(?:browse|new|all|list|settings|search|recent|archived|shared|create|edit|manage|index)$/i;
    const project = [after("project"), after("projects")].find((s) => s && !NOT_IDS.test(s)) || "";
    if (project) return `project_${project}${thread ? `_${thread}` : ""}`;
    if (session) return session;
    if (thread) return `code_${thread}`;
    // a chat-like id further down (settings, environments and the like are not chats)
    const id = [...segs].reverse().find((s) => /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:session|thread|cmsg|chat|conv|conversation)[_-][A-Za-z0-9_-]{6,})$/i.test(s));
    return id ? `code_${id}` : null;
  }
  // a tinted background (not transparent) in a computed style
  const visibleBg = (c) => !!c && c !== "transparent" && !/rgba\([^)]*,\s*0(\.0+)?\)$/.test(c);
  // the background the page shows behind an element
  function pageBg(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor;
      if (visibleBg(c)) return c;
    }
    return "rgb(255, 255, 255)";
  }
  // A chat without an address of its own: a temporary chat, ChatGPT without a login, or the first
  // moments of a new chat. Its notes live as long as it does, on this page; they're kept from
  // the moment it gets an address (see onRoute).
  const HERE = "here";
  const SITE_NAME = /(^|\.)chatgpt\.com$|(^|\.)openai\.com$/.test(location.hostname) ? "chatgpt" : /(^|\.)gemini\.google\.com$/.test(location.hostname) ? "gemini" : "claude";
  const site = {
    name: SITE_NAME,
    label: { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" }[SITE_NAME],
    usesHelper: SITE_NAME !== "claude",
    convKey() {
      try {
        return this._convKey();
      } catch {
        return null;
      }
    },
    _convKey() {
      const shared = location.pathname.match(/^(?:\/u\/\d+)?\/share\/(?:e\/)?([\w-]{8,80})(?:\/|$)/); // a chat someone shared with you
      if (shared) return `share_${shared[1]}`;
      if (this.name === "claude") return claudeKey(location) || this._here();
      const re = {
        chatgpt: /\/c\/([0-9a-f-]{20,})/i,
        // gemini.google.com/app/<id> or /gem/<gem>/<id>, optionally behind /u/<n>
        gemini: /^(?:\/u\/\d+)?\/(?:app|gem\/[^/]+)\/([0-9a-f]{8,})(?:[/?#]|$)/i,
      }[this.name];
      const m = location.pathname.match(re);
      return m ? m[1] : this._here();
    },
    // (from its first answer on, while anything of it is on the page; not in Margin's own tab)
    _here() {
      if (document.documentElement.hasAttribute("data-margin-helper")) return null;
      const sel = [this.KNOWN, this.HINTS, convKey === HERE && this.USER].filter(Boolean).join(", ");
      return [...document.querySelectorAll(sel)].some((m) => !m.closest(this.SKIP)) ? HERE : null;
    },
    // Known markers for the answers (Claude, ChatGPT, Gemini). Sites change their markup
    // often, so these are only hints: when none of them is on the page, Margin tries the
    // softer per-site HINTS, then a structural guess from the layout (_guess).
    KNOWN: '.font-claude-response, .font-claude-message, [data-margin-assistant], [data-testid="assistant-message"], [data-message-author-role="assistant"], div[data-chatgpt-assistant-response] div[data-response-body], [data-markdown-text-style="assistant-message"], message-content, .model-response-text, [data-role="assistant"], [data-author="assistant"], [data-sender="assistant"], [data-message-role="assistant"]',
    USER: '[data-testid="user-message"], .font-user-message, [data-margin-user], [data-message-author-role="user"], [class*="user-message"], div[data-user-message-bubble], [data-chatgpt-search-unit-key$=":user"]:not(:has([data-user-message-bubble])), user-query, .query-text, [data-role="user"], [data-author="user"], [data-sender="user"], [data-message-role="user"], [data-turn="user"], .user-query-bubble-with-background',
    SKIP: 'nav, aside, header, footer, bard-sidenav, mat-sidenav, side-navigation-v2, form, button, textarea, [contenteditable="true"], [role="dialog"], [role="menu"], [role="navigation"], [role="complementary"], margin-notes',
    // Second tier: names that are less specific than KNOWN but have outlived several
    // redesigns of each site (ChatGPT's turns are <article>s with a .markdown body;
    // Gemini keeps .markdown-main-panel and model-response-message-content ids).
    HINTS: {
      chatgpt: 'article[data-turn="assistant"] .markdown, article[data-testid^="conversation-turn"] .markdown, .markdown.prose',
      gemini: '[id^="model-response-message-content"], .markdown-main-panel, structured-content-container .markdown',
    }[SITE_NAME],
    // where an answer's turn ends when climbing from one of its lines (structural guess)
    TURN: 'article, [role="article"], [data-testid^="conversation-turn"]',
    answerOf(el) {
      try {
        return this._answerOf(el);
      } catch {
        return null; // odd markup: no ✎ on this line, never an error
      }
    },
    _answerOf(el) {
      if (!el || !(el instanceof Element)) return null;
      const known = el.closest(this.KNOWN);
      if (known) {
        let top = known;
        while (top.parentElement && top.parentElement.closest(this.KNOWN)) top = top.parentElement.closest(this.KNOWN);
        return top;
      }
      if (el.closest(this.SKIP) || el.closest(this.USER)) return null;
      // Climb until the next step up would also contain one of your messages or the
      // chat box. What's left is one answer. Pages whose markup Margin doesn't know
      // (Claude Code's web UI in the newer Projects, a redesign) don't mark your
      // messages, so a turn that sits next to a message bubble (yours) also stops the climb.
      const blocked = this._blocked; // (during _guess: the elements that hold a message of yours or the chat box)
      let a = el;
      for (;;) {
        const p = a.parentElement;
        if (!p || p === document.body || p === document.documentElement || p.matches("main")) break;
        if (blocked ? blocked.has(p) : p.querySelector(this.USER) || p.querySelector('[contenteditable="true"], textarea, form')) break;
        if (!a.matches(BLOCK_SEL) && p.childElementCount > 1) {
          let userSib = false;
          let otherTurn = false;
          for (const c of p.children) {
            if (c === a) continue;
            if (this._userish(c)) {
              userSib = true;
              this._users.add(c);
            } else if (!otherTurn && (c.matches(LINE_SEL) || c.querySelector(LINE_SEL))) otherTurn = true;
          }
          // a itself is your message, next to other turns: not an answer
          if ((userSib || otherTurn) && this._userish(a)) {
            this._users.add(a);
            return null;
          }
          if (userSib) break;
        }
        // a chat turn (ChatGPT's are <article>s): one answer, whatever sits next to it
        if (a.matches(this.TURN) && p.childElementCount > 1) break;
        a = p;
      }
      return a === el ? el.parentElement : a;
    },
    // Does this element look like one of your own messages (a bubble) on a page
    // whose markup Margin doesn't know? Your messages sit in a tinted, rounded
    // bubble or are pushed to the right; answers are plain prose on the page.
    _userCache: new WeakMap(),
    _users: new Set(),
    _userish(el) {
      // (asked for every turn of a long chat during one search: each answer only once)
      const seen = this._once && this._once.get(el);
      if (seen !== undefined) return seen;
      const v = this._userish0(el);
      if (this._once) this._once.set(el, v);
      return v;
    },
    _userish0(el) {
      if (el.matches(this.USER) || el.querySelector(this.USER)) return true;
      if (el.matches(BLOCK_SEL) || el.matches("code, img, svg, button, a, input, script, style, template") || el.closest(this.SKIP)) return false;
      const c = this._userCache.get(el);
      if (c && c.n === el.childElementCount) return c.v;
      let v = false;
      try {
        v = this._bubble(el);
      } catch {}
      this._userCache.set(el, { n: el.childElementCount, v });
      return v;
    },
    _bubble(el) {
      const len = (n) => (n.textContent || "").trim().length;
      const total = len(el);
      if (!total || !el.parentElement || el.querySelector("h1, h2, h3, h4, h5, h6, .katex-display, table")) return false;
      const page = pageBg(el.parentElement);
      let n = el;
      // (ChatGPT's bubble sits about 7 wrappers deep in its turn)
      for (let d = 0; d < 9; d++) {
        if (!n.matches(`${CODE_SEL}, code`) && !n.closest(CODE_SEL)) {
          const cs = getComputedStyle(n);
          const bg = cs.backgroundColor;
          // (inline chips, like a tool call's label, are not message bubbles)
          if (visibleBg(bg) && bg !== page && parseFloat(cs.borderTopLeftRadius) >= 4 && !cs.display.startsWith("inline")) return true;
        }
        let best = null;
        let bl = 0;
        for (const ch of n.children) {
          const l = len(ch);
          if (l > bl) (best = ch), (bl = l);
        }
        if (!best || bl < total * 0.6) break;
        n = best;
      }
      // pushed to the right of the column, like a chat bubble
      const list = el.parentElement.getBoundingClientRect();
      const r = n.getBoundingClientRect();
      if (!list.width || !r.width) return false;
      return r.width < list.width * 0.8 && r.left - list.left > list.width * 0.2 && list.right - r.right < list.width * 0.12;
    },
    // The answers on the page. Recomputed only when the page changed outside the answers
    // found last time (_dirty, set by the MutationObserver): while an answer streams in,
    // only its own text changes, and a long chat isn't searched again on every token.
    // A full search still runs every few seconds, to pick up what the observer can't see.
    _dirty: true,
    _at: 0,
    _set: new Set(),
    assistantMessages() {
      if (this._gen === domGen && this._msgs) return this._msgs;
      const now = performance.now();
      const prev = this._msgs || [];
      try {
        const fresh = prev.every((m) => m.isConnected);
        if (fresh && !this._dirty && now - this._at < 3000) {
          this._gen = domGen;
          return prev;
        }
        // the page keeps changing outside the answers (a sidebar, a toolbar): look again at
        // most every so often, and once more when that time is up
        const wait = (this._guessed ? 300 : 100) - (now - this._at);
        if (fresh && wait > 0) {
          if (!this._retry) this._retry = setTimeout(() => ((this._retry = 0), domGen++, schedule()), wait + 5);
          this._gen = domGen;
          return prev;
        }
        const msgs = this._find();
        this._dirty = false;
        this._at = performance.now();
        for (const m of prev) if (!this._set.has(m)) m.removeAttribute("data-margin-answer"); // no longer an answer
        for (const m of msgs) if (!m.hasAttribute("data-margin-answer")) m.setAttribute("data-margin-answer", "");
        return msgs;
      } catch {
        // a heuristic broke on markup it didn't expect: keep what was found before
        // (no ✎ on new answers this time), never a broken page
        this._blocked = null;
        this._gen = domGen;
        this._msgs = prev.filter((m) => m.isConnected);
        this._set = new Set(this._msgs);
        return this._msgs;
      }
    },
    // Is this node inside one of the answers found last time? (Changes there don't
    // change which answers there are.)
    inAnswer(node) {
      const el = node && (node.nodeType === 1 ? node : node.parentElement);
      const a = el && el.closest("[data-margin-answer]");
      return !!a && this._set.has(a);
    },
    _top(sel) {
      return [...document.querySelectorAll(sel)].filter((k) => !k.parentElement || !k.parentElement.closest(sel));
    },
    // (some of ChatGPT's pages hold the whole chat twice, one of them hidden)
    _seen(list) {
      if (this.name !== "chatgpt" || list.length < 2) return list;
      const seen = list.filter((a) => a.getClientRects().length > 0);
      return seen.length ? seen : list;
    },
    // the part of the page that is the chat (not the sidebar), when the site marks it
    _inMain(list) {
      const main = document.querySelector('main, [role="main"]');
      if (!main) return list;
      const inside = list.filter((a) => main.contains(a));
      // ChatGPT and Gemini keep the conversation in <main>; on Claude only prefer it
      return inside.length || this.name !== "claude" ? inside : list;
    },
    _find() {
      // If the site marks its answers, trust only those. The structural guess is a
      // fallback for when the markers disappear (it can swallow the sidebar otherwise).
      const before = this._msgs;
      const known = this._seen(this._top(this.KNOWN));
      this._guessed = !known.length;
      this._gen = domGen;
      let out = known;
      if (known.length) this._wasGuess = false;
      if (!known.length) {
        this._users = new Set();
        this._once = new Map();
        try {
          const hinted = this.HINTS ? this._inMain(this._top(this.HINTS).filter((a) => !a.closest(this.SKIP) && !a.closest(this.USER) && this._prose(a))) : [];
          out = hinted.length ? hinted : this._guess();
          this._wasGuess = !hinted.length;
          this._msgs = out;
          this._set = new Set(out);
          this._turnUsers(out);
        } finally {
          this._once = null;
        }
      }
      // which answers are on the page changed (a chat loading, older turns coming in): _ver
      // moves on, so notes whose line wasn't found are looked for again at once
      if (!before || before.length !== out.length || out.some((m, i) => m !== before[i])) this._ver = (this._ver || 0) + 1;
      this._msgs = out;
      this._set = new Set(out);
      return out;
    },
    _guess() {
      // Every element that holds one of your messages or the chat box, worked out once
      // (asking each step of each climb would search the whole chat again and again).
      const blocked = new Set();
      for (const u of document.querySelectorAll(`${this.USER}, [contenteditable="true"], textarea, form`)) for (let n = u.parentElement; n && !blocked.has(n); n = n.parentElement) blocked.add(n);
      this._blocked = blocked;
      const seen = new Set();
      const out = [];
      // Answers found last time are kept as they are (an answer streaming in isn't worked
      // out again from scratch), unless one of your messages or the chat box is inside one
      // now. Every 10 s everything is worked out again.
      const now = performance.now();
      const keep = new Set();
      if (this._wasGuess && now - this._fullAt < 10000) {
        for (const a of this._msgs || []) if (a.isConnected && !blocked.has(a)) seen.add(a), out.push(a), keep.add(a);
      } else this._fullAt = now;
      try {
        for (const el of document.body.querySelectorAll(LINE_SEL)) {
          let inside = false;
          for (let n = el.parentElement; n && !inside; n = n.parentElement) inside = seen.has(n);
          if (inside) continue;
          // text only screen readers get ("ChatGPT said:") is not a line of an answer
          const r = el.getBoundingClientRect();
          if (r.width <= 1 || r.height <= 1) continue;
          const a = this.answerOf(el);
          if (a && !seen.has(a)) {
            seen.add(a);
            out.push(a);
          }
        }
      } finally {
        this._blocked = null;
      }
      // drop answers nested inside other answers, and lists of links (a sidebar of
      // chats is not an answer)
      return this._inMain(out.filter((a) => !out.some((b) => b !== a && b.contains(a)) && (keep.has(a) || this._prose(a))));
    },
    // Your own messages, when the site doesn't mark them: what sits between the answers.
    // In the list that holds the turns, a turn with text and no answer in it is yours;
    // inside an answer's own turn, a bubble beside it is.
    _turnUsers(answers) {
      if (answers.length < 1) return;
      const owner = new Map();
      const shared = new Set();
      for (const a of answers)
        for (let n = a.parentElement; n && n !== document.body; n = n.parentElement) {
          const o = owner.get(n);
          if (o === undefined) owner.set(n, a);
          else if (o !== a) {
            shared.add(n);
            break;
          }
        }
      const done = new Set();
      for (const a of answers) {
        let n = a;
        for (let d = 0; d < 12 && n.parentElement && n.parentElement !== document.body; d++) {
          const p = n.parentElement;
          const top = shared.has(p) || p.matches("main");
          for (const c of p.children) {
            if (c === n || done.has(c) || owner.has(c) || this._set.has(c)) continue;
            done.add(c);
            if (c.closest(this.SKIP)) continue;
            if (top ? (c.textContent || "").trim() && !c.querySelector(this.SKIP) : this._userish(c)) this._users.add(c);
          }
          if (top) break;
          n = p;
        }
      }
    },
    _prose(a) {
      if (a.closest("margin-notes") || !(a.matches(PROSE_SEL) || a.querySelector(PROSE_SEL))) return false;
      const total = (a.textContent || "").trim().length;
      let linked = 0;
      for (const l of a.querySelectorAll("a, button")) if (!l.parentElement.closest("a, button")) linked += (l.textContent || "").trim().length;
      return linked <= total * 0.5;
    },
    userMessages() {
      try {
        this.assistantMessages(); // finds the bubbles on markup Margin doesn't know
        if (this._usersFor === domGen && this._yours) return this._yours;
        const known = this._seen([...document.querySelectorAll(this.USER)]);
        this._usersFor = domGen;
        return (this._yours = this._guessed ? [...new Set([...known, ...[...this._users].filter((u) => u.isConnected)])] : known);
      } catch {
        return [];
      }
    },
    isStreaming(msg) {
      if (!msg || !msg.isConnected) return false;
      if (msg.closest('[data-is-streaming="true"]') && !msg.closest('[data-is-streaming="false"]')) return true;
      // ChatGPT marks a finished answer; while it streams the marker is missing.
      const resp = msg.matches('[data-chatgpt-assistant-response]') ? msg : msg.closest('[data-chatgpt-assistant-response]');
      return !!resp && !resp.hasAttribute('data-final-response');
    },
    title() {
      return (document.title || "").replace(/\s*[-–|]\s*(Claude|ChatGPT|(Google )?Gemini)\s*$/i, "").replace(/^\s*(Claude|ChatGPT|(Google )?Gemini)\s*$/i, "").trim() || "Chat";
    },
    composer() {
      // (the last one found, while it's there: a very long page takes a while to search, and the notes bar asks every second)
      const was = this._box;
      if (was && was.isConnected && performance.now() - this._boxAt < 3000 && was.getClientRects().length > 0) return was;
      this._boxAt = performance.now();
      return (this._box = this._findBox());
    },
    _findBox() {
      // ChatGPT's composer is a ProseMirror editor, but so is every answer, and the
      // site keeps a hidden copy of the composer too. Take the one on screen.
      const sel =
        this.name === "chatgpt"
          ? 'div.ProseMirror[data-composer-markdown], #prompt-textarea, form[data-chatgpt-composer] [contenteditable="true"], form[data-composer-placement] [contenteditable="true"], textarea'
          : '#prompt-textarea, div.ProseMirror[contenteditable="true"], rich-textarea .ql-editor[contenteditable="true"], [contenteditable="true"][role="textbox"], textarea';
      // Claude Code's web UI marks its chat box (a tiptap editor); prefer it over any other editable spot
      const pref = this.name === "claude" ? [...document.querySelectorAll('[data-composer-editor][contenteditable="true"], fieldset[data-cds="ChatComposer"] [contenteditable="true"]')] : [];
      // the last resort, if the site renamed its chat box: any editable spot on screen outside the answers
      const any = '[contenteditable="true"][role="textbox"], textarea, [contenteditable="true"]';
      try {
        const all = [...pref, ...document.querySelectorAll(sel), ...document.querySelectorAll(any)].filter((e) => !e.closest("margin-notes, [data-margin-answer]"));
        return all.find((e) => e.getClientRects().length > 0) || null;
      } catch {
        return null;
      }
    },
    isDark() {
      const h = document.documentElement;
      const mode = (h.dataset.mode || h.dataset.theme || "").toLowerCase();
      if (mode) return mode.includes("dark");
      if (h.classList.contains("dark") || h.classList.contains("dark-theme")) return true;
      const b = document.body && document.body.classList; // Gemini: dark-theme / light-theme on <body>
      if (b && b.contains("dark-theme")) return true;
      if (b && (b.contains("light-theme") || h.classList.contains("light"))) return false;
      // no marker Margin knows: go by how bright the page behind the answers is
      try {
        const first = this._msgs && this._msgs.find((m) => m.isConnected);
        for (let n = first || document.body; n && n.nodeType === 1; n = n.parentElement) {
          const c = getComputedStyle(n).backgroundColor;
          if (!visibleBg(c)) continue;
          const [r, g, bl] = (c.match(/[\d.]+/g) || []).map(Number);
          if (c.startsWith("rgb")) return 0.2126 * r + 0.7152 * g + 0.0722 * bl < 110;
          break;
        }
      } catch {}
      return matchMedia("(prefers-color-scheme: dark)").matches;
    },
  };

  // ---------- helpers ----------
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const h = (tag, cls, html) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (html != null) el.innerHTML = html;
    return el;
  };
  const uid = () => Math.random().toString(36).slice(2, 10);

  // Math on the page -> its TeX, exactly once: $…$ inline, $$…$$ display. KaTeX keeps the
  // TeX in a MathML annotation beside an aria-hidden HTML copy, and Gemini also in
  // data-math. A formula with no TeX kept keeps only its visible copy (never both, so no
  // "x2x2"); one the site couldn't render (.katex-error) is its own TeX already.
  const MATH_SEL = "[data-math], .katex-display, .katex, .katex-error";
  const texDelim = (t, display) => ((t = String(t || "").trim()) ? (display ? ` $$${t}$$ ` : `$${t}$`) : "");
  function mathToTex(root) {
    for (const k of root.querySelectorAll(MATH_SEL)) {
      if (!root.contains(k)) continue; // inside a formula already replaced
      let t;
      if (k.hasAttribute("data-math")) t = texDelim(k.getAttribute("data-math"), k.matches(".math-block, div"));
      else if (k.matches(".katex-error")) t = texDelim(k.textContent, !!k.closest(".katex-display"));
      else {
        const a = k.querySelector('annotation[encoding="application/x-tex"]');
        const vis = k.querySelector(".katex-html");
        t = a ? texDelim(a.textContent, k.matches(".katex-display") || !!k.closest(".katex-display")) : ` ${(vis || k).textContent} `;
      }
      k.replaceWith(document.createTextNode(t));
    }
  }
  function lineText(el) {
    const wrap = el.parentElement && el.parentElement.closest("[data-math]");
    if (wrap) return norm(`$$${wrap.getAttribute("data-math")}$$`);
    const row = el.tagName === "TR";
    if (!row && !el.querySelector(MATH_SEL)) return norm(el.textContent); // plain text: no copy needed
    const clone = el.cloneNode(true);
    mathToTex(clone);
    // a table row reads "cell | cell", not the cells run together
    return row ? [...clone.children].map((c) => norm(c.textContent)).join(" | ") : norm(clone.textContent);
  }
  // ---------- code ----------
  // On the page a code block is one element. What you read, and double-click, is one line of it.
  // What the site puts around the code (its language, Copy) isn't part of it.
  const NOT_CODE = "button, [role=button], svg, style, script, [data-margin-spacer]";
  const CODE_IN = "code, .cm-content"; // the code itself, in its block
  const codeSeen = new Map(); // a code block -> { bits, text, rows, box, views }, until something in it changes (see pageWatch)
  function codeOf(pre) {
    const was = codeSeen.get(pre);
    if (was) return was;
    const bits = []; // { n: a piece of text, len, at: where it starts in the code, raw: …and in all the block says }
    let text = "";
    let raw = 0;
    // (each word is an element, thousands in a long script: how one is shown is asked once per tag, class and style)
    const kinds = new Map();
    const under = (map, k) => map.get(k) || (map.set(k, new Map()), map.get(k));
    const kindOf = (el) => {
      const same = under(under(kinds, el.tagName), el.className);
      const style = el.getAttribute("style");
      // (code that has left the page: by what it is)
      if (!same.has(style)) same.set(style, el.isConnected ? getComputedStyle(el).display : /^(DIV|P|LI|TR|PRE)$/.test(el.tagName) ? "block" : "inline");
      return same.get(style);
    };
    const newLine = () => void (text && !text.endsWith("\n") && (text += "\n"));
    const named = !!pre.querySelector(CODE_IN);
    const read = (el, on) => {
      for (let c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          if (on && c.length) bits.push({ n: c, len: c.length, at: text.length, raw }), (text += c.data);
          else if (c.data.includes("\n")) newLine(); // (between two <code>s, each a line)
          raw += c.length;
        } else if (c.nodeType !== 1) continue;
        else if (c.tagName === "BR") on && (text += "\n");
        else {
          const inside = on || c.matches(CODE_IN);
          const kind = c.matches(NOT_CODE) ? "none" : inside ? kindOf(c) : "";
          if (kind === "none") {
            raw += c.textContent.length;
            continue;
          }
          const own = inside && !/^(inline|contents|ruby)/.test(kind); // a line of its own
          if (own) newLine();
          read(c, inside);
          if (own) newLine();
        }
      }
    };
    read(pre, !named);
    const rows = []; // the lines that say something: { no: 1, 2, …, from, to: the whole line, a, b: without the space around it }
    let from = 0;
    text.split("\n").forEach((l, i) => {
      const a = l.search(/[^\s\u200b]/);
      if (a >= 0) rows.push({ no: i + 1, from, to: from + l.length, a: from + a, b: from + l.trimEnd().length });
      from += l.length + 1;
    });
    // what holds all of it, and the boxes it scrolls in (what sticks out of them isn't on the screen)
    let box = bits.length ? bits[0].n.parentElement : pre;
    while (box !== pre && !box.contains(bits.at(-1).n)) box = box.parentElement;
    const views = [pre];
    for (let el = box; el && el !== pre && el !== document.body; el = el.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowX)) views.push(el);
    const outer = pre.parentElement;
    if (outer && /auto|scroll|hidden|clip/.test(getComputedStyle(outer).overflowX)) views.push(outer);
    const code = { bits, text, rows, box, views };
    if (codeSeen.size > 60) codeSeen.clear(); // (each is quick to read again)
    codeSeen.set(pre, code);
    return code;
  }
  // The first piece of its text that ends after character a, and the last one that starts before b
  function ends(code, a, b) {
    const seek = (past) => {
      let lo = 0;
      let hi = code.bits.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (past(code.bits[mid])) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    };
    return [code.bits[seek((x) => x.at + x.len > a)], code.bits[seek((x) => x.at >= b) - 1]];
  }
  // Characters a to b of the code, as a stretch of the page
  function stretch(code, a, b, r = document.createRange()) {
    const [first, last] = ends(code, a, b);
    r.setStart(first.n, Math.max(0, a - first.at));
    r.setEnd(last.n, Math.min(last.len, b - last.at));
    return r;
  }
  // …and where they are in all the block says
  const rawOf = (code, a, b) => {
    const [first, last] = ends(code, a, b);
    return { s: first.raw + Math.max(0, a - first.at), e: last.raw + Math.min(last.len, b - last.at) };
  };
  // What you see of a code block: a long line goes on under its edge
  function viewOf(pre) {
    let { left, right, top, bottom } = pre.getBoundingClientRect();
    for (const v of codeOf(pre).views) {
      const r = v.getBoundingClientRect();
      (left = Math.max(left, r.left)), (right = Math.min(right, r.right)), (top = Math.max(top, r.top)), (bottom = Math.min(bottom, r.bottom));
    }
    return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  }
  const ruler = document.createRange(); // (one for all measuring: the page keeps every range it's given up to date)
  const rowRect = (code, row) => stretch(code, row.a, row.b, ruler).getBoundingClientRect();
  // The line of code at this height, or null: an empty one, or above or below the code
  function rowAt(pre, y) {
    const code = codeOf(pre);
    const first = code.rows[0];
    if (!first) return null;
    const near = Math.min(6, rowRect(code, first).height * 0.3); // (half the space between two lines)
    let lo = 0;
    let hi = code.rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (rowRect(code, code.rows[mid]).top - near <= y) lo = mid;
      else hi = mid - 1;
    }
    const r = rowRect(code, code.rows[lo]);
    return r.height && y >= r.top - near && y <= r.bottom + near ? code.rows[lo] : null;
  }
  // The language, where the site only writes it over the code
  function langOver(pre, box) {
    const tw = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t && !box.contains(t); t = tw.nextNode()) {
      const w = norm(t.data);
      if (w && !t.parentElement.closest(NOT_CODE)) return /^[\w+#.-]{1,20}$/.test(w) ? w.toLowerCase() : "";
    }
    return "";
  }
  // A code block for the AI, with its lines as they are
  function codeText(pre) {
    const box = pre.querySelector(CODE_IN) || pre;
    const lang = (/(?:^|\s)lang(?:uage)?-([\w+#.-]+)/.exec(box.getAttribute("class") || "") || [])[1] || (box.matches(".cm-content") ? langOver(pre, box) : "");
    const s = asCode(`${codeOf(pre).text.replace(/^\n+|\s+$/g, "")}\n`).replace(/\n\n(`+)$/, "\n$1");
    return lang ? s.replace(/^`+/, (t) => t + lang) : s;
  }

  // loose form of a line, to find a note's line again when lineText's format changed
  const looseLine = (t) => String(t || "").replace(/[\s|$]/g, "");

  let domGen = 0;
  let domGenAt = 0; // when it last changed
  const linesCache = new WeakMap();
  // Selected text, with math turned back into TeX instead of KaTeX's jumbled letters.
  // A selection that starts or ends inside a formula takes the whole formula.
  function selectionText(sel) {
    try {
      const r = sel.getRangeAt(0).cloneRange();
      const whole = (n) => {
        let m = (n && (n.nodeType === 1 ? n : n.parentElement)) || null;
        m = m && m.closest(MATH_SEL);
        while (m && m.parentElement && m.parentElement.closest(MATH_SEL)) m = m.parentElement.closest(MATH_SEL);
        return m;
      };
      const a = whole(r.startContainer);
      const b = whole(r.endContainer);
      if (a && a === b) {
        // a few symbols inside one formula: those symbols, with the formula they're in for context
        const part = document.createElement("div");
        part.appendChild(r.cloneContents());
        part.querySelectorAll(".katex-mathml, annotation").forEach((x) => x.remove());
        const picked = norm(part.textContent);
        const f = document.createElement("div");
        f.appendChild(a.cloneNode(true));
        mathToTex(f);
        const formula = norm(f.textContent);
        if (picked && formula && picked !== formula && norm(r.toString()) !== norm(a.textContent)) return `“${picked}” in ${formula}`;
      }
      if (a) r.setStartBefore(a);
      if (b) r.setEndAfter(b);
      const div = document.createElement("div");
      div.appendChild(r.cloneContents());
      mathToTex(div);
      // blocks and table cells keep a space between them ("end.Next" -> "end. Next")
      div.querySelectorAll("p, li, div, h1, h2, h3, h4, h5, h6, td, th, tr, br, pre, blockquote").forEach((e) => e.after(" "));
      const t = norm(div.textContent);
      if (t) return t;
    } catch {}
    return norm(sel.toString());
  }

  // What you selected of an answer. Code stays code: its lines as they are, but no further in than they need to be.
  function pickedText(sel, hit) {
    const r = sel.getRangeAt(0);
    if (isCode(hit) && hit.el.contains(r.endContainer)) {
      const code = codeOf(hit.el);
      const at = (n, i) => {
        ruler.setStart(hit.el, 0);
        ruler.setEnd(n, i);
        const raw = ruler.toString().length;
        const bit = code.bits.findLast((b) => b.raw <= raw) || code.bits[0];
        return bit ? bit.at + Math.max(0, Math.min(bit.len, raw - bit.raw)) : 0;
      };
      let a = at(r.startContainer, r.startOffset);
      const b = at(r.endContainer, r.endOffset);
      const line = code.text.lastIndexOf("\n", a - 1) + 1;
      if (!code.text.slice(line, a).trim()) a = line; // (from the first word of a line: that line's own indent counts)
      const lines = code.text.slice(a, b).split("\n");
      while (lines.length && !lines[0].trim()) lines.shift();
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
      const said = lines.map((l) => l.slice(indent).trimEnd()).join("\n");
      if (said) return asCode(said.length > 1500 ? `${said.slice(0, 1500)}…` : said);
    }
    return selectionText(sel).slice(0, 600);
  }
  // The exact part of a line you selected, as character offsets in the line (kept with the
  // note), so the note marks those words and not the whole line. null = the whole line.
  function partOf(lineEl, range) {
    try {
      if (!lineEl.contains(range.startContainer) || !lineEl.contains(range.endContainer)) return null;
      const raw = range.toString();
      if (!norm(raw) || norm(raw) === norm(lineEl.textContent)) return null;
      const pre = document.createRange();
      pre.setStart(lineEl, 0);
      pre.setEnd(range.startContainer, range.startOffset);
      const s = pre.toString().length;
      return { s, e: s + raw.length, raw: raw.slice(0, 600) };
    } catch {
      return null;
    }
  }
  // Where those words are in the line now, as a range. The line may have changed a little (a code
  // block's "Copy" says "Copied!" for a moment): then they're looked for again. null: it says
  // something else now, and all of it is marked instead.
  const partSeen = new WeakMap(); // a part -> { el, r }
  function partRange(lineEl, part) {
    if (!part || !lineEl) return null;
    const same = (r) => r.startContainer.isConnected && r.toString().slice(0, 600) === part.raw;
    const was = partSeen.get(part);
    if (was && was.el === lineEl && same(was.r)) return was.r;
    partSeen.delete(part);
    try {
      const all = lineEl.textContent;
      let s = part.s;
      if (!all.startsWith(part.raw, s)) {
        s = -1;
        for (let i = all.indexOf(part.raw); i >= 0; i = all.indexOf(part.raw, i + 1)) if (s < 0 || Math.abs(i - part.s) < Math.abs(s - part.s)) s = i;
      }
      const e = s + part.e - part.s;
      if (s >= 0 && e <= all.length) {
        const r = document.createRange();
        const w = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
        let from = 0;
        let started = false;
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const len = n.data.length;
          if (!started && s < from + len) r.setStart(n, s - from), (started = true);
          if (started && e <= from + len) {
            r.setEnd(n, e - from);
            if (!same(r)) return null;
            partSeen.set(part, { el: lineEl, r });
            return r;
          }
          from += len;
        }
      }
    } catch {}
    return null;
  }
  // Where a note's line is on the screen: of a long paragraph or a code block, the words it's about
  function boxOf(el, part) {
    const r = el.getBoundingClientRect();
    const range = partRange(el, part);
    const q = range && range.getBoundingClientRect();
    if (!q || !q.height) return r;
    const top = Math.min(Math.max(r.top, q.top), r.bottom);
    return new DOMRect(r.left, top, r.width, Math.max(0, Math.min(r.bottom, q.bottom) - top));
  }

  function linesOf(msg) {
    const c = linesCache.get(msg);
    if (c && c.gen === domGen) return c.lines;
    const lines = computeLines(msg);
    linesCache.set(msg, { gen: domGen, lines });
    return lines;
  }
  function computeLines(msg) {
    try {
      return computeLines0(msg);
    } catch {
      return []; // markup Margin can't read: no ✎ on this answer, never an error
    }
  }
  function computeLines0(msg) {
    const all = [...msg.querySelectorAll(LINE_SEL)];
    return all.filter((el) => {
      if (el.parentElement && el.parentElement.closest(ATOMIC_SEL) && msg.contains(el.parentElement.closest(ATOMIC_SEL))) return false;
      if (el.matches(ATOMIC_SEL)) return true;
      // leaf-ish: skip containers that hold other line blocks (e.g. <li><p>..</p></li>)
      return !el.querySelector(LINE_SEL);
    }).filter((el) => norm(el.textContent).length > 0);
  }

  // ---------- answers (drawn by src/md.js, the same everywhere) ----------
  const { dir, wordsIn, bare, composing, copying, copyNote, asCode, codeIn, signed, queue, redraw, readsOn, keepPlace, atEnd, ownScroll } = window.MarginMd;
  const renderMd = (src, live) => window.MarginMd.md(src, { note: true, live });
  const quoteHtml = (q) => window.MarginMd.line(q, { note: true });

  // ---------- state ----------
  // A note is a sticky note on one line of an answer:
  //   state: "open" | "folded" (title only) | "min" (only in the notes bar)
  //   mode:  "dock" (lined up next to its line, never over the answer)
  //        | "free" (where you dropped it; scrolls with the answer)
  //        | "pin"  (stuck to the screen; stays put while you scroll)
  let convKey = null;
  let store = { sideConvId: null, notes: [] }; // persisted per conversation
  let hidden = false;
  const live = new Map(); // note id -> { card, pin, h, ... }
  let composer = null; // { line, msg, quote, card }
  let focusedId = null;
  let zTop = 10;

  const storageKey = (k) => `margin:${site.name}:${k}`;
  // A note as it's stored → as it is here. Each is read by itself: an odd one (a newer Margin's, or
  // something went wrong with it) is shown as well as it can be, and never keeps the others off the
  // page. What was odd about it stays stored as it was, until you change it here (forStore).
  const oddIn = new WeakMap(); // note → { field: [what's stored, what it was read as] }
  const things = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === "object") : []);
  function readNote(raw) {
    const n = { ...raw };
    if (!n.state) n.state = n.collapsed ? "folded" : "open";
    if (!n.level && OLD_COLOR_LEVEL[n.color]) n.level = OLD_COLOR_LEVEL[n.color];
    for (const k of ["color", "collapsed", "kept", ...PASSING]) delete n[k];
    const was = { ...n };
    if (!["open", "folded", "min"].includes(n.state)) n.state = "open";
    if (!["dock", "free", "pin"].includes(n.mode)) n.mode = "dock";
    if (n.level && !LEVEL_IDS.includes(n.level)) delete n.level;
    if (n.mode === "free" && !n.off) n.mode = "dock";
    if (n.mode === "pin" && !n.scr) n.mode = "dock";
    if (typeof n.quote !== "string") n.quote = String(n.lineText || "");
    if (typeof n.lineText !== "string") n.lineText = codeIn(n.quote) ?? n.quote;
    const plain = (t) => typeof t.q === "string" && typeof t.a === "string";
    if (!Array.isArray(n.turns) || !n.turns.length || !n.turns.every((t) => t && plain(t)))
      n.turns = things(n.turns).map((t) => (plain(t) ? t : { ...t, q: typeof t.q === "string" ? t.q : "?", a: typeof t.a === "string" ? t.a : "" }));
    if (!n.turns.length) n.turns = [{ q: "?", a: "" }];
    if (n.tests && things(n.tests).length !== n.tests.length) n.tests = things(n.tests);
    queue.tidy(n);
    const odd = Object.keys({ ...was, ...n }).filter((k) => was[k] !== n[k]);
    if (odd.length) oddIn.set(n, Object.fromEntries(odd.map((k) => [k, [was[k], stable(n[k])]])));
    if (!n.turns[n.turns.length - 1].a) n.error = "This answer was interrupted. Try again.";
    else if (n.unfinished) n.error = CUT_OFF;
    return n;
  }
  const forStore = (note) => {
    const { busy, error, firstPrompt, ...n } = note;
    const odd = oddIn.get(note) || {};
    for (const [k, [raw, read]] of Object.entries(odd)) {
      if (stable(n[k]) !== read) delete odd[k]; // (you changed it)
      else if (raw === undefined) delete n[k];
      else n[k] = raw;
    }
    return n;
  };
  const CUT_OFF = "The answer was cut off part way. Try again for the rest.";
  // An answer that was on its way when the page went away still comes when you're back (resume),
  // for this long. After that it's up to you, as when it failed and the note told you so.
  const STILL_WANTED = 10 * 60e3;
  const UP_TO_YOU = 1; // (in place of the time you asked)
  // Recently deleted: ✕ moves a note here for 30 days, so a slip is never final. (All you delete at
  // once must fit: Undo brings every one of them back.)
  const TRASH_DAYS = 30;
  const TRASH_MAX = 300;
  const keepTrash = (t) => t.filter((n) => Date.now() - (n.deletedAt || 0) < TRASH_DAYS * 864e5).slice(0, TRASH_MAX);
  // A chat as it's stored → its notes, Recently deleted, and what can't be shown (odd: it stays as it is)
  const fromStore = (rec) => {
    const notes = new Map();
    const odd = [];
    for (const raw of Object.values((rec && rec.notes) || [])) raw && raw.id && !notes.has(raw.id) ? notes.set(raw.id, readNote(raw)) : odd.push(raw);
    for (const n of notes.values()) if (Date.now() - (n.unfinished || 0) < STILL_WANTED) Object.assign(n, { busy: true, error: null });
    return { notes: [...notes.values()], odd, trash: keepTrash(things(rec && rec.trash).filter((n) => n.id)).map(readNote) };
  };
  // What's stored of a chat (undefined: nothing). Reading can fail for a moment, so it's tried a few
  // times. Then whoever asked has to know (it throws): it must never look like a chat without notes.
  async function read(k) {
    for (const wait of [150, 500, 1500, 0]) {
      try {
        return (await chrome.storage.local.get(storageKey(k)))[storageKey(k)];
      } catch (e) {
        if (!wait || !alive()) throw e;
        await sleep(wait);
      }
    }
  }
  async function load(k) {
    const rec = await read(k);
    return { sideConvId: null, ...rec, ...fromStore(rec) };
  }
  // Every note is saved (shortly after it changes), so your notebook is still
  // there next time you open this chat.
  let saveTimer = 0;
  // This chat's notes are being read (bringIn), or that failed: nothing is saved before they're here
  let loading = null; // { changed, failed }
  // What's stored of this chat, as far as this tab knows. Another tab with the same chat, or your
  // other computer, may change it too: this tab follows, note by note (take), so its saves undo nothing.
  let filed = new Map(); // id → the note
  let filedTrash = new Set(); // ids
  // Every save of this tab is signed, each with a mark of its own that counts once: whoever changes
  // the notes later may leave it in.
  const ownSaves = new Set();
  const sign = (s = Math.random().toString(36).slice(2, 10)) => (ownSaves.add(s), s);
  const isOwn = (rec) => ownSaves.delete((rec || {}).by);
  const wrote = new Map(); // when this tab last changed a note (id → time)
  const LOOKS = ["state", "mode", "off", "scr", "w", "h", "expanded"]; // how a note looks is up to each tab
  const PASSING = ["busy", "error", "firstPrompt"]; // (never stored)
  const said = (n) => stable(Object.fromEntries(Object.entries(n).filter(([k]) => !LOOKS.includes(k) && !PASSING.includes(k))));
  function nowFiled(notes, trash, savedAt) {
    const had = filed;
    filed = new Map(notes.map((n) => [n.id, said(n)]));
    filedTrash = new Set((trash || []).map((n) => n.id));
    if (savedAt) for (const [id, n] of filed) if (had.get(id) !== n) wrote.set(id, savedAt);
  }
  // JSON with sorted keys: chrome.storage hands objects back with their keys sorted
  const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  function persist(key, s) {
    if (key === HERE) return Promise.resolve();
    const data = { sideConvId: s.sideOutside ? null : s.sideConvId, sideProject: s.sideProject || null, ...(s.sideSlot ? { sideSlot: s.sideSlot } : {}), notes: [...s.notes.map(forStore), ...(s.odd || [])] };
    if (s.trash && s.trash.length) data.trash = s.trash.map(forStore);
    // what the chat is called and where it is, for Export (kept from earlier saves when saving another chat)
    if (key === convKey) Object.assign(s, { chatTitle: site.title(), url: location.href.split("#")[0], updated: Date.now() });
    if (s.chatTitle) Object.assign(data, { chatTitle: s.chatTitle, url: s.url || null, updated: s.updated || 0 });
    try {
      if (key === convKey) {
        data.by = sign();
        nowFiled(s.notes, s.trash, s.updated);
      }
      if (data.notes.length || data.sideConvId || data.trash)
        return chrome.storage.local.set({ [storageKey(key)]: data }).catch((e) => {
          if (!isDeadContext(e)) toast("Couldn't save your notes. To keep a copy: ⋯ in your notes list, then Copy.", 8000);
        });
      return chrome.storage.local.remove(storageKey(key)).catch(() => {});
    } catch {
      /* extension reloaded; ignore */
    }
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (loading && loading.failed) bringIn(); // (they come first, then they're saved with this: take)
    if (convKey && !loading && !retired) return persist(convKey, store);
  }
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 250);
  };
  hear(window, "pagehide", () => (saveTimer || store.notes.some((n) => n.busy)) && save());

  // ---------- overlay UI ----------
  const host = document.createElement("margin-notes");
  const shadow = host.attachShadow({ mode: "open" });
  copying(shadow, hear); // (what you copy out of a note pastes the way it reads)
  const style = document.createElement("style");
  style.textContent = window.MarginCSS + (window.MarginBar ? window.MarginBar.css || "" : "");
  shadow.appendChild(style);
  fetch(chrome.runtime.getURL("vendor/katex/katex.min.css"))
    .then((r) => r.text())
    .then((css) => {
      const s = document.createElement("style");
      s.textContent = css.replace(/@font-face\{[^}]*\}/g, "");
      shadow.insertBefore(s, style);
      remeasure();
      // Fonts only work when declared on the page itself (not inside a shadow root).
      const base = chrome.runtime.getURL("vendor/katex/fonts/");
      const faces = (css.match(/@font-face\{[^}]*\}/g) || []).join("\n").replace(/url\([^)]*?fonts\//g, `url(${base}`);
      const f = document.createElement("style");
      f.id = "margin-katex-fonts";
      f.textContent = faces;
      if (!document.getElementById(f.id)) (document.head || document.documentElement).appendChild(f);
    })
    .catch(() => {});
  // Formulas are a little higher or lower once their font is there: notes that aren't on the screen are measured again (see layout).
  const remeasure = () => {
    for (const rec of live.values()) rec.at = rec.fullAt = 0;
    schedule();
  };
  document.fonts.addEventListener("loadingdone", remeasure);
  const root = h("div", "root");
  const clip = h("div", "clip");
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wires.setAttribute("class", "wires");
  const hoverMark = h("div", "hover-mark");
  const selChip = h("div", "sel-chip", `<span class="ic">✎</span>Ask Margin`);
  selChip.setAttribute("role", "button");
  selChip.title = "Ask Margin about the words you selected. The answer appears as a note beside them. (Alt+Q)";
  const barMount = h("div", "bar-mount");
  clip.append(wires, hoverMark);
  root.append(clip, selChip, barMount);
  shadow.appendChild(root);
  [selChip, hoverMark].forEach((e) => (e.style.display = "none"));
  const mount = () => {
    if (!host.isConnected) document.documentElement.appendChild(host);
    if (!document.getElementById("margin-page-style")) {
      // text you select in an answer turns Margin's colour, so you see what you'll ask about
      const st = document.createElement("style");
      st.id = "margin-page-style";
      st.textContent = `[data-margin-answer] ::selection, [data-margin-answer]::selection { background: rgba(201, 100, 66, .30) !important; color: inherit !important; }`;
      (document.head || document.documentElement).appendChild(st);
    }
  };
  mount();

  // A short message at the top centre of the screen (never over ✎, your notes or
  // the site's message box). One at a time; it stays while you point at it.
  // Tips that only teach something (onceKey) are shown once, ever.
  let toastSeen = {};
  chrome.storage.local.get("toastSeen").then((r) => (toastSeen = r.toastSeen || {})).catch(() => {});
  function toast(msg, ms = 2600, action, onceKey) {
    if (onceKey) {
      if (toastSeen[onceKey]) return;
      toastSeen[onceKey] = 1;
      chrome.storage.local.set({ toastSeen }).catch(() => {});
    }
    root.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = h("div", "toast");
    t.setAttribute("role", "status");
    t.appendChild(document.createTextNode(msg));
    if (action) {
      const b = h("button", "toast-act");
      b.textContent = action.label;
      b.onclick = () => {
        t.remove();
        action.run();
      };
      t.appendChild(b);
    }
    root.appendChild(t);
    let timer = 0;
    const leave = () => {
      t.classList.add("out");
      setTimeout(() => t.remove(), 220);
    };
    const arm = (wait) => {
      clearTimeout(timer);
      timer = setTimeout(leave, wait);
    };
    t.addEventListener("mouseenter", () => clearTimeout(timer));
    t.addEventListener("mouseleave", () => arm(1200));
    arm(ms);
  }
  const onOffToast = (on) => toast(on ? "Margin is on" : "Margin is off · your notes stay", 1800);

  // Card heights are measured by a ResizeObserver, so layout never has to ask
  // the browser for them in the middle of moving things (that's what makes
  // pages with many notes stutter).
  const heights = new WeakMap(); // card -> height
  const mores = new WeakMap(); // card -> how much of that is its suggestions
  const askRows = new WeakMap(); // card -> how much that is once they're open (in a slim note they can take two rows)
  const ROW = 42; // (one row, for a card that hasn't been measured)
  const rowHigh = (rec) => askRows.get(rec.card) ?? ROW;
  const seeRow = (card) => {
    const row = card.querySelector(".more-row"); // (as wide and high when they're closed)
    if (row && row.offsetHeight) askRows.set(card, row.offsetHeight);
  };
  // They close when you leave a note, so they push what's below it down, never the note itself up.
  // (In a note you gave a size, or one as tall as the chat allows, they take their room from the answer.)
  const calmHigh = (card) => {
    const { height, maxHeight } = getComputedStyle(card);
    const h = parseFloat(height) || 0;
    const more = card.matches(".sized, .folding") || h >= parseFloat(maxHeight) - 0.5 ? null : card.querySelector(".more");
    return Math.round(h - (more ? parseFloat(getComputedStyle(more).height) || 0 : 0));
  };
  let grew = false; // (since the last layout, a note you can see got another line)
  const ro = new ResizeObserver((entries) => {
    let changed = false;
    for (const e of entries) {
      if (e.target.matches(".big")) continue; // (its place beside its line stays as it is)
      const hgt = Math.round(e.target.offsetHeight);
      if (hgt > 0 && heights.get(e.target) !== hgt) {
        if (hgt > heights.get(e.target)) grew = true;
        heights.set(e.target, hgt);
        changed = true;
        const rec = live.get(e.target.dataset.id);
        if (rec && rec.glide && rec.glide.playState !== "running") rec.glide = null; // (done growing: this is how high it is)
      }
      if (hgt > 0) mores.set(e.target, Math.max(0, hgt - calmHigh(e.target))), seeRow(e.target);
    }
    if (!changed) return;
    // (in the same frame, so the notes around one that grows or shrinks never lag behind it)
    cancelAnimationFrame(raf);
    layout();
  });
  const heightOf = (card) => heights.get(card) || 80;
  const setS = (el, k, v) => {
    if (el.style[k] !== v) el.style[k] = v;
  };
  // Shown means the stylesheet's own display (cards are flex columns: an inline
  // "block" would stop a resized card's body from scrolling and cut off its footer).
  const show = (el, on) => setS(el, "display", on ? "" : "none");

  // ---------- anchors ----------
  const anchorCache = new Map(); // note id -> element
  const anchorMiss = new Map(); // note id -> { gen, ver, t, n } when last not found
  const hiddenLook = new Map(); // note id -> when its line, found but not shown, was last looked for elsewhere
  // Notes whose line isn't there (a few seconds after the chat opened): the notes list says so,
  // and opening one there shows it on screen anyway. Not one that's only scrolled away.
  const lostIds = new Map(); // note id -> "gone", or "which" (several lines say the same)
  const sought = new Set(); // note ids the whole chat was gone through for, in vain
  let lostTimer = 0;
  const whyLost = (note) => (unsure.has(note) ? "which" : sought.has(note.id) || chat.whole() ? "gone" : "");
  function setLost(note, lost = "") {
    if (lost && performance.now() - openedAt < 3000) {
      if (!lostTimer) lostTimer = setTimeout(() => ((lostTimer = 0), schedule()), 3000 - (performance.now() - openedAt) + 50);
      return;
    }
    if (lost === (lostIds.get(note.id) || "")) return;
    if (lost) lostIds.set(note.id, lost);
    else lostIds.delete(note.id);
    barSoon();
  }
  let missTimer = 0;
  // While a chat is opening (its turns come in, older ones above, its formulas typeset
  // seconds later) a note whose line isn't there yet is looked for again often.
  let settleUntil = 0;
  let openedAt = 0;
  const lineTextCache = new WeakMap();
  const lineTextNow = (el) => {
    // (a line whose raw text is the same is taken as unchanged: lines of earlier answers aren't
    // read again, formulas and all, every time the page changes; comparing is cheap)
    const raw = el.textContent;
    const c = lineTextCache.get(el);
    if (c && (c.gen === domGen || c.raw === raw)) return c.t;
    const t = lineText(el);
    lineTextCache.set(el, { gen: domGen, raw, t });
    return t;
  };
  // An answer's text without spaces, for a quick check before looking at its lines one by one.
  const looseCache = new WeakMap();
  const looseText = (msg) => {
    const c = looseCache.get(msg);
    if (c && c.gen === domGen) return c.t;
    const t = looseLine(msg.textContent);
    looseCache.set(msg, { gen: domGen, t });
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
    const all = chat.whole();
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
  const printOf = (l) => print(texKey(l.matches(CODE_SEL) ? sayLine(l) : lineTextNow(l))); // (code without its "Copied!")
  function aroundOf(line, msg) {
    const lines = linesOf(msg);
    const i = lines.indexOf(line);
    if (i < 0) return null;
    const end = lines.length - 1;
    const writing = site.isStreaming(msg) || (msg === site.assistantMessages().at(-1) && performance.now() - domGenAt < 1500);
    const asked = chat.askedOf(msg);
    return [i > 1 ? printOf(lines[0]) : "", i ? printOf(lines[i - 1]) : "^", i < end - writing ? printOf(lines[i + 1]) : writing ? "" : "$", asked && print(asked)];
  }
  // 4 … -4: is that around this line too? Below 0: it's another one with the same words. 0: nothing's known.
  function agrees(near, line, msg) {
    const now = aroundOf(line, msg);
    if (!near || !now) return 0;
    const same = now.map((p, i) => (!p || !near[i] || (p === near[i] && p.length < 2) ? 0 : p === near[i] ? 1 : -1));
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
    const all = chat.whole();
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
    const more = all ? { gone: 0, all: 0 } : chat.saying(note.lineText, copyCame);
    if (!more) return undefined;
    if (new Set(rest.map((x) => x.m)).size + more.gone > 1 || more.all > 1) return unsure.add(note), null;
    if (!rest.length) return null;
    if (!all) byWords.set(note, known());
    return best(rest).l;
  }
  function exactAnywhere(note, msgs) {
    const probe = looseLine(note.lineText.split("$")[0]).slice(0, 20);
    if (note.near || !chat.whole()) return ownLine(note, msgs, probe);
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
      if (shown && (close === undefined || (close === site._ver && performance.now() > settleUntil))) return cached;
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
      if (miss.gen === domGen) return null; // nothing changed since
      // and the longer it stays lost, the less often (1 s, 2 s, 4 s, up to 8 s); but at once
      // when other answers turn up, and often while the chat is opening
      const now = performance.now();
      const wait = miss.ver !== ver ? 0 : now < settleUntil ? 1000 : Math.min(8000, 1000 * 2 ** miss.n);
      if (now - miss.t < wait) {
        if (!missTimer) missTimer = setTimeout(() => ((missTimer = 0), schedule()), wait - (now - miss.t) + 20);
        return null;
      }
    }
    const el = locate(note);
    if (el) {
      anchorCache.set(note.id, el);
      anchorMiss.delete(note.id);
    } else anchorMiss.set(note.id, { gen: domGen, ver, t: performance.now(), n: miss ? Math.min(miss.n + 1, 3) : 0 });
    return el || null;
  }
  const msgOfCache = new WeakMap();
  function msgOf(el) {
    const c = msgOfCache.get(el);
    if (c && c.gen === domGen) return c.msg;
    const msg = site.assistantMessages().find((m) => m.contains(el)) || el;
    msgOfCache.set(el, { gen: domGen, msg });
    return msg;
  }

  // The column the text actually sits in (ChatGPT's message rows are much wider than their text).
  const colCache = new WeakMap();
  function colOf(msg) {
    const c = colCache.get(msg);
    if (c && c.gen === domGen) return c.el;
    const ls = linesOf(msg);
    let el = msg;
    if (ls.length) {
      const last = ls[ls.length - 1];
      el = ls.length > 1 ? ls[0].parentElement : ls[0];
      while (el && el !== msg && !el.contains(last)) el = el.parentElement;
      if (!el || !msg.contains(el)) el = msg;
    }
    colCache.set(msg, { gen: domGen, el });
    return el;
  }
  const colRect = (el) => colOf(msgOf(el)).getBoundingClientRect();

  function scrollerOf(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 4) return p;
    }
    return null;
  }

  // ---------- hover highlight and selection chip ----------
  let hoverLine = null; // the line the highlight is on
  let pendingHit = null; // the line under the mouse, waiting for the mouse to rest on it
  let underPointer = null; // the line under the mouse right now (for Alt+Q)
  let hideTimer = 0;
  let dwellTimer = 0;
  function lineAt(target) {
    try {
      return lineAt0(target);
    } catch {
      return null;
    }
  }
  function lineAt0(target) {
    if (!(target instanceof Element) || host.contains(target)) return null;
    const msg = site.assistantMessages().find((m) => m.contains(target));
    if (!msg) return null;
    let el = target.closest(LINE_SEL);
    if (!el || !msg.contains(el)) return null;
    const atomic = el.parentElement && el.parentElement.closest(ATOMIC_SEL);
    if (atomic && msg.contains(atomic)) el = atomic;
    // climb to the leaf-ish block we track
    const lines = linesOf(msg);
    if (!lines.includes(el)) el = lines.find((l) => l.contains(el) || el.contains(l)) || null;
    return el ? { el, msg } : null;
  }

  // Focus mode: while you're in the middle of writing something in a note or a question box,
  // the page stays quiet: no highlight, no hint, no chip, no new question box.
  // You close the note first (one click anywhere), then you can highlight again.
  const noteFieldFocused = () => {
    const a = shadow.activeElement;
    return !!(a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && a.closest(".card:not(.composer)") && norm(a.value)); // (an empty field, as after a follow-up you sent, is no reason to: the next line is a double-click away)
  };
  // What you'd ask about at the mouse: { el, msg }, and in a code block { row } too, the line of it
  // you're on (null on an empty one, or on what the site puts around the code)
  const isCode = (hit) => !!hit && hit.el.matches(CODE_SEL);
  const withRow = (hit, e) => {
    if (!isCode(hit) || !codeOf(hit.el).rows.length) return hit;
    const { box } = codeOf(hit.el);
    const on = e.target;
    if (hit.el.contains(on) && (on.closest(NOT_CODE) || !(box.contains(on) || on.contains(box)))) return null;
    const row = rowAt(hit.el, e.clientY);
    return row && { ...hit, row };
  };
  const sameLine = (a, b) => !!a && !!b && a.el === b.el && (a.row || {}).from === (b.row || {}).from;
  const hitBox = (hit) => {
    if (!hit.row) return hit.el.getBoundingClientRect();
    // (a line of code lights up from one side of its block to the other, as in an editor)
    const v = viewOf(hit.el);
    const r = rowRect(codeOf(hit.el), hit.row);
    return new DOMRect(v.left + 8, r.top, Math.max(0, v.width - 16), r.height);
  };
  // …its words, as a note keeps them
  function asked({ el, row }) {
    if (!row) return { quote: lineText(el) };
    const code = codeOf(el);
    const said = code.text.slice(row.a, row.b).slice(0, 600);
    return { quote: asCode(said), part: { ...rawOf(code, row.a, row.b), raw: said } };
  }
  // The notes on a line. (In code: on that line of it, not one about all of the code.)
  const onRow = (el, row, part) => {
    const r = partRange(el, part);
    const own = r && stretch(codeOf(el), row.a, row.b, ruler);
    return !!r && r.compareBoundaryPoints(Range.START_TO_END, own) > 0 && r.compareBoundaryPoints(Range.END_TO_START, own) < 0;
  };
  const notesOn = ({ el, row }) => store.notes.filter((n) => anchorCache.get(n.id) === el && (!row || onRow(el, row, n.part)));
  const composerTyped = () => !!(composer && norm(composer.card.querySelector("textarea").value));
  let downFromTyping = false; // the press that started this click/drag came while you were writing
  let quietUntil = 0; // ...so the double-click it may be part of doesn't start a new note
  // a line that already has a note is tinted already: no highlight on top of that
  const noted = (hit) => notesOn(hit).some((n) => n.state !== "min");
  const hasSelection = () => {
    const s = getSelection();
    return !!(s && s.rangeCount && !s.isCollapsed);
  };
  const hoverOff = (buttons) =>
    retired || !convKey || hidden || !!composer || !!drag || !!buttons || noteFieldFocused() || hasSelection() || !!(bar && bar.isEngaged && bar.isEngaged());

  // Hover: once the mouse rests on a line, a soft highlight appears there; while you
  // keep moving slowly it glides from line to line. A quick pass over the page shows
  // nothing. Double-click the line to ask about it.
  let hintUses = 0; // after a few double-clicks you know the trick; stop showing the hint
  chrome.storage.local.get("dblUses").then((r) => (hintUses = r.dblUses || 0)).catch(() => {});
  const DWELL = 70; // ms a fast-moving mouse has to settle on a line before it lights up
  const FAST = 1.1; // px/ms: faster than this, the highlight waits for you to settle
  const SLOW = 0.45; // px/ms: a mouse this slow is reading, so the line lights up at once
  const LAYER = globalThis.MarginLayer; // (what of the site lies over the chat: see "the site's own things over the chat")
  const paintedAncestor = LAYER.surfaceOf; // (the nearest surface at or above something)
  // The part of a line the site does not cover: the highlight stops where the line goes under its
  // header or the box you type in. Null when all of the line can be seen.
  const visibleBand = (el, r) => {
    const { top, bottom } = chatSeen(chatEl && chatEl.contains(el) ? paneBox() : { top: 0, bottom: innerHeight });
    return r.top >= top && r.bottom <= bottom ? null : { top: Math.max(r.top, top), bottom: Math.max(Math.min(r.bottom, bottom), Math.max(r.top, top)) };
  };
  let hoverBand = null; // the visible part of the hovered line, cached while it stays put
  let hoverBandEl = null; // the line the band was measured on
  let hoverBandRect = null; // that line's box when it was measured
  let hoverRaf = 0; // pending "light the mark up" frame
  function showHover(hit, e) {
    clearTimeout(hideTimer);
    hideTimer = 0;
    const same = sameLine(hoverLine, hit);
    const was = !!hoverLine;
    hoverLine = hit;
    const r = hitBox(hit);
    // the highlight stops where the site's own UI covers the line
    if (hoverBandEl !== hit.el || !hoverBandRect || hoverBandRect.top !== r.top || hoverBandRect.height !== r.height) {
      hoverBand = visibleBand(hit.el, r);
      hoverBandEl = hit.el;
      hoverBandRect = { top: r.top, height: r.height };
    }
    const band = hoverBand;
    // a fresh highlight appears where you are (it doesn't sweep over from where the last one was)
    if (!was) hoverMark.classList.add("snap");
    Object.assign(hoverMark.style, {
      display: "block",
      left: `${r.left - 8}px`,
      top: `${band ? band.top : r.top - 3}px`,
      width: `${r.width + 16}px`,
      height: `${band ? band.bottom - band.top : r.height + 6}px`,
    });
    if (same) return;
    // the "double-click to ask" hint starts over on each new line, and only shows if you stay a while
    // (and only where it has room beside the line)
    hoverMark.classList.remove("hint");
    if (!was) {
      hoverMark.classList.remove("on");
      void hoverMark.offsetWidth;
    }
    const roomForHint = hintUses < 3 && !welcomeEl && r.right + 150 < innerWidth; // (the welcome card already says it)
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      hoverMark.classList.remove("snap");
      if (hoverLine !== hit) return;
      hoverMark.classList.add("on");
      hoverMark.classList.toggle("hint", roomForHint);
      softWarm();
    });
  }
  function dropHover() {
    clearTimeout(dwellTimer);
    clearTimeout(hideTimer);
    cancelAnimationFrame(hoverRaf);
    dwellTimer = hideTimer = 0;
    pendingHit = null;
    if (hoverLine) hoverMark.classList.remove("on", "hint");
    hoverLine = null;
  }
  // between two lines of the same answer: a short grace, so gliding down a paragraph doesn't blink
  function hideHoverSoon() {
    clearTimeout(dwellTimer);
    dwellTimer = 0;
    pendingHit = null;
    if (!hoverLine || hideTimer) return;
    hideTimer = setTimeout(fadeHover, 110);
  }
  // The grace ran out: put the highlight away, but keep a line the mouse has just
  // reached waiting to light up (a quick move across a gap must not cancel it).
  function fadeHover() {
    hideTimer = 0;
    cancelAnimationFrame(hoverRaf);
    if (hoverLine) hoverMark.classList.remove("on", "hint");
    hoverLine = null;
  }
  const hitAt = (e) => {
    if (e.target === host) return null; // the mouse is on one of Margin's own notes
    let hit = lineAt(e.target);
    if (!hit) {
      // something transparent may sit on top of the text; look underneath it
      const stack = document.elementsFromPoint(e.clientX, e.clientY);
      // the surface the pointer is on, if it paints anything
      const surface = stack[0] ? paintedAncestor(stack[0]) : null;
      for (const el of stack) {
        if (el === host) return null;
        if (el === document.body || el === document.documentElement) continue;
        const cand = lineAt(el);
        if (!cand) continue;
        // the site's own UI covers this text: it is hidden, and a highlight
        // would paint over the surface the pointer is on
        if (surface && !surface.contains(cand.el)) continue;
        hit = cand;
        break;
      }
    }
    return hit && withRow(hit, e);
  };
  let pressAt = null; // where a press on the lit line went down (the highlight stays for it)
  let lastMove = null; // previous mousemove: x, y, time
  let speed = 0; // px/ms, smoothed
  let lastButtons = 0;
  hear(window,
    "mousemove",
    (e) => {
      const t = e.timeStamp;
      const recent = !!lastMove && t - lastMove.t < 60; // (after a pause the speed estimate means nothing)
      // after a pause, start the estimate afresh: a mouse that rests, then creeps onto a line, is reading
      speed = recent ? speed * 0.4 + (Math.hypot(e.clientX - lastMove.x, e.clientY - lastMove.y) / Math.max(1, t - lastMove.t)) * 0.6 : 0;
      lastMove = { x: e.clientX, y: e.clientY, t };
      lastButtons = e.buttons;
      // (a hand on the button shakes a little: that's still a click, not a drag)
      if (pressAt && e.buttons === 1 && hoverLine && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) < 5 && !hoverOff(0)) return;
      if (hoverOff(e.buttons)) {
        underPointer = null;
        setMarkHover(null);
        return (hoverLine || pendingHit) && dropHover();
      }
      const hit = hitAt(e);
      underPointer = hit;
      // a line with a note: its mark brightens a little while the mouse is on it
      setMarkHover(hit && noted(hit) ? hit : null);
      if (!hit) {
        if (!hoverLine) return pendingHit && dropHover();
        // still inside the answer (the gap between two lines)? a moment's grace; left the text? gone now
        return e.target instanceof Element && hoverLine.msg.contains(e.target) ? hideHoverSoon() : dropHover();
      }
      if (noted(hit)) return dropHover();
      if (sameLine(hoverLine, hit)) {
        clearTimeout(hideTimer);
        clearTimeout(dwellTimer);
        hideTimer = dwellTimer = 0;
        pendingHit = null;
        return showHover(hit, e); // (keeps it on the line if the page moved under it)
      }
      if (hoverLine && speed < FAST) return showHover(hit, e); // already showing: glide along with you
      // a slow, reading mouse: light the line up now
      if (recent && speed < SLOW) {
        clearTimeout(dwellTimer);
        dwellTimer = 0;
        pendingHit = null;
        return showHover(hit, e);
      }
      // a fast one: wait a moment for it to settle (a quick pass over the page lights nothing up)
      if (sameLine(pendingHit, hit)) return;
      pendingHit = hit;
      clearTimeout(dwellTimer);
      dwellTimer = setTimeout(() => {
        dwellTimer = 0;
        const p = pendingHit;
        pendingHit = null;
        if (!p || !p.el.isConnected || hoverOff(lastButtons) || noted(p)) return;
        showHover(p, lastMove ? { clientY: lastMove.y } : null);
      }, DWELL);
    },
    { passive: true, capture: true }
  );
  // the mouse left the window
  hear(document, "mouseout", (e) => !e.relatedTarget && (setMarkHover(null), hoverLine || pendingHit) && dropHover(), true);
  // typing (in the chat box, say) puts the highlight away until you move the mouse again
  hear(window,
    "keydown",
    (e) => {
      if (hoverLine && e.key.length === 1 && !e.altKey && !e.ctrlKey && !e.metaKey) dropHover();
    },
    true
  );
  // Remember, at the press, whether you were writing: the press itself takes the focus away.
  hear(window,
    "pointerdown",
    (e) => {
      if (e.composedPath().includes(host)) return (downFromTyping = false);
      downFromTyping = noteFieldFocused() || composerTyped();
      if (downFromTyping) quietUntil = performance.now() + 600;
      // A press on the lit line may be the first half of a double-click: the highlight stays
      // until the question box takes over from it (no blink in between). A drag puts it away.
      pressAt = null;
      if (e.button === 0 && sameLine(hoverLine, underPointer)) pressAt = { x: e.clientX, y: e.clientY };
      else if (hoverLine || pendingHit) dropHover(); // a click or a drag: the highlight has done its job
    },
    true
  );
  // A gentle nudge to the question box you're already writing, instead of throwing your text away.
  function nudgeComposer() {
    if (!composer) return;
    const c = composer.card;
    const r = c.getBoundingClientRect();
    const at = partRange(composer.lineEl, composer.part);
    const off = r.bottom < 0 || r.top > innerHeight;
    if (off && boxLine(composer)) (at ? at.startContainer.parentElement : composer.lineEl).scrollIntoView({ block: "center", behavior: "smooth" });
    else if (off) (scrolls ? chatEl : document.scrollingElement).scrollBy({ top: awayAt(composer).r.top - innerHeight / 2, behavior: "smooth" }); // (its answer comes back into the page on the way)
    c.classList.remove("flash");
    void c.offsetWidth;
    c.classList.add("flash");
    c.addEventListener("animationend", () => c.classList.remove("flash"), { once: true });
    c.querySelector("textarea").focus({ preventScroll: true });
  }
  // Double-click a line: the question box opens on the second press, not when the button
  // comes back up (the dblclick event), so it's there as fast as a hand can double-click.
  // The press is kept from selecting a word first (no flash of blue before the box) and
  // from taking the focus away from the box. A dblclick without such a press (a touch
  // screen, a synthetic event) still opens it.
  let pressOpened = false; // the second press of this double-click already opened the box
  function dblOnLine(e) {
    if (retired || !convKey || hidden || e.composedPath().includes(host)) return null;
    clearTimeout(lineClickTimer);
    // you were writing a note: this click just closed it. Double-click again to ask.
    if (performance.now() < quietUntil || noteFieldFocused()) return "quiet";
    return hitAt(e);
  }
  // The word under the mouse (or the formula, as TeX): maybe you double-clicked only to copy that
  let splitter = null;
  function wordAt({ clientX: x, clientY: y }) {
    const at = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : document.caretRangeFromPoint(x, y);
    const node = at && (at.offsetNode || at.startContainer);
    if (!node || node.nodeType !== 3) return "";
    const tex = node.parentElement.closest(".katex")?.querySelector("annotation");
    if (tex) return tex.textContent.trim();
    const words = (splitter ||= new Intl.Segmenter(undefined, { granularity: "word" })).segment(node.data);
    const i = at.offset ?? at.startOffset;
    for (const k of [i, i - 1]) {
      const word = k >= 0 && words.containing(k);
      if (word && word.isWordLike) return word.segment;
    }
    return "";
  }
  function openFromDbl(hit, e) {
    const word = wordAt(e);
    getSelection().removeAllRanges(); // a double-click selects a word; we don't want that here
    hideChip();
    const { quote, part } = asked(hit);
    if (openComposer(hit.el, hit.msg, quote, part) === false) return;
    composer.word = word;
    hintUses++;
    chrome.storage.local.set({ dblUses: hintUses }).catch(() => {});
  }
  hear(window,
    "mousedown",
    (e) => {
      if (e.detail !== 2) return;
      pressOpened = false;
      if (e.button !== 0) return;
      const hit = dblOnLine(e);
      if (!hit || hit === "quiet") return;
      e.preventDefault();
      pressOpened = true;
      openFromDbl(hit, e);
    },
    true
  );
  hear(window,
    "dblclick",
    (e) => {
      if (pressOpened) return void (pressOpened = false);
      if (e.detail > 2) return;
      const hit = dblOnLine(e);
      if (hit === "quiet") return composerTyped() && nudgeComposer();
      if (hit) openFromDbl(hit, e);
    },
    true
  );

  // Click a line that has a note: its note comes forward (and opens if folded away).
  hear(window,
    "click",
    (e) => {
      if (retired || !convKey || hidden || e.detail !== 1 || e.composedPath().includes(host)) return;
      if (norm(String(getSelection())).length) return; // you were selecting text
      if (downFromTyping) return; // that click just closed the note you were writing in
      const hit = lineAt(e.target);
      if (!hit) return;
      // (in code: the notes on the line you pressed, or else the ones about all of it)
      const on = withRow(hit, e);
      let mine = on ? notesOn(on) : [];
      if (!mine.length && isCode(hit)) mine = notesOn(hit).filter((n) => !partRange(hit.el, n.part));
      if (!mine.length) return;
      // wait a moment: if this click is the start of a double-click, you're asking a new question instead
      clearTimeout(lineClickTimer);
      lineClickTimer = setTimeout(() => bringForward(mine), 280);
    },
    true
  );
  let lineClickTimer = 0;
  function bringForward(mine) {
    {
      const note = mine[(mine.findIndex((n) => n.id === focusedId) + 1) % mine.length]; // several notes on one line: each click brings the next
      if (note.state !== "open") note.state = "open";
      anchorOn(note);
      renderNote(note);
      const rec = live.get(note.id);
      if (rec) {
        front(rec);
        rec.card.classList.remove("flash");
        void rec.card.offsetWidth;
        rec.card.classList.add("flash");
      }
      saveSoon();
    }
  }

  // Select some words: a small orange "✎ Ask Margin" appears beside them.
  // claude.ai ("Reply") and ChatGPT ("Ask ChatGPT") show their own button for a
  // selection too; when there is one, ours sits right next to it, same height, same line.
  let selHit = null;
  let chipSeq = 0;
  function hideChip() {
    chipSeq++;
    if (selChip.style.display !== "none") selChip.style.display = "none";
  }
  const SITE_BTN = /^(reply|quote|ask chatgpt)$/i;
  function siteSelButton(sr) {
    let best = null;
    let bestD = 200;
    for (const el of document.querySelectorAll('button, [role="button"]')) {
      const aria = norm(el.getAttribute("aria-label") || "");
      const text = norm(el.textContent || "");
      if (!(SITE_BTN.test(aria) || SITE_BTN.test(text) || /ask chatgpt/i.test(aria) || /ask chatgpt/i.test(text))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 14 || r.height > 56 || r.bottom < 0 || r.top > innerHeight) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.2) continue;
      const d = Math.hypot(Math.max(sr.left - r.right, r.left - sr.right, 0), Math.max(sr.top - r.bottom, r.top - sr.bottom, 0));
      if (d <= bestD) {
        best = r;
        bestD = d;
      }
    }
    return best;
  }
  const overlaps = (a, rects) => rects.some((r) => a.left < r.right && a.left + a.w > r.left && a.top < r.bottom && a.top + a.h > r.top);
  // Where the Ask Margin button goes: just right of where your mouse let go, on that line
  // (whichever way you dragged); if that would cover the words you picked, just above that
  // line, then just below it.
  function besideMouse(rects, pt, w, h, vw, vh) {
    if (!pt || !rects.length) return null;
    const line = rects.reduce((b, r) => {
      const d = pt.y < r.top ? r.top - pt.y : pt.y > r.bottom ? pt.y - r.bottom : 0;
      return d < b.d ? { r, d } : b;
    }, { r: rects[0], d: Infinity }).r;
    const x = pt.x + 12 + w <= vw - 8 ? pt.x + 12 : Math.max(8, pt.x - 12 - w);
    const mid = line.top + line.height / 2 - h / 2;
    const tries = [
      { left: x, top: mid },
      { left: Math.max(8, Math.min(pt.x + 4, vw - w - 8)), top: line.top - h - 6 },
      { left: Math.max(8, Math.min(pt.x + 4, vw - w - 8)), top: line.bottom + 6 },
    ];
    return tries.find((a) => a.top >= 4 && a.top + h <= vh - 4 && !overlaps({ ...a, w, h }, rects)) || tries[0];
  }
  function placeChip(seq, fromTyping, first, pt) {
    if (seq !== chipSeq) return;
    const sel = getSelection();
    const text = sel && norm(sel.toString());
    if (!convKey || hidden || fromTyping || composerTyped() || !text || !sel.rangeCount) return hideChip(); // one symbol is enough to ask about
    const range = sel.getRangeAt(0);
    const start = range.startContainer;
    const hit = lineAt(start.nodeType === 1 ? start : start.parentElement);
    if (!hit) return hideChip();
    if (first) selHit = { ...hit, quote: pickedText(sel, hit), part: partOf(hit.el, range) };
    if (first) softWarm();
    const all = range.getBoundingClientRect();
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    const lastR = rects[rects.length - 1] || all;
    let btn = siteSelButton(all);
    // the site's own button counts only when it's by your mouse too
    if (btn && pt && Math.hypot(Math.max(btn.left - pt.x, pt.x - btn.right, 0), Math.max(btn.top - pt.y, pt.y - btn.bottom, 0)) > 90) btn = null;
    if (!first && !btn) return; // nothing new to line up with: stay put
    selChip.style.height = btn ? `${Math.round(btn.height)}px` : "";
    if (selChip.style.display === "none") selChip.style.display = "";
    const w = selChip.offsetWidth;
    const hh = selChip.offsetHeight;
    let at = null;
    if (btn) {
      // right next to the site's own button, same centre line, a small gap
      const top = btn.top + btn.height / 2 - hh / 2;
      for (const left of [btn.right + 7, btn.left - 7 - w]) {
        const a = { left, top, w, h: hh };
        if (left >= 8 && left + w <= innerWidth - 8 && !overlaps(a, rects)) {
          at = a;
          break;
        }
      }
      if (!at) selChip.style.height = "";
    }
    if (!at) at = besideMouse(rects, pt, selChip.offsetWidth, selChip.offsetHeight, innerWidth, innerHeight);
    if (!at) {
      // no mouse (keyboard selection): beside the end of the selection
      const h2 = selChip.offsetHeight;
      const left = lastR.right + 10 + w < innerWidth - 8 ? lastR.right + 10 : Math.max(8, lastR.left - w - 10);
      at = { left, top: lastR.top + lastR.height / 2 - h2 / 2 };
    }
    Object.assign(selChip.style, { left: `${Math.round(at.left)}px`, top: `${Math.round(at.top)}px` });
  }
  hear(document, "mouseup", (e) => {
    if (retired || e.composedPath().includes(host) || e.detail >= 2) return; // double/triple clicks aren't "select some words"
    const fromTyping = downFromTyping;
    const seq = ++chipSeq;
    const pt = { x: e.clientX, y: e.clientY };
    setTimeout(() => placeChip(seq, fromTyping, true, pt), 0);
    // the site's own button may show up a moment later
    setTimeout(() => placeChip(seq, fromTyping, false, pt), 250);
  });
  // the selection went away (a click elsewhere, typing): so does the chip
  hear(document, "selectionchange", () => {
    if (selChip.style.display === "none") return;
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) hideChip();
  });
  selChip.addEventListener("mousedown", (e) => e.preventDefault());
  selChip.addEventListener("click", () => {
    hideChip();
    if (selHit) openComposer(selHit.el, selHit.msg, selHit.quote, selHit.part);
  });

  // ---------- composer ----------
  // a word or two you picked out (then "what does it mean" says more than "explain")
  const isTerm = (quote) => wordsIn(quote) <= 4 && norm(quote).length <= 40;
  function closeComposer() {
    if (composer) {
      easeRoom = true;
      ro.unobserve(composer.card);
      composer.card.remove();
      along = null; // (asking starts it again, for the new note)
    }
    composer = null;
    schedule();
  }
  // What the box's line says, what's around it and where that is in the answer: read while it's in the page, because
  // the site may draw it anew, or take it out while you scroll.
  const placeOf = (msg) => (chat.whole() ? site.assistantMessages().indexOf(msg) : -1); // (which answer of the chat it is, if the page holds all of them)
  const readLine = (c) => Object.assign(c, { gone: 0, said: c.msg.textContent, lineText: lineText(c.lineEl), near: aroundOf(c.lineEl, c.msg), msgIndex: placeOf(c.msg), where: whereOf(c.lineEl, c.msg, c.quote, c.part) });
  // Is it there? (Drawn anew it's another element, found by its words.) If not, the box waits with what you typed.
  function boxLine(c) {
    if (c.gen === domGen) return !c.gone;
    c.gen = domGen;
    const still = () => c.lineEl.isConnected && (c.said === c.msg.textContent || lineText(c.lineEl).startsWith(c.lineText) || agrees(c.near, c.lineEl, c.msg) > (c.near && c.near[3] ? 1 : 0)); // (one that's being written goes on)
    if (!still()) {
      const el = exactAnywhere(c, site.assistantMessages());
      if (!el) return (c.gone = c.gone || performance.now()), false;
      Object.assign(c, { lineEl: el, msg: msgOf(el) });
    }
    if (c.gone || c.said !== c.msg.textContent) readLine(c);
    return true;
  }
  // …and where it waits: where its line went when you scrolled; after a look at another chat, at the foot (`lost`)
  function awayAt({ was }, col, bottom) {
    const known = was && (!was.in || was.in.isConnected);
    const mr = col || (was ? was.mr : new DOMRect(innerWidth / 4, 0, innerWidth / 4, 0));
    const top = known ? was.r.top + was.y - (was.in ? was.in.scrollTop : scrollY) : bottom + 1;
    return { lost: !known, mr, r: new DOMRect(mr.left, top, mr.width, known ? was.r.height : 26) };
  }
  // Is it gone for good (you changed your message, say), not just scrolled away? The page holds the whole chat without
  // it, or shows the place where it was, and no answer it has shown elsewhere says it.
  function goneForGood(c) {
    if (!c.gone || performance.now() - c.gone < 300) return false; // (it may only be drawn anew)
    if (chat.whole()) return true;
    const { lost, r } = awayAt(c);
    if (lost || chat.remembers(c.lineText)) return false;
    const by = scrolls ? chatEl : document.scrollingElement;
    const end = (scrolls ? by.getBoundingClientRect().top : 0) + by.scrollHeight - by.scrollTop;
    return (r.bottom > 0 && r.top < innerHeight) || r.top > end;
  }
  // Another chat, or Margin off: what you're typing waits, here in memory, until you're back.
  const waiting = new Map(); // chat -> its question box
  function putAway() {
    if (composerTyped()) waiting.set(convKey, composer);
    closeComposer();
  }
  function bringBack(typing) {
    const c = !hidden && waiting.get(convKey);
    if (!c || composerTyped()) return;
    waiting.delete(convKey);
    closeComposer();
    composer = Object.assign(c, { gen: -1, was: null });
    clip.append(c.card);
    ro.observe(c.card);
    if (typing && document.activeElement === document.body) c.card.querySelector("textarea").focus({ preventScroll: true });
  }
  // New notes start unsorted, in Margin's own colour, until you say how well you get them.
  const nextColor = () => UNSORTED; // every note starts unsorted
  // Work that can wait until the frame that shows what you did is on screen.
  const afterPaint = (fn) => requestAnimationFrame(() => setTimeout(fn, 0));
  function openComposer(lineEl, msg, quote, part) {
    // claude.ai: fetch what the question will need while you type it
    // (claude.ai's copy of the chat, the conversation doc, the side chat), so Enter sends at once.
    // Started just after the box is on screen: reading a long chat must not hold the box up.
    afterPaint(() => {
      if (retired) return;
      chat.prepare(msg);
      if (site.name === "claude" && API && API.warm && !viaHelper({}) && isChatId(convKey)) {
        API.getOrgId().catch(() => {});
        ensureSideConversation().catch(() => {});
      }
      // ChatGPT, Gemini (and claude.ai when its API is down): load a fresh chat in the helper tab now
      else if (viaHelper({}) && window.MarginHelper && window.MarginHelper.warm) window.MarginHelper.warm(helperProject());
    });
    // already writing a question? keep it: point at it instead of throwing your words away
    if (composerTyped()) return nudgeComposer(), false;
    if (!welcomed) doneWelcome(); // you found it
    closeComposer();
    dropHover();
    const accent = nextColor();
    const card = h("div", "card composer");
    card.style.setProperty("--accent", accent);
    let len = defaultLen;
    // the question box: the line, the field (what matters), one row of quick questions. Study mode
    // adds how long the answer should be; a Claude Code session can always be handed the question.
    const extras = [
      study.on ? lenHtml(len) : "",
      inCode()
        ? `<button class="link" data-act="main" title="Put this line and your question into the session's chat box, so Claude Code can act on it">${SEND_LABEL}</button>`
        : study.on && site.name !== "claude"
          ? `<button class="link" data-act="main" title="Put this line and your question into ${esc(site.label)}'s own chat box">Ask in the main chat</button>`
          : "",
    ].join("");
    card.innerHTML = `
      <div class="quote"${dir(quote)}>${quoteHtml(quote)}</div>
      <button class="x" data-act="cancel" title="Close (or just click anywhere else)" aria-label="Close">${ICON.close}</button>
      <div class="compose">
        <div class="field"><textarea rows="1" dir="auto" placeholder="Ask, or just press Enter" aria-label="Your question"></textarea><button class="go send" title="Ask (Enter)" aria-label="Ask">${ICON.up}</button></div>
        <div class="chips" aria-label="Quick questions">${QUICK.map((q) => `<button>${esc(q)}</button>`).join("")}</div>
        ${extras ? `<div class="row">${extras}</div>` : ""}
      </div>`;
    const ta = card.querySelector("textarea");
    liveField(ta);
    bindLen(card.querySelector(".len"), (v) => {
      len = v;
      ta.focus();
    });
    // (typing: the cursor goes along into the note, for your next question)
    const go = (q, typing) => {
      q = norm(q) || (isTerm(quote) ? MEANS_Q : JUST_ENTER);
      if (boxLine(composer)) readLine(composer); // (it may be another element by now, and its answer all there)
      const { lineEl, msg, lineText, near, msgIndex, where } = composer;
      const at = { lineEl, msg, lineText, near, msgIndex, where, quote, part, typing, box: { high: card.offsetHeight, wide: card.offsetWidth, inline: card.classList.contains("inline") } };
      if (goneForGood(composer)) {
        // the note stays on the screen, where the box is
        const { left, top, bottom } = card.getBoundingClientRect();
        const spot = standAt(); // (a pinned one can be wider than the box: not over the edge)
        at.pin = bottom > 0 && top < innerHeight ? { x: Math.round(Math.min(left, spot.x)), y: Math.round(Math.max(8, top)) } : spot;
      }
      closeComposer();
      ask(at, q, accent, len);
    };
    card.querySelector(".go").onclick = () => go(ta.value, true);
    card.querySelectorAll(".chips button").forEach((b) => (b.onclick = (e) => go(b.textContent, !e.detail)));
    card.querySelector('[data-act="cancel"]').onclick = closeComposer;
    const mainBtn = card.querySelector('[data-act="main"]');
    if (mainBtn)
      mainBtn.onclick = () => {
        askInMainChat(quote, ta.value);
        closeComposer();
      };
    ta.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (composing(e)) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        go(ta.value, true);
      } else if (e.key === "Escape" || readsOn(e)) closeComposer(); // (an empty box never keeps you from reading on)
    });
    INPUT_EVENTS.forEach((t) => ta.addEventListener(t, (e) => e.stopPropagation()));
    // Ctrl+C right after the double-click copies the word you double-clicked, as anywhere else
    ta.addEventListener("copy", (e) => {
      if (ta.value || !composer || composer.card !== card || !composer.word) return;
      e.clipboardData.setData("text/plain", composer.word);
      e.preventDefault();
      closeComposer();
    });
    card.addEventListener("pointerdown", (e) => e.button === 0 && holdStill()); // (another answer may be arriving above it)
    card.style.zIndex = String(++zTop + 1000);
    clip.appendChild(card);
    ro.observe(card);
    composer = readLine({ lineEl, msg, quote, part, card, accent, gen: domGen });
    along = { id: null };
    ta.focus({ preventScroll: true }); // type at once (focused first: the page is laid out once for both)
    // placed, sized and its line marked right now, so the very next frame shows it all
    // (not a frame later, and not first in the wrong place or at the wrong height)
    easeRoom = true;
    if (pressed) pressed.till = 0; // (that was the second press)
    cancelAnimationFrame(raf);
    raf = 0;
    markFocus();
    layout();
    setTimeout(() => composer && composer.card === card && ta.focus({ preventScroll: true }), 0);
  }

  function askInMainChat(quote, question) {
    return putInComposer(`> ${String(quote).replace(/\n/g, "\n> ")}\n\n${question || ""}`);
  }
  // Text into the site's own chat box, after anything you'd already typed. Never sent: you check it and press Enter.
  function putInComposer(body) {
    const box = site.composer();
    if (!box) return toast("Couldn't find the chat box."), false;
    const typed = norm(box.tagName === "TEXTAREA" ? box.value : box.textContent);
    const text = `${typed ? "\n\n" : ""}${body}`;
    box.focus();
    if (box.tagName === "TEXTAREA") {
      box.value += text;
      box.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      const r = document.createRange();
      r.selectNodeContents(box);
      r.collapse(false);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      document.execCommand("insertText", false, text);
    }
    if (inCode()) toast("In the session's chat box. Press Enter to send.");
    return true;
  }

  // ---------- asking (through your own logged-in tab) ----------
  // Every note knows the whole conversation: all your messages and all answers
  // (on claude.ai straight from claude.ai, including the text of files you
  // attached), with the answer you're asking about marked. Follow-ups also get
  // whatever was added to the main chat since.
  // How every note starts. Written so the model answers like a tutor about the part you
  // picked, and never audits it: a side chat can't see the main chat, its files or tools,
  // and without this it tends to say "I can't verify that" instead of explaining.
  const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  // Claude Code on the web (claude.ai/code/…): the session is a coding agent with a repo.
  // Notes explain; anything that needs the repo goes to the session itself (Send to session).
  const inCode = () => site.name === "claude" && /^\/code(\/|$)/.test(location.pathname);
  const SEND_LABEL = "Send to session";
  // How the answer should read, whatever the site: the answer first, in your language and
  // the main chat's notation, and a messy "what do you meeaan ??" read as "explain it simpler".
  // (The questions Margin wrote, that you tap or send with just Enter, are in English: that says
  // nothing about your language. They're answered in the chat's.)
  const OWN_Q = new Set([...QUICK, ...MORE, JUST_ENTER, MEANS_Q]);
  const HOW = (q) =>
    `Start with the answer itself. Write in ${OWN_Q.has(norm(q)) ? "the language of our conversation, even though these instructions are in English" : "the language my question is in (if it has no real words, in the language of our conversation)"}. Keep that conversation's notation, names and definitions. A short or messy question ("??", "what do you mean", typos) means: explain this part again in plainer words.`;
  const INTRO = (q) =>
    inCode() ? [
      `I'm working in a Claude Code session (you, as a coding agent with my repo) and have a question about ONE specific part of one of your messages there. Answer it here, beside that line, like a sharp colleague: direct, practical, programming-minded. (Today is ${today()}.)`,
      "Take that session as given: it really happened. Don't question whether it's real, don't say you can't verify it, don't comment on what you can or can't access, and never mention being an AI. Everything you need is below. Check the part I'm asking about yourself. If it's right, build on it: no hedging, and don't invent problems. If it's actually wrong (a bug, a wrong command, a wrong fact), say so first in one short sentence with the fix, then help.",
      `You can't run commands or edit files from here, and that's fine: the session can. If I ask you to fix, change, run or check something, never say you can't pick up the work. Say in a few words what to do (a short code snippet is fine), then end with one line: "${SEND_LABEL} to have Claude Code do it."`,
      HOW(q),
    ].join("\n") :
    [
      `I'm studying a conversation I had with you and have a question about ONE specific part of one of your answers. Be my tutor: help me understand it. (Today is ${today()}.)`,
      "Take that conversation as given: it really happened, in another chat. Don't question whether it's real, don't say you can't see that chat, its files or its tools, don't say you can't verify it, don't comment on what you can or can't access, and never mention being an AI. Everything you need is below. Check the part I'm asking about yourself (redo the step or the numbers; don't show that check). If it's right, build on it with confidence: no hedging, no \"if this is correct\", and don't invent problems or nitpick wording. If it's actually wrong (a wrong sign, number, step or fact), start by saying so in one short sentence with the correction, then answer with the corrected version.",
      HOW(q),
    ].join("\n");
  // Every answer ends with a short title for the note, so the notes list reads like tidy
  // study notes ("How to calculate variance") instead of what was typed in a hurry
  // ("wait what do you meeaan"). It rides along with the answer: no extra request.
  const TITLE_ASK =
    'Last, on its own final line, write "Note title:" (that label in English, just like that) and a 2 to 6 word title for this note, like a heading in tidy study notes. Name the specific thing you explained (for example "How to calculate variance" or "Why the log turns a product into a sum"), so it makes sense on its own months later in a list of notes. Never a bare word like "Explain" or "Why". Plain words, not my wording or typos, no math markup.';
  // How long an answer should be: Brief (unless you say otherwise), Normal (as short as the
  // question allows) or Detailed.
  const LENGTHS = ["Brief", "Normal", "Detailed"];
  // Formulas: always real LaTeX in delimiters Margin typesets (badly formed math was the
  // main reason a note's formulas looked broken).
  const MATH_RULE = "Write every formula in LaTeX: $...$ inline and $$...$$ on its own line, with balanced braces; never plain-text or Unicode math, and never in a code block.";
  // chatgpt.com doesn't typeset $…$ and its Markdown eats the backslashes in it (\{ \, \\),
  // so ChatGPT writes math in the delimiters it renders; Margin reads back the exact TeX.
  const mathRule = () =>
    site.name === "chatgpt" ? "Write every formula in LaTeX as \\(...\\) inline and \\[...\\] on its own line (never $), with balanced braces; never plain-text or Unicode math, and never in a code block." : MATH_RULE;
  const FRESH = "Only if my question depends on something that may have changed after your training (news, prices, versions), say so in a few words.";
  const RULES_BY_LEN = [
    `Answer like a tiny note in the margin: one or two short sentences, under 40 words. Only the key point. If I'm asking about a step in a derivation, proof or calculation, use the few short lines it takes to show why it follows from the step before (up to about 80 words), and no more. ${mathRule()} No preamble and no recap.`,
    `Answer like a note in the margin: as short as the question allows. A quick question gets a few sentences; a question that needs depth gets the steps it needs. Focus on that part and use anything from our conversation that helps. Explain the why, not just the what; if it's a step in a derivation, proof or method, show how it follows from the step before. Don't repeat my line or my question back. ${mathRule()} No preamble and no recap.`,
    `Explain it thoroughly: walk through the reasoning step by step, add a small example if it helps, and connect it to the rest of our conversation (up to about 300 words); if it's a step in a derivation, proof or method, show how it follows from the step before. Don't repeat my line or my question back. ${mathRule()} No preamble and no recap.`,
  ].map((r) => `${r} ${FRESH} ${TITLE_ASK}`);
  const FRESH_TITLE = 'Then end with a fresh "Note title:" line, 2 to 6 words, covering everything this note has answered so far.)';
  const FOLLOW_BY_LEN = ["One or two sentences (a few short lines for a step in a derivation, proof or calculation), unless I'm asking for more.", "As short as this question allows.", "Explain it thoroughly, step by step."];
  // "More detail" is more, however short your notes are set: a Brief note opens up into a proper
  // explanation, the others go through it step by step.
  const WANTS_MORE = /^(?:(?:can you |please |pls )?(?:(?:give me|go into|in|with|some|a bit) )*more details?|explain (?:(?:it|this|that) )?in (?:more )?detail|(?:go )?deeper|longer|elaborate|expand(?: on (?:it|this|that))?|(?:tell me |say )?more)(?: please| pls)?[.!?]*$/i;
  const MORE_BY_LEN = [
    "Go deeper than before: the steps and the why, with a small example if it helps, up to about 150 words.",
    "Go through it step by step, with a small example if it helps, up to about 300 words.",
    "Go through it step by step, with a small example if it helps, up to about 300 words.",
  ];
  const lenOf = (note) => (note && Number.isInteger(note.len) && note.len >= 0 && note.len <= 2 ? note.len : defaultLen);
  const RULES_MARK = "{{MARGIN_RULES}}";
  // Take the "Note title: …" line off an answer. While it streams, a last line that is still
  // on its way to becoming one ("Note ti") is held back too, so it never flashes up.
  const TITLE_LINE = /^[\s>*_#-]*note\s*title\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  const SUBJECT_LINE = /^[\s>*_#-]*subject\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  const IMPORTANCE_LINE = /^[\s>*_#-]*importance\s*[*_]*\s*[:：]\s*[*_"]*\s*(key|useful|detail)\b.*$/i;
  const TOPIC_LINE = /^[\s>*_#-]*topic\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  function splitTitle(text, streaming) {
    const lines = String(text || "").replace(/\s+$/, "").split("\n");
    // the "Importance: …" line, a few lines from the end (while streaming: held back as it comes)
    let importance = "";
    let held = false; // a line on its way, held back while it streams
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 6; i--) {
      const m = lines[i].match(IMPORTANCE_LINE);
      if (m) {
        importance = m[1].toLowerCase();
        lines.splice(i, 1);
        break;
      }
    }
    if (!importance && streaming && lines.length > 1) {
      const tail = lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").replace(/\s+/g, " ").toLowerCase();
      if (tail && ("importance:".startsWith(tail) || /^importance\s*[:：]/.test(tail))) [held] = [true, lines.pop()];
    }
    // the "Topic: …" line (what in the subject this is about), the same way
    let topic = "";
    for (let i = lines.length - 1; i > 0 && i >= lines.length - 6; i--) {
      const m = lines[i].match(TOPIC_LINE);
      if (m) {
        topic = bare(m[1]).slice(0, 40);
        lines.splice(i, 1);
        break;
      }
    }
    if (!topic && streaming && lines.length > 1) {
      const tail = lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").replace(/\s+/g, " ").toLowerCase();
      if (tail && ("topic:".startsWith(tail) || /^topic\s*[:：]/.test(tail))) [held] = [true, lines.pop()];
    }
    if (topic) topic = topic[0].toUpperCase() + topic.slice(1);
    let title = "";
    let subject = "";
    let cut = !!(importance || topic || held);
    let at = -1; // where the title line was
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 4; i--) {
      const m = lines[i].match(TITLE_LINE);
      if (m) {
        title = m[1];
        lines.splice(i, 1);
        cut = true;
        at = i;
        break;
      }
    }
    const tailOf = () => lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").replace(/\s+/g, " ").toLowerCase();
    if (!cut && streaming && lines.length > 1 && tailOf() && "note title:".startsWith(tailOf())) {
      lines.pop();
      cut = true;
    }
    // the "Subject: …" line right before the title (while streaming: the last line, until the title comes)
    let j = at >= 0 ? at - 1 : streaming ? lines.length - 1 : -1;
    while (j > 0 && !lines[j].trim()) j--;
    const sm = j > 0 && lines[j].match(SUBJECT_LINE);
    if (sm) {
      subject = at >= 0 ? bare(sm[1]).replace(/[\\/:*?"<>|#\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) : "";
      lines.splice(j, 1);
      cut = true;
    } else if (at < 0 && streaming && lines.length > 1 && tailOf() && "subject:".startsWith(tailOf())) {
      lines.pop();
      cut = true;
    }
    if (cut) while (lines.length && /^\s*(?:[-*_]\s*)*$/.test(lines[lines.length - 1])) lines.pop(); // blank lines and a --- rule before it
    title = bare(title).slice(0, 70);
    if (wordsIn(title) < 2) title = ""; // one bare word says nothing: keep the note's last good title
    if (title) title = title[0].toUpperCase() + title.slice(1);
    if (subject) subject = subject[0].toUpperCase() + subject.slice(1);
    return { body: cut ? lines.join("\n") : String(text || ""), title, subject, importance, topic };
  }
  function takeTitle(note, turn, streaming) {
    const { body, title, subject, importance, topic } = splitTitle(turn.a, streaming);
    turn.a = body;
    if (title && !turn.kind && !turn.ask) note.title = title; // a quiz never renames the note
    if (subject && !streaming) note.subject = subject;
    if (importance && !streaming && !note.importanceSet) note.importance = importance;
    if (topic && !streaming && !note.topic && !turn.kind && !turn.ask) note.topic = topic; // a note keeps its first topic
  }
  // What a note is called: its generated title, or (older notes, or before the first answer)
  // the question as typed, tidied a little.
  function noteTitle(note) {
    if (note.title) return note.title;
    const q = String((note.turns[0] && note.turns[0].q) || "").replace(/\s+/g, " ").trim();
    return q ? q[0].toUpperCase() + q.slice(1) : "Untitled note";
  }
  // (One answer style for every note: the length slider says how long.)
  const followRule = (note, q) => `(Still about the same part. ${(WANTS_MORE.test(norm(q)) ? MORE_BY_LEN : FOLLOW_BY_LEN)[lenOf(note)]}${OWN_Q.has(norm(q)) ? " Stay in the language of your last answer." : ""} ${FRESH_TITLE}`;
  // "Test me" (Study mode): active recall in the note itself. One tap and the AI asks you one
  // multiple-choice question about this part; tap an answer and the note turns green (Got it)
  // or red (Focus) at once, with a line on why. (Typing an answer works too: the AI checks it.)
  // How hard the next Test me question is, from how you did on this note: each right answer a
  // step harder, one wrong answer the same level again, two wrong in a row a step easier.
  // It starts at the level of your course. (Asking "a harder one" or "an easier one" moves it too.)
  function quizStep(note, nudge = 0) {
    let tests = (note && note.tests) || [];
    // a note's first question starts where you are on its subject (your other notes)
    let step = tests.length ? 0 : subjectStep(note, otherNotes);
    // a level you picked (Easy, Course, Exam): the ladder carries on from there
    const from = note && note.testFrom;
    if (from && Number.isFinite(from.step)) [step, tests] = [from.step, tests.slice(from.at || 0)];
    let wrong = 0;
    for (const t of tests) {
      if (t.ok) [step, wrong] = [Math.min(step + 1, 3), 0];
      else if (++wrong >= 2) [step, wrong] = [Math.max(step - 1, -2), 0];
    }
    return Math.max(-2, Math.min(3, step + nudge));
  }
  // Your level on a subject: your Test me answers in other notes on it over the last 30 days,
  // run through the same ladder, kept within a step of course level.
  function subjectStep(note, others) {
    const subject = String((note && note.subject) || "").trim().toLowerCase();
    if (!subject) return 0;
    const since = Date.now() - 30 * 864e5;
    // the level you last picked on this subject, if you picked one, is where a new note starts
    const picked = (others || [])
      .filter((o) => o.n && o.n !== note && (!note.id || o.n.id !== note.id))
      .map((o) => o.n.testFrom)
      .filter((f) => f && Number.isFinite(f.step) && f.when >= since && f.subject === subject)
      .sort((a, b) => b.when - a.when)[0];
    if (picked) return picked.step;
    const tests = (others || [])
      .map((o) => o.n)
      .filter((n) => n && n !== note && (!note.id || n.id !== note.id) && String(n.subject || "").trim().toLowerCase() === subject)
      .flatMap((n) => n.tests || [])
      .filter((t) => t && t.at >= since)
      .sort((a, b) => a.at - b.at);
    if (!tests.length) return 0;
    return Math.max(-1, Math.min(1, quizStep({ tests })));
  }
  const STEP_WORDS = {
    "-2": "clearly easier than my course level: one basic step, the simplest case",
    "-1": "a little easier than my course level",
    0: "at the level of my course",
    1: "a step harder than typical course questions",
    2: "hard: combine it with a second idea, or use an unusual case",
    3: "exam-hard: the hardest kind of question a good exam on this would ask",
  };
  const QUIZ_ASK = (note, nudge = 0) => {
    // another round: a new question, aimed at what you missed last time, as hard as you're ready for
    const asked = note ? note.turns.filter((t) => t.kind === "quiz" && t.a).length : 0;
    const lastCheck = note ? [...note.turns].reverse().find((t) => t.kind === "check") : null;
    const record = ((note && note.tests) || []).slice(-6).map((t) => (t.ok ? "right" : "wrong"));
    const again = asked
      ? `This is another round: ask a NEW question, not one you've asked me before${lastCheck && lastCheck.ok === false ? ", aimed at the point I got wrong last time, from a different angle" : ", on a different aspect or a step further"}. `
      : "";
    const level = `Make it ${STEP_WORDS[quizStep(note, nudge)]}${record.length ? ` (my answers so far on this part, oldest first: ${record.join(", ")})` : ""}, judging my course and level from our chat, and keep it about this part. `;
    return `(${again}${level}Test me on this part with ONE multiple-choice question that checks whether I really understood what I asked about: make me apply it, predict what happens, or pick the right reason, never just recall a sentence from your explanation. ${QUIZ_FORMAT} ${mathRule()} No "Note title:" line.)`;
  };
  // Test me levels you can pick in one tap; the ladder above moves on from the one you pick.
  const TEST_LEVELS = [
    { name: "Easy", step: -1 },
    { name: "Course", step: 0 },
    { name: "Exam", step: 3 },
  ];
  const levelBucket = (step) => (step <= -1 ? 0 : step >= 2 ? 2 : 1);
  const QUIZ_FORMAT = `Keep it quick: a short question, then 3 or 4 short options, each on its own line, labelled A), B), C), D). The wrong options should be the mistakes people really make with this idea, not silly ones, and exactly one option is right. Then on its own line write "Answer:" and just the letter (like "Answer: B"), and on the next line "Why:" and one sentence on why it's right (and what the tempting wrong one misses). Write all of it in the language of our conversation, only the labels "Answer:" and "Why:" just like that. Nothing else: no hints, no preamble.`;
  // A "Test me" answer, line by line, read the ways Claude, ChatGPT and Gemini really write a
  // multiple-choice question, not only the asked format: options as "A)", "A.", "(A)", "A:",
  // "**A)**", "- a)", or all on one line; the answer as "Answer: B", "**Correct answer:** (B) …",
  // "The answer is B"; the reason as "Why:", "Explanation:" or just a sentence after the answer.
  // Each line comes back with its kind: opt (k, text), answer (key, rest), why (text), meta (a
  // "Note title:" or "Importance:" line the AI added anyway), more (an option's indented second
  // line), blank or text. t is the line's bare words, raw the line as written.
  function mcLines(text) {
    const LETTERS = "ABCDE";
    // the bare words of a line: no quote marks, bullet, heading #s, emoji or bold at its start
    const bare = (s) => s.replace(/^[\s>]*(?:[-•+*]\s+)?(?:#{1,6}\s+)?(?:\p{Extended_Pictographic}\uFE0F?\s*)?[*_~]*\s*/u, "");
    // bold or italics left open at the end ("**A) text**" lost its first "**" with the letter)
    const tidy = (s) => {
      s = s.trim();
      for (const mk of ["**", "__", "*", "_"]) if (s.endsWith(mk) && s.split(mk).length % 2 === 0) s = s.slice(0, -mk.length).trim();
      return s.replace(/^[*_]+(?=\s)/, "").trim();
    };
    const OPT = /^[(\[]?([A-Ea-e])(?:[)\]]|[.:](?=[*_]*\s))[*_]*\s*(\S.*)$/;
    // "Answer: B", "Correct answer: (B)", "The answer is **B**", "Correct option - B"
    const ANS = /^(?:the\s+)?(?:(?:correct|right|best)\s+(?:answer|option|choice)|answer)(?:\s+key)?[*_]*\s*(?:([:：=]|[-–—])|(is)\b)[*_]*\s*(.*)$/i;
    // "Why:", "**Explanation:**", "Why B is right:"
    const WHY = /^(?:why|explanation|explained|reason(?:ing)?|rationale)\b[^:：?\n]{0,25}?[*_]*\s*[:：][*_]*\s*(.*)$/i;
    const META = /^(?:note\s*title|title|importance|subject|topic|tags?|difficulty)[*_]*\s*[:：]/i;
    // the letter at the start of what follows "Answer:": "B", "(B)", "**B)** …", "option B". sep is
    // what came right after it: after ")" the words are the option's, after "." or "—" the reason
    const letterOf = (rest) => {
      const s = rest.replace(/^[*_\s"'“(\[]*(?:(?:option|choice|letter)\s+)?[*_(\[]*/i, "");
      const m = s.match(/^([A-Ea-e])(?=\s*$|[)\].:,;*_]|\s+[-–—(])/);
      if (!m) return null;
      const sep = s.slice(1).match(/^[)\].:,;*_\s—–-]*/)[0];
      return { key: m[1].toUpperCase(), sep, after: s.slice(1 + sep.length) };
    };
    // a right answer marked on the option itself ("C) It doubles ✅")
    const MARKED = /\s*(?:✅|✔️?|☑️?|\(correct(?: answer)?\)|←\s*correct)(?=[\s*_]*$)/i;
    const rows = [];
    let lastKind = "";
    const push = (raw) => {
      const t = bare(raw);
      let m;
      let row;
      if (!t.trim()) row = { kind: "blank" };
      else if (/^\s{2,}\S/.test(raw) && (lastKind === "opt" || lastKind === "more") && !OPT.test(t)) row = { kind: "more", text: tidy(t) };
      else if (META.test(t)) row = { kind: "meta" };
      else if ((m = t.match(WHY))) row = { kind: "why", text: tidy(m[1]) };
      else if ((m = t.match(ANS)) && (m[1] || letterOf(m[3]))) {
        const l = letterOf(m[3]);
        row = { kind: "answer", key: l ? l.key : null, sep: l ? l.sep : "", rest: tidy(l ? l.after : m[3]) };
      } else if ((m = t.match(OPT))) {
        const right = MARKED.test(m[2]);
        row = { kind: "opt", k: m[1].toUpperCase(), low: m[1] !== m[1].toUpperCase(), text: tidy(m[2].replace(MARKED, "")).replace(/\s+[—–-]$/, ""), right };
        if (right) raw = raw.replace(MARKED, "");
      } else row = { kind: "text" };
      row.raw = raw;
      row.t = t;
      rows.push(row);
      if (row.kind !== "blank") lastKind = row.kind;
    };
    const lines = String(text || "").split("\n");
    // options already one per line: never split a line of them again ("A) Both (A) and (B)")
    const ownLines = lines.some((l) => /^[bB]$/.test((bare(l).match(OPT) || [])[1] || ""));
    for (const line of lines) {
      // options all on one line ("A) x  B) y  C) z"), maybe after the question: one per line.
      // Only as A, B, C… in order, so a stray "a." in a sentence never splits it.
      const at = [];
      if (!ownLines)
        for (const m of line.matchAll(/(^|\s)[*_]*[(\[]?([A-Ea-e])[)\].][*_]*\s+/g)) {
          const k = m[2];
          const up = k === k.toUpperCase();
          if (k.toUpperCase() !== LETTERS[at.length] || (at.length && up !== at[0].up) || (!up && !m[0].includes(")"))) continue;
          at.push({ i: m.index + m[1].length, up });
        }
      let parts = [line];
      if (at.length >= 2) {
        parts = at.map((p, j) => line.slice(p.i, j + 1 < at.length ? at[j + 1].i : undefined));
        if (line.slice(0, at[0].i).trim()) parts.unshift(line.slice(0, at[0].i));
      }
      for (const p of parts) {
        // "D) It doubles   **Answer: B**": the answer on its own line
        const cut = OPT.test(bare(p)) ? p.search(/\s[*_]*(?:the\s+)?(?:correct\s+)?answer[*_]*\s*(?:[:：]|is\s+[*_(]*[A-Ea-e]\b)/i) : -1;
        if (cut > 0) {
          push(p.slice(0, cut));
          push(p.slice(cut + 1));
        } else push(p);
      }
    }
    return rows;
  }
  // A multiple-choice question in a "Test me" answer: the question, its options, which one is
  // right and why (those two lines are never shown until you pick). null if it isn't one.
  function mcOf(text) {
    const rows = mcLines(text);
    // the options: the first run of A, B, C… (blank lines between are fine). An "A." that no
    // "B" follows was part of the question ("A. Smith said…").
    let run = null;
    let best = null;
    rows.forEach((r, i) => {
      if (best) return;
      if (r.kind === "opt" && r.k === "A") {
        if (run && run.opts.length >= 2) return (best = run);
        run = { from: i, to: i, low: r.low, opts: [r] };
      } else if (run && r.kind === "opt" && r.k === "ABCDE"[run.opts.length] && r.low === run.low) {
        run.opts.push(r);
        run.to = i;
      } else if (run && r.kind === "more" && run.to === i - 1) {
        run.opts[run.opts.length - 1].text += ` ${r.text}`;
        run.to = i;
      } else if (r.kind !== "blank") {
        if (run && run.opts.length >= 2) best = run;
        run = null;
      }
    });
    if (!best && run && run.opts.length >= 2) best = run;
    if (!best) return null;
    const opts = best.opts.map((o) => ({ k: o.k, text: o.text }));
    const plain = (s) => norm(String(s || "").replace(/[*_`]/g, "")).toLowerCase();
    const bareLetter = (s) => String(s || "").replace(/[*_\s]/g, "").match(/^\(?([A-Ea-e])\)?[.)]?$/);
    // which one is right: the answer line's letter, a letter on the line after a bare "Answer:",
    // the option the answer line names in words, or else the one option marked ✅
    let key = null;
    let at = -1;
    let inline = "";
    for (let i = 0; i < rows.length && !key; i++) {
      const r = rows[i];
      if (r.kind !== "answer") continue;
      at = i;
      key = r.key;
      let rest = r.rest;
      if (!key && !rest) {
        const next = rows.slice(i + 1).find((x) => x.kind !== "blank");
        const m = next && (next.kind === "opt" ? [next.raw, next.k] : bareLetter(next.raw));
        if (m) key = m[1].toUpperCase();
      } else if (!key) {
        const o = opts.find((x) => plain(rest).startsWith(plain(x.text).replace(/[.!]+$/, "")));
        key = o ? o.k : (rest.match(/\(([A-E])\)/) || [])[1] || null;
        rest = "";
      } else if (rest && /[)\]]/.test(r.sep)) {
        // "Answer: B) It drops to an eighth, because…": the option's own words aren't the reason
        const o = opts.find((x) => x.k === key);
        const p = rest.replace(/[*_`]/g, "");
        if (o && p.toLowerCase().startsWith(plain(o.text))) rest = p.slice(plain(o.text).length);
        else rest = (rest.match(/\s[—–-]\s(.*)$|[.;]\s+(\S.*)$|,\s*((?:because|since|as)\b.*)$/i) || []).slice(1).find(Boolean) || "";
      }
      rest = rest.replace(/^[\s).,;:*_—–-]+/, "").replace(/^(?:why|explanation|reason)[*_]*\s*[:：][*_\s]*/i, "");
      inline = rest && rest[0].toUpperCase() + rest.slice(1);
    }
    if (!key) {
      const marked = best.opts.filter((o) => o.right);
      if (marked.length === 1) key = marked[0].k;
    }
    if (!key || !opts.some((o) => o.k === key)) return null;
    // why: the "Why:" line and what follows it, else what the answer line said after the
    // letter, else the sentences after the answer and the options; never a "Note title:" line
    const tail = (from) => {
      const out = [];
      for (const r of rows.slice(from)) {
        if (r.kind === "meta") break;
        if (r.kind === "text" || r.kind === "more" || r.kind === "opt") out.push(norm(r.t));
      }
      return out;
    };
    let why = "";
    const w = rows.findIndex((r) => r.kind === "why");
    if (w >= 0) why = [rows[w].text, ...tail(w + 1)].filter(Boolean).join(" ");
    else if (inline) why = inline;
    else if (at >= 0) why = tail(Math.max(at, best.to) + 1).join(" ");
    for (const mk of ["**", "__", "*", "_"]) if (why.endsWith(mk) && why.split(mk).length % 2 === 0) why = why.slice(0, -mk.length);
    why = why.trim();
    // the question: what came before the options, without a "Question:" label, a heading's #s,
    // a "Quick check" heading or a "Here's a question…" preamble
    const stem = rows
      .slice(0, best.from)
      .filter((r) => ["text", "opt", "more", "blank"].includes(r.kind))
      .map((r) => r.raw.replace(/^\s*#{1,6}\s+/, "").replace(/^\s*1[.)]\s+(?=\S)/, "").replace(/^([*_]*)(?:question|q)\s*\d*\s*[:.]\s*(?:\1)?\s*(.*)$/i, (all, mk, rest) => (mk && rest.endsWith(mk) ? mk + rest : rest)))
      .filter((l) => !/^[\s#*_>]*(?:(?:quick|knowledge|understanding)\s+check|check\s+yourself|quiz(?:\s+time)?|test(?:\s+question)?|question(?:\s*\d+)?|multiple[- ]choice(?:\s+question)?|-{3,}|\*{3,}|_{3,})[\s*_:.!]*$/i.test(l))
      .filter((l) => !/^\s*(?:here'?s|here\s+is|ok(?:ay)?|sure|great|let'?s)\b.{0,80}\b(?:question|quiz|test)\b[^?]*[:.!]\s*$/i.test(l));
    return { stem: stem.join("\n").trim(), opts, key, why };
  }
  // What a "Test me" question shows while it streams (or when it isn't multiple choice): the
  // question and its options, never the answer or why, nor a line still on its way to becoming
  // one ("Ans", "**Correct ans", "Explan"). Whatever comes after the options is held back too.
  function quizShown(text, live) {
    const rows = mcLines(text);
    const out = [];
    let run = 0; // options so far in this run
    let shown = 0; // options shown
    let hide = false; // past the answer, the why, or the end of the options
    let early = false; // the answer came first, before any option
    let why = false;
    // words an answer or why line starts with
    const LABELS = ["the correct answer is", "the right answer is", "the answer is", "correct answer", "correct option", "correct choice", "right answer", "best answer", "answer", "why", "explanation", "reason", "rationale", "because", "note title", "importance", "subject"];
    rows.forEach((r, i) => {
      if (r.kind === "answer" || r.kind === "why") {
        if (!hide) early = !shown;
        hide = true;
        why = why || r.kind === "why";
        return;
      }
      if (r.kind === "meta") return;
      if (r.kind === "opt") {
        run = r.k === "A" ? 1 : run + 1;
        // the answer came first and the options after it: those are still the question
        if (!hide || (early && !why)) {
          // while it streams, the start of an answer on the option's own line ("C) x   **Ans") waits
          const m = live && i === rows.length - 1 && r.raw.match(/(?:\s{2,}|\s+[*_]+|\s+[—–-]\s*)[*_]*([A-Za-z ]*)$/);
          if (m && LABELS.some((w) => w.startsWith(m[1].trim().toLowerCase()))) {
            out.push(r.raw.slice(0, m.index));
            shown++;
            return;
          }
          out.push(r.raw);
          shown++;
        }
        return;
      }
      if (r.kind === "more" && run && !hide) return out.push(r.raw);
      if (r.kind === "blank") return hide || out.push("");
      if (run >= 2) hide = true;
      run = 0;
      if (hide) return;
      // the last line while it streams: held back while it could still become an answer line
      if (live && i === rows.length - 1) {
        const tail = norm(r.t.replace(/[*_~]/g, "")).replace(/[\s(:]+$/, "").toLowerCase();
        if (!tail || LABELS.some((w) => w.startsWith(tail))) return;
      }
      out.push(r.raw);
    });
    while (out.length && !out[out.length - 1].trim()) out.pop();
    return out.join("\n");
  }
  // A turn's answer as you see it: a Test me question never shows its answer early
  const asShown = (t, live) => (t.kind === "quiz" || (t.maybeQuiz && mcOf(t.a)) ? quizShown(t.a, live) : t.a);
  const CHECK_ASK = (answer) =>
    `My answer: ${answer}\n\n(Check my answer to your test question. Start with exactly "✓ Right." or "✗ Not quite." Then in 1 to 3 short sentences: what I got right, what's missing or wrong, and the right answer if I missed it. If what I wrote is a question rather than an answer, start with "?" and just answer it. ${mathRule()} No "Note title:" line.)`;
  const lastTurn = (n) => n.turns[n.turns.length - 1];
  // In Study mode, Test me is offered under an answer worth testing: not on a note Margin rated a
  // detail (notation, a name, a one-off fact), unless you revise. It never starts by itself, and
  // typing "test me" works either way.
  const worthTest = (n) => study.on && (n.importance !== "detail" || study.quiz || (n.tests || []).length > 0);
  const awaitingAnswer = (n) => !!n && !n.busy && !n.error && lastTurn(n) && lastTurn(n).kind === "quiz" && !!lastTurn(n).a;
  // Your test result: the note's colour follows, and it's remembered for revision and the study sheet
  function scoreTest(note, ok) {
    note.tests = [...(note.tests || []).slice(-19), { at: Date.now(), ok }];
    if (revisingNote(note)) {
      revising.tested++;
      if (ok) revising.right++;
    }
    note.level = ok ? "got" : "focus";
    if (ok) note.gotAt = Date.now();
    if (note.level !== "focus") delete note.askedAt;
    barSoon();
  }
  // You tapped an option: marked right away, no waiting on the AI
  function pickAnswer(note, k) {
    const quiz = lastTurn(note);
    const mc = awaitingAnswer(note) && mcOf(quiz.a);
    const o = mc && mc.opts.find((x) => x.k === k);
    if (!o) return;
    const ok = k === mc.key;
    const right = mc.opts.find((x) => x.k === mc.key);
    const why = mc.why ? ` ${mc.why}` : "";
    note.turns.push({ q: `${k}) ${o.text}`, a: ok ? `✓ Right.${why}` : `✗ Not quite: it's ${right.k}) ${right.text}.${why}`, kind: "check", ok, pick: k, local: true });
    scoreTest(note, ok);
    marked(note);
  }
  // "Not now": the question is put aside, with its answer shown. Nothing is scored, so the note's
  // colour and your level stay as they were: skipping to save time isn't struggling.
  function skipTest(note, said = "Not now") {
    if (!awaitingAnswer(note)) return;
    const mc = mcOf(lastTurn(note).a);
    const right = mc && mc.opts.find((x) => x.k === mc.key);
    note.turns.push({ q: said, a: right ? `Skipped. It was ${right.k}) ${right.text}.${mc.why ? ` ${mc.why}` : ""}` : "Skipped.", kind: "check", ok: null, pick: "-", skipped: true, local: true });
    marked(note);
  }
  function marked(note) {
    const rec = live.get(note.id);
    if (rec) rec.showEnd = true;
    renderNote(note);
    saveSoon();
    goOn(note);
  }
  // Easy, Course or Exam, one tap: a new question at that level instead of this one, and later
  // ones carry on from it (also where your next note on the subject starts).
  function pickTestLevel(note, step) {
    if (note.busy || !Number.isFinite(step)) return;
    if (awaitingAnswer(note) && levelBucket(quizStep(note)) === levelBucket(step)) return;
    if (awaitingAnswer(note)) note.turns.pop(); // the unanswered question makes way
    note.testFrom = { step, at: (note.tests || []).length, when: Date.now(), subject: String(note.subject || "").trim().toLowerCase() };
    const lv = TEST_LEVELS.find((l) => l.step === step);
    followUp(note, `Test me · ${lv ? lv.name : "your level"}`, { kind: "quiz", ask: QUIZ_ASK(note) });
  }
  // How the check went: true (right), false (not quite), null (it answered a question instead)
  const verdict = (a) => {
    const first = String(a || "").replace(/^[\s>*_#]+/, "").slice(0, 40);
    if (/^(✓|✔|✅|right\b|correct\b|yes\b|exactly\b)/i.test(first)) return true;
    if (/^(✗|✘|❌|not quite|not right|not yet|incorrect|wrong|no\b|partly|partially|almost|close\b|nearly)/i.test(first)) return false;
    return null;
  };
  // A note's subject ("Statistics", "Organic chemistry") sorts it in your backup folder. It rides
  // along with the first answer, just before the title; subjects you already have are offered
  // first, so the same field keeps the same name.
  let subjects = [];
  chrome.storage.local.get("subjects").then((r) => Array.isArray(r.subjects) && (subjects = r.subjects)).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.subjects && Array.isArray(ch.subjects.newValue) && (subjects = ch.subjects.newValue));
  const subjectAsk = () => {
    const known = subjects.filter((x) => typeof x === "string").slice(0, 40).map((x) => x.replace(/["\n]/g, "").slice(0, 40));
    return ` Just before that title line, on its own line, write "Subject:" and the school subject or broad field this belongs to, 1 to 3 words (for example "Statistics", "Organic chemistry", "Contract law").${known.length ? ` If it fits one of these, use exactly that name: ${known.join("; ")}.` : ""}`;
  };
  // How important the idea is (Study mode), judged from the whole conversation: a star on the note
  // and in your notes list, and key ideas first in Revise and on the study sheet. It's
  // separate from red/amber/green, which only you can know: how well you get it.
  const IMPORTANCE_ASK =
    ' Just before the "Subject:" line, on its own line, write "Importance:" and one word for how important this idea is to the whole topic, judged from our conversation: "key" (foundational: other parts build on it, it keeps coming up, or it is what an exam would test), "useful" (a real part of the method, not central) or "detail" (notation, the name of a symbol, a one-off fact).';
  // The topic within the subject ("Double integrals"): your notes list groups notes on the same
  // one together. The topics this chat already has are offered, so the same thing keeps its name.
  const topicAsk = (note) => {
    const known = [...new Set(store.notes.filter((n) => n !== note && n.topic).map((n) => String(n.topic).replace(/["\n]/g, "").slice(0, 40)))].slice(0, 30);
    return ` Right after the "Importance:" line, on its own line, write "Topic:" and the specific topic this part is about, 1 to 4 words (for example "Double integrals", "Bending moment", "Offer and acceptance").${known.length ? ` If it's one of the topics already in this chat, use exactly that name: ${known.join("; ")}.` : ""}`;
  };
  // (what only Study mode shows is only asked for then: a note without it is done sooner)
  const withRules = (s, note) =>
    s.replace(RULES_MARK, RULES_BY_LEN[lenOf(note)] + (study.on ? IMPORTANCE_ASK + topicAsk(note) : "") + subjectAsk());
  let defaultLen = 0; // Brief
  let modelPref = ""; // claude.ai model for notes; "" = whatever claude.ai uses
  // Study mode (Settings): off until you turn it on. What its parts add is hidden by these classes.
  const setStudy = (r) => {
    if (STUDY) study = STUDY.mode(r);
    root.classList.toggle("nocolors", !study.colors);
    root.classList.toggle("noquiz", !study.quiz);
    root.classList.toggle("nocards", !study.cards);
  };
  setStudy(null); // until the setting is read: never a flash of tools you didn't turn on
  const readStudy = () =>
    chrome.storage.local.get(["studyMode", "studyPick"]).then((r) => {
      setStudy(r);
      store.notes.forEach((n) => renderNote(n)); // what it adds appears (or goes) at once
      if (bar) bar.setStudy(study);
      barSoon();
      schedule();
    }).catch(() => {});
  chrome.storage.local.get(["length", "model"]).then((r) => {
    if (Number.isInteger(r.length)) defaultLen = r.length;
    modelPref = r.model || "";
  }).catch(() => {});
  setTimeout(readStudy, 0); // (once everything below exists)
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.length && Number.isInteger(ch.length.newValue)) defaultLen = ch.length.newValue;
    if (ch.model) modelPref = ch.model.newValue || "";
    if (ch.studyMode || ch.studyPick) readStudy();
  });
  // The models you can pick for notes on claude.ai ("" = whatever claude.ai uses for you).
  const MODELS = [
    { id: "", name: "Auto", hint: "claude.ai's own choice" },
    { id: "claude-haiku-5-5", name: "Haiku", hint: "fastest" },
    { id: "claude-sonnet-5-5", name: "Sonnet", hint: "balanced" },
    { id: "claude-opus-5-5", name: "Opus", hint: "deepest" },
  ];
  // a note can use its own model (picked on the note); otherwise the one from Settings
  const modelFor = (note) => (note && typeof note.modelPick === "string" ? note.modelPick : modelPref);
  const pickedOn = (note) => site.name === "claude" && !(note && note.viaHelper);
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const keyName = (k) => ({ Control: "Ctrl", Alt: IS_MAC ? "⌥" : "Alt", Meta: IS_MAC ? "⌘" : "Win", Shift: "Shift" })[k] || k;
  // "claude-haiku-5-5-20260101" -> "Haiku 5.5"
  const modelName = (m) => {
    const x = String(m || "").match(/(opus|sonnet|haiku)[-_ ]?(\d+)(?:[-_.](\d{1,2}))?(?![\d])/i);
    return x ? `${x[1][0].toUpperCase()}${x[1].slice(1).toLowerCase()} ${x[2]}${x[3] ? `.${x[3]}` : ""}` : "";
  };
  // What the AI gets of the chat: all of it while it fits, else what the answer needs. chat.js reads
  // it (the site's own copy, and what this page has shown), context.js picks.
  const C = window.MarginContext;
  const CAP = site.usesHelper ? 60000 : 120000; // characters of conversation sent along
  const chat = window.MarginChat.create({
    site, host, linesOf, lineText, codeText, scrollerOf,
    copy: { claude: API, chatgpt: window.MarginChatGPT }[site.name],
    cap: CAP,
    key: () => convKey,
    gen: () => domGen,
    moved: () => store.movedTo,
  });
  // Only chats with an id like this can be read from claude.ai itself.
  const isChatId = (k) => !!k && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k);

  // Where the line sits in its answer: the heading or step it's under and the lines just
  // around it, so a short line ("so $C_1 = 0$") means what it meant there.
  const trimTo = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const sayLine = (l) => (l.matches(CODE_SEL) ? norm(codeOf(l).text) : lineText(l));
  // Which line of its code it is, with the ones around it
  function whereInCode(pre, part) {
    const code = codeOf(pre);
    const on = code.rows.filter((row) => onRow(pre, row, part));
    if (!on.length || code.rows.length < 2) return "";
    const all = code.text.replace(/\s+$/, "").split("\n");
    const [first, last] = [on[0].no, on[on.length - 1].no];
    const from = Math.max(0, first - 13);
    const to = Math.min(all.length, last + 8);
    const lines = [...(from ? ["[…]"] : []), ...all.slice(from, to).map((l) => trimTo(l, 200)), ...(to < all.length ? ["[…]"] : [])];
    return `${first === last ? `It's line ${first}` : `They're lines ${first} to ${last}`} of this code:\n${asCode(`${lines.join("\n")}\n`).replace(/\n\n(`+)$/, "\n$1")}`;
  }
  function whereOf(lineEl, msg, quote, part) {
    if (!lineEl || !msg || lineEl === msg || !msg.contains(lineEl)) return [];
    const lines = linesOf(msg);
    let i = lines.indexOf(lineEl);
    if (i < 0) i = lines.findIndex((l) => l.contains(lineEl) || lineEl.contains(l));
    if (i < 0) return [];
    const isHead = (el) => /^H[1-6]$/.test(el.tagName) || (el.tagName === "P" && el.childElementCount === 1 && /^(STRONG|B)$/.test(el.firstElementChild.tagName) && norm(el.firstElementChild.textContent) === norm(el.textContent));
    const out = [];
    const own = lineText(lines[i]);
    const inside = lines[i].matches(CODE_SEL) && whereInCode(lines[i], part);
    if (inside) out.push(inside);
    else if (quote && own !== quote && own.length > quote.length && codeIn(quote) == null) out.push(`The whole line it's in: ${trimTo(own, 400)}`);
    let head = null;
    for (let j = i - 1; j >= 0 && !head; j--) if (isHead(lines[j])) head = lines[j];
    if (head && !isHead(lines[i])) out.push(`Under the heading: ${trimTo(lineText(head), 120)}`);
    const li = lines[i].closest("ol > li");
    if (li && msg.contains(li)) out.push(`It's step ${li.value || [...li.parentElement.children].indexOf(li) + 1} of a numbered list.`);
    const before = lines.slice(Math.max(0, i - 2), i).filter((l) => l !== head).map((l) => trimTo(sayLine(l), 240));
    const after = lines.slice(i + 1, i + 2).map((l) => trimTo(sayLine(l), 240));
    const it = inside ? "the code" : "it";
    if (before.length) out.push(`Just before ${it}:\n${before.join("\n")}`);
    if (after.length) out.push(`Just after ${it}:\n${after.join("\n")}`);
    return out;
  }
  // Memory: what you've found hard, read from what you did (the same reading as the study
  // sheet's "Where you got stuck"). Notes from your other chats are read from storage and kept
  // here, refreshed a moment after any of them changes. Nothing leaves your computer except
  // inside the question you're asking.
  const firstPerson = (why) => why.map((w) => w.replace(/\byou\b/g, "I")).join(", ");
  let otherNotes = []; // { key, n, updated }
  let otherTimer = 0;
  function loadOtherNotes() {
    chrome.storage.local
      .get(null)
      .then((all) => {
        const out = [];
        for (const [key, v] of Object.entries(all || {})) {
          if (!/^margin:(claude|chatgpt|gemini):/.test(key) || !v || !Array.isArray(v.notes)) continue;
          for (const n of v.notes) if (n && n.id && !n.error) out.push({ key, n: readNote(n), updated: v.updated || 0 });
        }
        otherNotes = out;
      })
      .catch(() => {});
  }
  loadOtherNotes();
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !Object.keys(ch).some((k) => k.startsWith("margin:"))) return;
    clearTimeout(otherTimer);
    otherTimer = setTimeout(() => alive() && loadOtherNotes(), 3000);
  });
  // This chat's subject: the one most of its notes have
  function chatSubject(note) {
    if (note && note.subject) return note.subject;
    const count = new Map();
    for (const n of store.notes) if (n.subject) count.set(n.subject, (count.get(n.subject) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([k]) => k)[0] || "";
  }
  // What you found hard in your other chats: on this subject if it's known, else the last two weeks'
  function foundHard(note) {
    if (!STUDY) return { subject: "", lines: [] };
    const subject = chatSubject(note);
    const here = storageKey(convKey);
    let hard = otherNotes.filter((o) => o.key !== here && o.n.level !== "got").map((o) => ({ ...o, s: STUDY.struggle(o.n) })).filter((o) => o.s.stuck);
    hard = subject ? hard.filter((o) => String(o.n.subject || "").toLowerCase() === subject.toLowerCase()) : hard.filter((o) => Date.now() - o.updated < 14 * 864e5);
    hard.sort((a, b) => b.s.score - a.s.score || b.updated - a.updated);
    const lines = hard.slice(0, 4).map((o) => `- ${trimTo(noteTitle(o.n), 80)}${!subject && o.n.subject ? ` (${trimTo(o.n.subject, 30)})` : ""}: ${firstPerson(o.s.why)}`);
    return { subject, lines };
  }
  // The notes you already made in this chat, so the tutor builds on them instead of repeating
  // (and knows which ones you found hard).
  function earlierNotes(note) {
    const done = store.notes.filter((n) => n !== note && n.turns && n.turns[0] && n.turns[0].a && !n.error);
    return done.slice(-6).map((n) => {
      const s = STUDY ? STUDY.struggle(n) : null;
      const hard = s && s.stuck && n.level !== "got" ? `; I found this hard: ${firstPerson(s.why)}` : "";
      return `- ${noteTitle(n)} (on "${trimTo(norm(codeIn(n.quote) ?? (n.lineText || n.quote || "")), 80)}"; I asked: ${trimTo(n.turns.map((t) => t.q).join(" / "), 160)}${hard})`;
    });
  }

  // Context lives in memory only (it can be big); after a reload it's rebuilt from the page.
  const contexts = new Map(); // note id -> { doc, inline, api, conv, cap, on, extra }
  function makeContext(note, conv, where = [], earlier = earlierNotes(note)) {
    const hard = foundHard(note);
    const asked = conv.msgs && conv.mark > 0 ? conv.msgs.slice(0, conv.mark).reverse().find((m) => m.role === "user") : null;
    const about = [...(asked && asked.text ? [`That answer was replying to my message: "${trimTo(norm(asked.text), 300)}"`] : []), ...where];
    const extra = [
      `<the_part_i_mean>\n${note.quote}\n</the_part_i_mean>`,
      // a few words or symbols you selected: those, plus the line they're in for context
      ...(note.lineText && codeIn(note.quote) == null && norm(note.quote) !== norm(note.lineText) ? [`<the_line_it_is_in>\n${note.lineText}\n</the_line_it_is_in>`] : []),
      ...(about.length ? [`<where_it_is>\n${about.join("\n")}\n</where_it_is>`] : []),
      ...(earlier.length ? [`<my_earlier_notes>\nNotes I already made on this conversation (build on them, don't repeat them):\n${earlier.join("\n")}\n</my_earlier_notes>`] : []),
      ...(hard.lines.length ? [`<what_i_have_found_hard>\nFrom my notes in other chats${hard.subject ? ` on ${hard.subject}` : ""}, things I've found hard:\n${hard.lines.join("\n")}\nIf my question connects to one of these, go carefully at that point and make the link; otherwise ignore this list and don't mention it.\n</what_i_have_found_hard>`] : []),
      `My question about that part: ${note.turns[0].q}`,
      RULES_MARK,
    ];
    // the pictures and PDFs you uploaded up to that answer (claude.ai: they go along with the note)
    const media = [];
    for (const m of (conv.msgs || []).slice(0, conv.mark + 1)) for (const f of m.media || []) if (f.uuid && !media.some((x) => x.uuid === f.uuid)) media.push(f);
    const c = { conv, cap: C.roomFor(conv.msgs, CAP), extra, q: note.turns[0].q, files: media.slice(-10).map((f) => f.uuid) };
    // (what a long chat is cut down to depends on what you ask, and about which words)
    c.on = { quote: plainQuote(note), line: codeIn(note.quote) == null ? note.lineText : "", question: c.q, near: where };
    setDoc(c);
    contexts.set(note.id, c);
    return c;
  }
  const plainQuote = (note) => String(codeIn(note.quote) ?? (note.quote || ""));
  // Pictures you can't be shown here: say so, so the answer doesn't guess what was in them.
  const UNSEEN = "Where it says [picture I attached] or [file I attached] without its contents, you can't see that picture or file here. Use what the conversation says about it; only if my question is about something in it that the conversation doesn't describe, ask me in one sentence to describe that part.";
  const SEEN = "The pictures and files I attached in our conversation are attached to this message too, in the same order, so you can look at them.";
  function setDoc(c, doc = C.transcript(c.conv.msgs, c.conv.mark, c.cap, c.on)) {
    c.doc = doc;
    const unseen = /\[(an? )?(\d+ )?(picture|pictures|file) I attached(: [^\]\n]*)?\]/.test(doc);
    const sent = c.files && c.files.length && !c.noFiles;
    c.inline = [INTRO(c.q), `<conversation>\n${doc}\n</conversation>`, ...(unseen ? [UNSEEN] : []), ...c.extra].join("\n\n");
    c.api = [INTRO(c.q), "Our whole conversation so far is attached as conversation.md; the answer my question is about is marked in it.", ...(sent ? [SEEN] : unseen ? [UNSEEN] : []), ...c.extra].join("\n\n");
  }
  // claude.ai said the message is too long: send a shorter conversation (the marked answer
  // and what's around it stay). False once it can't shrink any more.
  function shrink(c) {
    if (c.minimal) return false;
    c.cap = Math.floor(c.cap / 3);
    if (c.cap < 3000) {
      // last step: just the part of the answer around your line, so the note still answers
      const text = (c.conv.msgs[c.conv.mark] || {}).text || "";
      const at = Math.max(0, C.quoteAt(text, c.on.quote));
      const from = Math.max(0, at - 1500);
      const bit = text ? `${from ? "[…]\n" : ""}${text.slice(from, at + 1500)}${at + 1500 < text.length ? "\n[…]" : ""}` : "";
      c.minimal = true;
      setDoc(c, `[The conversation is very long; only the part of the answer around my line is included.]\n\n## You${C.MARK}\n\n${bit}`);
    } else setDoc(c);
    return true;
  }
  async function contextOf(note) {
    if (contexts.has(note.id)) return contexts.get(note.id);
    const a = findAnchor(note);
    const msg = a && msgOf(a);
    if (msg && msg !== a) return makeContext(note, await chat.conversation(msg), whereOf(a, msg, note.quote, note.part));
    // (its line isn't on the page right now, which shows a part of the chat: by its words, in all that's known of it)
    const q = plainQuote(note);
    return makeContext(note, (await chat.find(note.lineText || q, q)) || { msgs: [{ role: "assistant", text: note.quote }], mark: 0 });
  }
  // What happened in the main chat since this note last looked. Counted as seen only once
  // the answer arrives, so Try again still sends it.
  async function newSince(note) {
    const { msgs, heard } = await chat.since(note.heard).catch(() => ({ msgs: [] }));
    return { heard, text: msgs.length ? `(Our main conversation has continued since I first asked. The new messages:)\n<new_messages>\n${C.transcript(msgs, -1, 30000)}\n</new_messages>\n\n` : "" };
  }

  // One side chat per main chat, even when two questions are asked at once.
  // (st, key: the chat that asked, even if you switch chats while this runs)
  function ensureSideConversation(st = store, key = convKey) {
    // (outside a Project, only an incognito one: a chat's own "✎ Margin notes" from before it
    // stays with that chat's older notes, and the next note goes to the incognito one)
    if (st.sideConvId && (st.sideProject || st.sideSlot === "_i" || API.isIncognito(st.sideConvId))) return Promise.resolve(st.sideConvId);
    if (!st.sidePromise) st.sidePromise = createSideConversation(st, key).finally(() => (st.sidePromise = null));
    return st.sidePromise;
  }
  // Side chats don't pile up in your history: every note in the same Claude Project (or
  // every note outside any project) shares ONE side chat, "✎ Margin notes", each note
  // its own branch of it. Notes made before keep the side chat they had. Outside a Project
  // it's an incognito chat, which claude.ai keeps out of your chat list altogether (slot "_i";
  // "_" was the normal one Margin used before).
  // claude.ai writes one answer at a time per chat, so while that chat is busy with another
  // note's answer, a new note goes to a spare one ("✎ Margin notes 2"), made once and reused.
  const SHARED = "sideChats"; // storage: { [projectUuid, or "_i" outside a Project, plus "~n" for spares]: conversation uuid }
  const sharedSlot = (project, n) => `${(project && project.uuid) || "_i"}${n ? `~${n}` : ""}`;
  async function sharedSide(project, n) {
    try {
      const r = await chrome.storage.local.get(SHARED);
      return (r[SHARED] || {})[sharedSlot(project, n)] || null;
    } catch {
      return null;
    }
  }
  // Is any side chat saved at all (for any Project)?
  async function hasSharedSide() {
    try {
      const r = await chrome.storage.local.get(SHARED);
      return Object.keys(r[SHARED] || {}).length > 0;
    } catch {
      return true; // can't tell: don't look early
    }
  }
  async function setSharedSide(project, id, n) {
    try {
      const r = await chrome.storage.local.get(SHARED);
      const all = r[SHARED] || {};
      if (id) all[sharedSlot(project, n)] = id;
      else delete all[sharedSlot(project, n)];
      await chrome.storage.local.set({ [SHARED]: all });
    } catch {}
  }
  // The side chat was deleted in claude.ai: forget it everywhere, so the next note makes a new one.
  async function dropSide(id, st) {
    if (!id) return;
    if (st.sideConvId === id) st.sideConvId = null;
    try {
      const r = await chrome.storage.local.get(SHARED);
      const all = r[SHARED] || {};
      for (const k of Object.keys(all)) if (all[k] === id) delete all[k];
      await chrome.storage.local.set({ [SHARED]: all });
    } catch {}
  }
  async function createSideConversation(st, key) {
    // the side chat goes into the same Project as the chat you're studying [margin:projects]
    const projectP = isChatId(key) ? API.projectOf(key).catch(() => null) : Promise.resolve(null);
    // No side chat saved on this computer yet (Margin's first note here): look for a
    // "✎ Margin notes" chat you already have while the project is looked up, not after.
    if (API.recentConversations && !(await hasSharedSide())) API.recentConversations().catch(() => {});
    const project = await projectP;
    let id = await sharedSide(project);
    st.sideOutside = false;
    if (!id) {
      const made = await API.createConversation("✎ Margin notes", { projectUuid: project && project.uuid, reuse: true, detail: true, incognito: !project });
      id = made.id;
      // claude.ai wouldn't make it in your Project: these notes are answered outside it (and say
      // so). That chat isn't kept for the Project, so the chat's next visit tries the Project again.
      if (project && !made.inProject) st.sideOutside = true;
      else await setSharedSide(project, id);
    }
    // claude.ai didn't say which Project the chat is in, if any: this one will do for now, and the
    // next note looks again (kept, every later note would miss the Project's files)
    if (project === undefined) return id;
    st.sideConvId = id;
    st.sideProject = project;
    st.sideSlot = project ? undefined : "_i";
    if (st.sideOutside) return id;
    if (st === store) saveSoon();
    else if (key && key !== HERE) chrome.storage.local.get(storageKey(key)).then((r) => {
      const d = r[storageKey(key)] || { notes: [] };
      chrome.storage.local.set({ [storageKey(key)]: { ...d, sideConvId: id, sideProject: project, sideSlot: project ? undefined : "_i" } });
    }).catch(() => {});
    return id;
  }
  // Side chats an answer is arriving in (from this tab), and the ones claude.ai said were busy.
  const taken = new Set(); // conv ids
  const busyUntil = new Map(); // conv id -> time
  const isBusy = (id) => taken.has(id) || (busyUntil.get(id) || 0) > Date.now();
  const SPARES = 2;
  const spareMaking = new Map(); // slot -> promise
  const noSpare = new Map(); // slot -> time: claude.ai didn't make it, so it isn't asked to again before
  function spareSide(n, st) {
    const project = st.sideProject || null;
    const slot = sharedSlot(project, n);
    if ((noSpare.get(slot) || 0) > Date.now()) return Promise.resolve(null);
    if (!spareMaking.has(slot))
      spareMaking.set(slot, (async () => {
        let id = await sharedSide(project, n);
        if (!id) {
          const made = await API.createConversation(`✎ Margin notes ${n + 1}`, { projectUuid: project && project.uuid, reuse: true, detail: true, incognito: !project });
          if (project && !made.inProject) return null; // no spare outside your Project: wait for the main one
          id = made.id;
          await setSharedSide(project, id, n);
        }
        return id;
      })()
        .catch(() => null)
        .then((id) => (spareMaking.delete(slot), id || (noSpare.set(slot, Date.now() + 5 * 60e3), null))));
    return spareMaking.get(slot);
  }
  // A question has a side chat to itself until its answer is there. When all are busy, it waits for
  // its turn, first come, first served: nothing goes wrong and there's nothing to press.
  const PATIENCE = 10 * 60e3; // (someone else keeps them all busy: said only after that)
  const line = []; // the questions that wait: { main } (each Project has side chats of its own)
  const bells = []; // who's woken when one may be free
  const ring = () => bells.splice(0).forEach((go) => go());
  async function takeSide(st, key, turn, signal, till, first) {
    const me = { main: await ensureSideConversation(st, key) };
    const since = Date.now();
    let told = false;
    line[first ? "unshift" : "push"](me);
    signal.addEventListener("abort", ring, { once: true });
    try {
      for (;;) {
        if (signal.aborted) throw Object.assign(new Error("cancelled"), { status: 0, cancelled: true });
        if (line.find((w) => w.main === me.main) === me)
          for (let n = 0; n <= SPARES; n++) {
            const id = n ? await spareSide(n, st) : me.main;
            if (id && !isBusy(id)) return taken.add(id), id;
          }
        if (Date.now() > till) throw Object.assign(new Error("every side chat is busy"), { status: 409, waited: true });
        if (Date.now() - since > 400) (told = true), meanwhile.now(turn, "line");
        await new Promise((go) => (bells.push(go), setTimeout(go, 500)));
      }
    } finally {
      if (told) meanwhile.now(turn, "ask");
      line.splice(line.indexOf(me), 1);
      ring();
    }
  }

  // Your usage (src/usage.js, this device only): one question answered beside the line, how far
  // below it the chat ended (the scrolling asking in the main chat would have meant) and the words
  // of the line Margin quoted for you.
  function countUse(lineEl, quote) {
    let screens = 0;
    try {
      const box = lineEl && scrollerOf(lineEl);
      const r = lineEl && lineEl.getBoundingClientRect();
      if (box) screens = (box.scrollHeight - (r.bottom - box.getBoundingClientRect().top + box.scrollTop)) / box.clientHeight;
      else if (r) screens = (document.documentElement.scrollHeight - (r.bottom + scrollY)) / innerHeight;
    } catch {
      /* no scrolling counted */
    }
    const words = quote ? wordsIn(quote) : 0;
    chrome.runtime.sendMessage({ type: "usage-add", screens: Math.max(0, screens || 0), words }).catch(() => {});
  }
  // A study session is on (src/sessions.js): a new note goes into it. The background keeps the
  // session's list; if the session ended a moment ago, the note just isn't in one.
  function joinSession(note) {
    const s = sessionNow();
    if (!s || !convKey || convKey === HERE) return;
    note.session = s.id;
    chrome.runtime
      .sendMessage({ type: "session-note", sid: s.id, id: note.id, key: storageKey(convKey), site: site.name })
      .then((r) => r && r.ok, () => false)
      .then((ok) => !ok && note.session === s.id && (delete note.session, saveSoon()));
  }
  async function ask(at, question, accent, len) {
    const note = {
      len: Number.isInteger(len) ? len : defaultLen,
      id: uid(),
      msgIndex: at.msgIndex,
      lineText: at.lineText,
      ...(at.near ? { near: at.near } : {}), // (what's around it: see aroundOf)
      quote: at.quote,
      ...(at.part ? { part: at.part } : {}),
      color: accent,
      turns: [{ q: question, a: "" }],
      unfinished: Date.now(),
      lastUuid: null,
      state: "open",
      mode: at.pin ? "pin" : "dock",
      ...(at.pin ? { scr: at.pin } : {}),
      createdAt: Date.now(),
    };
    if (at.pin) toast(GONE_LINE, 5000);
    const earlier = earlierNotes(note); // the notes before this one
    anchorCache.set(note.id, at.lineEl);
    countUse(at.lineEl, at.quote);
    store.notes.push(note);
    joinSession(note);
    saveSoon(); // (your question, whatever happens to this page before the answer is here)
    anchorOn(note);
    note.busy = true;
    renderNote(note);
    if (at.box) {
      // the question box becomes the note: the same place and size, and it grows from there
      const rec = live.get(note.id);
      rec.card.classList.add("seen"); // (so it doesn't pop in)
      rec.card.classList.toggle("inline", at.box.inline);
      rec.card.style.width = `${at.box.wide}px`;
      rec.card.style.setProperty("--least", `${at.box.high}px`); // (it keeps that room for the answer, so nothing below it moves yet)
      if (!calm.matches) glide(rec, at.box.high);
      heights.set(rec.card, rec.card.offsetHeight);
    }
    if (at.typing) typeIn(note);
    // the side chat is set up at the same time as the conversation is gathered
    if (site.name === "claude" && API && !viaHelper(note)) ensureSideConversation().catch(() => {});
    const conv = await chat.gather(at.msg);
    note.heard = conv.heard;
    makeContext(note, conv, at.where, earlier);
    saveSoon();
    await runTurn(note);
    // (asked about while its answer was being written: the rest of the line, and what came after it)
    const el = anchorCache.get(note.id);
    const near = el && el.isConnected && lineText(el).startsWith(note.lineText) && aroundOf(el, msgOf(el));
    if (near && note.near && `${near}` !== `${note.near}`) Object.assign(note, { near, lineText: lineText(el) }), saveSoon();
  }

  // ---------- Revise: Test me on each note that's due, one after another ----------
  // Red, amber and unsorted notes are always due. A green note comes back after 1, 3, 7, 21 and
  // then 60 days, the longer the more times in a row you got it right (spaced repetition).
  const SPACING = [1, 3, 7, 21, 60];
  function isDue(n, now = Date.now()) {
    if (n.busy || !n.turns.some((t) => t.a)) return false;
    if (levelOf(n) !== "got") return true;
    const tests = n.tests || [];
    let streak = 0;
    for (let i = tests.length - 1; i >= 0 && tests[i].ok; i--) streak++;
    const last = tests.length ? tests[tests.length - 1].at : n.gotAt || n.createdAt || 0;
    return now - last >= SPACING[Math.min(Math.max(streak, 1), SPACING.length) - 1] * 864e5;
  }
  let revising = null; // { ids, i, tested, right }
  const RANK = { focus: 0, review: 2, got: 3 };
  const IMP_RANK = { key: 0, detail: 2 };
  function startRevise() {
    const ids = store.notes
      .filter((n) => isDue(n))
      .sort((a, b) => (RANK[levelOf(a)] ?? 1) - (RANK[levelOf(b)] ?? 1) || (IMP_RANK[a.importance] ?? 1) - (IMP_RANK[b.importance] ?? 1))
      .map((n) => n.id);
    if (!ids.length) return toast("Nothing to revise right now. Green notes come back in a few days.", 4000);
    revising = { ids, i: 0, tested: 0, right: 0 };
    if (bar) bar.close();
    reviseNext();
  }
  function reviseNext() {
    if (!revising) return;
    while (revising.i < revising.ids.length && !byId(revising.ids[revising.i])) revising.i++;
    if (revising.i >= revising.ids.length) {
      const { tested, right } = revising;
      revising = null;
      store.notes.forEach((n) => renderNote(n));
      barSoon();
      return toast(tested ? `Revision done: ${right} of ${tested} right.${right < tested ? " The red ones are what to look at next." : " Nicely done."}` : "Revision done.", 6000);
    }
    const note = byId(revising.ids[revising.i]);
    jump(note.id);
    followUp(note, "Test me", { kind: "quiz", ask: QUIZ_ASK(note) });
    typeIn(note);
  }
  const revisingNote = (n) => !!revising && revising.ids[revising.i] === n.id;

  // Typing "test me" (or "quiz me") is the same as tapping Test me
  const ASK_TEST = /^(please\s+)?(test|quiz|check)\s+(me|my understanding)(\s+on\s+(this|it|that))?(\s+please)?[.!?]*$/i;
  // Right after a test question, "another one", "again", "next", "a harder one" means another
  // test question, never an explanation. (Asking for an example, or why, is still a follow-up.)
  const MORE_TEST =
    /^(?:(?:ok(?:ay)?|cool|nice|great|hmm+|ah+|damn|ugh|thanks?|thank you|right)[,.!]*\s+)?(?:(?:can|could|would) (?:you|i)\s+|please\s+|pls\s+)?(?:(?:give|ask|send|get|have|hit|throw|try|do|make)\s+(?:me\s+)?(?:with\s+)?)?(?:an?\s+|one\s+)?(?:(?:another|new|different|next|harder|easier|tougher|trickier)(?:\s+(?:one|question|test|quiz|round))?(?:\s+(?:one|question|test|quiz))?|more(?:\s+(?:one|questions?|tests?|quiz(?:zes)?))|more)(?:\s+(?:please|pls))?[.!?]*$|^(?:(?:test|quiz|ask) me )?(?:again|skip|next)(?:\s+(?:please|pls))?[.!?]*$/i;
  // Under a test question, "not now", "pass", "no thanks"... skips it: never marked wrong (Test me is optional)
  const SKIP_TEST = /^(?:(?:ok(?:ay)?|no|nah|nope|hmm+)[,.!]*\s+)?(?:not now|later|maybe later|pass|i'?ll pass|skip (?:it|this|this one|that|that one)|no thanks?|no thank you|nah|nope|stop|stop testing|enough|that'?s enough|i'?m (?:good|done)|done|no more|cancel|never ?mind|nvm)(?:\s+(?:please|pls|thanks?|thank you))?[.!]*$/i;
  const inTest = (n) => !!lastTurn(n) && (lastTurn(n).kind === "quiz" || lastTurn(n).kind === "check");
  function anotherTest(note, text) {
    const t = norm(text);
    if (!inTest(note) || !MORE_TEST.test(t) || /^(?:an?\s+|one\s+)?more[.!?]*$/i.test(t)) return null; // a bare "more" may mean more detail
    return /\b(harder|tougher|trickier)\b/i.test(t) ? 1 : /\beasier\b/i.test(t) ? -1 : 0;
  }
  // What a question typed in a note asks for: [the question, how it's asked]
  function asksFor(note, text) {
    const nudge = anotherTest(note, text);
    if (nudge != null) return [norm(text), { kind: "quiz", ask: QUIZ_ASK(note, nudge) }];
    if (ASK_TEST.test(norm(text)) && !(revisingNote(note) && lastTurn(note).kind === "check")) return ["Test me", { kind: "quiz", ask: QUIZ_ASK(note) }];
    return [text];
  }
  // What you type under a "Test me" question is your answer; anywhere else, a follow-up.
  function answerOrAsk(note, text) {
    if (awaitingAnswer(note) && anotherTest(note, text) == null) {
      if (SKIP_TEST.test(norm(text))) return skipTest(note, norm(text));
      const mc = mcOf(lastTurn(note).a);
      const k = mc && ((norm(text).match(/^\(?([a-e])\)?[.)]?$/i) || [])[1] || "").toUpperCase();
      if (k && mc.opts.some((o) => o.k === k)) return pickAnswer(note, k);
      return followUp(note, text, { kind: "check", ask: CHECK_ASK(text) });
    }
    return followUp(note, ...asksFor(note, text));
  }
  // What's in a note's field is asked: now, or once the answer that's on its way is here (queue)
  function sendTyped(note) {
    const input = live.get(note.id).card.querySelector(".foot input");
    const q = norm(input.value);
    if (!q || (note.busy && lastTurn(note).kind === "quiz")) return; // (a test question is on its way: this is your answer to it)
    fill(input, "");
    typeIn(note);
    if (!note.busy && (!note.queue || awaitingAnswer(note))) return answerOrAsk(note, q);
    queue.add(note, q);
    if (note.busy) showQueue(note);
    else answerOrAsk(note, queue.take(note)); // (the one before them got no answer: now the first that waits)
  }
  // The next question that waits gets its turn. Not while there's no answer to the one before it, nor
  // while a test question waits for yours. You keep your place in the note, unless you're at its end.
  function upNext(note) {
    if (!note.queue || note.busy || note.error || awaitingAnswer(note)) return false;
    const rec = live.get(note.id);
    if (rec) rec.follow = atEnd(rec.card, growing(rec));
    const [q, extra] = asksFor(note, queue.take(note));
    note.turns.push({ q, a: "", ...extra });
    countUse(null, "");
    return true;
  }
  const goOn = (note) => upNext(note) && runTurn(note);
  async function followUp(note, question, extra) {
    countUse(null, "");
    note.turns.push({ q: question, a: "", ...(extra || {}) });
    const rec = live.get(note.id);
    if (rec) rec.follow = true;
    if (note.state !== "open") note.state = "open";
    if (note.mode === "dock") anchorOn(note); // (one you pinned or moved: the others stay where they are)
    else setFocus(note);
    await runTurn(note);
  }

  // claude.ai: use its private API (fast, streams, keeps a side chat). If that API
  // fails for a reason other than login or limits, ask through a background
  // claude.ai tab instead, the same way Margin always does on ChatGPT and Gemini.
  // After claude.ai's API answers in a way Margin doesn't understand, questions go
  // through a claude.ai tab for a few minutes; then the API is tried again.
  let apiBrokenUntil = 0;
  const viaHelper = (note) => site.usesHelper || Date.now() < apiBrokenUntil || note.viaHelper;
  // Worth another try: claude.ai busy (5xx, 529 overloaded), the chat busy with another
  // answer (409), an answer that stopped part way, or the network blinked or went silent.
  // Never a cancel, a login or a limit.
  const transient = (e) => !!e && !e.cancelled && !e.challenge && (e.retry || e.status >= 500 || e.status === 409 || (!e.status && /failed to fetch|network|timeout|aborted|overloaded|load failed/i.test(String(e.message))));
  const saidOf = (e) => `${(e && e.detail) || ""} ${(e && e.body) || ""} ${(e && e.message) || ""}`;
  // The message (with the conversation) is more than claude.ai takes.
  // (Never a usage or rate limit that happens to say "exceeded … limit".)
  const tooBig = (e) =>
    !!e &&
    (e.status === 413 ||
      (e.status >= 400 && e.status < 500 && e.status !== 429 && !/usage|rate.?limit|message limit|quota/i.test(saidOf(e)) && /too long|too large|too many tokens|exceeds?.{0,40}(context|maximum|token)|context (window|length)/i.test(saidOf(e))));
  // The answer a follow-up continues from isn't there any more.
  const parentGone = (e) => !!e && e.status >= 400 && e.status < 500 && /parent/i.test(saidOf(e));
  // Any other 4xx: something in the request claude.ai didn't take.
  const refused = (e) => !!e && e.status >= 400 && e.status < 500 && ![401, 403, 404, 409, 413, 429].includes(e.status) && !e.challenge;
  // Waits between tries: about 1 s, then 3 s (a little random, so two notes don't retry in step).
  const RETRY_WAITS = [1000, 3000];
  const backoff = (i) => RETRY_WAITS[i] * (0.8 + Math.random() * 0.4);
  // An answer still arriving, per note, so deleting the note stops it.
  const inflight = new Map(); // note id -> AbortController
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ChatGPT: the "g-p-…" project in the address; claude.ai: the main chat's project; Gemini: none
  const helperProject = () =>
    (site.name === "chatgpt" ? (location.pathname.match(/^\/g\/(g-p-[^/]+)\//) || [])[1] : site.name === "claude" ? store.sideProject && store.sideProject.uuid : null) || null;
  // the first time, say why a tab of the site appears
  let helperExplained = true;
  chrome.storage.local.get("helperExplained").then((r) => (helperExplained = !!r.helperExplained)).catch(() => {});
  // ChatGPT, Gemini: you point at a line or select words, and Margin's helper tab is there: get
  // a fresh chat ready in it now, before you even open the question box. (Soft: it opens no tab,
  // and a note's chat that's kept there for its follow-ups is left alone.)
  let softWarmAt = 0;
  function softWarm() {
    warmApi();
    if (!helperExplained || !viaHelper({}) || !window.MarginHelper || !window.MarginHelper.warm || Date.now() - softWarmAt < 15000) return;
    softWarmAt = Date.now();
    window.MarginHelper.warm(helperProject(), true);
  }
  // claude.ai, ChatGPT: pointing at a line gets the site's copy of the chat now (claude.ai: and your
  // organization), so a quick question (one click on "Why?") doesn't wait for them after you ask.
  // Only reads. The side chat is still only made when you open the question box.
  let apiWarmAt = 0;
  function warmApi() {
    if ((site.name === "claude" && viaHelper({})) || Date.now() - apiWarmAt < 2000) return;
    apiWarmAt = Date.now();
    if (site.name === "claude" && API && isChatId(convKey)) API.getOrgId().catch(() => {});
    chat.warm();
  }
  function explainHelper() {
    if (helperExplained || !site.usesHelper) return;
    helperExplained = true;
    chrome.storage.local.set({ helperExplained: true }).catch(() => {});
    toast(`Margin asks ${site.label} in a background tab. Leave it open; it closes by itself.`, 6000, null, "helper-tab");
  }
  async function askHelper(note, follow, onText) {
    explainHelper();
    const ctx = await contextOf(note);
    // If the helper tab no longer holds this note's chat, it starts over with everything.
    const past = note.turns.slice(0, -1).map((t) => `Earlier I asked: ${t.q}\nYou said: ${t.a}`).join("\n\n");
    const inline = withRules(ctx.inline, note);
    const fullPrompt = follow == null ? inline : `${inline}\n\n${past}\n\nNow: ${follow}`;
    note.reqId = note.reqId || uid(); // (a page that comes back asks for this very answer: resume)
    saveSoon();
    const turn = note.turns[note.turns.length - 1];
    const onStep = (what) => meanwhile.now(turn, what);
    const res = await window.MarginHelper.send({ reqId: note.reqId, key: note.id, prompt: follow == null ? inline : follow, fullPrompt, onText, onStep, project: helperProject() });
    if (res && res.chatUrl) note.chatUrl = res.chatUrl;
    return res;
  }

  // claude.ai with the model you picked in Settings; if claude.ai won't take it (not on
  // your plan, or gone), your usual model, and that model isn't tried again on this page.
  const refusedModels = new Set();
  const aboutModel = (e) => /model/i.test(saidOf(e));
  async function apiSend(opts, note) {
    const turn = note.turns && note.turns[note.turns.length - 1]; // (none: Margin asks something for itself)
    opts = { ...opts, onStep: (what) => meanwhile.now(turn, what) };
    const model = modelFor(note) || null;
    if (!model || refusedModels.has(model)) return API.send(opts);
    try {
      return await API.send({ ...opts, model });
    } catch (e) {
      // a 403 or 404 is about your login or the chat, unless claude.ai says it's the model
      if (e.partial || e.cancelled || tooBig(e) || !(refused(e) || (e.status >= 400 && e.status < 500 && e.status !== 429 && aboutModel(e)))) throw e;
      const res = await API.send(opts);
      refusedModels.add(model);
      toast(`claude.ai didn't take ${modelName(model) || model}; notes use your usual model.`, 5000, null, "model-refused");
      return res;
    }
  }
  // Sends into one side chat, which is this question's alone until its answer is there.
  async function sendIn(id, opts, note) {
    taken.add(id);
    try {
      const res = await apiSend({ ...opts, convId: id }, note);
      busyUntil.delete(id);
      return res;
    } catch (e) {
      if (e.status === 409) busyUntil.set(id, Date.now() + (busyUntil.has(id) ? 6000 : 3000)); // busy, maybe from another tab
      throw e;
    } finally {
      taken.delete(id);
      ring();
    }
  }
  async function askApi(note, follow, onText, signal) {
    const st = store; // the chat that asked, even if you switch chats while this runs
    const key = convKey;
    // a follow-up continues the note's own branch: the side chat already has everything
    if (follow != null && note.lastUuid) {
      const convId = note.convId || (await ensureSideConversation(st, key));
      if (!isBusy(convId)) {
        try {
          return await sendIn(convId, { prompt: follow, parentUuid: note.lastUuid, onText, signal }, note);
        } catch (e) {
          // gone (the side chat or that answer was deleted) or busy with another note's
          // answer: ask afresh below, with everything, so you aren't kept waiting
          if (!(e.status === 404 || e.status === 409 || parentGone(e)) || e.partial || e.cancelled) throw e;
        }
      }
      note.lastUuid = null;
      note.convId = null;
    }
    const ctx = await contextOf(note);
    const past = note.turns.slice(0, -1).map((t) => `Earlier I asked: ${t.q}\nYou said: ${t.a}`).join("\n\n");
    const tail = follow == null ? "" : `\n\n${past}\n\nNow: ${follow}`;
    let inline = false; // the conversation in the message itself, not as a file
    let dropped = 0;
    const till = Date.now() + PATIENCE;
    for (let tries = 0; ; tries++) {
      const prompt = withRules(inline ? ctx.inline : ctx.api, note) + tail;
      // the conversation goes along as a file, like one you'd drop into claude.ai
      const attachments = inline ? [] : [{ name: "conversation.md", text: ctx.doc }];
      const files = !ctx.noFiles && ctx.files && ctx.files.length ? ctx.files : [];
      const id = await takeSide(st, key, lastTurn(note), signal, till, tries > 0);
      // the chat is in a Project, but claude.ai wouldn't take the note's side chat there
      note.outside = st.sideOutside && id === st.sideConvId ? (st.sideProject && st.sideProject.name) || "" : undefined;
      try {
        return await sendIn(id, { prompt, parentUuid: null, onText, signal, attachments, files }, note);
      } catch (e) {
        if (e.status === 409) {
          tries = 0; // busy after all: another one, or its turn once more
          continue;
        }
        if (tries >= 8 || e.partial || e.cancelled) throw e;
        if (e.status === 404 && dropped++ < 2) {
          // the side chat was deleted in claude.ai: make a new one
          await dropSide(id, st);
        } else if (tooBig(e)) {
          if (!shrink(ctx)) throw Object.assign(e, { tooBig: true });
        } else if (!ctx.noFiles && ctx.files && ctx.files.length && refused(e)) {
          ctx.noFiles = true; // claude.ai didn't take your pictures or PDFs along: ask without them
          setDoc(ctx, ctx.doc);
        } else if (!inline && refused(e)) {
          inline = true; // claude.ai didn't take the file: put the conversation in the message
        } else throw e;
      }
    }
  }

  // While a note is being answered its tab holds a lock with its name. The browser lets go of it
  // when the page goes away, however that happens: so another page can tell whether the answer
  // is still coming (resume).
  const lockOf = (id) => `margin-note-${id}`;
  const answering = new Set(); // ids of the notes being answered in this tab
  function hold(id) {
    let letGo;
    const held = new Promise((r) => (letGo = () => (answering.delete(id), r())));
    answering.add(id);
    leaving.signal.addEventListener("abort", letGo);
    navigator.locks.request(lockOf(id), () => held).catch(() => {});
    return letGo;
  }
  async function runTurn(note) {
    const letGo = hold(note.id);
    try {
      do {
        note.unfinished = Date.now();
        saveSoon();
      } while (await answerTurn(note)); // (and the next question, if one waits)
      await save();
    } finally {
      letGo();
    }
  }
  // An answer was on its way when the page went away (you reloaded or closed it, or Margin was
  // updated): it still comes. This tab may be at it itself (you went to another chat and came
  // back), or another tab with this chat: then it comes from there. Else it's asked for again, once
  // you're looking at this chat: Margin never opens its tab for a page in the background.
  const seen = () => (document.hidden ? new Promise((done) => hear(document, "visibilitychange", done, { once: true })).then(seen) : null);
  const resuming = new Map(); // note id → the latest try (it may be asked again in the other tab while this one waits)
  async function resume(note, key) {
    startOver(lastTurn(note)); // (the three dots turn until it's here)
    const me = {};
    resuming.set(note.id, me);
    const still = () => !retired && convKey === key && byId(note.id) === note && note.busy && resuming.get(note.id) === me;
    await seen();
    await navigator.locks.request(lockOf(note.id), () => {}).catch(() => {});
    if (!still()) return;
    const saved = await load(key).catch(() => null);
    if (!still()) return;
    const now = saved && saved.notes.find((n) => n.id === note.id);
    if (!now || !now.busy) {
      if (now) follow(note, now);
      else Object.assign(note, { error: "This answer was interrupted. Try again.", busy: false }); // (gone: deleted in another tab)
      renderNote(note);
      return void goOn(note);
    }
    for (const t0 = Date.now(); !findAnchor(note) && Date.now() - t0 < 8000; ) await sleep(200); // (the chat fills in first)
    if (!still()) return;
    await askAgain(note);
  }
  async function answerTurn(note) {
    const turn = note.turns[note.turns.length - 1];
    const first = note.turns.length === 1;
    const home = store;
    const homeKey = convKey;
    note.busy = true;
    note.error = null;
    stranded.delete(note.id);
    renderNote(note);
    const onText = (t) => {
      turn.a = t;
      takeTitle(note, turn, true);
      renderNote(note, true);
    };
    const since = first ? null : await newSince(note);
    try {
      if (offline()) throw Object.assign(new Error("offline"), { offline: true });
      // answers you tapped (marked here, never sent): the AI hears of them with your next question
      const tapped = note.turns.filter((t) => t.local && !t.told && t !== turn);
      const told = tapped.length ? `(To your test question I picked ${tapped.map((t) => (t.skipped ? "nothing (I skipped it)" : `${t.pick}: ${t.ok ? "right" : "wrong"}`)).join(", then ")}.)\n\n` : "";
      // a question right after a test: the AI knows you were testing yourself, and if you're
      // asking for another test question it answers in the test format (shown with options to tap)
      const prev = note.turns[note.turns.length - 2];
      if (!first && !turn.kind && prev && (prev.kind === "quiz" || prev.kind === "check")) turn.maybeQuiz = true;
      const testing = turn.maybeQuiz
        ? `(We were just doing test questions on this part${tapped.length ? "" : prev.kind === "check" && prev.ok != null ? `; I got the last one ${prev.ok ? "right" : "wrong"}` : ""}. Read my message in that light. If I'm asking for another test question, reply with ONLY a new one, different from before: ${QUIZ_FORMAT} No "Note title:" line then.)\n\n`
        : "";
      const follow = first ? null : turn.ask ? `${since.text}${told}${turn.ask}` : `${since.text}${told}${testing}${turn.q}

${followRule(note, turn.q)}`;
      if (viaHelper(note)) {
        const res = await askHelper(note, follow, onText);
        turn.a = res.text || turn.a;
      } else {
        const ctl = new AbortController();
        inflight.set(note.id, ctl);
        let best = ""; // the longest answer any try got, kept if every try fails half-way
        const viaApi = async () => {
          try {
            const res = await askApi(note, follow, onText, ctl.signal);
            turn.a = res.text || turn.a;
            note.lastUuid = res.assistantUuid || note.lastUuid;
            if (res.model) note.model = res.model;
            if (res.assistantUuid) note.convId = res.convId || note.convId || store.sideConvId;
            if (!turn.a) throw Object.assign(new Error("empty answer"), { status: 502, emptyAnswer: true });
            // the stream closed without claude.ai saying the answer was done: it was cut off
            if (res.cutOff) throw Object.assign(new Error("cut off"), { status: 0, retry: true, partial: turn.a });
          } catch (e) {
            if (e.partial && e.partial.length > best.length) best = e.partial;
            throw e;
          }
        };
        try {
          for (let i = 0; ; i++) {
            try {
              await viaApi();
              break;
            } catch (e) {
              if (!transient(e) || e.waited || i >= (e.timeout ? 1 : RETRY_WAITS.length)) throw e; // (no answer at all took long enough: once more is enough)
              // claude.ai is busy or the network blinked: wait a moment and try again
              turn.a = "";
              renderNote(note, true);
              await sleep(backoff(i));
              meanwhile.now(turn, "again");
              if (ctl.signal.aborted) throw Object.assign(new Error("cancelled"), { status: 0, cancelled: true });
            }
          }
        } catch (e) {
          if (e.cancelled) throw e;
          if (best && transient(e)) {
            // every try was cut off: keep the most we got, and say it's unfinished
            turn.a = best;
            throw Object.assign(new Error("cut off"), { status: 0, cutOff: true });
          }
          // errors a claude.ai tab wouldn't fix: say what happened
          if (e.status === 401 || e.status === 403 || e.status === 429 || e.challenge || e.tooBig || tooBig(e) || e.emptyAnswer || isDeadContext(e) || transient(e)) throw e;
          apiBrokenUntil = Date.now() + 5 * 60e3;
          note.viaHelper = true;
          turn.a = "";
          const res = await askHelper(note, follow, onText);
          turn.a = res.text || turn.a;
        } finally {
          if (inflight.get(note.id) === ctl) inflight.delete(note.id);
        }
      }
      if (since && since.heard) note.heard = since.heard; // the new main-chat messages reached the note
      for (const t of note.turns) if (t.local) t.told = true;
    } catch (e) {
      takeTitle(note, turn);
      if (e && e.cancelled) {
        note.busy = false; // the note was deleted (Undo brings it back ready for Try again)
        delete note.unfinished;
        if (!turn.a) note.error = "Stopped.";
        return;
      }
      note.error = explain(e);
      const had = arrived.get(turn) || "";
      if (had.length > turn.a.length) turn.a = had; // no luck: what had arrived is better than nothing
      note.same = sameThere(e);
      if (e.offline || offline()) stranded.add(note.id);
    }
    takeTitle(note, turn);
    note.busy = false;
    delete note.reqId;
    if (!note.error || !(turn.a || stranded.has(note.id))) delete note.unfinished;
    else if (!stranded.has(note.id)) note.unfinished = UP_TO_YOU; // (half an answer. Offline: it still comes)
    if (turn.maybeQuiz && !note.error && (mcOf(turn.a) || {}).key) turn.kind = "quiz"; // the AI gave you another test question
    delete turn.maybeQuiz;
    if (turn.kind === "check" && !note.error) {
      // your answer to "Test me" was checked: the note's colour follows
      turn.ok = verdict(turn.a);
      if (turn.ok != null) scoreTest(note, turn.ok);
    }
    if (store !== home) return void (await finishedElsewhere(note, home.movedTo || homeKey));
    if (store.notes.includes(note) && upNext(note)) return true;
    renderNote(note);
    saveSoon();
  }
  // You switched to another chat while this answer was arriving: save it with
  // the chat it belongs to (and show it, if you've come back to that chat). The next question that
  // waits is asked from there (resume).
  async function finishedElsewhere(note, key) {
    if (!key) return;
    const done = { turns: note.turns, title: note.title, lastUuid: note.lastUuid, convId: note.convId, heard: note.heard, chatUrl: note.chatUrl, viaHelper: note.viaHelper, unfinished: note.unfinished, reqId: note.reqId, busy: false, error: note.error, same: note.same, level: note.level, tests: note.tests, gotAt: note.gotAt };
    const here = convKey === key && byId(note.id);
    if (here) {
      Object.assign(here, done);
      const next = upNext(here);
      if (next) Object.assign(here, { busy: true, unfinished: Date.now() });
      renderNote(here);
      await save();
      return void (next && resume(here, key));
    }
    const s = await load(key);
    const n = s.notes.find((x) => x.id === note.id);
    if (!n) return; // deleted meanwhile
    if (convKey === key && byId(note.id)) return finishedElsewhere(note, key); // came back while loading
    Object.assign(n, done);
    if (upNext(n)) n.unfinished = Date.now();
    return persist(key, s);
  }

  const isDeadContext = (e) => /context invalidated|Extension context|Receiving end does not exist|background part isn't running/i.test(String(e && e.message));

  // No connection: a question waits, and goes out by itself once you're back
  const offline = () => navigator.onLine === false;
  const stranded = new Set(); // ids of the notes waiting for it
  hear(window, "online", () =>
    setTimeout(() => {
      for (const id of [...stranded]) {
        const note = byId(id);
        if (note && note.error && !note.busy) askAgain(note);
      }
    }, 600)
  );
  const arrived = new WeakMap(); // turn → what had arrived of its answer before it was asked for again
  function startOver(turn) {
    if (turn.a) arrived.set(turn, turn.a);
    turn.a = "";
  }
  function askAgain(note) {
    startOver(lastTurn(note));
    return runTurn(note);
  }
  const lostNetwork = (e) => !e.status && /failed to fetch|networkerror|network error|load failed/i.test(String(e.message));
  // The main chat would run into the same trouble: a limit, no login, no connection
  const sameThere = (e) => !!(e.offline || e.challenge || [401, 403, 429].includes(e.status) || lostNetwork(e) || (site.usesHelper && /log in|hit a limit|you're online/i.test(String(e.message))));

  function explain(e) {
    if (e.offline || (lostNetwork(e) && offline())) return "You were offline.";
    if (isDeadContext(e)) return "Margin was just updated or reloaded. Reload this tab (F5) and ask again.";
    if (e.cutOff) return CUT_OFF;
    if (site.usesHelper) return e.message || `${site.label} didn't answer.`;
    if (e.challenge) return "claude.ai wants to check this browser. Reload the page, then try again.";
    if (e.tooBig || tooBig(e)) return `claude.ai wouldn't take this question even with a short excerpt of the chat${saidOf(e).trim() ? ` ("${trimTo(saidOf(e).trim(), 120)}")` : ""}. Try again, or ask in the main chat.`;
    if (e.emptyAnswer) return "Claude didn't write an answer. Try again.";
    if (e.status === 401 || e.status === 403) return "claude.ai says you're not logged in. Reload this page, log in, then try again.";
    if (e.status === 429) return e.message;
    if (e.status === 409) return "Claude is still answering another note. Try again in a moment.";
    if (/timeout/i.test(String(e.message))) return "Claude stopped answering. Try again in a moment.";
    if (lostNetwork(e)) return "Couldn't reach Claude. Check your internet connection, then try again.";
    if (transient(e)) return "Claude is busy right now. Try again in a moment.";
    if (!e.status && e.message) return e.message;
    return `Couldn't reach Claude (${e.message}). claude.ai may have changed something; please open an issue.`;
  }

  // ---------- notes: one sticky note per question ----------
  const byId = (id) => store.notes.find((n) => n.id === id);
  // (not an incognito side chat: claude.ai keeps those out of sight, and may not open them later)
  const sideChatUrl = (note) => (/^https:\/\/(chatgpt\.com|claude\.ai|gemini\.google\.com)\//.test(note.chatUrl || "") ? note.chatUrl : null) || (site.name === "claude" && !note.viaHelper && (note.convId || store.sideConvId) && !API.isIncognito(note.convId || store.sideConvId) ? `/chat/${note.convId || store.sideConvId}` : null);

  // While an answer is on its way: the dots where it will be, and what's really being done (see md.js)
  const { swirl } = window.MarginMd;
  const meanwhile = window.MarginMd.waits(() => root.getRootNode());
  // One set of line icons for every button on a note: same size, same stroke, no emoji.
  const svg = (d) => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    dock: svg('<path d="M6 3.5 3 6.5l3 3"/><path d="M3.5 6.5H10a3 3 0 0 1 0 6H8"/>'),
    expand: svg('<path d="M9.5 2.75h3.75V6.5M13.25 2.75 9 7M6.5 13.25H2.75V9.5M2.75 13.25 7 9"/>'),
    shrink: svg('<path d="M13.25 2.75 9.25 6.75M9.25 3.5v3.25h3.25M2.75 13.25l4-4M6.75 12.5V9.25H3.5"/>'),
    pin: svg('<path class="fill" d="M9.6 2.4 13.6 6.4 11.4 7.5 9.9 11 5 6.1 8.5 4.6z"/><path d="M7.2 8.8 3 13"/>'),
    min: svg('<path d="M4 8h8"/>'),
    close: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'),
    tick: svg('<path d="M3.5 8.4 6.6 11.3 12.5 4.9"/>'),
    open: svg('<path d="M6.5 3.5h6v6M12.5 3.5 4 12"/>'),
    copy: svg('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="2"/><path d="M10.5 3.5A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5"/>'),
    done: svg('<path d="M3.5 8.5l3 3 6-7"/>'),
    up: svg('<path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" stroke-width="1.9"/>'),    send: svg('<path d="M2.75 8h8.5M8 4.5 11.5 8 8 11.5"/><path d="M13.5 3.5v9"/>'),
  };
  // A three-step length slider: Brief · Normal · Deep. Small, but you can drag it.
  // under an answer: which model wrote it (click to pick another on Claude) · how detailed
  const family = (m) => (modelName(m).split(" ")[0] || "").toLowerCase();
  // Under every answer: how well do you get it? One tap. "Got it" ticks the note and folds it away.
  function levelRowHtml(note, fresh) {
    const cur = levelOf(note);
    return (
      `<div class="lv-row${fresh}${cur ? " sorted" : ""}"><span class="lv-ask">How well do you get this?</span><div class="lv" role="radiogroup" aria-label="How well you understand this">` +
      LEVEL_IDS.map((id) => {
        const L = levels[id];
        const on = cur === id;
        return `<button data-act="level" data-lv="${id}" role="radio" aria-checked="${on}" class="${on ? "on" : ""}" style="--lv:${L.color}" title="${esc(L.hint)}">${id === "got" ? `<i class="tick">${ICON.tick}</i>` : "<i></i>"}${esc(L.name)}</button>`;
      }).join("") +
      `</div></div>`
    );
  }
  // Set (or clear, when it's the one already set) how well you understand a note.
  function setLevel(note, lv, opts = {}) {
    const was = levelOf(note);
    note.level = lv && lv !== was ? lv : undefined;
    if (!note.level) delete note.level;
    if (note.level !== "focus") delete note.askedAt; // asked about in the main chat: done with that
    if (note.level === "got") note.gotAt = Date.now(); // (for when it's due for revision)
    const rec = live.get(note.id);
    if (note.level === "got" && !opts.quiet) {
      // the tick: a little pop, then the note folds down to its (green) title
      if (rec) rec.card.classList.add("ticked");
      setTimeout(() => {
        if (!store.notes.includes(note) || note.level !== "got") return;
        if (note.state === "open") note.state = "folded";
        if (rec) rec.card.classList.remove("ticked");
        renderNote(note);
        schedule();
        saveSoon();
      }, 650);
    }
    renderNote(note);
    if (rec && note.level === "got" && !opts.quiet) rec.card.classList.add("ticked");
    schedule();
    barSoon();
    saveSoon();
  }
  // "Key idea" / "Detail": Margin's guess at how important this is; tap it to change it.
  const IMPORTANCE = { key: "Key idea", useful: "Useful", detail: "Detail" };
  const IMPORTANCE_TIP = {
    key: "Key idea: foundational. Other parts build on it, it keeps coming up, or an exam would test it. Revise puts these first. (Margin's guess: tap to change.)",
    useful: "Useful: a real part of the method, not central. (Margin's guess: tap to change.)",
    detail: "Detail: notation or a one-off fact. Revise puts these last. (Margin's guess: tap to change.)",
  };
  const impHtml = (note) => (IMPORTANCE[note.importance] ? `<button class="imp ${note.importance}" data-act="imp" title="${esc(IMPORTANCE_TIP[note.importance])}">${note.importance === "key" ? "★ " : ""}${IMPORTANCE[note.importance]}</button>` : "");
  // Quietly, on the note you're on: which Claude answered (click to change it for this note). Study
  // mode adds how important the idea is and how long this note's answers are.
  const metaHtml = (note) => [study.on ? impHtml(note) : "", pickedOn(note) ? modelHtml(note) : "", study.on ? lenHtml(lenOf(note), true) : ""].filter(Boolean).join(" · ");
  function modelHtml(note) {
    const was = modelName(note.model) || "Claude";
    const next = typeof note.modelPick === "string" ? note.modelPick : ""; // only a choice made on this note
    const change = next && family(next) !== family(note.model) ? MODELS.find((m) => m.id === next) : null;
    const tip = change ? `This answer: ${was}. Next answers: ${change.name}. Click to change.` : `Answered by ${was}. Click to pick the model for this note's next answers.`;
    return `<button class="model" data-act="model" title="${esc(tip)}">${esc(was)}${change ? ` <span class="arrow">→</span> ${esc(change.name)}` : ""}<span class="caret">▾</span></button>`;
  }
  const lenHtml = (v, compact) =>
    `<div class="len${compact ? " compact" : ""}" data-len="${v}" role="slider" tabindex="0" aria-label="Answer length" aria-valuemin="0" aria-valuemax="2" aria-valuenow="${v}" aria-valuetext="${LENGTHS[v]}" title="Answer length: ${LENGTHS[v]}">` +
    (compact
      ? `<span class="len-name">${LENGTHS[v]}</span><span class="len-track"><i></i><i></i><i></i><b class="len-thumb"></b></span></div>`
      : `<span class="len-track"><i></i><i></i><i></i><b class="len-thumb"></b></span><span class="len-name">${LENGTHS[v]}</span></div>`);
  function bindLen(el, onChange) {
    if (!el) return;
    const set = (v) => {
      v = Math.max(0, Math.min(2, v));
      if (String(v) === el.dataset.len) return;
      el.dataset.len = String(v);
      el.setAttribute("aria-valuenow", String(v));
      el.setAttribute("aria-valuetext", LENGTHS[v]);
      el.title = `Answer length: ${LENGTHS[v]}`;
      el.querySelector(".len-name").textContent = LENGTHS[v];
      onChange(v);
    };
    const track = el.querySelector(".len-track");
    const at = (x) => {
      const r = track.getBoundingClientRect();
      return Math.round(((x - r.left) / Math.max(1, r.width)) * 2);
    };
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!e.target.closest(".len-track")) return set((Number(el.dataset.len) + 1) % 3); // the word: next length
      set(at(e.clientX));
      const mv = (ev) => set(at(ev.clientX));
      const up = () => (removeEventListener("pointermove", mv, true), removeEventListener("pointerup", up, true));
      addEventListener("pointermove", mv, true);
      addEventListener("pointerup", up, true);
    });
    el.addEventListener("click", (e) => e.stopPropagation());
    el.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") set(Number(el.dataset.len) - 1);
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") set(Number(el.dataset.len) + 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
  // Grow a text box with what you type, and show the send arrow once there's something to send.
  function liveField(input) {
    const field = input.closest(".field");
    const sync = () => {
      field.classList.toggle("has-text", !!norm(input.value));
      if (input.tagName === "TEXTAREA") {
        input.style.height = "auto";
        input.style.height = `${Math.min(140, input.scrollHeight)}px`;
      }
    };
    input.addEventListener("input", sync);
    sync();
    return sync;
  }

  // (what's in a note's field, changed by Margin itself)
  const fill = (input, text) => ((input.value = text), input.closest(".field").classList.toggle("has-text", !!norm(text)));
  const typeIn = (note) => live.get(note.id)?.card.querySelector(".foot input").focus({ preventScroll: true });
  // The questions that wait, above it
  function showQueue(note) {
    const rec = live.get(note.id);
    const { card } = rec;
    const from = card.offsetHeight;
    const end = atEnd(card, growing(rec));
    card.querySelector(".queue").innerHTML = queue.html(note);
    rec.shape = shapeOf(note);
    stopGlide(rec);
    if (end && !rec.follow) card.querySelector(".body").scrollTop = 1e6;
    if (!calm.matches) glide(rec, from);
    rec.at = 0;
    schedule();
    save();
  }

  // Past "Test me" rounds fold into one line ("Tested 4× · 3 right"): only the latest one shows.
  function turnsHtml(note) {
    let lastQuiz = -1;
    note.turns.forEach((t, i) => t.kind === "quiz" && (lastQuiz = i));
    const tests = note.tests || [];
    let shownRecord = false;
    return note.turns
      .map((t, i) => {
        if ((t.kind === "quiz" || t.kind === "check") && i < lastQuiz) {
          if (shownRecord || !tests.length) return "";
          shownRecord = true;
          const right = tests.filter((x) => x.ok).length;
          return `<div class="tested">Tested ${tests.length}× · ${right} right</div>`;
        }
        const last = i === note.turns.length - 1;
        const mc = t.kind === "quiz" && !(last && note.busy) && mcOf(t.a);
        if (mc) {
          // the options are buttons; once you've picked, they show what was right
          const next = note.turns[i + 1];
          // tappable only while it's the question waiting for your answer; moved on, it shows the right one
          const pick = next && next.kind === "check" ? next.pick || "?" : last && awaitingAnswer(note) ? null : "?";
          const btns = mc.opts
            .map((o) => {
              const st = pick ? (o.k === mc.key ? " right" : o.k === pick ? " wrong" : " dim") : "";
              return `<button class="mc-opt${st}" ${pick ? "disabled" : `data-act="pick" data-pick="${o.k}"`}><span class="mc-k">${o.k}</span><span class="mc-t">${renderMd(o.text)}</span></button>`;
            })
            .join("");
          // while it waits for you: how hard (one tap) and Not now
          const cur = levelBucket(quizStep(note));
          const foot = pick
            ? ""
            : `<div class="mc-foot"><span class="tlv" role="group" aria-label="How hard">${TEST_LEVELS.map((l, j) => `<button data-act="tlevel" data-step="${l.step}"${j === cur ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'} title="${j === cur ? "This level" : `A new question, ${l.name.toLowerCase()} level`}">${l.name}</button>`).join("")}</span><button class="mc-skip" data-act="tskip" title="Put this question aside. Nothing is marked.">Not now</button></div>`;
          return `<div class="q quiz"${dir(t.q)}>${esc(t.q)}</div><div class="a quiz">${renderMd(mc.stem)}<div class="mc">${btns}</div>${foot}</div>`;
        }
        if (t.kind === "check" && t.pick) return `<div class="a check${t.ok === true ? " ok" : t.ok === false ? " no" : " skip"}">${renderMd(t.a)}</div>`;
        const shown = asShown(t, last && note.busy);
        const a = (shown && renderMd(shown, last && note.busy)) || (last && note.busy ? meanwhile.html(t) : "");
        const tag = t.kind === "quiz" ? " quiz" : t.kind === "check" ? ` check${t.ok === true ? " ok" : t.ok === false ? " no" : ""}` : "";
        return `<div class="q${tag}"${dir(t.q)}>${esc(t.q)}</div><div class="a${tag}">${a}</div>`;
      })
      .join("");
  }

  function recFor(note) {
    let rec = live.get(note.id);
    if (rec) return rec;
    const card = h("div", "card");
    card.dataset.id = note.id;
    const pin = h("div", "pin");
    pin.title = "Show this note";
    rec = { card, pin, follow: true }; // (follow: see keepPlace)
    live.set(note.id, rec);
    clip.append(card, pin);
    ro.observe(card);
    card.addEventListener("pointerleave", () => {
      if (!stay || stay.id !== card.dataset.id || rec.stand) return;
      stay = null;
      lastAnchor = ""; // (it glides there)
      schedule();
    });
    pin.onclick = () => {
      const n = byId(card.dataset.id);
      if (!n) return;
      n.state = n.state === "open" ? "folded" : "open";
      focusedId = n.id;
      front(rec);
      renderNote(n);
      saveSoon();
    };
    // One set of listeners per card; buttons say what they do with data-act.
    card.addEventListener("click", (e) => onCardClick(e, byId(card.dataset.id), rec));
    card.addEventListener("pointerdown", (e) => onCardPointerDown(e, byId(card.dataset.id), rec));
    // The pop-in and flash animations play once. Without this they replay whenever
    // the card is shown again or a drag ends (the animation property changes back).
    card.addEventListener("animationend", (e) => {
      if (e.animationName === "grow") e.target.classList.remove("fresh"); // (so its suggestions close as smoothly as they opened)
      if (e.target !== card) return;
      if (e.animationName === "pop") card.classList.add("seen");
      if (e.animationName === "flash") card.classList.remove("flash");
    });
    card.addEventListener("dblclick", (e) => {
      const n = byId(card.dataset.id);
      if (n && e.target.closest(".head") && !e.target.closest("button") && n.mode !== "dock") dock(n);
    });
    card.addEventListener("keydown", (e) => {
      const input = e.target.closest && e.target.closest(".foot input");
      if (!input) return;
      e.stopPropagation();
      if (composing(e)) return;
      const n = byId(card.dataset.id);
      if (e.key === "Enter" && n) sendTyped(n);
      else if (e.key === "Escape") input.blur();
      else if (readsOn(e) && !card.matches(".big")) input.blur(), (along = null);
    });
    ownScroll(card, () => (rec.follow = false));
    INPUT_EVENTS.forEach((t) => card.addEventListener(t, (e) => e.target.closest && e.target.closest("input, textarea") && e.stopPropagation()));
    return rec;
  }

  const halfTyped = new Map(); // note id -> what you were typing in it when it went (you looked at another chat, deleted it): there again when it's back
  function destroyRec(id) {
    const rec = live.get(id);
    if (!rec) return;
    if (id === big.id) big.close({ quick: true });
    const { value } = rec.card.querySelector(".foot input") || {};
    if (norm(value)) halfTyped.set(id, value);
    ro.unobserve(rec.card);
    rec.card.remove();
    rec.pin.remove();
    live.delete(id);
  }

  const shapeOf = (note) => `${note.state}|${!!note.expanded}|${note.turns.length}|${!!note.busy}|${(note.queue || []).length}`;
  const growing = (rec) => (rec.glide && rec.glide.playState === "running" ? rec.goal - rec.card.offsetHeight : 0); // (how much higher it's still getting)
  // Folding, unfolding, bigger, smaller, a new question in it: the note glides to its new
  // height instead of snapping. Returns the height to glide from (0: no glide), read before the note changes.
  function glideFrom(note) {
    const rec = live.get(note.id);
    if (!rec) return 0;
    const shape = shapeOf(note);
    const was = rec.shape;
    rec.shape = shape;
    if (was && was !== shape && (note.state === "min" || was.startsWith("min"))) easeRoom = true; // (hidden, or back again)
    if (!was || was === shape || note.state === "min" || matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
    return rec.card.offsetHeight;
  }

  function stopGlide(rec) {
    for (const k of ["glide", "folding"]) if (rec[k]) rec[k] = rec[k].cancel() || null;
    rec.card.classList.remove("folding");
  }
  function glide(rec, from) {
    const { card } = rec;
    stopGlide(rec);
    rec.rest = calmHigh(card);
    // (its suggestions open or close at the same time: it goes to where it ends up with them, or they'd jump in at the end)
    const row = !card.classList.contains("sized") && card.querySelector(".more-row");
    const to = (rec.goal = row ? Math.min(rec.rest + (card.classList.contains("focus") ? row.offsetHeight : 0), parseFloat(getComputedStyle(card).maxHeight) || Infinity) : card.offsetHeight);
    if (Math.abs(to - from) <= 2) return;
    // closing to its title: the note closes over what's in it (it's as high as its title when that's gone)
    const folds = to < from && card.matches(".folded, .tight");
    rec.glide = card.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 240, easing: "cubic-bezier(.22,.8,.24,1)", fill: folds ? "forwards" : "none" });
    const body = card.querySelector(".body");
    if (body) body.animate({ scrollbarWidth: ["none", "none"] }, 240); // (what doesn't fit yet will in a moment: no scrollbar for that)
    if (!folds) return;
    card.classList.add("folding");
    if (body && !body.scrollTop) body.scrollTop = rec.bodyScroll || 0;
    rec.folding = rec.glide;
    rec.folding.onfinish = () => stopGlide(rec);
  }

  // A note there's no room for near the top of the chat shows only its title (see crowd).
  const TITLE = 45; // how high that is
  const PEEK = 34; // how much of one shows in a stack of them: all of its words
  const moreHigh = (rec) => mores.get(rec.card) || 0;
  // how high it is without them, once it's done growing
  const restHigh = (rec) => (rec.tight || rec.short ? rec.full : rec.glide ? rec.rest : heightOf(rec.card) - moreHigh(rec));
  // Only its title (tight), or only its share of the room (short: how high that is), or whole again
  function setCut(rec, tight, short, from) {
    const { card } = rec;
    if (!rec.tight) rec.bodyScroll = card.querySelector(".body").scrollTop;
    stopGlide(rec);
    card.classList.remove("tight", "short");
    if (tight || short) {
      const open = calmHigh(card); // to know when there's room for it again
      if (open > 0) {
        rec.full = open;
        rec.foot = card.querySelector(".foot").offsetHeight;
      }
      rec.fullAt = card.style.width;
      card.classList.add(tight ? "tight" : "short");
      if (short) card.style.setProperty("--short", `${short}px`);
    }
    card.classList.toggle("goes-on", !!short && short < rec.full - rec.foot); // (there's more of its answer)
    if (rec.tight && !tight) keepPlace(card, rec.follow, rec.bodyScroll);
    rec.tight = tight;
    rec.short = short;
    rec.at = 0;
    if (from) glide(rec, from);
  }

  // What it looks like where it is now. (Big, it's open and of its own size, whatever it is beside its line.)
  function dress(note, card) {
    const isBig = note.id === big.id;
    const looks = { folded: note.state === "folded", expanded: !!note.expanded, free: note.mode === "free", pinned: note.mode === "pin", sized: !!note.h && note.state === "open" };
    for (const k in looks) card.classList.toggle(k, looks[k] && !isBig);
    card.classList.toggle("focus", note.id === focusedId);
    const head = card.querySelector(".head");
    if (!head) return;
    head.title = isBig ? "" : "Drag to move · click the title to fold · double-click to put it back";
    head.querySelector('[data-act="expand"]').outerHTML = bigButton(note);
  }
  const bigButton = (note) => {
    const [says, icon] = note.id === big.id ? ["Back to small (Esc)", ICON.shrink] : note.expanded ? ["Back to small", ICON.shrink] : ["Make it bigger", ICON.expand];
    return `<button class="hb" data-act="expand" title="${says}" aria-label="${says}">${icon}</button>`;
  };

  function renderNote(note, streamingOnly) {
    if (!store.notes.includes(note)) return; // deleted (an answer may still be arriving)
    if (note.id === big.id && note.state === "min") big.close(); // (hidden from the keyboard)
    const h0 = streamingOnly ? 0 : glideFrom(note);
    const rec = recFor(note);
    rec.shape ??= shapeOf(note);
    const { card } = rec;
    card.style.setProperty("--accent", colorOf(note));
    const level = shownLevel(note);
    card.classList.toggle("tinted", !!level); // a sorted note is tinted in its level's colour, like a sticky note
    card.dataset.level = level || "";
    rec.pin.style.setProperty("--accent", colorOf(note)); // (a hidden note shows as a ring, a variable keeps that possible)
    dress(note, card);
    card.classList.toggle("busy", !!note.busy);
    const turnsEl = card.querySelector(".turns");
    if (streamingOnly && turnsEl) {
      // an answer arriving word by word: redraw only its own text, at most once a frame
      if (rec.streamFrame) return;
      rec.streamFrame = requestAnimationFrame(() => {
        rec.streamFrame = 0;
        if (!card.isConnected || live.get(note.id) !== rec) return;
        const body = card.querySelector(".body");
        const lastA = turnsEl.lastElementChild;
        if (!body || !lastA || !lastA.classList.contains("a")) return;
        const from = card.offsetHeight;
        const high = turnsEl.offsetHeight;
        const lt = note.turns[note.turns.length - 1];
        const t = asShown(lt, true);
        const text = t && renderMd(t, true); // ("" while there's only a mark: "1." or "-")
        if (text) window.MarginMd.show(lastA, text);
        else if (!lastA.querySelector(".skel")) lastA.innerHTML = meanwhile.html(lt);
        if (turnsEl.offsetHeight !== high) {
          // another line: the note grows to show it, and the ones above it stay where they are
          stopGlide(rec);
          if (rec.follow) keepPlace(card, true);
          if (from && !calm.matches) glide(rec, from);
        }
        rec.at = 0;
        barSoon();
      });
      return;
    }
    if (rec.streamFrame) rec.streamFrame = (cancelAnimationFrame(rec.streamFrame), 0);
    const oldInput = card.querySelector(".foot input");
    const oldBody = card.querySelector(".body");
    if (oldBody) rec.bodyScroll = oldBody.scrollTop;
    const last = note.turns[note.turns.length - 1];
    const link = sideChatUrl(note);
    const title = `Asked: ${note.turns[0].q}`;
    // An answer that just finished: what comes with it opens up smoothly.
    const justDone = rec.wasBusy && !note.busy;
    rec.wasBusy = !!note.busy;
    const fresh = justDone ? " fresh" : "";
    // Under the answer, with Study mode's colours on: how well you get it. While an answer is still
    // arriving the same room is kept empty, so nothing jumps when it finishes.
    const outside = note.outside != null && last.a ? `<div class="hint outside">Answered outside your Project${note.outside ? ` “${esc(note.outside)}”` : ""}, so it can't use the Project's files: claude.ai didn't let Margin start a chat there. Margin tries again next time.</div>` : "";
    const after = note.busy ? (study.colors ? `<div class="ghost" aria-hidden="true"></div>` : "") : last.a ? `${outside}${study.colors ? levelRowHtml(note, fresh) : ""}` : "";
    // One-click follow-ups sit under the follow-up field and open up only on the note you're
    // working with (the one you clicked or just asked), so a page of notes stays calm and
    // nothing above them moves when they appear.
    const toSession = inCode() ? `<button class="to-session" data-act="main" title="Put this line and your question into the session's chat box, so Claude Code can act on it">${ICON.send}${SEND_LABEL}</button>` : "";
    const checked = revisingNote(note) && lastTurn(note).kind === "check"; // Revise: this one's marked, on to the next
    const asks = note.error || !last.a ? "" : [
      checked ? `<button class="quiz next" data-act="rev-next" title="On to the next note to revise">${revising.i + 1 < revising.ids.length ? `Next (${revising.i + 2} of ${revising.ids.length}) →` : "Finish revising"}</button>` : "",
      worthTest(note) && !awaitingAnswer(note) && !checked ? `<button class="quiz" data-act="quiz" title="Check yourself: one question about this part, and Margin marks your answer">${ICON.tick}Test me</button>` : "",
      awaitingAnswer(note) ? "" : MORE.map((m) => `<button data-more="${esc(m)}" title="${esc(m)}">${esc(m).replace(" detail", '<span class="roomy"> detail</span>')}</button>`).join(""),
      toSession,
    ].join("");
    const tail = [
      metaHtml(note) ? `<span class="meta">${metaHtml(note)}</span>` : "",
      link ? `<a class="icon" data-act="open-chat" href="${esc(link)}" target="_blank" rel="noopener" title="Open this note's chat on ${site.label}" aria-label="Open this note's chat">${ICON.open}</a>` : "",
      last.a ? `<button class="icon" data-act="copy" title="Copy this note" aria-label="Copy this note">${ICON.copy}</button>` : "",
    ].join("");
    const more = !note.busy && !note.error && (asks || tail) ? `<div class="more${fresh}"><div class="more-in"><div class="more-row">${asks}<span class="tail">${tail}</span></div></div></div>` : "";
    const answers = lastTurn(note).kind === "quiz" && !note.error && (note.busy || awaitingAnswer(note)); // (what you type is your answer to the test question)
    card.classList.remove("tight", "short"); // (put back below, once measured)
    const input = redraw(card, `
      <div class="head"${note.id === big.id ? "" : ` title="Drag to move · click the title to fold · double-click to put it back"`}>
        <button class="dot${level ? "" : " plain"}${level === "got" ? " got" : ""}" data-act="color" title="${level ? `${esc(levels[level].name)}: click to change` : "How well do you get this?"}" aria-label="How well you understand this note"></button>
        <div class="title" data-act="fold"${dir(noteTitle(note))}>${note.busy ? swirl() : ""}<b>${esc(noteTitle(note))}</b>${study.on && note.importance === "key" ? `<span class="star" title="Key idea: other parts build on it" aria-label="Key idea">★</span>` : ""}</div>
        <div class="hbs">
        ${note.mode !== "dock" ? `<button class="hb" data-act="dock" title="Back beside its line" aria-label="Back beside its line">${ICON.dock}</button>` : ""}
        ${bigButton(note)}
        <button class="hb${note.mode === "pin" ? " on" : ""}" data-act="pin" title="${note.mode === "pin" ? "Unpin (it goes back to scrolling with the answer)" : "Pin to the screen: it stays put while you scroll"}" aria-label="${note.mode === "pin" ? "Unpin" : "Pin"}" aria-pressed="${note.mode === "pin"}">${ICON.pin}</button>
        <button class="hb" data-act="min" title="Hide (it stays in your notes list, bottom right)" aria-label="Hide">${ICON.min}</button>
        <button class="hb" data-act="del" title="Delete this note" aria-label="Delete">${ICON.close}</button>
        </div>
      </div>
      <div class="body">
        <div class="quote" data-act="goto" title="Scroll to this line"${dir(note.quote)}>${quoteHtml(note.quote)}</div>
        <div class="turns">${turnsHtml(note)}</div>
        ${note.error ? `<div class="err" role="alert"><span class="err-msg">${esc(stranded.has(note.id) ? "You're offline. Margin asks as soon as you're back." : window.MarginMd.problem(note.error))}</span><span class="err-acts"><button class="link strong" data-act="retry">Try again</button>${viaHelper(note) && !stranded.has(note.id) ? `<button class="link" data-act="peek">Show me the ${site.label} tab</button>` : ""}${note.same ? "" : `<button class="link" data-act="main">${inCode() ? SEND_LABEL : "Ask in main chat"}</button>`}</span></div>` : ""}
        ${after}
      </div>
      <div class="foot">
        <div class="queue">${queue.html(note)}</div>
        <div class="field"><input dir="auto" placeholder="${!answers ? "Follow up…" : !note.busy && mcOf(last.a) ? "Tap an answer, or type your own…" : "Your answer…"}" aria-label="${answers ? "Your answer" : "Follow-up question"}"/><button class="go" data-act="send" title="Ask (Enter)" aria-label="Ask">${ICON.up}</button></div>
      </div>
      ${more}
      <div class="grip" title="Drag to resize"></div>`);
    card.querySelector(".head").setAttribute("aria-label", title);
    if (input !== oldInput) {
      if (halfTyped.has(note.id)) (input.value = halfTyped.get(note.id)), halfTyped.delete(note.id);
      liveField(input);
    }
    bindLen(card.querySelector(".meta .len"), (v) => {
      note.len = v; // (the slider already shows the new length; the next answer uses it)
      saveSoon();
    });
    keepPlace(card, rec.follow && !rec.showEnd, rec.showEnd ? 1e6 : rec.bodyScroll);
    if (rec.showEnd) rec.showEnd = rec.follow = false;
    // (measured at rest: a note still gliding from the last change goes on from where it is)
    const now = h0 || (rec.glide && rec.glide.playState === "running" ? card.offsetHeight : 0);
    stopGlide(rec);
    applySize(note, rec);
    if (rec.tight || rec.short) setCut(rec, rec.tight, rec.short, now);
    else if (now) glide(rec, now);
    rec.at = 0;
    if (note.id === big.id) big.ready();
    schedule();
    barSoon();
  }

  // The note you're working with gets .focus (its suggestions show); kept in step from schedule().
  let markedId = null;
  function markFocus() {
    if (markedId === focusedId) return;
    const old = markedId && live.get(markedId);
    if (old) old.card.classList.remove("focus");
    markedId = focusedId;
    const now = focusedId && live.get(focusedId);
    if (now) now.card.classList.add("focus");
    for (const rec of [old, now]) if (rec) rec.at = 0;
  }

  function applySize(note, rec) {
    const sized = note.h && note.state === "open" && note.id !== big.id;
    setS(rec.card, "height", sized ? `${note.h}px` : "");
  }

  function front(rec) {
    rec.z = ++zTop;
    rec.card.style.zIndex = String(rec.z);
  }

  function setFocus(note) {
    if (focusedId === note.id) return;
    focusedId = note.id;
    barSoon();
    schedule();
  }

  // Only its title was showing, for want of room: it opens, right beside its line. (With its line
  // out of sight the note would be too: then it opens where it is.)
  function openTight(note, rec) {
    if (!rec.tight) return false;
    rec.openedAt = performance.now();
    if (rec.lineSeen) anchorOn(note);
    else {
      if (rec.card.matches(":hover")) stay = { id: note.id, dy: rec.dy };
      setFocus(note);
    }
    barSoon();
    schedule();
    return true;
  }

  function onCardClick(e, note, rec) {
    if (!note) return;
    const more = e.target.closest("[data-more]");
    if (more) return !note.busy && followUp(note, more.dataset.more);
    const actEl = e.target.closest("[data-act]");
    if (!actEl) return;
    const act = actEl.dataset.act;
    if (act === "fold" && (rec.justDragged || note.id === big.id)) return;
    switch (act) {
      case "fold":
        if (openTight(note, rec) || performance.now() - rec.openedAt < 500) return; // (the press that opened it doesn't fold it too)
        // The first click of a double-click re-renders the header, so the browser
        // never sends a dblclick: treat the second click on the title as one.
        if (e.detail === 2 && note.mode !== "dock") {
          note.state = note.state === "open" ? "folded" : "open"; // undo the first click
          return dock(note);
        }
        note.state = note.state === "open" ? "folded" : "open";
        break;
      case "color":
        return openPalette(note, actEl);
      case "level":
        return setLevel(note, actEl.dataset.lv);
      case "model":
        return openModelMenu(note, actEl);
      case "expand": {
        // Bigger: the note in the middle of the screen, in bigger type; the same button, Esc or a press beside it puts it back.
        // (Notes made bigger before this keep a "smaller" button that puts them back.)
        if (note.id === big.id) return big.press();
        if (!note.expanded) return openBig(note);
        note.expanded = !note.expanded;
        note.w = note.h = null; // a fresh size, not the one you dragged to
        if (note.state !== "open") note.state = "open";
        const r = rec.card.getBoundingClientRect();
        if (note.expanded && note.mode === "dock" && innerWidth - 16 - r.left < 540) {
          // no room in the margin: it opens up over the page, right-aligned, until you shrink it
          const w = Math.min(560, innerWidth - 32);
          toFree(note, { left: innerWidth - 16 - w, top: r.top });
          note.w = w;
          note.wasDocked = true;
        } else if (!note.expanded && note.wasDocked && note.mode === "free") {
          note.wasDocked = false;
          return dock(note);
        }
        break;
      }
      case "pin":
        if (note.mode === "pin") {
          const r = rec.card.getBoundingClientRect();
          const a = findAnchor(note);
          const ar = a && a.getBoundingClientRect();
          // its line is near: it stays where it is and scrolls with it; otherwise back next to its line
          if (!(ar && ar.bottom > -200 && ar.top < innerHeight + 200 && toFree(note, r))) dock(note);
        } else {
          const r = rec.card.getBoundingClientRect();
          note.mode = "pin";
          note.scr = { x: Math.round(r.left), y: Math.round(r.top) };
          if (!note.w) note.w = Math.round(r.width);
          toast("Pinned. It stays on screen while you scroll.", 2400, null, "pinned");
        }
        break;
      case "dock":
        return dock(note);
      case "min":
        note.state = "min";
        toast("Hidden. Find it in your notes list.", 2400, null, "hidden");
        break;
      case "del":
        return removeNote(note);
      case "goto": {
        const go = () => jump(note.id, { keepState: true });
        return note.id === big.id ? big.close({ then: () => (go(), layout()) }) : go();
      }
      case "send":
        return sendTyped(note);
      case "unqueue": {
        // one that waits, back in the field, before what's there
        const input = rec.card.querySelector(".foot input");
        fill(input, [queue.take(note, Number(actEl.dataset.i)), norm(input.value)].filter(Boolean).join(" "));
        showQueue(note);
        return typeIn(note);
      }
      case "imp": {
        const order = ["key", "useful", "detail"];
        note.importance = order[(order.indexOf(note.importance) + 1) % order.length];
        note.importanceSet = true; // yours now: a later answer doesn't change it back
        renderNote(note);
        barSoon();
        saveSoon();
        return;
      }
      case "rev-next":
        if (!revisingNote(note)) return;
        revising.i++;
        return reviseNext();
      case "pick":
        pickAnswer(note, actEl.dataset.pick);
        return typeIn(note);
      case "tlevel":
        pickTestLevel(note, Number(actEl.dataset.step));
        return typeIn(note);
      case "tskip":
        return skipTest(note);
      case "quiz":
        if (note.busy) return;
        followUp(note, "Test me", { kind: "quiz", ask: QUIZ_ASK(note) });
        return typeIn(note);
      case "copy": {
        copyNote({ ...note, turns: note.turns.map((t) => ({ q: t.q, a: asShown(t) })) }).then((ok) => {
          if (!ok) return toast("Couldn't copy.");
          actEl.innerHTML = ICON.done;
          actEl.classList.add("done");
          setTimeout(() => {
            actEl.innerHTML = ICON.copy;
            actEl.classList.remove("done");
          }, 1400);
        });
        return;
      }
      case "peek":
        window.MarginHelper.show(helperProject()).then((shown) => {
          if (!shown) actEl.textContent = `(the ${site.label} tab was closed; Try again opens a new one)`;
        });
        return;
      case "retry": {
        if (!note.busy) askAgain(note);
        return;
      }
      case "main":
        return askInMainChat(note.quote, note.turns[note.turns.length - 1].q);
      default:
        return;
    }
    renderNote(note);
    saveSoon();
  }

  // Put a note where it is on screen, but tied to its line so it scrolls with it.
  function toFree(note, r) {
    const a = findAnchor(note);
    if (!a) return false;
    const ar = a.getBoundingClientRect();
    const mr = colRect(a);
    note.mode = "free";
    note.off = { dx: Math.round(r.left - mr.left), dy: Math.round(r.top - ar.top) };
    if (!note.w) note.w = Math.round(r.width);
    return true;
  }

  function dock(note) {
    note.mode = "dock";
    note.w = note.h = null;
    note.expanded = false;
    if (note.state === "min") note.state = "open";
    renderNote(note);
    saveSoon();
  }

  function takeOff(note) {
    store.notes.splice(store.notes.indexOf(note), 1);
    easeRoom = true;
    destroyRec(note.id);
    contexts.delete(note.id);
    const running = inflight.get(note.id);
    if (running) running.abort(); // stop an answer that's still arriving
    if (focusedId === note.id) focusedId = null;
    note.busy = false;
  }
  function removeNote(note, opts = {}) {
    const idx = store.notes.indexOf(note);
    if (idx < 0) return;
    takeOff(note);
    if (viaHelper(note) && window.MarginHelper) window.MarginHelper.forget(note.id);
    store.trash = [{ ...note, deletedAt: Date.now(), at: idx }, ...(store.trash || []).filter((t) => t.id !== note.id)].slice(0, TRASH_MAX);
    if (note.session && convKey) chrome.runtime.sendMessage({ type: "session-unnote", key: storageKey(convKey), id: note.id }).catch(() => {}); // (out of its session too)
    saveSoon();
    schedule();
    barSoon();
    if (opts.quiet) return;
    const key = convKey;
    const home = store;
    toast("Moved to Recently deleted", 6000, {
      label: "Undo",
      run: () => {
        if ((convKey !== key && store !== home) || byId(note.id)) return; // you've moved on to another chat
        restoreNote(note.id);
      },
    });
  }
  // Several at once (picked in the notes list, or all that are green)
  function removeNotes(list) {
    // from the last to the first, so each remembers its own place; they come back the other way round
    const gone = [...list].sort((a, b) => store.notes.indexOf(b) - store.notes.indexOf(a));
    if (gone.length < 2) return gone.forEach((n) => removeNote(n));
    for (const n of gone) removeNote(n, { quiet: true });
    const key = convKey;
    const home = store;
    toast(`${gone.length} notes moved to Recently deleted`, 9000, {
      label: "Undo",
      run: () => {
        if (convKey !== key && store !== home) return; // you've moved on to another chat
        for (const n of gone.reverse()) restoreNote(n.id);
      },
    });
  }
  // Bring a note back from Recently deleted, where it was in the list.
  function restoreNote(id) {
    const i = (store.trash || []).findIndex((t) => t.id === id);
    if (i < 0 || byId(id)) return;
    const [{ deletedAt, at, ...note }] = store.trash.splice(i, 1);
    store.notes.splice(Math.min(Number.isInteger(at) ? at : store.notes.length, store.notes.length), 0, note);
    if (note.session && convKey) {
      // back into its own session (if it's still kept)
      const sid = note.session;
      chrome.runtime
        .sendMessage({ type: "session-note", sid, id: note.id, key: storageKey(convKey), site: site.name, fresh: false })
        .then((r) => r && r.ok, () => true)
        .then((ok) => !ok && note.session === sid && (delete note.session, saveSoon()));
    }
    easeRoom = true;
    renderNote(note);
    schedule();
    barSoon();
    saveSoon();
  }

  // ---------- colour palette ----------
  let palette = null;
  function closePalette() {
    if (palette) palette.remove();
    palette = null;
  }
  function openPalette(note, dotEl) {
    if (palette && palette.dataset.id === note.id && !palette.classList.contains("menu")) return closePalette();
    closePalette();
    palette = h("div", "palette levels");
    palette.dataset.id = note.id;
    const cur = levelOf(note);
    palette.innerHTML =
      `<div class="menu-h">How well do you get this?</div>` +
      LEVEL_IDS.map((id) => `<button class="mi${cur === id ? " on" : ""}" data-lv="${id}" style="--lv:${levels[id].color}"><em></em><b>${esc(levels[id].name)}</b><span>${esc(levels[id].hint)}</span><i>✓</i></button>`).join("") +
      (cur ? `<button class="mi clear" data-lv=""><em></em><b>Not sorted</b><span></span><i></i></button>` : "");
    palette.onclick = (e) => {
      const it = e.target.closest("[data-lv]");
      if (!it) return;
      closePalette();
      setLevel(note, it.dataset.lv || cur);
    };
    const r = dotEl.getBoundingClientRect();
    root.appendChild(palette);
    placePopover(palette, r, r.left - 10);
    palette._dot = dotEl;
    palette._top = r.top;
  }
  function placePopover(el, r, left) {
    const ph = el.offsetHeight;
    const up = r.bottom + 8 + ph > innerHeight - 8 && r.top - 8 - ph >= 8;
    el.classList.toggle("up", up);
    const top = up ? r.top - 8 - ph : Math.max(8, Math.min(r.bottom + 8, innerHeight - 8 - ph));
    Object.assign(el.style, { left: `${Math.round(Math.max(8, Math.min(left, innerWidth - el.offsetWidth - 8)))}px`, top: `${Math.round(top)}px` });
  }
  // Which model answers this note next: click the model's name under an answer.
  function openModelMenu(note, btn) {
    if (palette && palette.dataset.id === note.id && palette.classList.contains("menu")) return closePalette();
    closePalette();
    palette = h("div", "palette menu");
    palette.dataset.id = note.id;
    const cur = modelFor(note);
    palette.innerHTML =
      `<div class="menu-h">Next answers on this note</div>` +
      MODELS.map((m) => `<button class="mi${m.id === cur ? " on" : ""}" data-m="${m.id}"><b>${m.name}</b><span>${!m.id && modelName(note.model) ? `claude.ai picks · last ${esc(modelName(note.model))}` : m.hint}</span><i>✓</i></button>`).join("");
    palette.onclick = (e) => {
      const it = e.target.closest("[data-m]");
      if (!it) return;
      note.modelPick = it.dataset.m;
      closePalette();
      renderNote(note);
      saveSoon();
      typeIn(note);
    };
    const r = btn.getBoundingClientRect();
    root.appendChild(palette);
    // the model names line up with the name you clicked
    placePopover(palette, r, r.left - 10);
    palette._dot = btn;
    palette._top = r.top;
  }
  // the palette doesn't follow its note, so it goes away when the page scrolls
  // things that point at a spot on the page don't follow it when it scrolls: put them away
  hear(window,
    "scroll",
    () => {
      // (sites fire scroll events for tiny shifts too; only a real scroll closes the palette)
      if (palette && (!palette._dot.isConnected || Math.abs(palette._dot.getBoundingClientRect().top - palette._top) > 24)) closePalette();
      if (selChip.style.display !== "none") hideChip();
      if (hoverLine || pendingHit) dropHover();
    },
    { capture: true, passive: true }
  );
  hear(window,
    "pointerdown",
    (e) => {
      const path = e.composedPath();
      if (palette && !path.includes(palette)) closePalette();
      // Opened the question box by accident? Click anywhere else and it's gone,
      // unless you've started typing.
      if (composer && !path.includes(composer.card) && !norm(composer.card.querySelector("textarea").value)) {
        pressed = { el: e.target, till: performance.now() + 500 };
        closeComposer();
      }
    },
    true
  );

  // ---------- drag to move, drag the corner to resize ----------
  let drag = null;
  function onCardPointerDown(e, note, rec) {
    if (!note || note.id === big.id) return;
    front(rec);
    const focus = () => {
      if (!store.notes.includes(note) || (!e.target.closest("button") && openTight(note, rec))) return;
      if (!rec.tight && note.mode === "dock" && rec.card.matches(":hover")) stay = { id: note.id, dy: rec.dy };
      setFocus(note);
    };
    if (e.button !== 0) return focus();
    holdStill(focus);
    if (e.target.closest(".grip")) return startDrag(e, note, rec, "resize");
    if (e.target.closest(".head") && !e.target.closest("button")) startDrag(e, note, rec, "move");
  }
  function startDrag(e, note, rec, kind) {
    e.preventDefault(); // no text selection while dragging
    const card = rec.card;
    const r0 = card.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) {
        moved = true;
        if (held) held(); // (not a click: the others make room as you go)
        stay = null;
        drag = { note, rec, kind };
        card.classList.add(kind === "move" ? "dragging" : "resizing");
        setS(card, "width", `${Math.round(r0.width)}px`);
        dropHover();
      }
      if (kind === "move") {
        setS(card, "left", `${Math.round(Math.max(-r0.width + 60, Math.min(r0.left + dx, innerWidth - 60)))}px`);
        setS(card, "top", `${Math.round(Math.max(0, Math.min(r0.top + dy, innerHeight - 30)))}px`);
      } else {
        setS(card, "width", `${Math.round(Math.max(220, Math.min(r0.width + dx, innerWidth - r0.left - 8)))}px`);
        setS(card, "height", `${Math.round(Math.max(110, Math.min(r0.height + dy, innerHeight - r0.top - 8)))}px`);
        card.classList.add("sized");
      }
      schedule();
    };
    const up = () => {
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", up, true);
      removeEventListener("pointercancel", up, true);
      if (!moved) return;
      drag = null;
      // Measure before removing the drag classes: that can restart the card's
      // pop-in animation, whose scale would skew the saved position and size.
      const r = card.getBoundingClientRect();
      card.classList.remove("dragging", "resizing");
      rec.justDragged = true;
      setTimeout(() => (rec.justDragged = false), 0);
      if (kind === "move") {
        if (note.mode === "pin") note.scr = { x: Math.round(r.left), y: Math.round(r.top) };
        else if (!toFree(note, r)) {
          note.mode = "pin";
          note.scr = { x: Math.round(r.left), y: Math.round(r.top) };
        }
        if (!note.w) note.w = Math.round(r.width);
      } else {
        note.w = Math.round(r.width);
        note.h = Math.round(r.height);
        if (note.state !== "open") note.state = "open";
      }
      renderNote(note);
      saveSoon();
    };
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", up, true);
  }

  // the site's whole message box, with its model menu and Send
  let boxSeen = null; // (the last one found: the bar looks for it every second, and a long page takes a while to search)
  function messageBox() {
    let el = (boxSeen = site.composer());
    if (!el) return null;
    const w0 = el.getBoundingClientRect().width;
    // up to the box around it (not the page's full-width bottom strip)
    for (let i = 0, p = el.parentElement; i < 8 && p && p !== document.body; i++, p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (r.height > 320 || r.width > w0 + 160) break;
      el = p;
    }
    return (boxSeen = el);
  }

  // ---------- the notes bar ----------
  const bar =
    window.MarginBar &&
    window.MarginBar.create({
      mount: barMount,
      label: site.label,
      // the answer column, which ✎ shouldn't sit on after the window shrinks
      avoid: () => {
        const ms = site.assistantMessages();
        const m = ms[ms.length - 1];
        if (!m) return null;
        const r = m.getBoundingClientRect();
        return { left: r.left, right: r.right, top: 0, bottom: innerHeight };
      },
      box: () => ((el) => el && el.getBoundingClientRect())(messageBox()), // (✎ waits above it)
      models: site.name === "claude" ? MODELS : null,
      study,
      getPrefs: () => ({
        model: modelPref,
        length: defaultLen,
        study: study.on,
        toggleKey,
        hint: hotkey && hotkey !== "off" ? `Double-tap ${keyName(hotkey)} for your notes` : "",
      }),
      getLevels: () => LEVEL_IDS.map((id) => ({ id, ...levels[id] })),
      getTrash: () => (store.trash || []).map((n) => ({ id: n.id, title: noteTitle(n), quote: n.quote, deletedAt: n.deletedAt })),
      getNotes: () =>
        store.notes.map((n, i) => ({
          id: n.id,
          index: i + 1,
          color: colorOf(n),
          level: levelOf(n),
          asked: n.turns[0].q,
          askedAt: n.askedAt || 0,
          title: noteTitle(n),
          questions: n.turns.length,
          // what search looks through (read only when you search)
          get text() {
            return n.turns.map((t) => `${t.q}\n${t.a || ""}`).join("\n");
          },
          quote: n.quote,
          busy: !!n.busy,
          error: !!n.error,
          pinned: n.mode === "pin",
          hidden: n.state === "min",
          lost: lostIds.get(n.id) || "",
          focused: n.id === focusedId,
          due: study.quiz && isDue(n),
          key: n.importance === "key",
          moved: n.mode !== "dock", // dragged away from its line, or pinned
          topic: n.topic || "",
          stuck: isStuck(n),
        })),
      actions: {
        jump: (id) => jump(id),
        toggleHidden: (id) => {
          const n = byId(id);
          if (!n) return;
          n.state = n.state === "min" ? "open" : "min";
          if (n.state === "open") {
            focusedId = n.id;
            const rec = live.get(n.id);
            if (rec) front(rec);
          }
          renderNote(n);
          saveSoon();
        },
        remove: (id) => {
          const n = byId(id);
          if (n) removeNote(n);
        },
        removeMany: (ids) => removeNotes(ids.map(byId).filter(Boolean)),
        tidy: () => tidy(),
        foldAll: () => {
          for (const n of store.notes) if (n.state === "open") n.state = "folded";
          letGo();
          store.notes.forEach((n) => renderNote(n));
          saveSoon();
        },
        unfoldAll: () => {
          for (const n of store.notes) if (n.state === "folded") n.state = "open";
          letGo();
          store.notes.forEach((n) => renderNote(n));
          saveSoon();
          setTimeout(() => [...live.values()].some((rec) => rec.tight) && !composer && toast("There isn't room for all of them. Press a title to open it."), 500);
        },
        setAllHidden: (v) => {
          for (const n of store.notes) n.state = v ? "min" : n.state === "min" ? "folded" : n.state;
          store.notes.forEach((n) => renderNote(n));
          saveSoon();
        },
        exportMarkdown: () => exportMarkdown(),
        exportCards: () => exportCards(),
        cardsHelpDone: () => {
          // "Got it": after this, saving flashcards just says so (with a How? to see the steps again)
          toastSeen.cardsHelp = 1;
          chrome.storage.local.set({ toastSeen }).catch(() => {});
        },
        studySheet: () => {
          // a printable page of this chat's notes, key ideas first (src/sheet.html)
          if (!convKey || !store.notes.some((n) => n.turns.some((t) => t.a))) return toast("No notes with answers in this chat yet.");
          if (convKey === HERE) return toast(NOT_KEPT);
          save();
          chrome.runtime.sendMessage({ type: "open-sheet", key: storageKey(convKey) }).catch((e) => toast(isDeadContext(e) ? "Margin was updated. Reload this page first." : "Couldn't open the study sheet."));
        },
        shareFindings: () => {
          // this chat's notes as a short summary for others (src/share.html)
          if (!convKey || !store.notes.some((n) => n.turns.some((t) => t.a))) return toast("No notes with answers in this chat yet.");
          if (convKey === HERE) return toast(NOT_KEPT);
          save();
          chrome.runtime.sendMessage({ type: "open-share", key: storageKey(convKey) }).catch((e) => toast(isDeadContext(e) ? "Margin was updated. Reload this page first." : "Couldn't open Share."));
        },
        opened: () => {
          backfillTitles();
          sessionsChanged(); // (a session may have closed by itself since)
        },
        startSession: (name) => startSession(name),
        endSession: (was) => endSession(was),
        seeSession: (id) => openNotes(id),
        allNotes: () => chrome.runtime.sendMessage({ type: "open-notes", chat: convKey && convKey !== HERE ? storageKey(convKey) : undefined }).catch(cantReach), // (on this chat's folder)
        setLevel: (id, lv) => {
          const n = byId(id);
          if (n) setLevel(n, lv);
        },
        askFocus: () => sendToChat(),
        showCard: () => openCard(null),
        sendToChat: (topic) => sendToChat(topic),
        revise: () => startRevise(),
        stuckFile: (topic) => stuckFile(topic),
        settleFocus: () => settleFocus(),
        clearGot: () => clearGot(),
        restore: (id) => restoreNote(id),
        restoreAll: () => (store.trash || []).map((n) => n.id).forEach(restoreNote), // (the last one deleted first: each back in its place)
        emptyTrash: () => {
          store.trash = [];
          barSoon();
          saveSoon();
        },
        setOn: (on) => {
          setEnabled(on);
          onOffToast(on);
        },
        setPref: (k, v) => {
          // take effect right away here; storage tells every other tab and the settings page
          if (k === "model") modelPref = v || "";
          if (k === "length") defaultLen = v;
          if (k === "studyMode") {
            // (turned on for the first time, all its parts come with it)
            chrome.storage.local.get(["studyMode", "studyPick"]).then((r) => chrome.storage.local.set(STUDY.flip(r, v))).catch(cantReach);
            return;
          }
          const more = {};
          if (k === "toggleKey") {
            // one key can't do both: the notes shortcut takes the key this one had
            if (v !== "off" && v === hotkey) more.hotkey = hotkey = toggleKey === "off" ? "off" : toggleKey;
            toggleKey = v;
          }
          chrome.storage.local.set({ [k]: v, ...more }).catch(() => toast("Couldn't save that setting. Try again from Margin's toolbar button.", 4000));
        },
        savePos: (p) => chrome.storage.local.set({ barPos: p }).catch(() => {}),
        settings: () => chrome.runtime.sendMessage({ type: "margin-settings" }).catch(() => toast("Open Margin's settings from its toolbar button.")),
      },
    });
  if (bar) {
    chrome.storage.local.get("barPos").then((r) => r.barPos && bar.setPos(r.barPos)).catch(() => {});
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.barPos) bar.setPos(ch.barPos.newValue);
      if (ch.model || ch.length || ch.hotkey || ch.toggleKey || ch.studyMode || ch.studyPick) setTimeout(() => bar.refreshPrefs(), 0);
    });
  }
  let barTimer = 0;
  function barSoon() {
    if (!bar || barTimer) return;
    barTimer = setTimeout(() => {
      barTimer = 0;
      bar.update();
    }, 60);
  }

  function jump(id, { keepState } = {}) {
    const note = byId(id);
    if (!note) return;
    big.close({ quick: true });
    if (!keepState && note.state !== "open") note.state = "open";
    anchorOn(note);
    renderNote(note);
    saveSoon();
    const rec = live.get(note.id);
    if (rec) front(rec);
    seeking = null;
    const a = findAnchor(note, true);
    if (a) arrive(note, a);
    else if (unsure.has(note) || chat.whole() || !site.assistantMessages().length) stand(note);
    else return void seek(note);
    flashCard(note);
  }
  function flashCard(note) {
    const rec = live.get(note.id);
    if (!rec) return;
    rec.card.classList.remove("flash");
    void rec.card.offsetWidth;
    rec.card.classList.add("flash");
  }
  // The chat scrolls to the note's line
  function arrive(note, a) {
    setLost(note);
    const off = (a) => {
      const sc = scrollerOf(a);
      const vr = sc ? sc.getBoundingClientRect() : { top: 0, height: innerHeight };
      return { by: sc || window, top: boxOf(a, note.part).top - (Math.max(0, vr.top) + Math.min(innerHeight, vr.height) * 0.28) };
    };
    a.scrollIntoView({ block: "start", behavior: "instant" });
    const { by, top } = off(a);
    by.scrollBy({ top });
    flashLine(a, note.part, colorOf(note));
    // (today's pages draw what's around it only now, and that pushes it along)
    if (!chat.whole()) {
      const me = (seeking = {});
      const again = (n) =>
        frames(2).then(() => {
          const b = seeking === me && findAnchor(note, true);
          if (!b) return;
          const { by, top } = off(b);
          if (Math.abs(top) > (beside ? 4 : innerHeight * 0.2)) by.scrollBy({ top, behavior: "instant" });
          if (n) again(n - 1);
          else seeking = null;
        });
      again(5);
    }
    if (bar && bar.isOpen() && note.state === "open")
      requestAnimationFrame(() => {
        const rec = live.get(note.id);
        const cr = rec && rec.card.getBoundingClientRect();
        const tray = barMount.querySelector(".mb-tray");
        const tr = tray && tray.getBoundingClientRect();
        if (cr && tr && cr.right > tr.left && cr.bottom > tr.top) bar.close();
      });
  }
  // Its line isn't there (the answer changed since), or can't be told from others: the note is
  // pinned on screen, so it never just vanishes. Put notes back returns it to its line.
  const GONE_LINE = "Its line is gone. The note is pinned here.";
  function standAt(wide) {
    const w = Math.min(wide || 340, innerWidth - 32);
    const tray = barMount.querySelector(".mb-tray");
    const tr = bar && bar.isOpen() && tray ? tray.getBoundingClientRect() : null;
    const right = tr && tr.width ? tr.left - 16 : innerWidth - 24;
    return { x: Math.round(Math.max(16, right - w)), y: Math.round(Math.max(72, innerHeight * 0.14)) };
  }
  function stand(note) {
    if (note.mode === "pin" || !live.has(note.id)) return;
    note.mode = "pin";
    note.scr = standAt(note.w);
    renderNote(note);
    saveSoon();
    schedule();
    toast(unsure.has(note) ? "Which line? Several say the same." : GONE_LINE, 5000);
  }
  // Today's pages hold only what's near the screen. For a note whose line isn't there the chat is gone
  // through, a screen at a time, until it is: from where the page last showed it, or from here. Not on once
  // you scroll yourself.
  let seeking = null;
  const frames = (n) => new Promise((r) => requestAnimationFrame(() => (n > 1 ? frames(n - 1).then(r) : r())));
  async function seek(note) {
    const me = (seeking = {});
    const on = () => seeking === me && !retired && byId(note.id) === note;
    const box = scrollerOf(site.assistantMessages()[0]) || document.scrollingElement;
    const was = box.scrollTop;
    const to = (top) => box.scrollTo({ top, behavior: "instant" });
    // (the rows of a place are drawn a moment after you get there)
    const drawn = async () => {
      for (let n = 0; n < 40; n++) {
        await frames(2);
        site._at = -1e9; // (what's in the page now, not a moment ago)
        const seen = [...site.assistantMessages(), ...site.userMessages()].some((m) => {
          const r = m.getBoundingClientRect();
          return r.height && r.bottom > 0 && r.top < innerHeight;
        });
        if (seen || !on()) return;
      }
    };
    const slow = setTimeout(() => on() && toast("Looking for its line…", 2000), 1200);
    let el = null;
    while (on() && chat.saying(note.lineText, copyCame) === null) await sleep(60);
    const near = nearOf(note);
    const last = chat.shownAt(note.lineText, (asked) => !!near && !!near[3] && near[3] === print(asked));
    const from = last === null ? was : last - box.clientHeight * 0.28 - (/reverse/.test(getComputedStyle(box).flexDirection) ? box.scrollHeight - box.clientHeight : 0);
    for (const way of [-1, 1]) {
      if (el || !on() || unsure.has(note)) break;
      to(from);
      for (;;) {
        await drawn();
        if (!on() || (el = findAnchor(note, true)) || unsure.has(note)) break;
        const y = box.scrollTop;
        box.scrollBy({ top: way * box.clientHeight * 0.9, behavior: "instant" });
        if (Math.abs(box.scrollTop - y) > 1) continue;
        // the end of what's there: does more come?
        const ver = site._ver;
        for (const t = performance.now(); on() && site._ver === ver && performance.now() - t < (site.name === "gemini" ? 2500 : 500); ) await sleep(60), site.assistantMessages();
        if (site._ver === ver) break;
      }
    }
    clearTimeout(slow);
    if (!on()) return;
    seeking = null;
    if (el) {
      anchorOn(note);
      arrive(note, el);
    } else {
      to(was);
      if (!unsure.has(note)) sought.add(note.id);
      stand(note);
    }
    layout();
    flashCard(note);
    if (revising && !noteFieldFocused()) typeIn(note);
  }
  let flashEl = null;
  function flashLine(el, part, color) {
    if (!flashEl) {
      flashEl = h("div", "line-flash");
      clip.appendChild(flashEl);
    }
    flashEl.style.setProperty("--accent", color);
    flashEl.classList.remove("on");
    flashEl._el = el;
    flashEl._part = part;
    void flashEl.offsetWidth;
    flashEl.classList.add("on");
    clearTimeout(flashEl._t);
    flashEl._t = setTimeout(() => {
      flashEl.classList.remove("on");
      flashEl._el = null;
    }, 1200);
    schedule();
  }

  // Tidy up: every note goes back next to its line, folded, except the newest.
  function tidy() {
    if (!store.notes.length) return;
    const key = convKey;
    const before = store.notes.map((n) => ({ id: n.id, mode: n.mode, off: n.off, scr: n.scr, w: n.w, h: n.h, expanded: n.expanded, state: n.state }));
    const newest = store.notes.reduce((a, b) => ((b.createdAt || 0) >= (a.createdAt || 0) ? b : a));
    for (const n of store.notes) {
      n.mode = "dock";
      n.w = n.h = null;
      n.expanded = false;
      if (n.state !== "min") n.state = n === newest ? "open" : "folded";
    }
    store.notes.forEach((n) => renderNote(n));
    saveSoon();
    toast("Notes are back beside their lines", 6000, {
      label: "Undo",
      run: () => {
        if (convKey !== key) return;
        for (const { id, ...was } of before) if (byId(id)) Object.assign(byId(id), was);
        store.notes.forEach((n) => renderNote(n));
        saveSoon();
      },
    });
  }

  // Notes from before titles (v0.16 and older) get one when you open your notes list: one small
  // request for all of them in this chat, on claude.ai only (ChatGPT and Gemini would need a
  // whole background tab; there a note gets its title with its next follow-up).
  const backfilled = new Set();
  async function backfillTitles() {
    const key = convKey;
    if (!key || backfilled.has(key) || site.name !== "claude" || !API || viaHelper({})) return;
    const todo = store.notes.filter((n) => !n.title && !n.busy && n.turns.some((t) => t.a));
    if (!todo.length) return;
    backfilled.add(key);
    const prompt = [
      "Give each of these study notes a title: 2 to 6 words, like a heading in tidy study notes. Name the specific thing it explains, so it makes sense on its own later. Plain words, no math markup, not the student's wording or typos.",
      "Reply with exactly one line per note, in order, like \"1. How to calculate variance\". Nothing else.",
      "",
      ...todo.map((n, i) => `${i + 1}. On: "${clip1(n.quote, 160)}"\n   Asked: ${n.turns.map((t) => clip1(t.q, 120)).join(" / ")}\n   Answer: ${clip1(n.turns.map((t) => t.a).filter(Boolean).join(" "), 320)}`),
    ].join("\n");
    try {
      const res = await apiSend({ convId: await ensureSideConversation(), prompt, parentUuid: null }, {});
      if (convKey !== key) return;
      let got = 0;
      for (const line of String((res && res.text) || "").split("\n")) {
        const m = line.match(/^\s*\**\s*(\d+)[.)]\**\s+(.+?)\s*$/);
        const n = m && todo[Number(m[1]) - 1];
        const t = m && splitTitle(`x\nNote title: ${m[2]}`).title;
        if (n && t && !n.title && byId(n.id)) {
          n.title = t;
          renderNote(n);
          got++;
        }
      }
      if (got) {
        barSoon();
        saveSoon();
      }
    } catch {
      /* no titles this time: the typed questions stay */
    }
  }

  // "Ask about these" on your Focus (red) notes: one tidy message for the main chat that goes
  // through them in reading order, instead of working on each note on its own. It lands in the
  // chat box for you to check and send; the notes remember they were asked about.
  const clip1 = (t, n) => {
    t = String(t || "").replace(/\s+/g, " ").trim();
    return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S{0,40}$/, "")}…` : t;
  };
  // Where you got stuck (Margin reads it from what you did; colours not needed): red, or you said you
  // didn't get it, kept asking, or got a Test me wrong. Notes you've ticked off as Got it are done.
  const isStuck = (n) => !!STUDY && levelOf(n) !== "got" && n.turns.some((t) => t.a) && STUDY.struggle(n).stuck;
  const stuckNotes = (topic) => store.notes.filter((n) => isStuck(n) && (!topic || String(n.topic || "").toLowerCase() === String(topic).toLowerCase()));
  // The test answers you got wrong on a note: what you picked, and what was right
  function missed(n) {
    const out = [];
    n.turns.forEach((t, i) => {
      if (t.kind !== "check" || t.ok !== false) return;
      const q = n.turns[i - 1];
      const mc = q && q.kind === "quiz" && mcOf(q.a);
      const right = mc && mc.opts.find((o) => o.k === mc.key);
      const mine = mc && mc.opts.find((o) => o.k === t.pick);
      if (mc && right) out.push(`asked "${clip1(mc.stem, 140)}", I picked "${clip1(mine ? mine.text : t.q, 80)}" but it's "${clip1(right.text, 80)}"`);
      else out.push(`I answered "${clip1(t.q, 100)}" and was told: ${clip1(t.a, 140)}`);
    });
    return out.slice(-2);
  }
  // Send to chat: what you got stuck on, as one ready prompt in the main chat box. The main chat is
  // good at planning and teaching; Margin hands it what you highlighted and where you struggled.
  function sendPrompt(notes, topic) {
    const one = notes.length === 1;
    const out = [
      `Here's what I got stuck on${topic ? ` in ${topic}` : ""}, from the parts of your answers I highlighted. ${one ? "Help me get it properly." : "Plan my revision around it."}`,
      one
        ? "Explain it simply, building on what I was already told rather than repeating it, fix any misunderstanding you can spot in my questions, and show how it connects to the rest."
        : "Start with whatever the others build on. For each one: explain it simply, building on what I was already told rather than repeating it, fix any misunderstanding you can spot in my questions, and show how it connects to the rest.",
      `Finish with one quick question ${one ? "" : "per point "}so I can check I've really got it.`,
      "",
    ];
    notes.forEach((n, i) => {
      const asks = n.turns.filter((t) => t.kind !== "quiz" && t.kind !== "check" && !t.local).map((t) => clip1(t.q, 160)).filter(Boolean);
      const said = n.turns.filter((t) => t.a && t.kind !== "quiz" && t.kind !== "check");
      const last = said[said.length - 1];
      const why = STUDY ? firstPerson(STUDY.struggle(n).why) : "";
      out.push(
        `${i + 1}. ${noteTitle(n)}${!topic && n.topic ? ` (${clip1(n.topic, 40)})` : ""}`,
        `   On: "${clip1(n.quote, 220)}"`,
        ...(asks.length ? [`   I asked: ${asks.join(" / ")}`] : []),
        ...(why ? [`   Why it's hard for me: ${why}`] : []),
        ...missed(n).map((m) => `   On a test question: ${m}`),
        ...(n.askedAt ? ["   We went over this before and it still isn't clear."] : []),
        ...(last ? [`   What I was told: ${clip1(last.a, 260)}`] : []),
        ""
      );
    });
    return out.join("\n").trim();
  }
  function sendToChat(topic) {
    const list = stuckNotes(topic);
    if (!list.length) return toast(topic ? `Nothing stuck on ${topic}.` : "Nothing you got stuck on yet.");
    if (!putInComposer(sendPrompt(list, topic))) return;
    const now = Date.now();
    list.forEach((n) => (n.askedAt = now));
    if (bar) bar.close();
    barSoon();
    saveSoon();
    if (!inCode()) toast(`${list.length === 1 ? "What you got stuck on is" : `The ${list.length} things you got stuck on are`} in the chat box. Check it, then send.`, 5000);
  }
  // The same, as a file: every stuck note in full (the line, your questions, what you were told so
  // far), ending in a ready-made prompt. Drop it into this chat or any AI to get it all answered.
  function stuckFile(topic) {
    const list = stuckNotes(topic);
    if (!list.length) return toast("Nothing you got stuck on yet."), 0;
    const md = [
      `# What I'm stuck on · ${site.title()}`,
      "",
      `_${list.length} part${list.length === 1 ? "" : "s"} I got stuck on${topic ? ` in ${topic}` : ""}, from Margin · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}_`,
      "",
    ];
    list.forEach((n, i) => {
      const why = STUDY ? firstPerson(STUDY.struggle(n).why) : "";
      md.push(`## ${i + 1}. ${noteTitle(n)}`, "", `> ${String(n.quote || "").replace(/\n/g, "\n> ")}`, "", ...(why ? [`_Why it's hard for me: ${why}._`, ""] : []));
      n.turns.forEach((t) => md.push(`**I asked:** ${t.q}`, "", t.a ? `**I was told:** ${signed(t.a)}` : "_(no answer yet)_", ""));
    });
    md.push(
      "---",
      "",
      "## Please help me with these",
      "",
      `I'm studying and the ${list.length === 1 ? "part above is" : `${list.length} parts above are`} where I'm stuck. Go through ${list.length === 1 ? "it" : "them one at a time, in order"}:`,
      "",
      "- Explain each one simply and clearly, building on what I was already told rather than repeating it.",
      "- Point out any misunderstanding you can spot in my questions.",
      "- Show how each connects to the rest of the problem" + (list.length > 1 ? ", and how they connect to each other." : "."),
      "- Finish with one short question per point so I can check I've really got it.",
      ""
    );
    download(md.join("\n"), `What I'm stuck on ${new Date().toISOString().slice(0, 10)}.md`);
    return list.length;
  }
  function download(text, name) {
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  // After the main chat has explained them: tick them all off at once.
  function settleFocus() {
    const list = store.notes.filter((n) => levelOf(n) === "focus" && n.askedAt);
    for (const n of list) setLevel(n, "got", { quiet: true });
    for (const n of list) if (n.state === "open") n.state = "folded";
    store.notes.forEach((n) => renderNote(n));
    if (list.length) toast(`${list.length} note${list.length === 1 ? "" : "s"} ticked off.`, 4000, {
      label: "Undo",
      run: () => {
        for (const n of list) if (byId(n.id)) Object.assign(byId(n.id), { level: "focus", askedAt: Date.now() });
        store.notes.forEach((n) => renderNote(n));
        barSoon();
        saveSoon();
      },
    });
  }
  // Got-it notes you no longer need on the page: off to Recently deleted together.
  const clearGot = () => removeNotes(store.notes.filter((n) => levelOf(n) === "got"));

  // One note as Markdown: its title as a heading, the line it's about, then every question and answer.
  function noteMd(n, level) {
    const md = [`${"#".repeat(level)} ${noteTitle(n)}`, "", `> ${String(n.quote || "").replace(/\n/g, "\n> ")}`, ""];
    n.turns.forEach((t, i) => {
      if (i || n.title) md.push(`**${i ? "Then:" : "Q:"}** ${t.q}`, "");
      md.push(t.a ? signed(t.a) : "_(no answer yet)_", "");
    });
    return md;
  }
  // "Copy all" in the notes bar: every note in this chat as Markdown (the bar copies it).
  function exportMarkdown() {
    const md = [`# Margin notes · ${site.title()}`, "", `_${new Date().toLocaleString()} · ${location.href}_`, ""];
    for (const n of store.notes) md.push(...noteMd(n, 2));
    return md.join("\n");
  }
  // Every note from every chat (Claude, ChatGPT and Gemini), for the flashcards. Newest chats
  // first; this chat's notes as they are right now.
  async function allChats() {
    let all = {};
    try {
      all = await chrome.storage.local.get(null);
    } catch (e) {
      toast(isDeadContext(e) ? "Margin was updated. Reload this page to export." : "Couldn't read your notes. Try again.");
      return null;
    }
    const chats = [];
    for (const [k, v] of Object.entries(all)) {
      const m = k.match(/^margin:(claude|chatgpt|gemini):(.+)$/);
      if (!m || !v || !Array.isArray(v.notes) || !v.notes.length) continue;
      const here = m[1] === site.name && m[2] === convKey;
      chats.push({
        site: m[1],
        title: here ? site.title() : v.chatTitle || "Untitled chat",
        url: here ? location.href.split("#")[0] : v.url || "",
        updated: here ? Date.now() : v.updated || 0,
        notes: here ? store.notes : fromStore(v).notes,
      });
    }
    chats.sort((a, b) => b.updated - a.updated);
    return chats;
  }
  // "Flashcards": every note from every chat as a deck for Anki (File → Import), one card per
  // note: the front is what it's about, the back what you were told. Formulas stay formulas
  // (Anki's MathJax), and each card is tagged with its subject and how well you know it.
  // The file's header lines set everything Anki's import asks (cards, deck, tags), so it's
  // File → Import → Import: cards land in a "Margin" deck, one sub-deck per subject. Anki knows
  // a card again by its front, so importing a newer file updates the cards you have, nothing doubles.
  const cardHtml = (t) =>
    signed(t)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => `\\[${m}\\]`)
      .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, a, m) => `${a}\\(${m}\\)`)
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
      .replace(/\t/g, " ")
      .replace(/\r?\n/g, "<br>");
  const tagOf = (x) => String(x || "").trim().replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_-]/gu, "");
  async function exportCards() {
    const chats = await allChats();
    if (!chats) return 0;
    const rows = [];
    for (const c of chats)
      for (const n of c.notes) {
        const said = n.turns.filter((t) => t.a && t.kind !== "quiz" && t.kind !== "check");
        if (!said.length) continue;
        const code = codeIn(n.quote);
        const line = code == null ? `<i>${cardHtml(clip1(n.quote, 300))}</i>` : `<code style="white-space:pre-wrap">${esc(code.slice(0, 300)).replace(/\t/g, "  ").replace(/\r?\n/g, "<br>")}</code>`;
        const front = `<b>${cardHtml(noteTitle(n))}</b>${n.quote ? `<br><br>${line}` : ""}`;
        const back = said.map((t, i) => (i ? `<b>${cardHtml(t.q)}</b><br>` : "") + cardHtml(t.a)).join("<hr>");
        const tags = ["Margin", tagOf(n.subject), levelOf(n) ? tagOf(levels[n.level].name) : "", tagOf(c.title).slice(0, 40)].filter(Boolean).join(" ");
        const sub = String(n.subject || "").replace(/[\t\r\n]|::/g, " ").replace(/\s+/g, " ").trim();
        rows.push(`${front}\t${back}\t${tags}\t${sub ? `Margin::${sub}` : "Margin"}`);
      }
    if (!rows.length) return toast("No notes to make flashcards from yet."), 0;
    const head = ["#separator:tab", "#html:true", "#notetype:Basic", "#deck:Margin", "#tags column:3", "#deck column:4"];
    const file = new Blob([[...head, ...rows].join("\n")], { type: "text/plain;charset=utf-8" });
    const name = `Margin flashcards ${new Date().toISOString().slice(0, 10)}.txt`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    const count = rows.length;
    const info = { count, file: name };
    // the first times, the notes list shows what to do with the file, step by step (until you say Got it)
    if (!toastSeen.cardsHelp && bar) return { ...info, help: true };
    toast(`${count} flashcard${count === 1 ? "" : "s"} saved to Downloads. Open them in Anki: File → Import.`, 6000, bar && { label: "How?", run: () => bar.showCardsHelp(info) });
    return info;
  }

  // ---------- layout ----------
  // Docked notes line up in the right margin (wide windows) or open up a gap
  // right under their line (narrow windows), so they never cover the answer.
  // Notes you moved stay where you put them; pinned notes stay on screen.
  let raf = 0;
  function schedule() {
    markFocus();
    if (!raf) raf = requestAnimationFrame(layout);
  }
  // While the mouse button is down on a note, nothing moves: a button that slid away between
  // pressing and letting go would miss its click. The note gets the focus, and the others make
  // room, the moment you let go.
  let held = null; // call it to let go
  function holdStill(then) {
    if (held) held();
    const ends = ["pointerup", "pointercancel", "pointermove", "contextmenu", "scroll", "blur"];
    // (a move with no button down: the browser kept the release to itself, as it does for a scrollbar)
    const end = (e) => held && (e.type === "pointermove" ? !(e.buttons & 1) : e.type !== "blur" || e.target === window) && held();
    for (const t of ends) addEventListener(t, end, true);
    held = () => {
      held = null;
      for (const t of ends) removeEventListener(t, end, true);
      if (then) then();
      schedule();
    };
  }
  // And it stays there while the mouse is still on it, so a second click never lands on something
  // else: when it folds, or the suggestions of the note above it close, it moves once you leave it.
  let stay = null; // { id, dy: how far below the top of its line it is }
  // Inline mode makes room for notes with an empty block under the line. When you open or close one,
  // the text moves aside or closes up in one smooth move, and the line you pressed stays where it is:
  // it may be the first half of a double-click, and the second press has to land on it too.
  let easeRoom = false; // (the next layout does that; notes that come with the page have their room at once)
  let pressed = null; // { el, till: how long a second press may take }
  // What such a block adds to the page besides its own height: one more gap, or two margins that no longer overlap.
  const gapOf = (sp) => {
    const up = getComputedStyle(sp.parentElement);
    if (/flex|grid/.test(up.display)) return parseFloat(up.rowGap) || 0;
    const [a, b] = [sp.previousElementSibling, sp.nextElementSibling];
    return a && b ? Math.max(0, Math.min(parseFloat(getComputedStyle(a).marginBottom) || 0, parseFloat(getComputedStyle(b).marginTop) || 0)) : 0;
  };
  const spacers = new Map(); // anchor element -> spacer
  function spacerFor(el) {
    let sp = spacers.get(el);
    const where = el.matches("tr") ? el.closest("table") || el : el;
    if (!sp) {
      sp = document.createElement("div");
      sp.setAttribute("data-margin-spacer", "");
      sp.setAttribute("aria-hidden", "true");
      sp.style.cssText = "display:block;height:0;pointer-events:none;";
      spacers.set(el, sp);
    }
    if (where.matches("li")) {
      if (sp.parentElement !== where || sp !== where.lastElementChild) where.appendChild(sp);
    } else if (sp.previousElementSibling !== where) where.after(sp);
    return sp;
  }

  // What Margin draws on the page: the noted text, highlighted and underlined in
  // the note's colour, and wires from the line to its note. Wires stay in the
  // margins where they can, so they don't cross text.
  const R = (v) => Math.round(v * 10) / 10;
  const wash = (r, el) => {
    const out = el && el.matches(CODE_SEL) ? 0 : 8; // (a line of code stays inside its block)
    return { x: r.left - out, y: r.top - 3, w: r.width + 2 * out, h: r.height + 6 };
  };
  // A line with a note is marked the way Apple Books or Notes mark a passage: an airy
  // tint behind exactly the noted text (the words you drag-selected, or the whole line
  // on a double-click) that deepens softly towards a fine hairline at its foot, in
  // Claude orange (or the note's colour when colour-coding sorts it). One band per
  // visual line, rounded and padded a touch, so it hugs the words. How strong each part
  // is lives in the stylesheet (.mk), so the note you're on and the line under your
  // mouse can glow a little brighter, with a short fade.
  const MARK_ORANGE = { light: "#d97757", dark: "#f0a07e" };
  // on a dark page a deep colour reads muddy as a faint tint: lift it towards white
  const liftCache = new Map();
  function lift(hex) {
    let v = liftCache.get(hex);
    if (!v) {
      const n = parseInt(hex.slice(1), 16);
      const ch = (c) => Math.round(c + (255 - c) * 0.36).toString(16).padStart(2, "0");
      v = OK_COLOR.test(hex) ? `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}` : hex;
      liftCache.set(hex, v);
    }
    return v;
  }
  // one soft vertical gradient per colour, shared by every band in it
  const markGrad = (c) => `<linearGradient id="mk${c.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".42"/><stop offset=".72" stop-color="${c}" stop-opacity=".8"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const BAND_PAD = 2; // how much higher a band is than its words
  function textBands(el, range) {
    const code = el.matches(CODE_SEL);
    const box = code ? viewOf(el) : el.getBoundingClientRect();
    const bands = [];
    // the boxes of the text itself (an element's box can be far wider than its words:
    // a centred formula sits in a full-width block)
    const rects = [];
    if (code) for (const { left, right, top, bottom } of range.getClientRects()) rects.push(new DOMRect(Math.max(left, box.left), top, Math.max(0, Math.min(right, box.right) - Math.max(left, box.left)), bottom - top));
    const w = document.createTreeWalker(code ? document.createTextNode("") : el, NodeFilter.SHOW_TEXT);
    const sub = document.createRange();
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.data.trim() || !range.intersectsNode(n) || (n.parentElement && n.parentElement.closest(".katex-mathml"))) continue;
      sub.selectNodeContents(n);
      if (n === range.startContainer) sub.setStart(n, range.startOffset);
      if (n === range.endContainer) sub.setEnd(n, range.endOffset);
      for (const r of sub.getClientRects()) rects.push(r);
    }
    for (const r of rects) {
      // skip specks (a formula's hidden MathML) and boxes outside the line
      if (r.width < 2 || r.height < 4 || r.bottom <= box.top || r.top >= box.bottom || r.right <= box.left || r.left >= box.right) continue;
      const b = bands.find((x) => r.top < x.bottom - 2 && r.bottom > x.top + 2);
      if (b) Object.assign(b, { left: Math.min(b.left, r.left), right: Math.max(b.right, r.right), top: Math.min(b.top, r.top), bottom: Math.max(b.bottom, r.bottom) });
      else bands.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    // (a tall formula reaches a little into the row below it: its band ends where that one starts,
    // so its hairline doesn't run through the words there)
    bands.sort((a, b) => a.top - b.top);
    bands.forEach((b, i) => i && (bands[i - 1].bottom = Math.min(bands[i - 1].bottom, Math.max(bands[i - 1].top + 4, b.top - BAND_PAD))));
    return bands;
  }
  const markLeft = new WeakMap(); // where each line's mark starts, so a wire leaves from it
  let markEls = []; // { el, part }: what each mark drawn is on (in order), so hovering it can brighten it
  let markHover = null; // the noted line under the mouse
  const lit = ({ el, part }) => !!markHover && markHover.el === el && (!markHover.row || onRow(el, markHover.row, part));
  const markGrads = new Set(); // colours drawn this frame (each needs its gradient)
  function markFor(el, part, color, strong, dark) {
    markLeft.delete(el);
    if (color === UNSORTED) color = dark ? MARK_ORANGE.dark : MARK_ORANGE.light;
    else if (dark) color = lift(color);
    const cls = `mk${strong ? " on" : ""}${lit({ el, part }) ? " hv" : ""}`;
    markEls.push({ el, part });
    // a code block, table row or quote is a block: mark the block, not every row inside it
    if (!part && el.matches(ATOMIC_SEL) && !el.matches(".katex-display")) return markSvg(el.getBoundingClientRect(), color, cls);
    let range = part && partRange(el, part);
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(el);
    }
    let bands;
    try {
      bands = textBands(el, range);
    } catch {
      bands = [];
    }
    if (!bands.length && el.matches(CODE_SEL)) return `<g class="${cls}"></g>`; // (that line of the code is scrolled out of its box)
    if (!bands.length) return markSvg(el.getBoundingClientRect(), color, cls);
    markGrads.add(color);
    markLeft.set(el, Math.min(...bands.map((b) => b.left)) - 2);
    let out = `<g class="${cls}">`;
    for (const b of bands) {
      const x = b.left - 2, w = b.right - b.left + 4;
      const y = b.top - 0.5, hh = b.bottom - b.top + BAND_PAD;
      const rx = Math.min(4.5, hh / 4);
      out +=
        `<rect class="t" x="${R(x)}" y="${R(y)}" width="${R(w)}" height="${R(hh)}" rx="${R(rx)}" fill="url(#mk${color.slice(1)})"/>` +
        // a fine hairline along its foot, tucked inside the rounded ends
        `<rect class="u" x="${R(x + rx - 1)}" y="${R(y + hh - 1)}" width="${R(Math.max(0, w - 2 * rx + 2))}" height="1" rx=".5" fill="${color}"/>`;
    }
    return out + "</g>";
  }
  // a block (code, table row, quote): the same airy tint as a rounded box, with a hairline along its foot
  function markSvg(r, color, cls) {
    const { x, y, w, h: hh } = wash(r);
    const rad = Math.min(10, hh / 2);
    return (
      `<g class="${cls}"><rect class="b" x="${R(x)}" y="${R(y)}" width="${R(w)}" height="${R(hh)}" rx="${rad}" fill="${color}"/>` +
      `<rect class="u" x="${R(x + rad)}" y="${R(y + hh - 1)}" width="${R(Math.max(0, w - 2 * rad))}" height="1" rx=".5" fill="${color}"/></g>`
    );
  }
  // the mouse moved onto (or off) a noted line: brighten its mark, without redrawing anything
  function setMarkHover(hit) {
    if (hit === markHover || sameLine(hit, markHover)) return;
    markHover = hit;
    const gs = wires.querySelectorAll("g.mk");
    for (let i = 0; i < gs.length; i++) gs[i].classList.toggle("hv", !!markEls[i] && lit(markEls[i]));
  }
  const wire = (d, x1, y1, color, strong) => `<path class="w${strong ? " on" : ""}" d="${d}" stroke="${color}"/><circle cx="${R(x1)}" cy="${R(y1)}" r="2.5" fill="${color}"${strong ? "" : ' opacity=".6"'}/>`;
  // an S-curve sideways, from the edge of a line to a note beside it
  const curve = (x1, y1, x2, y2, color, strong) => {
    const far = Math.abs(x2 - x1);
    const dx = Math.min(far, Math.max(16, far / 2)) * (x2 >= x1 ? 1 : -1);
    return wire(`M${R(x1)},${R(y1)} C${R(x1 + dx)},${R(y1)} ${R(x2 - dx)},${R(y2)} ${R(x2)},${R(y2)}`, x1, y1, color, strong);
  };
  // straight down (or up) the margin, then across to the note, with a rounded corner
  const elbow = (x1, y1, x2, y2, color, strong, dot = true) => {
    const rr = Math.max(0, Math.min(8, Math.abs(y2 - y1) / 2, Math.abs(x2 - x1)));
    const sy = y2 >= y1 ? 1 : -1;
    const sx = x2 >= x1 ? 1 : -1;
    const d = x1 === x2 ? `M${R(x1)},${R(y1)} L${R(x2)},${R(y2)}` : `M${R(x1)},${R(y1)} L${R(x1)},${R(y2 - sy * rr)} Q${R(x1)},${R(y2)} ${R(x1 + sx * rr)},${R(y2)} L${R(x2)},${R(y2)}`;
    return dot ? wire(d, x1, y1, color, strong) : `<path class="w${strong ? " on" : ""}" d="${d}" stroke="${color}"/>`;
  };
  // Which docked note sits exactly beside its line (the others make room around
  // it): the one you just asked, clicked the line of, or picked in the notes list.
  // Clicking inside a note doesn't move it, so nothing jumps away from your mouse.
  let anchorId = null;
  let anchorNew = false; // (since the last layout)
  function anchorOn(note) {
    focusedId = anchorId = note.id;
    anchorNew = true;
    stay = null;
    along = { id: note.id, till: performance.now() + SETTLE };
  }
  // All of them at once (fold all, unfold all): none keeps its place beside its line while others make room for it.
  function letGo() {
    anchorId = null;
    stay = along = null;
  }
  const SHORT = 200; // about what a brief answer and its suggestions take: there's room for that from the start
  // In a narrow window a note sits under its line, and near the foot of the window that's out of
  // sight. From your question until its answer is there, the chat scrolls along just enough to show
  // it, as far as its line stays in view. Not once you scroll yourself.
  let along = null; // { id (null: the question box), till, busy, goal }
  const SETTLE = 700; // (its last words, and its suggestions)
  for (const t of ["wheel", "touchmove"]) addEventListener(t, () => (along = seeking = null), { capture: true, passive: true });
  hear(window, "pointerdown", (e) => e.target.clientWidth && e.offsetX >= e.target.clientWidth && e.target.scrollHeight > e.target.clientHeight && (along = seeking = null), true); // (the scrollbar)
  hear(window, "keydown", (e) => /^(Page|Arrow|Home|End| )/.test(e.key) && !(e.target.closest && e.target.closest("input, textarea, [contenteditable]")) && !host.contains(e.target) && (along = seeking = null), true);
  // how far down a note between `left` and `right` can be seen: not behind the site's message box, nor Margin's own bar
  function footOf(left, right, vpTop, vpBottom) {
    let foot = vpBottom - 12;
    for (const el of [boxSeen && boxSeen.isConnected ? boxSeen : messageBox(), barMount.querySelector(".mb-row")]) {
      const b = el && el.getBoundingClientRect();
      if (b && b.height && b.top > vpTop + 200 && b.right > left && b.left < right) foot = Math.min(foot, b.top - 10);
    }
    return foot;
  }
  function scrollAlong({ composer: asking, note, rec, r }, top, scroller, vpTop, vpBottom) {
    const now = performance.now();
    if (along.busy && !note.busy) along.till = now + SETTLE;
    along.busy = !!note.busy;
    if (!asking && !note.busy && now > along.till) return void (along = null);
    const h = heightOf(rec.card);
    const end = top + (note.state === "folded" ? h : Math.max(asking ? h : restHigh(rec) + rowHigh(rec), SHORT)); // (where it ends up, while it's still growing)
    if (end < vpBottom - 360) return; // (nowhere near it)
    const left = parseFloat(rec.card.style.left) || 0;
    const foot = footOf(left, left + (parseFloat(rec.card.style.width) || 0), vpTop, vpBottom);
    const d = Math.min(end - foot, r.top - vpTop - 64);
    const box = scroller || document.scrollingElement;
    const goal = Math.round(box.scrollTop + d);
    if (d < 2 || Math.abs(goal - along.goal) < 2) return;
    along.goal = goal;
    box.scrollTo({ top: goal, behavior: calm.matches ? "auto" : "smooth" });
  }
  let lastAnchor = null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // Margin was updated, turned off or removed: this copy can't talk to it any more, so it takes
  // everything of Margin's off the page and hears nothing from now on. After an update there's
  // nothing to do: the new copy is there already, or on its way, with your notes.
  let retired = false;
  function retire() {
    if (retired) return;
    retired = true;
    leaving.abort();
    inflight.forEach((c) => c.abort()); // (answers still on their way: the new copy sees to them)
    clearTimeout(otherTimer);
    lookout.stop();
    pageWatch.disconnect();
    ro.disconnect();
    clearInterval(routeTimer);
    try {
      if (bar) bar.destroy(); // its timers stop too
    } catch {}
    big.close({ quick: true });
    spacers.forEach((sp) => sp.remove());
    const st = document.getElementById("margin-page-style");
    if (st) st.remove();
    host.remove();
  }
  hear(document, NEW_COPY, () => alive() || retire());
  const alive = () => {
    try {
      return !!(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  };

  // ---------- one note, big ----------
  // In the middle of the screen over a soft shade, in bigger type, and everything in it still works
  // (follow-ups, Test me). What it does is in src/md.js; here, its place beside its line stays free
  // meanwhile (rec.stand: what layout goes by), so nothing has moved when it comes back.
  const big = window.MarginMd.bigNote({
    layer: root,
    still: () => calm.matches,
    over: () => !!palette,
    band: () => chatView,
    leave(id, stand) {
      const rec = live.get(id);
      const { card } = rec;
      if (rec.tight || rec.short) setCut(rec, false, 0, 0);
      stopGlide(rec);
      // (as high as it is when you're on it, with its suggestions)
      card.classList.add("focus");
      const row = card.querySelector(".more-row");
      const more = row && !card.classList.contains("sized") ? row.offsetHeight : 0;
      const high = Math.min(calmHigh(card) + more, parseFloat(getComputedStyle(card).maxHeight) || Infinity);
      stand.className = `${card.className} stand`;
      stand.style.height = `${high}px`;
      heights.set(stand, Math.round(high));
      mores.set(stand, more);
      if (row) askRows.set(stand, row.offsetHeight);
      rec.stand = Object.assign(Object.create(rec), { card: stand, glide: null, folding: null });
    },
    draw(id) {
      const note = byId(id);
      const rec = live.get(id);
      closePalette();
      if (!rec) return;
      if (note) dress(note, rec.card);
      if (id === big.id) return void (barSoon(), schedule());
      const { room, down } = rec.stand;
      Object.assign(rec, { stand: null, room, down, dy: null, at: 0 }); // (it's simply there: only the others glide, if they have to)
      if (stay && stay.id === id) stay = null;
      lastAnchor = "";
      if (!note) return;
      stopGlide(rec);
      applySize(note, rec);
      const high = Math.round(rec.card.offsetHeight);
      heights.set(rec.card, high);
      mores.set(rec.card, Math.max(0, high - calmHigh(rec.card)));
      layout();
    },
  });
  function openBig(note) {
    const rec = live.get(note.id);
    if (!rec) return;
    focusedId = note.id;
    big.open(note.id, rec.card);
  }
  // The right edge of everything in the chat: every answer's text and every message of yours.
  // Notes in the margin start right of all of it, so they never cover the chat, even where
  // something reaches further right than the answer they're on (Gemini puts your questions on
  // the right, and an answer's text can be narrower than the chat). Measured again only when
  // the window or the number of messages changes, or every 2 s (not on every change to the page,
  // which would cost a long chat a lot while an answer streams in; scrolling moves nothing sideways).
  let chatRightMemo = null;
  let chatRoom = 0; // how high a note can be (--room)
  let chatView = null; // the part of the window the chat's text is seen in, at the last layout
  let beside = true; // the notes stand beside the text, not under their lines (at the last layout)
  let sizeSeen = ""; // the room beside the chat, at the last layout
  let sizeTimer = 0;
  function chatRight(right) {
    const msgs = site.assistantMessages();
    const key = `${innerWidth}:${innerHeight}:${msgs.length}`;
    const now = performance.now();
    if (!chatRightMemo || chatRightMemo.key !== key || now - chatRightMemo.at > 2000) {
      let r = 0;
      try {
        for (const m of msgs.slice(-60)) r = Math.max(r, colOf(m).getBoundingClientRect().right);
        for (const u of site.userMessages().slice(-60)) {
          if (host.contains(u)) continue;
          const b = u.getBoundingClientRect();
          if (b.width && b.right < innerWidth - 4) r = Math.max(r, b.right);
        }
      } catch {}
      chatRightMemo = { key, r, at: now };
    }
    return Math.max(right, chatRightMemo.r);
  }
  // The chat changes its own shape too: its sidebar closes, a panel comes in beside it. Everything of
  // Margin moves along in that same frame. (Only heights change while an answer is written: pageWatch.)
  const shape = new Map(); // what the chat sits in -> where it was in the last layout
  const across = (el) => {
    const { left, right } = el.getBoundingClientRect();
    return { left, right };
  };
  const moved = (el, was, now = across(el)) => Math.abs(now.left - was.left) > 0.5 || Math.abs(now.right - was.right) > 0.5;
  const reshape = new ResizeObserver(() => {
    if (retired || held || ![...shape].some(([el, was]) => moved(el, was))) return; // (held: it's all put right when you let go)
    cancelAnimationFrame(raf);
    layout();
  });
  function keepShape(...els) {
    for (const el of shape.keys()) if (!els.includes(el)) reshape.unobserve(el), shape.delete(el);
    for (const el of els) {
      if (!el) continue;
      const [was, now] = [shape.get(el), across(el)];
      if (!was) reshape.observe(el);
      if (!was || moved(el, was, now)) chatRightMemo = hoverBandEl = null; // (what was measured before doesn't hold any more)
      shape.set(el, now);
    }
  }
  const HEAD_Y = 24; // the middle of a note's title, where the line from its text arrives
  const NOTE_MIN = 208; // how narrow a note gets where that's what it takes to stay beside its line
  const midOf = (r) => Math.min(r.height, 26) / 2; // the middle of a line's first row, from its top
  const startOf = (r) => midOf(r) - HEAD_Y; // where a note starts, from there: its title is level with its line, and what joins them runs straight
  // Near the top of a chat there may be no room above the note you're on for the ones before it, and
  // no way to scroll further up to them. The first of them then show only their title, until you
  // click them or their line. Fills in `tight`; returns how high up the notes may go.
  function crowd(before, y, tight, start) {
    const hs = before.map((it) => restHigh(it.rec));
    const all = hs.reduce((a, b) => a + b + 10, 0);
    if (y - all >= start + 120) return -Infinity; // plenty
    const first = firstOf(start);
    const mine = composer ? null : focusedId; // the one you're in stays as it is
    let over = first + all - y;
    before.forEach((it, i) => {
      if (over <= 0 || hs[i] <= TITLE || it.note.id === mine) return;
      over -= hs[i] - TITLE;
      tight.add(it.rec);
    });
    return first;
  }
  // up to where the chat's words begin (a long chat may have dropped its first messages: then up to near its top)
  function firstOf(start) {
    const words = [site.assistantMessages()[0], site.userMessages()[0]].filter(Boolean).map((m) => m.getBoundingClientRect().top);
    return Math.max(start + 8, Math.min(start + 120, ...words));
  }
  // More open notes than the chat is long, and you're not at one line in particular: they share the
  // room, so every one of them is open. First their follow-up fields wait until you press a note; then
  // each shows as much of its answer as its share allows, and the rest scrolls inside it. Only in a
  // chat too short even for that do the first ones show just their title (`tight`).
  // Returns how high each may be; null: not even their titles fit.
  const LEAST = 100; // a title and about two lines
  let shareWas = { key: "", each: 0 };
  function share(docked, room, tight) {
    const parts = new Map();
    const needs = ({ rec }) => restHigh(rec) - (rec.foot ?? 48); // (without its follow-up field)
    const give = docked.filter(({ rec, note }) => note.state === "open" && !note.busy && !note.error && note.id !== focusedId && !rec.card.classList.contains("sized") && needs({ rec }) > LEAST);
    let left = room + 10 - docked.reduce((sum, it) => sum + 10 + (give.includes(it) ? 0 : restHigh(it.rec)), 0);
    while (give.length && left < give.length * LEAST) {
      tight.add(give.shift().rec);
      left -= TITLE;
    }
    if (!give.length && left < 0) return tight.clear(), null;
    // the same for each, except the ones that need less
    let each = Infinity;
    const sorted = give.map(needs).sort((x, y) => x - y);
    sorted.some((h, i) => (h > left / (sorted.length - i) ? ((each = Math.floor(left / (sorted.length - i))), true) : ((left -= h), false)));
    // (while the chat gets longer line by line, they don't grow with every line)
    const key = `${give.map((it) => it.note.id)}|${focusedId}`;
    if (key === shareWas.key && each > shareWas.each && each < shareWas.each + 40) each = shareWas.each;
    shareWas = { key, each };
    for (const it of give) parts.set(it.rec, Math.min(each, needs(it)));
    return parts;
  }
  // Where the chat starts and ends on the screen now, as far as you can scroll to it.
  function endsOf(scroller, vp) {
    const el = scroller || document.scrollingElement || document.documentElement;
    if (scroller && /reverse/.test(getComputedStyle(scroller).flexDirection)) return { start: -Infinity, rest: Math.max(0, -el.scrollTop) };
    return { start: scroller ? vp.top - el.scrollTop : -scrollY, rest: Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop) };
  }
  // ---------- the site's own things over the chat ----------
  // Its header and the box you type in may lie over the chat, and the text runs under them. So do a line's mark and its
  // note (`bars`: what lies over the text, and over the place of the notes beside it). What the site opens (a dialog, a
  // menu, a panel that slides in) comes over all of Margin: its layer goes right under that, and back up after.
  let bars = { text: [], side: [] };
  let overNow = []; // what the site has open over the chat
  let chatEl = null; // what the chat scrolls in, or the part of the page it has for itself (a short one doesn't scroll yet)
  let scrolls = false; // does it?
  // That part goes as far as the next thing the site has beside it (code or a document it opened there), or the window's edge.
  function paneOf(first) {
    const all = [...site.assistantMessages(), ...site.userMessages()];
    let last = null;
    for (let p = first.parentElement; p && p !== document.body; p = p.parentElement) {
      const { right, width } = p.getBoundingClientRect();
      if (!width || !all.every((m) => p.contains(m))) continue;
      last = p;
      if (right >= document.documentElement.clientWidth - 1) return p;
      for (let el of document.elementsFromPoint(right + 6, innerHeight / 2)) {
        if (el === host) continue;
        if (el.contains(p)) break;
        while (el.parentElement && !el.parentElement.contains(p)) el = el.parentElement;
        const b = el.getBoundingClientRect();
        if (b.left >= right - 2 && b.height > innerHeight / 2) return p;
      }
    }
    return last;
  }
  function paneBox() {
    const b = chatEl.getBoundingClientRect();
    if (scrolls) return b;
    const right = b.right >= document.documentElement.clientWidth - 1 ? innerWidth : b.right;
    return { left: b.left, right, top: 0, bottom: innerHeight, width: right - b.left, height: innerHeight };
  }
  const lookout = LAYER.lookout(lookAround, () => schedule());
  let cardsSeen = 0; // how many notes there were
  function* lookAround(quick) {
    const first = site.assistantMessages()[0];
    const scroller = first && scrollerOf(first);
    scrolls = !!scroller;
    chatEl = scroller || (first ? paneOf(first) : null);
    besides = null;
    if (!chatEl) return barCorner({ right: innerWidth }), setOver([], []);
    const seen = paneBox();
    barCorner(seen);
    const view = { top: Math.max(0, seen.top), bottom: Math.min(innerHeight, seen.bottom) };
    const { top, bottom } = view;
    const col = colOf(first).getBoundingClientRect();
    const [left, right] = [Math.max(0, seen.left, col.left), Math.min(innerWidth, seen.right, col.right)];
    const box = messageBox();
    const at = [[(left + right) / 2, (top + bottom) / 2]];
    for (const el of [barMount.querySelector(".mb-row"), composer && composer.card, ...[...live.values()].map((r) => r.card)]) {
      if (!el || !el.offsetWidth) continue;
      const b = el.getBoundingClientRect();
      const [from, to] = [Math.max(top, b.top), Math.min(b.bottom, innerHeight)];
      if (to - from > 16) for (const y of to - from > 90 && !lookout.slow() ? [(from + to) / 2, from + 6, to - 6] : [(from + to) / 2]) at.push([(b.left + b.right) / 2, y]);
    }
    const sofar = new Set(overNow.filter(isThere));
    const over = yield* LAYER.covers(at, {
      ours: host,
      own(el) {
        if (el.contains(chatEl) || chatEl.contains(el)) return true;
        const b = el.getBoundingClientRect();
        const [w, h] = [Math.min(b.right, seen.right) - Math.max(b.left, seen.left), Math.min(b.bottom, bottom) - Math.max(b.top, top)];
        if (w < 24 || h < 24) return null; // (beside the chat)
        // (the site's own bars are the chat's frame: see below)
        if ((box && el.contains(box)) || (w > (seen.right - seen.left) * 0.6 && h < (bottom - top) * 0.45 && (b.top <= top + 2 || b.bottom >= bottom - 2))) return null;
        return false;
      },
    }, (_, list) => {
      // (right under it at once: the rest of the look may take a few frames)
      const n = sofar.size;
      for (const el of list) sofar.add(el);
      if (sofar.size > n) setOver([...sofar], seen);
    });
    setOver(over, seen);
    if (quick) return;
    // Its bars: beside the chat in the page, or in it but staying where they are as it scrolls (not what
    // stays in sight of an answer itself: the head of a long piece of code)
    const own = (el) => {
      if (el.contains(first)) return true;
      if (!chatEl.contains(el)) return false;
      const lies = LAYER.laidOver(el, first);
      return !lies || site.assistantMessages().some((m) => m.contains(lies));
    };
    const text = yield* LAYER.bars({ x: (left + right) / 2, w: right - left, ...view }, { ours: host, own }, box);
    const room = Math.min(innerWidth, seen.right) - right;
    const side = room > NOTE_MIN ? yield* LAYER.bars({ x: right + room / 2, w: room * 0.6, ...view }, { ours: host, own }) : [];
    const same = (a, b) => a.length === b.length && a.every((el, i) => el === b[i]);
    if (same(text, bars.text) && same(side, bars.side)) return;
    bars = { text, side };
    hoverBandEl = null;
    schedule();
  }
  const isThere = (el) => el.isConnected && el.getClientRects().length > 0;
  function setOver(over, seen) {
    overNow = over;
    const z = over.length ? LAYER.under(over, chatEl) : "";
    // (no room in between: Margin waits until it's closed, if it's a big one)
    const away = z === null && over.some((el) => {
      const b = el.getBoundingClientRect();
      return (Math.min(b.right, seen.right) - Math.max(b.left, seen.left)) * (Math.min(b.bottom, seen.bottom) - Math.max(b.top, seen.top)) > seen.width * seen.height * 0.4;
    });
    root.style.zIndex = z ?? "";
    root.classList.toggle("away", away);
    root.classList.toggle("under", over.length > 0);
  }
  // Has the site something beside the chat (code or a document it opened there)? Then Margin's own bar sits in
  // the chat's corner, not on that.
  let besides = null; // (null: not looked yet)
  function barCorner({ right }) {
    const gap = Math.round(innerWidth - right);
    if (gap < 24) besides = null;
    else if (besides === null) {
      const there = document.elementsFromPoint(innerWidth - gap / 2, innerHeight - 40).find((el) => el !== host);
      besides = !!there && !there.contains(chatEl);
    }
    if (bar) bar.setBeside(besides ? gap : 0);
  }
  // What can be seen of the chat's text now, from top to bottom
  const chatSeen = (vp, list = bars.text) => LAYER.between({ top: Math.max(0, vp.top), bottom: Math.min(innerHeight, vp.bottom) }, list);
  // You pressed something of the site's: does it open or close a panel? (With one open, any press may close it.)
  for (const t of ["pointerup", "click", "keyup"]) hear(window, t, (e) => e.target !== host && (overNow.length || LAYER.opens(e)) && lookout.pressed(), { capture: true, passive: true });
  function layout() {
    raf = 0;
    if (retired || held) return;
    if (!alive()) return retire();
    mount();
    chat.watch();
    root.classList.toggle("dark", site.isDark());
    LAYER.forget(); // the site may repaint its surfaces (theme, new layout)
    // the site re-rendered or dropped the line under the mouse (a virtualised list): no
    // highlight left floating where it was
    if ((hoverLine && !hoverLine.el.isConnected) || (pendingHit && !pendingHit.el.isConnected)) dropHover();
    updateBarChrome();
    if (overNow.length && !overNow.some(isThere)) setOver([]); // (closed: back up at once)
    const cards = live.size + !!composer;
    if (cards > cardsSeen && !lookout.slow()) lookout.settle(450); // (does anything lie over the new one? Once it's there)
    cardsSeen = cards;
    lookout.run();
    // nothing on the page to place: skip the rest (this runs on every change while a reply streams)
    if (!store.notes.length && !composer && !spacers.size && !(flashEl && flashEl._el)) {
      if (wires._svg) wires.innerHTML = wires._svg = "";
      markEls = [];
      return;
    }

    const firstMsg = site.assistantMessages()[0];
    const scroller = firstMsg && scrollerOf(firstMsg);
    // (it's long enough to scroll now, or the site drew it anew)
    if (firstMsg && (scroller ? scroller !== chatEl : !chatEl || !chatEl.isConnected || !chatEl.contains(firstMsg))) {
      chatEl = scroller || paneOf(firstMsg);
      lookout.anew();
    }
    scrolls = !!scroller;
    const vp = firstMsg && chatEl ? paneBox() : { top: 0, left: 0, right: innerWidth, bottom: innerHeight };
    keepShape((firstMsg && chatEl) || document.body, firstMsg && colOf(firstMsg));
    if (firstMsg && chatEl) barCorner(vp);
    // The marks go as far as you can see the text, and so do the notes under their lines; the ones beside the
    // text only end where something of the site lies over their own place.
    chatView = chatSeen(vp);
    const { top: vpTop, bottom: vpBottom } = beside ? chatSeen(vp, bars.side) : chatView;
    const cut = ({ top, bottom }) => `inset(${top}px 0 ${Math.max(0, innerHeight - bottom)}px 0)`;
    setS(clip, "clipPath", cut({ top: vpTop, bottom: vpBottom }));
    setS(wires, "clipPath", cut(chatView));
    const foot = Math.min(vpBottom - 12, innerHeight - 58); // (above Margin's own bar)
    // a note is never taller than what you can see of the chat: a long answer scrolls inside it
    const most = Math.max(260, Math.round(foot - vpTop - 8));
    if (most !== chatRoom) {
      root.style.setProperty("--room", `${(chatRoom = most)}px`);
      remeasure();
    }

    let svg = "";
    markEls = [];
    markGrads.clear();
    const dark = root.classList.contains("dark");
    const docked = [];
    const placed = [];
    const pins = [];
    // one line, one tint, however many notes are on it
    const marked = new Map(); // line -> its marks
    const mark = (el, part, color, strong) => {
      if (!marked.has(el)) marked.set(el, new Map());
      const key = color + JSON.stringify(part || "");
      marked.get(el).set(key, { part, color, strong: strong || !!(marked.get(el).get(key) || {}).strong });
    };
    store.notes.forEach((note, i) => {
      let rec = live.get(note.id);
      if (!rec) return;
      const pinText = String(i + 1);
      if (rec.pin.textContent !== pinText) rec.pin.textContent = pinText;
      if (rec.stand) rec = rec.stand; // (big, in the middle of the screen: its place stays free)
      // (turning Margin off never hides notes: it's a notebook. Off only stops the hover highlight and new questions.)
      const el = findAnchor(note);
      if (el) sought.delete(note.id);
      setLost(note, el || note.busy ? "" : whyLost(note));
      if (!el && note.mode !== "pin") {
        show(rec.card, false);
        show(rec.pin, false);
        return;
      }
      const it = { note, rec, el };
      if (el) {
        it.r = boxOf(el, note.part);
        it.mr = colRect(el);
        it.onScreen = it.r.bottom > chatView.top && it.r.top < chatView.bottom;
        rec.lineSeen = it.r.top >= chatView.top && it.r.top < Math.min(foot, chatView.bottom - 12);
        // the noted text gets a soft tint and an underline in the note's colour
        // (a little stronger for the note you're on)
        if (it.onScreen && note.state !== "min") mark(el, note.part, colorOf(note), note.id === focusedId);
      }
      if (note.state === "min") {
        show(rec.card, false);
        if (el) pins.push(it);
        else show(rec.pin, false);
      } else if (note.mode === "dock") {
        docked.push(it);
        if (!rec.at) seeRow(rec.card); // (just drawn: it may have others now)
      } else placed.push(it);
    });
    if (composer) {
      let el = boxLine(composer) ? composer.lineEl : null;
      const r = el && boxOf(el, composer.part);
      if (el && !composer.was && (r.bottom < vpTop || r.top > vpBottom)) el = null; // (you're back from another chat, but not at its line yet)
      const it = { composer: true, rec: { card: composer.card }, el, r, note: { color: composer.accent, state: "open" } };
      if (el) {
        it.mr = colRect(el);
        composer.was = { r, mr: it.mr, in: scroller, y: scroller ? scroller.scrollTop : scrollY };
        mark(el, composer.part, composer.accent, true);
      } else Object.assign(it, awayAt(composer, firstMsg ? colOf(firstMsg).getBoundingClientRect() : null, vpBottom));
      if (composer.gone && !composerTyped() && performance.now() - composer.gone > 1500) closeComposer(); // (an empty box doesn't wait long)
      else if (firstMsg || composer.was) docked.push(it);
      else show(composer.card, false); // (the chat you're back in is still coming in)
    }
    for (const [el, ms] of marked) for (const m of ms.values()) svg += markFor(el, m.part, m.color, m.strong, dark);
    docked.sort((a, b) => a.r.top - b.r.top);

    // Wide window: the margin to the right of the answers has room for notes.
    const ref = docked[0] || placed.find((p) => p.mr) || pins[0];
    const refRight = chatRight(ref ? ref.mr.right : firstMsg ? colOf(firstMsg).getBoundingClientRect().right : innerWidth / 2);
    // Beside its line is where a note belongs: in a smaller window it first gives up some of the space
    // around it, then gets slimmer, and only then goes under the line (as on websites, src/page.js).
    const side = Math.min(vp.right, innerWidth) - refRight;
    const bar = scroller ? scroller.offsetWidth - scroller.clientWidth : innerWidth - document.documentElement.clientWidth; // (the chat's own scrollbar stays free)
    const edge = Math.max(8, bar + 1, Math.min(16, side - 268));
    const gutterX = refRight + Math.max(20, Math.min(28, side - edge - 240));
    const gutterW = refRight + side - edge - gutterX;
    const wide = gutterW >= NOTE_MIN;
    if (wide !== beside) {
      beside = wide;
      if (bars.text.length || bars.side.length) return layout(); // (seen between other bars from now on)
    }
    // A question box that just opened: measured now, at the width it gets below, so it lands
    // in place in its first frame (in a narrow window, the gap under its line opens once, at
    // the right height, instead of growing a frame later when the ResizeObserver reports).
    const fresh = docked.find((it) => it.composer && !heights.has(it.rec.card));
    if (fresh) {
      const card = fresh.rec.card;
      card.classList.toggle("inline", !wide);
      setS(card, "width", `${Math.round(wide ? Math.min(380, gutterW) : Math.min(fresh.mr.width, 620) - 20)}px`);
      heights.set(card, Math.round(card.offsetHeight));
    }

    // Where a note goes depends on how high the others are, also the ones that aren't on the screen
    // (the browser only measures what it shows). Those are measured here, all together and only when
    // something about them changed, so nothing moves when they scroll into view.
    // (while the window is being resized they wait until it's done)
    const size = `${Math.round(gutterW)}:${most}`;
    const steady = size === sizeSeen;
    if (!steady) {
      sizeSeen = size;
      clearTimeout(sizeTimer);
      sizeTimer = setTimeout(schedule, 120);
    }
    const wideOf = (note) => Math.round(Math.max(NOTE_MIN, Math.min(note.w || (note.expanded ? 560 : 380), gutterW)));
    const unseen = wide ? docked.filter(({ composer: asking, note, rec }) => !asking && (!heights.has(rec.card) || (steady && rec.card.style.display === "none" && rec.at !== wideOf(note)))) : [];
    if (unseen.length) {
      const was = unseen.map(({ rec }) => rec.card.style.display);
      for (const { note, rec } of unseen) {
        rec.card.classList.remove("tight", "short", "inline");
        Object.assign(rec.card.style, { width: `${(rec.at = wideOf(note))}px`, visibility: "hidden", display: "" });
      }
      for (const { rec } of unseen) {
        const open = calmHigh(rec.card);
        const hgt = Math.round(rec.card.offsetHeight);
        const cut = rec.tight || rec.short;
        if (cut) rec.full = open;
        else heights.set(rec.card, hgt);
        mores.set(rec.card, cut ? 0 : Math.max(0, hgt - open));
        seeRow(rec.card);
      }
      unseen.forEach(({ rec }, i) => {
        if (rec.tight || rec.short) rec.fullAt = rec.card.style.width;
        rec.card.classList.toggle("tight", !!rec.tight);
        rec.card.classList.toggle("short", !!rec.short);
        Object.assign(rec.card.style, { visibility: "", display: was[i] });
      });
    }

    const groups = new Map(); // anchor -> items, for inline mode
    // Wide window: stack the docked notes down the margin without overlaps. The
    // question box, or else the note you're on, sits right beside its line; notes
    // above it make room upwards and notes below it downwards, so the note you care
    // about is never pushed far below its line by the ones before it.
    const tops = [];
    const tight = new Set(); // the ones that show only their title
    let parts = new Map(); // the ones that share the room, and how high each is
    const behind = new Set(); // ...and the ones a stack of titles has no room for
    let gap = 10;
    let from = 0;
    const high = (rec) => parts.get(rec) ?? (tight.has(rec) || (rec.tight && !calm.matches) ? TITLE : rec.tight || (rec.short && calm.matches) ? rec.full : heightOf(rec.card)); // (one that opens again grows from its title)
    if (wide && docked.length) {
      const { start, rest } = endsOf(scroller, vp);
      const want = docked.map((it) => it.r.top + startOf(it.r));
      let a = docked.findIndex((it) => it.composer);
      if (a < 0 && (a = docked.findIndex((it) => it.note.id === anchorId)) < 0) anchorId = null; // (moved, hidden or deleted: the others glide back)
      const bare = ({ rec }) => high(rec) - (tight.has(rec) || rec.tight || parts.has(rec) ? 0 : moreHigh(rec)); // (without its suggestions)
      const row = (it) => (it.note.h ? 0 : Math.max(0, Math.min(rowHigh(it.rec), most - bare(it)))); // (what they'll need below it, once you're on it)
      const spare = Math.max(...docked.map(row)); // (you're on one at a time)
      // What's below the end of the chat can't be scrolled to: notes near it start higher up, so
      // all of them can be read. `low`: how far down each may start.
      const low = [];
      const lows = () => {
        const mine = docked.slice(from);
        let y = foot + rest + 10 - Math.max(...mine.map(row), mine.reduce((sum, it) => sum + moreHigh(it.rec), 0));
        for (let i = docked.length - 1; i >= from; i--) low[i] = y = y - 10 - bare(docked[i]);
        return y;
      };
      from = Math.max(0, a);
      // (more notes than the chat has room for. Told from how high they are when open: folding some makes room, and must not open them again)
      if (a < 0 && docked.reduce((y, it) => y - 10 - restHigh(it.rec), foot + rest - spare) < start + 8) {
        parts = share(docked, foot + rest - spare - firstOf(start), tight) || parts;
        if (!parts.size && !tight.size) from = docked.length - 1; // (not even their titles fit: a stack of them)
      }
      if (a >= 0) {
        const { composer: asking, r, rec } = docked[a];
        // The one you're on also keeps inside what you saw when you got to it: it starts below the
        // site's header, and near the foot of the window it grows upwards.
        if (asking) {
          composer.above ??= r.top - vpTop;
          want[a] = Math.min(Math.max(want[a], r.top + 8 - composer.above), foot - Math.max(heightOf(rec.card), SHORT));
        } else {
          if (anchorNew) rec.room = r.bottom > vpTop && r.top < foot ? { above: r.top - vpTop, below: foot - r.top } : null;
          anchorNew = false;
          if (rec.room) want[a] = r.top + Math.max(8 - rec.room.above, Math.min(startOf(r), rec.room.below - Math.max(bare(docked[a]) + row(docked[a]), SHORT)));
        }
        // the ones after it show only their title if there's no room for them before the chat ends
        let over = want[a] - 10 + docked.reduce((sum, it, i) => sum + (i < a ? 0 : restHigh(it.rec) + 10), 0) - (foot + rest - spare);
        for (let i = docked.length - 1; i > a && over > 0; i--) {
          const { rec, note } = docked[i];
          const h = restHigh(rec);
          if (h <= TITLE || (!composer && note.id === focusedId)) continue;
          over -= h - TITLE;
          tight.add(rec);
        }
      }
      lows();
      for (let i = from; i < docked.length; i++) {
        // (the one you're on goes no higher than where its line still is beside it, unless that's what it takes to read it)
        const top = i === a ? Math.max(low[i], Math.min(foot + rest - row(docked[i]), docked[i].r.top + 37) - bare(docked[i])) : low[i];
        want[i] = Math.min(want[i], top);
      }
      const first = from ? crowd(docked.slice(0, from), want[from], tight, start) : -Infinity;
      const thin = (it) => tight.has(it.rec) || it.note.state === "folded";
      const step = (it, i) => (behind.has(it.rec) ? 0 : high(it.rec) + (i < from && thin(it) ? gap : 10));
      const more = docked.map((it, i) => (i < from ? high(it.rec) - bare(it) : 0));
      const up = () => {
        for (let i = from - 1; i >= 0; i--) tops[i] = Math.min(want[i], tops[i + 1] - step(docked[i], i) + more[i]);
        return tops[0];
      };
      // The note you're on stays beside its line, however many there are above it: their titles
      // move closer together, like a small stack of cards, and the first ones wait behind it.
      tops[from] = Math.max(want[from], first + PEEK);
      while (up() < first && gap > PEEK - TITLE) gap--;
      docked.forEach((it, i) => {
        if (i > from) tops[i] = want[i];
        else if (tops[i] < first) {
          tops[i] = first;
          if (i < from && thin(it)) behind.add(it.rec);
        }
        if (i) tops[i] = Math.max(tops[i], tops[i - 1] + step(docked[i - 1], i - 1));
      });
      // The note under your mouse stays where it is: the ones above it and below it keep clear.
      const s = stay && stay.id === focusedId && stay.dy != null ? docked.findIndex((it) => !it.composer && it.note.id === stay.id) : -1;
      if (s >= 0) {
        behind.delete(docked[s].rec);
        tops[s] = Math.min(docked[s].r.top + stay.dy, foot + rest - bare(docked[s]) - row(docked[s])); // (one that opens at the end of the chat grows upwards)
        for (let i = s - 1; i >= 0; i--) tops[i] = Math.min(tops[i], tops[i + 1] - step(docked[i], i) + high(docked[i].rec) - bare(docked[i]));
        for (let i = s + 1; i < docked.length; i++) tops[i] = Math.max(tops[i], tops[i - 1] + step(docked[i - 1], i - 1));
      }
    }
    const nowAnchor = composer ? "composer" : `${anchorId}:${focusedId}`;
    let moving = false;
    const slide = (nowAnchor !== lastAnchor || docked.some(({ rec }) => rec.card.style.display !== "none" && (tight.has(rec) !== !!rec.tight || parts.has(rec) !== !!rec.short))) && !calm.matches;
    lastAnchor = nowAnchor;
    const still = !calm.matches && !docked.some(({ rec }) => rec.glide && rec.glide.playState === "running"); // (one that grows takes the others along)
    for (const [i, it] of docked.entries()) {
      const { r, mr, rec, note } = it;
      const card = rec.card;
      const dragging = drag && drag.rec === rec;
      if (wide) {
        show(rec.pin || card, rec.pin ? false : true);
        card.classList.remove("inline");
        const w = it.composer ? Math.min(380, gutterW) : wideOf(note);
        const hgt = high(rec);
        const top = tops[i];
        // when the note in focus changes, the others glide to their new places
        // (scrolling never animates: a note's place next to its line stays the same)
        const dy = top - r.top;
        const rises = still && grew && i <= from && rec.dy - dy > 2; // (another line of its answer, or of the one below it)
        if ((slide || rises) && !it.composer && !dragging && rec.dy != null && Math.abs(rec.dy - dy) > 2 && card.style.display !== "none" && card.animate) {
          const by = rec.dy - dy + wayOf(rec);
          rec.slid = card.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: slide ? 320 : 220, easing: "cubic-bezier(.22,.8,.24,1)" });
          rec.slidBy = by;
        }
        const firstTime = rec.dy == null;
        if (!it.composer) rec.dy = dy;
        const visible = top < vpBottom + 200 && top + hgt > vpTop - 200 && !behind.has(rec);
        rec.away = firstTime || card.style.display === "none";
        show(card, visible || it.composer || dragging); // (a note you're dragging stays visible while the page scrolls)
        if (!visible && !it.composer && !dragging) {
          if (rec.glide || rec.folding) stopGlide(rec), (rec.at = 0); // (out of sight part of the way: its height is taken again)
          continue;
        }
        if (!dragging) {
          setS(card, "width", `${Math.round((rec.at = w))}px`);
          setS(card, "left", `${Math.round(gutterX)}px`);
          setS(card, "top", `${Math.round(top)}px`);
          if (!it.composer) setS(card, "zIndex", String(gap < 0 && i <= from ? (i < from ? i + 1 : Math.max(i + 1, rec.z || 0)) : rec.z || "")); // (in a stack: each over the one above it)
        }
        const way = dragging ? 0 : wayOf(rec);
        if (way) moving = true;
        if (it.el && r.bottom > vpTop && r.top < vpBottom) {
          const y = r.top + midOf(r);
          svg += curve(Math.min(mr.right, r.right) + 8, y, gutterX, Math.max(top + way + HEAD_Y, Math.min(y, top + way + hgt - HEAD_Y)), colorOf(note), it.composer || note.id === focusedId);
        }
      } else {
        // narrow: notes sit in a gap under their line (a folded one keeps its title bar there)
        if (rec.pin) show(rec.pin, false);
        show(card, true);
        if (!it.el) {
          // (the question box while its line isn't in the page: there's no gap for it in the text)
          card.classList.remove("inline");
          card.classList.add("over");
          const w = Math.min(mr.width, 620) - 20;
          setS(card, "width", `${Math.round(w)}px`);
          setS(card, "left", `${Math.round(mr.left + 20)}px`);
          setS(card, "top", `${Math.round(it.lost ? footOf(mr.left + 20, mr.left + 20 + w, vpTop, vpBottom) - heightOf(card) : r.bottom + 6)}px`);
          continue;
        }
        card.classList.add("inline"); // right under its line: no need to repeat the line in the note
        if (!groups.has(it.el)) groups.set(it.el, []);
        groups.get(it.el).push(it);
      }
    }
    // inline mode: one spacer under each line that has open notes
    // (all spacer heights are written first and read back together, so the
    // browser lays the page out once per frame instead of once per spacer)
    grew = false;
    const used = new Set();
    const inline = [];
    // (the note under your mouse stays there too: when what's above it on the page gets smaller, the chat scrolls along)
    const mine = stay && stay.id === focusedId && [...groups.values()].find((its) => its.some((it) => it.note.id === stay.id));
    const sp0 = mine ? spacers.get(mine[0].el) : pressed && pressed.el;
    const y0 = sp0 && sp0.isConnected && (mine || spacers.size) ? sp0.getBoundingClientRect().top + (mine ? mine.find((it) => it.note.id === stay.id).rec.down || 0 : 0) : null;
    const box = scroller || document.scrollingElement;
    const now = performance.now();
    const ease = easeRoom && !calm.matches;
    easeRoom = false;
    // A block's height in this frame, on its way to `want` (0: it's going)
    let closes = false;
    const setRoom = (sp, want, it) => {
      const had = parseFloat(sp.style.height) || 0;
      let way = sp._way;
      // (one that opens near the foot of the window has its room at once: the chat scrolls to show it)
      const seen = () => want < had || it.r.bottom + Math.max(want, SHORT) < footOf(it.mr.left + 20, it.mr.right, vpTop, vpBottom);
      if (ease && Math.abs(want - had) > 2 && !(way && way.to === want) && seen()) {
        const gap = (way && way.gap) || (had && want ? 0 : gapOf(sp));
        // (at the top of a chat there's nothing to scroll: the line you pressed can't stay where it is, so the text waits for the second press before it closes up)
        const waits = want < had && !mine && !!pressed && now < pressed.till && !!(sp.compareDocumentPosition(pressed.el) & 4) && box.scrollTop < had - want;
        way = sp._way = { from: had, to: want, t: frameTime(), waits, gap, full: Math.max(had, want, way && way.gap ? way.full : 0) };
      }
      if (way && way.waits) (way.waits = !!pressed && now < pressed.till), (way.t = frameTime());
      const p = way ? Math.max(0, (frameTime() - way.t) / 240) : 1;
      const high = way && p < 1 ? way.from + (want - way.from) * (1 - (1 - p) ** 3) : want;
      const done = Math.abs(want - high) < 1;
      if (done) sp._way = null;
      else (moving = true), (closes ||= want < high);
      setS(sp, "height", `${done ? want : Math.max(1, Math.round(high))}px`);
      setS(sp, "marginBottom", !done && way.gap ? `${-Math.round(way.gap * (1 - high / way.full))}px` : ""); // (its gap doesn't come or go all at once either)
      return !done || want > 0;
    };
    for (const [el, its] of groups) {
      const sp = spacerFor(el);
      used.add(sp);
      const w = Math.min(its[0].mr.width, 620) - 20;
      const hs = its.map((it) => {
        // a size you dragged to is kept (up to the column's width); not while you're dragging it
        if (!(drag && drag.rec === it.rec && drag.kind === "resize")) setS(it.rec.card, "width", `${Math.round(Math.min(it.note.w || w, w))}px`);
        return heightOf(it.rec.card);
      });
      setRoom(sp, hs.reduce((a, b) => a + b + 10, 0) + 6, its[0]);
      inline.push({ sp, its, hs });
    }
    let closed = false;
    for (const [el, sp] of spacers) {
      if (used.has(sp)) continue;
      if (sp.isConnected && (ease || sp._way) && setRoom(sp, 0)) continue;
      closed ||= sp.isConnected;
      sp.remove();
      spacers.delete(el);
    }
    if (y0 != null) {
      const down = mine ? inline.find((g) => g.its === mine).hs.slice(0, mine.findIndex((it) => it.note.id === stay.id)).reduce((a, b) => a + b + 10, 0) : 0;
      const d = Math.round(sp0.getBoundingClientRect().top + down - y0);
      const was = box.scrollTop;
      if (d) box.scrollTo({ top: was + d, behavior: "instant" });
      if (box.scrollTop !== was) return layout(); // (everything on the page is somewhere else now)
    }
    if (closed && wide) return layout(); // (so are the lines the notes stand beside)
    for (const g of inline) g.sr = g.sp.getBoundingClientRect();
    let shown = null; // the note the chat scrolls along with, and where it is
    for (const { its, hs, sr } of inline) {
      const mr = its[0].mr;
      let total = 0;
      its.forEach((it, i) => {
        const top = sr.top + 6 + total;
        it.rec.down = total;
        if (along && (it.composer ? along.id == null : it.note.id === along.id)) shown = [it, top];
        if (!(drag && drag.rec === it.rec)) {
          setS(it.rec.card, "left", `${Math.round(mr.left + 20)}px`);
          setS(it.rec.card, "top", `${Math.round(top)}px`);
        }
        total += hs[i] + 10;
        // (from under the line; from a line of code, down the side of its block)
        const strong = it.composer || it.note.id === focusedId;
        const inside = it.el.matches(CODE_SEL) && partRange(it.el, it.composer ? composer.part : it.note.part);
        if (inside) svg += elbow(it.r.left - 7, it.r.top + midOf(it.r), mr.left + 20, top + HEAD_Y, colorOf(it.note), strong);
        else svg += elbow((markLeft.get(it.el) ?? it.r.left - 8) + 1, it.el.getBoundingClientRect().bottom + 3, mr.left + 20, top + HEAD_Y, colorOf(it.note), strong, false);
      });
    }
    if (shown && !closes) scrollAlong(...shown, scroller, vpTop, vpBottom); // (first the text closes up, then the chat scrolls to show it: one thing at a time)
    for (const rec of live.values()) {
      const on = tight.has(rec);
      const part = parts.get(rec) || 0;
      if (on || part ? rec.card.style.display !== "none" && (on !== !!rec.tight || part !== (rec.short || 0) || rec.fullAt !== rec.card.style.width) : rec.tight || rec.short) setCut(rec, on, part, calm.matches || rec.away ? 0 : rec.card.offsetHeight); // (one that comes back into view is simply there)
    }
    if (pressed && now > pressed.till && !moving) pressed = null;

    // notes you placed yourself
    for (const it of placed) {
      const { note, rec, r, mr } = it;
      const card = rec.card;
      show(rec.pin, false);
      show(card, true);
      card.classList.remove("inline");
      const busyHere = drag && drag.rec === rec;
      const w = Math.min(note.w || (note.expanded ? 560 : 340), innerWidth - 16);
      let x;
      let y;
      if (note.mode === "pin") {
        x = note.scr.x;
        y = Math.max(vpTop + 4, Math.min(note.scr.y, vpBottom - 40));
      } else {
        x = mr.left + note.off.dx;
        y = r.top + note.off.dy;
      }
      x = Math.max(4 - w + 80, Math.min(x, innerWidth - 80));
      if (!busyHere) {
        setS(card, "width", `${Math.round(w)}px`);
        setS(card, "left", `${Math.round(x)}px`);
        setS(card, "top", `${Math.round(y)}px`);
      }
      if (!card.style.zIndex) card.style.zIndex = note.mode === "pin" ? "3" : "2";
      if (it.el && it.onScreen) {
        const cr = busyHere ? card.getBoundingClientRect() : { left: x, right: x + w, top: y };
        const ch = heightOf(card);
        const strong = note.id === focusedId;
        const color = colorOf(note);
        const y1 = r.top + midOf(r);
        const xr = Math.min(mr.right, r.right) + 8; // the wash's right edge
        const xl = r.left - 8 + 1.25; // its left bar
        if (cr.left >= xr - 4) svg += curve(xr, y1, cr.left, cr.top + HEAD_Y, color, strong);
        else if (cr.right <= xl + 4) svg += curve(xl, y1, cr.right, cr.top + HEAD_Y, color, strong);
        else if (cr.top > r.bottom + 3 || cr.top + ch < r.top - 3) {
          // the note is above or below its line, over the text: run the wire down the
          // margin beside the text instead of across it, then in to the note
          const below = cr.top > r.bottom;
          const leftSide = cr.left + cr.right < mr.left + mr.right;
          const gx = leftSide ? xl : xr;
          const y0 = below ? r.bottom + 3 : r.top - 3;
          if (leftSide ? cr.left > gx + 4 : cr.right < gx - 4) svg += elbow(gx, y0, leftSide ? cr.left : cr.right, cr.top + HEAD_Y, color, strong);
          else svg += elbow(gx, y0, gx, below ? cr.top : cr.top + ch, color, strong);
        }
        // (a note sitting on its own line needs no wire)
      }
    }

    // minimized notes: just a numbered pin at their line
    for (const it of pins) {
      const { rec, r, mr } = it;
      show(rec.pin, it.onScreen);
      if (!it.onScreen) continue;
      setS(rec.pin, "left", `${Math.round(Math.max(4, it.r.left - 8 - 26))}px`);
      setS(rec.pin, "top", `${Math.round(r.top + midOf(r) - 10)}px`);
      rec.pin.classList.add("min");
    }
    for (const note of store.notes) {
      const rec = live.get(note.id);
      if (rec && note.state !== "min") rec.pin.classList.remove("min");
    }
    if (wide) for (const it of docked) if (it.rec.pin) show(it.rec.pin, false);
    for (const it of placed) show(it.rec.pin, false);

    if (flashEl && flashEl._el && flashEl._el.isConnected) {
      const { x, y, w, h: hh } = wash(boxOf(flashEl._el, flashEl._part), flashEl._el);
      Object.assign(flashEl.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${hh}px` });
    }
    if (markGrads.size) svg = `<defs>${[...markGrads].map(markGrad).join("")}</defs>${svg}`;
    if (wires._svg !== svg) {
      wires._svg = svg;
      wires.innerHTML = svg;
    }
    if (moving && !raf) raf = requestAnimationFrame(layout); // (the lines stay with the notes while they glide)
  }
  // (the same for everything in one frame)
  const frameTime = () => document.timeline.currentTime ?? performance.now();
  // how far a note still is from its place while it glides there
  function wayOf(rec) {
    if (!rec.slid) return 0;
    // (worked out, not read from the page: reading it for every note, in between moving them, made the
    // browser work out the page once per note, and a chat with many notes stuttered)
    const { progress } = rec.slid.effect.getComputedTiming();
    if (rec.slid.playState === "running" && progress != null) return rec.slidBy * (1 - progress);
    rec.slid = null;
    return 0;
  }

  // keep everything glued to the page while it scrolls, resizes or re-renders
  hear(window,
    "scroll",
    () => {
      hoverBandEl = null; // the site's UI covers a different part of the line now
      lookout.moved();
      schedule();
    },
    { capture: true, passive: true }
  );
  hear(window,
    "resize",
    () => {
      hoverBandEl = null;
      lookout.moved();
      schedule();
    },
    { passive: true }
  );
  const pageWatch = new MutationObserver((records) => {
    // (what you type in the site's own box changes nothing about the chat: at most that box gets higher)
    if (boxSeen && boxSeen.isConnected && records.every((r) => boxSeen.contains(r.target))) return schedule();
    domGen++;
    domGenAt = performance.now();
    // code that changed is read again (code it was put back with, too)
    if (records.length > 200) codeSeen.clear();
    else for (const pre of codeSeen.keys()) if (!pre.isConnected || records.some((r) => pre.contains(r.target) || [...r.addedNodes].some((n) => n.contains(pre)))) codeSeen.delete(pre);
    // a change outside the answers found so far may add or remove an answer
    if (!site._dirty) for (const r of records) if (!site.inAnswer(r.target)) {
      site._dirty = true;
      break;
    }
    // (a panel or a menu of the site's comes and goes with its own piece of page)
    if (records.some((r) => r.type === "childList" && !(chatEl && chatEl.contains(r.target)) && [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1 && n !== host && n.localName !== "style" && n.localName !== "script"))) lookout.again();
    schedule();
  });
  pageWatch.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  function debugReport() {
    const desc = (n) => {
      const cls = [...n.classList].slice(0, 5).join(".");
      // attribute values only when they look like names, never free text
      const data = [...n.attributes].filter((a) => a.name.startsWith("data-") || a.name === "role").map((a) => `[${a.name}=${/^[\w:.-]{0,32}$/.test(a.value) ? anon(a.value) : "…"}]`).join("");
      return `${n.tagName.toLowerCase()}${cls ? "." + cls : ""}${data}`;
    };
    // ids in the address are replaced; only the shape of the page is reported
    const anon = (t) => t.replace(/[0-9a-f-]{36}/gi, "<id>").replace(/g-p-[^/]+/g, "g-p-<project>").replace(/\b(session|chan|cmsg|thread|chat|conv|env)_[A-Za-z0-9_-]+/g, "$1_<id>");
    const kind = !convKey ? "none" : isChatId(convKey) ? "chat" : convKey.replace(/_.*/, "");
    const box = site.composer();
    const lines = [
      `Margin ${chrome.runtime.getManifest().version} debug · ${navigator.userAgent.split(") ").pop()}`,
      `path: ${anon(location.pathname)}${location.search ? ` ?${[...new URLSearchParams(location.search).keys()].join("&")}` : ""}`,
      `chat key: ${kind} · off: ${hidden} · answers found: ${site.assistantMessages().length}${site._guessed ? " (guessed from the layout)" : ""} · your messages found: ${site.userMessages().length} · chat box: ${box ? desc(box) : "none"}`,
    ];
    for (const sel of [site.KNOWN, site.USER, LINE_SEL]) lines.push(`count ${sel.slice(0, 40)}…: ${document.querySelectorAll(sel).length}`);
    // a few blocks from the start and the end of the page (the chat is usually last)
    const all = [...document.body.querySelectorAll("p, li")].filter((e) => !host.contains(e));
    const blocks = all.length > 8 ? [...all.slice(0, 3), ...all.slice(-5)] : all;
    for (const b of blocks) {
      const chain = [];
      for (let n = b; n && n !== document.body; n = n.parentElement) chain.push(desc(n));
      const a = site.answerOf(b);
      lines.push("", `answerOf: ${a ? desc(a) : "null"}${a && site.assistantMessages().includes(a) ? " (an answer)" : ""}`, ...chain.map((c, i) => "  ".repeat(Math.min(i, 12)) + c));
    }
    return lines.join("\n"); // structure only, never the text of your chats
  }
  const NOT_KEPT = "This chat isn't kept, so its notes aren't either. To keep a copy: ⋯ in your notes list, then Copy.";
  // On/off per site, shared with the toolbar popup.
  function setHidden(v) {
    hidden = v;
    if (bar) bar.setOff(hidden);
    if (hidden) {
      putAway();
      closePalette();
      hideChip();
      dropHover();
    } else bringBack(true);
    schedule();
  }
  const readEnabled = (enabled) => ({ claude: true, chatgpt: true, gemini: true, ...(enabled || {}) })[site.name];
  chrome.storage.local.get("enabled").then(({ enabled }) => setHidden(!readEnabled(enabled))).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "local" && ch.enabled) setHidden(!readEnabled(ch.enabled.newValue));
  });
  const setEnabled = (on) =>
    chrome.storage.local
      .get("enabled")
      .then(({ enabled }) => chrome.storage.local.set({ enabled: { claude: true, chatgpt: true, gemini: true, ...(enabled || {}), [site.name]: on } }))
      .catch(() => setHidden(!on));
  let update = null;
  chrome.runtime
    .sendMessage({ type: "margin-status" })
    .then((st) => {
      if (st && st.updateAvailable) {
        update = st;
        schedule();
      }
    })
    .catch(() => {});

  // 🔥 Your streak, top right of your notes, and at a proud moment (a 7-day streak, 100
  // questions…) one quiet line offering a card to share. Never twice, never an old one.
  const USAGE = globalThis.MarginUsage;
  let usage = null;
  const usageChanged = () => {
    if (bar && bar.setStreak && USAGE) bar.setStreak(USAGE.streak(usage));
    schedule();
  };
  chrome.storage.local.get("usage").then((r) => ((usage = r.usage || null), usageChanged())).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.usage && ((usage = ch.usage.newValue || null), usageChanged()));

  // A study session (src/sessions.js, IDEAS step 10): the one that's on shows in your notes list
  // (● its name · its notes · See all · End), and every new note goes into it.
  const SESS = globalThis.MarginSessions;
  let sessions = null;
  function sessionNow() {
    return SESS ? SESS.current(sessions) : null;
  }
  function sessionsChanged() {
    if (bar && bar.setSession && SESS) bar.setSession(SESS.info(sessions));
  }
  chrome.storage.local.get("sessions").then((r) => ((sessions = r.sessions || null), sessionsChanged())).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.sessions && ((sessions = ch.sessions.newValue || null), sessionsChanged()));
  const cantReach = (e) => toast(isDeadContext(e) ? "Margin was updated. Reload this page first." : "Couldn't reach Margin. Try again.", 4000);
  // your notes page (src/notebook.html), on a session
  const openNotes = (id) => chrome.runtime.sendMessage({ type: "open-notes", session: id || undefined }).catch(cantReach);
  function startSession(name) {
    chrome.runtime
      .sendMessage({ type: "session-start", name })
      .then((r) => bar && r && r.session && bar.setSession(r.session))
      .catch((e) => (cantReach(e), sessionsChanged()));
  }
  function endSession(was) {
    chrome.runtime
      .sendMessage({ type: "session-end" })
      .then(() => {
        const n = (was && was.count) || 0;
        if (!n) return toast("Session ended.");
        const chats = (was && was.chats) || 1;
        // one quiet offer: its session notes (written while your notes page opens on it)
        const make = () =>
          chrome.runtime
            .sendMessage({ type: "session-notes", id: was.id })
            .then((r) => (openNotes(was.id), r && !r.ok && r.error && toast(r.error, 5000)))
            .catch(cantReach);
        toast(`Session ended: ${n} note${n === 1 ? "" : "s"}${chats > 1 ? ` from ${chats} chats` : ""}.`, 9000, { label: "Make session notes", run: make });
      })
      .catch((e) => (cantReach(e), sessionsChanged()));
  }
  function openCard(moment) {
    if (!USAGE) return;
    if (moment) chrome.runtime.sendMessage({ type: "usage-seen", key: moment.key }).catch(() => {});
    if (bar) bar.close();
    root.querySelectorAll(".mcard-wrap").forEach((e) => e.remove());
    const wrap = h("div", "mcard-wrap");
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-label", "Share how you're doing");
    const card = h("div", "mcard");
    const pic = USAGE.cardCanvas(usage, moment);
    pic.className = "mcard-pic";
    pic.setAttribute("role", "img");
    pic.setAttribute("aria-label", USAGE.cardText(usage, moment));
    const acts = h("div", "mcard-acts");
    const btn = (label, cls, run) => {
      const b = h("button", cls);
      b.textContent = label;
      b.onclick = run;
      acts.appendChild(b);
      return b;
    };
    const close = () => {
      wrap.classList.add("out");
      removeEventListener("keydown", onKey, true);
      setTimeout(() => wrap.remove(), 200);
    };
    const onKey = (e) => e.key === "Escape" && (e.stopPropagation(), close());
    const copied = (what) => () => toast(`${what} copied. Paste it anywhere.`);
    const failed = () => toast("Couldn't copy. Try again.");
    const first = btn("Copy image", "mcard-main", () => {
      try {
        navigator.clipboard.write([new ClipboardItem({ "image/png": USAGE.cardBlob(usage, moment) })]).then(copied("Picture"), failed);
      } catch {
        failed();
      }
    });
    btn("Copy text", "", () => navigator.clipboard.writeText(USAGE.cardText(usage, moment)).then(copied("Text"), failed));
    btn("Done", "mcard-done", close);
    card.append(pic, h("p", "mcard-note", "Only on this device. Margin counts the questions you asked beside the line, how far you'd have scrolled down to each answer and back, and the words it quoted for you."), acts);
    wrap.appendChild(card);
    wrap.addEventListener("click", (e) => e.target === wrap && close());
    addEventListener("keydown", onKey, true);
    root.appendChild(wrap);
    first.focus();
  }

  // The bar says the one thing worth saying: off, can't find answers, an update, or a proud moment.
  let noticeKey = "";
  let lastAllMin = null;
  let lastAllFolded = null;
  // ---------- the first time: one short explanation, then out of the way ----------
  let welcomed = true;
  chrome.storage.local.get("welcomed").then((r) => ((welcomed = !!r.welcomed), schedule())).catch(() => {});
  let welcomeEl = null;
  function maybeWelcome(found) {
    if (welcomed || hidden || !convKey || !found || welcomeEl || store.notes.length) return;
    // one idea, one button: everything else is found when you need it (✎ shows the rest)
    welcomeEl = h(
      "div",
      "welcome",
      `<div class="row"><div><b>Stuck on a line? Double-click it.</b><p>The answer appears right beside it.</p></div><button class="send" data-act="ok">Got it</button></div>`
    );
    welcomeEl.querySelector('[data-act="ok"]').onclick = doneWelcome;
    root.appendChild(welcomeEl);
    placeByPen(welcomeEl);
  }
  // beside the round ✎ button, wherever you've dragged it, opening away from the screen's edge
  function placeByPen(el) {
    const pen = barMount.querySelector(".mb-power");
    const p = pen && pen.getBoundingClientRect();
    if (!p || !p.width) return;
    const w = el.offsetWidth;
    const hh = el.offsetHeight;
    const right = p.left + p.width / 2 > innerWidth / 2;
    const below = p.top + p.height / 2 < innerHeight / 2;
    let left = right ? p.right - w : p.left;
    let top = below ? p.bottom + 10 : p.top - 10 - hh;
    // keep it off the answer you're reading: into the empty margin beside it when there is one
    const ms = site.assistantMessages();
    const m = ms[ms.length - 1];
    const col = m && m.getBoundingClientRect();
    if (col && col.width && left < col.right && left + w > col.left && innerWidth - col.right - 16 >= w + 8) left = Math.max(left, col.right + 16);
    // and never over the site's own message box
    const box = site.composer();
    const b = box && box.getBoundingClientRect();
    if (b && b.width && left < b.right && left + w > b.left && top < b.bottom && top + hh > b.top - 8) top = below ? Math.max(top, b.bottom + 10) : Math.min(top, b.top - 10 - hh);
    Object.assign(el.style, {
      left: `${Math.round(Math.max(8, Math.min(left, innerWidth - w - 8)))}px`,
      top: `${Math.round(Math.max(8, Math.min(top, innerHeight - hh - 8)))}px`,
      right: "auto",
      bottom: "auto",
      transformOrigin: `${right ? "90%" : "10%"} ${below ? "0" : "100%"}`,
    });
  }
  function doneWelcome() {
    welcomed = true;
    if (welcomeEl) welcomeEl.remove();
    welcomeEl = null;
    chrome.storage.local.set({ welcomed: true }).catch(() => {});
  }

  // No answers found: is it Margin? A chat that's still loading, or waiting for its first answer, has
  // none yet. But when there's text on the page for a while that's neither yours nor the site's own,
  // the site has changed. (With the notes list open you want to know at once.)
  let bareSince = 0;
  let readAt = 0;
  let unread = false;
  function cantRead() {
    const now = performance.now();
    if (now - readAt > 1500 || !bareSince) bareSince = now; // (it's asked at least every second as long as none are found)
    const look = now - bareSince > 20000 || (bar && bar.isOpen());
    readAt = now;
    if (!look || document.hidden) return (unread = false);
    if (now - (cantRead.at || -9999) < 2000) return unread;
    cantRead.at = now;
    const main = document.querySelector('main, [role="main"]') || document.body;
    const size = (e) => (e.innerText || "").length;
    const known = [...new Set([...main.querySelectorAll(site.SKIP), ...site.userMessages()])].filter((e) => main.contains(e) && !(e.parentElement && e.parentElement.closest(site.SKIP)));
    return (unread = size(main) - known.reduce((n, e) => n + size(e), 0) > 300);
  }

  function updateBarChrome() {
    if (!bar) return;
    // ✎ shows on every page of the site, so you can see Margin is there (and turn it
    // on or off) even before a chat is open, e.g. on a Project's page or a new chat
    bar.setVisible(true);
    const found = site.assistantMessages().length;
    maybeWelcome(found);
    if (welcomeEl && hidden) doneWelcome();
    let notice = null;
    bar.setOff(hidden);
    if (hidden) notice = null; // the round ✎ button shows it's off
    else if (!convKey) notice = { text: `Open a chat${site.name === "claude" && /^\/project\//.test(location.pathname) ? " in this project" : ""} (or start one) and double-click any line of an answer.` };
    else if (loading && loading.failed) notice = CANT_OPEN;
    else if (!store.notes.length && !found && cantRead())
      notice = {
        text: `Can't find ${site.label}'s answers on this page`,
        badge: "?",
        action: {
          label: "Copy debug info",
          run: () =>
            navigator.clipboard.writeText(debugReport()).then(
              () => toast("Debug info copied (page structure only, no chat text). Paste it into a GitHub issue."),
              () => toast("Couldn't copy. Try again.")
            ),
        },
      };
    else if (convKey === HERE && store.notes.length && (/temporary|incognito/i.test(location.search) || performance.now() - openedAt > 60000)) notice = { text: "This chat isn't kept, so its notes aren't either.", quiet: true };
    else if (update) notice = { text: `Margin ${update.latest} is out`, badge: "update", action: { label: "Get it ↗", run: () => window.open(update.updateUrl, "_blank", "noopener") } };
    else if (study.on && USAGE && USAGE.proud(usage)) {
      const m = USAGE.proud(usage);
      notice = {
        text: m.kind === "streak" ? `🔥 ${m.n} days in a row. Nicely done` : `${m.n} questions asked beside the line`,
        quiet: true,
        action: { label: "Share", run: () => openCard(m) },
        close: () => chrome.runtime.sendMessage({ type: "usage-seen", key: m.key }).catch(() => {}),
      };
    }
    const allMin = store.notes.length > 0 && store.notes.every((n) => n.state === "min");
    if (allMin !== lastAllMin) bar.setAllHidden((lastAllMin = allMin));
    const shown = store.notes.filter((n) => n.state !== "min");
    const allFolded = shown.length > 0 && shown.every((n) => n.state === "folded");
    if (allFolded !== lastAllFolded && bar.setAllFolded) bar.setAllFolded((lastAllFolded = allFolded));
    // every note hidden: folding would change nothing you can see, so Fold all rests
    if (bar.setFoldable) bar.setFoldable(shown.length > 0);
    const key = notice ? `${notice.text}|${notice.action && notice.action.label}` : "";
    if (key !== noticeKey) {
      noticeKey = key;
      bar.setNotice(notice);
    }
  }

  // Double-tap a key (Ctrl by default, changeable in Settings) to open your notes,
  // like clicking ✎ Margin in the corner. Only a clean double tap counts: two quick
  // presses of that key alone, so normal shortcuts like Ctrl+C never trigger it.
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !ch.levels) return;
    setLevels(ch.levels.newValue);
    closePalette();
    store.notes.forEach((n) => renderNote(n));
    schedule();
  });
  // Two double-tap shortcuts, both changeable in Settings:
  // toggleKey turns Margin on/off on this site (Shift by default), hotkey opens your notes (Ctrl).
  let hotkey = "Control";
  let toggleKey = "Shift";
  chrome.storage.local.get(["hotkey", "toggleKey"]).then((r) => {
    hotkey = r.hotkey || "Control";
    toggleKey = r.toggleKey || "Shift";
  }).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.hotkey) hotkey = ch.hotkey.newValue || "Control";
    if (ch.toggleKey) toggleKey = ch.toggleKey.newValue || "Shift";
  });
  let tapKey = "";
  let tapDown = 0;
  let lastTap = 0;
  let tapClean = false;
  hear(window,
    "keydown",
    (e) => {
      if ((e.key === hotkey || e.key === toggleKey) && e.key !== "off" && !e.repeat) {
        if (e.key !== tapKey) lastTap = 0;
        tapKey = e.key;
        tapDown = Date.now();
        tapClean = true;
      } else tapClean = false; // another key: it's a shortcut, not a tap
    },
    true
  );
  hear(window,
    "keyup",
    (e) => {
      if (retired || e.key !== tapKey || !tapClean) return;
      const now = Date.now();
      if (now - tapDown > 350) return (lastTap = 0); // held down, not tapped
      if (now - lastTap < 450) {
        lastTap = 0;
        if (tapKey === toggleKey) {
          // the one people use most: on/off, whatever the notes are doing
          setEnabled(hidden);
          if (bar) bar.setOff(!hidden);
          onOffToast(hidden);
        } else if (bar) bar.isOpen() ? bar.close() : bar.open();
      } else lastTap = now;
    },
    true
  );
  hear(window, "mousedown", () => (lastTap = 0), true);

  hear(document,
    "keydown",
    (e) => {
      if (composing(e)) return;
      if (e.key === "Escape") {
        if (palette) closePalette();
        else if (composer) closeComposer();
      }
      // Alt+Q: ask about the selected text, or the line under the mouse
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyQ" && convKey && !hidden) {
        const sel = getSelection();
        const text = sel && norm(sel.toString());
        if (text && sel.rangeCount) {
          const start = sel.getRangeAt(0).startContainer;
          const hit = lineAt(start.nodeType === 1 ? start : start.parentElement);
          if (hit) {
            e.preventDefault();
            hideChip();
            return openComposer(hit.el, hit.msg, pickedText(sel, hit), partOf(hit.el, sel.getRangeAt(0)));
          }
        }
        const at = hoverLine || underPointer; // (the line under the mouse, lit up or not yet)
        if (at && at.el.isConnected) {
          e.preventDefault();
          const { quote, part } = asked(at);
          openComposer(at.el, at.msg, quote, part);
        }
      }
    },
    true
  );

  // ---------- follow the site's client-side navigation ----------
  async function onRoute() {
    const k = site.convKey();
    if (k === convKey) return void (leftHere = 0);
    if (convKey === HERE && (store.notes.length || composer) && !moveOn(k)) return;
    leftHere = 0;
    if (saveTimer) save(); // finish saving the chat you're leaving
    putAway();
    waiting.delete(HERE); // (a chat without an address is gone once you leave it)
    convKey = k;
    closePalette();
    root.querySelectorAll(".toast").forEach((t) => t.remove()); // its Undo belongs to the chat you left
    for (const id of [...live.keys()]) destroyRec(id);
    anchorCache.clear();
    anchorMiss.clear();
    closeOnly.clear();
    hiddenLook.clear();
    lostIds.clear();
    sought.clear();
    seeking = null;
    openedAt = performance.now();
    settleUntil = openedAt + 25000;
    contexts.clear();
    spacers.forEach((sp) => sp.remove());
    spacers.clear();
    store = { sideConvId: null, notes: [] };
    focusedId = null;
    nowFiled([]);
    loading = null;
    if (k) await bringIn();
    if (bar) bar.update();
    schedule();
  }
  // This chat's notes come from storage onto the page, beside what you've asked here meanwhile (take)
  const CANT_OPEN = { text: "Couldn't open this chat's notes.", badge: "!", action: { label: "Try again", run: () => bringIn() } };
  async function bringIn() {
    const k = convKey;
    const me = (loading = {});
    let rec;
    try {
      do {
        me.changed = false;
        rec = k === HERE ? undefined : await read(k);
      } while (me.changed); // (another tab changed them just then)
    } catch {
      if (loading !== me || !alive()) return;
      me.failed = true; // (your notes list says so too, for as long as it's so)
      schedule();
      return void toast(CANT_OPEN.text, 8000, CANT_OPEN.action);
    }
    if (loading !== me || retired) return; // (you've gone on to another chat)
    loading = null;
    take(rec);
    easeRoom = false; // (they have their room at once)
    bringBack();
    reviseIfAsked(k);
    jumpIfAsked(k);
    if (!document.hidden && site.name === "claude" && API && isChatId(k) && !viaHelper({})) setTimeout(() => !retired && API.getOrgId().catch(() => {}), 800); // (your first question doesn't wait for it)
  }
  // The chat on this page had no address, and that changed. Either it got one: then its lines are
  // still there, and its notes go along. Or it's another chat (true: move on). An address often
  // changes a moment before the page does, so this takes its time; meanwhile everything works.
  let leftHere = 0; // since when the address is another one
  let lookAgain = 0;
  function moveOn(k) {
    const lines = [...store.notes.map((n) => anchorCache.get(n.id)), composer && composer.lineEl];
    const msgs = site.assistantMessages();
    const still = lines.some((l) => l && l.isConnected && msgs.some((m) => m.contains(l))) || store.notes.some((n) => exactAnywhere(n, msgs)) || (!!composer && boxLine(composer));
    if (still && !k) return void (leftHere = 0); // (the same chat: only its answers are marked in another way now)
    const t = performance.now() - (leftHere = leftHere || performance.now());
    clearTimeout(lookAgain);
    if (still ? t < 3000 : t < (msgs.length ? 300 : k ? 8000 : 1500)) lookAgain = setTimeout(() => !retired && onRoute(), 150);
    else if (still) settleIn(k);
    else return true;
  }
  async function settleIn(k) {
    const rec = await read(k).catch(() => null); // (null: it can't be read. Then onRoute comes back to it)
    if (rec === null || convKey !== HERE || site.convKey() !== k) return;
    convKey = store.movedTo = k;
    leftHere = 0;
    const mine = [...store.notes];
    nowFiled([]);
    take(rec);
    if (sessionNow()) mine.forEach((n) => joinSession(n));
    save();
  }
  // The toolbar popup's "to revise" list opened this chat: start Revise once its notes are in place.
  async function reviseIfAsked(k) {
    const { reviseOnOpen: r } = await chrome.storage.local.get("reviseOnOpen").catch(() => ({}));
    if (!r || r.key !== storageKey(k) || Date.now() - r.at > 120000) return;
    chrome.storage.local.remove("reviseOnOpen").catch(() => {});
    setTimeout(() => convKey === k && !revising && startRevise(), 900);
  }
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || m.type !== "margin-revise" || !convKey || m.key !== storageKey(convKey)) return;
    reply({ here: true });
    reviseIfAsked(convKey);
  });
  // Your notes page opened a note ("Show in chat"): once the chat's lines are in, the note opens
  // beside its line (pinned in view if the line can't be found).
  async function jumpIfAsked(k) {
    const { jumpOnOpen: j } = await chrome.storage.local.get("jumpOnOpen").catch(() => ({}));
    if (!j || j.key !== storageKey(k) || Date.now() - j.at > 120000) return;
    chrome.storage.local.remove("jumpOnOpen").catch(() => {});
    const t0 = Date.now();
    const go = () => {
      const n = convKey === k && byId(j.id);
      if (!n) return;
      if (findAnchor(n, true) || Date.now() - t0 > (site.assistantMessages().length && !chat.whole() ? 1500 : 8000)) return jump(n.id);
      setTimeout(go, 400);
    };
    setTimeout(go, 300);
  }
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || m.type !== "margin-jump" || !convKey || m.key !== storageKey(convKey)) return;
    reply({ here: true });
    jumpIfAsked(convKey);
  });
  // Another tab with this chat changed its notes (or your other computer did): this one follows at
  // once, note by note. What you're doing here stays: a question you're typing, an answer on its way.
  chrome.storage.onChanged.addListener((ch, area) => {
    const c = area === "local" && convKey && !retired && ch[storageKey(convKey)];
    if (!c || isOwn(c.newValue)) return; // (this tab's own save)
    if (!loading) take(c.newValue);
    else if (loading.failed) bringIn();
    else loading.changed = true;
  });
  // (Back brought the page as you left it: its notes may have changed since)
  hear(window, "pageshow", (e) => e.persisted && convKey && convKey !== HERE && !retired && bringIn());
  function follow(n, t) {
    const waits = n.queue;
    for (const k of Object.keys(n)) if (!(k in t) && !LOOKS.includes(k)) delete n[k];
    for (const k of Object.keys(t)) if (!LOOKS.includes(k)) n[k] = t[k];
    oddIn.set(n, oddIn.get(t) || {});
    queue.keep(n, waits);
  }
  function take(rec) {
    const had = filed;
    const { notes, trash, odd } = fromStore(rec);
    store.odd = odd;
    const cut = (store.trash || []).filter((n) => !filedTrash.has(n.id)); // deleted here just now, not saved yet
    nowFiled(notes, trash);
    let again = cut.length > 0;
    for (const n of [...store.notes]) {
      if (filed.has(n.id)) continue;
      // deleted there; or both tabs saved at the same moment: then this one's goes in again
      if (had.has(n.id) && (filedTrash.has(n.id) || (wrote.get(n.id) || 0) < ((rec && rec.updated) || Date.now()) - 1500)) takeOff(n);
      else again = true;
    }
    notes.forEach((t, i) => {
      const n = byId(t.id);
      if (!n) {
        if (cut.some((x) => x.id === t.id)) return;
        store.notes.splice(Math.min(i, store.notes.length), 0, t);
        easeRoom = true;
        if (t.busy) resume(t, convKey);
        return void renderNote(t);
      }
      if (answering.has(n.id) || (n.busy && t.busy && t.turns.length <= n.turns.length) || said(n) === filed.get(n.id)) return;
      // changed here just now, or finished here before the other tab knew: this tab's stays
      if (!n.busy && ((had.has(n.id) && said(n) !== had.get(n.id)) || (t.unfinished && !n.unfinished && t.turns.length <= n.turns.length))) return void (again = true);
      follow(n, t);
      if (n.busy) resume(n, convKey);
      renderNote(n);
      goOn(n);
    });
    store.trash = keepTrash([...cut, ...trash.filter((n) => !byId(n.id) && !cut.some((x) => x.id === n.id))]);
    if (rec && !store.sideConvId) for (const k of ["sideConvId", "sideProject", "sideSlot"]) if (rec[k]) store[k] = rec[k];
    if (again) saveSoon();
    schedule();
    barSoon();
  }
  const routeTimer = setInterval(() => {
    if (!alive()) return retire();
    onRoute();
    if (overNow.length) lookout.idle(true);
    schedule();
  }, 700);
  // Single-page apps change the address without a reload, sometimes only its ?query
  // (a Project's ?thread=…). The check above catches every change; these make it
  // immediate when the browser reports one.
  let lastHref = location.href;
  const hrefChanged = () => {
    if (retired || location.href === lastHref) return;
    lastHref = location.href;
    onRoute();
  };
  hear(window, "popstate", hrefChanged);
  hear(window, "hashchange", hrefChanged);
  try {
    if (window.navigation) hear(window.navigation, "navigatesuccess", hrefChanged);
  } catch {}
  onRoute();
};
// Wait to learn whether this tab is Margin's helper tab (then stay out of it).
// In Margin's helper tab Margin stays off, until you take that tab over (helper.js starts it then).
if (window.__marginRole) window.__marginRole.then((isWorker) => (isWorker ? (window.__marginStartLater = () => ((window.__marginStartLater = null), __marginMain())) : __marginMain()));
else __marginMain();
