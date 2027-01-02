// Margin's helper tab, used on all sites.
// ChatGPT and Gemini have no usable private API (ChatGPT needs browser challenge
// tokens), and claude.ai's private API can change, so Margin can also ask the way
// you would: in a real background tab of the same site, with your own login. On
// ChatGPT that's a *temporary chat* (not saved to your history) unless your chat
// is in a project or you chose to keep side chats in your history. On Gemini it's
// a normal new chat (saved in your Gemini activity). This file is both sides: the
// helper tab types the question and reads the reply; the page you're reading sends
// questions and gets answers.
(() => {
  if (window !== window.top || window.__marginRole) return;
  const SITE_NAME = /chatgpt\.com$/.test(location.hostname) ? "chatgpt" : /gemini\.google\.com$/.test(location.hostname) ? "gemini" : "claude";
  // The sites' own markers. They change often, so each is only the first thing tried:
  // when none matches, Margin finds the chat box, the buttons and the answer by their
  // shape (see the "guess" functions below).
  // stop: the site is still answering (its Stop button). busy: a softer "still writing"
  // mark on the answer itself. final: the site marked the answer as finished.
  const SITE = {
    // ChatGPT's 2026 markup (thanks to Kopamed): the composer is a ProseMirror editor
    // (so is every answer), the site keeps a hidden copy of the composer, and the
    // answer lives in a data-response-body inside an assistant turn that is marked
    // final once it is done. Older selectors stay as fallbacks. Since autumn 2026 several
    // pages are live at once (content.js knows the same names): only the chat box's form has a
    // name, the answer is a data-markdown-text-style or a list item, and the final mark can be
    // on the whole turn.
    chatgpt: {
      // Late 2026 ChatGPT also ships a plain <textarea name="prompt"> composer whose Send
      // button (data-composer-submit) stays hidden until the text arrives as real typing.
      composer: 'div.ProseMirror[data-composer-markdown], #prompt-textarea, form[data-chatgpt-composer] [contenteditable="true"], form[data-composer-placement] [contenteditable="true"], div.ProseMirror[contenteditable="true"], textarea[name="prompt"], textarea[data-mobile-composer-prompt]',
      send: 'button[data-testid="send-button"], #composer-submit-button, button[data-composer-submit][aria-label*="Send" i], button[aria-label="Send"], button[aria-label*="Send" i], form[data-chatgpt-composer] button[type="submit"], form[data-composer-placement] button[type="submit"], form[data-mobile-composer] button[type="submit"]',
      stop: 'button[data-testid="stop-button"], button[aria-label="Stop"], button[aria-label*="Stop" i], [data-is-streaming="true"]',
      busy: 'div[data-chatgpt-assistant-response]:not([data-final-response]):not([data-final-response] *), [data-message-role="assistant"]:not([data-message-complete])',
      final: "[data-final-response], [data-message-complete]",
      replies: 'div[data-chatgpt-assistant-response], [data-message-author-role="assistant"], [data-markdown-text-style="assistant-message"], [data-message-role="assistant"]',
      users: 'div[data-user-message-bubble], [data-message-author-role="user"], [data-chatgpt-search-unit-key$=":user"]:not(:has([data-user-message-bubble])), [data-message-role="user"]',
      body: 'div[data-response-body], .markdown, [data-markdown-text-style="assistant-message"], [data-assistant-markdown-root]',
    },
    // Gemini: Quill editor inside <rich-textarea>; while answering, its Send button
    // turns into "Stop response" (button.send-button.stop).
    gemini: {
      composer: 'rich-textarea .ql-editor[contenteditable="true"], .ql-editor[contenteditable="true"]',
      send: 'button.send-button:not(.stop), button[aria-label*="Send" i]',
      stop: 'button.send-button.stop, button[aria-label*="Stop" i]',
      busy: '[aria-busy="true"]',
      final: null,
      replies: "model-response",
      users: "user-query",
      body: "message-content .markdown, .model-response-text .markdown, message-content, .model-response-text",
    },
    claude: {
      composer: 'div.ProseMirror[contenteditable="true"]',
      send: 'button[aria-label*="Send" i], button[type="submit"]',
      stop: 'button[aria-label*="Stop" i], [data-is-streaming="true"]',
      busy: '[aria-busy="true"]',
      final: null,
      replies: ".font-claude-response, .font-claude-message, [data-testid='assistant-message'], [data-margin-assistant]",
      users: '[data-testid="user-message"], .font-user-message, [data-margin-user]',
      body: ".standard-markdown, .progressive-markdown",
    },
  }[SITE_NAME];
  const NAME = { chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude" }[SITE_NAME];
  const role = chrome.runtime.sendMessage({ type: "gpt-role" }).then((r) => !!(r && r.worker)).catch(() => false);
  window.__marginRole = role; // content.js waits for this and stays out of the helper tab

  // ---------------- in the helper tab ----------------
  let letGo = null; // lets go of the lock that keeps this tab awake
  function startWorker() {
    // Keep this tab awake. Chrome freezes the tabs of a folded tab group (and, to save power,
    // some other background tabs): nothing runs in them then, so ChatGPT stopped part way
    // through starting up or answering, and only went on once you looked at the tab. A page
    // that holds a lock is never frozen, so the helper tab holds one while it's Margin's.
    try {
      navigator.locks
        .request(`margin-awake-${Math.random().toString(36).slice(2)}`, () => new Promise((r) => (letGo = r)))
        .catch(() => {});
    } catch {
      /* no locks in this browser: the background part opens the group if the tab freezes */
    }
    // The site keeps hidden copies of its composer and of its buttons in the
    // DOM, so only what is on screen can be typed into or clicked.
    const visible = (e) => e.getClientRects().length > 0;
    const all = (list) => list.split(/,(?![^\[]*\])/).flatMap((x) => [...document.querySelectorAll(x.trim())]);
    const first = (list) => all(list).find(visible) || null;
    const post = (m) => chrome.runtime.sendMessage({ type: "gpt-progress", ...m, reqId: m.id }).catch(() => {});

    // A form in this tab never loads another page. When ChatGPT ignores a Send (one made by a
    // script, or one that comes while its page is still starting up), nothing stops the
    // browser's own form submission, and a form with no address goes to the page's own address:
    // the tab reloaded, the question sat unsent in the chat box, the temporary chat was gone, and
    // Margin, having lost its question, reloaded the tab to try again. This listens last (on the
    // window, after the page's own handlers), so a Send the site does take still works; only the
    // page load is stopped.
    addEventListener("submit", (e) => {
      if (released || e.defaultPrevented || !(e.target instanceof HTMLFormElement)) return;
      if (((e.submitter && e.submitter.formMethod) || e.target.method) === "dialog") return; // (closes a pop-up, stays on the page)
      e.preventDefault();
    });

    // ---- waking up ----
    // This is a background tab, where the browser runs timers about once a second at
    // best (once a minute after a few minutes hidden). So Margin never waits on a timer
    // alone: it looks again the moment the page changes, and whenever Margin's
    // background part taps the tab (a few times a second while a question is on).
    const wakers = new Set();
    let watching = false;
    const mo = new MutationObserver(() => wake());
    const syncWatch = () => {
      if (wakers.size && !watching) mo.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
      else if (!wakers.size && watching) mo.disconnect();
      watching = !!wakers.size;
    };
    function wake() {
      for (const f of [...wakers]) f();
    }
    // Let the page run its animation frames now (see frames.js): a hidden tab never does,
    // and ChatGPT and Gemini reveal the end of an answer with one.
    document.documentElement.setAttribute("data-margin-helper", "");
    const frame = () => document.dispatchEvent(new Event("margin-frame"));
    // Resolves with fn()'s first truthy value (or null after ms). fn runs at once, on every
    // change to the page, on every tap, and at least every `every` ms.
    function waitFor(fn, ms, every = 200) {
      return new Promise((resolve) => {
        const end = Date.now() + ms;
        let timer = 0;
        let done = false;
        const check = () => {
          if (done) return;
          let v = null;
          try {
            v = fn();
          } catch {}
          if (!v && Date.now() < end) return;
          done = true;
          clearTimeout(timer);
          wakers.delete(check);
          syncWatch();
          resolve(v || null);
        };
        const loop = () => {
          check();
          if (!done) timer = setTimeout(loop, Math.min(every, Math.max(0, end - Date.now())));
        };
        wakers.add(check);
        syncWatch();
        loop();
      });
    }
    // The next change to the page (or tap), or ms, whichever comes first.
    const nextWake = (ms) =>
      new Promise((resolve) => {
        const f = () => {
          wakers.delete(f);
          syncWatch();
          clearTimeout(t);
          resolve();
        };
        const t = setTimeout(f, ms);
        wakers.add(f);
        syncWatch();
      });
    const pause = (ms) => waitFor(() => null, ms, ms);

    // ---- finding things, by name first and by shape second ----
    // (not an editor you can only read: ChatGPT shows code in one)
    const EDITABLE = ['[contenteditable="true"]', '[contenteditable=""]', '[contenteditable="plaintext-only"]', "textarea"].map((e) => `${e}:not([aria-readonly="true"])`).join(", ");
    // Not the chat box: Margin's own page, a dialog, the sidebar.
    const offLimits = (e) => !!e.closest('[role="dialog"], [role="alertdialog"], nav, aside, header, margin-notes');
    // The chat box by shape: a visible text field in a form (or labelled as one) that sits
    // lowest on the page. Every chat site puts its chat box at the bottom.
    function guessComposer() {
      let best = null;
      let bestScore = -Infinity;
      for (const e of document.querySelectorAll(EDITABLE)) {
        if (!visible(e) || offLimits(e) || (e.parentElement && e.parentElement.closest(EDITABLE))) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 120 || r.height < 12) continue;
        const score = r.bottom + (e.closest("form") ? 5000 : 0) + (e.getAttribute("role") === "textbox" || e.tagName === "TEXTAREA" ? 2000 : 0);
        if (score > bestScore) {
          best = e;
          bestScore = score;
        }
      }
      return best;
    }
    const composer = () => first(SITE.composer) || guessComposer();
    // Buttons by what they say they do (in the label sighted users never see), in a few languages.
    const SENDISH = /\b(send|submit)|senden|envoyer|enviar|invia|verzend|wyślij|отправ|送信|发送|傳送|전송/i;
    const STOPISH = /\bstop|stopp|arrêter|detener|interromp|anhalten|停止|중지/i;
    const NOT_SEND = /stop|voice|dictat|record|mic|attach|upload|file|image|tool|plus|search|model|menu|more/i;
    const label = (b) => `${b.getAttribute("aria-label") || ""} ${b.getAttribute("title") || ""} ${b.getAttribute("data-testid") || ""}`;
    // the buttons around the chat box: in its form, or the nearest few wrappers
    const byBox = () => {
      const box = composer();
      let scope = box && box.closest("form");
      for (let p = box && box.parentElement, i = 0; !scope && p && i < 6; p = p.parentElement, i++) if (p.querySelector("button")) scope = p;
      return scope ? [...scope.querySelectorAll('button, [role="button"]')].filter(visible) : [];
    };
    const guessSend = () => byBox().find((b) => SENDISH.test(label(b)) && !NOT_SEND.test(label(b).replace(SENDISH, ""))) || null;
    // A Stop button in a language Margin doesn't know: a button at the chat box that wasn't there
    // when nothing was being written, before you asked.
    const atRest = new Set(); // (what the buttons there say then)
    const newButton = () => atRest.size > 0 && byBox().some((b) => !atRest.has(label(b)));
    const guessStop = () => [...document.querySelectorAll('button, [role="button"]')].find((b) => visible(b) && STOPISH.test(label(b)) && !/voice|dictat|record|shar/i.test(label(b))) || null;
    const sendBtn = () => first(SITE.send) || guessSend();
    const stopBtn = () => first(SITE.stop) || guessStop();
    const messages = (names) => [...document.querySelectorAll(names)].filter((r, _, list) => !list.some((o) => o !== r && o.contains(r)));
    const replies = () => messages(SITE.replies);
    const userMsgs = () => messages(SITE.users).length;
    const boxText = (b) => (b.tagName === "TEXTAREA" ? b.value : b.innerText || "").trim();
    const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
    const squash = (s) => String(s || "").replace(/\s+/g, "");

    // ---- which answer is yours ----
    // The sites keep only the messages near the screen in the page: while an answer grows, the
    // ones before it are taken out, and they can come back as new elements. So your answer is
    // never "number 3" or "whatever is new": it's what stands after your question.
    // By their place in the page; a box that fills up from the bottom (ChatGPT's) can have the
    // newest message first.
    const isAfter = (a, b) => {
      let box = a.parentElement;
      while (box && !box.contains(b)) box = box.parentElement;
      if (!box || a.contains(b) || b.contains(a)) return false;
      return /reverse$/.test(getComputedStyle(box).flexDirection) !== !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    };
    const lastOf = (list) => list.reduce((last, m) => (last && !isAfter(last, m) ? last : m), null);
    // What tells a message from the others also when its element is made anew: the site's own key
    // for it, else how it begins.
    const KEYS = ["data-message-id", "data-chatgpt-search-message-ids", "data-chatgpt-search-unit-key", "data-content-search-unit-key", "data-turn-key", "data-index", "id"];
    const KEYED = `${KEYS.slice(0, -1).map((k) => `[${k}]`)}, .conversation-container[id]`;
    const keyOf = (m) => {
      const e = m.closest(KEYED);
      return e ? KEYS.map((k) => e.getAttribute(k)).find(Boolean) || "" : "";
    };
    const idOf = (m) => keyOf(m) || squash(m.textContent).slice(0, 160);
    const had = new Set(); // the messages this chat already had when you asked
    // your questions here so far: a long answer pushes its own out of the page, so the next time you
    // ask it isn't there to be seen, and must not pass for the new one when it's put back
    const asked = new Set();
    const isOld = (m, old) => old.has(m) || had.has(idOf(m));

    // The answer by its shape, for when the site renamed its answers: every new block after your
    // question (q) that has something written in it (an answer can come in parts, with a tool in
    // between). Written means paragraphs, lists, code…: the site's own lines beside an answer
    // ("Thinking", "Worked for 12s") are bare words in a box. Only in the chat itself: what stands
    // beside that is the chat box, and the line under it ("can make mistakes").
    const WRITTEN = "p, ul, ol, pre, table, blockquote, h1, h2, h3, h4, h5, h6, .katex, .cm-content";
    const written = (r) => (r.matches(WRITTEN) ? [r] : [...r.querySelectorAll(WRITTEN)]).some((e) => !hiddenEl(e) && ![...ancestorsUpTo(e, r)].some(thoughtsName) && toMd(e));
    function guessReply(q, old) {
      const chatBox = composer();
      let scrolls = false;
      for (let a = q, i = 0; a && a !== document.body && i < 8; a = a.parentElement, i++) {
        const box = a.parentElement;
        const last = !!chatBox && box.contains(chatBox);
        scrolls = scrolls || /auto|scroll/.test(getComputedStyle(a).overflowY);
        if (scrolls && (last || !chatBox)) break; // (a chat that scrolls by itself ends there)
        const found = [...box.children].filter((s) => {
          if (old.has(s) || !isAfter(a, s) || (last && !isAfter(s, chatBox))) return false;
          // (not a pop-up, an error banner or a toast: those float, chat turns don't, unless the
          // site places each of its messages itself)
          if (s.matches(EDITABLE) || s.querySelector(EDITABLE) || s.matches('form, nav, aside, footer, [role="alert"], [role="status"], [role="dialog"], [role="alertdialog"]') || !visible(s)) return false;
          const at = getComputedStyle(s).position;
          return !/^(fixed|sticky)$/.test(at) && (at !== "absolute" || getComputedStyle(a).position === "absolute") && written(s);
        });
        if (found.length || last) return found;
      }
      return [];
    }

    // Your question as the chat shows it, once sent: the new elements (none of `old`) outside the
    // chat box that hold the start of what was typed. By its words, so it still works when the site
    // renames its messages. (Spaces and line breaks don't count: sites show them their own way; a
    // short first line can run on into the next element.) All of it, also where each line has an
    // element of its own: the rest of your question isn't the answer.
    function questionShown(head, old) {
      const found = [];
      if (!head) return found;
      const whole = squash(asking);
      const shows = (e) => {
        const says = squash(e.textContent);
        const from = says.indexOf(head);
        let n = 0;
        while (n < whole.length && says[from + n] === whole[n]) n++;
        return n;
      };
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t; t = tw.nextNode()) {
        if (found.length && found.at(-1).contains(t)) continue; // (the rest of it: it can be your whole chat)
        let el = t.parentElement;
        if (!el || old.has(el) || el === document.body || !squash(t.textContent)) continue;
        const says = squash(el.textContent);
        if (!says.includes(head)) el = head.startsWith(says) ? el.parentElement : null;
        if (!el || el === document.body || old.has(el) || el.closest(EDITABLE) || !squash(el.textContent).includes(head)) continue;
        for (let p = el.parentElement; p && p !== document.body && !old.has(p) && shows(p) > shows(el); p = p.parentElement) el = p;
        found.push(el);
      }
      return found;
    }

    // Anything the site shows as an error or a blocking dialog, so we can say what's wrong.
    // (Info panels like ChatGPT's "Temporary chat · This chat won't appear in history" are not problems.)
    const INFO = /temporary chat|won.t appear in history|incognito|memory|personali[sz]e/i;
    const pageProblem = () => {
      const sel = '[role="alert"], [class*="text-token-text-error"], [class*="error" i][class*="text" i], [role="alertdialog"] h2, [role="alertdialog"] p';
      const t = [...document.querySelectorAll(sel)]
        .filter(visible)
        .map((e) => (e.innerText || "").trim())
        .filter((x) => x && !INFO.test(x))
        .join(" · ");
      return t.slice(0, 200);
    };
    // An error the site shows that won't go away by waiting: say so within a second or two.
    const CLEAR_ERROR = /went wrong|error|network|limit|too many|try again|unusual|unavailable|failed|timed out|connection/i;
    // Worth one more try in a fresh chat: a hiccup, not your limits or your login.
    const TRANSIENT = /went wrong|network|error|timed? ?out|connection|failed|unavailable|try again/i;
    const NOT_TRANSIENT = /limit|too many|unusual|upgrade|log ?in|sign ?in|quota|capacity|plan/i;
    const isHiccup = (says) => !!says && TRANSIENT.test(says) && !NOT_TRANSIENT.test(says);
    // A login wall: no chat box, but "Log in" / "Sign in" on screen.
    const LOGIN = /^(log ?in|sign ?in|login|anmelden|se connecter|connexion|iniciar sesión|acceder|accedi|entrar|inloggen|zaloguj się|войти|увійти|ログイン|登录|登入|로그인|fazer login|giriş yap|oturum aç|masuk|đăng nhập|लॉग इन करें|लॉग इन|تسجيل الدخول|ورود|התחברות|logga in|log ind|logg inn|kirjaudu sisään|přihlásit se|prihlásiť sa|bejelentkezés|conectare|σύνδεση|เข้าสู่ระบบ)$/i;
    const loginWall = () =>
      /\/(auth|login|log-in|signin|sign-in)\b/i.test(location.pathname) ||
      (!composer() && [...document.querySelectorAll('a, button, [role="button"]')].some((b) => visible(b) && LOGIN.test(norm(b.innerText))));
    const LOGIN_MSG = `${NAME} wants you to log in. Log in there, then try again.`;
    // A login asked for in a pop-up over the chat (the session ran out while the tab was open).
    const loginAsked = () => loginWall() || dialogs().some((d) => [...d.querySelectorAll('a, button, [role="button"]')].some((b) => visible(b) && LOGIN.test(norm(b.innerText))));

    // A notice that you've used up your messages for now ("You've reached our limit of
    // messages per hour", "You are out of free messages until 5 PM"). Waiting won't help,
    // so it's said at once, in the site's own words. Sites don't mark these as errors, so
    // they're found by what they say. Never the answers, your messages or the sidebar; never
    // words from your own question; and never ChatGPT's "responses will use another model"
    // (it still answers then).
    const LIMIT = /\byou(?:'ve|’ve| have| are| hit| reached)\b.{0,50}\b(?:limit|quota|usage cap)\b|\bout of (?:free )?messages\b|\btoo many (?:requests|messages)\b|\b(?:message|usage|rate) limit (?:reached|exceeded)\b|\breached (?:our|your|the) (?:\S+ ){0,4}limit\b/i;
    const SOFT_LIMIT = /another model|will use|switch/i;
    // Or a notice that the question is longer than the site takes: then Margin asks with less of
    // the chat. (Never "this is taking too long".)
    const TOO_LONG = /\b(?:message|text|input|prompt|question|conversation|content)\b[^.]{0,60}\btoo (?:long|large)\b|\b(?:exceeds?|over|above)\b.{0,40}\b(?:length|characters?|tokens?)\b|\bmaximum (?:message )?length\b|zu lang\b|trop long\b|demasiado larg|muito long|troppo lung|\bte lang\b|za długi|слишком длин|çok uzun|过长|過長|太长|太長|長すぎ|너무 [길깁]/i;
    let asking = ""; // the question being asked now (its words never count as a notice)
    let limitAt = 0;
    let limitSeen = "";
    let longSeen = false;
    const saysTooLong = () => (limitNotice(), longSeen);
    // The short texts on the page that `could` be one (never an answer, your question or the sidebar), until `take` takes one
    // (old: what doesn't count, and isn't part of one)
    const notices = (could, take, old = new WeakSet()) => {
      const skip = `${SITE.replies}, ${SITE.users}, ${EDITABLE}, nav, aside, margin-notes, script, style, noscript, template`;
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t; t = tw.nextNode()) {
        if (!could(t.textContent)) continue;
        let el = t.parentElement;
        if (!el || old.has(el) || el.closest(skip)) continue;
        if (t.length > 25 && asking.includes(norm(t.textContent))) continue; // a line of your own question
        // the whole notice: the largest wrapper around it (a few levels up) that is still short
        // and holds nothing else (no chat messages, no sidebar)
        for (let i = 0, p = el.parentElement; i < 4 && p && p !== document.body && !old.has(p) && p.textContent.length <= 2000 && norm(p.innerText).length <= 300 && !p.querySelector(skip.replace(`${EDITABLE}, `, "")); i++, p = p.parentElement) el = p;
        const s = norm(el.innerText);
        if (!s || !visible(el) || asking.includes(s)) continue;
        const taken = take(s, el);
        if (taken) return taken;
      }
      return "";
    };
    const limitNotice = () => {
      if (Date.now() - limitAt < 400) return limitSeen; // (looked a moment ago)
      limitAt = Date.now();
      longSeen = false;
      return (limitSeen = notices(
        (x) => /limit|messages|requests|quota/i.test(x) || (x.length < 300 && TOO_LONG.test(x)),
        (s) => (TOO_LONG.test(s) ? void (longSeen = true) : LIMIT.test(s) && !SOFT_LIMIT.test(s) ? s.slice(0, 200) : "")
      ));
    };
    // The same where the site speaks another language: only the word for it is known, not whether an answer still
    // comes ("another model answers until 4 PM"). So it counts only if it's new since you asked, and where nothing comes.
    const LIMIT_WORD = /l[ií]mi(?:t|et)|лимит|ліміт|上限|限制|한도|제한|sınır|\bbatas\b|giới hạn|सीमा|الحد الأقصى|حد الاستخدام|מגבל|όριο|gräns|grænse|grense|korlát|ขีดจำกัด/i;
    let before = null; // what was on the page before your question went out
    const limitWord = () => (before ? notices((x) => x.length < 300 && LIMIT_WORD.test(x), (s, el) => !SOFT_LIMIT.test(s) && { s: s.slice(0, 200), el }, before) : "");
    // What people read when it fails: one short line. (The button under it says "Try again".)
    const quote = (said) => (said.length > 110 ? `"${said.slice(0, 109).trimEnd()}…"` : `"${said}"`);
    const limitMsg = (said) => `${NAME} says you've hit a limit: ${quote(said)}`;
    // typed but never sent: most likely the site changed its chat box or its Send button
    const NOT_SENT = `Margin couldn't ask ${NAME}. Try again, or ask in the main chat.`;
    const NO_BOX = `Margin couldn't find the chat box on ${NAME}. Open ${NAME} to see, then try again.`;
    // More than the site takes: the page that asked tries again with less of the chat (askHelper)
    const tooMuch = (id) => post({ id, error: `That's too long for ${NAME}. Ask in the main chat.`, step: "length", tooLong: true });
    const SILENT = `${NAME} stopped answering. Try again.`;
    // says: when neither the site nor the page shows what's wrong. details: for whoever looks into
    // it (in the console of Margin's tab)
    // word: the notice with the word "limit" in it, if that's what ended the wait
    const fail = (id, says = SILENT, details = "", word = "") => {
      if (details) console.info(`Margin: ${details}`);
      if (saysTooLong()) return tooMuch(id);
      if (loginAsked()) return post({ id, error: LOGIN_MSG, step: "login" });
      const seen = pageProblem();
      const limit = (seen && LIMIT.test(seen) && !SOFT_LIMIT.test(seen) && seen) || limitNotice() || word;
      if (limit) return post({ id, error: limitMsg(limit), step: "limit" });
      const transient = isHiccup(seen);
      post({ id, error: seen ? `${NAME} says: ${quote(seen)}` : says, step: "failed", transient });
    };

    // ---- reading the answer ----
    // HTML of a reply -> light Markdown that Margin renders with its own KaTeX.
    // Every formula comes back as its TeX exactly once ($…$ inline, $$…$$ display):
    // KaTeX keeps the TeX in a MathML annotation beside an aria-hidden HTML copy, Gemini
    // also in data-math. A formula with no TeX kept gives only its visible copy, never
    // both ("x2x2"); one the site couldn't typeset (.katex-error) is its TeX already.
    // Lists keep their numbers and their formulas, tables their cells, links their addresses.
    // Never the site's own UI: buttons, screen-reader labels ("ChatGPT said:"), thinking
    // sections, hidden drafts. (A source's little button becomes a link to it: "[wikipedia.org](…)".)
    const TEX = 'annotation[encoding="application/x-tex"]';
    const SKIP = /^(BUTTON|SVG|STYLE|SCRIPT|TEMPLATE|NOSCRIPT|INPUT|SELECT|TEXTAREA|FORM|NAV|LABEL|MESSAGE-ACTIONS|SOURCES-CAROUSEL|SOURCES-CAROUSEL-INLINE|SOURCE-FOOTNOTE|MODEL-THOUGHTS)$/;
    const UI = '.sr-only, .visually-hidden, .cdk-visually-hidden, [role="toolbar"], [role="menu"], [role="tooltip"], sup[data-turn-source-index], [data-testid*="citation" i], [class*="citation" i], [class*="source-chip" i]';
    const THOUGHTS = /(^|\s)(thoughts?|thinking|reasoning)([-_\s]|$)/i;
    const SAID = /^(chatgpt|gemini|claude|you)( said)?:?$/i;
    // thinking/reasoning sections (but never a wrapper that also holds the answer itself), and
    // Claude's rows about its thinking and searches between the parts of an answer
    const thoughtsName = (n) => THOUGHTS.test(n.tagName.toLowerCase().replace(/-/g, " ")) || THOUGHTS.test(n.getAttribute("class") || "") || THOUGHTS.test(n.getAttribute("data-testid") || "") || n.getAttribute("data-cds") === "TurnStatus";
    const isThoughts = (n) => thoughtsName(n) && !n.querySelector(SITE.body);
    const hiddenEl = (n) => {
      if (!n.isConnected) return false; // (not on a page: nothing to measure)
      const rects = n.getClientRects();
      if (!rects.length) return getComputedStyle(n).display !== "contents";
      return [...rects].every((r) => r.width <= 1 && r.height <= 1); // screen-reader-only text
    };
    const codeBlock = (pre, langHint) => {
      const code = pre.querySelector("code");
      const lang = ((code && code.className.match(/language-([\w+#-]+)/)) || [])[1] || langHint || "";
      let text;
      if (pre.querySelector(".cm-line")) text = [...pre.querySelectorAll(".cm-line")].map((l) => l.textContent).join("\n");
      else {
        // the site's label and Copy button live inside <pre> too: leave them out; a line may end with a <br>
        const c = (code || pre).cloneNode(true);
        c.querySelectorAll("button, [role='button']").forEach((b) => b.remove());
        c.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
        text = c.textContent;
      }
      return `\n\`\`\`${lang}\n${text.replace(/\n$/, "")}\n\`\`\`\n`;
    };
    // Where a link goes, or "" (a web page only). Not by way of Google, and without the note
    // about who sent you; written so nothing in it can end the link early.
    const webUrl = (a) => {
      let to = String(a.getAttribute("href") || "").trim();
      try {
        const u = new URL(to);
        const past = /(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === "/url" && (u.searchParams.get("q") || u.searchParams.get("url"));
        if (past) to = past;
        to = to.replace(/([?&])utm_source=(?:chatgpt\.com|openai|gemini)(&|$)/, (m, a, b) => (b ? a : "")).replace(/[?&]$/, "");
      } catch {
        return "";
      }
      return /^https?:\/\/[^\s/]/i.test(to) ? to.replace(/[\s<>()|"\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`) : "";
    };
    const siteName = (url) => url.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/[/?#:].*$/, "");
    const toMd = (root) => {
      const sources = new Set(); // (a source named once isn't named again)
      const codes = []; // code blocks inside a list item, kept as they are while its spaces are tidied
      let half = false; // inside a formula whose "=" made a heading of it (see H1)
      // two formulas side by side stay two ("$a$ $b$", not "$a$$b$")
      const cat = (parts) => parts.reduce((a, b) => (a.endsWith("$") && b.startsWith("$") ? `${a} ${b}` : a + b), "");
      // c.flow: inside a list item, table cell or heading, where blocks run on in one line
      const math = (t, display, c) => {
        t = String(t || "").trim();
        if (!t) return "";
        if (!display) return `$${t.replace(/\s*\n\s*/g, " ")}$`;
        return c.flow ? ` $$${t}$$ ` : `\n$$${t}$$\n`;
      };
      const walk = (n, c) => {
        if (n.nodeType === 3 && n.textContent.includes("]")) half = false;
        if (n.nodeType === 3) return c.cell ? n.textContent.replace(/\s+/g, " ").replace(/\|/g, "\\|") : n.textContent;
        if (n.nodeType !== 1) return "";
        const tag = n.tagName.toUpperCase();
        if (tag === "INPUT" && n.type === "checkbox" && c.item) return n.checked ? "[x] " : "[ ] ";
        if (SKIP.test(tag)) return "";
        if (n.hasAttribute("data-math")) return math(n.getAttribute("data-math"), n.matches(".math-block, div"), c);
        if (n.matches(".katex-display, .katex")) {
          const a = n.querySelector(TEX);
          if (a) return math(a.textContent, n.matches(".katex-display") || !!n.closest(".katex-display"), c);
          return (n.querySelector(".katex-html") || n).textContent;
        }
        if (n.matches(".katex-error")) return math(n.textContent, !!n.closest(".katex-display"), c);
        if (n !== root && (n.matches(UI) || n.getAttribute("role") === "button" || isThoughts(n) || hiddenEl(n))) {
          const a = n.matches("a[href]") ? n : n.querySelector("a[href]");
          const url = a && !isThoughts(n) && !hiddenEl(n) && webUrl(a);
          if (!url || sources.has(url)) return "";
          sources.add(url);
          return ` [${siteName(url)}](${url})`;
        }
        if (tag === "DETAILS" && THOUGHTS.test(norm(n.querySelector("summary") && n.querySelector("summary").textContent).replace(/^show /i, ""))) return "";
        const inner = (cc = c) => cat([...n.childNodes].map((k) => walk(k, cc)));
        const flow = { ...c, flow: true };
        const wrap = (m) => {
          const x = inner().match(/^(\s*)([\s\S]*?)(\s*)$/);
          return x[2] ? `${x[1]}${m}${x[2]}${m}${x[3]}` : x[0];
        };
        const block = (pre, hint) => {
          const t = codeBlock(pre, hint);
          return c.item ? `\u0001${codes.push(t.trim().replace(/^/gm, c.item)) - 1}\u0001` : t;
        };
        // Gemini's code blocks: a header with the language and a Copy button, then the <pre>
        if ((tag === "CODE-BLOCK" || n.classList.contains("code-block")) && n.querySelector("pre")) {
          const hint = norm((n.querySelector('.code-block-decoration, [class*="code-block-header" i], [class*="decoration" i]') || {}).textContent).split(" ")[0];
          return block(n.querySelector("pre"), /^[\w+#.-]{1,20}$/.test(hint) ? hint.toLowerCase() : "");
        }
        // ChatGPT's code (since autumn 2026): an editor in a box, the language and a Copy button above it
        const code = n.matches(".cm-editor") ? n : n.matches("[data-code-block]") ? n.querySelector(".cm-editor, pre") : [...n.children].find((k) => k.matches(".cm-editor"));
        if (code) {
          const head = n.cloneNode(n !== code);
          head.querySelectorAll(".cm-editor, pre, button, [role='button']").forEach((e) => e.remove());
          const hint = norm(head.textContent).split(" ")[0];
          if (!head.querySelector(WRITTEN)) return block(code, /^[\w+#.-]{1,20}$/.test(hint) ? hint.toLowerCase() : "");
        }
        switch (tag) {
          case "P":
            // (a point's second paragraph stays one)
            if (c.item && n.matches("li > :not(input) ~ p") && norm(n.textContent)) return `\n\n${c.item}${inner()} `;
            return c.flow ? ` ${inner()} ` : `\n${inner()}\n`;
          case "BLOCKQUOTE":
            return c.flow ? ` ${inner()} ` : `\n${inner().trim().replace(/\n{3,}/g, "\n\n").replace(/^/gm, "> ")}\n`;
          case "A": {
            const url = webUrl(n);
            const words = inner().replace(/\s+/g, " ").trim();
            if (!url || !words || c.link) return words;
            if (n.textContent.trim() === n.getAttribute("href").trim()) return url;
            return `[${cat([...n.childNodes].map((k) => walk(k, { ...c, flow: true, link: true }))).replace(/\s+/g, " ").trim().replace(/\[/g, "(").replace(/\]/g, ")")}](${url})`;
          }
          case "UL":
          case "OL": {
            const depth = c.depth || 0;
            let num = parseInt(n.getAttribute("start") || "1", 10);
            if (!Number.isFinite(num)) num = 1;
            const items = [...n.children]
              .filter((li) => li.tagName.toUpperCase() === "LI")
              .map((li) => {
                const item = "  ".repeat(depth) + (tag === "OL" ? "   " : "  "); // where the rest of the point's lines start
                const body = cat([...li.childNodes].map((k) => walk(k, { ...c, flow: true, cell: false, depth: depth + 1, item })))
                  .replace(/(?<=\S)[^\S\n]+/g, " ")
                  .trim();
                return `\n${"  ".repeat(depth)}${tag === "OL" ? `${num++}.` : "-"} ${body}`;
              });
            return depth ? items.join("") : `\n${items.join("")}\n`;
          }
          case "LI":
            if (n === root) return inner(); // (a whole message: some sites list them)
            return `\n- ${inner(flow).replace(/(?<=\S)[^\S\n]+/g, " ").trim()}`;
          case "TABLE": {
            const rows = [...n.querySelectorAll("tr")].filter((r) => r.closest("table") === n);
            if (!rows.length) return inner();
            const cell = { ...c, flow: true, cell: true };
            const lines = rows.map((r) => `| ${[...r.children].map((td) => cat([...td.childNodes].map((k) => walk(k, cell))).replace(/\s+/g, " ").trim()).join(" | ")} |`);
            const cols = Math.max(...rows.map((r) => r.children.length), 1);
            return `\n${lines[0]}\n|${" --- |".repeat(cols)}\n${lines.slice(1).join("\n")}\n`;
          }
          case "STRONG":
          case "B":
            return wrap("**");
          case "EM":
          case "I":
            return wrap("*");
          case "DEL":
          case "S":
          case "STRIKE":
            return wrap("~~");
          case "SUB":
          case "SUP": {
            const t = inner(flow).trim();
            return t && t.length <= 12 && !/[<>$]/.test(t) ? `<${tag.toLowerCase()}>${t}</${tag.toLowerCase()}>` : t;
          }
          case "CODE":
            return n.closest("pre") ? n.textContent : `\`${n.textContent}\``;
          case "PRE":
            return block(n);
          case "H1":
          case "H2":
          case "H3":
          case "H4":
          case "H5":
          case "H6": {
            const t = inner(flow).trim();
            if (SAID.test(norm(t))) return ""; // "ChatGPT said:", a label for screen readers
            // (no heading: a line that's only "=" or "-" in a formula the page didn't typeset, "[ m\ddot q")
            if (half || /^\[(?:\s|[^\]]*\\[A-Za-z])[^\]]*$/.test(t)) return (half = true), `\n${t}\n${tag === "H1" ? "=" : "-"}\u0002`;
            return c.flow ? `**${t}**` : `\n**${t}**\n`;
          }
          case "BR":
            return c.cell ? "<br>" : c.flow ? " " : "\n";
          case "HR":
            return c.flow ? " " : "\n\n---\n\n";
          default:
            return inner();
        }
      };
      return walk(root, {})
        .replace(/\u0002\s*/g, "\n")
        .replace(/[^\S\n]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .replace(/\s*\u0001(\d+)\u0001[^\S\n]*(\n*)/g, (m, i, after) => `\n${codes[i]}\n${after.length > 1 ? "\n" : ""}`)
        .trim()
        .replace(/^(\*\*)?(chatgpt|gemini|claude) said:?(\*\*)?\s*/i, "");
    };
    // The answer's text: every body in it (a turn can hold several parts), not the site's UI.
    function mdOf(r) {
      const found = [...r.querySelectorAll(SITE.body)].filter((b) => visible(b) && ![...ancestorsUpTo(b, r)].some(thoughtsName));
      const top = found.filter((b) => !found.some((o) => o !== b && o.contains(b)));
      return (top.length ? top : written(r) ? [r] : []).map(toMd).filter(Boolean).join("\n\n");
    }
    function* ancestorsUpTo(b, r) {
      for (let a = b.parentElement; a && a !== r; a = a.parentElement) yield a;
    }

    // ---- typing and sending ----
    // Pop-ups a fresh page sometimes opens over the chat box (what's new, tips,
    // the temporary-chat explainer). Close them the way you would: their close
    // button, or Esc. Never "Accept"/"Continue"-style buttons.
    const CLOSE = /^(close|dismiss|got it|ok|okay|not now|maybe later|no thanks|skip|done|×|✕)$/i;
    const dialogs = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [data-testid*="modal" i]')].filter(visible);
    async function clearBlockers() {
      for (let i = 0; i < 3; i++) {
        const open = dialogs();
        if (!open.length) return i > 0;
        for (const d of open) {
          const btn = [...d.querySelectorAll("button")].find((b) => CLOSE.test((b.innerText || "").trim()) || /^(close|dismiss)/i.test(b.getAttribute("aria-label") || ""));
          if (btn) btn.click();
          else for (const t of [document.activeElement, d, document.body]) t && t.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
        }
        await waitFor(() => open.every((d) => !d.isConnected || !visible(d)), 400);
      }
      return true;
    }

    const enabledSend = () => {
      const b = sendBtn();
      return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" ? b : null;
    };
    const LONG_LINES = 20;
    // Send stays off with all of the question in the box. Is it too long? The site says so, or
    // Send turns on for something short put in the same way. (Leaves the box empty then.)
    // On a slow page it may only have been late: with the question back in, it stays on.
    const LONG = "too long";
    async function isTooLong(put, again) {
      const b = !saysTooLong() && sendBtn();
      if (b === null || (b && enabledSend())) return false;
      put("?");
      if (b) {
        if (!(await waitFor(enabledSend, 700, 50))) return false;
        again();
        await waitFor(saysTooLong, 2500, 100);
        if (!saysTooLong() && enabledSend()) return false;
      }
      put("");
      return true;
    }
    async function typeInto(box, text) {
      box.focus();
      if (box.tagName === "TEXTAREA") {
        // Typing for real first (frameworks that ignore a quietly set value still see this),
        // then setting the value the way React expects. Either counts once Send turns on.
        const on = () => waitFor(() => (saysTooLong() ? "no" : box.value && (enabledSend() || !sendBtn()) ? "yes" : null), 1500, 100).then((r) => r === "yes");
        box.select();
        document.execCommand("insertText", false, text);
        if (box.value === text && (await on())) return "typed";
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
        const put = (t) => {
          set.call(box, t);
          box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: t }));
          box.dispatchEvent(new Event("change", { bubbles: true }));
        };
        if (await isTooLong(put, () => put(text))) return LONG;
        put(text);
        return (await on()) ? "set" : box.value ? "text-but-no-send-button" : "nothing";
      }
      // The editor has really taken the text once the site enables its Send button. With no
      // Send button Margin can recognise, text that stays in the box a moment is enough; an
      // editor that dropped the text gets the next way at once, not after seconds.
      const taken = () => {
        const t0 = Date.now();
        return waitFor(() => {
          const has = !!boxText(box);
          if (has && saysTooLong()) return LONG;
          if (has && enabledSend()) return "yes";
          if (Date.now() - t0 < 300) return null;
          if (!has) return "empty";
          return sendBtn() ? null : "yes"; // a Send button that stays off: give it the full 2 s
        }, 2000, 100).then((r) => r === "yes");
      };
      const clear = () => {
        getSelection().selectAllChildren(box);
        document.execCommand("delete", false);
      };
      // 0) A long question (the first one of a note takes your chat along) goes in all at once,
      // as the paragraphs these editors keep themselves (ChatGPT's ProseMirror, Gemini's Quill).
      // The browser's own typing lays it down line by line, with two events for every line, and
      // the page does its work after each: with a long chat that's thousands, seconds in which the
      // tab does nothing else, and with several questions at once on Gemini so long that Margin
      // took the tab for lost.
      const lines = text.split(/\r\n?|\n/);
      if (lines.length > LONG_LINES) {
        const put = (...lines) => {
          const all = document.createDocumentFragment();
          for (const l of lines) {
            const p = document.createElement("p");
            p.append(l || document.createElement("br"));
            all.append(p);
          }
          box.replaceChildren(all);
          getSelection().selectAllChildren(box);
          getSelection().collapseToEnd();
          box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
        };
        put(...lines);
        // (an editor that didn't keep it, or only a part of it, gets it typed instead)
        const kept = await taken();
        const whole = squash(box.textContent).length >= 0.9 * squash(text).length;
        if (kept && whole) return "put in";
        if (whole && (await isTooLong(put, () => put(...lines)))) return LONG;
        if (whole && enabledSend() && squash(box.textContent).length >= 0.9 * squash(text).length) return "put in";
        clear();
      }
      // 1) the normal way editors receive typing
      getSelection().selectAllChildren(box);
      document.execCommand("insertText", false, text);
      if (await taken()) return "typed";
      // 2) a paste, which ProseMirror-style editors always handle
      clear();
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      if (await taken()) return "pasted";
      // 3) last resort
      if (!boxText(box)) box.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data: text, bubbles: true, cancelable: true }));
      return (await taken()) ? "input" : boxText(box) ? "text-but-no-send-button" : "nothing";
    }
    const pressEnter = (box) => {
      box.focus();
      for (const type of ["keydown", "keypress", "keyup"]) box.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    };
    // ChatGPT (late 2026) ignores a Send click, a form submit or an Enter made by a script:
    // only a real key press sends. So Margin's background part presses the keys for real
    // through the browser (a space at the end of the question, then Enter), the way a person
    // would. The browser shows "Margin started debugging this browser" for a second meanwhile.
    async function realKeys(box, click) {
      box.focus();
      if (box.tagName === "TEXTAREA") box.setSelectionRange(box.value.length, box.value.length);
      else getSelection().selectAllChildren(box), getSelection().collapseToEnd();
      const r = await chrome.runtime.sendMessage({ type: "gpt-real-keys", click }).catch((e) => ({ error: String(e && e.message) }));
      return r && r.ok ? (click ? "a real click" : "real keys") : `real keys failed (${(r && r.error) || "no answer"})`;
    }
    // On ChatGPT real keys go first: every other way costs seconds, and ChatGPT ignores them now.
    // (Where the browser can't press keys for an extension, Firefox, that's known at once.)
    const realKeysFirst = SITE_NAME === "chatgpt";

    let busy = Promise.resolve();
    const working = new Set(); // questions this tab has (waiting or being answered)
    let askedHere = false; // a question was sent from this page: it's no longer a fresh chat
    // the chat box, or a clear "log in" if the site shows a login wall for a moment instead,
    // or "nobox" when the page has finished loading for a while and still has no chat box
    // (the site changed its page, or shows something else): said in seconds, not after ms
    let loadedAt = document.readyState === "complete" ? Date.now() : 0;
    if (!loadedAt) addEventListener("load", () => (loadedAt = Date.now()), { once: true });
    const NO_BOX_MS = 12000;
    // the chat box, noting since when it has been the same one
    let boxSeen = null;
    let boxSince = 0;
    const steadyBox = () => {
      const c = composer();
      if (c !== boxSeen) {
        boxSeen = c;
        boxSince = Date.now();
      }
      return c;
    };
    const composerOrLogin = (ms) => {
      let loginSince = 0;
      const since = Date.now(); // (a chat box gone for a moment while the site redraws is fine)
      return waitFor(() => {
        const c = steadyBox();
        if (c) return c;
        if (loginWall() || loginAsked()) {
          loginSince = loginSince || Date.now();
          if (Date.now() - loginSince > 2500) return "login";
        } else loginSince = 0;
        if (loadedAt && Date.now() - Math.max(loadedAt, since) > NO_BOX_MS) return "nobox";
        return null;
      }, ms);
    };

    // ---- a picture, pasted in like you would ----
    // A question about a picture on a website: the picture goes into the chat box the way you'd
    // put it there (paste it, else the site's own "add a file" input, else drop it on the box),
    // and Margin waits for the site to show it and finish uploading it before sending. If the
    // site never takes it, the question says the picture couldn't be attached.
    const fileOf = (image) => {
      const b64 = String(image.data || "").split(",")[1] || "";
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new File([u8], image.name || "picture.png", { type: image.type || "image/png" });
    };
    // where the site shows what you've attached: the chat box's form (or the box's surroundings)
    const attachScope = (box) => {
      const f = box.closest("form, fieldset");
      if (f) return f;
      let p = box;
      for (let i = 0; i < 5 && p.parentElement && p.parentElement !== document.body; i++) p = p.parentElement;
      return p;
    };
    const ATTACHED = 'img, canvas, [data-testid*="attachment" i], [data-testid*="file" i], [class*="attachment" i], [class*="thumbnail" i], [aria-label*="remove" i]';
    const UPLOADING = '[role="progressbar"], [aria-busy="true"], .animate-spin, [class*="spinner" i], [class*="uploading" i], [class*="loading" i]';
    const attachedCount = (scope) => [...scope.querySelectorAll(ATTACHED)].filter(visible).length;
    async function attachPicture(box, image) {
      let file;
      try {
        file = fileOf(image);
      } catch {
        return null;
      }
      const scope = attachScope(box);
      const before = attachedCount(scope);
      const files = () => {
        const dt = new DataTransfer();
        dt.items.add(file);
        return dt;
      };
      const ways = [
        () => {
          box.focus();
          box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files(), bubbles: true, cancelable: true }));
          return "paste";
        },
        () => {
          const inputs = [...scope.querySelectorAll('input[type="file"]'), ...document.querySelectorAll('input[type="file"]')].filter((i) => !i.disabled);
          const input = inputs.find((i) => /image/i.test(i.accept || "")) || inputs.find((i) => !i.accept || /\*/.test(i.accept));
          if (!input) return null;
          input.files = files().files;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
          return "file input";
        },
        () => {
          const dt = files();
          for (const type of ["dragenter", "dragover", "drop"]) box.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
          return "drop";
        },
      ];
      // (something already busy-looking in the box isn't our upload: only new ones are waited for)
      const busyBefore = new Set([...scope.querySelectorAll(UPLOADING)].filter(visible));
      const uploaded = async (how) => {
        // shown: now wait for it to finish uploading (at most 25 s)
        await pause(150);
        await waitFor(() => ([...scope.querySelectorAll(UPLOADING)].some((el) => visible(el) && !busyBefore.has(el)) ? null : "done"), 25000, 150);
        return how;
      };
      let tried = null;
      for (const way of ways) {
        // a slow earlier try that shows up now counts: never put the picture in twice
        if (tried && attachedCount(scope) > before) return uploaded(tried);
        const how = way();
        if (!how) continue;
        tried = how;
        // (the paste, which usually works, is given longer: trying the next way too soon could
        // put the picture in twice)
        if (await waitFor(() => (attachedCount(scope) > before ? "shown" : null), how === "paste" ? 6000 : 3500, 100)) return uploaded(how);
      }
      // the last try, given a little longer
      if (tried && (await waitFor(() => (attachedCount(scope) > before ? "shown" : null), 1500, 100))) return uploaded(tried);
      return null;
    }

    // A long answer that came at once has pushed your question out of the page before it was seen, and
    // on a page with names Margin doesn't know nothing else says where the answer starts: look()
    // goes up to it, a bit at a time, and back() to the end again, where it's written.
    const goUp = (head, old) => {
      let box = null; // the one the chat scrolls in
      let steps = 0;
      let at = Date.now();
      const to = (top) => {
        box.scrollTop = top;
        box.dispatchEvent(new Event("scroll")); // (a background tab isn't told about scrolling)
      };
      return {
        look() {
          const now = Date.now();
          if (steps >= 30 || now - at < (steps ? 150 : 600) || (!document.hidden && stopBtn())) return;
          at = now;
          if (questionShown(head, old).some((e) => !offLimits(e))) return;
          if (!box || !box.isConnected) {
            box = null;
            // (from the end: the line under the chat box is new too, but it's in no such box)
            for (const e of [...document.querySelectorAll(WRITTEN)].reverse()) {
              if (old.has(e) || offLimits(e) || e.closest(EDITABLE)) continue;
              box = scrollers(e).find((b) => b.clientHeight > innerHeight * 0.4 && b.scrollHeight > b.clientHeight + 40);
              if (box) break;
            }
          }
          if (!box) return;
          steps++;
          to(box.scrollTop - box.clientHeight * 0.8);
        },
        back() {
          if (steps && box) to(box.scrollHeight);
          steps = 0;
        },
      };
    };

    // wantUrl: report the address of the chat we answered in, so you can open it later.
    // image: a picture to put in with the question ({ data, type, name, swap: [line, line if it can't] }).
    async function ask(id, prompt, wantUrl, image) {
      asking = norm(prompt);
      before = null;
      let box = await composerOrLogin(20000);
      if (box === "login") return post({ id, error: LOGIN_MSG, step: "login" });
      if (!box || box === "nobox") {
        const said = limitNotice();
        return post({ id, error: said ? limitMsg(said) : NO_BOX, step: said ? "limit" : "loading" });
      }
      // A page that has only just loaded can still swap its chat box for the real one while it
      // starts up (what was typed in the first one is lost). So the box must have stayed the
      // same for a moment (at most 4 s more; a tab loaded ahead of time is long past that).
      box = (await waitFor(() => {
        frame();
        const c = steadyBox();
        return c && document.readyState === "complete" && Date.now() - boxSince >= 700 ? c : null;
      }, 4000)) || composer() || box;
      const hadPopup = await clearBlockers();
      if (image && image.data && !(await attachPicture(box, image))) {
        // the site didn't take the picture: the question says so, and so will the note
        if (Array.isArray(image.swap)) prompt = prompt.split(image.swap[0]).join(image.swap[1]);
        asking = norm(prompt);
        post({ id, noPicture: true });
      }
      const stopBefore = !!stopBtn();
      const t0 = Date.now();
      const secs = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
      const rest = () => byBox().forEach((b) => atRest.add(label(b)));
      atRest.clear();
      rest();
      let typed = await typeInto(box, prompt);
      rest(); // (with Send)
      // (a site that keeps only the start of a long question: yours is at its end)
      const got = squash(box.tagName === "TEXTAREA" ? box.value : box.textContent).length;
      if (typed === LONG || (got && prompt.length > 2000 && got < 0.8 * squash(prompt).length)) return tooMuch(id);
      if (!boxText(box)) return fail(id, NOT_SENT, `typing: ${typed}`);
      const head = squash(prompt).slice(0, 24);
      if (chatNow()) homeIs(id, chatNow(), lastAsked()); // (a follow-up)
      else homes.delete(id);
      // everything on the page now is "before": the answer will be new
      const old = (before = new WeakSet(document.body.querySelectorAll("*")));
      for (const m of messages(`${SITE.users}, ${SITE.replies}`)) had.add(idOf(m));
      for (const k of asked) had.add(k);
      // Sent: the site shows your question in the chat, starts an answer or puts up its Stop
      // button. (An emptied chat box alone isn't proof: a page still starting up can swap its
      // chat box for a new, empty one, and then nothing was sent.)
      let lookedAt = 0;
      const shown = () => {
        if (messages(`${SITE.users}, ${SITE.replies}`).some((m) => !isOld(m, old)) || (!stopBefore && !!stopBtn())) return true;
        if (Date.now() - lookedAt < 300) return false; // (the slow look, a few times a second)
        lookedAt = Date.now();
        return questionShown(head, old).length > 0;
      };
      // the question still sits in the chat box, not sent
      const inBox = () => {
        const c = composer();
        const t = c ? (c.tagName === "TEXTAREA" ? c.value : c.textContent) || "" : "";
        return !!t.trim() && (squash(t).includes(head.slice(0, 16)) || t.length >= prompt.length / 2);
      };
      // The ways to send, in order. On ChatGPT a real Enter, then a real click on Send, then
      // (after closing any pop-up) a real Enter again: it ignores a Send that a script makes, so
      // when the first Enter came too early (the page still starting up, a pop-up over the box)
      // only another real one can still send. Then the Send button, the form, a scripted Enter,
      // and Send again after closing a pop-up. Each way waits for proof before the next one: the
      // first up to 5 s (a background tab runs slowly, and a sent question can take a moment to
      // show), the others a few seconds. The next way is only tried while the question is still
      // in the box, so it's never sent twice; and the tab never loads another page to send it.
      const now = () => composer() || box;
      const real = realKeysFirst
        ? [
            () => realKeys(now()),
            () => {
              const b = enabledSend();
              if (!b) return null;
              // (a click lands only inside the tab's window: bring the button into it first)
              b.scrollIntoView({ block: "nearest", inline: "nearest" });
              const r = b.getBoundingClientRect();
              return r.width && r.bottom > 0 && r.top < innerHeight ? realKeys(now(), { x: r.left + r.width / 2, y: r.top + r.height / 2 }) : null;
            },
            async () => (await clearBlockers(), realKeys(now())),
          ]
        : [];
      const ways = [
        ...real,
        () => enabledSend() && (enabledSend().click(), "button"),
        () => {
          const f = now().closest("form");
          // (a form that posts to another address is left alone; a submission that would reload
          // this page is stopped, see the "submit" listener above)
          return f && f.requestSubmit && !f.getAttribute("action") && (f.requestSubmit(), "form");
        },
        () => (pressEnter(now()), "enter"),
        async () => (await clearBlockers()) && enabledSend() && (enabledSend().click(), "button after closing a pop-up"),
      ];
      const up = goUp(head, old);
      const tries = [];
      let sent = false;
      let retyped = false;
      let noRealKeys = false;
      for (let i = 0; i < ways.length; ) {
        if (noRealKeys && i < real.length) {
          i++;
          continue;
        }
        const how = await ways[i]();
        if (!how) {
          i++;
          continue;
        }
        tries.push(`${how} at ${secs()}`);
        if (/failed/.test(how)) {
          noRealKeys = true; // (the browser can't press keys here: on to the other ways at once)
          i++;
          continue;
        }
        const r = await waitFor(() => (saysTooLong() ? "long" : shown() ? "shown" : inBox() ? null : "gone"), tries.length === 1 ? 5000 : 3000);
        if (r === "long") return tooMuch(id);
        if (r === "shown") {
          sent = true;
          break;
        }
        if (r === "gone") {
          // the box emptied: a sent question shows up at once, so wait a little for it
          if (await waitFor(() => shown() || (up.look(), null), 4000)) {
            sent = true;
            break;
          }
          const swapped = !box.isConnected || (!!composer() && composer() !== box);
          if (retyped || !swapped) {
            // The same box emptied (the site took the question, it just doesn't show yet), or it
            // was swapped twice: take it as sent, never type it twice (the wait for the answer
            // says if nothing comes).
            tries.push(`no sign of it at ${secs()}`);
            sent = true;
            break;
          }
          // Nothing showed up and the page has a new chat box (it was still starting up): the
          // question went with the old one. Type it again, once, and send it the same way.
          retyped = true;
          const again = await composerOrLogin(5000);
          if (!again || typeof again === "string") break;
          box = again;
          typed = await typeInto(box, prompt);
          tries.push(`typed again (${typed}) at ${secs()}`);
          if (!boxText(box)) break;
          continue;
        }
        i++; // still in the box: the next way
      }
      if (!sent) return fail(id, NOT_SENT, `editor: ${typed}; tried: ${tries.join(", ") || "no Send button"}${hadPopup ? "; closed a pop-up" : ""}`);
      askedHere = true;
      post({ id, sent: true });
      if (document.activeElement === box) box.blur();
      return readReply(id, wantUrl, head, old, up, prompt);
    }

    const chatUrlNow = () => (/\/(c|chat|app)\/[0-9a-z-]{8,}/i.test(location.pathname) ? location.origin + location.pathname : null);

    // How long an answer may take: as long as the site shows it's working on it (some models think
    // for many minutes). NO_START_MS: no word and no sign of work, no Stop button, and nothing in
    // the chat changes. HANG_MS: its Stop button is up, but nothing has changed for so long that
    // it must hang. READ_MS: all in all (Margin's background part gives up a little later).
    const NO_START_MS = 30000;
    const HANG_MS = 10 * 60000;
    const READ_MS = 30 * 60000;
    const AWAY_MS = 10000; // what was read isn't in the page any more, and doesn't come back
    // the boxes a message scrolls in
    const scrollers = (m) => {
      const list = [];
      for (let p = m.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) || p === document.scrollingElement) list.push(p);
      return list;
    };
    // head: the start of what was typed; old: what was on the page before sending
    // TeX that the page hasn't typeset (yet), the first of it: in a fresh tab the part that does it
    // comes late. "" if there is none.
    const rawTex = (t) => (t.replace(/```[^]*?```|`[^`\n]*`|\$\$[^]*?\$\$|\$[^$\n]*\$/g, (m) => " ".repeat(m.length)).match(/^[^]*?\\[A-Za-z]{2}/) || [""])[0];
    // Is this the chat your question went to? You may open another one in this tab: its answers aren't
    // yours. By the id in its address, once it has one (homes: reqId -> id); a temporary chat has none:
    // then your question has to be in it (its first words, and yours: Margin's questions all start the
    // same).
    const homes = new Map();
    const homeIs = (id, here, last) => homes.get(id) === here || (homes.set(id, here), post({ id, home: here, last })); // (Margin's background part knows it too, if the page goes)
    const chatNow = () => (chatUrlNow() || "").split("/").pop();
    const bare = (s) => String(s || "").replace(/[^\p{L}\p{N}]/gu, ""); // (a site may show **bold** or `code` as such)
    const holds = (prompt, closely) => {
      const [, own] = String(prompt || "").split("My question about that part:");
      const says = [bare(prompt).slice(0, 24), closely ? bare(own).slice(0, 40) : ""];
      return !says[0] || messages(SITE.users).some((m) => ((t) => says.every((x) => t.includes(x)))(bare(m.textContent)));
    };
    const lastAsked = () => bare((lastOf(messages(SITE.users)) || {}).textContent).slice(0, 5000); // the newest question in the chat (all of it: Margin's own words can come first)
    let doubt = 0; // since when it doesn't seem to be (nothing is read meanwhile)
    const strayed = (id, prompt, wantUrl) => {
      const here = chatNow();
      doubt = here && here !== homes.get(id) ? doubt : 0;
      if (!here || here === homes.get(id)) return false;
      if (homes.has(id)) return true;
      const own = wantUrl || /temporary|incognito/.test(location.search); // (one that has an address)
      if (userMsgs() > 0 && !holds(prompt, !own)) return Date.now() - (doubt = doubt || Date.now()) > 1000;
      doubt = 0;
      if (own) homeIs(id, here);
      return false;
    };
    async function readReply(id, wantUrl, head, old, up = goUp(head, old), prompt = "") {
      // your question in the chat: the one message of yours that's new (if you asked the same
      // before, the last one with its words)
      const question = () => {
        const mine = messages(SITE.users).filter((m) => !old.has(m));
        const says = (m) => !head || squash(m.textContent).includes(head);
        const fresh = mine.filter((m) => !isOld(m, old));
        const q = lastOf(fresh.filter(says)) || lastOf(fresh) || lastOf(mine.filter((m) => !keyOf(m) && says(m)));
        if (q) asked.add(idOf(q));
        return q;
      };
      // The answer: the site's own reply blocks after your question. When that has left the page
      // (a long answer pushes it out), so has everything before it: the replies that weren't there
      // when you asked. Else one found by its shape.
      const mine = new WeakSet();
      let guessed = [];
      let guessedAt = 0;
      const targets = () => {
        const q = question();
        const known = replies().filter((r) => (q ? isAfter(q, r) : mine.has(r) || !isOld(r, old)));
        for (const r of known) mine.add(r);
        if (known.length) return known;
        if (Date.now() - guessedAt > 120 || guessed.some((g) => !g.isConnected)) {
          guessedAt = Date.now();
          const at = q || lastOf(questionShown(head, old).filter((e) => !offLimits(e)));
          const found = at ? guessReply(at, old) : [];
          guessed = found.length ? found : guessed.filter((g) => g.isConnected);
        }
        return guessed;
      };
      // How long nothing in the chat has changed: not a word, nor the line that says what the model
      // is doing ("Thinking for 40 s"). The chat box doesn't count. (Looked at once a second.)
      let was = "";
      let movedAt = Date.now();
      let checkedAt = 0;
      const still = () => {
        const now = Date.now();
        if (now - checkedAt >= 1000) {
          checkedAt = now;
          const box = composer();
          const form = box && box.closest("form");
          const is = (document.querySelector("main") || document.body).textContent.replace(form ? form.textContent : "", () => "");
          if (is !== was) [was, movedAt] = [is, now];
        }
        return now - movedAt;
      };
      // 1) the answer starts (or the site says something's wrong, says you've hit a limit,
      // or wants a login). While the site is working on it, it's waited for; with no sign of
      // work at all, 30 s is plenty.
      let problemSince = 0;
      let limitSince = 0;
      const askedAt = Date.now();
      const started = await waitFor(() => {
        if (strayed(id, prompt, wantUrl)) return "elsewhere";
        if (doubt) return null;
        if (targets().length) return "ok";
        if (saysTooLong()) return "problem";
        up.look();
        const now = Date.now();
        const p = pageProblem();
        if (p) {
          problemSince = problemSince || now;
          if (now - problemSince > (CLEAR_ERROR.test(p) ? 1000 : 6000)) return "problem";
        } else problemSince = 0;
        if (limitNotice()) {
          limitSince = limitSince || now;
          if (now - limitSince > 2500) return "limit";
        } else limitSince = 0;
        const word = still() > 5000 && !stopBtn() && limitWord();
        if (word && !byBox().some((b) => !atRest.has(label(b)) && (word.el.contains(composer()) || !word.el.contains(b)))) return "limit"; // (the notice's own "Upgrade" isn't a Stop button)
        if ((!composer() && loginWall()) || loginAsked()) return "login";
        if (still() > (stopBtn() || newButton() ? HANG_MS : NO_START_MS)) return "nothing";
        return null;
      }, READ_MS);
      if (started === "login") return post({ id, error: LOGIN_MSG, step: "login" });
      if (started === "elsewhere") return post({ id, elsewhere: true });
      if (started !== "ok") return fail(id, SILENT, "", (started === "limit" && limitWord().s) || "");
      up.back();

      // 2) read it as it's written; it's done when the site says so and nothing moves
      let last = "";
      let changedAt = Date.now();
      let sawStop = false;
      let couldRead = false; // its Stop button is one Margin knows
      let stopGoneAt = 0;
      let lastRead = 0;
      let url = null;
      problemSince = 0;
      limitSince = 0;
      let cutOff = false; // stopped part way: you get what arrived, marked unfinished
      let hiccup = false; // ...by an error of the site's that may be gone in a moment
      let raw = "";
      let rawSince = 0;
      let doneAt = 0;
      let chat = []; // the boxes the answer scrolls in
      let away = 0; // since when what was read so far isn't in the page
      let wentAt = 0;
      const end = askedAt + READ_MS;
      // An answer can come in parts, and the site keeps only those near the screen in the page: the
      // parts read before are remembered. here: the ones in the page now. "" while the newest part
      // isn't (see "away" below).
      let parts = [];
      const letters = (s) => s.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 40);
      const placeOf = (p) => {
        const at = parts.findIndex((k) => k.el === p.el);
        if (at >= 0) return at;
        const a = letters(p.text);
        return parts.findIndex((k) => {
          const b = letters(k.text);
          return !k.el.isConnected && !!a && !!b && (a.startsWith(b) || b.startsWith(a)); // made anew
        });
      };
      const whole = (here) => {
        if (!here.length) return "";
        const end = placeOf(here[here.length - 1]);
        const after = end < 0 ? [] : parts.slice(end + 1);
        // (still not there a moment after going to the chat's end: the site took it back)
        const lookedFor = away && wentAt > away && Date.now() - wentAt > 1500;
        if (after.length && after.every((k) => !k.el.isConnected) && !lookedFor) return "";
        const before = parts.slice(0, Math.max(0, placeOf(here[0]))).filter((k) => !k.el.isConnected);
        if (before.some((k) => !k.out)) {
          // gone while it was out of sight, above the screen: still part of the answer. Gone from
          // in front of you: the site took it back.
          const box = scrollers(here[0].el)[0];
          const top = box && box !== document.scrollingElement ? box.getBoundingClientRect().top : 0;
          if (here[0].el.getBoundingClientRect().top < top) for (const k of before) k.out = true;
        }
        parts = [...before.filter((k) => k.out), ...here];
        return parts.map((p) => p.text).join("\n\n");
      };
      for (;;) {
        frame();
        if (strayed(id, prompt, wantUrl)) return post({ id, elsewhere: true });
        if (doubt) {
          await nextWake(250);
          continue;
        }
        const ts = targets();
        const now = Date.now();
        lastRead = now;
        const text = whole(ts.map((el) => ({ el, text: mdOf(el) })).filter((p) => p.text));
        if (text && text !== last) {
          last = text;
          changedAt = now;
          post({ id, text });
          const r = rawTex(text);
          if (r !== raw) [raw, rawSince] = [r, now];
        }
        // Is it still writing? Its Stop button says so, and the site's own marks on the newest part
        // of the answer. Where Margin can't read the button, one at the chat box that wasn't there
        // before you asked counts too: with a mark as good as Stop, alone as a softer sign.
        const tip = lastOf(ts);
        const has = (r, names) => r.matches(names) || !!r.querySelector(names);
        const final = !!SITE.final && !!tip && (!!tip.closest(SITE.final) || has(tip, SITE.final));
        const marked = (!!tip && has(tip, SITE.busy)) || ts.some((r) => has(r, '[aria-busy="true"]'));
        const readable = !!stopBtn();
        couldRead = couldRead || readable;
        const button = !couldRead && !final && newButton();
        const weak = marked || button;
        const stop = readable || (marked && button);
        // An answer that isn't in the page right now (its element is being made anew, or someone
        // scrolled up in this tab) isn't finished, whatever else says so. It stands at the end of
        // the chat: go there, unless you're looking at this tab while it's still being written.
        if (text && !(chat.length && chat[0].isConnected)) chat = scrollers(ts[0]);
        away = text || !last ? 0 : away || now;
        if (away && now - away > 300 && now - wentAt > 2000 && (!stop || document.hidden)) {
          wentAt = now;
          for (const box of chat) {
            box.scrollTop = box.scrollHeight;
            box.dispatchEvent(new Event("scroll")); // (a background tab isn't told about scrolling)
          }
        }
        if (stop || button) {
          sawStop = true;
          stopGoneAt = 0;
        } else if (sawStop && !stopGoneAt) stopGoneAt = now;
        if (wantUrl && !url) url = chatUrlNow();
        const quiet = now - changedAt;
        if (away && !stop && now - away > AWAY_MS) {
          cutOff = true; // it's nowhere to be found: keep what arrived, said to be unfinished
          break;
        }
        if (text && !stop) {
          const done =
            (!weak && final && quiet >= 100) || // the site marked it finished
            // its Stop button went away and the text has settled (Gemini keeps revealing the
            // end of an answer for a moment after its Stop button goes)
            (!weak && sawStop && now - stopGoneAt >= 350 && quiet >= (SITE_NAME === "gemini" ? 1000 : 400)) ||
            (!weak && !sawStop && quiet >= 1200) || // no signs at all: nothing new for a while
            (weak && quiet >= 8000 && still() >= 8000); // a "still writing" mark that never clears
          doneAt = done ? doneAt || now : 0;
          // (formulas still to be typeset get a moment: 1.5 s from when they were written)
          if (done && (!raw || (now - rawSince >= 1500 && now - doneAt >= 600))) break;
        }
        if (!stop && pageProblem()) {
          problemSince = problemSince || now;
          if (now - problemSince > 1500 && quiet > 1500) {
            if (last) {
              cutOff = true; // keep what arrived, said to be unfinished
              hiccup = isHiccup(pageProblem()) && !limitNotice() && !loginAsked();
              break;
            }
            return fail(id);
          }
        } else problemSince = 0;
        // The answer stopped coming but the site never said it's done (its Stop button stays
        // up), and nothing moves any more: keep what arrived and say it's unfinished, never pass
        // half an answer off as the whole.
        if (last && still() >= HANG_MS) {
          cutOff = true;
          break;
        }
        if (!last) {
          // nothing written and no sign the site is working on it (no Stop, no "busy")
          if (still() > (stop || weak ? HANG_MS : NO_START_MS)) return fail(id);
          if (limitNotice()) {
            limitSince = limitSince || now;
            if (now - limitSince > 2500) return fail(id);
          } else limitSince = 0;
        }
        if (now > end) {
          if (!last) return fail(id);
          cutOff = !!(stop || weak);
          break;
        }
        // wait for the page to change (or a tap), but read at most every 50 ms
        do await nextWake(250);
        while (Date.now() - lastRead < 50);
      }
      if (!last) return fail(id);
      // The site moves a new saved chat to its own address (…/c/<id>, /chat/<id>, /app/<id>) once it starts.
      const chatUrl = wantUrl ? url || chatUrlNow() || (await waitFor(chatUrlNow, 1500)) : null;
      post({ id, text: last, done: true, chatUrl, cutOff, transient: hiccup });
    }

    // The question went out and the site moved the new chat to its own address (a fresh page):
    // read the answer there.
    async function waitOnly(id, wantUrl, prompt, home, seen, last) {
      asking = norm(prompt);
      before = null;
      await clearBlockers();
      const old = new WeakSet();
      const went = () => userMsgs() > 0 || replies().length > 0 || stopBtn();
      let ok = await waitFor(went, 8000);
      // the question is still in the chat box after all: send it the way that works here
      const box = !ok && composer();
      if (box && boxText(box) && realKeysFirst) ok = (await realKeys(box)) === "real keys" && (await waitFor(went, 8000));
      if (!ok) return fail(id, NOT_SENT, "the question didn't show up in the chat");
      // Another chat, that you opened in this tab? Its answers aren't yours: not read. (Your own words
      // count only if you're looking at this tab (seen): the site may show them differently.)
      // The chat fills in bit by bit: before your question is there, the last answer is an older one.
      // As long as the one before yours still is the newest, yours isn't there (a long one may be cut short).
      const older = () => ((now) => !!last && !!now && (now.startsWith(last) || last.startsWith(now)))(lastAsked());
      const there = (!home || chatNow() === home) && (await waitFor(() => holds(prompt, !home && seen) && !older(), 8000));
      if (home ? chatNow() !== home : !there && userMsgs() > 0) return post({ id, elsewhere: true });
      if (!there && older()) return post({ id, lost: true }); // (the page went before the site had kept yours)
      if (chatNow()) homeIs(id, chatNow());
      askedHere = true;
      post({ id, sent: true });
      return readReply(id, wantUrl, prompt ? squash(prompt).slice(0, 24) : null, old, undefined, prompt);
    }

    const run = (reqId, job) => {
      working.add(reqId);
      busy = busy
        .then(job)
        .catch((err) => fail(reqId, NOT_SENT, String((err && err.stack) || err)))
        .finally(() => (working.delete(reqId), homes.delete(reqId), (doubt = 0)));
    };
    chrome.runtime.onMessage.addListener((m, _sender, reply) => {
      if (!m || window.__marginRetiredWorker) return;
      if (m.type === "gpt-do-ask") run(m.reqId, () => ask(m.reqId, m.prompt, !!m.wantUrl, m.image || null));
      else if (m.type === "gpt-do-wait") run(m.reqId, () => waitOnly(m.reqId, !!m.wantUrl, m.prompt, m.home, !!m.seen, m.last));
      else if (m.type === "gpt-tick") {
        // Margin's background part checks this tab still has the question, and wakes it up
        frame();
        wake();
        reply({ has: working.has(m.reqId) });
      } else if (m.type === "gpt-fresh") {
        // Already on a fresh, empty chat at that address? Then there's no page to reload.
        let same = false;
        try {
          const u = new URL(m.url);
          same = u.origin === location.origin && u.pathname.replace(/\/$/, "") === location.pathname.replace(/\/$/, "") && u.search === location.search;
        } catch {}
        const box = composer();
        reply({ fresh: same && !askedHere && !working.size && !!box && !boxText(box) && userMsgs() === 0 && replies().length === 0 && !dialogs().length });
      }
    });
    // Tell the background when the chat box is there (or that a login is in the way).
    // No chat box: say whether the site shows a limit notice instead.
    composerOrLogin(35000).then((c) => {
      const ok = !!c && c !== "login" && c !== "nobox";
      chrome.runtime.sendMessage({ type: "gpt-ready", ok, login: c === "login", nobox: !ok && c !== "login", limit: ok ? "" : limitNotice() }).catch(() => {});
    });
  }

  // ---------------- on the page you're reading ----------------
  const waiting = new Map(); // reqId -> { onText, resolve, reject, heard, gotText }
  const SILENT_MS = 30000;
  const CHECK_MS = 12000;
  chrome.runtime.onMessage.addListener((m) => {
    if (!m || m.type !== "gpt-progress") return;
    const w = waiting.get(m.reqId);
    if (!w) return;
    w.heard = Date.now();
    if (m.error) {
      waiting.delete(m.reqId);
      w.reject(Object.assign(new Error(m.error), { tooLong: !!m.tooLong }));
    } else if (m.step) {
      w.onStep && w.onStep(m.step); // (what's being done for it now: see waits in md.js)
    } else if (m.alive || m.sent || m.noPicture) {
      /* typing happened in the helper tab; nothing to do here */
    } else if (m.done && m.cutOff) {
      // the site stopped writing part way: the note keeps what arrived and says so
      waiting.delete(m.reqId);
      if (m.text) w.onText && w.onText(m.text);
      w.reject(Object.assign(new Error(`${NAME} stopped writing part way.`), { cutOff: true, partial: m.text || "" }));
    } else if (m.done) {
      waiting.delete(m.reqId);
      w.resolve({ text: m.text, chatUrl: m.chatUrl || null });
    } else {
      w.gotText = true;
      w.onText && w.onText(m.text);
    }
  });

  // The ChatGPT project this page is in ("g-p-<hash>-<slug>"), or null.
  const gptProject = () => (SITE_NAME === "chatgpt" && (location.pathname.match(/^\/g\/(g-p-[^/]+)\//) || [])[1]) || null;

  // prompt: what to send if the helper tab still holds this bubble's chat;
  // fullPrompt: everything Claude/ChatGPT needs if it has to start over.
  // project: ask inside this project (ChatGPT "g-p-…" or Claude project uuid);
  // left out on ChatGPT, it's read from this page's address.
  // Resolves to { text, chatUrl } (chatUrl is null for temporary chats).
  // reqId: a page that comes back for an answer (it was reloaded meanwhile) asks for it under
  // the same name, and gets that very answer.
  function send({ reqId = Math.random().toString(36).slice(2), key, prompt, fullPrompt, onText, onStep, project }) {
    if (project === undefined) project = gptProject();
    const msg = { type: "gpt-ask", reqId, key, prompt, fullPrompt, project: project || null };
    return new Promise((resolve, reject) => {
      const w = { onText, onStep, resolve, reject, heard: Date.now(), gotText: false, resent: false, checking: false };
      waiting.set(reqId, w);
      const lost = () => {
        waiting.delete(reqId);
        reject(new Error(`Margin lost touch with the ${NAME} tab. Try again.`));
      };
      // Margin's background part says it's still working every 5 s. If it goes quiet, ask it
      // about this question: the browser may have restarted it, and then a question that
      // hadn't started yet is sent again, and one that had is reported at once (instead of
      // after minutes).
      const watch = setInterval(() => {
        if (!waiting.has(reqId) || !chrome.runtime?.id) return clearInterval(watch); // (or Margin was updated: its new copy sees to it)
        // (a page you don't look at may get to this only once a minute: it's asked before it's called lost)
        const quiet = Date.now() - w.heard;
        if (quiet < CHECK_MS) return void (w.checked = false);
        if (quiet > SILENT_MS && w.checked) {
          clearInterval(watch);
          return lost();
        }
        if (w.checking) return;
        w.checking = w.checked = true;
        chrome.runtime
          .sendMessage({ type: "gpt-status", reqId })
          .then((r) => {
            w.checking = false;
            if (!waiting.has(reqId)) return;
            if (r && r.known) return void ((w.heard = Date.now()), (w.checked = false));
            if (!w.gotText && !w.resent) {
              w.resent = true;
              w.heard = Date.now();
              return chrome.runtime.sendMessage(msg).catch(() => {});
            }
            clearInterval(watch);
            lost();
          })
          .catch(() => {
            w.checking = false;
          });
      }, 2000);
      chrome.runtime.sendMessage(msg).catch((e) => {
        waiting.delete(reqId);
        reject(new Error("Margin's background part isn't running. Reload the extension and this tab."));
      });
      // Margin's background part ends every answer within 35 minutes of starting it, and says
      // so; this is only a last resort. (It counts from now, waiting in line included, so it
      // must be longer than that: a question behind another one used to give up while its
      // own answer was still arriving.)
      setTimeout(() => waiting.has(reqId) && (waiting.delete(reqId), reject(new Error(`${NAME} took too long. Try again.`))), 120 * 60000);
    });
  }
  const show = (project = gptProject()) => chrome.runtime.sendMessage({ type: "gpt-show", project }).then((r) => !!(r && r.shown)).catch(() => false);
  const forget = (key) => chrome.runtime.sendMessage({ type: "gpt-forget", key }).catch(() => {});
  // the note is deleted (false), or back (true): its question isn't asked a second time meanwhile
  const want = (key, yes) => chrome.runtime.sendMessage({ type: "note-want", key, yes }).catch(() => {});

  // soft: only if no note's chat is held there (pointing at a line, not opening the question box)
  const warm = (project = gptProject(), soft = false) => chrome.runtime.sendMessage({ type: "gpt-warm", project: project || null, soft: !!soft }).catch(() => {});

  window.MarginHelper = { send, show, forget, want, warm };
  role.then((isWorker) => {
    if (!isWorker) return;
    startWorker();
    // You took this tab over: Margin stops asking here and turns on like in any tab.
    chrome.runtime.onMessage.addListener((m) => {
      if (!m || m.type !== "margin-released" || released) return;
      released = true;
      window.__marginRetiredWorker = true;
      if (letGo) letGo(); // your tab now: the browser may rest it like any other
      document.documentElement.removeAttribute("data-margin-helper"); // your tab now: its animations run as usual
      if (typeof window.__marginStartLater === "function") window.__marginStartLater();
    });
  });
  let released = false;
})();
