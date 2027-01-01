// What a note needs wherever it is, in a chat (content.js) or on a website (page.js): how it ends
// when Margin is updated, its sizes, how long it waits for an answer, how a tab knows its own saves.
globalThis.MarginNote = {
  create() {
    // Margin was updated with this page open? The background puts the new copy into it, and the one
    // from before steps aside as soon as it hears this (retire).
    const NEW_COPY = "margin-new-copy";
    const BOX_OPEN = "margin-box-open"; // (its answer: you were typing a question in there, see unasked)
    let handed = false;
    const hears = () => (handed = true);
    document.addEventListener(BOX_OPEN, hears);
    document.dispatchEvent(new Event(NEW_COPY));
    document.removeEventListener(BOX_OPEN, hears);
    // What Margin listens to on the page: all of it ends together when this copy steps aside
    const leaving = new AbortController();
    const hear = (where, type, fn, opts) => where.addEventListener(type, fn, { ...(typeof opts === "object" ? opts : { capture: !!opts }), signal: leaving.signal });
    const alive = () => {
      try {
        return !!(chrome.runtime && chrome.runtime.id);
      } catch {
        return false;
      }
    };

    // ---------- small things ----------
    const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
    const trimTo = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
    const R = (v) => Math.round(v * 10) / 10;
    const setS = (el, k, v) => {
      if (el.style[k] !== v) el.style[k] = v;
    };
    // "claude-haiku-5-5-20260101" -> "Haiku 5.5"
    const modelName = (m) => {
      const x = String(m || "").match(/(opus|sonnet|haiku)[-_ ]?(\d+)(?:[-_.](\d{1,2}))?(?![\d])/i);
      return x ? `${x[1][0].toUpperCase()}${x[1].slice(1).toLowerCase()} ${x[2]}${x[3] ? `.${x[3]}` : ""}` : "";
    };

    // ---------- how it looks ----------
    const TITLE = 45; // a folded note's height…
    const PEEK = 34; // …how much of it shows in a stack of them: all of its words…
    const HEAD_Y = 24; // …and the middle of its title, where the line from its text arrives
    const SHORT = 200; // about what a brief answer and its suggestions take: there's room for that from the start
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    // While the mouse button is down on a note, nothing moves: a button that slid away between
    // pressing and letting go would miss its click. The note gets the focus, and the others make
    // room, the moment you let go (after).
    const stillness = (after) => {
      const still = {
        held: null, // call it to let go
        hold(then) {
          if (still.held) still.held();
          const ends = ["pointerup", "pointercancel", "pointermove", "contextmenu", "scroll", "blur"];
          // (a move with no button down: the browser kept the release to itself, as it does for a scrollbar)
          const end = (e) => still.held && (e.type === "pointermove" ? !(e.buttons & 1) : e.type !== "blur" || e.target === window) && still.held();
          for (const t of ends) addEventListener(t, end, true);
          still.held = () => {
            still.held = null;
            for (const t of ends) removeEventListener(t, end, true);
            if (then) then();
            after();
          };
        },
        // Nor does it move when your mouse has just got to a note's title, small buttons or field: its answer comes in, the
        // note grows upwards, and you'd press another button, or another note.
        aimed: null,
        aims(card) {
          let over = null;
          let body = null; // (the field: what's above it doesn't grow either)
          const ends = ["pointerdown", "scroll", "resize", "keydown", "blur"];
          const free = () => {
            if (!still.aimed) return;
            still.aimed = clearTimeout(still.aimed) || null;
            if (body) body = void (body.style.maxHeight = "");
            for (const t of ends) removeEventListener(t, free, true);
            after();
          };
          card.addEventListener("keydown", free, true); // (what you type in a note, on a website, only the note hears)
          card.addEventListener("pointermove", (e) => {
            const on = e.target.closest(".hbs, .title, .field");
            if (on === over || !(e.movementX || e.movementY)) return; // (a note that slid under a mouse at rest)
            free();
            over = on;
            if (!on || e.pointerType !== "mouse" || e.buttons) return;
            if (on.matches(".field") && (body = card.querySelector(".body"))) body.style.maxHeight = getComputedStyle(body).height;
            still.aimed = setTimeout(free, 1200);
            for (const t of ends) addEventListener(t, free, true);
          });
          card.addEventListener("pointerleave", () => {
            over = null;
            free();
          });
        },
      };
      return still;
    };

    const quietly = (fn) => {
      try {
        return alive() ? fn().catch(() => null) : Promise.resolve(null);
      } catch {
        return Promise.resolve(null); // (Margin was just updated)
      }
    };
    // A short message goes by itself after a while, softly. Not from under your mouse: you may be about to press Undo.
    function linger(el, ms) {
      let timer = 0;
      const arm = (wait) => {
        clearTimeout(timer);
        timer = setTimeout(() => (el.classList.add("out"), (timer = setTimeout(() => el.remove(), 220))), wait);
      };
      el.addEventListener("mouseenter", () => (clearTimeout(timer), el.classList.remove("out")));
      el.addEventListener("mouseleave", () => arm(1200));
      arm(ms);
    }

    // The page turns dark or light while you're on it: Margin turns with it, in the same frame. (Pages say
    // so on <html> or <body>, or follow your computer. Some change those all the time: ten looks a second
    // at most. A page that fades to its new colour: once more when it's there.)
    function themes(look, signal) {
      let timer = 0;
      let last = -Infinity;
      const now = () => ((timer = 0), (last = performance.now()), look());
      const soon = () => {
        if (timer) return;
        const wait = 100 - (performance.now() - last);
        if (wait <= 0) now();
        else timer = setTimeout(now, wait);
      };
      const tops = () => [document.documentElement, document.body].filter(Boolean);
      const watch = new MutationObserver(soon);
      for (const el of tops()) watch.observe(el, { attributes: true });
      matchMedia("(prefers-color-scheme: dark)").addEventListener("change", soon, { signal });
      document.addEventListener("transitionend", (e) => e.propertyName === "background-color" && e.target.clientWidth > innerWidth / 2 && soon(), { signal, capture: true });
      signal.addEventListener("abort", () => (watch.disconnect(), clearTimeout(timer)));
    }

    // The first time Margin's own tab opens: say so, once. ChatGPT only takes real key presses, and while Margin makes
    // one the browser shows a bar, "Margin started debugging this browser": said too, also if you know the tab already.
    async function explainHelper(ai, toast) {
      const bar = ai === "ChatGPT" && !/Firefox/.test(navigator.userAgent);
      const key = bar ? "barExplained" : "helperExplained";
      const seen = await chrome.storage.local.get(key); // (asked each time: another tab may have said it)
      if (seen[key]) return;
      await chrome.storage.local.set({ [key]: true, helperExplained: true });
      toast(bar ? "Margin asks in a background tab. The “debugging” bar is only Margin pressing Enter there." : `Margin asks ${ai} in a background tab. Leave it open; it closes by itself.`, 8000);
    }

    // ---------- with Dark Reader ----------
    // It paints every page dark, and would paint the notes too: muddy, their field squashed. On a dark page
    // they're dark by themselves. So their styles carry the two marks it leaves alone (a <style>: the class
    // "stylus", a sheet: UNPAINTED as its first rule), and what it adds to their root is switched off.
    const UNPAINTED = "#__darkreader__margin {}";
    function unpainted(shadow) {
      const off = () => shadow.querySelectorAll("style.darkreader").forEach((s) => s.media !== "not all" && (s.media = "not all"));
      for (const s of shadow.querySelectorAll("style")) s.classList.add("stylus");
      new MutationObserver(off).observe(shadow, { childList: true });
      off();
    }

    // ---------- a half-typed follow-up ----------
    // The browser puts a tab you left to sleep, and loads the page again when you're back. What you
    // were typing in a note is there again. (Gone once it's sent or its note is deleted; after a week
    // in any case: background.js.) may(id): is that note kept at all? put(id, text): into its field.
    const typing = ({ may, put, on = () => "" }) => {
      const keyOf = (id) => `typing:${id}`;
      const cards = new Map();
      const kept = new Map(); // note id -> what's stored
      const looked = new Set();
      const due = new Set();
      let ask = [];
      let timer = 0;
      const field = (id) => cards.get(id)?.querySelector(".foot textarea");
      function write() {
        clearTimeout(timer);
        timer = 0;
        for (const id of due) {
          const f = field(id);
          const text = f && may(id) && norm(f.value) ? f.value : "";
          const line = text && on(id); // (a line of the note it's about)
          const now = text && line ? `${text}\0${line}` : text;
          if (!f || now === (kept.get(id) || "")) continue;
          kept.set(id, now);
          quietly(() => (text ? chrome.storage.local.set({ [keyOf(id)]: { text, at: Date.now(), ...(line ? { on: line } : {}) } }) : chrome.storage.local.remove(keyOf(id))));
        }
        due.clear();
      }
      const soon = (id) => (due.add(id), (timer = timer || setTimeout(write, 300)));
      async function look() {
        const ids = ask;
        ask = [];
        const all = await quietly(() => chrome.storage.local.get(ids.map(keyOf)));
        for (const id of ids) {
          const { text, on: line } = (all || {})[keyOf(id)] || {};
          if (!text || kept.has(id) || !may(id)) continue;
          kept.set(id, line ? `${text}\0${line}` : text);
          if (field(id) && !norm(field(id).value)) put(id, text, line);
        }
      }
      hear(window, "pagehide", write);
      return {
        save: write,
        watch(id, card) {
          cards.set(id, card);
          for (const t of ["input", "click", "dblclick", "keyup"]) card.addEventListener(t, () => soon(id));
          if (looked.has(id)) return void soon(id); // (it's back: Undo)
          looked.add(id);
          if (ask.push(id) === 1) setTimeout(look);
        },
        // its card goes: the note is still there, or it's deleted (gone)
        leave(id, gone) {
          if (due.has(id)) write();
          cards.delete(id);
          if (gone && kept.get(id)) kept.delete(id), quietly(() => chrome.storage.local.remove(keyOf(id)));
        },
      };
    };

    // ---------- a question you haven't asked yet ----------
    // The same for the question box: loaded again, back from sleep, or Margin updated, its words are there, at its line.
    // Only then: the same page in another tab, or tomorrow, doesn't open with a box, and one you left
    // behind on an earlier visit doesn't come up when you load the page again.
    // box() → what's in it now: { key: its chat or page, text, line: what finds its line again,
    // more: other boxes you'd typed in, [{ text, line }] (on a website) }, or null
    const unasked = (box) => {
      const { type } = performance.getEntriesByType("navigation")[0] || {};
      const wasOpen = ({ left }) => document.wasDiscarded || type === "back_forward" || (type === "reload" && left > performance.timeOrigin - 2000); // (left: when the page with that box went away)
      const looked = new Set();
      let on = null; // where what's stored belongs
      let text = "";
      let timer = 0;
      function write(left) {
        clearTimeout(timer);
        timer = 0;
        const now = box();
        if (on && (!now || now.key !== on)) {
          const old = on;
          on = null;
          text = "";
          quietly(() => chrome.storage.local.remove(old));
        }
        const more = (now && now.more) || [];
        const said = now && [now, ...more].map((b) => b.text).join("\0");
        if (!now || (said === text && !left)) return;
        on = now.key;
        text = said;
        quietly(() => chrome.storage.local.set({ [now.key]: { text: now.text, at: Date.now(), line: now.line, ...(more.length ? { more } : {}), ...(left ? { left } : {}) } }));
      }
      hear(window, "pagehide", () => write(Date.now()));
      // (heard after this copy stepped aside too, once)
      document.addEventListener(NEW_COPY, function tell() {
        if (alive()) return;
        document.removeEventListener(NEW_COPY, tell);
        if (on) document.dispatchEvent(new Event(BOX_OPEN));
      });
      return {
        save: () => write(),
        soon: () => (timer = timer || setTimeout(() => write(), 300)),
        leave: () => (write(), (on = null), (text = "")), // (it waits: you're looking at another chat)
        async back(key) {
          if (looked.has(key)) return null;
          looked.add(key);
          const was = ((await quietly(() => chrome.storage.local.get(key))) || {})[key];
          const open = was && (handed || wasOpen(was));
          handed = false;
          return open ? was : null;
        },
      };
    };
    const boxKey = (key) => `typing:box:${key}`;
    // put(): opens the box with those words. The cursor stays with whatever you're typing in by then.
    function bringBox(put) {
      const el = document.activeElement;
      put();
      if (el && el !== document.body && el.isConnected && document.activeElement !== el) setTimeout(() => el.focus({ preventScroll: true }), 0);
    }

    // ---------- waiting for an answer ----------
    const CUT_OFF = "The answer was cut off part way. Try again for the rest.";
    // An answer that was on its way when the page went away still comes when you're back (resume),
    // for this long. After that it's up to you, as when it failed and the note told you so.
    const STILL_WANTED = 10 * 60e3;
    const UP_TO_YOU = 1; // (in place of the time you asked)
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
      if (navigator.locks) navigator.locks.request(lockOf(id), () => held).catch(() => {}); // (not on http pages)
      return letGo;
    }
    // Two tabs with the same note, and both want to ask: only one does (ask), the other waits for its answer (wait)
    const onlyOne = (id, ask, wait) =>
      navigator.locks ? navigator.locks.request(lockOf(id), { ifAvailable: true }, (mine) => void (mine ? ask() : wait())).catch(() => {}) : ask();
    // Once you're looking at this page: Margin never opens its tab for one in the background
    const seen = () => (document.hidden ? new Promise((done) => hear(document, "visibilitychange", done, { once: true })).then(seen) : null);
    // No connection: a question waits, and goes out by itself once you're back
    const offline = () => navigator.onLine === false;
    const stranded = new Set(); // ids of the notes waiting for it

    // ---------- whose save it is ----------
    // Every save of this tab is signed, each with a mark of its own that counts once: whoever changes
    // the notes later may leave it in.
    const ownSaves = new Set();
    const sign = (s = Math.random().toString(36).slice(2, 10)) => (ownSaves.add(s), s);
    const isOwn = (rec) => ownSaves.delete((rec || {}).by);
    const wrote = new Map(); // when this tab last changed a note (id → time)
    // A copy of a note comes in (t, saved at that time) that was made before this tab's last save: the
    // questions answered here (n) that it doesn't have yet go back in. Null: it has them all.
    function putBack(n, t, at) {
      const asks = (t) => (t.on ? `${t.on}\0${t.q}` : t.q); // ("Explain this." about two lines is two questions)
      if (Math.abs((at || Date.now()) - (wrote.get(n.id) || 0)) > 1500) return null;
      const theirs = t.turns.map((y) => asks(y)); // (each counts once: "Simpler" twice is two questions)
      const more = n.turns.filter((x) => {
        const i = theirs.indexOf(asks(x));
        if (i >= 0) theirs.splice(i, 1);
        return x.a && i < 0;
      });
      if (!more.length) return null;
      const waits = t.turns.length && !t.turns.at(-1).a ? 1 : 0; // (one that waits for its answer stays the last)
      return [...t.turns.slice(0, t.turns.length - waits), ...more, ...t.turns.slice(t.turns.length - waits)];
    }

    // With a finger there's no pointing at a note first: a tap where its small buttons will be only
    // brings them up. (It used to press the one you couldn't see yet, often the ✕.) A pinned note
    // shows its pin all the time: that one can be pressed right away, the others can't.
    const firstTap = (root) => {
      let blind = [];
      root.addEventListener("pointerdown", (e) => {
        const all = e.pointerType !== "mouse" && e.target.closest(".hbs");
        const unseen = (b) => +getComputedStyle(b).opacity < 0.5;
        blind = all ? [...all.querySelectorAll(".hb")].filter((b) => unseen(all) || unseen(b)) : [];
      }, true); // prettier-ignore
      root.addEventListener("click", (e) => {
        if (e.detail && blind.some((b) => b.contains(e.target))) e.stopImmediatePropagation(), e.preventDefault();
        blind = [];
      }, true); // prettier-ignore
    };

    return {
      NEW_COPY, leaving, hear, alive, norm, trimTo, R, setS, modelName, TITLE, PEEK, HEAD_Y, SHORT,
      calm, stillness, CUT_OFF, STILL_WANTED, UP_TO_YOU, lockOf, answering, hold, onlyOne, seen, offline,
      stranded, sign, isOwn, wrote, putBack, firstTap, typing, unasked, boxKey, bringBox, linger, themes, explainHelper, unpainted, UNPAINTED,
    };
  },
};
