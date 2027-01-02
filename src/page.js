// Ask Margin on any website: double-click a line, as in the chats (or highlight some text and
// tap "Ask Margin", or right-click → Ask Margin), and a short answer appears beside it as a note,
// joined to its line, from your own Claude (or ChatGPT / Gemini). Notes stay with the page: come
// back and they're still there.
//
// What leaves this page, and only when you ask: the line or text you asked about, the paragraph
// around it, the page's text (with its pictures' descriptions and captions where they sit),
// and the page's title and address (without the part after "?"). A picture itself goes only
// when you ask about that picture ("Ask" in its corner, or a right-click), never from a
// sign-in, bank or payment page. It goes to Margin's background part, which asks your own
// logged-in assistant.
//
// Injected (after md.js, layer.js and place.js) either on every website, if you turned that on,
// or into one tab when you right-click → Ask Margin.
(() => {
  if (window.__marginPage) return;
  window.__marginPage = true;
  // What a note needs on a website as in a chat (src/note.js). Was Margin updated with this page open?
  // Then the copy from before steps aside now.
  const {
    NEW_COPY, leaving, hear, alive, norm, trimTo, R, setS, modelName, TITLE, PEEK, HEAD_Y, SHORT,
    calm, stillness, CUT_OFF, STILL_WANTED, UP_TO_YOU, lockOf, hold, onlyOne, seen, offline, stranded, sign,
    isOwn, wrote, putBack, firstTap, typing, unasked, boxKey, bringBox, linger, themes, explainHelper, unpainted, UNPAINTED,
  } = globalThis.MarginNote.create();
  let retired = false;
  // In Margin's own PDF viewer (src/pdf.js): what the PDF is. Notes are kept under its address,
  // only the ones you Keep, and the AI reads the PDF's text.
  const PDF = window.__marginPdf || null;
  const CHAT_HOST = /(^|\.)(claude\.ai|chatgpt\.com|gemini\.google\.com)$/i;
  // Banks, payments, password managers, sign-in, checkout and tax pages: the "Ask Margin"
  // button never shows up here by itself. (Right-click → Ask Margin still works: your call.)
  const SENSITIVE_HOST = /bank|banque|banco|sparkasse|raiffeisen|paypal|revolut|klarna|venmo|coinbase|binance|kraken|wellsfargo|americanexpress|capitalone|schwab|fidelity|vanguard|barclays|santander|natwest|1password|bitwarden|lastpass|dashlane|elster|finanzamt|steuer|mychart|(^|[.-])(n26|ing|dkb|comdirect|consorsbank|wise|stripe|cash|chase|citi|amex|hsbc|lloyds|keeper|irs|hmrc|patient|login|signin|auth|accounts|id|sso|secure|checkout|pay|wallet)([.-]|$)/i;
  const SENSITIVE_PATH = /\/(login|log-in|signin|sign-in|signup|sign-up|auth|oauth|sso|password|reset|checkout|payment|pay|billing|wallet|account\/security|2fa|mfa|verify)(\/|$|\?)/i;
  const sensitive = () => !PDF && (SENSITIVE_HOST.test(location.hostname) || SENSITIVE_PATH.test(location.pathname) || [...document.querySelectorAll('input[type="password"]')].some((i) => i.getClientRects().length)); // (or a sign-in form on screen)

  // ---------- settings ----------
  let defaultLen = 0; // how long answers are: Brief unless you say otherwise (Settings → Answer length)
  let offHere = false; // you said "not on this site"
  let offNow = false; // ...in a private window: that isn't written down either
  let auto = false; // "Ask Margin on every website" is on
  let chipOn = true; // the "Summarise" button beside an article's headline
  let askOn = true; // the small "Ask" in the corner of a picture you point at
  let webOn = false; // "Margin on websites" (Settings): off = nothing of Margin on websites at all
  // Notes belong to the page they were made on: its address (url), and what tells pages with the
  // same address apart (at: src/place.js). Many sites go on to another page without loading one
  // (see moved): shownFor and shownAt are the one whose notes are up.
  // (A PDF in Margin's viewer: the address it came from.)
  const address = () => (PDF ? PDF.url : location.origin + location.pathname);
  const placeNow = () => globalThis.MarginPlace.at(PDF ? PDF.from : location.href);
  let shownFor = address();
  let shownAt = placeNow();
  const keyOf = (note) => `margin-web:${note.url}`;
  // In a private window nothing is written down: its notes live in this page, and go with it.
  const PRIVATE = !!chrome.extension && chrome.extension.inIncognitoContext === true;
  const inHand = new Map();
  const disk = !PRIVATE
    ? chrome.storage.local
    : {
        get: async (key) => (inHand.has(key) ? { [key]: JSON.parse(inHand.get(key)) } : {}),
        set: async (o) => Object.entries(o).forEach(([key, v]) => inHand.set(key, JSON.stringify(v))),
        remove: async (key) => void inHand.delete(key),
      };
  const sameTitle = (n) => !!PDF || norm(n.pageTitle).replace(/^\(\d+\) /, "") === pageTitle().replace(/^\(\d+\) /, "");
  const ownPage = (n) => n.url === shownFor && (n.at === undefined ? !shownAt || sameTitle(n) : n.at === shownAt); // (undefined: made before Margin kept it)
  const readSettings = () =>
    chrome.storage.local
      .get(["length", "pageOff", "everywhereActive", "summaryChip", "pictureAsk", "web"])
      .then((r) => {
        if (Number.isInteger(r.length)) defaultLen = r.length;
        offHere = offNow || !!(r.pageOff || {})[location.hostname];
        auto = !!r.everywhereActive;
        chipOn = r.summaryChip !== false;
        askOn = r.pictureAsk !== false;
        webOn = r.web === true;
        if (PDF) [webOn, auto, offHere, askOn] = [true, true, false, true]; // (Margin's own page: you opened the PDF here to ask)
      })
      .catch(() => {});
  // ---------- a PDF in the browser's own viewer ----------
  // Margin can't reach inside that viewer. Right-click → Ask Margin on a line there opens the PDF
  // in Margin's own (src/pdf.js), with that line's question box. (Its "Open with Margin" button is
  // src/pdf-button.js.)
  function openInMargin(how = {}) {
    try {
      chrome.runtime.sendMessage({ type: "pdf-open", ...how }).catch(() => {}); // (the background opens it)
    } catch {
      location.reload(); // (Margin was just updated: this tab still has the old one)
    }
  }
  if (!PDF && document.contentType === "application/pdf") {
    chrome.runtime.onMessage.addListener((m) => {
      if (m && m.type === "page-open") openInMargin({ ask: m.text || "" });
      if (m && m.type === "page-summary") openInMargin({ summary: true }); // (not on PDFs yet: the viewer says so)
    });
    return;
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !alive()) return;
    const here = ch[`margin-web:${shownFor}`];
    if (here && !PRIVATE && !isOwn(here.newValue)) filed && webOn ? take(here.newValue) : (missed = true); // (not this tab's own save)
    if (ch.length || ch.pageOff || ch.everywhereActive || ch.summaryChip || ch.pictureAsk) readSettings().then(() => placeChip());
    if (ch.web) readSettings().then(applyWeb);
  });
  // Off: everything of Margin's leaves this page (your notes stay saved). On again: they come back.
  async function applyWeb() {
    host.style.setProperty("display", webOn ? "block" : "none", "important");
    for (const [name, h] of [["margin-note", marks], ["margin-note-on", markOn]]) if (h && !PDF) webOn ? CSS.highlights.set(name, h) : CSS.highlights.delete(name);
    if (!webOn) {
      big.close({ quick: true });
      hidePill();
      hideChip();
      pointAt(null);
      return;
    }
    if (canLoad()) await loadNotes();
    placeChip();
    layout();
  }

  // ---------- the overlay (a shadow root, so the page's styles can't touch it) ----------
  const host = document.createElement("margin-page");
  const TOP = 2147483646; // above everything of the page's (but see: the site's own things over its text)
  const HOME = PDF ? 10 : TOP; // (in a PDF: under the viewer's bar)
  // (!important: a site may hide what's empty, or what the browser doesn't know, and Margin's element is both)
  host.style.cssText = `all:initial;display:block!important;visibility:visible!important;opacity:1!important;position:absolute!important;top:0;left:0;width:0!important;height:0!important;margin:0!important;padding:0!important;z-index:${HOME};${PDF ? "--bar:48px;" : ""}`;
  const shadow = host.attachShadow({ mode: "open" });
  const root = document.createElement("div");
  root.className = PDF ? "root inpdf" : "root";
  shadow.append(root);
  firstTap(root); // (with a finger: never a button you can't see yet)
  // Constructed style sheets: allowed even on pages whose security policy blocks <style>.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(UNPAINTED);
  shadow.adoptedStyleSheets = [sheet];
  unpainted(shadow);
  // The text a note is about gets the chats' soft tint with a hairline at its foot, a little
  // stronger for the note you're on (the CSS Highlight API: the page itself isn't changed).
  const pageSheet = new CSSStyleSheet();
  try {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageSheet];
  } catch {}
  const canMark = !PDF && typeof Highlight === "function" && !!CSS.highlights;
  const marks = PDF ? new Set() : canMark ? new Highlight() : null; // (in a PDF the viewer draws it: PDF.tint)
  const markOn = PDF ? new Set() : canMark ? new Highlight() : null;
  if (canMark) markOn.priority = 1;
  // (looked at again now and then: a site may set its own style sheets, or its own highlights, anew)
  function keepTint() {
    if (!canMark) return;
    for (const [name, h] of [["margin-note", marks], ["margin-note-on", markOn]]) if (CSS.highlights.get(name) !== h) CSS.highlights.set(name, h);
    try {
      if (!document.adoptedStyleSheets.includes(pageSheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageSheet];
    } catch {}
  }
  keepTint();
  const mount = () => {
    if (!host.isConnected && !retired) stand(null);
  };
  // A pop-up window of the site's, or something in full screen, is drawn above everything, and what's
  // outside such a window can't be typed in. So Margin stands in it as long as you ask about its text.
  let up = null; // what it stands in (null: the page)
  function stand(line) {
    const to = globalThis.MarginLayer.heldUp(line);
    if (host.isConnected && to === up) return;
    up = to;
    host.removeAttribute("popover");
    (up || document.documentElement || document.body).append(host);
    upWatch.disconnect();
    if (!up) return;
    if (up.parentNode) upWatch.observe(up.parentNode, { childList: true }); // (taken off the page without being closed first)
    upWatch.observe(document.body, { childList: true });
    upWatch.observe(up, { attributes: true, attributeFilter: ["class", "style", "hidden", "aria-modal"] }); // (one the site built: closed by hiding it)
    if (!host.showPopover) return;
    host.popover = "manual"; // (above it too, not cut off at its edge)
    host.showPopover();
  }
  const upWatch = new MutationObserver(() => settle());
  // It closed, or one opened that has notes in it
  function settle() {
    if (retired || !(up || notes.length)) return;
    const lines = notes.map((n) => (cards.get(n.id) || {}).range).filter(Boolean).map((r) => r.startContainer);
    const was = up;
    stand(lines.find((el) => el && el.isConnected && globalThis.MarginLayer.heldUp(el)) || (up && up.isConnected && up)); // (still open, nothing asked yet: it stays)
    if (was !== up) layoutSoon();
  }
  for (const t of ["close", "toggle", "fullscreenchange"]) hear(document, t, settle, true);
  hear(window, "keydown", (e) => e.key === "Escape" && up && e.target === host && e.preventDefault(), true); // (before the site hears it. Closes Margin's box, not the site's window with it)
  mount();
  // (Copies up to v1.3.0 don't know that word, and stay: whatever they put on the page goes again.)
  const older = () => [...document.querySelectorAll("margin-page")].filter((e) => e !== host).map((e) => e.remove()).length;
  if (older()) new MutationObserver(older).observe(document.documentElement, { childList: true });
  // Typing in Margin's boxes stays there: the page's own shortcuts mustn't fire.
  // (Some sites listen on the way down, before Margin's box hears a key: they'd take your letters, or your Enter.
  // So the box gets it first, alone. Esc and Ctrl+… go their usual way.)
  if (!PDF)
    for (const t of ["keydown", "keypress", "keyup"])
      hear(window, t, (e) => {
        const at = e.target === host && e.composedPath()[0];
        if (!at || !at.matches("input, textarea") || /^(Escape|Control|Meta|Alt|AltGraph|Shift)$/.test(e.key) || ((e.ctrlKey || e.metaKey) && !e.getModifierState("AltGraph"))) return;
        e.stopImmediatePropagation();
        const { key, code, location, repeat, isComposing, shiftKey, altKey, ctrlKey, metaKey, keyCode, charCode } = e;
        if (!at.dispatchEvent(new KeyboardEvent(t, { key, code, location, repeat, isComposing, shiftKey, altKey, ctrlKey, metaKey, keyCode, charCode, bubbles: true, cancelable: true }))) e.preventDefault(); // (not composed: it never leaves Margin)
      }, true);
  // (The same for what you select, copy and paste in a note: some sites forbid that everywhere.)
  if (!PDF)
    for (const t of ["mousedown", "selectstart", "copy", "cut", "paste"])
      hear(window, t, (e) => {
        if (e.target !== host || e.button || globalThis.MarginMd.clipping) return; // (now: the Copy button is copying)
        e.stopImmediatePropagation();
        const same = { clipboardData: e.clipboardData, detail: e.detail, buttons: e.buttons, clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, sourceCapabilities: e.sourceCapabilities, bubbles: true, cancelable: true };
        const its = t === "mousedown" ? new MouseEvent(t, same) : e.clipboardData && new ClipboardEvent(t, same);
        if (its && !e.composedPath()[0].dispatchEvent(its)) e.preventDefault();
      }, true);
  if (!PDF) {
    // (…and the wheel over a note scrolls the note, also where a site scrolls by its own code. Only heard while
    // the mouse is on a note: a page scrolls less smoothly with somebody listening.)
    const wheel = (e) => {
      if (e.target !== host) return;
      e.stopImmediatePropagation();
      const { deltaX, deltaY, deltaZ, deltaMode, clientX, clientY, ctrlKey, shiftKey, altKey, metaKey } = e;
      if (!e.composedPath()[0].dispatchEvent(new WheelEvent("wheel", { deltaX, deltaY, deltaZ, deltaMode, clientX, clientY, ctrlKey, shiftKey, altKey, metaKey, bubbles: true, cancelable: true }))) e.preventDefault();
    };
    hear(host, "pointerenter", () => addEventListener("wheel", wheel, { capture: true, passive: false, signal: leaving.signal }));
    hear(host, "pointerleave", () => removeEventListener("wheel", wheel, true));
    // (a click on one of Margin's buttons that the site swallowed: the button is pressed all the same)
    let came = null;
    hear(shadow, "click", (e) => (came = e), true);
    hear(window, "click", (e) => {
      const button = e.target === host && e.isTrusted && e.composedPath()[0].closest("button");
      if (button) setTimeout(() => came !== e && button.isConnected && button.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true, cancelable: true })));
    }, true);
  }
  for (const t of ["keydown", "keypress", "keyup", "input", "beforeinput", "paste", "copy", "cut", "mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick", "wheel", "contextmenu"])
    host.addEventListener(t, (e) => e.stopPropagation());

  // (its line is in a box that scrolls: the wheel on the note scrolls that box)
  globalThis.MarginMd.wheels(shadow, (card) => {
    const rec = [...cards.values()].find((r) => r.card === card);
    return rec && rec.range ? homeFor(rec).box : null;
  });

  // Dark or light: what's really behind the line (the first solid background from there up).
  function isDark(from) {
    for (let el = from && from.isConnected ? from : document.body; el; el = el.parentElement) {
      const dark = globalThis.MarginLayer.darkOf(getComputedStyle(el).backgroundColor);
      if (dark !== null) return dark;
    }
    const scheme = getComputedStyle(document.documentElement).colorScheme || "";
    return /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia("(prefers-color-scheme: dark)").matches);
  }
  let paintedBy = null; // the text Margin last looked behind
  let painted = null;
  const paint = (from) => {
    if (from) paintedBy = from;
    const dusk = PDF ? matchMedia("(prefers-color-scheme: dark)").matches : isDark(paintedBy);
    if (dusk === painted) return;
    painted = dusk;
    root.classList.toggle("dark", dusk);
    const dark = dusk && !PDF; // (a PDF's pages are white, whatever your screen)
    const tint = (name, a, u) => `@media not print { ::highlight(${name}) { background-color: rgba(${dark ? "240,160,126" : "217,119,87"},${a}); text-decoration: underline 1px rgba(${dark ? "240,160,126" : "217,119,87"},${u}); text-underline-offset: 5px; } }`;
    try {
      pageSheet.replaceSync(dark ? `${tint("margin-note", 0.17, 0.42)} ${tint("margin-note-on", 0.12, 0.3)}` : `${tint("margin-note", 0.13, 0.4)} ${tint("margin-note-on", 0.1, 0.3)}`);
    } catch {}
  };

  themes(() => painted !== null && paint(), leaving.signal);

  sheet.replaceSync(`${UNPAINTED}
.root {
  --ink: #1d1d1f; --muted: #6e6e73; --faint: #a1a1a6; --quiet: #8a8a8f; --bg: #fff; --paper: #fffefb; --chip: #f2f1ee; --line: rgba(0,0,0,.08); --hair: rgba(0,0,0,.06);
  --focus: #c96442; --accent: #d97757; --shadow: 0 0 0 .5px rgba(0,0,0,.07), 0 2px 6px rgba(0,0,0,.05), 0 12px 28px rgba(0,0,0,.10);
  --lift: 0 0 0 .5px rgba(0,0,0,.08), 0 4px 10px rgba(0,0,0,.06), 0 24px 56px rgba(0,0,0,.16);
  --spring: cubic-bezier(.32,1.28,.54,1); --ease: cubic-bezier(.22,.8,.24,1);
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  color: var(--ink); -webkit-font-smoothing: antialiased; letter-spacing: -.003em; direction: ltr; text-align: start; /* (also on a page that reads from right to left) */
}
.root.dark {
  --ink: #f5f5f7; --muted: #a1a1a6; --faint: #6e6e73; --quiet: #8e8e93; --bg: #1c1c1e; --paper: #2a2927; --chip: #3a3936; --line: rgba(255,255,255,.10); --hair: rgba(255,255,255,.07);
  --focus: #e08a67; --accent: #f0a07e; --shadow: 0 0 0 .5px rgba(255,255,255,.09), 0 2px 6px rgba(0,0,0,.3), 0 14px 36px rgba(0,0,0,.4);
  --lift: 0 0 0 .5px rgba(255,255,255,.12), 0 6px 14px rgba(0,0,0,.35), 0 28px 64px rgba(0,0,0,.5);
}
.card { scroll-margin: calc(var(--head, 0px) + 12px) 0 calc(var(--foot, 0px) + 12px); }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
button:focus { outline: none; }
button:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 70%, transparent); outline-offset: 2px; }

/* the little "Ask Margin" button that appears when you highlight text */
.pill { z-index: 999; }
.pill {
  position: absolute; display: flex; align-items: center; height: 30px; border-radius: 999px; background: var(--paper);
  box-shadow: var(--shadow); white-space: nowrap; animation: pop .26s var(--spring) both; transform-origin: top left;
}
.pill .ask { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px 0 10px; border-radius: 999px; font-size: 13px; font-weight: 600; color: var(--focus); }
.pill .ask:hover { background: color-mix(in srgb, var(--focus) 10%, transparent); }
.pill .ask svg { flex: none; }
.pill .no { width: 26px; height: 30px; margin-left: -4px; border-radius: 0 999px 999px 0; color: var(--faint); display: grid; place-items: center; }
.pill .no:hover { color: var(--ink); }
.pill .no::before { content: ""; position: absolute; margin-left: -26px; width: .5px; height: 14px; background: var(--line); }
@keyframes pop { from { opacity: 0; transform: scale(.85) translateY(-3px); } to { opacity: 1; transform: none; } }
/* "Summarise" beside an article's headline: quieter than Ask Margin until you point at it */
.sumchip { position: absolute; display: flex; align-items: center; height: 28px; border-radius: 999px; background: var(--paper); white-space: nowrap;
  box-shadow: 0 0 0 .5px var(--line), 0 1px 3px rgba(0,0,0,.06); transform-origin: center left; animation: pop .34s var(--spring) .15s both; transition: box-shadow .2s var(--ease); }
.sumchip:hover { box-shadow: var(--shadow); }
.sumchip .ask { display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px 0 9px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: var(--focus); }
.sumchip .ask:hover { background: color-mix(in srgb, var(--focus) 10%, transparent); }
.sumchip .no { width: 0; height: 28px; overflow: hidden; border-radius: 0 999px 999px 0; color: var(--faint); display: grid; place-items: center; transition: width .18s var(--ease); }
.sumchip:hover .no, .sumchip .no:focus-visible { width: 24px; margin-left: -4px; }
.sumchip .no:hover { color: var(--ink); }

/* "Ask" in the corner of the picture you point at: small, and gone when you leave */
.askpic { position: absolute; z-index: 998; display: flex; align-items: center; height: 26px; border-radius: 999px; white-space: nowrap; background: color-mix(in srgb, var(--paper) 90%, transparent);
  -webkit-backdrop-filter: blur(14px) saturate(1.5); backdrop-filter: blur(14px) saturate(1.5); box-shadow: 0 0 0 .5px var(--line), 0 1px 5px rgba(0,0,0,.16); animation: ask-in .14s var(--ease) both; transition: opacity .12s ease, box-shadow .2s ease; }
.askpic:hover { box-shadow: var(--shadow); }
.askpic.out { opacity: 0; pointer-events: none; }
.askpic .ask { display: flex; align-items: center; gap: 5px; height: 26px; padding: 0 11px 0 9px; border-radius: 999px; font-size: 12.5px; line-height: 16px; font-weight: 600; color: var(--focus); }
.askpic .ask:hover { background: color-mix(in srgb, var(--focus) 10%, transparent); }
.askpic .no { width: 0; height: 26px; overflow: hidden; border-radius: 0 999px 999px 0; color: var(--faint); display: grid; place-items: center; transition: width .18s var(--ease); }
.askpic:hover .no, .askpic .no:focus-visible { width: 22px; margin-left: -4px; }
.askpic .no:hover { color: var(--ink); }
@keyframes ask-in { from { opacity: 0; transform: scale(.94); } to { opacity: 1; transform: none; } }

/* the thin line from a note to its text: quiet unless it's the note you're on */
.wires { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; }
.wires path { fill: none; stroke: var(--accent); stroke-width: 1.25; stroke-linecap: round; stroke-linejoin: round; opacity: .38; }
.wires circle { fill: var(--accent); opacity: .6; }
.wires .on path { opacity: .7; }
.wires .on circle { opacity: 1; }
.wires .far { transition: opacity .22s ease; }
.rush .wires .far { opacity: 0; transition-duration: .05s; }
.wires .sum { fill: rgba(217,119,87,.13); } .wires .sum.foot { fill: rgba(217,119,87,.4); }
.wires .sum.now { fill: rgba(217,119,87,.217); } .wires .sum.foot.now { fill: rgba(217,119,87,.58); }
.dark .wires .sum { fill: rgba(240,160,126,.17); } .dark .wires .sum.foot { fill: rgba(240,160,126,.42); }
.dark .wires .sum.now { fill: rgba(240,160,126,.27); } .dark .wires .sum.foot.now { fill: rgba(240,160,126,.594); }

/* in a window with no room beside the text, a note opens over it, and only while you're in it:
   the others wait as Margin's pen at the end of their line */
.dot { position: absolute; width: 20px; height: 20px; margin-top: -10px; display: grid; place-items: center; border-radius: 50%; color: var(--focus); background: var(--paper); box-shadow: 0 0 0 .5px color-mix(in srgb, var(--focus) 34%, transparent), 0 1px 4px rgba(0,0,0,.12); animation: dot-in .2s var(--ease) backwards; transition: transform .18s var(--ease), box-shadow .18s ease; }
.dot::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; } /* (easier to hit than it looks) */
.dot:hover { transform: scale(1.12); box-shadow: 0 0 0 1px color-mix(in srgb, var(--focus) 55%, transparent), 0 2px 8px rgba(0,0,0,.16); }
.dot .swirl { width: 16px; height: 16px; margin: 0; }
@keyframes dot-in { from { opacity: 0; transform: scale(.5); } }

/* a note */
.card {
  position: absolute; display: flex; flex-direction: column; width: 320px; max-height: max(260px, calc(100vh - 24px - var(--bar, 0px))); overflow: hidden; background: var(--paper); border-radius: 18px; box-shadow: var(--shadow);
  animation: card-in .32s var(--ease) backwards; transform-origin: 0 0; transition: box-shadow .25s var(--ease), opacity .16s ease, transform .16s var(--ease), visibility 0s; contain: layout paint style; container-type: inline-size; will-change: transform;
}
.card.away { opacity: 0; transform: translateY(-3px) scale(.98); visibility: hidden; transition: opacity .12s ease, transform .12s ease, visibility 0s .12s; }
.card.under { opacity: 0 !important; pointer-events: none !important; } /* (something the site opened covers it) */
.card.under * { pointer-events: none !important; }
.card.on { z-index: 1; }
@keyframes card-in { from { opacity: 0; transform: translateY(-4px) scale(.97); } to { opacity: 1; transform: none; } }
/* the question box is there the moment you double-click: a quick settle, never a slow fade-in */
.card.box { animation: box-in .1s var(--ease) backwards; }
@keyframes box-in { from { opacity: .6; transform: translateY(-2px); } to { opacity: 1; transform: none; } }
.card:hover, .card.pinned, .card.drag { box-shadow: var(--lift); }
.card.drag { transition: none; }
/* pinned: stays on screen as you scroll */
.card.pinned { position: fixed; }
.card.pinned .body { max-height: calc(min(360px, 100vh - 190px) - var(--typed, 0px)); }
.head { position: relative; flex: none; display: flex; align-items: flex-start; padding: 12px 16px 7px; cursor: grab; user-select: none; touch-action: none; }
.head .title { flex: 1; min-width: 0; padding-top: 3px; font-size: 13px; line-height: 18px; font-weight: 600; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; cursor: pointer; }
.card:is(.folded, .tight):not(.folding) .title { display: block; white-space: nowrap; }
/* the buttons come over the end of the title when you point at the note, so at rest the title has the whole width */
.hbs { position: absolute; top: 12px; right: 10px; display: flex; gap: 1px; padding-left: 28px; pointer-events: none; background: linear-gradient(90deg, transparent, var(--paper) 26px); opacity: 0; transition: opacity .18s ease; }
.card:hover .hbs, .hbs:focus-within, .asking .hbs { opacity: 1; }
.title[dir="rtl"] ~ .hbs { left: 10px; right: auto; flex-direction: row-reverse; padding: 0 28px 0 0; background: linear-gradient(-90deg, transparent, var(--paper) 26px); } /* (its end is on the left) */
/* (in a slim note they stand closer together, so more of the question stays readable beside them) */
.card.slim .hbs { gap: 0; padding-inline: 20px 0; }
.card.slim .title[dir="rtl"] ~ .hbs { padding-inline: 0 20px; }
.card.slim:not(.big) .hbs .hb { width: 22px; }
.pinned .head .title { padding-inline-end: 68px; }
.pinned:not(:hover) .hbs:not(:focus-within) { opacity: 1; background: none; padding: 0; }
/* (the pin stays exactly where it is when the others come: else the ✕ would slip under your mouse) */
.pinned:not(:hover) .hbs:not(:focus-within) .hb:not(.on) { opacity: 0; }
.hb { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 7px; color: var(--muted); flex: none; pointer-events: auto; transition: background .15s ease, color .15s ease; }
.hb:hover { color: var(--ink); background: var(--chip); }
.hb.on { color: var(--focus); }
.body { flex: 1 1 auto; min-height: 0; padding: 0 0 14px 16px; max-height: calc(360px - var(--typed, 0px)); overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.body[data-on] { overscroll-behavior: contain; } /* (only an answer that scrolls keeps the wheel for itself) */
/* a scrollbar stands in the margin: the text is as wide with it as without, so it never wraps anew */
.body > * { box-sizing: border-box; width: calc(100cqw - 32px); }
/* folded: only its title (tight: folded by itself, because there's no room for it above the note you're on;
   folding: on its way there. What's in it stays to be seen, until the note has closed over it) */
.card:is(.folded, .tight):not(.folding) :is(.body, .foot, .more), .card:not(.on) .more { display: none; }
.card:is(.folded, .tight):not(.folding) .head { padding-bottom: 12px; }
.card.folding :is(.body, .foot, .more) { pointer-events: none; animation: fold-away .16s ease both; }
@keyframes fold-away { to { opacity: 0; } }
/* ...and while its answer is on the way, the dots in front of it */
.title .swirl { display: none; width: 17px; height: 17px; margin-inline: -1px 6px; vertical-align: -4px; }
.card:is(.folded, .tight):not(.folding) .title .swirl { display: inline-block; }
.quote { padding-inline-start: 8px; border: 0 solid color-mix(in srgb, var(--accent) 50%, transparent); border-inline-start-width: 2px; color: var(--muted); font-size: 12px; line-height: 17px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
:is(.quote, .q) .katex { font-size: 1em; }
.quote img { display: block; max-width: 100%; margin: -1px 0; mix-blend-mode: multiply; }
.dark .quote img { filter: invert(1); mix-blend-mode: screen; }
/* beside its line, joined to it: no need to repeat the line in the note (one you moved or pinned says which line it's about) */
.body .quote { margin: 1px 0 12px; }
.card:not(.free, .pinned, .big) :is(.body .quote, .pic, .pic-cap), .card.asking:not(.free) .body { display: none; }
/* the question box: the line, then the field (the thing that matters), then quieter extras */
.asking .head { padding: 15px 16px 0; }
.asking .hbs { background: none; padding: 0; }
.asking .head .quote { flex: 1; min-width: 0; margin-right: 26px; }
.asking .head .title { padding: 0 26px 0 0; }
.asking .body { padding-top: 10px; padding-bottom: 0; }
.asking .foot { padding: 12px 14px 0; }
.asking .field { min-height: 42px; border-radius: 13px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); padding-right: 6px; }
.asking .field textarea { font-size: 14px; line-height: 20px; border-block-width: 11px; max-height: 122px; }
.asking .go { width: 28px; height: 28px; margin-bottom: 7px; }
.asking .more { padding: 12px 14px 14px; transition: opacity .2s ease; }
/* (once you type your own question they fade back, and keep their place) */
.asking:has(.field textarea:not(:placeholder-shown)) .more:not(:hover, :focus-within) { opacity: .4; }
.asking .more button { background: transparent; box-shadow: inset 0 0 0 1px var(--line); }
.asking .more button:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 30%, transparent); }
/* a follow-up starts a new little section: a hairline, then your question */
.q { font-weight: 600; font-size: 13px; line-height: 18px; letter-spacing: -.01em; margin: 14px 0 6px; padding-top: 14px; border-top: 1px solid var(--hair); }
.turns > .q:first-child { display: none; } /* (the title says it, as in chats) */
/* (how an answer looks is in src/md.js: the same as in the chats) */
.a { font-size: 13.5px; line-height: 1.55; }
${globalThis.MarginMd.css}
.a p { overflow-x: auto; overflow-y: hidden; scrollbar-width: none; } /* (only a formula too long to wrap ever scrolls) */
.a .katex { font-size: 1.05em; }
.root.math-wait .a .tex-src { color: transparent; }
.a a.pg { display: inline-block; padding: 0 6px; border-radius: 6px; font-size: .86em; font-weight: 500; line-height: 1.5; white-space: nowrap; color: var(--muted); background: var(--chip); text-decoration: none; transition: background .15s ease, color .15s ease; } /* "p. 7" */
.a a.pg:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--chip)); }
/* while its answer arrives, a new note is at least as high as the question box it comes from, so nothing below it moves yet */
.card.busy:not(.folded, .tight) { min-height: var(--least, 0px); }
.card.busy .turns > .a:last-child { overflow-x: clip; }
.err { margin-top: 6px; padding: 9px 12px; border-radius: 12px; font-size: 12.5px; line-height: 1.45; background: color-mix(in srgb, #d93025 7%, transparent); }
.dark .err { background: color-mix(in srgb, #ff6b5e 11%, transparent); }
.err-msg { display: block; }
.err-acts { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px; }
.err :is(button, a) { font-size: 12px; color: var(--muted); text-decoration: none; }
.err [data-act="retry"] { color: var(--focus); font-weight: 600; }
.err :is(button, a):hover { text-decoration: underline; }
.foot { flex: none; padding: 0 16px 14px; }
.field { flex: 1; min-width: 0; display: flex; align-items: flex-end; gap: 6px; min-height: 34px; border-radius: 17px; background: var(--chip); padding: 0 5px 0 14px; transition: box-shadow .2s ease, background .2s ease; }
.field:focus-within, .asking .field:focus-within { background: var(--bg); box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 50%, transparent), 0 0 0 4px color-mix(in srgb, var(--accent) 12%, transparent); }
.field textarea { flex: 1; min-width: 0; border: 0; background: none; color: var(--ink); font: inherit; font-size: 13px; line-height: 18px; padding: 0; border-block: 8px solid transparent; outline: none; }
.field textarea::placeholder { color: var(--quiet); }
/* on a PDF: whether this note stays when you close it */
.slim:not(.asking) .field textarea:placeholder-shown + .go { display: none; }
.go { transition: opacity .18s ease, visibility .18s, filter .15s ease; width: 24px; height: 24px; margin-bottom: 5px; border-radius: 50%; display: grid; place-items: center; background: #c96442; color: #fff; flex: none; } /* (the same orange on dark pages: the paler one there hides the white arrow) */
.go:hover { filter: brightness(1.06); }
/* (under an answer, the arrow comes once there's something to send) */
.card:not(.asking) .field textarea:placeholder-shown + .go { opacity: 0; visibility: hidden; }
.more { flex: none; display: flex; flex-wrap: wrap; gap: 8px; padding: 0 16px 14px; }
/* a button's words sit exactly in its middle, whatever the font (older browsers: a hair too high) */
.more button { text-box: trim-both cap alphabetic; }
.more button { max-width: 100%; height: 28px; padding: 0 12px; border-radius: 999px; background: var(--chip); font-size: 12.5px; font-weight: 500; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background .15s ease, color .15s ease, box-shadow .15s ease; }
.more button:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--chip)); }
/* a picture you asked about: its thumbnail sits at the top of the note */
.body > .pic { position: relative; width: fit-content; max-width: calc(100cqw - 32px); margin: 2px 0 10px; border-radius: 10px; background: var(--chip); overflow: hidden; }
.pic::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 .5px var(--line); pointer-events: none; }
.pic canvas { display: block; max-width: 100%; opacity: 0; transition: opacity .22s var(--ease); }
.pic canvas.on { opacity: 1; }
.pic .ph { display: grid; place-items: center; width: 292px; max-width: 100%; height: 64px; color: var(--faint); }
.pic-cap { margin: -4px 0 8px; color: var(--muted); font-size: 12px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.course { display: flex; align-items: center; gap: 2px; margin: 9px 16px 0; font-size: 12px; line-height: 18px; color: var(--muted); }
.course button { all: unset; box-sizing: border-box; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; border-radius: 6px; }
.course b { font-weight: 600; color: var(--ink); }
.course button + button { flex: none; display: grid; place-items: center; width: 20px; height: 20px; opacity: .6; }
.course button[tabindex] { cursor: default; }
.course button:not([tabindex]):hover { opacity: 1; color: var(--ink); }
.course.pick { flex-wrap: wrap; gap: 6px; }
.course.pick button { max-width: 100%; flex: none; display: block; width: auto; height: auto; opacity: 1; padding: 3px 10px; border-radius: 999px; background: var(--chip); color: var(--muted); font-weight: 500; }
.course.pick button[aria-pressed] { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--chip)); }
.course button:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); }
.nopic { margin-top: 8px; padding: 7px 10px; border-radius: 9px; background: var(--chip); color: var(--muted); font-size: 12px; line-height: 1.45; }
/* for a moment, a soft ring around the picture you're asking about */
.ring { position: absolute; border-radius: 8px; pointer-events: none; box-shadow: 0 0 0 2px var(--focus), 0 0 0 7px color-mix(in srgb, var(--focus) 16%, transparent); animation: ring 1.2s var(--ease) both; }
@keyframes ring { 0% { opacity: 0; transform: scale(1.015); } 16% { opacity: 1; transform: none; } 65% { opacity: 1; } 100% { opacity: 0; } }
.a.quiz { border-left: 2.5px solid var(--focus); padding-left: 9px; font-weight: 500; }
.a.check.ok { border-left: 2.5px solid #2e9c5a; padding-left: 9px; }
.a.check.no { border-left: 2.5px solid #d6443a; padding-left: 9px; }

/* (centred by its margins: the animation moves it, which would undo a centring by transform) */
/* on a PDF: your notes, in the corner (notes-bar.js) */
.bar-mount { position: fixed; inset: 0; z-index: 1000; pointer-events: none; --glass-strong: color-mix(in srgb, var(--paper) 94%, transparent); --shadow-lift: var(--lift); }
.toast {
  position: fixed; z-index: 2147482995; left: 0; right: 0; bottom: 24px; margin: 0 auto; width: fit-content; max-width: min(460px, calc(100vw - 32px)); display: flex; align-items: center; gap: 12px;
  padding: 9px 14px; border-radius: 12px; background: var(--paper); box-shadow: var(--lift); font-size: 13px; animation: toast-in .3s var(--spring) backwards; transition: opacity .2s ease, transform .2s ease;
}
.toast.out { opacity: 0; transform: translateY(6px); }
@keyframes toast-in { from { opacity: 0; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: none; } }
.toast button { color: var(--focus); font-weight: 650; }
/* Windows' high contrast switches shadows and tints off, and Margin's shapes are made of those: lines instead */
@media (forced-colors: active) {
  .card, .pill, .sumchip, .askpic, .toast, .dot, .field, .more button, .err { outline: 1px solid CanvasText; outline-offset: -1px; }
  .field:focus-within, .more button:is(:hover, :focus-visible) { outline: 2px solid Highlight; outline-offset: -2px; }
  .swirl { forced-color-adjust: none; }
}
@media (prefers-reduced-motion: reduce) { .pill, .askpic, .card, .card.box, .toast, .ring, .dot { animation: none; } .card.busy .turns > .a:last-child *::after { animation: none !important; } .ring { display: none; } .card, .pic canvas { transition: none; } }
`);

  // ---------- small helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const svg = (d, s = 14) => `<svg viewBox="0 0 16 16" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    pen: svg('<path d="M10.8 2.7a1.6 1.6 0 0 1 2.3 2.3L5.6 12.5l-3 .8.8-3z"/><path d="M9.6 3.9l2.5 2.5"/>', 15),
    close: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'),
    small: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', 11),
    note: svg('<path d="M10.8 2.7a1.6 1.6 0 0 1 2.3 2.3L5.6 12.5l-3 .8.8-3z"/>', 11),
    expand: svg('<path d="M9.5 2.75h3.75V6.5M13.25 2.75 9 7M6.5 13.25H2.75V9.5M2.75 13.25 7 9"/>'),
    shrink: svg('<path d="M13.25 2.75 9.25 6.75M9.25 3.5v3.25h3.25M2.75 13.25l4-4M6.75 12.5V9.25H3.5"/>'),
    copy: svg('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="2"/><path d="M10.5 3.5A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5"/>'),
    up: svg('<path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" stroke-width="1.9"/>', 13),
    check: svg('<path d="M3.5 8.4 6.6 11.4 12.5 4.8" stroke-width="1.9"/>', 12),
    pin: svg('<path d="M10 2.5 13.5 6l-1.6.6-2.3 2.3.2 2.6-1.1 1.1L4.4 8.3l1.1-1.1 2.6.2 2.3-2.3z"/><path d="M6.2 10.2 2.75 13.65"/>'),
    photo: svg('<rect x="2.25" y="3" width="11.5" height="10" rx="2"/><circle cx="6" cy="6.6" r="1.15"/><path d="M13.6 10.6 10.4 7.6 4.2 13"/>', 22),
  };
  // While an answer is on its way: the dots where it will be, and what's really being done (see md.js)
  const { swirl } = globalThis.MarginMd;
  const meanwhile = globalThis.MarginMd.waits(() => shadow);

  // ---------- answers (drawn by src/md.js, as in the chats) ----------
  // KaTeX isn't put on every page you visit: only once a note on this page has a formula. Margin
  // puts it into its own space (the page can't see it) and hands over its style and fonts as data,
  // so the page never loads Margin's files. Until then (or if it can't), a formula shows as its TeX.
  let mathState = ""; // "" · "loading" · "ready" · "failed"
  const { md, line, show, tex, problem, dir, wordsIn, lengthOf, bare, composing, copying, copyNote, asCode, codeIn, queue, redraw, fitField, keepSize, readsOn, keepPlace, atEnd, ownScroll } = globalThis.MarginMd;
  copying(shadow, hear); // (what you copy out of a note pastes the way it reads)
  const typeset = (t, display, as) => {
    if (!window.katex && !mathState) setTimeout(loadMath);
    return tex(t, display, as);
  };
  // (in an answer about a PDF, "[p. 7]" is a small link to that page)
  const PAGE_REF = /\[(pp?\.\s?\d{1,4}(?:\s?(?:[,;–-]|and|&)\s?(?:pp?\.\s?)?\d{1,4})*)(?::[^\]\n]{0,130})?\]/g;
  const pageLinks = (ref) => ref.replace(/(?:pp?\.\s?)?(\d+)/g, (x, n) => (+n && +n <= PDF.pages ? `<a class="pg" href="#page=${n}" data-page="${n}" title="Go to page ${n}">${x}</a>` : x));
  const renderMd = (src, live) => {
    if (!PDF) return md(src, { note: true, live, tex: typeset });
    let s = String(src || "").replace(PAGE_REF, "\ue000$1\ue001");
    if (live) s = s.replace(/\[pp?(?:\.[^\]\n]{0,130})?$/, ""); // (half there)
    return md(s, { note: true, live, tex: typeset }).replace(/\ue000([^\ue001]*)\ue001/g, (_, ref) => pageLinks(ref));
  };
  const quoteHtml = (q) => line(q, { tex: typeset });
  function loadMath() {
    if (mathState) return;
    mathState = "loading";
    root.classList.add("math-wait");
    (PDF ? PDF.math() : Promise.resolve())
      .then(() => chrome.runtime.sendMessage({ type: "page-math" }))
      .then((r) => {
        if (!r || !r.css || !window.katex) throw new Error("no maths");
        const k = new CSSStyleSheet();
        k.replaceSync(r.css);
        shadow.adoptedStyleSheets = [k, ...shadow.adoptedStyleSheets]; // (Margin's own styles come after, and win)
        // (a page with formulas of its own keeps the fonts it has: with every new one the browser works out the whole page again)
        const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const nameOf = (f) => [f.family.replace(/["']/g, ""), f.style, { normal: "400", bold: "700" }[f.weight] || f.weight].join();
        const theirs = new Map([...document.fonts].map((f) => [nameOf(f), f]));
        for (const f of r.fonts || []) {
          const give = () => {
            try {
              document.fonts.add(new FontFace(f.family, bytes(f.data), { style: f.style, weight: f.weight }));
            } catch {}
          };
          const has = theirs.get(nameOf(f));
          if (has && has.status !== "error") has.loaded.catch(give); // (unless it can't be had after all)
          else give();
        }
        mathState = "ready";
      })
      .catch(() => (mathState = "failed"))
      .finally(() => {
        root.classList.remove("math-wait");
        const FORMULAS = /[$\\]|[\^_]\{/;
        for (const n of notes) if (FORMULAS.test(n.quote || "") || n.turns.some((t) => FORMULAS.test(t.a || ""))) render(n);
      });
  }
  const { JUST_ENTER, MEANS_Q, asTyped, newTurn, joined, typedOf, askedOf, today, wantsMore, sentenceEnds } = globalThis.MarginWords;
  const splitTitle = (text, streaming) => globalThis.MarginWords.splitTitle(text, streaming, false);

  // ---------- what the question is about ----------
  const BLOCKY = /^(block|list-item|table-cell|flex|grid|flow-root|table)$/;
  function blockOf(node) {
    let el = node && (node.nodeType === 1 ? node : node.parentElement);
    if (PDF) {
      const p = el && el.closest(".page");
      if (p) return p;
    }
    while (el && el !== document.body && el !== document.documentElement) {
      if (el === up || (BLOCKY.test(getComputedStyle(el).display) && norm(el.innerText).length > 40)) return el; // (never out of the pop-up window it's in)
      el = el.parentElement;
    }
    return document.body;
  }
  // The paragraph around what you highlighted (a little more if it's short), at most ~1800 characters.
  function surrounding(range, quote) {
    if (PDF) {
      // on a PDF: the text around your line on its page
      const t = norm(PDF.pageText(PDF.pageOf(range.startContainer)));
      const at = Math.max(0, t.indexOf(norm(quote).slice(0, 60)));
      const from = Math.max(0, at - 900);
      return (from ? "… " : "") + t.slice(from, from + 1800) + (from + 1800 < t.length ? " …" : "");
    }
    const block = blockOf(range.commonAncestorContainer);
    let text = textOf(block);
    if (text.length < 300 && block !== document.body) {
      const prev = block.previousElementSibling ? textOf(block.previousElementSibling).slice(-600) : "";
      const next = block.nextElementSibling ? textOf(block.nextElementSibling).slice(0, 600) : "";
      text = [prev, text, next].filter(Boolean).join("\n\n");
    }
    if (text.length > 1800) {
      const at = Math.max(0, text.indexOf(norm(codeIn(quote) ?? quote).slice(0, 60)));
      const from = Math.max(0, at - 800);
      text = (from ? "… " : "") + text.slice(from, from + 1800) + " …";
    }
    return text;
  }
  // ---------- the line you double-click ----------
  // As in the chats, the line under your mouse. A short paragraph, a list item or a heading is the
  // line itself; in a longer paragraph it's the sentence; in a table, the row; in code, that line of
  // code. Never on something you click, move or type in, and never where there's no text.
  const NOT_A_LINE = 'a[href], button, input, textarea, select, option, label, summary, video, audio, [draggable="true"], [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"], [role="textbox"], [role="combobox"], [role="gridcell"], [role="treeitem"], margin-page';
  const UNREAD = "script, style, noscript, template, margin-page, rt, rp"; // text nobody sees, and the small reading aids over Japanese words
  const CELL = "td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]"; // (some sites build a table without the table tags)
  const ROW = "tr, [role=row]";
  const SHORT_LINE = 140; // up to this many letters, a paragraph is one line
  // Formulas on the page, as TeX: KaTeX, MathJax, MathML, and Wikipedia's (a picture whose
  // description is the TeX). "": it isn't one, or it doesn't say its TeX (then its text is read as it is).
  const FORMULA = ".katex, .mwe-math-element, mjx-container, .MathJax, .MathJax_SVG, math";
  const mathRead = new WeakMap(); // (each read once: a page can have thousands)
  function fromMathML(el) {
    const own = el.querySelector("mjx-math[data-latex], svg > g[data-latex], svg > g > g[data-latex]"); // (MathJax 4)
    if (own && own.dataset.latex) return own.dataset.latex;
    const m = el.localName === "math" ? el : el.querySelector("math");
    if (!m || !globalThis.MarginMathML) return "";
    const had = mathRead.get(m);
    if (had && had.text === m.textContent) return had.tex;
    const tex = globalThis.MarginMathML(m);
    mathRead.set(m, { text: m.textContent, tex });
    return tex;
  }
  function texOf(el) {
    if (!el.matches(FORMULA)) return "";
    const note = el.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="TeX"]');
    const pic = el.querySelector("img[alt]");
    const ml = el.matches("math") ? el : el.querySelector("math[alttext]");
    const old = (el.closest(".MathJax_Display, .MathJax_SVG_Display") || el).nextElementSibling; // (MathJax 2 keeps it in a script beside the formula)
    const t = (note && note.textContent) || (pic && pic.alt) || (ml && ml.getAttribute("alttext")) || (old && /^math\/tex/.test(old.type || "") && old.textContent) || fromMathML(el);
    const bare = norm(t).replace(/^\{\\(?:display|text|script)style\s*([\s\S]*)\}$/, "$1").trim();
    return bare.includes("$") ? "" : bare;
  }
  // the whole formula a spot is in, or null
  function formulaOf(node) {
    let f = null;
    for (let el = node && (node.nodeType === 1 ? node : node.parentElement); el && (el = el.closest(FORMULA)); el = el.parentElement) if (texOf(el)) f = el;
    return f;
  }
  // A site that puts each word in a box of its own (a transcript that lights up as it's read, a title that
  // moves): a word in such a row is a piece of its line.
  const oneWord = (el) => {
    const t = el.childElementCount > 40 ? "" : el.textContent;
    return t.length < 60 && /^\s*\S{1,40}\s*$/.test(t);
  };
  const wordRows = new WeakMap(); // (looked at once: a page can have thousands of words)
  const rowOfWords = (row) => {
    const n = row.childNodes.length;
    const had = wordRows.get(row);
    if (had && had.n === n) return had.is;
    const cs = getComputedStyle(row);
    const all = /flex$/.test(cs.display) && /^row/.test(cs.flexDirection) ? [...row.children] : [];
    const is = all.length > 3 && all.filter(oneWord).length >= all.length * 0.75;
    wordRows.set(row, { n, is });
    return is;
  };
  const wordInRow = (el) => !!el.parentElement && rowOfWords(el.parentElement) && oneWord(el) && !(parseFloat(getComputedStyle(el).paddingLeft) > 4);
  // ...often with no space between them, only a gap
  function gapBefore(el) {
    const p = el.previousSibling;
    if (!p || p.nodeType !== 1 || getComputedStyle(el).display === "inline" || !oneWord(el) || !oneWord(p) || /\s$/.test(p.textContent)) return false;
    const [a, b] = [p.getBoundingClientRect(), el.getBoundingClientRect()];
    return !!a.width && !!b.width && (Math.abs(b.left - a.right) > 1.5 || Math.abs(b.top - a.top) > a.height / 2);
  }
  // A block of its own (a paragraph, a list item, a cell), not a piece inside a line.
  const isBlock = (el) => {
    const d = getComputedStyle(el).display;
    if (/^(none|inline|contents|ruby|math)/.test(d)) return /^inline-/.test(d) && el.textContent.length > SHORT_LINE;
    if (wordInRow(el)) return false;
    // (a big first letter, as in magazines, is still part of its word)
    return getComputedStyle(el).cssFloat === "none" || el.textContent.trim().length > 2;
  };
  // Words only a screen reader gets: a box a pixel small, somewhere in the middle of a sentence.
  const unseen = (el) => {
    if (el.offsetWidth > 1 && el.offsetHeight > 1) return false;
    const cs = getComputedStyle(el);
    return /^(absolute|fixed)$/.test(cs.position) && cs.display !== "none" && (cs.overflow !== "visible" || cs.clip !== "auto" || cs.clipPath !== "none");
  };
  // Something set aside in the middle of a sentence, not part of it: a hover tip, a footnote that pops
  // up, a note or a photo's caption floating beside the text.
  function aside(el) {
    let p = el.previousSibling;
    if (!p) return false;
    const cs = getComputedStyle(el);
    if (!/^(absolute|fixed)$/.test(cs.position) && cs.cssFloat === "none") return false;
    while (p && (p.nodeType === 3 ? !/\S/.test(p.data) : p.nodeType !== 1 || p.matches("input") || getComputedStyle(p).display === "none")) p = p.previousSibling;
    if (!p || p.nodeName === "BR" || ![...el.parentElement.childNodes].some((n) => n.nodeType === 3 && /\S/.test(n.data))) return false;
    const long = el.textContent.trim().length;
    return long > 2 && long < 1200 && !el.closest(FORMULA) && !texOf(el) && (p.nodeType === 3 || !isBlock(p) || aside(p));
  }
  // Lines broken by hand (a .txt file): without the empty space each one starts with.
  function unindented(r) {
    const { startContainer: n, startOffset: a, endOffset: b } = r;
    if (n.nodeType !== 3 || n !== r.endContainer || b - a > 5000 || !/\n[^\S\n]+\S/.test(n.data.slice(a, b)) || !/^(pre|break)/.test(getComputedStyle(n.parentElement).whiteSpaceCollapse || getComputedStyle(n.parentElement).whiteSpace)) return [r];
    return [...n.data.slice(a, b).matchAll(/\S(?:[^\n]*\S)?/g)].map((m) => {
      const q = document.createRange();
      q.setStart(n, a + m.index);
      q.setEnd(n, a + m.index + m[0].length);
      return q;
    });
  }
  // The pieces of a line, without what's set aside in it: usually just the one.
  const cutUp = new WeakMap();
  function pieces(range) {
    let out = cutUp.get(range);
    if (out) return out;
    out = [];
    let from = null; // (where the next piece starts, once something is left out)
    const w = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_ELEMENT);
    const end = range.endContainer;
    w.currentNode = range.startContainer; // (from there to where it ends, not through all of a long page)
    for (let el = w.nextNode(); el; el = w.nextNode()) {
      if (end.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !end.contains(el)) break;
      if (!range.intersectsNode(el) || el.contains(range.startContainer) || (from && from.contains(el)) || !aside(el)) continue;
      const r = range.cloneRange();
      if (from) r.setStartAfter(from);
      r.setEndBefore(el);
      out.push(r);
      from = el;
    }
    if (from && !from.contains(range.endContainer)) {
      const r = range.cloneRange();
      r.setStartAfter(from);
      out.push(r);
    }
    if (!from) out.push(range);
    if (!PDF) out = out.flatMap(unindented);
    cutUp.set(range, out);
    return out;
  }
  // What the browser tints of a line (its words), and what Margin does (its formulas): the browser
  // would give every sign of a formula a small box of its own, and one that's drawn none at all.
  const parted = new WeakMap();
  function litOf(range) {
    let lit = parted.get(range);
    if (lit) return lit;
    lit = { words: pieces(range), sums: [], all: null }; // (all: both, in the order you read them)
    const at = range.commonAncestorContainer;
    if (!PDF && at.nodeType === 1) {
      const inIt = [...at.querySelectorAll(FORMULA)].filter((f) => !(f.parentElement && f.parentElement.closest(FORMULA)) && range.intersectsNode(f));
      // (not one you marked a part of)
      lit.sums = inIt.filter((f) => !f.contains(range.startContainer) && !f.contains(range.endContainer) && lit.words.some((q) => q.intersectsNode(f)));
      if (lit.sums.length) {
        lit.all = lit.words.flatMap((q) => {
          const out = [];
          let rest = q.cloneRange();
          for (const f of lit.sums) {
            if (!rest.intersectsNode(f)) continue;
            const before = rest.cloneRange();
            before.setEndBefore(f);
            out.push(before, f);
            rest.setStartAfter(f);
          }
          return [...out, rest].filter((x) => x instanceof Element || /\S/.test(x.toString()));
        });
        lit.words = lit.all.filter((x) => !(x instanceof Element));
      }
    }
    parted.set(range, lit);
    return lit;
  }
  // Where a formula shows, in the window: usually one box, two when it runs on to the next line.
  const DRAWN = ".katex-html .base, img, svg, mjx-math, .MathJax nobr, .mwe-math-fallback-image-inline";
  function boxesOf(f) {
    const parts = [...f.querySelectorAll(DRAWN)].filter((x) => !x.parentElement.closest("svg, img"));
    const seen = (list) => list.map((x) => x.getBoundingClientRect()).filter((q) => q.width > 2 && q.height > 2);
    const rows = [];
    for (const { left, right, top, bottom } of seen(parts).length ? seen(parts) : seen([f])) {
      const row = rows.find((x) => Math.min(x.bottom, bottom) - Math.max(x.top, top) > Math.min(x.bottom - x.top, bottom - top) / 2);
      if (row) Object.assign(row, { left: Math.min(row.left, left), right: Math.max(row.right, right), top: Math.min(row.top, top), bottom: Math.max(row.bottom, bottom) });
      else rows.push({ left, right, top, bottom });
    }
    // (a long one in a box that scrolls sideways: what shows of it)
    for (let p = f.parentElement, i = 0; p && p !== document.body && i < 4; p = p.parentElement, i++) {
      if (getComputedStyle(p).overflowX === "visible") continue;
      const b = p.getBoundingClientRect();
      for (const x of rows) (x.left = Math.max(x.left, b.left)), (x.right = Math.min(x.right, b.right));
    }
    return rows.filter((x) => x.right > x.left);
  }
  // Where a line shows, in the window. Not where it goes on out of sight, in a box that scrolls
  // sideways (code, a long formula), and not the copy of a formula that's there for screen readers.
  const frames = new WeakMap(); // the boxes a line may be cut off by
  function rectsOf(range) {
    if (PDF) return PDF.rects(range);
    return seenIn(range, litOf(range).all);
  }
  // Of a line's rows, those before it goes on at the top of the next column: a note is where its line starts
  const startOf = (rects) => {
    const on = rects.findIndex((q) => q.bottom < rects[0].top - 4);
    return on > 0 ? rects.slice(0, on) : rects;
  };
  // …and the box around them, in the window (null: it doesn't show)
  const boxAt = (range) => {
    const rects = startOf(rectsOf(range));
    if (!rects.length) return null;
    const [left, top] = ["left", "top"].map((k) => Math.min(...rects.map((q) => q[k])));
    const [right, bottom] = ["right", "bottom"].map((k) => Math.max(...rects.map((q) => q[k])));
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  };
  function framesOf(range) {
    if (!frames.has(range)) {
      const cut = [];
      const at = range.commonAncestorContainer;
      for (let p = at.nodeType === 1 ? at : at.parentElement; p && p !== document.body && cut.length < 3; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) cut.push(p);
      frames.set(range, cut);
    }
    return frames.get(range);
  }
  function seenIn(range, all, plain) {
    const rects = (all ? all.flatMap((x) => (x instanceof Element ? boxesOf(x) : [...x.getClientRects()])) : plain ? [...range.getClientRects()] : everyRect(range)).filter((q) => q.right - q.left > 0.5 && q.bottom - q.top > 0.5);
    let [lo, hi] = [-Infinity, Infinity];
    for (const p of framesOf(range)) {
      if (p.scrollWidth <= p.clientWidth + 1) continue;
      const b = p.getBoundingClientRect();
      if (b.width) (lo = Math.max(lo, b.left)), (hi = Math.min(hi, b.right));
    }
    const put = ({ left, right, top, bottom }) => ({ left: Math.min(Math.max(left, lo), hi - 1), right: Math.max(Math.min(right, hi), lo + 1), top, bottom });
    if (lo === -Infinity) return rects.map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
    const seen = rects.filter((q) => q.right > lo && q.left < hi);
    return (seen.length ? seen : rects).map(put); // (all of it out of sight: at the edge it went over)
  }
  // how far under the bottom of its words a line's underline is (see tint)
  const drops = new Map();
  let pen = null;
  function dropOf(el) {
    const font = getComputedStyle(el).font;
    if (!drops.has(font)) {
      pen = pen || document.createElement("canvas").getContext("2d");
      pen.font = font;
      drops.set(font, 5 - (pen.measureText("x").fontBoundingBoxDescent || 4));
    }
    return drops.get(font);
  }
  const everyRect = (range) => pieces(range).flatMap((r) => [...r.getClientRects()]);
  const blockAt = (node) => {
    let el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el !== document.body && !isBlock(el)) el = el.parentElement;
    return el;
  };
  // What a stretch of the page says: each formula once, as $TeX$, and "|" between a row's cells.
  function read(range) {
    if (PDF) return norm(range.toString());
    const out = [];
    let last = null; // the block the words before these are in
    const say = (t, at) => {
      const b = blockAt(at);
      if (last && b && b !== last) {
        const [c1, c2] = [last.closest(CELL), b.closest(CELL)];
        out.push(c1 && c2 && c1 !== c2 && c1.closest(ROW) === c2.closest(ROW) ? " | " : " ");
      }
      last = b;
      out.push(t);
    };
    // From the child the stretch starts in to the one it ends in. (Asking the browser about each child
    // takes longer the more there are: a page with a very big block of code stood still.)
    const { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = range;
    const inside = (n, x) => {
      while (x && x.parentNode !== n) x = x.parentNode;
      return x;
    };
    const visitAll = (n) => {
      let c = n === sc ? n.childNodes[so] : n.contains(sc) ? inside(n, sc) : n.firstChild;
      const last = n === ec ? n.childNodes[eo - 1] : n.contains(ec) ? inside(n, ec) : n.lastChild;
      if (!last || (n === sc && n === ec && so >= eo)) return;
      for (; c; c = c === last ? null : c.nextSibling) visit(c);
    };
    const visit = (n) => {
      if (n.nodeType === 3) {
        const t = n.data.slice(n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : undefined);
        if (/\S/.test(t)) say(t, n);
        else out.push(" ");
      } else if (n.nodeType === 1 && !n.matches(UNREAD) && getComputedStyle(n).display !== "none") {
        const f = texOf(n);
        if (f) say(`$${f}$`, n.parentElement);
        else if (unseen(n) || (!n.contains(range.startContainer) && aside(n))) return;
        else if (n.tagName === "BR") out.push(" ");
        else {
          if (gapBefore(n)) out.push(" ");
          visitAll(n);
        }
      }
    };
    visit(range.commonAncestorContainer);
    return norm(out.join(""));
  }
  const textOf = (el) => (el !== document.body && el.querySelector(FORMULA) ? read(rangeOf(el)) : el.matches("pre") ? el.innerText.replace(/^\s*\n|\s+$/g, "") : norm(el.innerText));
  // Code: in a <pre> or <code>, or set as code is (one width for every letter, its line breaks kept)
  function isCode(el) {
    if (el.closest("pre, code")) return true;
    const cs = getComputedStyle(el);
    return /^(pre|break)/.test(cs.whiteSpaceCollapse || cs.whiteSpace) && /mono|menlo|consolas|courier/i.test(cs.fontFamily);
  }
  // Text wrapped by hand (a .txt file, an RFC, old course notes): its lines break where the next word
  // didn't fit, in the middle of a sentence. From where to where the lines around a..b run on in one
  // piece, or null: they are lines of their own (code, a poem, an address, a list).
  function wrapped(flat, a, b, kept) {
    const line = (from, to) => {
      const raw = flat.slice(from, to).replace(/\s+$/, "");
      const t = raw.trimStart();
      return { from, to, t, wide: kept ? raw.length : t.replace(/\s+/g, " ").length };
    };
    // (letters and spaces, no columns, no signs of code)
    const prose = ({ t }) => {
      const letters = (t.match(/[\p{L}\p{M}\s]/gu) || []).length;
      return letters > t.length * 0.8 && !/\S {3,}\S|\t|[{}=]$|=>|[=!]=| = |\w\(\w*[,)]|\w\[\w|^(?:\/\/|\/\*|#|--|<|\$ )/.test(t);
    };
    const starts = ({ t }) => /^(?:[-–•*+]|o(?= {2})|\d{1,3}[.)]|\(?\p{L}\)|\[\d+\])\s/u.test(t); // an item of a list
    const list = [line(a, b)];
    if (!prose(list[0])) return null;
    for (let i = 0; i < 60 && !starts(list[0]) && list[0].from > 0; i++) {
      const to = list[0].from - 1;
      const up = line(to ? flat.lastIndexOf("\n", to - 1) + 1 : 0, to);
      if (!up.t || !prose(up)) break;
      list.unshift(up);
    }
    for (let i = 0; i < 60 && list.at(-1).to < flat.length; i++) {
      const from = list.at(-1).to + 1;
      const end = flat.indexOf("\n", from);
      const down = line(from, end < 0 ? flat.length : end);
      if (!down.t || !prose(down) || starts(down)) break;
      list.push(down);
    }
    const full = Math.max(...list.map((x) => x.wide));
    // (some lines have to start in the middle of a sentence)
    if (list.length < 2 || full < 50 || list.slice(1).filter((x) => /^\p{Ll}/u.test(x.t)).length < (list.length - 1) * 0.3) return null;
    const runsOn = (x, next) => x.wide + 1 + /^\S+/.exec(next.t)[0].length > full * 0.92;
    let i = list.findIndex((x) => x.from === a);
    let j = i;
    while (i && runsOn(list[i - 1], list[i])) i--;
    while (j < list.length - 1 && runsOn(list[j], list[j + 1])) j++;
    return i === j ? null : [list[i].from, list[j].to];
  }
  // You dragged over part of a text file: is that sentences (wrapped by hand), or code?
  function sentencesIn(range, el) {
    const block = blockAt(el);
    const bits = ownText(block);
    const flat = bits.map((x) => x.s).join("");
    const [a, b] = [[range.startContainer, range.startOffset], [range.endContainer, range.endOffset]].map(([n, i]) => {
      const bit = bits.find((x) => x.n === n);
      return bit ? bit.at + i : -1;
    });
    if (a < 0 || b < 0) return false;
    const { whiteSpaceCollapse, whiteSpace } = getComputedStyle(block);
    const kept = /^(pre|break)/.test(whiteSpaceCollapse || whiteSpace);
    let [all, run] = [0, 0];
    for (let from = flat.lastIndexOf("\n", a - 1) + 1, to; from < b; from = to + 1) {
      to = flat.indexOf("\n", from);
      if (to < 0) to = flat.length;
      if (!/\S/.test(flat.slice(Math.max(a, from), Math.min(b, to)))) continue;
      all++;
      if (wrapped(flat, from, to, kept)) run++;
    }
    return run > all / 2; // (a heading between them is a line of its own)
  }
  // A block's own text, piece by piece: { n: a text node or a formula, s: its characters, at }, with
  // a "\n" wherever a line has to end (a <br>, a line of code, a block inside it).
  function ownText(block) {
    const bits = [];
    let at = 0;
    const put = (n, s) => (bits.push({ n, s, at }), (at += s.length));
    const visit = (el) => {
      const cs = getComputedStyle(el);
      const kept = /^(pre|break)/.test(cs.whiteSpaceCollapse || cs.whiteSpace); // its line breaks show
      for (const c of el.childNodes) {
        if (c.nodeType === 3) put(c, c.data.replace(kept ? /[^\S\n]/g : /\s/g, " "));
        else if (c.nodeType !== 1 || c.matches(UNREAD) || getComputedStyle(c).display === "none") continue;
        else if (c.tagName === "BR") put(null, "\n");
        else {
          const tex = texOf(c);
          if (!tex && (unseen(c) || aside(c))) continue;
          const own = c.matches(FORMULA) ? /^(?:block|flex|grid|table)/.test(getComputedStyle(c).display) : isBlock(c);
          if (own) put(null, "\n");
          else if (gapBefore(c)) put(null, " ");
          if (tex || c.matches(FORMULA)) put(c, "\uFFFC"); // (one that doesn't say its TeX is still a piece of its line)
          else if (!own) visit(c);
          if (own) put(null, "\n");
        }
      }
    };
    visit(block);
    return bits;
  }
  // The stretch from character a to b of a block's own text, without the spaces around it.
  function stretch(bits, flat, a, b) {
    while (a < b && /\s/.test(flat[a])) a++;
    while (b > a && /\s/.test(flat[b - 1])) b--;
    if (a >= b) return null;
    const from = bits.find((x) => x.n && x.at + x.s.length > a);
    const to = bits.findLast((x) => x.n && x.at < b);
    const r = document.createRange();
    if (from.n.nodeType === 3) r.setStart(from.n, a - from.at);
    else r.setStartBefore(from.n);
    if (to.n.nodeType === 3) r.setEnd(to.n, b - to.at);
    else r.setEndAfter(to.n);
    return r;
  }
  // A row of a table of facts (not a table that only lays out the page), or null.
  function rowOf(block) {
    const row = block.closest(CELL) && block.closest(ROW);
    const cells = row ? [...(row.cells || row.querySelectorAll(CELL))].filter((c) => /\S/.test(c.textContent)) : [];
    if (cells.length < 2 || norm(row.textContent).length > 300 || row.querySelector("table") || /^(presentation|none)$/.test(row.closest("table")?.getAttribute("role") || "")) return null;
    const r = document.createRange();
    r.setStart(cells[0], 0);
    r.setEnd(cells[cells.length - 1], cells[cells.length - 1].childNodes.length);
    return r;
  }
  // is the mouse on this text, not on a blank spot beside or below it?
  const onText = (range, e) => (PDF ? everyRect(range) : rectsOf(range)).some((q) => q.right > q.left && e.clientX > q.left - 6 && e.clientX < q.right + 6 && e.clientY > q.top - (q.bottom - q.top) * 0.45 && e.clientY < q.bottom + (q.bottom - q.top) * 0.45);
  // A word worth a "What does it mean?" of its own (not "the" or "of").
  const COMMON = new Set("the and for are but not you all any can had her was one our out has him his how its may new now old see two way who did get got let put say she too use that with have this will your from they know want been good much some time very when come here just like long make many more only over such take than them well were what also into then there these those their which while where would could should about after again being below between both does down during each further most once other same under until each every because before since still upon than though through near above among around along across toward towards within without against behind beside besides beyond outside inside almost always never often sometimes again quite rather really maybe perhaps however therefore instead less least few several another others everything something nothing anything someone anyone everyone ever yet else".split(" "));
  const askable = (w) => (/^\p{L}[\p{L}\p{M}'’-]{2,29}$/u.test(w) && !COMMON.has(w.toLowerCase())) || /^[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]{2,12}$/.test(w);
  // On something you press, move or type in? (Also when it's inside a site's own component.)
  const pressable = (e) => e.composedPath().some((x) => x instanceof Element && x.matches(NOT_A_LINE));
  // The word under the mouse, where the browser may not select it.
  function wordUnder(e) {
    const r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
    if (!r || r.startContainer.nodeType !== 3) return null;
    const t = r.startContainer.data;
    let [a, b] = [r.startOffset, r.startOffset];
    while (a && /\S/.test(t[a - 1])) a--;
    while (b < t.length && /\S/.test(t[b])) b++;
    r.setStart(r.startContainer, a);
    r.setEnd(r.startContainer, b);
    return r;
  }
  // { range, quote, word }: what you double-clicked; null: nothing to ask about there.
  function lineAt(e) {
    const el = e.composedPath()[0];
    if (!(el instanceof Element) || pressable(e) || el.isContentEditable || document.designMode === "on") return null;
    const f = formulaOf(el);
    if (!f && (el instanceof SVGElement || getComputedStyle(el).cursor === "pointer")) return null;
    const sel = getSelection();
    const locked = !f && !PDF && (sel.isCollapsed || getComputedStyle(el).userSelect === "none"); // the site lets nobody select its text (or a script of its own stops it)
    if (locked && !/^(auto|text|default)$/.test(getComputedStyle(el).cursor)) return null;
    const r = locked ? wordUnder(e) : sel.rangeCount ? sel.getRangeAt(0) : null;
    const picked = norm(locked ? r : sel);
    if (!f && /\s/.test(picked)) return null; // you went on to select more than a word: that's what you mean
    let at = f || (r && r.startContainer);
    const aid = at && !f && at.parentElement && at.parentElement.closest("rt"); // (a reading aid: the word it's over)
    if (aid) at = document.createTreeWalker(aid.closest("ruby") || aid, NodeFilter.SHOW_TEXT).nextNode();
    if (!at || (!f && at.nodeType !== 3)) return null;
    const hull = f || at.parentElement.closest(FORMULA); // (or a formula that doesn't say its TeX)
    const block = blockAt(hull ? hull.parentElement : at);
    if (!block || !block.contains(e.target)) return null; // (e.target: a site's own component, when the words show inside one)
    let range = PDF ? null : rowOf(block);
    let run = null;
    if (!range) {
      const bits = PDF ? PDF.paragraph(at) : ownText(block);
      const bit = bits.find((b) => b.n === at || (b.n && b.n.nodeType === 1 && b.n.contains(at)));
      if (!bit) return null;
      const flat = bits.map((b) => b.s).join("");
      const pos = bit.at + (f ? 0 : Math.min(r.startOffset, Math.max(0, bit.s.length - 1)));
      let a = pos ? flat.lastIndexOf("\n", pos - 1) + 1 : 0;
      let b = flat.indexOf("\n", pos);
      if (b < 0) b = flat.length;
      if (!PDF && !f && !block.closest("h1, h2, h3, h4, h5, h6")) run = wrapped(flat, a, b, /^(pre|break)/.test(getComputedStyle(block).whiteSpaceCollapse || getComputedStyle(block).whiteSpace));
      if (run) [a, b] = run;
      if (run || (lengthOf(flat.slice(a, b)) > SHORT_LINE && !block.closest("pre, h1, h2, h3, h4, h5, h6"))) {
        const ends = sentenceEnds(flat.slice(a, b).replace(/\n/g, " "));
        const i = ends.findIndex((end) => pos - a < end);
        b = a + ends[i];
        if (i) a += ends[i - 1];
      }
      // the site's own link sign ("#", "¶") beside a heading isn't part of the line
      const said = bits.filter((x) => x.n && x.at < b && x.at + x.s.length > a && /\S/.test(x.s));
      const sign = (x) => x && x !== bit && x.n.nodeType === 3 && /^\s*[#¶§🔗]\s*$/u.test(x.s) && x.n.parentElement.closest("a[href]");
      if (sign(said.at(-1))) b = said.at(-1).at;
      if (sign(said[0])) a = said[0].at + said[0].s.length;
      // nor is a button after it ("Copy", "See more"); one that's a word of the sentence is
      for (let x; (x = said.pop()) && x !== bit && x.at < b && x.n.nodeType === 3; b = x.at) {
        const button = x.n.parentElement.closest("button, [role=button]");
        if (!button || !block.contains(button) || (/[^\s.!?…:]\s+$/.test(flat.slice(a, x.at)) && !block.closest("h1, h2, h3, h4, h5, h6"))) break;
      }
      range = stretch(bits, flat, a, b);
    }
    if (!range || !onText(range, e)) return null;
    const said = read(range);
    if (!said || (locked && lengthOf(said) < 25)) return null; // (locked: a sentence, not a label of an app or a game)
    const quote = !f && !run && isCode(block) ? asCode(said.slice(0, 1400)) : said;
    const word = picked.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    return { range, quote, picked, word: !f && askable(word) && word !== said ? { range: r.cloneRange(), quote: word } : null };
  }

  const pageTitle = () => {
    if (PDF) return PDF.title;
    const h1 = norm(document.querySelector("h1") && document.querySelector("h1").innerText);
    const t = norm(document.title);
    return h1 && !t.toLowerCase().includes(h1.toLowerCase()) ? `${t} — ${h1}` : t || h1 || location.hostname;
  };

  // ---------- the question, as the assistant sees it ----------
  const TITLE_ASK = 'Last, on its own final line, write "Note title:" (that label in English, just like that) and a 2 to 6 word title naming what you explained, so it makes sense on its own in a list of notes.';
  // A note's subject ("Economics", "Cooking") sorts it in your backup folder, next to your chat
  // notes; subjects you already have are offered first, so the same field keeps the same name.
  let subjects = [];
  chrome.storage.local.get("subjects").then((r) => Array.isArray(r.subjects) && (subjects = r.subjects)).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.subjects && Array.isArray(ch.subjects.newValue) && (subjects = ch.subjects.newValue));
  const subjectAsk = (last) => {
    const known = subjects.filter((x) => typeof x === "string").slice(0, 40).map((x) => x.replace(/["\n]/g, "").slice(0, 40));
    return `${last ? "Last, on its own final line" : "Just before that title line, on its own line"}, write "Subject:" and the school subject or broad field this belongs to, 1 to 3 words (for example "Economics", "Biology", "Cooking").${known.length ? ` If it fits one of these, use exactly that name: ${known.join("; ")}.` : ""}`;
  };
  const RULES = [
    "Answer like a tiny note in the margin: one or two short sentences, under 40 words. Only the key point. If I'm asking about a step in a derivation, proof or calculation, use the few short lines it takes to show why it follows from the step before (up to about 80 words), and no more. No preamble.",
    "Answer like a note in the margin: as short as the question allows. Explain the why, not just the what. No preamble and no recap.",
    "Explain it thoroughly, step by step, with a small example if it helps (up to about 300 words). No preamble and no recap.",
  ];
  // Formulas, when there are any: delimiters that every engine keeps (chatgpt.com's Markdown eats
  // the backslashes in $…$) and that the note typesets.
  const MATH_ASK = "If you write a formula, write it in LaTeX as \\(...\\) inline and \\[...\\] on its own line (never $), with balanced braces, never in a code block.";
  const lenNow = () => Math.max(0, Math.min(2, defaultLen));
  const rules = () => `${RULES[lenNow()]} ${MATH_ASK}`;
  // The whole page, as text: the article if there is one, else the main part, else everything.
  // The page's main text (its article or main part, else the whole page), tidied
  // Pictures are in it too, where they sit, as "[Picture: its description — its caption]", so the
  // assistant knows they're there (only their words: a picture itself goes only when you ask
  // about it). mark: the picture you're asking about, marked ⟦like this⟧.
  function mainText(mark) {
    const pick = [...document.querySelectorAll("article, main, [role=main]")].sort((a, b) => (b.innerText || "").length - (a.innerText || "").length)[0];
    let el = pick && (pick.innerText || "").trim().length > 400 ? pick : document.body;
    if (mark && !el.contains(mark)) el = document.body;
    // (the space a line of code starts with stays: in Python it says what belongs together)
    const text = String(el.innerText || "").replace(/(\S)[ \t]+/g, "$1 ").replace(/\n\s*\n/g, "\n\n").trim();
    try {
      return withMore(el, text, mark);
    } catch {
      return text;
    }
  }
  function pageText() {
    const t = mainText();
    return t.length > 24000 ? `${t.slice(0, 24000)}\n[… the rest of the page is left out …]` : t;
  }
  // The page with the part you mean marked ⟦like this⟧, so a question about one line is answered
  // knowing the whole page, as a note on a chat knows the whole chat. A long page keeps its start
  // and the stretch around your part.
  const PAGE_CAP = 16000;
  function pageAround(note) {
    let t;
    let at;
    if (note.kind === "picture") {
      // the picture is marked where it sits (if it's still on the page)
      t = mainText(pictureEl(note));
      at = t.indexOf("⟦");
    } else {
      t = mainText();
      const q = norm(note.quote);
      if (q.length < 2) return t.length > PAGE_CAP ? `${t.slice(0, PAGE_CAP)}\n[…]` : t;
      // where your paragraph is, then your words inside it (the same words can appear more than once)
      const para = norm(note.context || "").replace(/^… /, "").slice(0, 80);
      const re = seek(q, "\\s+", "[\\s\\S]{0,400}?");
      const code = codeIn(q) != null;
      const pre = norm(note.before).replace(/\s/g, "").slice(-30); // (the words right before it, if they're there; else its paragraph)
      const lead = pre.length > 7 && new RegExp([...pre].map(escRe).join("\\s*")).exec(t);
      const start = lead ? lead.index + lead[0].length : para ? Math.max(0, t.search(new RegExp(para.trim().split(" ").map(escRe).join("\\s+")))) : 0;
      if (re) re.lastIndex = start;
      // (as it stands, its formulas too; else its words in order. From there, or from the top)
      const own = new RegExp(q.split(" ").map(escRe).join("\\s+"), "g");
      own.lastIndex = start;
      const whole = seek(norm((cards.get(note.id) || {}).words) || q, "\\s+", "[\\s\\S]{0,400}?"); // (with the words in it that nobody sees)
      const tight = () => (q.length > 7 && q.length < 600 ? new RegExp(q.split(" ").map(escRe).join("\\s*")).exec(t) : null); // (each word in a box of its own: no spaces between them)
      const m = own.exec(t) || own.exec(t) || (re && (re.exec(t) || re.exec(t))) || (whole && whole.exec(t)) || tight();
      at = m ? m.index : -1;
      if (m) t = `${t.slice(0, at)}⟦${code ? m[0] : q}⟧${t.slice(at + m[0].length)}`;
    }
    if (t.length <= PAGE_CAP) return t;
    if (at < 0 || at < PAGE_CAP * 0.6) return `${t.slice(0, PAGE_CAP)}\n[… the rest of the page is left out …]`;
    const head = Math.floor(PAGE_CAP * 0.25);
    const from = Math.max(head, at - Math.floor(PAGE_CAP * 0.4));
    const to = Math.min(t.length, from + (PAGE_CAP - head));
    return `${t.slice(0, head)}\n[…]\n${t.slice(from, to)}${to < t.length ? "\n[… the rest of the page is left out …]" : ""}`;
  }
  // What the page says about itself: site, description, author, date, and the structured details
  // many pages carry for search engines (a job ad's employer, place and pay; a product's price;
  // a recipe's times), which often aren't in the visible text near what you picked.
  const SKIP_TYPES = /^(WebSite|BreadcrumbList|SearchAction|ImageObject|SiteNavigationElement|WPHeader|WPFooter|ListItem|Organization|Person|WebPage)$/;
  function pageFacts() {
    const meta = (sel) => norm((document.querySelector(sel) || {}).content || "");
    const facts = [];
    facts.push(`Site: ${meta('meta[property="og:site_name"]') || location.hostname.replace(/^www\./, "")}`);
    const desc = meta('meta[name="description"]') || meta('meta[property="og:description"]');
    if (desc) facts.push(`How it describes itself: ${trimTo(desc, 300)}`);
    const by = meta('meta[name="author"]') || meta('meta[property="article:author"]');
    if (by && !/^https?:/.test(by)) facts.push(`By: ${trimTo(by, 80)}`);
    const time = document.querySelector("time[datetime]");
    const when = meta('meta[property="article:published_time"]') || meta('meta[itemprop="datePublished"]') || (time && time.getAttribute("datetime")) || "";
    if (/^\d{4}-\d\d/.test(when)) facts.push(`Published: ${when.slice(0, 10)}`);
    const plain = (v) => norm(String(v).replace(/<[^>]+>/g, " ")).replace(/^https?:\/\/schema\.org\//, "");
    const valueOf = (v) => {
      if (v == null) return "";
      if (typeof v !== "object") return plain(v);
      if (Array.isArray(v)) return v.map(valueOf).filter(Boolean).slice(0, 4).join(", ");
      if (v.name) return plain(v.name);
      const parts = ["value", "minValue", "maxValue", "unitText", "currency", "price", "priceCurrency", "streetAddress", "addressLocality", "addressRegion", "addressCountry", "address"].map((k) => (v[k] != null ? valueOf(v[k]) : "")).filter(Boolean);
      return parts.join(" ");
    };
    let room = 1400;
    const seen = new Set();
    const visit = (o) => {
      if (!o || typeof o !== "object" || room <= 0) return;
      if (Array.isArray(o)) return o.forEach(visit);
      if (o["@graph"]) visit(o["@graph"]);
      const type = [].concat(o["@type"] || [])[0];
      if (!type || SKIP_TYPES.test(type) || seen.has(o)) return;
      seen.add(o);
      const bits = [];
      for (const [k, v] of Object.entries(o)) {
        if (k[0] === "@" || /^(image|logo|url|sameAs|mainEntityOfPage|potentialAction|publisher|breadcrumb|isPartOf|thumbnailUrl|identifier|inLanguage|keywords|articleBody)$/.test(k)) continue;
        const val = valueOf(v);
        if (val && val.length > 1) bits.push(`${k}: ${trimTo(val, k === "description" ? 400 : 160)}`);
      }
      if (!bits.length) return;
      const line = trimTo(`${type}: ${bits.join("; ")}`, Math.min(room, 900));
      facts.push(line);
      room -= line.length;
    };
    for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        visit(JSON.parse(sc.textContent));
      } catch {}
    }
    return facts;
  }
  // The headings your part sits under, nearest last ("Requirements" on a job ad, a section of an article)
  function headingsAbove(node) {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!el) return "";
    // (they stand in reading order: halving finds the last one before your line, also among thousands)
    const all = document.querySelectorAll("h1, h2, h3, h4");
    let [from, to] = [0, all.length];
    while (from < to) {
      const mid = (from + to) >> 1;
      if (all[mid].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) from = mid + 1;
      else to = mid;
    }
    const chain = [];
    let level = 9;
    for (let i = from - 1; i >= 0 && level > 1; i--) {
      const h = all[i];
      const l = +h.tagName[1];
      if (l >= level || h.contains(el) || !h.getClientRects().length) continue;
      const words = norm(h.innerText);
      if (!words) continue;
      chain.unshift(trimTo(words, 100));
      level = l;
    }
    return chain.join(" › ");
  }
  const SUMMARY_RULES = {
    study: "Summarise it in 3 to 5 bullet points with the key points (numbers and names where they matter), then one line starting \"Worth knowing:\" (in the page's language too) with the one idea or caveat that helps most to understand it. Under 160 words. No preamble.",
  };
  // A question about a picture says plainly whether the picture itself came along. (Whoever finds
  // it can't be attached, claude.ai's upload or a chat site's paste, swaps the one line for the other.)
  // ---- a PDF ----
  // The answer is made for this very lecture, not for its subject. So the AI gets all of its text, each page
  // with its title (pdf-text.js), where you are in it, and what you've asked before.
  const sheetIs = () => (PDF.slides ? "slide" : "page");
  function pdfTop(note, about, mark, mine) {
    const it = sheetIs();
    const text = PDF.read({ page: note.page, ...mark });
    return [
      `I'm ${PDF.slides ? "studying the slides of a lecture (a PDF)" : "reading a PDF (lecture notes, a paper or a book)"} and have a question about ${about}. Help me understand it, like a knowledgeable friend who knows this ${PDF.slides ? "lecture" : "text"} well: clear, honest and to the point. (Today is ${today()}.)`,
      `${courseOf(note) ? "Its text" : "Everything you need"} is below. Don't comment on whether you can open the PDF. If something in it looks wrong or misleading, say so in a sentence.`,
      `The PDF: "${note.pageTitle}"${/^https?:/.test(note.url || "") ? ` (${note.url})` : ", a file on my computer"}, ${PDF.pages} ${it}${PDF.pages === 1 ? "" : "s"}.`,
      `<the_pdf>\n${text}\n</the_pdf>`,
      `That's its text, ${it} by ${it}: [p. 4: …] is where ${it} 4 starts, with its title. (Formulas and tables may come out jumbled.) ${mine}`,
      ...(note.kind === "picture" || text.includes("⟦") ? [] : [`<the_paragraph_it_is_in>\n${note.context}\n</the_paragraph_it_is_in>`]), // (not found in it)
    ];
  }
  const COURSE_SAY = "I'm asking this inside my project for this course. Its files, its instructions and what we said there count too: look there for what the PDF doesn't say (what's on the formula sheet, what I must know by heart, how I like my answers), and say in a few words where you found it.\n\n";
  const pdfFit = (note) => `${courseOf(note) ? COURSE_SAY : ""}Make the answer fit this ${PDF.slides ? "lecture" : "text"}, not the subject in general: use its notation, its definitions, its examples and its level, and build on what it has covered up to there. If another ${sheetIs()} explains this or builds on it, send me there like this: [p. 7] (exactly that form; two at most, never the ${sheetIs()} I'm on).`;
  function askedBefore(note) {
    const done = notes.filter((n) => n !== note && ownPage(n) && n.turns[0] && n.turns[0].a && !n.busy).slice(-6);
    if (!done.length) return [];
    const said = (n) => `- p. ${n.page}, ${n.kind === "picture" ? `the ${n.pic.is}` : `"${trimTo(norm(n.quote), 80)}"`}. I asked: ${trimTo(n.turns.map((t) => t.q).join(" / "), 160)} You said: ${trimTo(norm(n.turns[n.turns.length - 1].a || n.turns[0].a), 260)}`;
    return [`<my_earlier_notes>\nWhat I've asked about this PDF so far (build on it, don't repeat it):\n${done.map(said).join("\n")}\n</my_earlier_notes>`];
  }
  // A line of maths copies badly as text, and a graph beside a line not at all: a picture of the slide goes along.
  const LINE_PICS = {
    slide: "The slide is attached to this message as a picture, with a green frame (mine) around my part. Look at it closely: its graphs, tables, arrows and formulas are right there, not in the text.",
    both: "A picture is attached to this message: my part on top, and below it the whole page, with a green frame (mine) around my part. Read the formulas there, not in the text.",
  };
  const PIC_LINE = "The picture itself is attached to this message. Look at it closely and answer about what it actually shows.";
  const NO_PIC_LINE = "The picture itself couldn't be attached, so you can't see it. Say so in a few words, then answer as well as you can from its description, caption and the page around it.";
  // (in a PDF: a graph, a table, a picture, or a whole slide; what's in the picture: drawFigure in pdf.js)
  function picLines({ pic: { is, shot } }) {
    if (!PDF) return [PIC_LINE, NO_PIC_LINE];
    const what = /^(slide|page)$/.test(is) || shot === "alone" ? "It's attached to this message as a picture." : shot === "slide" ? `The slide it's on is attached to this message as a picture. The green frame around the ${is} is mine.` : `A picture is attached to this message: the ${is} at the top, and below it the whole slide it's on. The green frame around the ${is} there is mine.`;
    return [`${what} Look at it closely and answer about what it actually shows. Marks on it (a circle, a box, an arrow, a highlight) are usually the lecturer pointing at what matters: take them into account.`, "It couldn't be attached as a picture, so you can't see it. Say so in a few words, then answer as well as you can from its words, its caption and the page it's on."];
  }
  function figurePrompt(note) {
    const { is, caption, words } = note.pic;
    const whole = /^(slide|page)$/.test(is);
    const about = [caption && `Its caption: ${caption}`, words && `The words in it, row by row:\n${words}`].filter(Boolean);
    const mark = { say: whole ? `this is the ${is} I mean` : `the ${is} I mean is on this ${sheetIs()}` };
    return [
      ...pdfTop(note, whole ? `one ${is}` : `a ${is} in it`, mark, `Where the ${is} I mean is, it's marked ⟦like this⟧. Use all of the text to understand it, but answer about ${whole ? `that ${is}` : `the ${is}`}.`),
      `It's ${whole ? "" : "on "}${PDF.whereIs(note.page)}.`,
      ...(about.length ? [`<the_${is}>\n${about.join("\n")}\n</the_${is}>`] : []),
      picLines(note)[note.noPicture ? 1 : 0],
      ...askedBefore(note),
      `My question about the ${is}: ${typedOf(note.turns[0])}`,
      `${pdfFit(note)} ${inLanguage(note.turns[0].q)} ${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
    ].join("\n\n");
  }
  function picturePrompt(note) {
    if (PDF) return figurePrompt(note);
    const p = note.pic || {};
    const about = [
      p.alt && `Its description (alt text): ${p.alt}`,
      p.caption && `Its caption: ${p.caption}`,
      p.words && `Words in it: ${p.words}`,
      p.file && `File name: ${p.file}`,
      p.w && p.h && `Shown ${p.w}×${p.h} on the page`,
    ].filter(Boolean);
    return [
      `I'm reading a web page and have a question about a picture on it. Help me understand it, like a knowledgeable friend: clear, honest and to the point. (Today is ${today()}.)`,
      "Everything you need is below. Don't comment on whether you can open the page. Use what the picture shows, what the page says around it, and what you know. If the picture looks misleading (a chart's axis, a cropped photo), say so in a sentence.",
      `The page: "${note.pageTitle}" (${note.url})`,
      `<about_the_page>\n${pageFacts().join("\n")}\n</about_the_page>`,
      `<the_page>\n${pageAround(note)}\n</the_page>`,
      "That's the page's text as I see it. Pictures are marked [Picture: …] where they sit; the one I mean is marked ⟦like this⟧.",
      ...(note.where ? [`It's under the heading: ${note.where}`] : []),
      `<the_picture>\n${about.join("\n") || "(no description or caption)"}\n</the_picture>`,
      ...(note.context ? [`<text_around_the_picture>\n${note.context}\n</text_around_the_picture>`] : []),
      note.noPicture ? NO_PIC_LINE : PIC_LINE,
      `My question about the picture: ${typedOf(note.turns[0])}`,
      `${inLanguage(note.turns[0].q)} ${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
    ].join("\n\n");
  }
  // what matters most in a summary of each kind of page
  const SUMMARY_FOR = {
    email: "It's an email: say who it's from and what they want, then end with a line starting \"To do:\" with anything it asks of me and by when (or \"To do: nothing\").",
    "job ad": "It's a job ad: cover the role, employer, place, pay, the must-have requirements and how and by when to apply.",
    recipe: "It's a recipe: cover what it makes, total time, servings, the key ingredients and the steps that matter most.",
    paper: "It's a research paper: cover the question, the method, the main findings with numbers, and the limitations.",
    thread: "It's a discussion: cover the question or claim, the main answers or camps, and what most people agree on.",
    "product page": "It's a product page: cover what it is, the price, the key specs and anything the reviews say often.",
  };
  function firstPrompt(note) {
    if (note.kind === "picture") return picturePrompt(note);
    if (note.kind === "summary")
      return [
        `I'm reading ${note.what && note.what !== "page" ? `this ${note.what}` : "this web page"}. Give me a quick summary, like a knowledgeable friend who just read it for me. (Today is ${today()}.)`,
        "Everything you need is below; don't comment on whether you can open the page. Ignore menus, ads and cookie notices. If it's one-sided or the facts may have changed since your training (news, prices, versions), say so in a few words.",
        `The page: "${note.pageTitle}" (${note.url})`,
        `<about_the_page>\n${pageFacts().join("\n")}\n</about_the_page>`,
        `<page>\n${note.context || pageText()}\n</page>`,
        `Write in the language of the page, even though these instructions are in English. ${SUMMARY_RULES.study}${SUMMARY_FOR[note.what] ? ` ${SUMMARY_FOR[note.what]}` : ""} ${subjectAsk(true)}`,
      ].join("\n\n");
    if (PDF)
      return [
        ...pdfTop(note, `one part of ${PDF.slides ? "them" : "it"}`, { words: asInPdf(note) }, "The part I mean is marked ⟦like this⟧. Use all of the text to understand it, but answer about my part."),
        ...(note.page ? [`It's on ${PDF.whereIs(note.page)}.`] : []),
        ...(note.shot ? [LINE_PICS[note.shot]] : []),
        `<the_part_i_mean>\n${note.quote}\n</the_part_i_mean>`,
        ...askedBefore(note),
        `My question about that part: ${typedOf(note.turns[0])}`,
        `${pdfFit(note)} ${inLanguage(note.turns[0].q)} ${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
      ].join("\n\n");
    return [
      `I'm reading a web page and have a question about one part of it. Help me understand it, like a knowledgeable friend: clear, honest and to the point. (Today is ${today()}.)`,
      "Everything you need is below. Don't comment on whether you can open the page. Use what it says plus what you know; if something in it looks wrong or one-sided, say so in a sentence. If the answer may have changed after your training (news, prices, versions), say so in a few words.",
      `The page: "${note.pageTitle}" (${note.url})`,
      `<about_the_page>\n${pageFacts().join("\n")}\n</about_the_page>`,
      // on a bank, login or payment page only the paragraph goes, never the whole page
      ...(sensitive() ? [] : [
        `<the_page>\n${pageAround(note)}\n</the_page>`,
        "That's the page's text as I see it; the part I mean is marked ⟦like this⟧ in it. Use the whole page to understand it (what the page is, its other sections), but answer about my part.",
      ]),
      ...(note.where ? [`It's under the heading: ${note.where}`] : []),
      `<the_paragraph_it_is_in>\n${note.context}\n</the_paragraph_it_is_in>`,
      `<the_part_i_mean>\n${note.quote}\n</the_part_i_mean>`,
      `My question about that part: ${typedOf(note.turns[0])}`,
      `${inLanguage(note.turns[0].q)} ${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
    ].join("\n\n");
  }
  const followRule = (note, q) => globalThis.MarginWords.followRule(q, { about: note && note.kind === "picture" ? (note.pic && note.pic.is) || "picture" : "part", len: lenNow(), ours: OWN_Q.has(norm(q)) });

  // ---------- asking (through Margin's background part) ----------
  const waiting = new Map(); // reqId -> { onText, resolve, reject, heard }
  chrome.runtime.onMessage.addListener((m, from, reply) => {
    if (!m) return;
    if (m.type === "margin-jump") {
      if (!webOn || m.key !== `margin-web:${shownFor}` || !(m.id ? cards.has(m.id) : globalThis.MarginPlace.at(m.url) === shownAt)) return;
      reply({ here: true });
      return jumpIfAsked();
    }
    const wants = m.type === "page-open" || m.type === "page-summary" || m.type === "page-picture-open";
    if (wants && !webOn) return;
    if (m.inFrame) return;
    if (m.type === "page-open") return openFromMenu(m.text);
    if (m.type === "page-summary") return summarise();
    if (m.type === "page-picture-open") return pictureFromMenu(m.src);
    if (m.type !== "gpt-progress") return;
    // (The PDF viewer is a page of Margin's own, so it also hears the ChatGPT or Gemini tab speak to the background
    // part. Only what that passes on counts: it asks again after a hiccup, and knows more.)
    if (from && from.tab) return;
    const w = waiting.get(m.reqId);
    if (!w) return;
    w.heard = Date.now();
    if (m.noPicture) w.noPicture = true; // the picture couldn't go along: the answer is from its words
    if (m.error) {
      waiting.delete(m.reqId);
      w.reject(new Error(m.error));
    } else if (m.done && m.cutOff) {
      // it broke off: the note keeps what arrived, and says so
      waiting.delete(m.reqId);
      if (m.text) w.onText(m.text);
      w.reject(new Error(CUT_OFF));
    } else if (m.done) {
      waiting.delete(m.reqId);
      w.resolve({ ...m, noPicture: !!(w.noPicture || m.noPicture) });
    } else if (m.step) w.onStep(m.step);
    else if (typeof m.text === "string") w.onText(m.text);
  });
  function send({ reqId, ...payload }, onText, onStep) {
    return new Promise((resolve, reject) => {
      const w = { onText, onStep, resolve, reject, heard: Date.now() };
      waiting.set(reqId, w);
      const watch = setInterval(() => {
        if (!waiting.has(reqId) || retired) return clearInterval(watch);
        const lost = () => {
          clearInterval(watch);
          waiting.delete(reqId);
          reject(new Error("Margin lost touch with its background tab. Try again."));
        };
        // the background part speaks every 5 s: gone quiet, it may have been stopped. If it doesn't
        // know this question any more, it's sent again, once. (A page you don't look at may get to
        // this only once a minute: it's asked before it's called lost.)
        const quiet = Date.now() - w.heard;
        if (quiet > 45000 && w.checked) return lost();
        if (quiet < 12000) return void (w.checked = false);
        if (w.checking) return;
        w.checking = w.checked = true;
        chrome.runtime
          .sendMessage({ type: "gpt-status", reqId })
          .then((r) => {
            if (!waiting.has(reqId) || !r) return;
            if (!r.known && w.resent) return lost();
            w.heard = Date.now();
            w.checked = false;
            if (!r.known) (w.resent = true), ask().catch(() => {});
          })
          .catch(() => {})
          .finally(() => (w.checking = false));
      }, 2000);
      const ask = (w.ask = () => chrome.runtime.sendMessage({ type: "page-ask", reqId, ...payload }));
      ask().catch(() => {
        waiting.delete(reqId);
        reject(new Error("Margin was just updated. Reload this page and ask again."));
      });
    });
  }

  // You went to another page and came Back: nothing reached this one meanwhile. An answer that's
  // finished by now is waiting in the background part, one on its way goes on (neither is asked twice).
  hear(window, "pageshow", (e) => {
    if (!e.persisted || !alive()) return;
    for (const w of waiting.values()) (w.heard = Date.now()), w.ask().catch(() => {});
  });

  // The question box is open, or (sure) you're writing in it: the AI gets ready meanwhile (pageWarm in background.js)
  const readied = {};
  const getReady = (sure) => {
    if (Date.now() - (readied[sure] || 0) < 20000) return;
    readied[sure] = Date.now();
    if (PDF) return void course.find().then((c) => chrome.runtime.sendMessage({ type: "page-warm", sure, course: c })).catch(() => {});
    chrome.runtime.sendMessage({ type: "page-warm", sure }).catch(() => {});
  };

  // ---------- a PDF, with your Project ----------
  // You keep a course in a Project in Claude or ChatGPT: questions about its PDFs are asked in there, so the
  // answer knows its files. Margin remembers your Projects (background.js): no tab of them has to be open.
  // Which one? This PDF's, its folder's, the one you have open. Then the question box says "With …"; ✕ leaves
  // it out, for this PDF. Else it's a guess, and a guess is only offered ("Use …"), never just used.
  const course = (() => {
    const KEPT = "pdfCourse"; // { [the PDF]: { engine, id, name, off } }
    let known = []; // your Projects, likeliest first
    let now = null; // this PDF's
    let using = false;
    let listed = false; // you're picking one
    let yours = false; // you picked, or asked with it: it stays
    let at = 0;
    let job = null;
    let ready = false;
    const hash = (c) => `${c.engine}:${(c.id.match(/^g-p-[0-9a-z]+/i) || [c.id])[0]}`; // (ChatGPT adds the name to it, or not)
    const same = (a, b) => !!a && !!b && hash(a) === hash(b);
    const on = () => (PDF && using && now) || null;
    const kept = () => (PRIVATE ? Promise.resolve({}) : chrome.storage.local.get(KEPT).then((r) => r[KEPT] || {}, () => ({})));
    const paint = () => notes.filter((n) => !n.turns.length && cards.has(n.id)).forEach((n) => render(n));
    // Where a course's PDFs are together: a folder on your computer, a course on your school's site. (Downloads
    // and the like hold everything.)
    const MIXED = /^(downloads?|desktop|documents?|te?mp|bureau(blad)?|t[ée]l[ée]chargements|descargas|escritorio|documentos|schreibtisch|dokumente|scaricati|scrivania|documenti|transferências|pobrane|pulpit|home|users?)$/i;
    function folderOf(address) {
      let u;
      try {
        u = new URL(address);
      } catch {
        return null;
      }
      if (/^https?:$/.test(u.protocol)) {
        const site = u.pathname.match(/^.*?\/courses?\/[^/]+\//i);
        if (site) return u.origin + site[0];
      } else if (u.protocol !== "file:") return null;
      const way = u.pathname.split("/").slice(1, -1);
      let last = way.at(-1) || "";
      try {
        last = decodeURIComponent(last);
      } catch {
        /* as it is */
      }
      return way.length < 2 || MIXED.test(last.trim()) ? null : `${u.origin === "null" ? "file:" : u.origin}/${way.join("/")}/`;
    }
    // (only if all of them agree)
    function ofFolder(all) {
      const here = folderOf(shownFor);
      const mates = here ? Object.entries(all).filter(([pdf]) => pdf !== shownFor && folderOf(pdf) === here).map(([, c]) => c) : [];
      return mates.length && mates.every((c) => !c.off && same(c, mates[0])) ? mates.at(-1) : null;
    }
    function find() {
      if (!PDF) return Promise.resolve(null);
      if (job && Date.now() - at < 15000) return job;
      at = Date.now();
      return (job = Promise.all([chrome.runtime.sendMessage({ type: "page-courses" }).catch(() => null), kept()]).then(([r, all]) => {
        if (!r) return on();
        ready = true;
        const was = JSON.stringify([now, using, known.length]);
        const list = r.list || [];
        const one = (c) => c && (r.engines || []).includes(c.engine) && { ...c, ...(list.find((k) => same(k, c)) || {}) };
        if (yours) now = one(now) || now;
        else {
          const mine = one(all[shownFor]);
          const sure = mine || one(ofFolder(all)) || list.find((c) => c.open && c.engine === r.engine);
          now = sure || list[0] || null;
          using = !!sure && !(mine && mine.off);
          yours = !!mine;
        }
        known = now ? [now, ...list.filter((c) => !same(c, now))] : [];
        if (JSON.stringify([now, using, known.length]) !== was) paint();
        return on();
      }));
    }
    async function keep() {
      yours = true;
      if (!now || PRIVATE) return;
      const { [shownFor]: _, ...rest } = await kept();
      chrome.storage.local.set({ [KEPT]: Object.fromEntries([...Object.entries(rest).slice(-199), [shownFor, { engine: now.engine, id: now.id, name: now.name, off: !using }]]) }).catch(() => {});
    }
    const ON = { claude: "Claude", chatgpt: "ChatGPT" };
    const nameOf = (c) => esc(c.name ? trimTo(c.name, 40) : "your project");
    const html = () => {
      if (!PDF || !now) return "";
      const many = known.length > 1;
      if (listed && many) {
        const both = new Set(known.map((c) => c.engine)).size > 1;
        return `<div class="course pick" role="group" aria-label="Your projects">${known.map((c, i) => `<button data-act="course-pick" data-i="${i}"${using && !i ? ' aria-pressed="true"' : ""}>${c.name ? nameOf(c) : "Project"}${both ? ` · ${ON[c.engine]}` : ""}</button>`).join("")}</div>`;
      }
      const title = "The answer can use this project's files";
      if (!using) return `<div class="course"><button data-act="${many ? "course-list" : "course-pick"}" data-i="0" title="${title}">${many ? "Use a project" : `Use <b>${nameOf(now)}</b>`}</button></div>`;
      return `<div class="course in"><button data-act="course-list" title="${title}${many ? ". Press for another" : ""}"${many ? "" : ' tabindex="-1"'}>With <b>${nameOf(now)}</b></button><button data-act="course-off" title="Ask without this project" aria-label="Ask without this project">${ICON.small || "✕"}</button></div>`;
    };
    // → true: you're done with it, on with your question
    function press(act, i) {
      if (act === "course-list") {
        if (known.length < 2) return true;
        listed = true;
        return void paint();
      }
      listed = false;
      if (act === "course-pick" && known[i]) {
        now = known[i];
        known = [now, ...known.filter((c) => c !== now)];
      }
      using = act === "course-pick";
      keep();
      paint();
      return true;
    }
    return { on, find, keep, html, press, close: () => (listed = false), ready: () => ready };
  })();
  // (the one a note was asked with; its follow-ups go there too)
  const courseOf = (note) => (note.kind === "summary" ? null : note.course === undefined ? course.on() : note.course);

  // ---------- notes ----------
  let notes = [];
  const cards = new Map(); // id -> { card, range }
  const NAME = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
  let engineName = "Claude";
  const whichEngine = () => chrome.runtime.sendMessage({ type: "page-engine" }).then((r) => r && r.name && (engineName = r.name)).catch(() => {});
  whichEngine();
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && (ch.pageEngine || ch.lastChatSite) && alive() && whichEngine());

  // Reading a page is a different job from studying a chat: the one-tap questions are about
  // understanding what you read, whether it holds up, and what's behind it
  // A word or short term you picked (double-click selects one): most often you just want to know
  // what it means, here, on this page
  const isTerm = (note) => note.kind !== "summary" && note.kind !== "picture" && wordsIn(note.quote) <= 4 && norm(note.quote).length <= 40;
  const FACT_Q = "Is that true? What's the evidence, and is anything one-sided or missing?";
  // A picture: Enter on its own already asks the useful thing (a photo: what it is and what to
  // notice; a chart: what it shows and the takeaway), so the buttons are only the two next most
  // useful questions, nothing you'd have to read through.
  const PIC_Q = "What is this, and what should I notice?";
  const CHART_Q = "What does this chart show, and what's the main takeaway?";
  const READ_Q = "Read out all the text and numbers in this picture, then say in a line what they tell me.";
  const TABLE_Q = "What does this table show, and what's the main takeaway?";
  const SHEET_Q = "What is this about, and what should I take from it?";
  const pictureQ = ({ pic }) => (pic.is === "table" ? TABLE_Q : /^(slide|page)$/.test(pic.is) ? SHEET_Q : chartLike(pic) ? CHART_Q : PIC_Q);
  const CHART_ASKS = [["Is this chart fair, or could it mislead? Look at the axes, the scale and what's left out.", "Could it mislead?"], [READ_Q, "Read the numbers"]];
  const PIC_ASKS = [["Why is this picture here: what does it show that the text around it doesn't?", "Why it's here"], [READ_Q, "Read the text"]];
  const LINE_ASKS = [["Explain this simply.", "Explain simply"], ["Why does this matter?", "Why does it matter?"], [FACT_Q, "Is that true?"]];
  const TERM_ASKS = [[MEANS_Q, "What does it mean?"], ["Give me a simple, everyday example of it.", "Example"], ["Why does this matter?", "Why does it matter?"]];
  const asksOf = (note, word) =>
    note.kind === "summary" ? [] : note.kind === "picture" ? (PDF ? LINE_ASKS.slice(0, 2) : chartLike(note.pic) ? CHART_ASKS : PIC_ASKS) : word ? [LINE_ASKS[0], LINE_ASKS[2]] : isTerm(note) ? TERM_ASKS : LINE_ASKS; // (word: "What does “…” mean?" comes first)
  const BACKGROUND_Q = "Give me the background I need to follow this: who or what is involved, what led up to it, and why it's being talked about now.";
  // The questions Margin wrote, that you tap or send with just Enter, are in English: that says
  // nothing about your language. They're answered in the page's.
  const OWN_Q = new Set([JUST_ENTER, "Simpler", "More detail", PIC_Q, CHART_Q, TABLE_Q, SHEET_Q, BACKGROUND_Q, ...[CHART_ASKS, PIC_ASKS, LINE_ASKS, TERM_ASKS].flat().map(([q]) => q)]);
  const inLanguage = (q) => `Write in ${OWN_Q.has(norm(q)) ? `the language of the ${PDF ? "PDF" : "page"}, even though these instructions are in English` : "the language my question is in"}.`;

  // A study session is on (src/sessions.js, kept by the background): a new note on a website goes
  // into it too, when you ask its first question.
  function joinSession(note) {
    if (PRIVATE) return; // (nothing of a private window is written down)
    chrome.runtime
      .sendMessage({ type: "session-note", sid: "active", id: note.id, key: keyOf(note), site: "web" })
      .then((r) => {
        if (!r || !r.ok) return;
        if (!notes.includes(note)) return chrome.runtime.sendMessage({ type: "session-unnote", key: keyOf(note), id: note.id }); // (deleted meanwhile)
        note.session = r.id;
        save();
      })
      .catch(() => {});
  }
  const running = new Map(); // the notes whose answer is on its way (id → note), also those of a page you've gone on from
  const dropped = new WeakSet(); // (you deleted them)
  async function run(note, q, extra, best = "", letGo = hold(note.id)) {
    running.set(note.id, note);
    const first = note.turns.length === 0;
    if (first && !note.session) joinSession(note);
    note.turns.push(newTurn(q, extra));
    if (first) halfAsked.save();
    const turn = note.turns[note.turns.length - 1];
    note.busy = true;
    note.error = null;
    stranded.delete(note.id);
    note.unfinished = Date.now(); // (your question is kept, also when you leave before its answer is here: resume)
    note.reqId = note.reqId || uid();
    if (note.id === focusedId) goAlong(note.id);
    render(note);
    file(note);
    // A picture note: the picture itself goes along (usually ready by now: it's fetched while
    // you type). A follow-up in the same claude.ai chat doesn't upload it again; it's there
    // in case that chat is gone and the question has to start over.
    let image = null;
    if (PDF) await PDF.readAround(note.page);
    if (PDF && note.kind !== "picture" && note.kind !== "summary") {
      const got = await linePicture(note);
      note.shot = got ? got.how : ""; // (what the question says about it)
      if (got) image = { data: got.data, type: got.type, name: got.name, swap: [`${LINE_PICS[got.how]}\n\n`, ""], extra: true };
    }
    if (note.kind === "picture") {
      const got = await pictureData(note).catch(() => null);
      if (got && got.data) image = { data: got.data, type: got.type, name: got.name, swap: picLines(note) };
      else if (first || !note.lastUuid) note.noPicture = true;
    }
    if (PDF && first && note.kind !== "summary") {
      if (!course.ready()) await Promise.race([course.find(), new Promise((r) => setTimeout(r, 2500))]); // (usually known by now: what the box said counts)
      const c = course.on();
      note.course = c && { engine: c.engine, id: c.id, name: c.name, conv: c.conv };
      if (c) course.keep();
      course.close();
    }
    const inCourse = PDF && courseOf(note);
    const by = (inCourse && NAME[inCourse.engine]) || engineName;
    const asked = image ? { ...note, noPicture: false } : note; // (it goes along this time)
    const full = first
      ? firstPrompt(asked)
      : `${firstPrompt({ ...asked, turns: note.turns.slice(0, 1) })}\n\n${note.turns
          .slice(0, -1)
          .map((t) => `Earlier I asked: ${askedOf(t)}\nYou said: ${t.a}`)
          .join("\n\n")}\n\nNow: ${turn.ask || `${askedOf(turn)}\n\n${followRule(note, q)}`}`;
    try {
      if (offline()) throw new Error("You were offline.");
      if (by !== "Claude") explainHelper(by, toast).catch(() => {});
      const res = await send(
        { reqId: note.reqId, key: note.id, prompt: first ? full : turn.ask || `${askedOf(turn)}\n\n${followRule(note, q)}`, fullPrompt: full, convId: first ? null : note.convId, parentUuid: first ? null : note.lastUuid, ...(image ? { image } : {}), ...(inCourse ? { course: { ...inCourse, say: COURSE_SAY } } : {}) },
        (t) => {
          turn.a = splitTitle(t, true).body;
          if (turn.a.length > best.length) best = turn.a;
          render(note, true);
        },
        (step) => {
          meanwhile.now(turn, step);
          if (step !== "again" || !turn.a) return;
          turn.a = ""; // (it broke off, and starts over)
          render(note, true);
        }
      );
      const { body, title, subject } = splitTitle(res.text || turn.a);
      turn.a = body;
      if (title && note.kind !== "summary" && !turn.kind && !turn.ask) note.title = title; // a summary keeps its own title
      if (subject && !note.subject) note.subject = subject;
      if (first && res.outside) {
        note.outside = true;
        if (inCourse) chrome.runtime.sendMessage({ type: "course-gone", course: note.course }).catch(() => {});
      } else if (first) delete note.outside;
      if (res.noPicture && image) {
        if (note.kind === "picture") note.noPicture = true;
        else noLinePics = Date.now(); // (not the same wait with every line)
      }
      if (res.uuid) {
        note.convId = res.convId;
        note.lastUuid = res.uuid;
      } else note.lastUuid = null; // typed in a tab: the next question goes with everything
      note.model = res.model || null;
      note.engine = NAME[res.engine] || res.engine || by;
    } catch (e) {
      note.error = String(e.message || e).replace(/^That's too long for .*/, "That's too much text to ask about at once. Highlight a shorter part."); // (there's no main chat here)
      if (best.length > turn.a.length) turn.a = best; // no luck: the most that had arrived is better than nothing
      if (offline()) stranded.add(note.id);
      else if (/^You were offline/.test(note.error) && Date.now() - (blinked.get(note.id) || 0) > 60000) {
        // (back already: nothing tells us so any more)
        blinked.set(note.id, Date.now());
        stranded.add(note.id);
        askStranded();
      }
    }
    note.busy = false;
    delete note.reqId;
    if (!note.error) delete note.unfinished;
    else if (!stranded.has(note.id)) note.unfinished = UP_TO_YOU; // (offline: it still comes)
    // the next question that waits, straight away (you keep your place in the note, unless you're at its end)
    if (note.queue && !note.error && !dropped.has(note)) {
      const rec = cards.get(note.id);
      if (rec) rec.follow = atEnd(rec.card, growing(rec));
      const next = queue.take(note);
      return run(note, next.q, next.on && { on: next.on }, "", letGo);
    }
    running.delete(note.id);
    render(note);
    await file(note);
    letGo();
    if (PDF && !note.error) pdfTold();
  }
  // The picture that goes along with a line in a PDF (null: none). It gets ready while you type. ChatGPT and
  // Gemini count your pictures: they only get one when the line itself is a formula.
  const linePics = new Map(); // note id → its picture, on its way
  let noLinePics = 0; // (when the assistant last wouldn't take one)
  function linePicture(note) {
    const { range } = cards.get(note.id) || {};
    const want = range && range.startContainer.isConnected ? PDF.wantsPicture(range) : "";
    if (!want || Date.now() - noLinePics < 6e5 || (want === "good" && engineName !== "Claude")) return Promise.resolve(null);
    if (linePics.size > 9) linePics.delete(linePics.keys().next().value);
    if (!linePics.has(note.id))
      linePics.set(note.id, PDF.drawLine(range).then(async (got) => {
        const pic = got && (await encode(got.all, got.all.width, got.all.height, "image/png", true, 1e6));
        return pic && { data: pic.data, type: pic.type, name: got.name, how: got.how };
      }).catch(() => null));
    return linePics.get(note.id);
  }
  // The first answer in a PDF: the viewer's hint goes for good.
  let toldPdf = false;
  function pdfTold() {
    if (toldPdf) return;
    toldPdf = true;
    chrome.storage.local.set({ pdfAsked: true }).catch(() => {});
  }
  const file = (note) => (notes.includes(note) ? write() : dropped.has(note) ? null : saveApart(note)); // (deleted: it doesn't come back with its answer)
  function goOn(note) {
    if (!note.queue || note.busy || note.error) return;
    const next = queue.take(note);
    run(note, next.q, next.on && { on: next.on });
  }
  // (had: what had arrived of the answer before, kept if this doesn't work either)
  function askAgain(note, had) {
    const t = note.turns.pop();
    note.error = null;
    return run(note, t ? typedOf(t) : JUST_ENTER, t && (t.kind || t.ask || t.on) ? { kind: t.kind, ask: t.ask, ...(t.on ? { on: t.on } : {}) } : undefined, had || (t && t.a) || "");
  }
  // You left this page while an answer was on its way (or reloaded it, or Margin was updated): as
  // in the chats, it still comes when you're back. A note being answered holds a lock with its
  // name, which the browser lets go of when that page is gone: while another tab with this page
  // is at it, this one waits and takes the answer from there. Else it's asked for again (one the
  // background still has isn't asked twice: it goes by the same reqId).
  const elsewhere = new Map(); // ids of the notes another tab may still be answering → the latest try
  async function resume(note) {
    const key = keyOf(note);
    const turn = note.turns.at(-1);
    const had = turn.a;
    turn.a = ""; // (the three dots turn until it's here)
    note.busy = true;
    const me = { had };
    elsewhere.set(note.id, me);
    const mine = () => elsewhere.get(note.id) === me; // (you deleted it and took that back: a later try sees to it)
    const still = () => !retired && notes.includes(note) && note.busy && mine();
    await seen();
    // Just asked in another tab: its question is saved a moment before the lock is there (as in the chats)
    await new Promise((r) => setTimeout(r, Math.min(1000, Math.max(0, (note.unfinished || 0) + 1000 - Date.now()))));
    if (navigator.locks) await navigator.locks.request(lockOf(note.id), () => {}).catch(() => {});
    const r = still() && (await disk.get(key).catch(() => ({})));
    const goes = still();
    if (mine()) elsewhere.delete(note.id);
    if (!goes) return;
    const now = ((r[key] || {}).notes || []).find((n) => n.id === note.id);
    note.busy = false;
    if (now && !now.unfinished) {
      const waits = queue.of(note);
      Object.assign(note, { queue: undefined, took: undefined }, now, { folded: note.folded, unfinished: undefined, reqId: undefined });
      queue.keep(note, waits);
      render(note);
      return void goOn(note);
    }
    // (as it's stored: when it failed in the other tab, that's said here too, and not asked again)
    const { turns, unfinished, reqId } = now || note;
    if (!inTime({ unfinished })) return render(Object.assign(note, { turns, unfinished, reqId, error: cutOff(now || note) }));
    const here = () => !retired && notes.includes(note) && !note.busy;
    onlyOne(note.id, () => here() && askAgain(note, had), () => here() && ((note.turns.at(-1).a = had), resume(note))); // (both windows were reloaded)
  }
  // No connection: a question waits, and goes out by itself once you're back (as in the chats)
  const blinked = new Map(); // id → when it was asked again without waiting for the browser's word
  function askWaiting(note) {
    const waits = () => note.error && !note.busy && notes.includes(note);
    onlyOne(note.id, () => waits() && askAgain(note), () => {
      if (!waits()) return;
      stranded.delete(note.id);
      note.error = null;
      resume(note);
      render(note);
    }); // prettier-ignore
  }
  const askStranded = () =>
    setTimeout(() => {
      for (const note of notes.filter((n) => stranded.has(n.id))) askWaiting(note);
    }, 600);
  hear(window, "online", askStranded);
  // An answer that didn't come: why, and what you can do (not logged in: a way there)
  const LOGIN = { Claude: ["claude.ai", "https://claude.ai/"], ChatGPT: ["ChatGPT", "https://chatgpt.com/"], Gemini: ["Gemini", "https://gemini.google.com/"] };
  function errorHtml(note) {
    const m = /^(Claude|ChatGPT|Gemini) wants you to log in|^Log in to claude\.ai/.exec(note.error);
    const [name, url] = m ? LOGIN[m[1] || "Claude"] : [];
    const says = stranded.has(note.id) ? "You're offline. Margin asks as soon as you're back." : problem(note.error);
    return `<div class="err" role="alert"><span class="err-msg">${esc(says)}</span><span class="err-acts"><button data-act="retry">Try again</button>${url ? `<a href="${url}" target="_blank" rel="noopener">Open ${name}</a>` : ""}</span></div>`;
  }

  // What it looks like where it is now. (Big, it's open and of its own size, whatever it is beside its line.)
  function dress(note, card) {
    const isBig = note.id === big.id;
    const looks = { folded: !!note.folded, pinned: !!note.pin, free: !!(note.off || note.pin) };
    for (const k in looks) card.classList.toggle(k, looks[k] && !isBig);
    const button = card.querySelector('.hb[data-act="expand"]');
    if (!button) return;
    button.outerHTML = bigButton(note);
    card.querySelector(".head").title = headTip(note);
  }
  const headTip = (note) => (note.id === big.id ? "" : !note.turns.length ? "Drag to move" : note.off || note.pin ? "Double-click to put it back beside its line" : "Drag to move · click the title to fold");
  const bigButton = (note) => {
    const [says, icon] = note.id === big.id ? ["Back to small (Esc)", ICON.shrink] : ["Make it bigger", ICON.expand];
    return `<button class="hb" data-act="expand" title="${says}" aria-label="${says}">${icon}</button>`;
  };

  const askHtml = (t) => (t.on ? `${globalThis.MarginMd.aboutHtml(t.on)}${t.q === JUST_ENTER ? "" : `<div>${quoteHtml(typedOf(t))}</div>`}` : quoteHtml(typedOf(t)));
  // A line of the note itself, double-clicked: your next question is about that (src/within.js)
  const within = globalThis.MarginWithin.create({
    hear,
    leaving,
    may: (note) => note.turns.length > 0,
    draw(note, focus) {
      const rec = cards.get(note.id);
      if (!rec || !rec.card) return;
      rec.follow = false; // (you keep your place in it)
      if (focus) focusOn(note);
      render(note);
      if (focus) rec.card.querySelector(".foot textarea").focus({ preventScroll: true });
    },
  });
  function render(note, streamingOnly) {
    // closed while it was still answering: the rest of the answer mustn't bring it back
    if (!notes.includes(note)) return;
    let rec = cards.get(note.id);
    if (!rec || !rec.card) {
      const card = document.createElement("div");
      card.className = `card ${note.turns.length ? "away" : "box"}`; // (a note from before shows once it has its place)
      card.setAttribute("role", "dialog");
      root.append(card);
      if (PDF) PDF.noted(); // (the viewer's first-time line has done its job)
      rec = Object.assign(rec || {}, { card, follow: !!note.busy });
      cards.set(note.id, rec);
      bind(note, rec);
    }
    const { card } = rec;
    const last = note.turns[note.turns.length - 1];
    if (streamingOnly) {
      const a = card.querySelector(".turns .a:last-child");
      grow(rec, () => {
        const text = last && last.a && renderMd(last.a, note.busy); // ("" while there's only a mark: "1." or "-")
        if (a && text) show(a, text);
        else if (a && !a.querySelector(".skel")) a.innerHTML = meanwhile.html(last);
      });
      if (rec.follow) keepPlace(card, true, 0, growing(rec));
      return;
    }
    const asking = !note.turns.length; // the question box, before anything is asked
    const pic = note.kind === "picture";
    const title = globalThis.MarginMd.plain(note.title || (note.turns[0] && note.turns[0].q)) || (pic ? `Ask about this ${note.pic.is || "picture"}` : "Ask Margin");
    card.setAttribute("aria-label", title);
    const readTo = (card.querySelector(".body") || {}).scrollTop || 0;
    const look = asking && rec.look; // (a formula in a PDF: as it looks on the page)
    const quote = pic || note.kind === "summary" ? "" : `<div class="quote"${dir(note.quote)}>${look ? `<img src="${look.src}" width="${Math.round(look.width)}" alt="${esc(note.quote)}">` : quoteHtml(note.quote)}</div>`;
    const word = asking && rec.word ? rec.word.quote : "";
    const who = note.engine || NAME[(courseOf(note) || {}).engine] || engineName; // which AI you're asking (on a website you can't tell from the page)
    const html = `
      <div class="head" title="${headTip(note)}">
        ${asking && quote ? quote : `<div class="title" data-act="fold"${dir(title)}>${note.busy ? swirl() : ""}${esc(title)}</div>`}
        <div class="hbs">
        ${asking ? "" : bigButton(note)}
        ${asking ? "" : `<button class="hb${note.pin ? " on" : ""}" data-act="pin" title="${note.pin ? "Unpin: back beside its text" : "Pin: keep it on screen as you scroll"}" aria-label="Pin" aria-pressed="${!!note.pin}">${ICON.pin}</button>`}
        ${asking ? "" : `<button class="hb" data-act="copy" title="Copy this note" aria-label="Copy">${ICON.copy}</button>`}
        <button class="hb" data-act="del" title="${asking ? "Close (Esc)" : "Delete this note"}" aria-label="${asking ? "Close" : "Delete"}">${ICON.close}</button>
        </div>
      </div>
      ${asking && (!pic || PDF) ? "" : `<div class="body">
        ${pic ? pictureTop(note) : quote}
        <div class="turns">${note.turns
          .map((t, i) => {
            const tag = t.kind === "quiz" ? " quiz" : t.kind === "check" ? ` check${t.ok === true ? " ok" : t.ok === false ? " no" : ""}` : "";
            return `<div class="q"${dir(t.q)}>${askHtml(t)}</div><div class="a${tag}">${(t.a && renderMd(t.a, note.busy && i === note.turns.length - 1)) || (note.busy && i === note.turns.length - 1 ? meanwhile.html(t) : "")}</div>`;
          })
          .join("")}</div>
        ${note.error ? errorHtml(note) : ""}
        ${pic && note.noPicture && !asking && !note.busy && last.a ? `<div class="nopic">The picture couldn't be sent. This answer comes from the words in it and around it.</div>` : ""}
        ${note.outside && !note.busy && last.a ? `<div class="nopic">Answered without your project: ${esc(note.engine || "Claude")} wouldn't open it.</div>` : ""}
      </div>`}
      <div class="foot"><div class="queue">${queue.html(note)}</div>${within.html(note)}<div class="field"><textarea rows="1" dir="auto" data-wide="${asking || within.has(note) ? "Ask, or hit Enter" : `Follow up with ${esc(who)}…`}" data-slim="${asking || within.has(note) ? "Ask, or hit Enter" : "Follow up…"}" aria-label="Your question" ${asking || note.busy ? "" : `title="Answered by ${esc(who)}${note.model ? ` · ${esc(modelName(note.model))}` : ""}"`}></textarea><button class="go" data-act="send" aria-label="Ask">${ICON.up}</button></div></div>
      ${asking ? course.html() : ""}
      ${
        asking
          ? `<div class="more">${word ? `<button data-word="1">What does “${esc(word)}” mean?</button>` : ""}${asksOf(note, word).map(([q, l]) => `<button data-q="${esc(q)}">${l}</button>`).join("")}</div>`
          : !note.busy && !note.error && !within.has(note) && last.a
            ? `<div class="more">${[["Simpler", "Simpler"], note.turns.some((t) => wantsMore(t.q)) || lenNow() === 2 ? [BACKGROUND_Q, "Background"] : ["More detail", "More detail"], pic && !PDF ? [READ_Q, "Read the text"] : [FACT_Q, "Is that true?"]].map(([q, l]) => `<button data-q="${esc(q)}">${l}</button>`).join("")}</div>`
            : ""
      }`;
    if (!asking && card.classList.contains("asking")) card.style.setProperty("--least", `${card.offsetHeight}px`); // (the question box becomes the note, and keeps its room for the answer)
    const held = card.querySelector("button:focus-visible"); // (pressed with the keyboard: you keep your place, see below)
    grow(rec, () => {
      dress(note, card);
      card.classList.toggle("asking", asking);
      card.classList.toggle("busy", !!note.busy);
      card.classList.toggle("on", asking || note.id === focusedId);
      const field = redraw(card, html);
      if (halfTyped.has(note.id)) (field.value = halfTyped.get(note.id)), halfTyped.delete(note.id), fitField(card);
      hintFor(card);
    });
    if (pic) paintThumb(note, card);
    barSoon();
    // (the button you were on, or if that's gone, the field for your next question)
    if (asking || (held && !card.querySelector(":focus"))) ((!asking && held.dataset.act && card.querySelector(`button[data-act="${held.dataset.act}"]`)) || card.querySelector(".field textarea")).focus({ preventScroll: true });
    keepPlace(card, rec.follow, readTo, growing(rec));
    if (note.id === big.id) big.ready();
  }
  // A note grows and shrinks smoothly to what's in it (and the notes below it keep up, see sizes).
  function grow(rec, change) {
    const { card } = rec;
    const from = heights.has(card) ? card.offsetHeight : 0; // (part of the way, if it was still growing)
    rec.closing = false;
    change();
    if (rec.growing) rec.growing.cancel();
    rec.growing = null;
    card.classList.remove("folding");
    if (rec.tight) {
      // how high it would be open, to know when there's room for it again
      card.classList.remove("tight");
      rec.full = card.offsetHeight;
      card.classList.add("tight");
    }
    if (from) {
      const to = (rec.goal = card.offsetHeight);
      if (Math.abs(to - from) > 2 && !calm.matches) {
        // closing to its title: the note closes over what's in it (it's as high as its title when that's gone)
        const folds = to < from && card.matches(".folded, .tight");
        const glide = (rec.growing = card.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 240, easing: EASE, fill: folds ? "both" : "backwards" }));
        const body = card.querySelector(".body");
        if (body) body.animate({ scrollbarWidth: ["none", "none"], maskImage: ["none", "none"] }, { duration: 240, fill: "backwards" }); // (what doesn't fit yet will in a moment: no scrollbar for that, and no fade)
        if (folds) {
          card.classList.add("folding");
          glide.onfinish = () => {
            if (rec.growing !== glide) return;
            card.classList.remove("folding");
            glide.cancel();
          };
        }
      }
      heights.set(card, rec.growing ? from : to);
    } else sizes.observe(card); // (a new note: layout measures it once it knows its width)
    layoutSoon();
  }
  const growing = (rec) => (rec.growing && rec.growing.playState === "running" ? rec.goal - rec.card.offsetHeight : 0); // (how much higher it's still getting)
  // The questions that wait, above the field
  function showQueue(note) {
    const rec = cards.get(note.id);
    const end = !rec.follow && atEnd(rec.card, growing(rec));
    grow(rec, () => ((rec.card.querySelector(".queue").innerHTML = queue.html(note)), fitField(rec.card)));
    rec.eases = true; // (a long question goes from the field into one line: lower down the window it glides there)
    if (end) keepPlace(rec.card, false, 1e6);
    write();
  }

  function bind(note, rec) {
    const { card } = rec;
    const field = () => card.querySelector(".field textarea");
    // asked now, or once the answer that's on its way is here (queue)
    const ask = (q, on) => {
      q = asTyped(q) || (on ? JUST_ENTER : "");
      const first = !note.turns.length;
      if (!q && !first) return;
      if (first) keepSize(field()); // (what you had begun to type stays: your next question)
      const comes = stranded.has(note.id) && !!note.error; // (you're offline: the question before it still goes out by itself, and this one after it)
      if (note.busy || note.queue || comes) {
        queue.add(note, q, on);
        if (note.busy || comes) {
          if (on) render(note), write();
          else showQueue(note);
          return void (comes && !offline() && askWaiting(note));
        }
        ({ q, on } = queue.take(note)); // (the one before them got no answer: now the first that waits)
      }
      focusOn(note, true);
      rec.follow = true;
      delete note.reqId; // (a new question: not the answer to one that was cut off here before)
      run(note, q || (note.kind === "picture" ? pictureQ(note) : isTerm(note) ? MEANS_Q : JUST_ENTER), on && { on });
    };
    const askTyped = () => {
      const q = field().value;
      keepSize(field());
      field().value = "";
      ask(q, within.take(note)); // (a line of the note itself: it's about that)
      field().focus({ preventScroll: true }); // (you can type the next one right away)
    };
    card.addEventListener("click", (e) => {
      const to = e.target.closest("a[data-page]");
      if (to) return e.preventDefault(), showPage(+to.dataset.page);
      const b = e.target.closest("[data-act], [data-q], [data-word]");
      if (!b) return;
      if (b.dataset.q) return ask(b.dataset.q);
      if (b.dataset.word) {
        // the word you double-clicked, not its line: the note is about that
        const { range, quote } = rec.word;
        Object.assign(note, { quote, before: beforeOf(range) });
        anchor(note, range);
        return ask(MEANS_Q);
      }
      const act = b.dataset.act;
      if (act === "send") return askTyped();
      if (/^course/.test(act || "")) return void (course.press(act, Number(b.dataset.i)) && field() && field().focus());
      if (act === "unqueue") {
        // one that waits, back in the field, before what's there
        keepSize(field());
        const back = queue.take(note, Number(b.dataset.i));
        field().value = joined(back.on && back.q === JUST_ENTER ? "" : back.q, asTyped(field().value));
        within.put(note.id, back.on);
        if (back.on) render(note), write();
        else showQueue(note);
        return field().focus({ preventScroll: true });
      }
      if (act === "expand") return note.id === big.id ? big.press() : big.open(note.id, card);
      if (note.id === big.id && act === "fold") return;
      if (act === "fold" && (opens() || performance.now() - rec.openedAt < 500)) return; // (the press that opened it doesn't fold it too)
      if (act === "fold" && note.turns.length && !rec.dragged) {
        note.folded = !note.folded;
        if (e.detail === 2 && (note.off || note.pin)) return putBack();
        render(note);
        save();
      }
      if (act === "del") remove(note);
      if (act === "pin") {
        if (note.pin) delete note.pin;
        else {
          // pinned where it is now on screen (inside the window)
          const r = card.getBoundingClientRect();
          note.pin = { x: Math.round(r.left), y: Math.round(Math.max(8, r.top)) };
          note.folded = false;
        }
        const was = card.getBoundingClientRect();
        render(note);
        layout();
        if (note.pin) slideUp(was);
        save();
        toast(note.pin ? "Pinned: it stays on screen as you scroll" : "Unpinned");
      }
      if (act === "retry") askAgain(note);
      if (act === "copy") {
        copyNote({ ...note, from: { title: note.pageTitle, url: note.url + (note.at || "") } }).then((ok) => toast(ok ? "Copied" : "Couldn't copy here"));
      }
    });
    // you're writing, or resting on a quick question (not just passing over it): you're about to ask
    let rest = 0;
    card.addEventListener("input", () => (getReady(true), showField(card)));
    within.watch(note.id, card, () => notes.find((n) => n.id === note.id));
    typed.watch(note.id, card);
    card.addEventListener("input", () => (tabSoon(), note.turns.length || halfAsked.soon()));
    card.addEventListener("pointerover", (e) => (clearTimeout(rest), (rest = e.target.closest("[data-q], [data-word]") ? setTimeout(getReady, 120, true) : 0)));
    card.addEventListener("pointerleave", () => clearTimeout(rest));
    card.addEventListener("keydown", (e) => {
      if (!e.target.matches(".field textarea") || composing(e)) return;
      if (e.key === "Enter") {
        if (e.shiftKey) return; // (a new line)
        e.preventDefault();
        askTyped();
      } else if (e.key !== "Escape" && !readsOn(e)) return;
      // (an empty question box never keeps you from reading on: these keys close it and scroll the page)
      else if (!note.turns.length) remove(note);
      else if (note.id !== big.id) {
        e.target.blur();
        if (e.key === "Escape") leave();
      }
    });
    // …nor from copying the word you double-clicked
    card.addEventListener("copy", (e) => {
      if (note.turns.length || !rec.picked || !e.target.matches(".field textarea") || e.target.value) return;
      e.clipboardData.setData("text/plain", rec.picked);
      e.preventDefault();
      remove(note);
    });
    ownScroll(card, () => (rec.follow = false));
    // only its title was showing, for want of room: it opens, right beside its line (with its line
    // out of sight the note would be too: then it opens where it is)
    const opens = () => {
      if (!rec.tight) return false;
      rec.openedAt = performance.now();
      const r = rec.range && (boxAt(rec.range) || rec.range.getBoundingClientRect());
      const lineSeen = !!r && r.bottom > 0 && r.top < innerHeight;
      if (!lineSeen && card.matches(":hover")) stay = { id: note.id, dy: rec.dy };
      focusOn(note, lineSeen);
      return true;
    };
    const focus = () => focusedId !== note.id && notes.includes(note) && focusOn(note);
    pressing.aims(card);
    card.addEventListener("focusin", () => pressing.held || focus());
    card.addEventListener("pointerdown", (e) => {
      if (note.id === big.id) return;
      const go = () => {
        if (!notes.includes(note) || (!e.target.closest("button") && opens())) return;
        if (!rec.tight && !note.pin && !note.off && rec.dy != null && card.matches(":hover")) stay = { id: note.id, dy: rec.dy };
        focus();
      };
      return e.button === 0 ? pressing.hold(go) : go();
    });
    card.addEventListener("pointerleave", () => {
      if (!stay || stay.id !== note.id || rec.stand) return;
      stay = null;
      lastAnchor = ""; // (it glides there)
      layoutSoon();
    });
    // drag a note by its title bar; it stays where you put it
    card.addEventListener("pointerdown", (e) => {
      const head = e.target.closest(".head");
      if (!head || e.target.closest("button") || e.button !== 0 || note.id === big.id) return;
      const r = card.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      const sx = e.clientX;
      const sy = e.clientY;
      rec.dragged = false;
      const move = (ev) => {
        if (!rec.dragged && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        rec.dragged = true;
        if (pressing.held) pressing.held();
        stay = null;
        card.classList.add("drag");
        // a pinned note moves on the screen; any other moves on the page
        const at = note.pin ? (note.pin = { x: Math.round(ev.clientX - dx), y: Math.round(ev.clientY - dy) }) : (note.off = { x: Math.round(ev.clientX - dx + scrollX), y: Math.round(ev.clientY - dy + scrollY) });
        card.style.left = `${at.x}px`;
        card.style.top = `${at.y}px`;
        layoutSoon(); // (the line to its text follows)
      };
      const up = () => {
        removeEventListener("pointermove", move, true);
        removeEventListener("pointerup", up, true);
        card.classList.remove("drag");
        if (rec.dragged && note.pin) {
          const was = card.getBoundingClientRect();
          layout();
          slideUp(was);
        }
        if (rec.dragged) save();
        setTimeout(() => (rec.dragged = false), 0);
      };
      addEventListener("pointermove", move, true);
      addEventListener("pointerup", up, true);
    });
    card.addEventListener("dblclick", (e) => (note.off || note.pin) && note.id !== big.id && e.target.closest(".head") && !e.target.closest("button") && putBack());
    // a double-click on its title: a note you moved or pinned glides back beside its line
    // pinned (or dropped) too low to be seen whole: it slides up, and that's its place
    function slideUp(was) {
      const { top } = card.getBoundingClientRect();
      if (was.top - top <= 2) return;
      note.pin.y = Math.round(top);
      if (!calm.matches) rec.glide = card.animate([{ transform: `translateY(${Math.round(was.top - top)}px)` }, { transform: "none" }], { duration: 320, easing: EASE, fill: "backwards" });
    }
    function putBack() {
      const was = card.getBoundingClientRect();
      delete note.off;
      delete note.pin;
      render(note);
      layout();
      const now = card.getBoundingClientRect();
      if (!calm.matches && now.width) rec.glide = card.animate([{ transform: `translate(${Math.round(was.left - now.left)}px, ${Math.round(was.top - now.top)}px)` }, { transform: "none" }], { duration: 320, easing: EASE, fill: "backwards" });
      save();
    }
  }

  // One note, big: in the middle of the screen over a soft shade, as in the chats (src/md.js). Its
  // place beside its line stays free meanwhile (rec.stand: what layout goes by).
  const big = globalThis.MarginMd.bigNote({
    layer: root,
    still: () => calm.matches,
    band: () => textSeen(),
    leave(id, stand) {
      const rec = cards.get(id);
      const { card } = rec;
      focusOn(notes.find((n) => n.id === id));
      if (rec.growing) rec.growing = rec.growing.cancel() || null;
      rec.tight = false;
      card.classList.remove("tight", "folding");
      card.classList.add("on");
      // (as high as it is when you're on it, with its suggestions)
      stand.className = `${card.className} stand`;
      stand.style.height = `${card.offsetHeight}px`;
      const more = card.querySelector(".more");
      if (more) stand.appendChild(more.cloneNode(false)).style.cssText = `box-sizing: border-box; padding: 0; height: ${more.offsetHeight}px;`;
      rec.stand = Object.assign(Object.create(rec), { card: stand, glide: null, closing: false });
    },
    draw(id) {
      const note = notes.find((n) => n.id === id);
      const rec = cards.get(id);
      if (!rec) return;
      if (note) dress(note, rec.card);
      if (id === big.id) return (barsThen = bars), goTo(TOP, []), layoutSoon(); // (nothing of the site's lies over it, from its first moment to its last)
      setTimeout(() => big.id || ((barsThen = null), lookout.again()), 400);
      Object.assign(rec, { stand: null, lost: rec.stand.lost, dy: null }); // (it's simply there: only the others glide, if they have to)
      if (rec.growing) rec.growing = rec.growing.cancel() || null;
      if (stay && stay.id === id) stay = null;
      lastAnchor = "";
      heights.delete(rec.card);
      if (note) layout();
    },
  });

  // You closed the box with a question half typed: double-click that line again and your words are back
  let leftWords = null; // { at, text }
  const boxAtLine = (note) => `${note.url} ${note.quote}`;
  function pickUp(note) {
    if (!leftWords || leftWords.at !== boxAtLine(note)) return;
    const { card } = cards.get(note.id);
    card.querySelector(".field textarea").value = leftWords.text;
    leftWords = null;
    fitField(card);
    halfAsked.soon();
  }
  const halfTyped = new Map(); // note id -> what you were typing in it when it went (you deleted it): there again when it's back
  const typed = typing({
    may: (id) => !PRIVATE && notes.some((n) => n.id === id && n.turns.length),
    on: (id) => within.of(id),
    put(id, text, on) {
      const { card } = cards.get(id);
      if (on) within.put(id, on), render(notes.find((n) => n.id === id));
      card.querySelector(".field textarea").value = text;
      const note = notes.find((n) => n.id === id);
      if (note.folded) (note.folded = false), render(note), layoutSoon(); // (notes come back folded: this one you're in the middle of)
      fitField(card);
    },
  });
  // The question box, before you've asked
  const halfAsked = unasked(() => {
    if (PRIVATE || PDF) return null;
    const all = notes.toReversed().flatMap((n) => {
      const { value } = (!n.turns.length && cards.get(n.id)?.card?.querySelector(".field textarea")) || {};
      return norm(value) ? { key: boxKey(n.url), text: value, line: { ...n } } : [];
    });
    if (!all.length || sensitive()) return null;
    return { ...all[0], more: all.slice(1, 6).filter((b) => b.key === all[0].key).map(({ text, line }) => ({ text, line })) };
  });
  // The page loaded again while you were typing: the box is back, once its line is there
  async function bringTyped() {
    const url = shownFor;
    const was = !PRIVATE && !PDF && (await halfAsked.back(boxKey(url)));
    if (!was) return;
    const back = new Set(); // (their notes' ids)
    const look = (box, wait) => {
      if (retired || shownFor !== url || wait > 12e3 || notes.some((n) => !n.turns.length && !back.has(n.id))) return;
      const note = { ...box.line, turns: [] };
      anchor(note);
      if (!ownPage(note) || !cards.get(note.id).range) return cards.delete(note.id), void setTimeout(look, wait, box, wait * 2);
      back.add(note.id);
      bringBox(() => {
        notes.push(note);
        render(note);
        const { card, range } = cards.get(note.id);
        card.querySelector(".field textarea").value = box.text;
        fitField(card);
        halfAsked.save();
        if (box !== was) return layout();
        const { top, bottom } = boxAt(range) || {};
        focusOn(note, bottom > 0 && top < innerHeight); // (out of sight: the page stays where it is)
        layout();
      });
    };
    for (const box of [...(was.more || []).toReversed(), was]) look(box, 300); // (the last one you typed in has the cursor)
  }
  function takeOff(note, gone) {
    if (note.id === big.id) big.close({ quick: true });
    const { value } = cards.get(note.id)?.card?.querySelector(".field textarea") || {};
    if (note.turns.length && norm(value)) halfTyped.set(note.id, value);
    typed.leave(note.id, gone);
    within.leave(note.id);
    notes.splice(notes.indexOf(note), 1);
    const rec = cards.get(note.id);
    if (rec) {
      if (rec.card) sizes.unobserve(rec.card), rec.card.remove();
      if (rec.dot) rec.dot.remove();
      unmark(rec);
    }
    cards.delete(note.id);
    if (!note.turns.length) halfAsked.save();
    tabSoon();
    if (focusedId === note.id) focusedId = null;
    if (anchorId === note.id) anchorId = null; // (the others glide back)
    layoutSoon();
    picData.delete(note.id); // (the picture's bytes: fetched again if you undo and ask)
    liveEls.delete(note.id);
    barSoon();
  }
  const remove = (note) => removeAll([note]);
  function removeAll(list) {
    const back = list.map(takeAway).filter(Boolean);
    if (!back.length) return;
    toast(back.length > 1 ? `${back.length} notes deleted` : "Note deleted", 5000, "Undo", () => back.reverse().forEach((undo) => undo()));
  }
  // (→ what brings it back)
  function takeAway(note) {
    const i = notes.indexOf(note);
    if (i < 0) return;
    const { value } = (!note.turns.length && cards.get(note.id)?.card?.querySelector(".field textarea")) || {};
    if (norm(value)) leftWords = { at: boxAtLine(note), text: value };
    const { had } = elsewhere.get(note.id) || {}; // (what had arrived of an answer that's fetched again)
    takeOff(note, true);
    if (!note.turns.length) return; // a question box you closed: nothing to undo
    dropped.add(note);
    const wanted = (yes) => note.reqId && running.has(note.id) && chrome.runtime.sendMessage({ type: "note-want", reqId: note.reqId, yes }).catch(() => {});
    wanted(false);
    if (filed && note.url === shownFor) filed.delete(note.id), cutAt.set(note.id, Date.now()), save();
    else saveApart(note, "gone");
    const key = keyOf(note);
    if (note.session) chrome.runtime.sendMessage({ type: "session-unnote", key, id: note.id }).catch(() => {}); // (out of its session too)
    return () => {
      dropped.delete(note);
      wanted(true);
      cutAt.delete(note.id);
      backAt.set(note.id, Date.now());
      if (note.session) chrome.runtime.sendMessage({ type: "session-note", sid: note.session, id: note.id, key, site: "web", fresh: false }).catch(() => {});
      // (another window with this page may have put it back already: the one with the most answers stays, never both)
      const twin = notes.find((n) => n.id === note.id);
      const answers = (n) => n.turns.filter((t) => t.a).length;
      if (twin && answers(twin) >= answers(note)) return;
      if (twin) takeOff(twin);
      elsewhere.delete(note.id);
      if (had && !note.turns.at(-1).a) note.turns.at(-1).a = had;
      note.busy = running.has(note.id);
      if (!ownPage(note)) saveApart(note, "back"); // (you've gone on to another page)
      else {
        notes.splice(Math.min(i, notes.length), 0, note);
        anchor(note);
        render(note);
        save();
        // (its answer was still to come: saved first, then it's fetched)
        if (note.unfinished && !note.busy && inTime(note)) write().then(() => notes.includes(note) && !note.busy && (resume(note), render(note)));
        else goOn(note);
      }
    };
  }

  function toast(text, ms = 1800, action, onAction) {
    shadow.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = text;
    if (action) {
      const b = document.createElement("button");
      b.textContent = action;
      b.onclick = () => {
        t.remove();
        onAction();
      };
      t.append(b);
    }
    root.append(t);
    linger(t, ms);
  }

  // "p. 7" in an answer: there it is, and one press brings you back
  function showPage(n) {
    if (big.id) big.close();
    const was = PDF.jump(n);
    if (was) toast(`Page ${n}`, 9000, `Back to page ${was.here}`, () => PDF.jump(was.page, was.down));
  }

  // ---------- your notes on this PDF: the list from the chats, in the corner (notes-bar.js) ----------
  // There once you've asked something. ↑ ↓ go from note to note, in the order of the pages.
  let bar = null;
  let barTimer = 0;
  function barSoon() {
    if (!PDF || barTimer) return;
    barTimer = setTimeout(() => {
      barTimer = 0;
      if (retired) return;
      const any = notes.some((n) => n.turns.length);
      if (!bar && any) bar = notesBar();
      if (bar) bar.update(), bar.setVisible(any), bar.setAllFolded(any && inOrder().every((n) => n.folded));
    }, 60);
  }
  const lineTop = (n) => {
    const { range } = cards.get(n.id) || {};
    const at = range && range.startContainer.isConnected && range.getClientRects().length ? range : PDF.pageEl(n.page);
    return at ? at.getBoundingClientRect().top : 0;
  };
  const inOrder = () => notes.filter((n) => n.turns.length).map((n) => [n, lineTop(n)]).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  const noteName = (n) => globalThis.MarginMd.plain(n.title || n.turns[0].q);
  function goNote(note) {
    if (!note) return;
    if (big.id) big.close({ quick: true });
    const top = lineTop(note);
    const { range } = cards.get(note.id) || {};
    const { left = 0 } = range ? range.getBoundingClientRect() : {};
    scrollBy({ top: top - BAR - (innerHeight - BAR) * 0.25, left: left < 0 || left > innerWidth - 80 ? left - 40 : 0, behavior: "instant" });
    openNote(note);
  }
  function stepNote(by) {
    const all = inOrder();
    const seen = (n) => ((y) => y > BAR - 4 && y < innerHeight)(lineTop(n));
    const on = all.findIndex((n) => n.id === focusedId && seen(n));
    const line = BAR + (innerHeight - BAR) * 0.25;
    // (from the note you're on; else from where you're reading. After the last comes the first)
    const to = on >= 0 ? on + by : by > 0 ? all.findIndex((n) => lineTop(n) > line - 4) : all.findLastIndex((n) => lineTop(n) < line - 4);
    goNote(all.at(to >= all.length || (by > 0 && to < 0) ? 0 : to));
  }
  function notesBar() {
    const mountAt = document.createElement("div");
    mountAt.className = "bar-mount";
    root.append(mountAt);
    const css = new CSSStyleSheet();
    css.replaceSync(window.MarginBar.css);
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, css];
    const byId = (id) => notes.find((n) => n.id === id);
    const foldAll = (v) => {
      for (const n of inOrder()) (n.folded = v), render(n);
      save();
    };
    return window.MarginBar.create({
      mount: mountAt,
      label: "PDF",
      study: { on: false, colors: false, quiz: false, cards: false },
      words: { list: "Your notes", pill: "Show your notes on this PDF", all: "All notes on this PDF", copy: "Your notes as text, to paste anywhere", del: "Delete this note", some: "Pick the ones you don't need, or all of them" },
      getNotes: () =>
        inOrder().map((n) => ({
          id: n.id,
          asked: n.turns[0].q,
          title: noteName(n),
          questions: n.turns.length,
          answered: n.turns.some((t) => t.a),
          get text() {
            return n.turns.map((t) => `${t.q}\n${t.a || ""}`).join("\n");
          },
          quote: n.kind === "picture" ? "" : n.quote,
          place: n.page ? `p. ${n.page}` : "",
          busy: !!n.busy,
          error: !!n.error,
          pinned: !!n.pin,
          focused: n.id === focusedId,
        })),
      actions: {
        jump: (id) => (bar.close(), goNote(byId(id))),
        step: stepNote,
        make: makeNotes,
        remove: (id) => byId(id) && remove(byId(id)),
        removeMany: (ids) => removeAll(ids.map(byId).filter(Boolean)),
        foldAll: () => foldAll(true),
        unfoldAll: () => foldAll(false),
        exportMarkdown: () =>
          [`# ${pageTitle()}`, ...inOrder().filter((n) => n.turns.some((t) => t.a)).map((n) => [`## ${noteName(n)}${n.page ? ` (p. ${n.page})` : ""}`, `> ${norm(n.quote)}`, ...n.turns.filter((t) => t.a).flatMap((t, i) => (i ? [...(t.on ? [`> ${t.on.replace(/\n/g, "\n> ")}`] : []), `**${norm(t.q)}**`, t.a] : [t.a]))].join("\n\n"))].join("\n\n") + "\n",
      },
    });
  }
  // "Create your notes": all you asked here on one page, slide by slide (sheet.html), also what you
  // didn't Keep. It's in the browser's memory, not saved: gone when you close the browser.
  async function makeNotes() {
    const list = inOrder().filter((n) => n.turns.some((t) => t.a)).map((n) => ({ ...kept(n), title: noteName(n), asked: OWN_Q.has(norm(n.turns[0].q)) ? "" : n.turns[0].q, pageName: n.page ? PDF.titleOf(n.page) : "" }));
    const key = `made:${shownFor}`;
    try {
      await chrome.storage.session.set({ [key]: { title: pageTitle(), url: PDF.from || "", pages: PDF.pages, slides: PDF.slides, notes: list } });
      const tab = await chrome.tabs.getCurrent();
      await chrome.tabs.create({ url: chrome.runtime.getURL(`src/sheet.html#${encodeURIComponent(key)}`), ...(tab ? { index: tab.index + 1, openerTabId: tab.id } : {}) });
    } catch {
      toast("Couldn't create your notes. Reload this page and try again.", 5000);
    }
  }

  // ---------- saving ----------
  // filed: this page's notes as they are in storage, also those that aren't shown here (another
  // page with this address has them, see at). Another tab with this page, your notes page or your
  // other computer may change them too: then this tab follows (take), so its saves undo nothing.
  let filed = null; // Map id → note (null: not read yet)
  // Deleted in this tab just now (id → when). It's saved along for a few seconds (gone), so another
  // tab that saves in the same moment knows it's deleted, and doesn't put it in again.
  const cutAt = new Map();
  const backAt = new Map(); // (and when you took it back with Undo: a mark from before that doesn't count)
  const justCut = () => [...cutAt].filter(([id, t]) => Date.now() - t < 10e3 && !filed.has(id));
  let shut = false; // (it couldn't be read)
  let odd = []; // (what this version can't read of them: it stays as it is)
  const readable = (n) => !!n && !!n.id && Array.isArray(n.turns) && n.turns.length > 0;
  let missed = false; // (it changed meanwhile)
  const IS_PDF = PDF ? { pdf: true } : {}; // (Your notes says so, and opens it in the viewer)
  let saveTimer = 0;
  let toldPrivate = false; // (once is enough)
  let fails = 0; // how often in a row a save didn't work
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 200);
    tabSoon();
  }
  // A PDF's question boxes you haven't sent go when you close it. Not when the tab loads again, or the browser
  // put it to sleep: until it's closed they're in the tab's own memory. (In a private window: the notes, too)
  const tabKey = () => `margin-pdf:${shownFor}`;
  const fieldOf = (n) => cards.get(n.id)?.card?.querySelector(".field textarea");
  let tabRead = !PDF; // (not before they're read)
  let tabTimer = 0;
  const tabSoon = () => PDF && (tabTimer = tabTimer || setTimeout(toTab, 250)); // (at once: put to sleep, a page isn't told)
  function toTab() {
    clearTimeout(tabTimer);
    tabTimer = 0;
    if (!PDF || retired || !tabRead) return;
    const all = notes.flatMap((n) => {
      const typed = fieldOf(n)?.value || "";
      if (n.url === shownFor && worth(n) && !PRIVATE) return norm(typed) ? [{ id: n.id, typed, on: within.of(n.id) }] : []; // (it's saved: only your next question)
      if (n.url !== shownFor || !(n.turns.length ? n.turns[0].a || n.unfinished : norm(typed))) return [];
      return [{ ...kept(n), typed, on: typed && within.of(n.id) }];
    });
    try {
      if (all.length) sessionStorage.setItem(tabKey(), JSON.stringify(all));
      else sessionStorage.removeItem(tabKey());
    } catch {} // (full: they stay on the page)
  }
  function fromTab() {
    if (tabRead) return;
    tabRead = true;
    let all = [];
    try {
      const { type } = performance.getEntriesByType("navigation")[0] || {};
      if (document.wasDiscarded || type === "reload" || type === "back_forward") all = JSON.parse(sessionStorage.getItem(tabKey())) || [];
      else sessionStorage.removeItem(tabKey());
    } catch {}
    for (const { typed: words, on, ...n } of all) {
      if (cards.has(n.id)) {
        const f = norm(words) && fieldOf(n);
        if (f && !f.value) within.put(n.id, on), render(notes.find((x) => x.id === n.id)), (fieldOf(n).value = words), fitField(cards.get(n.id).card);
        continue;
      }
      if (!n.turns) continue;
      within.put(n.id, on);
      if (n.turns.length) bringOne(n);
      else {
        notes.push(n);
        anchor(n);
        render(n);
      }
      const f = norm(words) && fieldOf(n);
      if (f) (f.value = words), fitField(cards.get(n.id).card);
    }
    if (all.some((n) => n.turns && n.turns.length)) save(); // (from before every note was saved)
    if (all.length) layoutSoon();
  }
  if (PDF) hear(window, "pagehide", toTab);
  async function write() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    tabSoon();
    if (!alive()) return;
    const all = notes.filter((n) => worth(n) && !elsewhere.has(n.id));
    // (a note another tab is answering is that tab's to save; only the next questions you typed here go with it)
    if (filed)
      for (const n of notes) {
        const t = elsewhere.has(n.id) && filed.get(n.id);
        if (t && !queue.same(n, t)) filed.set(n.id, queue.tidy({ ...t, queue: n.queue, took: n.took }));
      }
    const here = filed ? all.filter((n) => n.url === shownFor) : [];
    if (filed) {
      for (const n of here) {
        if (JSON.stringify(kept(n)) !== JSON.stringify(filed.get(n.id))) wrote.set(n.id, Date.now());
        filed.set(n.id, kept(n));
      }
      const list = [...odd, ...filed.values()];
      const updated = Date.now();
      const title = address() === shownFor || !filed.size ? pageTitle() : list.at(-1).pageTitle;
      const key = `margin-web:${shownFor}`;
      const done = await (list.length ? disk.set({ [key]: { title, url: shownFor, ...IS_PDF, updated, by: sign(), ...(justCut().length ? { gone: Object.fromEntries(justCut()) } : {}), notes: list } }) : disk.remove(key)).then(() => true, () => false);
      fails = done ? 0 : fails + 1;
      if (!done && !saveTimer && key === `margin-web:${shownFor}`) {
        saveTimer = setTimeout(write, Math.min(fails, 10) * 1000); // (once more in a moment)
        if (fails === 3) toast("Couldn't save your notes yet. Trying again.", 5000);
      }
    }
    if (PRIVATE && !toldPrivate && all.some((n) => !n.busy && n.turns[0].a)) (toldPrivate = true), toast("Private window: notes here aren't kept.", 5000);
    if (shut && webOn) await loadNotes(3); // (they come first, then they're saved with this: take)
    for (const n of all) if (!here.includes(n) && !(filed && n.url === shownFor)) await saveApart(n, "back");
  }
  const worth = (n) => n.turns.length && (n.turns[0].a || n.unfinished);
  const kept = ({ busy, error, ...n }) => (n.kind === "summary" ? { ...n, context: undefined } : n);
  // A note of another page than the one you're on now: only that note changes there. (gone: you
  // deleted it; back: it may not be there yet)
  let apart = Promise.resolve();
  const saveApart = (note, how) =>
    (apart = apart.then(async () => {
      if (!alive()) return;
      const key = keyOf(note);
      const page = (await disk.get(key))[key] || { title: note.pageTitle, url: note.url, ...IS_PDF, notes: [] };
      const i = page.notes.findIndex((n) => n && n.id === note.id);
      if (i < 0 && how !== "back") return; // deleted meanwhile
      page.notes.splice(i < 0 ? page.notes.length : i, i < 0 ? 0 : 1, ...(how === "gone" || !worth(note) ? [] : [kept(note)]));
      await (page.notes.length ? disk.set({ [key]: { ...page, updated: Date.now() } }) : disk.remove(key));
    }).catch(() => {}));
  hear(window, "pagehide", () => (saveTimer || notes.some((n) => n.busy)) && write());
  hear(window, "pageshow", (e) => e.persisted && webOn && loadNotes()); // (Back brought the page as you left it: its notes may have changed since)
  const canLoad = () => !CHAT_HOST.test(location.hostname) && !(PDF && !PDF.textReady);
  async function loadNotes(tries = 0) {
    const url = shownFor;
    const key = `margin-web:${url}`;
    missed = false;
    const r = await disk.get(key).catch(() => null);
    if (url !== shownFor || retired) return;
    if (missed) return loadNotes();
    // They couldn't be read. That's not "no notes": a new one is only added to them until they can (see write).
    if (!r) {
      if (tries < 3) setTimeout(() => url === shownFor && !retired && loadNotes(tries + 1), 200 * (tries + 1));
      else (shut = true), toast("Couldn't open this page's notes.", 8000, "Try again", () => loadNotes());
      return;
    }
    shut = false;
    take(r[key]);
    fromTab();
    bringTyped();
    jumpIfAsked();
  }
  // This page's notes, as they are in storage now
  const words = (n) => [n.title, ...n.turns.flatMap((t) => [t.q, t.a])].join("\n");
  const OWN = ["url", "busy", "error", "context", "folded", "off", "pin"]; // (up to each tab)
  function take(rec) {
    const had = filed;
    let again = false;
    const all = (rec || {}).notes || [];
    odd = all.filter((n) => !readable(n));
    filed = new Map(all.filter(readable).map((n) => [n.id, queue.tidy(n)]));
    // (a PDF is called what its file is called; notes from before that get the right name too)
    if (PDF && !had && filed.size && rec.title !== pageTitle()) {
      for (const n of filed.values()) n.pageTitle = pageTitle();
      again = true;
    }
    const at = Date.now();
    for (const [id, t] of cutAt) if (at - t < 1500 && filed.delete(id)) again = true; // (you just deleted it here)
    const gone = (rec || {}).gone || {};
    for (const n of notes.filter((x) => x.url === shownFor && x.turns.length)) {
      const t = filed.get(n.id);
      if (!t && had && had.has(n.id)) {
        // deleted elsewhere, or two tabs saved at the same moment: then this one's goes in again
        if (rec && !(at - gone[n.id] < 10e3 && gone[n.id] > (backAt.get(n.id) || 0)) && Math.abs((rec.updated || 0) - (wrote.get(n.id) || 0)) < 1000) again = true;
        else takeOff(n);
      } else if (!t && !had && worth(n)) again = true; // (made before they could be read)
      const on = n.busy && elsewhere.has(n.id) && t && t.turns.length > n.turns.length; // (the other tab is at its next question)
      if (!t) continue;
      if (n.busy && !on) {
        if (queue.join(n, t)) (again = true), render(n);
        continue;
      }
      if (t.unfinished && !n.unfinished && t.turns.length <= n.turns.length) again = true; // (this tab has the answer)
      else {
        const same = words(t) === words(n);
        const turns = !same && putBack(n, t, (rec || {}).updated);
        const waits = queue.of(n);
        for (const k of Object.keys(n)) if (!(k in t) && !OWN.includes(k)) delete n[k];
        for (const k of Object.keys(t)) if (!OWN.includes(k) && !(same && k === "turns")) n[k] = t[k];
        queue.keep(n, waits);
        if (same) continue;
        if (turns) (n.turns = turns), (again = true);
        n.error = null;
        if (inTime(n) && !on) resume(n);
        render(n);
        goOn(n);
      }
    }
    if (again) save();
    bringUp();
    if (filed.size) fillsIn();
  }
  const inTime = (n) => Date.now() - (n.unfinished || 0) < STILL_WANTED;
  const cutOff = (n) => (n.turns.at(-1).a ? CUT_OFF : "This answer was interrupted. Try again.");
  // Shows the notes made on this page, and one made on another with this address when its line is
  // here too (the same article under another "?…").
  let broughtUp = 0;
  function bringUp() {
    if (retired) return;
    broughtUp = Date.now();
    for (const [id, was] of filed || []) {
      if (cards.has(id)) continue;
      const on = running.get(id); // (you're back while its answer is still arriving: it goes on)
      const n = on || { ...was, url: shownFor };
      if (!ownPage(n) && !alsoHere(n)) continue;
      bringOne(n, on);
    }
  }
  function bringOne(n, on) {
    notes.push(n);
    if (!on) {
      // come back to a calm page: notes start folded, beside their text (one still waiting for its
      // answer stays open)
      n.folded = !inTime(n);
      if (n.unfinished && n.folded) n.error = cutOff(n);
      else if (n.unfinished) resume(n);
    }
    anchor(n);
    if (n.at === undefined && cards.get(n.id).range && ownPage(n)) n.at = shownAt; // (an older note: now it's known)
    cards.get(n.id).soon = Date.now() + 5000; // (its line may still be on its way: until then it isn't lost)
    render(n);
  }
  function alsoHere(n) {
    if (n.unfinished) return false;
    if (n.kind === "summary") return sameTitle(n);
    if (n.kind === "picture") return !!(n.pic && (n.pic.key || n.pic.file) && findPicture({ ...n.pic, alt: "", idx: -1 }));
    const quote = asInPdf(n);
    const start = norm(codeIn(quote) ?? quote).replace(/\s/g, "").slice(0, 20);
    if (!/[$|]/.test(start) && !textIndex().text.includes(start) && !(textIndex().skipped && textIndex(true).text.includes(start))) return false; // (quick: most aren't)
    const r = rangeFor(quote, n.before);
    return !!r && (norm(quote).length > 24 || (norm(n.before).length > 11 && beforeOf(r) === n.before)); // (a word: in the same sentence)
  }

  // ---------- finding a note's text again ----------
  // The words of a quoted line in order, however they're spaced, with room wherever the quote has a
  // formula (as TeX) or the "|" between two cells. null: it's nothing but a formula.
  function seek(quote, space, room) {
    const code = codeIn(quote); // (a $ or a | in code is just that)
    const parts = (code != null ? [code] : quote.split(/\s*(?:\$[^$]+\$|\s\|\s)\s*/)).filter((p) => /\S/.test(p));
    return parts.length ? new RegExp(parts.map((p) => p.trim().split(/\s+/).map(escRe).join(space)).join(room), "g") : null;
  }
  // All the page's text without its spaces, and the text node each stretch of it is in. (Kept for
  // this moment only: when a page opens, all its notes look for their text in the same one.)
  // all: with the words only a screen reader gets (older notes can have some in their quote)
  let index = {};
  function textIndex(all = false, within = null) {
    if (PDF) all = true; // (a PDF's page has none)
    if (index[all] && !within) return index[all];
    let skipped = false;
    const hides = new Map();
    const hidden = (el) => {
      if (!el || el === document.body) return false;
      if (!hides.has(el)) hides.set(el, hidden(el.parentElement) || el.matches("rt, rp") || (unseen(el) && !el.closest(FORMULA)) || aside(el));
      return hides.get(el);
    };
    const nodes = [];
    const starts = [];
    const parts = [];
    let len = 0;
    const walker = document.createTreeWalker(within || document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest("script,style,noscript,textarea,margin-page,[data-margin-skip]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const s = n.data.replace(/\s+/g, "");
      if (!s || (!all && hidden(n.parentElement) && (skipped = true))) continue;
      nodes.push(n);
      starts.push(len);
      parts.push(s);
      len += s.length;
    }
    const got = { text: parts.join(""), nodes, starts, skipped };
    if (within) return got;
    setTimeout(() => (index = {}));
    return (index[all] = got);
  }
  // The page's author changed a word in it: the one place that still says nearly the same. Where
  // the words before it differ as well, its numbers have to be the same ("Step 2" isn't "Step 3").
  // (Never for long at a time, and less and less often for a line that isn't there.)
  const looked = new Map(); // note id -> { n: how often, next: when again }
  let spent = { at: 0, ms: 0 };
  function nearlyThere(note) {
    const now = performance.now();
    const was = looked.get(note.id) || { n: 0, next: 0 };
    if (now - spent.at > 250) spent = { at: now, ms: 0 };
    if (PDF || document.readyState !== "complete" || now < was.next || spent.ms > 12) return null;
    looked.set(note.id, { n: was.n + 1, next: now + 1000 * 4 ** Math.min(was.n, 5) });
    const r = nearly(note.quote, note.before);
    spent.ms += performance.now() - now;
    return r;
  }
  function nearly(quote, before) {
    const q = norm(quote);
    const s = (codeIn(q) ?? q).replace(/\s/g, "");
    if (s.length < 24 || s.length > 1200 || /[$|]/.test(s)) return null;
    const all = textIndex();
    const { text, nodes, starts } = all;
    const begins = (all.begins = all.begins || new Set(starts));
    const pre = norm(before).replace(/\s/g, "").slice(-20);
    const pairs = (t) => {
      const m = new Map();
      for (let i = 1; i < t.length; i++) m.set(t.slice(i - 1, i + 1), (m.get(t.slice(i - 1, i + 1)) || 0) + 1);
      return m;
    };
    const mine = pairs(s);
    const like = (t) => {
      let same = 0;
      for (const [p, n] of pairs(t)) same += Math.min(n, mine.get(p) || 0);
      return (2 * same) / (s.length + t.length - 2);
    };
    const digits = (t) => t.replace(/\D+/g, " ").trim();
    // (where a sentence or a stretch of text begins or ends, close by)
    const edge = (k, end) => {
      for (let d = 0; d <= 14; d++)
        for (const x of [k - d, k + d]) if (x >= 0 && x <= text.length && (/[.!?…。！？]/.test(text[x - 1] || ".") || (end ? text.length === x : false) || begins.has(x))) return x;
      return k;
    };
    const spots = [];
    const tried = new Set();
    const step = Math.max(6, Math.floor((s.length - 10) / 8));
    for (let o = 0; o + 10 <= s.length; o += step) {
      const seed = s.slice(o, o + 10);
      for (let i = text.indexOf(seed), n = 0; i >= 0 && n < 20; i = text.indexOf(seed, i + 1), n++) {
        const from = edge(Math.max(0, i - o), false);
        const to = edge(Math.min(text.length, i - o + s.length), true);
        if (to - from < s.length * 0.7 || tried.has(`${from},${to}`)) continue;
        tried.add(`${from},${to}`);
        const t = text.slice(from, to);
        const told = pre.length > 11 && text.slice(Math.max(0, from - pre.length), from) === pre;
        const as = like(t);
        if (as >= (told ? 0.7 : 0.8) && (told || (s.length >= 32 && digits(t) === digits(s)))) spots.push({ from, to, as: as + told });
      }
    }
    spots.sort((a, b) => b.as - a.as);
    const [one] = spots;
    if (!one || spots.some((x) => (x.to <= one.from || x.from >= one.to) && x.as > one.as - 0.1)) return null; // (two of them: which?)
    return rangeAt(nodes, starts, one);
  }
  const rangeFor = (quote, before, within) => rangeIn(quote, before, within) || (document.body && !within && textIndex().skipped ? rangeIn(quote, before, null, true) : null);
  function rangeIn(quote, before, within, all) {
    const q = norm(quote);
    if (!q || !document.body) return null;
    const re = seek(q, "", "[\\s\\S]{0,2000}?");
    if (!re) {
      const f = [...document.querySelectorAll(FORMULA)].find((x) => `$${texOf(x)}$` === q);
      const r = f && document.createRange();
      if (r) r.selectNode(f);
      return r || null;
    }
    const { text, nodes, starts } = textIndex(all, within);
    const pre = norm(before).replace(/\s/g, "").slice(-20);
    // several matches: the one with the same words before it, else the tightest
    const look = (re) => {
      let best = null;
      for (let m = re.exec(text); m; re.lastIndex = m.index + 1, m = re.exec(text)) {
        const same = !pre || text.startsWith(pre, m.index - pre.length);
        const cost = m[0].length + (same ? 0 : 1e6);
        if (!best || cost < best.cost) best = { cost, from: m.index, to: m.index + m[0].length };
        if (same) break;
      }
      return best;
    };
    let hit = look(re);
    if (!hit && q.length > 60) {
      // a number in it has changed, or something hidden sits in the middle: its start and its end
      const s = (codeIn(q) ?? q).replace(/\s/g, "");
      hit = look(new RegExp(`${escRe(s.slice(0, 24))}[\\s\\S]{0,${s.length * 2}}?${escRe(s.slice(-24))}`, "g"));
    }
    return hit && rangeAt(nodes, starts, hit);
  }
  function rangeAt(nodes, starts, hit) {
    const spot = (k) => {
      let lo = 0;
      let hi = nodes.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= k) lo = mid;
        else hi = mid - 1;
      }
      const d = nodes[lo].data;
      let i = 0;
      for (let left = k - starts[lo]; i < d.length; i++) if (!/\s/.test(d[i]) && left-- === 0) break;
      return [nodes[lo], i];
    };
    const r = document.createRange();
    r.setStart(...spot(hit.from));
    const [n, i] = spot(hit.to - 1);
    r.setEnd(n, Math.min(i + 1, n.data.length));
    return r;
  }
  function anchor(note, range) {
    const rec = cards.get(note.id) || {};
    const onPage = PDF && note.page ? PDF.pageEl(note.page) : null; // (a PDF's note: on its own page first)
    const r = range || (note.kind === "summary" ? headline() : note.kind === "picture" ? pictureRange(note) : (onPage && rangeFor(asInPdf(note), note.before, onPage)) || rangeFor(asInPdf(note), note.before) || nearlyThere(note));
    unmark(rec);
    rec.range = r;
    rec.words = r ? r.toString() : "";
    rec.home = null;
    if (r && marks && note.kind !== "summary" && (PDF || note.kind !== "picture")) litOf(r).words.forEach((q) => marks.add(q)); // (a summary doesn't highlight the headline; a picture on a website has no words to)
    if (r && markOn && note.id === focusedId) litOf(r).words.forEach((q) => marks.has(q) && markOn.add(q));
    if (!cards.has(note.id)) cards.set(note.id, rec);
  }
  const unmark = (rec) => {
    if (rec.range && marks) for (const q of litOf(rec.range).words) marks.delete(q), markOn.delete(q);
  };

  // ---------- the note you're on ----------
  // focusedId: the note you're in, or whose line you clicked: its line and wire show a little
  // stronger. anchorId: the note that sits exactly beside its line while the others make room for
  // it. Clicking inside a note doesn't move it, so nothing jumps away from your mouse.
  let focusedId = null;
  let anchorId = null;
  function focusOn(note, move) {
    const id = note ? note.id : null;
    if (move) {
      anchorId = id;
      stay = null;
      const rec = cards.get(id);
      const r = rec && rec.range ? boxAt(rec.range) : null;
      // how much of the window is above and below its line now: the note keeps inside that
      const { top, bottom } = textSeen();
      // (over: a picture that fills the window)
      // (up: above its line. Once it's there it stays there, as long as the line hasn't moved)
      const was = rec && rec.room;
      const up = r && (was && Math.abs(was.y - r.top) < 60 ? was.up : bottom - r.bottom < 320 && r.top - top > bottom - r.bottom);
      if (rec) rec.room = r && r.bottom > top && r.top < bottom ? { y: r.top, above: r.top - top, below: bottom - r.top, up, over: note.kind === "picture" && Math.max(r.top - top, bottom - r.bottom) < 240 } : null;
    }
    if (move && id) goAlong(id);
    if (id !== focusedId) {
      const [old, now] = [cards.get(focusedId), cards.get(id)];
      focusedId = id;
      if (markOn) {
        markOn.clear();
        if (now && now.range) litOf(now.range).words.forEach((q) => marks.has(q) && markOn.add(q));
      }
      // its suggestions open, the last one's close
      for (const rec of [old, now]) if (rec && rec.card && rec.card.isConnected) grow(rec, () => rec.card.classList.toggle("on", rec === now)), (rec.closing = rec === old);
      barSoon();
    }
    layoutSoon();
  }
  // A note under (or above) its line may have no room there: the page scrolls along with it, also while its
  // answer grows, and your line stays in sight. Until you scroll yourself.
  let along = null; // { id, till, goal, field: only the field you type in (you had scrolled) }
  const goAlong = (id) => (along = { id, till: performance.now() + 900, goal: NaN });
  const stopAlong = () => (along = null);
  for (const t of ["wheel", "touchmove"]) hear(window, t, stopAlong, { capture: true, passive: true });
  hear(window, "pointerdown", (e) => e.target.clientWidth && e.offsetX >= e.target.clientWidth && stopAlong(), true); // (the scrollbar)
  hear(window, "keydown", (e) => /^(Page|Arrow|Home|End| )/.test(e.key) && !e.composedPath().includes(host) && stopAlong(), true);
  // the note you're typing the next question in: how much of it lies below that field (or null)
  function belowTyped(card) {
    const field = card.querySelector(".foot textarea");
    if (!field || field !== shadow.activeElement || !field.value) return null;
    return card.getBoundingClientRect().bottom - field.getBoundingClientRect().bottom;
  }
  function scrollAlong(it) {
    const now = performance.now();
    if (it.n.busy) along.till = now + 900;
    if (now > along.till) return stopAlong();
    const { top, bottom } = seenFor(it);
    const y = it.y - scrollY;
    const under = it.side === "under";
    const end = y + (under ? it.open : it.h); // (one beside its line makes its own room upwards as it grows)
    const all = under && !along.field; // all of the note, or only the field you type in
    const below = belowTyped(it.card); // (that one stays in sight, also when your line can't)
    const need = Math.max(all ? it.top - scrollY - top - 2 * EDGE : 0, below == null ? 0 : end - below + 12 - bottom);
    const d = it.up ? (all ? Math.min(0, y - top - EDGE) : 0) : Math.max(0, Math.min(end + EDGE - bottom, need));
    const box = it.rec.home.box || document.scrollingElement;
    const goal = Math.round(box.scrollTop + d);
    if (Math.abs(d) < 2 || Math.abs(goal - along.goal) < 2) return;
    along.goal = goal;
    box.scrollTo({ top: goal, behavior: calm.matches ? "auto" : "smooth" });
  }
  // You type in a note whose field is out of sight (you scrolled on): the page moves just enough to show
  // what you type. (The browser does that too, but leaves half of it cut off, or behind a header.)
  function showField(card) {
    const field = card.querySelector(".foot textarea");
    const [id, rec] = [...cards].find(([, r]) => r.card === card) || [];
    if (!field || !rec || card.matches(".pinned, .big, .asking")) return;
    const f = field.getBoundingClientRect();
    const { top, bottom } = textSeen();
    const low = f.bottom + 12 - bottom;
    const d = f.top < top + 8 ? Math.max(low, card.getBoundingClientRect().top - top - 12) : Math.max(low, 0); // (above: all of the note, its answer comes there)
    // (and along with it from there: its answer may still be coming, or the note still be on its way)
    if (!along || along.id !== id) goAlong(id), (along.field = true);
    along.till = performance.now() + 900;
    if (Math.abs(d) < 2) return;
    const box = (rec.range && homeFor(rec).box) || document.scrollingElement;
    box.scrollTo({ top: box.scrollTop + d, behavior: calm.matches ? "auto" : "smooth" });
  }
  // the part of the window its text shows in
  function seenFor(it) {
    const { top, bottom } = textSeen();
    return it.clip ? { top: Math.max(top, it.clip.top - scrollY), bottom: Math.min(bottom, it.clip.bottom - scrollY) } : { top, bottom };
  }
  // how high a note under (or above) its line can be: all of it fits in the window, its line too
  function highest(it) {
    const { top, bottom } = seenFor(it);
    const box = it.rec.home.box;
    // (nor can it be scrolled to past the start of what it's in, or past the end of a box that scrolls)
    const left = box ? box.scrollHeight - box.clientHeight - box.scrollTop : Infinity;
    const over = it.up ? it.top - 10 - EDGE - (box ? it.clip.top - box.scrollTop : BAR) : box ? it.clip.bottom + left - it.bottom - 10 - EDGE : Infinity;
    return Math.max(220, Math.min(bottom - top - (it.bottom - it.top) - 10 - 2 * EDGE, over));
  }
  // a note over the text (no room beside it) is open only while you're in it. The one it closed, or null.
  const leave = () => {
    const id = focusedId;
    if (!id || !(cards.get(id) || {}).cover) return null;
    focusOn(null);
    return id;
  };

  // ---------- layout: a note sits beside its line, joined to it by a thin line ----------
  // Right of the text if there's room, else left of it, else right of a short line, else just under
  // the line (or above it, near the foot of the window; over a picture that fills the window). Notes have a place on the page, so they
  // scroll with it by themselves; nothing here runs while you scroll, unless a line sits in a box
  // that scrolls on its own.
  const W = 320; // how wide a note is…
  const W_MIN = 208; // …and how narrow it gets where that's what it takes to stay beside the text
  const W_CLEAR = 260; // …to leave the words of its own paragraph free, where it lies over what's beside them
  const EDGE = 8;
  const BAR = PDF ? 48 : 0; // the viewer's bar, over the top of the window
  const EASE = "cubic-bezier(.22,.8,.24,1)";
  // Heights are reported as they change (while a note grows, too), so everything below it keeps up
  // in the same frame, and layout rarely has to ask the browser to measure.
  const heights = new WeakMap(); // card -> height
  const sizes = new ResizeObserver((entries) => {
    let changed = false;
    for (const { target } of entries) {
      const n = notes.find((x) => x.kind === "picture" && (cards.get(x.id) || {}).card === target);
      if (n) paintThumb(n, target); // (its picture shows now that it isn't beside it: moved, or big)
      if (target.matches(".big")) continue; // (its place beside its line stays as it is)
      const h = target.offsetHeight;
      if (h && heights.get(target) !== h) heights.set(target, h), (changed = true);
    }
    if (changed) layout();
  });
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wires.setAttribute("class", "wires");
  wires.setAttribute("aria-hidden", "true");
  root.append(wires);
  // the same lines as in the chats (src/content.js): a dot at the end of the text, on to the edge
  // of the column (behind anything that stands beside the text), then a soft curve to the note…
  const wire = (d, x, y, strong) => `<g${strong ? ' class="on"' : ""}><path d="${d}"/>${x == null ? "" : `<circle cx="${R(x)}" cy="${R(y)}" r="2.5"/>`}</g>`;
  // The tint on the formulas of a note's line, level with the words beside them.
  function sumsOf({ n, rec, first, clip }) {
    if (!first || PDF || n.kind === "summary" || n.kind === "picture") return "";
    const { words, sums } = litOf(rec.range);
    if (!sums.length) return "";
    const text = words.flatMap((r) => [...r.getClientRects()].map((q) => ({ q, r }))).filter(({ q }) => q.width > 1);
    const now = n.id === focusedId ? " now" : "";
    let out = "";
    for (const b of sums.flatMap(boxesOf)) {
      const near = text.filter(({ q }) => Math.min(q.bottom, b.bottom) - Math.max(q.top, b.top) > (q.bottom - q.top) * 0.4);
      let foot = b.bottom + 1;
      if (near.length) {
        const gap = ({ q }) => Math.max(q.left - b.right, b.left - q.right);
        const { q, r } = near.reduce((a, x) => (gap(x) < gap(a) ? x : a));
        for (const { q } of near) {
          if (q.left >= b.right - 2 && q.left < b.right + 8) b.right = q.left;
          if (q.right <= b.left + 2 && q.right > b.left - 8) b.left = q.right;
        }
        const level = q.bottom + dropOf(r.startContainer.parentElement || r.startContainer);
        foot = b.bottom > q.bottom + 2 ? foot : level;
        [b.top, b.bottom] = [Math.min(b.top, q.top), Math.max(b.bottom, q.bottom)];
      }
      const [x, w] = [b.left + scrollX, b.right - b.left];
      const cut = (y1, y2, cls) => {
        [y1, y2] = [Math.max(y1 + scrollY, clip ? clip.top : -1e9), Math.min(y2 + scrollY, clip ? clip.bottom : 1e9)];
        return y2 > y1 ? `<rect class="sum${cls}${now}" x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${w.toFixed(1)}" height="${(y2 - y1).toFixed(1)}"/>` : "";
      };
      out += cut(b.top, b.bottom, "") + cut(foot, foot + 1, " foot");
    }
    return out;
  }
  const curve = (x1, y1, x2, y2, strong, edge = x1, behind = []) => {
    const dx = Math.min(Math.abs(x2 - edge), Math.max(16, Math.abs(x2 - edge) / 2)) * (x2 >= edge ? 1 : -1);
    const lead = behind.map(([a, b]) => `H${R(a)} M${R(b)},${R(y1)} `).join("");
    return wire(`M${R(x1)},${R(y1)} ${lead}H${R(edge)} C${R(edge + dx)},${R(y1)} ${R(x2 - dx)},${R(y2)} ${R(x2)},${R(y2)}`, x1, y1, strong);
  };
  // …or straight down (or up) the side of the text, then across, with a rounded corner
  const elbow = (x1, y1, x2, y2, strong, dot) => {
    const rr = Math.max(0, Math.min(8, Math.abs(y2 - y1) / 2, Math.abs(x2 - x1)));
    const sy = y2 >= y1 ? 1 : -1;
    const sx = x2 >= x1 ? 1 : -1;
    const d = x1 === x2 ? `M${R(x1)},${R(y1)} L${R(x2)},${R(y2)}` : `M${R(x1)},${R(y1)} L${R(x1)},${R(y2 - sy * rr)} Q${R(x1)},${R(y2)} ${R(x1 + sx * rr)},${R(y2)} L${R(x2)},${R(y2)}`;
    return wire(d, dot ? x1 : null, y1, strong);
  };
  // The block a line is in; of a very long one, only what's around the line.
  function nearby(range) {
    const block = blockAt(range.startContainer);
    const all = rangeOf(block);
    if (block.childNodes.length < 400) return all;
    for (const [end, back] of [["startContainer", true], ["endContainer", false]]) {
      let n = range[end];
      while (n && n.parentNode !== block) n = n.parentNode;
      for (let i = 0; n && i < 80; i++) n = back ? n.previousSibling : n.nextSibling;
      if (n) back ? all.setStartBefore(n) : all.setEndAfter(n);
    }
    return all;
  }
  // How far the number or dot of a list's line hangs out at its left
  function hangs(el) {
    if (el.tagName !== "LI") return 0;
    const cs = getComputedStyle(el);
    if (cs.display !== "list-item" || cs.listStylePosition === "inside" || (cs.listStyleType === "none" && cs.listStyleImage === "none") || cs.direction === "rtl") return 0;
    const digits = /^(disc|circle|square)$/.test(cs.listStyleType) ? 1 : String(el.value || el.parentElement.children.length).length + 1;
    return Math.min(parseFloat(cs.fontSize) * (0.6 * digits + 0.5), el.getBoundingClientRect().left - 2);
  }
  // Where the text around a line shows. (Looked through for formulas once: it can be a very long block)
  const near = new WeakMap(); // line -> { all, block, n, sums: whether there are any }
  function nearRects(range) {
    let c = near.get(range);
    if (!c || !c.block.isConnected || c.n !== c.block.childNodes.length) {
      const block = blockAt(range.startContainer);
      near.set(range, (c = { all: nearby(range), block, n: block.childNodes.length, sums: !!block.querySelector(FORMULA) }));
    }
    return c.sums ? rectsOf(c.all) : seenIn(c.all, null, true);
  }
  // The column of text a line is in, so its note clears all of it: a table can be much narrower than
  // the text above and below it, and a quote or a list is set in a little. (from, to: where the text
  // starts and ends on the line's first row: a sentence can end halfway along it, and a fact box can
  // stand beside it.)
  function columnOf(range, rects) {
    if (PDF) return PDF.column(range);
    const c = boxColumn(range, rects);
    const vw = document.documentElement.clientWidth;
    if (vw - EDGE - c.right >= W_MIN + 20 || c.left - EDGE >= W_MIN + 20 || vw - EDGE - rects[0].right < W_MIN + 20) return c;
    // (as wide as the window, like a .txt file or a plain page of short lines: up to where its text ends)
    const end = textEnd(range, rects[0]);
    return end + W_MIN + 20 <= vw - EDGE ? { ...c, right: Math.max(end, c.to) } : c;
  }
  // A note that lies over what's beside its line (a fact box) still leaves the words of its own paragraph
  // free, where there's room for that: how far right those reach, next to the note. (Lines further
  // down can run under the box, all the way: they're not beside it.)
  const reaches = new WeakMap();
  function ownWords(range, max) {
    const [first] = rectsOf(range);
    const key = `${innerWidth} ${Math.round(first.top + scrollY)} ${document.documentElement.scrollHeight}`;
    const was = reaches.get(range);
    if (was && was.key === key) return was.by + first.left;
    let end = first.right;
    const el = blockOf(range.commonAncestorContainer);
    if (el && el.textContent.length < 6000) {
      const r = document.createRange();
      r.selectNodeContents(el);
      for (const q of r.getClientRects()) if (q.width > 1 && q.bottom > first.top && q.top < first.top + 420 && q.left < first.right && q.right <= max) end = Math.max(end, q.right);
    }
    reaches.set(range, { key, by: end - first.left });
    return end;
  }
  // How far right the text (or a picture) around a line reaches, as far down as a note does.
  const ends = new WeakMap();
  function textEnd(range, first) {
    const at = Math.round(first.top + scrollY);
    const key = `${innerWidth} ${at} ${document.documentElement.scrollHeight}`;
    const was = ends.get(range);
    if (was && was.key === key) return was.end + first.left;
    let end = first.right;
    const see = (rects) => {
      for (const q of rects) if (q.width > 1 && q.bottom > first.top - 60 && q.top < first.top + 420) end = Math.max(end, q.right);
    };
    const start = range.startContainer;
    const FAR = 4000;
    for (const way of ["previousNode", "nextNode"]) {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      w.currentNode = start;
      let left = FAR;
      for (let n = start, i = 0; n && left > 0 && i < 600; n = w[way](), i++) {
        if (n.nodeType === 1) {
          if (n.matches("img, svg, video, canvas, iframe, table, input, textarea, button")) see([n.getBoundingClientRect()]);
          continue;
        }
        if (!/\S/.test(n.data)) continue;
        const r = document.createRange();
        const mid = n === start ? range.startOffset : way === "nextNode" ? 0 : n.length;
        r.setStart(n, way === "nextNode" ? mid : Math.max(0, mid - left));
        r.setEnd(n, way === "nextNode" ? Math.min(n.length, mid + left) : mid);
        left -= Math.abs(r.endOffset - r.startOffset);
        see(r.getClientRects());
      }
    }
    ends.set(range, { key, end: end - first.left });
    return end;
  }
  function boxColumn(range, rects) {
    let el = blockOf(range.commonAncestorContainer);
    // (in a box that scrolls sideways: that box. What's in it slides along)
    for (const p of framesOf(range)) if (p.scrollWidth > p.clientWidth + 1 && p.contains(el)) el = p;
    const [first] = rects;
    // (a paragraph that goes on in the next column: the column it starts in)
    const parts = el.getClientRects();
    let { left, right } = (parts.length > 1 && [...parts].find((q) => q.left < first.left + 2 && q.right > first.left && q.top < first.bottom && q.bottom > first.top)) || el.getBoundingClientRect();
    let from = first.left;
    let to = first.right;
    for (const q of el === document.body ? rects : [...rects, ...nearRects(range)])
      if (q.right - q.left > 0.5 && q.top < first.bottom - 3 && q.bottom > first.top + 3) (from = Math.min(from, q.left)), (to = Math.max(to, q.right));
    const item = el.closest("li");
    if (item && item.getBoundingClientRect().left > from - 4) from -= hangs(item);
    const vw = document.documentElement.clientWidth;
    const widen = (box, most) => {
      if (!box || box === document.body) return;
      const r = box.getBoundingClientRect();
      if (r.right > right && r.right - right <= most && r.right + 20 + W_MIN <= vw - EDGE) right = r.right;
      if (r.left < left && left - r.left <= most && r.left - 20 - W_MIN >= EDGE) left = r.left;
    };
    let set = el.closest("table") || el.closest("blockquote, figure, dl, ul, ol");
    if (!set) {
      // (a box in the text, a tip or a warning: as wide as the paragraphs around it)
      for (let up = el.parentElement, i = 0; up && up !== document.body && i < 3; up = up.parentElement, i++)
        for (const way of ["previousElementSibling", "nextElementSibling"])
          for (let s = up[way], k = 0; s && k < 3; s = s[way], k++) if (/^(P|H[1-6])$/.test(s.tagName)) widen(s, 60);
      return { left, right, from, to };
    }
    widen(set, 2000);
    if (set.tagName === "TABLE") {
      // (out of a frame that holds nothing but the table)
      while (set.parentElement && set.parentElement !== document.body && [...set.parentElement.children].filter((c) => /\S/.test(c.textContent)).length < 2) set = set.parentElement;
      widen(set.parentElement, 2000);
    } else {
      for (let up = set; up; up = up.parentElement && up.parentElement.closest("blockquote, figure, dl, ul, ol")) set = up;
      widen(set.parentElement, 120);
    }
    return { left, right, from, to };
  }
  // What stands beside a line's text, at its height, between x1 and x2 (a fact box, a picture the
  // text flows around): [[where it starts, where it ends], …], in the order the line meets them.
  function besideText(range, y, x1, x2) {
    const [lo, hi] = x1 < x2 ? [x1, x2] : [x2, x1];
    if (hi - lo < 24) return [];
    const found = [];
    let el = PDF ? null : blockAt(range.startContainer);
    if (PDF)
      for (const r of PDF.beside(range, y)) if (r.left > lo - 6 && r.right < hi + 6) found.push([Math.max(lo, r.left), Math.min(hi, r.right)]);
    for (let up = 0; el && el !== document.body && up < 6; up++, el = el.parentElement) {
      // (text set in columns, like a long list of references: what's beside it is far away in it)
      const cs = el.parentElement && getComputedStyle(el.parentElement);
      const cols = !!cs && (cs.columnCount !== "auto" || cs.columnWidth !== "auto");
      for (const to of ["previousElementSibling", "nextElementSibling"])
        for (let s = el[to], i = 0; s && i < (cols ? 1000 : 40); s = s[to], i++)
          for (const r of cols ? s.getClientRects() : [s.getBoundingClientRect()]) {
            if (!(r.width > 8 && r.top <= y && r.bottom >= y && r.right < hi + 6)) continue;
            const left = r.left - hangs(s);
            if (r.left > lo - 6) found.push([Math.max(lo, left), Math.min(hi, r.right)]);
          }
    }
    found.sort((a, b) => a[0] - b[0]);
    const apart = [];
    for (const [a, b] of found) {
      const last = apart[apart.length - 1];
      if (last && a <= last[1] + 8) last[1] = Math.max(last[1], b);
      else apart.push([a, b]);
    }
    return x1 < x2 ? apart : apart.reverse().map(([a, b]) => [b, a]);
  }
  // (looked at again only when the text has moved on the page)
  function behindIt({ rec, from, edge }, y) {
    const key = [from, edge, y].map(Math.round).join();
    if (rec.behindKey !== key) (rec.behindKey = key), (rec.behind = besideText(rec.range, y - scrollY, from - scrollX, edge - scrollX).map((ab) => ab.map((v) => v + scrollX)));
    return rec.behind;
  }
  // Where a line lives: the box it scrolls in (null: it scrolls with the page), and whether it
  // stays on screen while the page scrolls (a bar, a dialog).
  function homeOf(el) {
    const home = { box: null, outer: null, stays: false }; // (outer: the box that one is in)
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/fixed|sticky/.test(cs.position)) home.stays = true;
      if (!home.outer && /auto|scroll/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1 && (p !== document.body || getComputedStyle(document.documentElement).overflowY !== "visible")) home[home.box ? "outer" : "box"] = p;
    }
    return home;
  }
  // (where its line is now: looked up anew now and then, see keepUp)
  function homeFor(rec) {
    const at = rec.range.commonAncestorContainer;
    return (rec.home = rec.home || homeOf(at.nodeType === 1 ? at : at.parentElement));
  }
  const shutAway = (range, line) => {
    const at = range.commonAncestorContainer;
    return !PDF && globalThis.MarginLayer.shutAway(at.nodeType === 1 ? at : at.parentElement, line, range.getClientRects()[0]);
  };
  let layoutRaf = 0;
  let lastAnchor = null;
  let follows = false; // a note that has to be moved as the page scrolls (pinned, or its line stays on screen)
  const layoutSoon = () => layoutRaf || (layoutRaf = requestAnimationFrame(() => ((layoutRaf = 0), layout())));
  const dropCaret = globalThis.MarginMd.caretIn(shadow, hear);
  globalThis.MarginMd.keepsCursor(shadow);
  const pressing = stillness(layoutSoon); // (nothing moves while the mouse button is down on a note)
  // And it stays there while the mouse is still on it, so a second click never lands on something
  // else: when it folds, or the suggestions of the note above it close, it moves once you leave it.
  let stay = null; // { id, dy: how far below the top of its line it is, room: around that line, while its answer comes }
  function layout() {
    if (pressing.held || pressing.aimed) return;
    mount();
    if (up && !globalThis.MarginLayer.heldUp(up)) settle();
    const zoom = host.parentElement.currentCSSZoom || 1; // (a page can be zoomed by its own code: Margin's places are the window's)
    setS(host, "zoom", zoom === 1 ? "" : String(1 / zoom));
    // (nor does a page always begin in the window's corner: WordPress moves all of it down for its own bar)
    const corner = host.getBoundingClientRect();
    for (const [side, off] of [["left", corner.left + scrollX], ["top", corner.top + scrollY]]) if (Math.abs(off) > 0.5) setS(host, side, `${Math.round((parseFloat(host.style[side]) || 0) - off)}px`);
    leftBehind();
    if (PDF) PDF.tint(marks, markOn), PDF.giveWay(notes.some((n) => n.kind !== "summary" && !n.off && !n.pin));
    follows = false;
    if (!notes.length) {
      if (wires.kept) wires.innerHTML = wires.kept = "";
      comeUp();
      return;
    }
    const vw = document.documentElement.clientWidth;
    const over = up && !up.matches(":popover-open");
    const [sx, sy] = [scrollX, scrollY];
    // first look at everything (in page coordinates), then move things: the browser measures once
    const items = [];
    let lost = false;
    for (const n of notes) {
      let rec = cards.get(n.id);
      if (!rec || !rec.card) continue;
      if (rec.stand) rec = rec.stand; // (big, in the middle of the screen: its place stays free)
      const it = { n, rec, card: rec.card };
      items.push(it);
      let rects = rec.range ? rectsOf(rec.range) : [];
      if (rects.length && shutAway(rec.range, rects[0])) rects = [];
      if (lineGone(n, rec) && ownPage(n)) lost = true;
      else rec.went = 0;
      if (rects.length) {
        const page = (q) => ({ left: q.left + sx, right: q.right + sx, top: q.top + sy, bottom: q.bottom + sy });
        it.rows = rects.map(page);
        // (a sentence that goes on at the top of the next column: the note is where it starts)
        const here = startOf(rects);
        it.first = page(here[0]);
        it.last = page(here[here.length - 1]);
        it.left = Math.min(...here.map((q) => q.left)) + sx;
        it.right = Math.max(...here.map((q) => q.right)) + sx;
        it.top = Math.min(...here.map((q) => q.top)) + sy;
        it.bottom = Math.max(...here.map((q) => q.bottom)) + sy;
        it.mid = it.first.top + Math.min(it.first.bottom - it.first.top, n.kind === "picture" ? 36 : 60) / 2;
        if (homeFor(rec).stays) follows = true;
        if (rec.home.box) {
          const b = rec.home.box.getBoundingClientRect();
          it.clip = { top: b.top + sy, bottom: b.bottom + sy, small: b.height < innerHeight * 0.6 };
          it.out = it.first.bottom < it.clip.top || it.first.top > it.clip.bottom;
        }
        rec.col = { left: it.left - sx, right: it.right - sx };
        if (!n.off && !n.pin) {
          const c = n.kind === "picture" && !PDF ? { left: it.left - sx, right: it.right - sx, from: it.left - sx, to: it.right - sx } : columnOf(rec.range, rects);
          rec.col = { left: c.left, right: c.right };
          for (const k in c) c[k] += sx;
          place(it, c, sx + EDGE, sx + vw - EDGE);
          if (it.edge != null && !it.cover) {
            if (n.kind !== "picture") behindIt(it, it.mid);
          }
        }
      } else if (!n.off && !n.pin) {
        it.gone = !rec.told && ((rec.range && rec.range.startContainer.isConnected && !rec.range.collapsed) || Date.now() < rec.soon); // its text is hidden for now (a closed section, another tab), or not there yet
        // (a page that draws itself anew is without it for a blink: the note stays where it is)
        if (!it.gone && rec.was && Date.now() - (rec.went = rec.went || Date.now()) < 1500) (it.stays = rec.was), (it.w = rec.was.w);
      }
      if (n.pin) follows = true;
      if (over && n.kind !== "summary" && !(rec.range && up.contains(rec.range.startContainer))) (it.gone = true), (it.side = it.cover = null); // (behind the window Margin stands in)
      if (!it.stays) rec.cover = !!it.cover;
      it.away = !it.gone && rec.cover && !!n.turns.length && n.id !== focusedId;
    }
    // how wide each note is, then how high that makes it
    for (const it of items) {
      if (!it.w) it.w = Math.min(it.rec.w || W, vw - 2 * EDGE);
      if (setW(it.card, it.w)) heights.delete(it.card);
      const high = it.side === "under" ? `${Math.round(highest(it))}px` : it.stays ? it.card.style.maxHeight : "";
      if (it.card.style.maxHeight !== high) (it.card.style.maxHeight = high), heights.delete(it.card);
      it.rec.w = it.w;
    }
    for (const it of items) {
      if (!heights.has(it.card)) heights.set(it.card, it.card.offsetHeight);
      it.h = heights.get(it.card);
      const { tight, full, growing, goal } = it.rec;
      it.open = tight ? full : growing && growing.playState === "running" ? goal : it.h; // how high it is once it's done growing
    }
    // Notes in the same column never overlap. The one you're on sits right beside its line; the
    // ones before it make room upwards, the ones after it downwards.
    const stacks = [];
    for (const it of items) {
      if (!it.side || it.away) continue;
      // (in a small box that scrolls a note shows whole, among the ones around the box, for as long as its line shows)
      const { home } = it.rec;
      const box = it.clip && it.clip.small && !it.out ? home.outer : home.box;
      const end = it.x + it.w;
      const all = { box, x: it.x, end, list: [it] };
      // (one that reaches into two columns makes them one)
      for (let i = stacks.length - 1; i >= 0; i--) {
        const s = stacks[i];
        if (s.box !== box || it.x >= s.end || end <= s.x) continue;
        all.list.unshift(...s.list);
        all.x = Math.min(all.x, s.x);
        all.end = Math.max(all.end, s.end);
        stacks.splice(i, 1);
      }
      stacks.push(all);
    }
    for (const { box, list } of stacks) {
      list.sort((a, b) => a.top - b.top || a.left - b.left);
      const a = Math.max(0, list.findIndex((it) => it.n.id === anchorId));
      const top = box ? -Infinity : EDGE + BAR; // (never above the top of the page)
      for (const it of list) (it.more = moreOf(it)), (it.y = it.want = wanted(it));
      // near the top of the page there may be no room for the ones before it: the first of them
      // show only their title, until you click them or their line
      let over = top - list[a].y;
      for (let i = 0; i < a; i++) over += list[i].open - (list[i].n.id === focusedId ? list[i].more : 0) + 10;
      for (let i = 0; i < a && over > 0; i++) {
        const { n, open } = list[i];
        if (open <= TITLE || n.id === focusedId || !n.turns.length) continue;
        over -= open - TITLE;
        list[i].tight = true;
      }
      for (const it of list) if (it.tight) it.h = TITLE;
      else if (it.rec.tight && calm.matches) it.h = it.open; // (otherwise one that opens again grows from its title)
      // The note you're on stays beside its line, however many there are above it: their titles move
      // closer together, like a small stack of cards, and the first ones wait behind it.
      let gap = 10;
      const thin = (it) => it.tight || it.n.folded;
      const step = (it) => (it.behind ? 0 : it.h + (thin(it) ? gap : 10));
      const up = () => {
        for (let i = a - 1; i >= 0; i--) list[i].y = Math.min(list[i].want, list[i + 1].y - step(list[i]) + (thin(list[i]) ? 0 : list[i].more));
        return list[0].y;
      };
      list[a].y = Math.max(list[a].want, a ? top + PEEK : top);
      while (up() < top && gap > PEEK - TITLE) gap--;
      list.forEach((it, i) => {
        it.z = gap < 0 && i <= a ? i + 1 : "";
        if (i < a && it.y < top) (it.y = top), (it.behind = thin(it));
        if (i) it.y = Math.max(it.y, list[i - 1].y + step(list[i - 1]));
      });
      // the note under your mouse stays where it is: the ones above it and below it keep clear
      const s = stay && stay.id === focusedId ? list.findIndex((it) => it.n.id === stay.id) : -1;
      if (s >= 0) {
        const it = list[s];
        it.behind = false;
        // (its answer is still coming: it stays only as long as there's room below, then it grows upwards)
        const { top, bottom } = textSeen();
        if (it.n.busy && !stay.room && it.side !== "under" && it.bottom - scrollY > top && it.top - scrollY < bottom) stay.room = { above: it.top - scrollY - top, below: bottom - it.top + scrollY };
        const lowest = stay.room ? Math.max(EDGE - stay.room.above, stay.room.below - highOf(it) - 12) : Infinity;
        it.y = it.top + Math.min(stay.dy, lowest);
        for (let i = s - 1; i >= 0; i--) list[i].y = Math.min(list[i].y, list[i + 1].y - step(list[i]) + (thin(list[i]) ? 0 : list[i].more));
        for (let i = s + 1; i < list.length; i++) list[i].y = Math.max(list[i].y, list[i - 1].y + step(list[i - 1]));
      }
    }
    // the line you're on is never hidden: a note that would lie on it (there's text on both sides of
    // it) waits as a dot at the end of its own line
    const mine = items.find((it) => it.n.id === (focusedId || anchorId) && !it.gone && !it.out && it.rows);
    if (mine && !mine.n.pin && !mine.n.off)
      for (const it of items)
        if (it !== mine && it.side && !it.cover && !it.gone && !it.away && !it.behind && it.n.turns.length && mine.rows.some((q) => Math.min(q.right, it.x + it.w) - Math.max(q.left, it.x) > 6 && Math.min(q.bottom, it.y + (it.tight ? it.h : it.open)) - Math.max(q.top, it.y) > 4)) it.away = true;
    // when the note you're on changes, the others glide to their new places (scrolling, or a page
    // that grows, never animates: a note's place next to its line stays the same)
    const nowAnchor = `${anchorId}:${focusedId}:${items.map((it) => (it.out ? it.n.id : "")).join("")}`; // (and when a line scrolls out of its box, or into it)
    const slide = (nowAnchor !== lastAnchor || items.some((it) => !!it.tight !== !!it.rec.tight)) && !calm.matches;
    lastAnchor = nowAnchor;
    let svg = items.map(sumsOf).join("");
    const adrift = [];
    let moving = false;
    for (const it of items) {
      const { n, rec, card } = it;
      if (!!it.tight !== !!rec.tight) {
        rec.tight = it.tight;
        grow(rec, () => card.classList.toggle("tight", !!it.tight));
      }
      card.classList.toggle("away", !!it.away);
      if (rec.dot && (!it.away || it.out)) rec.dot.remove(), (rec.dot = null);
      if (it.gone) {
        setS(card, "visibility", "hidden");
        continue;
      }
      if (it.away) {
        if (it.out || it.stays) continue;
        rec.was = { x: it.x, y: it.mid, w: it.w };
        if (!rec.dot) {
          rec.dot = document.createElement("button");
          rec.dot.className = "dot";
          rec.dot.onclick = () => openNote(n);
          root.append(rec.dot);
        }
        rec.dot.title = n.title || n.turns[0].q;
        rec.dot.setAttribute("aria-label", `Open the note: ${rec.dot.title}`);
        if (rec.dot.busy !== !!n.busy) rec.dot.innerHTML = (rec.dot.busy = !!n.busy) ? swirl() : ICON.note;
        setS(rec.dot, "left", `${Math.round(Math.min(it.end + 3, sx + vw - 21))}px`);
        setS(rec.dot, "top", `${Math.round(it.mid)}px`);
        continue;
      }
      const strong = n.id === focusedId || !n.turns.length;
      if (!it.stays && card.classList.contains("free") !== !it.side) grow(rec, () => card.classList.toggle("free", !it.side));
      if (n.pin) {
        // on screen, never off its edge (the window may have shrunk)
        it.x = Math.max(EDGE, Math.min(n.pin.x, vw - it.w - EDGE)) + sx;
        it.y = Math.max(textSeen().top + EDGE, Math.min(n.pin.y, textSeen().bottom - EDGE - it.h)) + sy; // (whole, also when its answer gets longer)
      } else if (n.off) ({ x: it.x, y: it.y } = n.off);
      else if (it.stays) ({ x: it.x, y: it.y } = it.stays);
      else if (!it.side) {
        // its text isn't on the page any more: top right, where you were when it went. (A feed drops what
        // you've scrolled past: that note stays out of your way, up there where its line was)
        const { was } = rec;
        if (rec.lost == null) rec.lost = was && (was.y + it.h < sy || was.y > sy + innerHeight) && was.y + it.h < document.documentElement.scrollHeight ? was.y : sy + 72;
        it.x = sx + vw - it.w - 16;
        it.y = rec.lost;
        for (const q of adrift) if (it.y < q.end && it.y + it.h > q.y) it.y = q.end;
        adrift.push({ y: it.y, end: it.y + it.h + 10 });
        adrift.sort((a, b) => a.y - b.y);
      }
      if (it.side) {
        rec.told = false;
        rec.lost = null;
        rec.was = { x: it.x, y: it.y, w: it.w };
        const dy = it.y - it.top;
        // (your next question: near the foot of the window the note makes room for its answer. It glides there)
        const more = n.id === focusedId && !!card.querySelector(".more");
        const asked = (rec.eases || (rec.hadMore && !more && n.id === focusedId)) && !calm.matches;
        rec.eases = false;
        rec.hadMore = more;
        if ((slide || asked) && rec.dy != null && Math.abs(rec.dy - dy) > 2) {
          const from = rec.dy - dy + glideOf(rec);
          rec.glide = card.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 320, easing: EASE, fill: "backwards" });
          rec.glideBy = from;
        }
        rec.dy = dy;
      }
      setS(card, "left", `${Math.round(it.x - (n.pin ? sx : 0))}px`);
      setS(card, "top", `${Math.round(it.y - (n.pin ? sy : 0))}px`);
      // a line in a box that scrolls: its note shows only as far as that box does (a small box: for
      // as long as its line shows)
      const c = it.side && it.clip && !it.clip.small && it.clip;
      const seen = !it.behind && (c ? it.y < c.bottom && it.y + it.h > c.top : !(it.side && it.out));
      setS(card, "visibility", seen ? "" : "hidden");
      setS(card, "zIndex", String(it.z || "")); // (in a stack: each over the one above it)
      rec.cut = c && seen && (it.y < c.top || it.y + it.h > c.bottom) ? c : null;
      setS(card, "clipPath", rec.cut ? `inset(${Math.max(it.y < c.top ? 0 : -60, c.top - it.y)}px -60px ${Math.max(it.y + it.h > c.bottom ? 0 : -60, it.y + it.h - c.bottom)}px)` : "");
      if (!it.first || it.out || it.behind || it.over || rec.under || n.kind === "summary") continue;
      // it meets the note level with the text, so it's straight whenever the note reaches that far
      // (and it stays with the note while that glides)
      const y1 = n.kind === "picture" && it.side ? Math.max(it.mid, Math.min(it.y + HEAD_Y, it.bottom - 14)) : it.mid; // (from any height of a picture)
      const top = it.y + glideOf(rec);
      const y2 = Math.max(top + HEAD_Y, Math.min(y1, top + it.h - HEAD_Y));
      if (rec.glide) moving = true;
      // (many open notes: one that ended up far below its line. You'd never see both ends of its arrow, and
      // all of those together are a thick bar down the page)
      if (!strong && Math.abs(y2 - y1) > innerHeight) continue;
      // (a pinned note stays, its line scrolls: there's one between them only while you see both)
      if (n.pin && (it.last.bottom < sy + textSeen().top || it.first.top > sy + textSeen().bottom)) continue;
      if (n.pin) svg += `<g class="far">`;
      const behind = it.cover ? [] : n.kind === "picture" && it.edge != null ? behindIt(it, y1) : rec.behind;
      if (it.side === "right") svg += curve(it.from, y1, it.x, y2, strong, it.edge, behind);
      else if (it.side === "left") svg += curve(it.from, y1, it.x + it.w, y2, strong, it.edge, behind);
      else if (it.side === "under") svg += it.up ? elbow(it.first.left + 1, it.first.top - 3, it.x, it.y + it.h - HEAD_Y, strong) : elbow(it.last.left + 1, it.last.bottom + 3, it.x, it.y + HEAD_Y, strong);
      else svg += freeWire(it, y1, y2, strong);
      if (n.pin) svg += "</g>";
    }
    dropCaret();
    if (wires.kept !== svg) wires.innerHTML = wires.kept = svg;
    if (moving) layoutSoon();
    const on = along && items.find((it) => it.n.id === along.id);
    if (on && on.side && on.n.id === focusedId && !on.away) scrollAlong(on);
    // (something may lie over a note that's new, or that's somewhere else now)
    const places = `${innerWidth},${innerHeight};${items.map((it) => [it.n.id, Math.round(it.x - sx), Math.round(it.y - sy), Math.round(it.h)]).join(";")}`;
    if (places !== placesSeen) (placesSeen = places), lookout.moved();
    lookout.run();
    watchFor(lost);
  }

  // ---------- the site's own things over its text ----------
  // Its header runs over the text as you scroll, and what it opens (a menu, a dialog, a panel that slides
  // in) comes over it too. The notes belong to the text, so their layer goes right under all of that wherever
  // there's room for it. Otherwise it stays on top: nothing may hide a note that doesn't hide its text.
  // (What counts as such, and how high up it is: src/layer.js.)
  const LAYER = globalThis.MarginLayer;
  let bars = []; // the site's bars Margin is under now
  let barsThen = null; // ...and will be again once the note that's big is back in its place
  const wasBar = new Set(); // (one that slides out as you scroll down comes back)
  const opened = new WeakSet(); // it came over the text, or over a note, when you pressed something
  const fine = new WeakSet(); // it was there already: no reason to go under it
  let pressed = -1e4; // when you last pressed something of the page's, with all of that known
  const cameNow = (el) => {
    if (!opened.has(el) && !fine.has(el)) (performance.now() - pressed < 1500 && el.offsetWidth > 60 ? opened : fine).add(el);
    return opened.has(el);
  };
  let open = false; // does something lie over the text, or over a note, that the site opened?
  let barsSeen = []; // all its bars, the last time Margin looked
  let placesSeen = ""; // where the notes were
  let stubborn = false; // a note was hidden under something after all: on this page Margin stays above its bars
  // What you can see of the text, from top to bottom of the window
  const textSeen = () => LAYER.between({ top: 0, bottom: innerHeight }, barsThen || bars);
  let peeking = 0;
  const lookout = LAYER.lookout(lookAround, () => (peeking = peeking || requestAnimationFrame(() => ((peeking = 0), retired || lookout.run()))));
  function goTo(z, under) {
    const other = under.length !== bars.length || under.some((el, i) => el !== bars[i]);
    bars = under;
    host.style.zIndex = z;
    if (!other) return;
    const { top, bottom } = textSeen();
    root.style.setProperty("--head", `${Math.round(top)}px`);
    root.style.setProperty("--foot", `${Math.round(innerHeight - bottom)}px`);
    layoutSoon();
  }
  // The site drew it in one layer with its text, so there's no room for Margin in between: the notes it covers
  // are away for as long as it's there
  function stepAside(those) {
    let other = false;
    for (const rec of cards.values()) {
      if (!rec.card || !!rec.under === those.has(rec)) continue;
      rec.card.classList.toggle("under", (rec.under = !rec.under));
      other = true;
    }
    if (other) layoutSoon();
  }
  const goHome = () => (PDF && !barsThen ? goTo(HOME, [PDF.bar]) : goTo(TOP, [])); // (in a PDF only the viewer's bar lies over it)
  function comeUp() {
    lookout.none();
    open = false;
    stepAside(new Set());
    goHome();
  }
  // The text to go by: the line of the note you're on, or of any that shows
  const textNow = () => {
    for (const n of [notes.find((x) => x.id === focusedId), ...notes]) {
      const rec = n && cards.get(n.id);
      if (!rec || !rec.range || !rec.col || !rec.range.getClientRects().length) continue;
      const at = rec.range.commonAncestorContainer;
      const box = rec.home && rec.home.box ? rec.home.box.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const [top, bottom] = [Math.max(0, box.top), Math.min(innerHeight, box.bottom)];
      return { line: at.nodeType === 1 ? at : at.parentElement, x: (rec.col.left + rec.col.right) / 2, w: rec.col.right - rec.col.left, top, bottom };
    }
    return null;
  };
  // From where to where a note shows: one beside a box that scrolls is cut off where that box ends
  function shownPart(rec) {
    const b = rec.card.getBoundingClientRect();
    const cut = rec.cut || { top: -Infinity, bottom: Infinity };
    return { left: b.left, right: b.right, top: Math.max(0, b.top, cut.top - scrollY), bottom: Math.min(innerHeight, b.bottom, cut.bottom - scrollY) };
  }
  // Where the notes are that show now: the middle of each, its top and its foot
  function noteSpots() {
    const spots = [];
    for (const n of notes) {
      const rec = cards.get(n.id);
      const card = rec && rec.card;
      if (!card || n.id === big.id || card.style.visibility === "hidden" || card.classList.contains("away")) continue;
      const { left, right, top: from, bottom: to } = shownPart(rec);
      if (to - from > 12 && right > left) for (const y of to - from > 90 && !lookout.slow() ? [(from + to) / 2, from + 6, to - 6] : [(from + to) / 2]) spots.push([(left + right) / 2, y, rec]);
    }
    return spots;
  }
  function* lookAround(quick) {
    if (PDF) return goHome();
    const text = up ? null : textNow(); // (in a pop-up window: above all of it)
    if (!text) return comeUp();
    LAYER.forget();
    const { line, x, top, bottom } = text;
    const look = (own) => ({ ours: host, own: (el) => el.contains(line) || own(el) });
    const stays = (el) => LAYER.laidOver(el, line, /fixed|sticky/);
    // 1. its bars, at the top and the foot
    const found = quick ? barsSeen.filter((el) => el.isConnected) : yield* LAYER.bars(text, look((el) => (stays(el) ? false : null)));
    for (const el of found) if (el.offsetWidth > innerWidth * 0.6) wasBar.add(el);
    for (const el of wasBar) if (!el.isConnected || el.contains(line) || !stays(el)) wasBar.delete(el);
    else if (!found.includes(el)) found.push(el);
    barsSeen = found;
    const barsAre = new Set(found.map(stays));
    const ofBar = (el) => barsAre.has(stays(el));
    // (what Margin has to tell you, and a note that's big, is never under a bar)
    const words = shadow.querySelector(".toast");
    const mine = barsThen || (words && found.some((b) => b.getBoundingClientRect().bottom > words.getBoundingClientRect().top));
    const low = found.length && !mine && !stubborn ? LAYER.under(found, line) : null;
    // 2. what came over the middle of the text, or over a note, when you pressed something. (What opens out of a
    // bar goes with it, if Margin goes under that.)
    const news = (el) => {
      const lies = LAYER.laidOver(el, line);
      return lies && !(ofBar(el) && (low !== null || found.includes(lies))) && cameNow(lies) ? false : null;
    };
    const over = new Set(yield* LAYER.covers([[x, (top + bottom) / 2]], look((el) => (!ofBar(el) && LAYER.laidOver(el, line, /fixed/) ? false : news(el)))));
    let high = -Infinity; // how high up things are that merely lie where a note is
    const spots = noteSpots();
    const hidden = new Set(); // the notes it covers
    const lies = look((el) => {
      const v = over.has(el) ? false : news(el);
      if (v === null && !ofBar(el)) high = Math.max(high, LAYER.layerOf(el).z);
      return v;
    });
    const there = yield* LAYER.covers(spots, lies, ([, , rec], list) => list.length && hidden.add(rec));
    for (const el of there) over.add(el);
    open = over.size > 0;
    // 3. right under all of it
    const under = low !== null && low >= high ? found : [];
    const z = over.size ? LAYER.under([...over], line) : TOP;
    stepAside(z === null ? hidden : new Set());
    goTo(Math.min(z ?? TOP, under.length ? low : TOP), under);
    // 4. and every note must still be there to see and to press
    if (under.length && !over.size)
      for (const [sx, sy, rec] of spots) {
        const hit = document.elementFromPoint(sx, sy);
        // (this may be a few frames later: only where that note still is, or the page scrolled on)
        const b = rec.card && rec.card.style.visibility !== "hidden" && !rec.card.classList.contains("away") && shownPart(rec);
        const still = b && sx > b.left && sx < b.right && sy > b.top + 2 && sy < b.bottom - 2;
        if (still && hit && hit !== host && !ofBar(hit)) {
          stubborn = true;
          return goTo(TOP, []);
        }
        yield;
      }
  }
  // You press something of the page's: what's there now is no news, what comes after is (some of it slides in)
  const known = () => {
    const text = !PDF && notes.length && !lookout.slow() && performance.now() - pressed > 60 && textNow();
    if (!text) return;
    const own = (el) => {
      if (el.contains(text.line)) return true;
      const lies = LAYER.laidOver(el, text.line);
      if (lies) cameNow(lies);
      return null;
    };
    if (LAYER.go(LAYER.covers([[text.x, (text.top + text.bottom) / 2], ...noteSpots()], { ours: host, own }), 8)) pressed = performance.now();
  };
  for (const t of ["pointerdown", "keydown"]) hear(window, t, (e) => e.target !== host && LAYER.opens(e) && known(), { capture: true, passive: true });
  // (with something open, any press may close it)
  for (const t of ["pointerup", "click", "keyup"]) hear(window, t, (e) => e.target !== host && notes.length && (open || LAYER.opens(e)) && lookout.pressed(), { capture: true, passive: true });
  hear(window, "scroll", () => {
    pressed = -1e4; // (what's under a note now was somewhere else on the page)
    if (notes.length) lookout.moved(); // (a header can come in)
  }, { capture: true, passive: true });
  // (most sites put a dialog at the end of the page, and take it away again)
  const bodyWatch = new MutationObserver(() => notes.length && !retired && lookout.again());
  if (document.body) bodyWatch.observe(document.body, { childList: true });
  // how far a note still is from its place while it glides there
  function glideOf(rec) {
    if (!rec.glide) return 0;
    // (worked out, not read from the page: that would make the browser work out the page for every note)
    const { progress } = rec.glide.effect.getComputedTiming();
    if (rec.glide.playState === "running" && progress != null) return rec.glideBy * (1 - progress);
    rec.glide = null;
    return 0;
  }
  const setW = (card, w) => {
    const v = `${Math.round(w)}px`;
    return card.style.width !== v && ((card.style.width = v), hintFor(card), true);
  };
  // the grey words in a note's field: fewer in a narrow note, so they aren't cut off
  function hintFor(card) {
    const slim = (parseFloat(card.style.width) || W) < 270;
    const field = card.querySelector(".field textarea");
    if (field) field.placeholder = slim ? field.dataset.slim : field.dataset.wide;
    card.classList.toggle("slim", slim);
  }
  // Which side of its line a note goes, and how wide it is there. (min, max: the window's edges)
  function place(it, c, min, max) {
    const right = max - c.right;
    const left = c.left - min;
    const beside = right < W_MIN + 20 && left < W_MIN + 20 && !PDF && it.n.kind !== "picture";
    const clear = Math.max(it.right, c.to, beside ? ownWords(it.rec.range, max - scrollX - W_CLEAR - 20) + scrollX : 0);
    const short = max - clear;
    const gap = (room) => (room >= W + 28 ? 28 : 20);
    const [from, to] = [c.from - 7, c.to + 7];
    it.end = to; // (where its line ends)
    if (right >= W_MIN + 20) Object.assign(it, { side: "right", from: to, edge: Math.max(to, c.right), w: Math.min(W, right - gap(right)), x: c.right + gap(right) });
    else if (left >= W_MIN + 20) {
      it.w = Math.min(W, left - gap(left));
      Object.assign(it, { side: "left", from, edge: Math.min(from, c.left), x: c.left - gap(left) - it.w });
    } else if (short >= W_MIN + 20) Object.assign(it, { side: "right", cover: true, from: to, edge: to, w: Math.min(W, short - gap(short)), x: clear + gap(short) });
    else if (it.rec.room && it.rec.room.over) {
      it.w = Math.min(W, max - min);
      Object.assign(it, { side: "right", cover: true, over: true, from: to, edge: to, x: max - it.w });
    } else {
      const { room } = it.rec;
      it.up = !!(room && room.up && it.n.id === anchorId);
      it.w = Math.min(W, max - min);
      Object.assign(it, { side: "under", cover: true, from: to, x: Math.max(min, Math.min((it.up ? it.first : it.last).left + 20, max - it.w)) });
    }
  }
  // How high a note would like to be: its title level with its line. The one you're on also keeps
  // inside the window as it was when you got to it (at the foot of the window it grows upwards).
  // Its suggestions open and close as you go from note to note: the room for them is kept free.
  function wanted(it) {
    const level = it.mid - it.top - HEAD_Y + (it.over ? 18 : 0);
    const room = it.n.id === anchorId || it.over ? it.rec.room : null;
    if (it.side === "under") return it.up ? it.top - it.h - 10 : it.bottom + 10;
    if (!room) return it.top + level;
    // (over a picture that fills the window: below the button that closes it)
    return it.top + Math.max((it.over ? 56 : EDGE) - room.above, Math.min(level, room.below - highOf(it) - 12));
  }
  // how high a note beside its line is, with its suggestions (there or not)
  function highOf(it) {
    const row = it.n.turns.length ? it.rec.more || (it.w < 300 ? 78 : 42) : 0;
    const { top, bottom } = textSeen();
    return Math.min(Math.max(it.h - it.more + row, SHORT), bottom - top - 2 * EDGE - 8);
  }
  // How much of a note's height is its suggestions (or was: they may still be closing). They push
  // what's below it down, never the note itself up.
  function moreOf({ n, rec, card, h, open }) {
    if (n.id !== focusedId) return rec.closing ? Math.max(0, h - open) : 0;
    const more = n.turns.length && card.querySelector(".more"); // (the question box's own buttons are always there)
    if (!more) return n.turns.length ? Math.max(0, h - open) : 0; // (just gone with your next question: the note is still closing over them)
    return Math.max(0, h - open + (rec.more = card.classList.contains("folding") ? 0 : more.offsetHeight));
  }
  // The line to a note you moved or pinned: from whichever side of the text faces it; down (or up)
  // the side of the text when it's below (or above); none when the note lies on its own line.
  function freeWire(it, y1, y2, strong) {
    const xr = it.right + 8;
    const xl = it.left - 8;
    const end = it.x + it.w;
    if (it.x >= xr - 4) return curve(xr, y1, it.x, y2, strong);
    if (end <= xl + 4) return curve(xl, y1, end, y2, strong);
    if (it.y <= it.bottom + 3 && it.y + it.h >= it.top - 3) return "";
    const below = it.y > it.bottom;
    const leftSide = it.x + end < it.left + it.right;
    const gx = leftSide ? xl : xr;
    const y0 = below ? it.bottom + 3 : it.top - 3;
    if (leftSide ? it.x > gx + 4 : end < gx - 4) return elbow(gx, y0, leftSide ? it.x : end, y2, strong, true);
    return elbow(gx, y0, gx, below ? it.y : it.y + it.h, strong, true);
  }
  // The window gets smaller: the browser keeps the field you're in on the screen, but the note may move after that
  let high = innerHeight;
  hear(window, "resize", () => {
    const rec = !PDF && !big.id && focusedId && cards.get(focusedId);
    const { top, bottom } = (rec && rec.card && rec.card.contains(shadow.activeElement) && rec.card.getBoundingClientRect()) || {};
    const there = bottom > 0 && top < high;
    high = innerHeight;
    if (!there) return layoutSoon();
    layout();
    const now = rec.card.getBoundingClientRect();
    if (now.top < 0 || now.bottom > high) rec.card.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, { passive: true });
  // a box on the page that scrolls, or a note that stays on screen: keep up in the same frame
  // …but the arrow of a pinned one can't: its one end scrolls, its other doesn't. Till you stop it's away
  let rushing = 0;
  let [wasX, wasY] = [scrollX, scrollY];
  hear(window, "scroll", (e) => {
    const far = e.target !== document || Math.abs(scrollY - wasY) + Math.abs(scrollX - wasX) > 3;
    [wasX, wasY] = [scrollX, scrollY];
    const { range } = (far && notes.map((n) => n.pin && cards.get(n.id)).find((r) => r && r.range && e.target.contains(r.range.startContainer))) || {}; // (not for a box somewhere else)
    if (!range) return;
    root.classList.add("rush");
    clearTimeout(rushing);
    rushing = setTimeout(() => (root.classList.remove("rush"), layoutSoon()), 130);
  }, { capture: true, passive: true });
  hear(window, "scroll", (e) => notes.length && (follows || e.target !== document) && layoutSoon(), { capture: true, passive: true });
  // the page grew or shrank (a picture loaded, a section opened): keep notes beside their text
  const pageSize = new ResizeObserver(() => notes.length && layoutSoon());
  pageSize.observe(document.documentElement);
  // …and whatever else moves on a page, or a page that redraws itself
  const keepUp = setInterval(() => {
    if (!alive()) return retire();
    moved();
    if (!notes.length) return;
    if (webOn) keepTint();
    paint();
    for (const n of notes) {
      const rec = cards.get(n.id);
      if (!rec) continue;
      rec.home = null;
      if (lineGone(n, rec) && ownPage(n) && (rec.tries || 0) < 5) {
        rec.tries = (rec.tries || 0) + 1; // look for it again, a few times (a page that fills in late)
        anchor(n);
      }
    }
    lookout.idle(open);
    layoutSoon();
  }, 1200);
  const lineGone = (n, { range: r }) => !r || !r.startContainer.isConnected || (r.collapsed && n.kind !== "picture");
  // A line that went may come back (you scroll up again in a feed, or go back to that tab): whenever the
  // page changes it's looked for, for as long as it takes. Never for more than a sliver of the time, as
  // some pages change all day.
  let watching = false;
  let nextLook = 0;
  let rest = 100;
  const comesBack = new MutationObserver(() => {
    nextLook = nextLook || setTimeout(() => {
      nextLook = 0;
      if (retired) return;
      const late = notes.filter((n) => ownPage(n) && cards.has(n.id) && lineGone(n, cards.get(n.id)));
      const t0 = performance.now();
      late.forEach((n) => anchor(n));
      rest = Math.min(10000, Math.max(100, (performance.now() - t0) * 40));
      layoutSoon();
    }, rest);
  });
  function watchFor(lost) {
    if (lost === watching) return;
    if ((watching = lost)) comesBack.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    else comesBack.disconnect();
  }
  // A page that's still filling in: its notes come up as soon as their lines are there, and one from
  // the page before goes in the same frame as its line.
  let lookAgain = 0;
  let fillTimer = 0;
  const filling = new MutationObserver(() => {
    if (notes.length) layoutSoon();
    lookAgain = lookAgain || setTimeout(() => {
      lookAgain = 0;
      const late = notes.filter((n) => ownPage(n) && cards.has(n.id) && lineGone(n, cards.get(n.id)));
      late.forEach((n) => anchor(n));
      if (Date.now() - broughtUp > 1000) bringUp();
      if (notes.length) layoutSoon();
    }, 250);
  });
  function fillsIn() {
    if (retired) return;
    filling.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    clearTimeout(fillTimer);
    fillTimer = setTimeout(() => (filling.disconnect(), bringUp()), 6000);
  }
  // The site went on to another address without loading a page (most big sites do): that one's notes
  // come up. A note from the page before stays for as long as its line is there (an address can
  // change while you read: the next article as you scroll, a photo you open), and goes with it.
  function moved() {
    const [url, at] = [address(), placeNow()];
    if (url === shownFor && at === shownAt) return;
    if (saveTimer) write();
    if (url !== shownFor) filed = null;
    [shownFor, shownAt] = [url, at];
    leftBehind();
    if (notes.length) fillsIn();
    if (webOn && canLoad()) loadNotes();
  }
  if (window.navigation) hear(window.navigation, "currententrychange", moved);
  function leftBehind() {
    for (const n of notes.filter((x) => !ownPage(x))) {
      const there = () => {
        const { range: r, words } = cards.get(n.id) || {};
        return r && r.startContainer.isConnected && r.toString() === words && r.getClientRects().length;
      };
      if (there()) continue;
      if (!n.turns.length || n.quote.length > 24) anchor(n); // (the site may have drawn the same text anew)
      if (!there()) takeOff(n);
    }
  }

  // ---------- highlight → "Ask Margin" ----------
  let pill = null;
  let picked = null; // { range, quote }
  const hidePill = () => {
    if (pill) pill.remove();
    pill = null;
  };
  // Lines of code you selected, as they are, but no further in than they need to be
  function linesIn(s) {
    const lines = s.split(/\r?\n/);
    while (!lines[0].trim()) lines.shift();
    while (!lines[lines.length - 1].trim()) lines.pop();
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
    return lines.map((l) => l.slice(indent).trimEnd()).join("\n");
  }
  function selectionInfo() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0).cloneRange();
    let quote = norm(sel.toString());
    if (!quote || quote.length > 4000) return null; // one symbol is enough to ask about
    const n = range.commonAncestorContainer;
    const el = n.nodeType === 1 ? n : n.parentElement;
    if (!el || el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], margin-page')) return null;
    // a formula in it goes along whole, as its TeX (what you see of it isn't text)
    const [f1, f2] = [formulaOf(range.startContainer), formulaOf(range.endContainer)];
    if (f1) range.setStartBefore(f1);
    if (f2) range.setEndAfter(f2);
    if (f1 || f2 || el.querySelector(FORMULA)) quote = read(range) || quote;
    else if (isCode(el) && !sentencesIn(range, el)) quote = asCode(linesIn(sel.toString()).slice(0, 1400));
    return { range, quote };
  }
  function showPill(info) {
    hidePill();
    stand(info.range.startContainer);
    picked = info;
    const rects = info.range.getClientRects();
    const firstR = rects[0] || info.range.getBoundingClientRect();
    const last = rects[rects.length - 1] || firstR;
    pill = document.createElement("div");
    pill.className = "pill";
    pill.innerHTML = `<button class="ask" title="Ask Margin about what you highlighted">${ICON.pen}Ask Margin</button>${PDF ? "" : `<button class="no" title="Don't offer this on ${esc(location.hostname)}" aria-label="Not on this site">${ICON.small}</button>`}`;
    root.append(pill);
    // just right of where your mouse let go, on that line (whichever way you dragged); if that
    // would cover the words, just above that line, then just below it
    const vw = document.documentElement.clientWidth;
    const w = pill.offsetWidth || 140;
    const h = pill.offsetHeight || 30;
    const rs = [...rects].filter((q) => q.width > 0 && q.height > 0);
    const pt = info.pt || { x: last.right, y: last.top + last.height / 2 };
    const line = (rs.length ? rs : [last]).reduce((b, q) => {
      const d = pt.y < q.top ? q.top - pt.y : pt.y > q.bottom ? pt.y - q.bottom : 0;
      return d < b.d ? { q, d } : b;
    }, { q: last, d: Infinity }).q;
    const covers = (a) => rs.some((q) => a.left < q.right && a.left + w > q.left && a.top < q.bottom && a.top + h > q.top);
    const nx = Math.max(8, Math.min(pt.x + 4, vw - w - 8));
    const tries = [
      { left: pt.x + 12 + w <= vw - 8 ? pt.x + 12 : Math.max(8, pt.x - 12 - w), top: line.top + line.height / 2 - h / 2 },
      { left: nx, top: line.top - h - 6 },
      { left: nx, top: line.bottom + 6 },
    ];
    const seen = textSeen();
    const at = tries.find((a) => a.top >= seen.top + 4 && a.top + h <= seen.bottom - 4 && !covers(a)) || tries[0];
    pill.style.left = `${Math.round(scrollX + at.left)}px`;
    pill.style.top = `${Math.round(scrollY + at.top)}px`;
    pill.style.transformOrigin = "left center";
    // pressing it mustn't clear your highlight
    pill.addEventListener("mousedown", (e) => e.preventDefault());
    pill.querySelector(".ask").onclick = () => {
      hidePill();
      compose(picked);
    };
    if (pill.querySelector(".no")) pill.querySelector(".no").onclick = notHere;
  }
  function notHere() {
    hidePill();
    if (PRIVATE) offHere = offNow = true;
    else chrome.storage.local
      .get("pageOff")
      .then(({ pageOff }) => chrome.storage.local.set({ pageOff: { ...(pageOff || {}), [location.hostname]: true } }))
      .catch(() => {});
    toast(`Margin won't offer here. Right-click → Ask Margin still works.`, 4500);
  }
  hear(document,
    "mouseup",
    (e) => {
      if (e.button !== 0 || e.composedPath().includes(host)) return;
      const el = e.composedPath()[0];
      const pressed = e.detail > 1 && pressable(e); // a button pressed twice, not a word you picked
      setTimeout(() => {
        if (!webOn || !auto || offHere || sensitive()) return;
        const info = selectionInfo();
        if (info && !pressed) showPill({ ...info, pt: { x: e.clientX, y: e.clientY } });
        else hidePill();
      }, 10);
    },
    true
  );
  // An empty question box, gone again: you clicked elsewhere, or went on reading.
  const closeEmpty = () => {
    for (const n of [...notes]) if (!n.turns.length && !((cards.get(n.id) || {}).card?.querySelector(".field textarea") || {}).value) remove(n);
  };
  hear(document,
    "mousedown",
    (e) => {
      if (e.composedPath().includes(host)) return;
      hidePill();
      noAsk();
      if (!notes.length) return;
      closeEmpty();
      left = leave();
    },
    true
  );
  hear(document, "keydown", (e) => e.key === "Escape" && !composing(e) && (hidePill(), hideAsk(), closeEmpty(), leave()), true);
  // Double-click a line, as in the chats: the question box opens beside it at once. Heard last, on
  // the window: a page that uses the double-click itself keeps it.
  let clicked = 0; // a click on a noted line, waiting to see whether it's a double-click
  let left = null; // the note that pressing the mouse just closed (a click on its line leaves it closed)
  hear(window, "dblclick", (e) => {
    clearTimeout(clicked);
    if (e.defaultPrevented || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!webOn || !auto || offHere || e.composedPath().includes(host) || sensitive()) return;
    const el = e.composedPath()[0];
    // (a picture wins: double-clicking a chart can select a label's word on the way. One of a formula is part of its line)
    const pic = PDF || formulaOf(el) ? null : pictureAt(e);
    const info = pic ? null : lineAt(e);
    const sheet = PDF && el instanceof Element && el.closest(".page") && !el.closest(NOT_A_LINE) && figureFor(e, info);
    if (sheet) return composePicture(sheet);
    if (pic) {
      getSelection().removeAllRanges();
      return pic.tagName === "IMG" && forReading(pic) ? composePicture(pic) : offerAsk(pic);
    }
    const near = info || (PDF && el instanceof Element && el.closest(".page") && !el.closest(NOT_A_LINE) && lineNear(e));
    if (!near) return;
    hidePill();
    compose(near);
  });
  // …between two lines: the nearer one
  function lineNear(e) {
    const to = PDF.nearWords(e.clientX, e.clientY);
    const c = to && document.caretPositionFromPoint?.(to.x, to.y);
    const old = !c && to && document.caretRangeFromPoint?.(to.x, to.y);
    const [n, i] = c ? [c.offsetNode, c.offset] : old ? [old.startContainer, old.startOffset] : [];
    if (!n || n.nodeType !== 3) return null;
    getSelection().collapse(n, i);
    return lineAt({ composedPath: () => [n.parentElement], target: n.parentElement, clientX: to.x, clientY: to.y });
  }
  // In a PDF, double-clicked beside the words: the graph, table or picture there, else the whole page. (A number
  // on a graph's axis: you mean the graph.)
  function figureFor(e, info) {
    const on = PDF.figureAt(e.clientX, e.clientY);
    if (info) return on && on.fig.kind !== "table" && !/\p{L}/u.test(info.quote) ? on : null;
    return on || PDF.sheetAt(e.clientX, e.clientY);
  }
  // Click a line you've asked about: its note opens, right beside it.
  hear(window, "click", (e) => {
    clearTimeout(clicked);
    if (!webOn || !notes.length || e.defaultPrevented || e.button !== 0 || e.detail !== 1 || e.composedPath().includes(host)) return;
    const el = e.composedPath()[0];
    if (!(el instanceof Element) || pressable(e) || !getSelection().isCollapsed) return;
    const on = notes.findLast((n) => n.turns.length && !n.kind && ((cards.get(n.id) || {}).range?.getClientRects().length || 0) && onText(cards.get(n.id).range, e)) || (PDF && notes.findLast((n) => n.turns.length && n.kind === "picture" && pictureEl(n) && pictureEl(n) === PDF.figureAt(e.clientX, e.clientY)));
    if (on && on.id !== left) clicked = setTimeout(() => notes.includes(on) && openNote(on), 280);
  });
  function openNote(note) {
    if (note.folded) {
      note.folded = false;
      render(note);
      save();
    }
    focusOn(note, true);
  }
  // Your notes page opened a note of this page ("Show in page"): once its line is there it comes
  // into view, and the note opens beside it, as in the chats. (Not if you've started reading.)
  async function jumpIfAsked() {
    const { jumpOnOpen: j } = await chrome.storage.local.get("jumpOnOpen").catch(() => ({}));
    if (!j || j.key !== `margin-web:${shownFor}` || Date.now() - j.at > 120000 || !(filed || new Map()).has(j.id)) return;
    chrome.storage.local.remove("jumpOnOpen").catch(() => {});
    let yours = false;
    for (const t of ["wheel", "touchmove", "keydown", "pointerdown"]) for (const at of [window, shadow]) hear(at, t, () => (yours = true), { capture: true, passive: true, once: true });
    const t0 = Date.now();
    const go = () => {
      const note = notes.find((n) => n.id === j.id);
      const rec = note && cards.get(note.id);
      const there = note && !lineGone(note, rec);
      if (there && !yours) globalThis.MarginLayer.openUp(rec.range.startContainer.parentElement);
      const line = there && rec.range.getClientRects()[0];
      const gone = !line || shutAway(rec.range, line);
      if (yours || retired) return;
      if (gone && Date.now() - t0 < (there && !PDF ? 1500 : 6000)) return void setTimeout(go, 200);
      if (!note) return;
      if (!gone) {
        const { top, bottom } = boxAt(rec.range) || rec.range.getBoundingClientRect();
        const { startContainer: c, startOffset: i } = rec.range;
        if (top < 90 || bottom > innerHeight - 160) {
          (c.nodeType === 1 ? c.childNodes[i] || c : c.parentElement).scrollIntoView?.({ block: "center", behavior: "instant" }); // (also in a box that scrolls)
          scrollBy({ top: (boxAt(rec.range) || rec.range.getBoundingClientRect()).top - innerHeight * 0.3, behavior: "instant" });
        }
      }
      if (gone && there) {
        rec.told = true; // (in a closed part: you see the note all the same)
        rec.was = rec.lost = null;
        toast("Its line is in a closed part of the page.", 5000);
      }
      openNote(note);
      if (gone && rec.card) rec.card.scrollIntoView({ block: "nearest" });
    };
    go();
  }
  hear(document, "selectionchange", () => pill && !selectionInfo() && hidePill());

  // Opens a note's question box beside what you highlighted.
  const beforeOf = (range) => {
    try {
      const r = document.createRange();
      r.setStart(blockOf(range.startContainer), 0);
      r.setEnd(range.startContainer, range.startOffset);
      return norm(r.toString()).slice(-40);
    } catch {
      return "";
    }
  };
  // A PDF's words, as you read them: one broken over two lines is whole again, and an accent that
  // comes as a sign of its own is back on its letter ("Schr¨odinger").
  const ACCENT = { "¨": "\u0308", "´": "\u0301", "ˆ": "\u0302", "˜": "\u0303", "¯": "\u0304", "˘": "\u0306", "˚": "\u030a", "ˇ": "\u030c" };
  const asPrinted = (q) => (PDF ? String(q).replace(/(\p{Ll})- (?=\p{Ll})/gu, "$1").replace(/([¨´ˆ˜¯˘˚ˇ]) ?(\p{L})/gu, (_, a, l) => ((l === "ı" ? "i" : l) + ACCENT[a]).normalize("NFC")) : q);
  const asInPdf = (note) => note.raw || note.quote; // (…and as the PDF has it, to find its place)
  const sameSpot = (a, b) => {
    try {
      return !!a && a.compareBoundaryPoints(Range.START_TO_END, b) > 0 && a.compareBoundaryPoints(Range.END_TO_START, b) < 0;
    } catch {
      return false;
    }
  };
  function backTo(note) {
    getSelection().removeAllRanges();
    focusOn(note, true);
    layout();
    const ta = cards.get(note.id).card?.querySelector(".field textarea");
    if (!ta) return;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  function compose(info) {
    if (!info) return;
    moved();
    paint(blockOf(info.range.startContainer));
    const note = {
      id: uid(),
      quote: asPrinted(info.quote).slice(0, 1500),
      ...(asPrinted(info.quote) !== info.quote ? { raw: info.quote.slice(0, 1500) } : {}),
      before: beforeOf(info.range),
      context: surrounding(info.range, info.quote),
      where: PDF ? "" : headingsAbove(info.range.startContainer),
      ...(PDF ? { page: PDF.pageOf(info.range.startContainer) } : {}),
      pageTitle: pageTitle(),
      url: shownFor,
      at: shownAt,
      turns: [],
      createdAt: Date.now(),
    };
    closeEmpty(); // (one you've typed in stays: your words are never thrown away)
    const yours = notes.find((n) => !n.turns.length && n.quote === note.quote && sameSpot((cards.get(n.id) || {}).range, info.range));
    if (yours) return backTo(yours); // (the same line again: it's the question you were writing)
    notes.push(note);
    stand(info.range.startContainer);
    anchor(note, info.range);
    Object.assign(cards.get(note.id), { word: info.word || null, picked: info.picked || "", look: PDF ? PDF.look(info.range) : null });
    getSelection().removeAllRanges();
    render(note);
    focusOn(note, true);
    pickUp(note);
    layout(); // (in place from its first frame)
    getReady(false);
    if (PDF) setTimeout(() => !note.turns.length && notes.includes(note) && linePicture(note), 400); // (once the box is there: it's work)
    // a formula on a page that's still being drawn: its picture comes as soon as it's there
    const again = (tries) => {
      const rec = cards.get(note.id);
      if (!rec || rec.look !== false || note.turns.length || !tries) return;
      rec.look = PDF.look(info.range);
      if (rec.look) render(note);
      else setTimeout(again, 120, tries - 1);
    };
    if ((cards.get(note.id) || {}).look === false) setTimeout(again, 120, 60);
  }
  const rangeOf = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r;
  };
  // The page's headline, for the summary to sit beside (null: the summary goes top right).
  function headline() {
    const k = pageKind();
    if (k && k.head) return rangeOf(k.head);
    const h = [...document.querySelectorAll("h1, article h2, main h2")].find((e) => e.getClientRects().length && norm(e.innerText));
    if (!h) return null;
    const r = document.createRange();
    r.selectNodeContents(h);
    return r;
  }
  // "Summarise this page": one note, pinned beside the headline. Asked again? It just opens.
  function summarise() {
    readSettings().then(() => {
      paint();
      moved();
      const had = notes.find((n) => n.kind === "summary" && ownPage(n));
      if (had) {
        had.folded = false;
        render(had);
        focusOn(had, true);
        const rec = cards.get(had.id);
        if (rec && rec.card) rec.card.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      const note = {
        id: uid(),
        kind: "summary",
        title: `Summary of this ${(pageKind() || { word: "page" }).word}`,
        what: (pageKind() || { word: "page" }).word,
        quote: "",
        context: pageText(),
        pageTitle: pageTitle(),
        url: shownFor,
        at: shownAt,
        turns: [],
        createdAt: Date.now(),
      };
      hideChip();
      notes.push(note);
      anchor(note);
      run(note, "Summarise this page.");
      focusOn(note, true);
      layout();
      const rec = cards.get(note.id);
      if (rec && rec.card) requestAnimationFrame(() => rec.card.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    });
  }
  // Right-click → Ask Margin: use the highlight if it's still there, else find that text.
  function openFromMenu(text) {
    readSettings();
    const info = selectionInfo();
    if (info) return compose(info);
    const r = rangeFor(text);
    if (r) compose({ range: r, quote: norm(text) });
  }

  // ---------- pictures: "Ask" in the corner of the one you point at (or right-click → Ask Margin about this picture) ----------
  // The picture itself goes to the assistant only when you ask about it, never from a sign-in,
  // bank or payment page. Its pixels are kept in memory for the question; the note saves a
  // small thumbnail and the picture's address (without "?…") to find it again.
  const PIC_MIN = 80; // smaller is an icon, an avatar or a logo
  const MAX_SIDE = 1568; // what an assistant looks at; bigger pictures are scaled down
  const MAX_BYTES = 5 * 1024 * 1024;
  const picData = new Map(); // note id -> Promise<{ data, type, name, w, h, thumb } | null>
  const thumbs = new Map(); // note id -> ImageBitmap (or the promise of one)
  const liveEls = new Map(); // note id -> the picture on the page
  const srcs = new Map(); // note id -> the picture's full address, for one found only by it
  const abs = (u) => {
    try {
      return new URL(u, document.baseURI).href;
    } catch {
      return "";
    }
  };
  // a picture's address without "?…" or "#…" (how its note finds it again after a reload)
  const picKey = (u) => {
    try {
      const x = new URL(u, document.baseURI);
      return /^https?:$/.test(x.protocol) ? x.origin + x.pathname : "";
    } catch {
      return "";
    }
  };
  const fileOf = (u) => {
    const k = picKey(u);
    try {
      return k ? decodeURIComponent(k.split("/").pop() || "").slice(0, 120) : "";
    } catch {
      return k.split("/").pop().slice(0, 120);
    }
  };
  const outerSvg = (el) => {
    while (el.ownerSVGElement) el = el.ownerSVGElement;
    return el;
  };
  const bgUrl = (el) => {
    const m = el && el.nodeType === 1 && getComputedStyle(el).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/);
    return m && !/^data:image\/svg/i.test(m[1]) ? abs(m[1]) : "";
  };
  function asPicture(el) {
    if (!el || el.nodeType !== 1 || el === host) return null;
    if (el instanceof SVGElement) return outerSvg(el);
    if (el.tagName === "IMG" || el.tagName === "CANVAS") return el;
    if (el.tagName === "PICTURE") return el.querySelector("img");
    return null;
  }
  const NOT_A_PICTURE = /avatar|logo|icon|emoji|sprite|badge|profile[-_]?pic/i;
  function bigEnough(el, min = PIC_MIN) {
    const r = el.getBoundingClientRect();
    if (r.width < min || r.height < Math.min(min, 48) || r.width * r.height < min * min) return false;
    // a small avatar or logo isn't what you mean
    const said = `${el.getAttribute("alt") || ""} ${el.getAttribute("class") || ""} ${el.id || ""} ${el.tagName === "IMG" ? el.currentSrc || el.src : ""}`;
    return !(Math.max(r.width, r.height) < 160 && NOT_A_PICTURE.test(said));
  }
  // The picture under the mouse: the one you double-clicked, or the one beneath a see-through
  // layer laid over it (sites often put a link or a zoom layer on top). Never a word you picked.
  function pictureAt(e, min) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    if (path.includes(host)) return null;
    let el = asPicture(path[0]);
    if (!el) {
      if (norm(getSelection().toString())) return null;
      const under = document.elementsFromPoint(e.clientX, e.clientY).filter((x) => x !== host).slice(0, 6);
      for (const x of under) if ((el = asPicture(x))) break;
      // a big picture drawn as a background (a hero image)
      if (!el) el = under.slice(0, 4).find((x) => x !== document.body && x !== document.documentElement && bgUrl(x)) || null;
    }
    if (!el || el.closest('[contenteditable=""], [contenteditable="true"], input, textarea, select, margin-page') || !bigEnough(el, min)) return null;
    return el;
  }
  // The address a picture shows (or, a lazy one not loaded yet, the one it's waiting to load).
  function bestSrc(img) {
    const cur = img.currentSrc || img.src || "";
    if (cur && img.naturalWidth >= 40) return cur;
    const set = img.getAttribute("data-srcset") || img.getAttribute("srcset") || (img.parentElement && img.parentElement.tagName === "PICTURE" && (img.parentElement.querySelector("source[srcset], source[data-srcset]") || { getAttribute: () => "" }).getAttribute("srcset")) || "";
    const big = srcsetOf(set).sort((a, b) => b.n - a.n)[0];
    return abs(img.getAttribute("data-src") || img.getAttribute("data-lazy-src") || img.getAttribute("data-original") || (big && big.url) || cur);
  }
  const srcsetOf = (s) =>
    String(s || "")
      .split(/,\s+/)
      .map((x) => x.trim().split(/\s+/))
      .filter((p) => p[0])
      .map((p) => ({ url: p[0], n: parseFloat(p[1]) || 1 }));
  const keysOf = (img) => [img.currentSrc, img.src, bestSrc(img), ...srcsetOf(img.getAttribute("srcset")).map((c) => c.url)].map(picKey).filter(Boolean);
  function captionOf(el) {
    const fig = el.closest("figure");
    const fc = fig && fig.querySelector("figcaption");
    if (fc) return trimTo(norm(fc.innerText), 300);
    const by = el.getAttribute("aria-describedby");
    const d = by && document.getElementById(by.split(/\s+/)[0]);
    if (d) return trimTo(norm(d.innerText), 300);
    // a caption or credit line right after it
    for (let a = el, i = 0; a && i < 3; a = a.parentElement, i++) {
      const n = a.nextElementSibling;
      if (n && /caption|credit/i.test(`${n.getAttribute("class") || ""} ${n.tagName}`) && norm(n.innerText).length < 300) return norm(n.innerText);
    }
    return "";
  }
  const altOf = (el) => trimTo(norm(el.getAttribute("alt") || el.getAttribute("aria-label") || (el instanceof SVGElement && (el.querySelector("title") || {}).textContent) || el.getAttribute("title") || ""), 300);
  const drawings = (kind) => [...document.querySelectorAll(kind)].filter((x) => !(x instanceof SVGElement && x.ownerSVGElement) && bigEnough(x));
  // In a PDF: a graph, a table, a picture, or a whole page (in the viewer each has a box over it: src/pdf.js)
  function describeFigure({ fig: f }) {
    const [w, h] = [(f.right - f.left) * f.s.w, (f.bottom - f.top) * f.s.h];
    const numbers = (f.words.match(/(?<!\S)[-−–]?\d[\d.,]*%?(?!\S)/g) || []).length;
    const is = f.kind === "table" ? "table" : f.kind === "page" ? (w > h ? "slide" : "page") : f.kind === "drawing" && numbers > 3 ? "graph" : "picture";
    const box = [f.left, f.top, f.right, f.bottom].map((v) => Math.round(v * 1e4) / 1e4);
    return { kind: "pdf", is, page: f.s.n, box, shot: PDF.shotOf({ fig: f }), alt: "", caption: f.caption, words: f.kind === "page" ? "" : f.words.slice(0, 1200), w: Math.round((w * 4) / 3), h: Math.round((h * 4) / 3) };
  }
  function describe(el) {
    if (el.fig) return describeFigure(el);
    const kind = el.tagName === "IMG" ? "img" : el.tagName === "CANVAS" ? "canvas" : el instanceof SVGElement ? "svg" : "bg";
    const src = kind === "img" ? bestSrc(el) : kind === "bg" ? bgUrl(el) : "";
    const r = el.getBoundingClientRect();
    const p = { kind, key: picKey(src), file: fileOf(src), alt: altOf(el), caption: captionOf(el), w: Math.round(r.width), h: Math.round(r.height) };
    if (kind === "svg") p.words = trimTo(norm(el.textContent), 600); // a chart's labels and numbers
    if (kind === "svg" || kind === "canvas") p.idx = drawings(kind).indexOf(el);
    return p;
  }
  const chartLike = (p) => !!p && (p.is ? p.is === "graph" : p.kind === "svg" || p.kind === "canvas" || /chart|graph|plot|diagram|figure|infographic|table|screenshot|trend|percent|%/i.test(`${p.alt} ${p.caption} ${p.file}`));
  // The picture on the page again (after a reload): by its address, else its file name, else
  // its description; a drawing by its description or its place among the page's drawings.
  function findPicture(p) {
    if (!p) return null;
    if (p.kind === "pdf") return PDF ? PDF.figureOf(p) : null;
    if (p.kind === "svg" || p.kind === "canvas") {
      const all = drawings(p.kind);
      return (p.alt && all.find((x) => altOf(x) === p.alt)) || all[p.idx] || null;
    }
    if (p.kind === "bg") return p.key ? [...document.querySelectorAll("body *")].slice(0, 4000).find((x) => picKey(bgUrl(x)) === p.key) || null : null;
    const imgs = [...document.images];
    return (p.key && imgs.find((i) => keysOf(i).includes(p.key))) || (p.file && imgs.find((i) => keysOf(i).some((k) => k.endsWith(`/${p.file}`)))) || (p.alt && imgs.find((i) => altOf(i) === p.alt && bigEnough(i))) || null;
  }
  function pictureEl(note) {
    const had = liveEls.get(note.id);
    if (had && had.isConnected) return had;
    if (PDF && !ownPage(note)) return null; // (another PDF is open here now)
    const el = findPicture(note.pic);
    if (el) liveEls.set(note.id, el);
    return el;
  }
  function pictureRange(note) {
    const el = pictureEl(note);
    if (!el || !el.parentNode) return null;
    const r = document.createRange();
    r.selectNode(el);
    return r;
  }
  // The text just around a picture: the paragraphs before and after it, and its caption.
  function aroundPicture(el) {
    if (el.fig) return "";
    let b = el.closest("figure") || el;
    while (b.parentElement && b.parentElement !== document.body && norm(b.parentElement.innerText).length < 40) b = b.parentElement;
    const prev = b.previousElementSibling && trimTo(norm(b.previousElementSibling.innerText).slice(-700), 700);
    const next = b.nextElementSibling && norm(b.nextElementSibling.innerText).slice(0, 700);
    return [prev, (prev || next) && "[the picture is here]", next].filter(Boolean).join("\n\n");
  }

  // ---- the page's text with its pictures in it ----
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const labelOf = (el) => {
    const alt = altOf(el).slice(0, 200);
    const cap = captionOf(el).slice(0, 200);
    const said = [alt, cap && cap !== alt ? cap : ""].filter(Boolean).join(" — ");
    return `[Picture${said ? `: ${said}` : ""}]`;
  };
  // The page's text, with what it leaves out put in where it sits: pictures, on a line of their own,
  // and formulas, once each, as $TeX$ (the text says them in bits, "E=mc2E = mc^2", or not at all
  // when they're pictures, as on Wikipedia). Letter by letter the text goes as the page does: so
  // many letters before it there, so many here.
  function withMore(within, text, mark) {
    const formulas = within.querySelector(FORMULA) ? [...within.querySelectorAll(FORMULA)].filter((f) => !(f.parentElement && f.parentElement.closest(FORMULA)) && f.getClientRects().length && texOf(f)).slice(0, 1500) : [];
    const pics = [...within.querySelectorAll("img, svg, canvas")].filter((x) => !(x instanceof SVGElement && x.ownerSVGElement) && x.getClientRects().length && bigEnough(x) && !formulaOf(x)).slice(0, 40);
    if (mark && !pics.includes(mark)) pics.push(mark);
    if (!formulas.length && !pics.length) return text;
    // the page's letters, and how many come before each of them (and end with it)
    const wanted = new Set([...formulas, ...pics]);
    const spots = [];
    const plain = (t) => t.replace(/\s+/g, "").normalize("NFKD").toLowerCase().replace(/ς/g, "σ").replace(/ß/g, "ss"); // (a browser says a typeset S as 𝑆)
    let page = "";
    let gap = ""; // the space just before
    let open = null; // the one just before, until the words after it
    const starts = new Map();
    const walk = (n) => {
      if (n.nodeType === 3) {
        if (getComputedStyle(n.parentElement).visibility !== "visible") return;
        page += plain(n.data);
        if (!n.data) return;
        gap = /\s$/.test(n.data) ? " " : "";
        if (open) open = void Object.assign(open, { then: /^\s/.test(n.data) ? " " : "", next: n });
      } else if (n.nodeType === 1 && !n.matches(`${UNREAD}, svg title, svg desc, iframe, textarea`) && getComputedStyle(n).display !== "none" && !(n.localName !== "summary" && n.parentElement.matches("details:not([open])"))) {
        if (n.localName === "br") gap = "\n";
        starts.set(n, page.length);
        const spot = wanted.has(n) && { el: n, from: page.length, gap };
        if (spot) spots.push(spot);
        if (!n.matches("video, audio, canvas")) for (const c of n.childNodes) walk(c); // (their text is for browsers that can't show them)
        if (spot) (spot.to = page.length), (gap = ""), (open = spot);
      }
    };
    walk(within);
    if (mark && !spots.some((s) => s.el === mark)) spots.push({ el: mark, from: -1 }); // (it's out of sight now: at the end)
    let here = "";
    const at = []; // where each letter is in the text, and where it ends
    const ends = [];
    let i = 0;
    for (const c of text) {
      const p = plain(c);
      for (let k = 0; k < p.length; k++) at.push(i), ends.push(i + c.length);
      here += p;
      i += c.length;
    }
    // (a few letters may be in only one of the two: then it goes on from the same words)
    let off = 0;
    let last = 0;
    const find = (n) => {
      if (n < 0) return n;
      for (const len of [24, 12, 6]) {
        const words = page.slice(Math.max(0, n - len), n);
        if (here.startsWith(words, n + off - words.length)) return (last = n + off);
        const i = words.length < 6 ? -1 : here.indexOf(words, Math.max(0, last - words.length));
        if (i < 0 || i > n + off + 400) continue;
        off = i + words.length - n;
        return (last = n + off);
      }
      return -1;
    };
    const lineEnd = (i) => (i = text.indexOf("\n", i)) < 0 ? text.length : i;
    const edits = [];
    for (const { el, ...s } of spots) {
      const n = find(s.from);
      const after = n > 0 ? ends[n - 1] : 0;
      if (!pics.includes(el)) {
        if (n < 0) continue;
        const tex = `$${texOf(el)}$`;
        const b = blockAt(el);
        const goesOn = b !== el && starts.get(b) < s.from; // (in a line, after its first words)
        if (s.to > s.from) {
          if (!here.startsWith(page.slice(s.from, s.to), n)) continue;
          // (its sentence goes on in the same line, whatever line breaks the formula's bits had)
          const end = ends[n + s.to - s.from - 1];
          const more = b !== el && s.next && blockAt(s.next) === b && /^\s*\n/.test(text.slice(end)) && s.next.previousElementSibling?.localName !== "br";
          edits.push([goesOn ? after : at[n], more ? end + /^\s*/.exec(text.slice(end))[0].length : end, `${goesOn ? s.gap : ""}${tex}${more ? s.then : ""}`]);
        } else if (goesOn) edits.push([after, 0, `${s.gap}${tex}`]);
        else if (b === el || !/\S/.test(b.innerText)) edits.push([after && lineEnd(after), 0, after ? `\n${tex}` : `${tex}\n`]);
        else edits.push([n < at.length ? at[n] : text.length, 0, `${tex} `]);
      } else if (n >= 0 || el === mark) {
        const tag = el === mark ? `⟦${labelOf(el)}⟧` : labelOf(el);
        const to = n < 0 ? text.length : after && lineEnd(after); // (after the line before it)
        edits.push([to, 0, to ? `\n${tag}` : `${tag}\n`]);
      }
    }
    let out = "";
    let from = 0;
    for (const [a, b, s] of edits.sort((x, y) => x[0] - y[0])) {
      if (b && b <= from) continue;
      out += text.slice(from, Math.max(from, a));
      out += /\s$/.test(out) ? s.replace(/^ /, "") : s;
      from = Math.max(from, a, b);
    }
    return out + text.slice(from);
  }

  // ---- the picture's pixels ----
  // Drawn from the page when the page allows it (instant, and it works for pictures that are
  // still loading elsewhere), else fetched by Margin's background part (a picture from another
  // site), at most 1568 px on its long side and 5 MB. null: it can't be had.
  function pictureData(note) {
    if (!picData.has(note.id)) picData.set(note.id, capture(pictureEl(note), srcs.get(note.id), note.pic || {}).catch(() => null));
    return picData.get(note.id);
  }
  async function capture(el, src, p) {
    let got = el ? await drawn(el).catch(() => null) : null;
    if (!got) {
      const url = el ? (el.tagName === "IMG" ? bestSrc(el) : el instanceof SVGElement || el.tagName === "CANVAS" ? "" : bgUrl(el)) : src;
      if (/^https?:/i.test(url || "")) got = await chrome.runtime.sendMessage({ type: "page-picture", src: url }).then((r) => (r && r.data ? r : null), () => null);
    }
    if (got) got.name = `${String(p.file || "picture").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[^\w .-]+/g, "").slice(0, 60) || "picture"}.${got.type === "image/jpeg" ? "jpg" : got.type.split("/")[1]}`;
    return got;
  }
  async function drawn(el) {
    // (a photo or a scan would be megabytes as a PNG)
    if (el.fig) {
      const { all, one } = await PDF.drawFigure(el);
      const got = await encode(all, all.width, all.height, "image/png", true, 1e6);
      return got && { ...got, thumb: smallCopy(one) };
    }
    if (el instanceof SVGElement) {
      const img = await svgImage(el);
      const r = el.getBoundingClientRect();
      return img && encode(img, r.width * 2, r.height * 2, "image/png", true); // twice its size: sharp lines and labels
    }
    if (el.tagName === "CANVAS") return encode(el, el.width, el.height, "image/png", true);
    if (el.tagName !== "IMG" || !el.complete || el.naturalWidth < 40) return null;
    if (el.decode) await el.decode().catch(() => {});
    const src = el.currentSrc || el.src;
    // photos as JPEG; drawings, charts and screenshots stay sharp as PNG
    const sharp = /\.(png|gif|webp|svg)([?#]|$)|^data:image\/(png|gif|webp|svg)/i.test(src);
    const svgFile = /\.svg([?#]|$)|^data:image\/svg/i.test(src);
    const r = el.getBoundingClientRect();
    return encode(el, svgFile ? r.width * 2 : el.naturalWidth, svgFile ? r.height * 2 : el.naturalHeight, sharp ? "image/png" : "image/jpeg", svgFile);
  }
  // (throws on a picture from another site that the page may show but not read: then the background fetches it)
  async function encode(source, w, h, type, white, most = MAX_BYTES) {
    if (!w || !h) return null;
    let k = Math.min(1, MAX_SIDE / Math.max(w, h));
    for (let i = 0; i < 5; i++) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const g = c.getContext("2d");
      if (white || type === "image/jpeg") {
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
      }
      g.imageSmoothingQuality = "high";
      g.drawImage(source, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, type, 0.9)); // (beside the page, which goes on meanwhile)
      if (blob && blob.size <= (type === "image/png" ? most : MAX_BYTES)) return { data: await dataUrl(blob), type, w: c.width, h: c.height, thumb: smallCopy(c) };
      if (type === "image/png") type = "image/jpeg";
      else k *= 0.75;
    }
    return null;
  }
  const dataUrl = (blob) =>
    new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => no(r.error);
      r.readAsDataURL(blob);
    });
  // the note's thumbnail, kept with it: small (it syncs with your notes)
  function smallCopy(c) {
    const k = Math.min(1, 220 / Math.max(c.width, c.height));
    const t = document.createElement("canvas");
    t.width = Math.max(1, Math.round(c.width * k));
    t.height = Math.max(1, Math.round(c.height * k));
    const g = t.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, t.width, t.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(c, 0, 0, t.width, t.height);
    return t.toDataURL("image/jpeg", 0.72);
  }
  // A drawing (a chart made of SVG) as a picture. Charts are often coloured by the page's own
  // style sheet, which a copy on its own doesn't have, so the styles go along with each part.
  const SVG_STYLE = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "visibility", "display", "color", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing"];
  async function svgImage(svg) {
    const clone = svg.cloneNode(true);
    const from = [svg, ...svg.querySelectorAll("*")];
    const to = [clone, ...clone.querySelectorAll("*")];
    for (let i = 0; i < Math.min(from.length, to.length, 5000); i++) {
      const cs = getComputedStyle(from[i]);
      to[i].setAttribute("style", SVG_STYLE.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";"));
    }
    const r = svg.getBoundingClientRect();
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(r.width));
    clone.setAttribute("height", String(r.height));
    const xml = new XMLSerializer().serializeToString(clone);
    const blobUrl = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
    try {
      for (const url of [`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`, blobUrl]) {
        const img = new Image();
        const ok = await new Promise((res) => {
          img.onload = () => res(true);
          img.onerror = () => res(false);
          setTimeout(() => res(false), 3000);
          img.src = url;
        });
        if (ok) return img;
      }
      return null;
    } finally {
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    }
  }
  const blobOf = (dataUrl) => {
    const [head, b64] = String(dataUrl).split(",");
    const bin = atob(b64 || "");
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: (head.match(/data:([^;,]+)/) || [])[1] || "image/png" });
  };

  // ---- the thumbnail at the top of a picture's note ----
  // Drawn on a canvas from the picture itself (so the page's security rules can't block it),
  // else from Margin's copy, else from the small copy saved with the note.
  const THUMB_W = 292;
  const THUMB_H = 176;
  const thumbSize = (w, h) => {
    const k = Math.min(THUMB_W / w, THUMB_H / h, 2);
    return { cw: Math.max(24, Math.round(w * k)), ch: Math.max(24, Math.round(h * k)) };
  };
  function pictureTop(note) {
    const p = note.pic || {};
    const { cw, ch } = thumbSize(p.w || 4, p.h || 3);
    const cap = p.caption || p.alt;
    return `<div class="pic"><canvas role="img" aria-label="${esc(p.alt || "The picture")}" style="width:${cw}px;aspect-ratio:${cw}/${ch}"></canvas></div>${cap ? `<div class="pic-cap">${esc(cap)}</div>` : ""}`;
  }
  function thumbBitmap(note) {
    if (thumbs.has(note.id)) return Promise.resolve(thumbs.get(note.id));
    const dpr = Math.min(3, devicePixelRatio || 1);
    const sized = (w, h) => {
      const { cw, ch } = thumbSize(w, h);
      return { resizeWidth: Math.round(cw * dpr), resizeHeight: Math.round(ch * dpr), resizeQuality: "high" };
    };
    const job = (async () => {
      const el = pictureEl(note);
      let bmp = null;
      if (el && el.tagName === "IMG" && el.complete && el.naturalWidth >= 40) bmp = await createImageBitmap(el, sized(el.naturalWidth, el.naturalHeight)).catch(() => null);
      else if (el && el.fig) {
        const c = PDF.seenFigure(el) || (await PDF.drawFigure(el)).one; // (as it's on your screen already, if it is)
        bmp = await createImageBitmap(c, sized(c.width, c.height)).catch(() => null);
      } else if (el && el.tagName === "CANVAS" && el.width) bmp = await createImageBitmap(el, sized(el.width, el.height)).catch(() => null);
      if (bmp) return bmp;
      const got = el || srcs.has(note.id) ? await pictureData(note) : null;
      const data = (got && got.data) || (note.pic && note.pic.thumb);
      if (!data) return null;
      const blob = blobOf(data);
      const first = await createImageBitmap(blob).catch(() => null);
      if (!first) return null;
      const fit = await createImageBitmap(blob, sized(first.width, first.height)).catch(() => first);
      if (fit !== first) first.close();
      return fit;
    })().then((b) => {
      if (b) thumbs.set(note.id, b);
      else thumbs.delete(note.id);
      return b;
    });
    thumbs.set(note.id, job);
    return job;
  }
  function paintThumb(note, card) {
    const cv = card.querySelector(".pic canvas");
    if (!cv || cv.classList.contains("on") || !cv.getClientRects().length) return; // (not shown: a note beside its picture)
    const draw = (bmp) => {
      if (!cv.isConnected) return;
      if (!bmp) return void (cv.parentElement.innerHTML = `<div class="ph">${ICON.photo}</div>`);
      const { cw, ch } = thumbSize(bmp.width, bmp.height);
      const dpr = Math.min(3, devicePixelRatio || 1);
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
      cv.style.width = `${cw}px`;
      cv.style.aspectRatio = `${cw}/${ch}`; // (a narrow note shows it smaller, never squashed)
      const g = cv.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      cv.classList.add("on");
      layoutSoon();
    };
    const t = thumbs.get(note.id);
    if (t && !(t instanceof Promise)) return draw(t); // (drawn at once: no flicker when the note redraws)
    thumbBitmap(note).then(draw);
  }

  // ---- asking about a picture ----
  // for a moment, a soft ring around the picture you're asking about
  function ring(el) {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const d = document.createElement("div");
    d.className = "ring";
    Object.assign(d.style, { left: `${Math.round(scrollX + r.left - 2)}px`, top: `${Math.round(scrollY + r.top - 2)}px`, width: `${Math.round(r.width + 4)}px`, height: `${Math.round(r.height + 4)}px` });
    root.append(d);
    setTimeout(() => d.remove(), 1300);
  }
  function composePicture(el, src) {
    readSettings();
    hidePill();
    pointAt(null);
    if (sensitive()) return toast("Margin doesn't send pictures from sign-in, bank or payment pages.", 4000);
    moved();
    paint();
    const p = el ? describe(el) : { kind: "img", key: picKey(src), file: fileOf(src), alt: "", caption: "", w: 0, h: 0 };
    const note = {
      id: uid(),
      kind: "picture",
      quote: PDF ? trimTo(`${p.is[0].toUpperCase()}${p.is.slice(1)}${/^(slide|page)$/.test(p.is) ? "" : " on page"} ${p.page}${p.caption ? `: ${p.caption}` : ""}`, 300) : trimTo(`Picture: ${p.alt || p.caption || p.file || "untitled"}`, 300),
      pic: p,
      ...(PDF ? { page: p.page } : {}),
      context: el ? aroundPicture(el) : "",
      where: el && !PDF ? headingsAbove(el) : "",
      pageTitle: pageTitle(),
      url: shownFor,
      at: shownAt,
      turns: [],
      createdAt: Date.now(),
    };
    closeEmpty(); // (one you've typed in stays: your words are never thrown away)
    notes.push(note);
    stand(el);
    if (el) liveEls.set(note.id, el);
    if (src) srcs.set(note.id, src);
    anchor(note, el && el.parentNode ? pictureRange(note) : null);
    getSelection().removeAllRanges();
    render(note);
    focusOn(note, true);
    pickUp(note);
    layout();
    if (el && !PDF) ring(el); // (in a PDF it has its frame)
    // the picture gets ready while you type your question, and so does the AI
    getReady(false);
    pictureData(note).then((got) => got && got.thumb && (note.pic.thumb = got.thumb));
  }
  // Right-click → Ask Margin about this picture: the picture you right-clicked, else the one
  // with that address (Margin may only just have been let into this tab).
  let lastContext = null;
  hear(document,
    "contextmenu",
    (e) => {
      const el = pictureAt(e, 16);
      lastContext = el ? { el, at: Date.now() } : null;
    },
    true
  );
  function pictureFromMenu(src) {
    let el = lastContext && Date.now() - lastContext.at < 15000 && lastContext.el.isConnected ? lastContext.el : null;
    if (!el && src) el = [...document.images].find((i) => i.currentSrc === src || i.src === src) || [...document.images].find((i) => picKey(src) && keysOf(i).includes(picKey(src))) || null;
    composePicture(el, src);
  }
  // ---- "Ask" in the corner of a picture ----
  // Point at a picture and stay on it a moment: a small "Ask" shows in its corner, and goes when you do. (A
  // click on the picture is the site's: on Wikipedia it opens it.) In a PDF: graphs and tables too.
  let corner = null; // { el: the picture, box: its button }
  let aim = null; // the picture you point at
  let aimTimer = 0;
  let lookTimer = 0;
  let mouse = {}; // where it is, on the screen and in the window, and what's under it
  const STAY = PDF ? 90 : 160; // ms
  const theWord = (el) => (el.fig ? describeFigure(el).is : "picture");
  function pointAt(el) {
    clearTimeout(lookTimer);
    if (el === aim) return;
    aim = el;
    clearTimeout(aimTimer);
    if (el && corner && corner.el === el) return;
    if (el) hideAsk();
    aimTimer = setTimeout(() => (el ? offerAsk(el) : hideAsk()), el ? STAY : 140);
  }
  function hideAsk() {
    if (!corner) return;
    clearTimeout(aimTimer);
    const { el, box } = corner;
    corner = null;
    if (el.fig) el.classList.remove("aim");
    box.classList.add("out");
    setTimeout(() => box.remove(), 140);
  }
  function offerAsk(el) {
    hideAsk();
    const open = notes.find((n) => !n.turns.length && n.kind === "picture" && pictureEl(n) === el);
    if (open || !el.isConnected) return;
    paint(el.fig ? null : el);
    const box = document.createElement("div");
    box.className = "askpic";
    stand(el);
    box.innerHTML = `<button class="ask" title="Ask about this ${theWord(el)}">${ICON.note}Ask</button>${PDF ? "" : `<button class="no" title="Don't show this on pictures" aria-label="Don't show Ask on pictures">${ICON.small}</button>`}`;
    root.append(box);
    const at = cornerFor(el, box.offsetWidth || 58, 26);
    if (!at) return box.remove();
    Object.assign(box.style, { left: `${Math.round(scrollX + at[0])}px`, top: `${Math.round(scrollY + at[1])}px` });
    corner = { el, box };
    if (el.fig) el.classList.add("aim");
    aim = el;
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.querySelector(".ask").onclick = () => composePicture(el);
    if (box.querySelector(".no")) box.querySelector(".no").onclick = () => {
      pointAt(null);
      hideAsk();
      chrome.storage.local.set({ pictureAsk: false }).catch(() => {});
      toast("No more Ask on pictures. Right-click one instead.", 6000, "Undo", () => chrome.storage.local.set({ pictureAsk: true }).catch(() => {}));
    };
  }
  // Its place: the top right corner of what you see of the picture, or another one if something is there
  function cornerFor(el, w, h) {
    const r = el.getBoundingClientRect();
    const seen = textSeen();
    const [left, right] = [Math.max(r.left, 0), Math.min(r.right, document.documentElement.clientWidth)];
    const [top, bottom] = [Math.max(r.top, seen.top), Math.min(r.bottom, seen.bottom)];
    if (right - left < w + 12 || bottom - top < h + 12) return null;
    const inside = [[right - w - 8, top + 8], [left + 8, top + 8], [right - w - 8, bottom - h - 8], [left + 8, bottom - h - 8]];
    if (!PDF) return inside.find(([x, y]) => freeSpot(el, x + w / 2, y + h / 2)) || inside[0];
    // (in a PDF never on a word, if there's room: just outside then, on the right, else above)
    const places = [inside[0], [r.right + 6, top], [right - w, r.top - h - 5]];
    return places.find(([x, y]) => x + w < document.documentElement.clientWidth - 4 && y > seen.top + 2 && document.elementFromPoint(x + w - 4, y + h / 2) !== host && PDF.roomAt(x, y, x + w, y + h, el)) || inside[0];
  }
  // is there nothing of the site's at that spot of the picture? (a button to enlarge it, a label)
  function freeSpot(el, x, y) {
    const top = document.elementFromPoint(x, y);
    if (!top || top === el || top.contains(el) || el.contains(top) || host.contains(top)) return true;
    const [a, b] = [top.getBoundingClientRect(), el.getBoundingClientRect()];
    return !norm(top.textContent) && a.width * a.height > 0.8 * b.width * b.height; // (a see-through layer over all of it)
  }
  // Which pictures on a website get it by themselves: the ones you read, not the ones you click on to go
  // somewhere, not a menu's, an icon or an advert's. (Right-click works on any.)
  const LOOK_ONLY = /(^|\.)(instagram|facebook|twitter|x|tiktok|pinterest|snapchat|tumblr|imgur|9gag|flickr|unsplash|pexels|shutterstock|gettyimages|netflix|twitch|youtube|spotify|discord|whatsapp|telegram|canva|figma|miro|trello|airtable|slack|office|office365|sharepoint|linear)\.[a-z]{2,4}(\.[a-z]{2})?$|^(docs|drive|mail|photos|maps|earth|keep|calendar|web|app|teams|outlook)\./i;
  let reads = { at: 0, href: "", yes: false };
  function readingPage() {
    if (reads.href === location.href && Date.now() - reads.at < (reads.yes ? 60e3 : 2000)) return reads.yes;
    let yes = !LOOK_ONLY.test(location.hostname) && !SEARCH_HOST.test(location.hostname) && !/^\/?$/.test(location.pathname) && ![...ldTypes()].some((t) => t === "Product");
    if (yes) {
      let n = 0;
      for (const p of document.querySelectorAll("p, li, dd")) if (paragraph(p) && ++n > 1) break;
      yes = n > 1;
    }
    reads = { at: Date.now(), href: location.href, yes };
    return yes;
  }
  function forReading(el) {
    const r = el.getBoundingClientRect();
    if (Math.min(r.width, r.height) < 100 || Math.max(r.width, r.height) < 180 || !bigEnough(el)) return false;
    if (el.closest('nav, footer, aside, form, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="search"], [contenteditable=""], [contenteditable="true"]')) return false;
    if (el.closest("header") && !el.closest("article, main, [role=main]")) return false;
    if (el instanceof SVGElement && (el.closest('[aria-hidden="true"]') || !(altOf(el) || norm(el.textContent)))) return false;
    if (el.tagName === "CANVAS" && r.width * r.height > 0.6 * innerWidth * innerHeight) return false; // (a map, a game)
    const link = el.closest("a[href]");
    if (link && !/^\s*(#|javascript:)/i.test(link.getAttribute("href")) && !/\.(jpe?g|png|gif|webp|avif|svg|bmp|tiff?)$/i.test(link.pathname || "")) return false; // (one to the picture itself is fine)
    return readingPage();
  }
  function pictureToRead() {
    if (!askOn || !webOn || !auto || offHere) return null;
    for (const x of document.elementsFromPoint(mouse.x, mouse.y).slice(0, 6)) {
      const el = asPicture(x);
      if (el) return forReading(el) && !sensitive() ? el : null;
      if (norm(x.textContent)) return null; // (something with words lies over it, or there's no picture)
    }
    return null;
  }
  hear(document, "pointermove", (e) => {
    if (e.pointerType === "touch" || (e.screenX === mouse.sx && e.screenY === mouse.sy)) return; // (it was the page that moved)
    const path = e.composedPath();
    const was = mouse.on;
    mouse = { sx: e.screenX, sy: e.screenY, x: e.clientX, y: e.clientY, on: path[0] };
    if (corner && (path.includes(corner.box) || beside(corner.box, e))) return pointAt(corner.el);
    if (e.buttons || path.includes(host)) return pointAt(null);
    if (PDF) return pointAt(path[0] instanceof Element && path[0].closest(".page") ? figureHere(e) : null);
    if (mouse.on === was) return;
    clearTimeout(lookTimer);
    lookTimer = setTimeout(() => pointAt(pictureToRead()), 60);
  }, { capture: true, passive: true });
  // (a scan, or a photo as big as its slide, is always under the mouse: there a double-click does it)
  const figureHere = (e) => {
    const el = PDF.figureAt(e.clientX, e.clientY);
    return el && el.fig.kind !== "page" ? el : null;
  };
  hear(document, "pointerleave", (e) => e.target === document.documentElement && pointAt(null), true);
  // (on the way to it: a few pixels between a graph and its button)
  function beside(box, e) {
    const r = box.getBoundingClientRect();
    return e.clientX > r.left - 10 && e.clientX < r.right + 6 && e.clientY > r.top - 8 && e.clientY < r.bottom + 10;
  }
  // The page moves under the mouse: it goes at once, and comes back when the mouse moves again
  function noAsk() {
    pointAt(null);
    hideAsk();
    mouse.on = null;
  }
  hear(window, "scroll", noAsk, { capture: true, passive: true });
  // (a finger can't point: a tap does it)
  if (PDF) hear(document, "click", (e) => e.pointerType === "touch" && !e.composedPath().includes(host) && pointAt(figureHere(e)), true);
  // ---------- what kind of page is this? ----------
  // So the button can say "Summarise this email" or "…this recipe", and stay away from pages
  // where a summary makes no sense: a search page, a site's front page, an inbox, a feed.
  const SEARCH_HOST = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|startpage|yandex|baidu|qwant|kagi|perplexity)\.|^search\.brave\.com$/i;
  // Sites you work in rather than read (a course on Canvas or Moodle, a doc you're writing, a
  // board, a repository): Margin doesn't offer a summary there by itself. Right-click →
  // Summarise this page with Margin still works on them.
  const APP_HOST = /(^|\.)(instructure\.com|blackboard\.com|brightspace\.com|d2l\.com|schoology\.com|classroom\.google\.com|docs\.google\.com|drive\.google\.com|notion\.so|notion\.site|atlassian\.net|slack\.com|figma\.com|trello\.com|airtable\.com|office\.com|sharepoint\.com|linear\.app|github\.com|gitlab\.com)$|^(canvas|moodle|learn|lms|elearning|vle|blackboard)\./i;
  // (a school's own Canvas or Moodle, on a name of its own)
  const appPage = () => APP_HOST.test(location.hostname) || !!document.querySelector("#application.ic-app, body.ic-app, body[id^='page-'].path-mod, body[id^='page-course-']");
  let ldCache = { at: 0, href: "", types: null };
  function ldTypes() {
    if (ldCache.types && ldCache.href === location.href && Date.now() - ldCache.at < 5000) return ldCache.types;
    const out = new Set();
    ldCache = { at: Date.now(), href: location.href, types: out };
    const visit = (o, depth) => {
      if (!o || typeof o !== "object" || depth > 4) return;
      if (Array.isArray(o)) return o.forEach((x) => visit(x, depth + 1));
      [].concat(o["@type"] || []).forEach((t) => out.add(String(t)));
      if (o["@graph"]) visit(o["@graph"], depth + 1);
      if (o.mainEntity) visit(o.mainEntity, depth + 1);
    };
    for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        visit(JSON.parse(sc.textContent), 0);
      } catch {}
    }
    return out;
  }
  const visible = (el) => !!el && el.getClientRects().length > 0 && norm(el.innerText || "").length > 0;
  const paragraph = (p) => lengthOf(norm(p.textContent)) > 80; // (a real one, not a line under a picture)
  // (four are enough to know: a book on one page has thousands)
  const fourOf = (box) => {
    let n = 0;
    for (const p of box.getElementsByTagName("p")) if (paragraph(p) && ++n === 4) return true;
    return false;
  };
  // { word: "article" | "email" | …, head: the element the button sits beside (null: the page's headline) }, or null.
  // It's asked for all the time, and reading a long page takes a moment: so only while the page opens, and
  // when it changed since, and never for more than a sliver of the time.
  let kindMemo = { url: "", since: 0, at: 0, took: 0, size: 0, kind: null };
  function pageKind() {
    if (PDF) return { word: "PDF", head: null };
    if (/^mail\.google\.com$|^outlook\.(live|office|office365)\.com$/.test(location.hostname)) return lookAtPage(); // (quick, and an email shows late)
    const now = Date.now();
    const size = document.getElementsByTagName("*").length;
    const same = kindMemo.url === location.href;
    if (same && (now - kindMemo.at < kindMemo.took * 40 || (now - kindMemo.since > 15000 && size === kindMemo.size))) return kindMemo.kind;
    const from = performance.now();
    const kind = lookAtPage();
    kindMemo = { url: location.href, since: same ? kindMemo.since : now, at: now, took: performance.now() - from, size, kind };
    return kind;
  }
  function lookAtPage() {
    const host = location.hostname;
    const path = location.pathname;
    // an email you've opened (not the inbox)
    if (host === "mail.google.com") {
      const subject = document.querySelector("h2.hP");
      return /#[^/]+\/[A-Za-z0-9]{15,}/.test(location.hash) && visible(subject) ? { word: "email", head: subject } : null;
    }
    if (/^outlook\.(live|office|office365)\.com$/.test(host)) {
      const subject = document.querySelector('[role="main"] [role="heading"][aria-level="2"], [role="main"] h2');
      return /\/id\//.test(path) && visible(subject) ? { word: "email", head: subject } : null;
    }
    // a search page, or a site's front page: a list of other pages, nothing to summarise
    if (SEARCH_HOST.test(host) && (/^\/(search|webhp|results|html|s)?\/?$/i.test(path) || /[?&](q|p|query|text|wd)=/.test(location.search))) return null;
    // (a search term counts at the site's root, like WordPress's /?s=…, or under a search path:
    // an article shared with ?s=… or ?q=… is still an article)
    if (/^\/(search|results)\b/i.test(path) || ((/^\/?$/.test(path) || /search/i.test(path)) && /[?&](q|query|search|s)=[^&]/.test(location.search))) return null;
    const types = ldTypes();
    const has = (re) => [...types].some((t) => re.test(t));
    let count = -1;
    const words = () => {
      if (count >= 0) return count;
      // (the biggest of them: on a post with its comments open, the first <article> is a short comment)
      let [body, most] = [document.body, -1];
      for (const e of document.querySelectorAll("article, main, [role=main]")) {
        const n = (e.textContent || "").length;
        if (n > most) [body, most] = [e, n];
      }
      return (count = wordsIn((body.innerText || "").slice(0, 4000))); // (a few hundred are enough to know)
    };
    if (has(/^Recipe$/)) return { word: "recipe", head: null };
    if (has(/^JobPosting$/)) return { word: "job ad", head: null };
    if (has(/ScholarlyArticle/) || /(^|\.)(arxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|doi\.org|sciencedirect\.com|nature\.com|springer\.com|jstor\.org|ssrn\.com|biorxiv\.org|medrxiv\.org)$/.test(host) && words() > 150)
      return { word: "paper", head: null };
    if (has(/^(DiscussionForumPosting|QAPage|SocialMediaPosting)$/) || (/(^|\.)(reddit\.com|stackoverflow\.com|stackexchange\.com|news\.ycombinator\.com|quora\.com|discourse\.)/.test(host) && /\/(comments|questions|item|t)\b|[?&]id=\d/.test(location.pathname + location.search)))
      return words() > 120 ? { word: has(/^SocialMediaPosting$/) ? "post" : "thread", head: null } : null;
    if (has(/^Product$/) && words() > 150) return { word: "product page", head: null };
    if (path === "/" || path === "") return has(/Article|BlogPosting/) && fourOf(document) ? { word: "article", head: null } : null; // a front page
    if (appPage()) return null;
    if (articleLike(has(/^(Article|NewsArticle|BlogPosting|Report|TechArticle|OpinionNewsArticle|AnalysisNewsArticle|LiveBlogPosting)$/))) return { word: has(/BlogPosting/) ? "post" : "article", head: null };
    return null;
  }

  // ---------- one tap: "Summarise" beside an article's headline ----------
  // Only where Margin runs by itself, only on pages that read like an article, never twice.
  let chip = null;
  let articleFor = "";
  let articleSince = 0;
  let isArticle = false;
  // Once offered on a page, the button stays while you're on it: pages that change as you click
  // (LinkedIn opening a post's comments) mustn't take it away under you.
  let chipKind = null; // { url, kind }
  function hideChip() {
    if (chip) chip.remove();
    chip = null;
  }
  // An article says so: the page calls itself one (og:type, or schema.org data), or one <article>
  // holds its text. Lots of paragraphs alone isn't enough: a course page, a help centre or a
  // settings page has those too, and a Summarise button there is in the way.
  function articleLike(saysArticle) {
    const here = location.origin + location.pathname;
    if (articleFor !== here) {
      articleFor = here;
      articleSince = Date.now();
      isArticle = false;
    }
    // pages that fill in late get 10 seconds to turn into an article
    if (!isArticle && Date.now() - articleSince < 10000) {
      const og = (document.querySelector('meta[property="og:type"]') || {}).content || "";
      isArticle = fourOf(document) && (/article/i.test(og) || saysArticle || [...document.querySelectorAll("article")].some(fourOf));
    }
    return isArticle;
  }
  function placeChip() {
    const allowed = !PDF && webOn && chipOn && auto && !offHere && !CHAT_HOST.test(location.hostname) && !notes.some((n) => n.kind === "summary" && ownPage(n)) && !sensitive();
    let kind = allowed ? pageKind() : null;
    if (allowed && !kind && chipKind && chipKind.url === location.href) kind = chipKind.kind;
    if (kind) chipKind = { url: location.href, kind };
    const h = kind && (kind.head ? rangeOf(kind.head) : headline());
    const el = h && h.commonAncestorContainer;
    const lines = el && lengthOf(norm(el.innerText || el.textContent || "")) >= 6 ? h.getClientRects() : [];
    if (!lines.length) return hideChip();
    const label = `Summarise this ${kind.word}`;
    if (chip && chip.dataset.word !== kind.word) hideChip(); // you opened another kind of page (one email, then another page)
    if (!chip) {
      paint();
      chip = document.createElement("div");
      chip.className = "sumchip";
      chip.dataset.word = kind.word;
      chip.innerHTML = `<button class="ask" title="${esc(label)}. (Anywhere else: right-click → Summarise this page with Margin.)">${ICON.pen}${esc(label)}</button><button class="no" title="Don't show this button" aria-label="Don't show the Summarise button">${ICON.small}</button>`;
      root.append(chip);
      chip.querySelector(".ask").onclick = () => summarise();
      chip.querySelector(".no").onclick = () => {
        hideChip();
        chrome.storage.local.set({ summaryChip: false }).catch(() => {});
        // (a slip of the mouse is easy to undo; later, it's a switch in Margin's settings)
        toast("Summarise button hidden. You can still summarise from Margin's toolbar button or the right-click menu.", 6000, "Undo", () => {
          chrome.storage.local.set({ summaryChip: true }).catch(() => {});
          chipOn = true;
          placeChip();
        });
      };
    }
    // right after the headline's last word if there's room, else in the margin beside it
    const vw = document.documentElement.clientWidth;
    const box = el.getBoundingClientRect();
    const w = chip.offsetWidth || 110;
    const last = lines[lines.length - 1];
    let x;
    let at;
    if (last.right + 14 + w <= Math.min(box.right, vw - 8)) [x, at] = [last.right + 14, last];
    else if (box.right + 20 + w <= vw - 8) [x, at] = [box.right + 20, lines[0]];
    else return hideChip();
    chip.style.left = `${Math.round(scrollX + x)}px`;
    chip.style.top = `${Math.round(scrollY + at.top + (at.height - 28) / 2)}px`;
  }
  const chipTimer = setInterval(placeChip, 1200);
  // The right-click menu says what it would summarise. Chrome builds the menu as it opens, too
  // soon to change it then: so the word is sent ahead, whenever this tab comes to the front, on
  // the right button's press, and when the page changes (the menu is shared by every tab).
  let menuMemo = { at: 0, url: "", word: "page" };
  let menuSent = "";
  const menuWord = () => {
    if (Date.now() - menuMemo.at < 2000 && menuMemo.url === location.href) return menuMemo.word;
    let word = "page";
    try {
      word = (!sensitive() && pageKind() || { word: "page" }).word;
    } catch {}
    menuMemo = { at: Date.now(), url: location.href, word };
    return word;
  };
  const tellMenu = (always) => {
    if (document.visibilityState !== "visible" || !alive()) return;
    const word = menuWord();
    if (!always && word === menuSent) return;
    menuSent = word;
    chrome.runtime.sendMessage({ type: "menu-word", word }).catch(() => {});
  };
  hear(window, "focus", () => tellMenu(true));
  hear(document, "visibilitychange", () => tellMenu(true));
  hear(window, "mousedown", (e) => e.button === 2 && tellMenu(true), true);
  hear(window, "contextmenu", () => tellMenu(false), true);
  // (what kind of page it is has settled soon after it opened, and working that out takes a moment on a long one)
  let menuFor = { url: "", since: 0 };
  const menuTimer = setInterval(() => {
    if (menuFor.url !== location.href) menuFor = { url: location.href, since: Date.now() };
    if (document.hasFocus() && Date.now() - menuFor.since < 15000) tellMenu(false);
  }, 3000);
  setTimeout(() => document.hasFocus() && tellMenu(true), 800);
  hear(window, "resize", () => chip && placeChip(), { passive: true });

  // Margin was updated, turned off or removed: this copy can't talk to it any more, so it takes
  // everything of Margin's off the page. Your notes are saved: the new copy brings them back.
  function retire() {
    if (retired) return;
    retired = true;
    leaving.abort();
    big.close({ quick: true });
    [keepUp, chipTimer, menuTimer].forEach(clearInterval);
    [pageSize, sizes, filling, bodyWatch, comesBack].forEach((o) => o.disconnect());
    lookout.stop();
    clearTimeout(fillTimer);
    clearTimeout(nextLook);
    for (const [name, h] of [["margin-note", marks], ["margin-note-on", markOn]]) if (h && CSS.highlights.get(name) === h) CSS.highlights.delete(name);
    try {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((s) => s !== pageSheet);
    } catch {}
    host.remove();
  }
  hear(document, NEW_COPY, () => alive() || retire());

  const settled = readSettings();
  if (PDF) {
    // every page's words are in: kept notes find their lines (and an asked-for line opens)
    const wordsIn = async () => {
      await settled;
      await loadNotes();
      for (const n of notes) {
        const rec = cards.get(n.id);
        if (!rec || !rec.range || !rec.range.startContainer.isConnected) anchor(n);
      }
      layout();
      if (PDF.summary) toast("Margin can't summarise PDFs yet. Double-click a line instead.", 6000);
      PDF.summary = false;
      if (!PDF.ask) return;
      const q = PDF.ask;
      PDF.ask = "";
      const r = rangeFor(q);
      if (!r) return toast("Margin couldn't find that line here. Double-click it to ask about it.", 6000);
      compose({ range: r, quote: norm(q) });
      const rec = [...cards.values()].pop();
      if (rec && rec.card) rec.card.scrollIntoView({ block: "center" });
    };
    hear(window, "margin-pdf", (e) => {
      const { what, words } = e.detail;
      if (what === "switch") moved();
      if (what === "text") wordsIn();
      if (what === "zoom") noAsk(), layout(); // (in the same frame: a note moves with its line)
      if (what === "sorry") toast(words, 5000);
    });
    if (PDF.textReady) wordsIn(); // (a page or two: they were in before this script was)
  }
  settled.then(async () => {
    paint();
    if (!webOn) return applyWeb();
    if (canLoad()) await loadNotes();
    setTimeout(placeChip, 600);
  });
})();
