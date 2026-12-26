// What a note needs wherever it is, in a chat (content.js) or on a website (page.js): how it ends
// when Margin is updated, its sizes, how long it waits for an answer, how a tab knows its own saves.
globalThis.MarginNote = {
  create() {
    // Margin was updated with this page open? The background puts the new copy into it, and the one
    // from before steps aside as soon as it hears this (retire).
    const NEW_COPY = "margin-new-copy";
    document.dispatchEvent(new Event(NEW_COPY));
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
      calm, stillness, CUT_OFF, STILL_WANTED, UP_TO_YOU, lockOf, answering, hold, seen, offline,
      stranded, sign, isOwn, wrote, firstTap,
    };
  },
};
