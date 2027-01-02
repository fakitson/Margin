// What Margin knows of the pages of claude.ai, chatgpt.com and gemini.google.com: which chat this
// is, where its answers and your messages are, the chat box, light or dark. The only file (with
// helper.js, for Margin's own tab) that has to follow when one of them changes its pages.
// gen: how often the page has changed so far. again: look at it once more. here: is this a chat
// without an address of its own? And from lines.js, what a line of an answer is.
window.MarginSite = {
  create({ gen, again, here, BLOCK_SEL, CODE_SEL, LINE_SEL, PROSE_SEL }) {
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
    const visibleBg = (c) => !!c && c !== "transparent" && !/[,/]\s*0(\.0+)?%?\s*\)$/.test(c.replace(/^rgb\(.*/, ""));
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
        const sel = [this.KNOWN, this.HINTS, here() && this.USER].filter(Boolean).join(", ");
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
        if (this._gen === gen() && this._msgs) return this._msgs;
        const now = performance.now();
        const prev = this._msgs || [];
        try {
          const fresh = prev.every((m) => m.isConnected);
          if (fresh && !this._dirty && now - this._at < 3000) {
            this._gen = gen();
            return prev;
          }
          // the page keeps changing outside the answers (a sidebar, a toolbar): look again at
          // most every so often, and once more when that time is up
          const wait = (this._guessed ? 300 : 100) - (now - this._at);
          if (fresh && wait > 0) {
            if (!this._retry) this._retry = setTimeout(() => ((this._retry = 0), again()), wait + 5);
            this._gen = gen();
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
          this._gen = gen();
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
        this._gen = gen();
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
          if (this._usersFor === gen() && this._yours) return this._yours;
          const known = this._seen([...document.querySelectorAll(this.USER)]);
          this._usersFor = gen();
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
        // Dark Reader made the page dark, whatever the site says
        if (h.dataset.darkreaderScheme === "dark" && h.dataset.darkreaderMode !== "filter") return true;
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
            const dark = globalThis.MarginLayer.darkOf(getComputedStyle(n).backgroundColor);
            if (dark !== null) return dark;
          }
        } catch {}
        return matchMedia("(prefers-color-scheme: dark)").matches;
      },
    };
    return { site, HERE };
  },
};
