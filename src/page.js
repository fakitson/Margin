// Ask Margin on any website: highlight some text, tap "Ask Margin" (or right-click → Ask
// Margin), and a short answer appears beside it as a note, from your own Claude (or
// ChatGPT / Gemini). Notes stay with the page: come back and they're still there.
//
// What leaves this page, and only when you ask: the text you highlighted, the paragraph
// around it, the page's text (with its pictures' descriptions and captions where they sit),
// and the page's title and address (without the part after "?"). A picture itself goes only
// when you ask about that picture (double-click it, or right-click it), never from a
// sign-in, bank or payment page. It goes to Margin's background part, which asks your own
// logged-in assistant.
//
// Runs on its own (no other Margin file is needed), injected either on every website (if
// you turned that on) or into one tab when you right-click → Ask Margin.
(() => {
  if (window.__marginPage) return;
  window.__marginPage = true;
  const CHAT_HOST = /(^|\.)(claude\.ai|chatgpt\.com|gemini\.google\.com)$/i;
  // Banks, payments, password managers, sign-in, checkout and tax pages: the "Ask Margin"
  // button never shows up here by itself. (Right-click → Ask Margin still works: your call.)
  const SENSITIVE_HOST = /bank|banque|banco|sparkasse|raiffeisen|paypal|revolut|klarna|venmo|coinbase|binance|kraken|wellsfargo|americanexpress|capitalone|schwab|fidelity|vanguard|barclays|santander|natwest|1password|bitwarden|lastpass|dashlane|elster|finanzamt|steuer|mychart|(^|[.-])(n26|ing|dkb|comdirect|consorsbank|wise|stripe|cash|chase|citi|amex|hsbc|lloyds|keeper|irs|hmrc|patient|login|signin|auth|accounts|id|sso|secure|checkout|pay|wallet)([.-]|$)/i;
  const SENSITIVE_PATH = /\/(login|log-in|signin|sign-in|signup|sign-up|auth|oauth|sso|password|reset|checkout|payment|pay|billing|wallet|account\/security|2fa|mfa|verify)(\/|$|\?)/i;
  const sensitive = () => SENSITIVE_HOST.test(location.hostname) || SENSITIVE_PATH.test(location.pathname) || [...document.querySelectorAll('input[type="password"]')].some((i) => i.getClientRects().length); // a sign-in form on screen

  // ---------- settings ----------
  let defaultLen = 1;
  let offHere = false; // you said "not on this site"
  let auto = false; // "Ask Margin on every website" is on
  let chipOn = true; // the "Summarise" button beside an article's headline
  let webOn = false; // "Margin on websites" (Settings): off = nothing of Margin on websites at all
  const pageKey = () => `margin-web:${location.origin}${location.pathname}`;
  const readSettings = () =>
    chrome.storage.local
      .get(["length", "pageOff", "everywhereActive", "summaryChip", "web"])
      .then((r) => {
        if (Number.isInteger(r.length)) defaultLen = r.length;
        offHere = !!(r.pageOff || {})[location.hostname];
        auto = !!r.everywhereActive;
        chipOn = r.summaryChip !== false;
        webOn = r.web === true;
      })
      .catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.studyPick || ch.length || ch.pageOff || ch.everywhereActive || ch.summaryChip) readSettings().then(() => placeChip());
    if (ch.web) readSettings().then(applyWeb);
  });
  // Off: everything of Margin's leaves this page (your notes stay saved). On again: they come back.
  async function applyWeb() {
    host.style.display = webOn ? "" : "none";
    if (marks) webOn ? CSS.highlights.set("margin-note", marks) : CSS.highlights.delete("margin-note");
    if (!webOn) {
      hidePill();
      hideChip();
      return;
    }
    if (!CHAT_HOST.test(location.hostname)) await loadNotes();
    placeChip();
    layout();
  }

  // ---------- the overlay (a shadow root, so the page's styles can't touch it) ----------
  const host = document.createElement("margin-page");
  host.style.cssText = "all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:2147483646;";
  const shadow = host.attachShadow({ mode: "open" });
  const root = document.createElement("div");
  root.className = "root";
  shadow.append(root);
  // Constructed style sheets: allowed even on pages whose security policy blocks <style>.
  const sheet = new CSSStyleSheet();
  shadow.adoptedStyleSheets = [sheet];
  // The text a note is about gets a soft highlight (the CSS Highlight API: the page itself isn't changed).
  const pageSheet = new CSSStyleSheet();
  try {
    pageSheet.replaceSync("::highlight(margin-note) { background-color: rgba(201,100,66,.20); }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageSheet];
  } catch {}
  const marks = typeof Highlight === "function" && CSS.highlights ? new Highlight() : null;
  if (marks) CSS.highlights.set("margin-note", marks);
  const mount = () => {
    if (!host.isConnected) (document.documentElement || document.body).append(host);
  };
  mount();
  // Typing in Margin's boxes stays there: the page's own shortcuts mustn't fire.
  for (const t of ["keydown", "keypress", "keyup", "input", "beforeinput", "paste", "copy", "cut", "mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick", "wheel", "contextmenu"])
    host.addEventListener(t, (e) => e.stopPropagation());

  function isDark() {
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
      if (m && (m[4] == null || +m[4] > 0.5)) return 0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3] < 110;
    }
    return matchMedia("(prefers-color-scheme: dark)").matches && !document.body?.style.backgroundColor;
  }
  const paint = () => root.classList.toggle("dark", isDark());

  sheet.replaceSync(`
.root {
  --ink: #1d1d1f; --muted: #6e6e73; --faint: #a1a1a6; --paper: #fffefb; --chip: #f2f1ee; --line: rgba(0,0,0,.08);
  --focus: #c96442; --shadow: 0 0 0 .5px rgba(0,0,0,.07), 0 2px 6px rgba(0,0,0,.05), 0 12px 28px rgba(0,0,0,.10);
  --lift: 0 0 0 .5px rgba(0,0,0,.08), 0 4px 10px rgba(0,0,0,.06), 0 24px 56px rgba(0,0,0,.16);
  --spring: cubic-bezier(.32,1.28,.54,1); --ease: cubic-bezier(.22,.8,.24,1);
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  color: var(--ink); -webkit-font-smoothing: antialiased; letter-spacing: -.003em; text-align: left;
}
.root.dark {
  --ink: #f5f5f7; --muted: #a1a1a6; --faint: #6e6e73; --paper: #2a2927; --chip: #3a3936; --line: rgba(255,255,255,.10);
  --focus: #e08a67; --shadow: 0 0 0 .5px rgba(255,255,255,.09), 0 2px 6px rgba(0,0,0,.3), 0 14px 36px rgba(0,0,0,.4);
  --lift: 0 0 0 .5px rgba(255,255,255,.12), 0 6px 14px rgba(0,0,0,.35), 0 28px 64px rgba(0,0,0,.5);
}
* { box-sizing: border-box; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
button:focus { outline: none; }
button:focus-visible, input:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 70%, transparent); outline-offset: 2px; }

/* the little "Ask Margin" button that appears when you highlight text */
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

/* a note */
.card {
  position: absolute; width: 320px; max-width: calc(100vw - 24px); background: var(--paper); border-radius: 14px; box-shadow: var(--shadow);
  border-top: 3px solid var(--focus); animation: grow .32s var(--spring) both; transform-origin: top left;
  transition: top .28s var(--ease), left .28s var(--ease), box-shadow .2s ease;
}
.card.drag { transition: none; box-shadow: var(--lift); }
/* pinned: stays on screen as you scroll */
.card.pinned { position: fixed; transition: box-shadow .2s ease; box-shadow: var(--lift); }
.card.pinned .body { max-height: min(360px, calc(100vh - 190px)); }
.hb.on { color: var(--focus); }
.card:hover { box-shadow: var(--lift); }
@keyframes grow { from { opacity: 0; transform: scale(.94); } to { opacity: 1; transform: none; } }
.head { display: flex; align-items: center; gap: 6px; padding: 8px 8px 4px 12px; cursor: grab; user-select: none; }
.head .title { flex: 1; min-width: 0; font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.hb { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 7px; color: var(--faint); flex: none; }
.hb:hover { color: var(--ink); background: var(--chip); }
.body { padding: 0 12px 10px; max-height: 360px; overflow: auto; overscroll-behavior: contain; }
.folded .body, .folded .foot, .folded .more { display: none; }
.folded .head { padding-bottom: 8px; }
.quote { margin: 2px 0 8px; padding-left: 8px; border-left: 2px solid color-mix(in srgb, var(--focus) 45%, transparent); color: var(--muted); font-size: 12.5px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.q { margin: 8px 0 4px; font-weight: 600; font-size: 13px; }
.q:first-child { margin-top: 0; }
.a { font-size: 13.5px; line-height: 1.55; overflow-wrap: anywhere; }
.a p { margin: 0 0 8px; } .a p:last-child { margin-bottom: 0; }
.a ul, .a ol { margin: 0 0 8px; padding-left: 20px; } .a li + li { margin-top: 2px; }
.a code { font: 12.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: var(--chip); padding: 1px 4px; border-radius: 4px; }
.a pre { background: var(--chip); padding: 8px 10px; border-radius: 8px; overflow: auto; } .a pre code { background: none; padding: 0; }
.a strong { font-weight: 650; }
.a .katex { font-size: 1.08em; overflow-wrap: normal; }
.a .katex-display { margin: 6px 0; overflow-x: auto; overflow-y: hidden; padding: 2px 0; scrollbar-width: thin; }
.a .tex-src { font: 12.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.root.math-wait .a .tex-src { color: transparent; }
/* waiting for the answer: one small circle turning, calm enough to keep reading beside it */
.skel { display: flex; align-items: center; min-height: 20px; padding: 2px 0; }
.spin { display: block; animation: spin-in .3s ease .15s both, spin-turn 1.1s linear infinite; }
.spin circle { fill: none; stroke-width: 2; stroke: color-mix(in srgb, var(--accent) 16%, transparent); }
.spin .arc { stroke: var(--accent); stroke-linecap: round; stroke-dasharray: 39.3; stroke-dashoffset: 30; transform-origin: 8px 8px; animation: spin-arc 1.6s ease-in-out infinite; }
@keyframes spin-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes spin-turn { to { transform: rotate(360deg); } }
@keyframes spin-arc { 0% { stroke-dashoffset: 33; transform: rotate(0); } 50% { stroke-dashoffset: 13; transform: rotate(140deg); } 100% { stroke-dashoffset: 33; transform: rotate(360deg); } }
.meta { margin-top: 8px; color: var(--faint); font-size: 11.5px; }
.err { margin-top: 6px; padding: 8px 10px; border-radius: 9px; background: color-mix(in srgb, #d6443a 10%, var(--paper)); font-size: 12.5px; }
.err button { color: var(--focus); font-weight: 600; margin-left: 6px; }
.foot { display: flex; align-items: center; gap: 6px; padding: 0 10px 10px; }
.field { flex: 1; display: flex; align-items: center; height: 32px; border-radius: 999px; background: var(--chip); padding: 0 4px 0 12px; }
.field input { flex: 1; min-width: 0; border: 0; background: none; color: var(--ink); font: inherit; font-size: 13px; outline: none; }
.field input::placeholder { color: var(--faint); }
.go { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--focus); color: #fff; flex: none; }
.go:disabled { opacity: .35; cursor: default; }
.more { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 10px 10px; }
.more button { height: 26px; padding: 0 10px; border-radius: 999px; background: color-mix(in srgb, var(--focus) 9%, var(--chip)); font-size: 12px; font-weight: 550; color: var(--ink); }
.more button:hover { background: color-mix(in srgb, var(--focus) 16%, var(--chip)); }
/* a picture you asked about: its thumbnail sits at the top of the note */
.pic { position: relative; width: fit-content; max-width: 100%; margin: 2px 0 10px; border-radius: 10px; background: var(--chip); overflow: hidden; }
.pic::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 .5px var(--line); pointer-events: none; }
.pic canvas { display: block; max-width: 100%; opacity: 0; transition: opacity .22s var(--ease); }
.pic canvas.on { opacity: 1; }
.pic .ph { display: grid; place-items: center; width: 296px; max-width: 100%; height: 64px; color: var(--faint); }
.pic-cap { margin: -4px 0 8px; color: var(--muted); font-size: 12px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.nopic { margin-top: 8px; padding: 7px 10px; border-radius: 9px; background: var(--chip); color: var(--muted); font-size: 12px; line-height: 1.45; }
/* for a moment, a soft ring around the picture you're asking about */
.ring { position: absolute; border-radius: 8px; pointer-events: none; box-shadow: 0 0 0 2px var(--focus), 0 0 0 7px color-mix(in srgb, var(--focus) 16%, transparent); animation: ring 1.2s var(--ease) both; }
@keyframes ring { 0% { opacity: 0; transform: scale(1.015); } 16% { opacity: 1; transform: none; } 65% { opacity: 1; } 100% { opacity: 0; } }
.a.quiz { border-left: 2.5px solid var(--focus); padding-left: 9px; font-weight: 500; }
.a.check.ok { border-left: 2.5px solid #2e9c5a; padding-left: 9px; }
.a.check.no { border-left: 2.5px solid #d6443a; padding-left: 9px; }

.toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 12px;
  padding: 9px 14px; border-radius: 12px; background: var(--paper); box-shadow: var(--lift); font-size: 13px; animation: pop .26s var(--spring) both;
}
.toast button { color: var(--focus); font-weight: 650; }
@media (prefers-reduced-motion: reduce) { .pill, .card, .toast, .ring { animation: none; } .spin { animation: spin-turn 2.4s linear infinite; } .spin .arc { animation: none; } .ring { display: none; } .card, .pic canvas { transition: none; } }
`);

  // ---------- small helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const trimTo = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const svg = (d, s = 14) => `<svg viewBox="0 0 16 16" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    pen: svg('<path d="M10.8 2.7a1.6 1.6 0 0 1 2.3 2.3L5.6 12.5l-3 .8.8-3z"/><path d="M9.6 3.9l2.5 2.5"/>', 15),
    close: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'),
    small: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', 11),
    copy: svg('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="2"/><path d="M10.5 3.5A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5"/>'),
    up: svg('<path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" stroke-width="1.9"/>', 13),
    pin: svg('<path d="M10 2.5 13.5 6l-1.6.6-2.3 2.3.2 2.6-1.1 1.1L4.4 8.3l1.1-1.1 2.6.2 2.3-2.3z"/><path d="M6.2 10.2 2.75 13.65"/>'),
    photo: svg('<rect x="2.25" y="3" width="11.5" height="10" rx="2"/><circle cx="6" cy="6.6" r="1.15"/><path d="M13.6 10.6 10.4 7.6 4.2 13"/>', 22),
  };
  // While an answer is on its way: one small circle turning where the answer will be.
  const skeleton = () => `<div class="skel" role="status" aria-label="Waiting for the answer"><svg class="spin" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><circle class="arc" cx="8" cy="8" r="6.25"/></svg></div>`;

  // ---------- formulas: typeset with KaTeX, as in the chats ----------
  // The same formula finder as the chat notes (src/content.js; a unit check keeps them in step):
  // $$…$$ and \[…\] (display), \(…\) and $…$ (inline, Pandoc's rule, so "$5 and $10" stay
  // prices), and a bare \begin{aligned}…\end{aligned}.
  const MATH_RE = new RegExp(
    [
      /(?<!\\)\$\$([\s\S]+?)\$\$/.source,
      /(?<!\\)\\\[([\s\S]+?)\\\]/.source,
      /(?<!\\)\\\(([\s\S]+?)\\\)/.source,
      /(?<!\\)\$(?=[^\s$])((?:\\[\s\S]|[^$\\\n]|\n(?![ \t]*\n))+?)(?<=[^\s\\])\$(?!\d)/.source,
      /(\\begin\{((?:aligned|align|alignat|gather|gathered|equation|cases|split|multline|[pbBvV]?matrix)\*?)\}[\s\S]*?\\end\{\6\})/.source,
    ].join("|"),
    "g"
  );
  // KaTeX isn't put on every page you visit: only once a note on this page has a formula. Margin
  // puts it into its own space (the page can't see it) and hands over its style and fonts as data,
  // so the page never loads Margin's files. Until then (or if it can't), a formula shows as its TeX.
  let mathState = ""; // "" · "loading" · "ready" · "failed"
  function tex(t, display, src) {
    if (window.katex) {
      try {
        const x = String(t).trim().replace(/\\(begin|end)\{(align|alignat|equation|gather|multline)\}/g, "\\$1{$2*}");
        return window.katex.renderToString(x, { displayMode: display || /\\begin\{(?:align|alignat|gather|equation|multline)\*?\}/.test(x), output: "html", strict: "ignore", throwOnError: false });
      } catch {}
    } else if (!mathState) setTimeout(loadMath);
    return `<span class="tex-src">${esc(src)}</span>`;
  }
  function loadMath() {
    if (mathState) return;
    mathState = "loading";
    root.classList.add("math-wait");
    chrome.runtime
      .sendMessage({ type: "page-math" })
      .then((r) => {
        if (!r || !r.css || !window.katex) throw new Error("no maths");
        const k = new CSSStyleSheet();
        k.replaceSync(r.css);
        shadow.adoptedStyleSheets = [k, ...shadow.adoptedStyleSheets]; // (Margin's own styles come after, and win)
        const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        for (const f of r.fonts || []) {
          try {
            document.fonts.add(new FontFace(f.family, bytes(f.data), { style: f.style, weight: f.weight }));
          } catch {}
        }
        mathState = "ready";
      })
      .catch(() => (mathState = "failed"))
      .finally(() => {
        root.classList.remove("math-wait");
        for (const n of notes) if (n.turns.some((t) => t.a && /\$|\\[[(]|\\begin\{/.test(t.a))) render(n);
      });
  }
  // While an answer streams in, a formula that isn't closed yet is held back, so raw TeX never flashes up.
  function holdOpenMath(text) {
    const done = text.replace(MATH_RE, (m) => " ".repeat(m.length));
    let open = done.search(/(?<!\\)\$\$|(?<!\\)\\[[(]|\\begin\{/);
    if (open < 0) {
      const at = done.lastIndexOf("\n") + 1;
      const i = done.slice(at).search(/(?<![\\$])\$(?=[^\s$\d])(?=[^$\n]*[\\^_{])[^$\n]*$/);
      if (i >= 0) open = at + i;
    }
    return open < 0 ? text : text.slice(0, open);
  }

  // Light, safe Markdown: everything is escaped first, then a few marks become tags (formulas are
  // typeset first and put back at the end, so their HTML is never touched).
  function renderMd(src, live) {
    if (live) src = holdOpenMath(String(src || ""));
    const blocks = String(src || "").replace(/\r/g, "").replace(/\u0000/g, "").split(/\n{2,}/);
    const inline = (t) => {
      const math = [];
      t = t.replace(MATH_RE, (m, dd, sq, rd, d, env) => `\u0000${math.push(tex(dd ?? sq ?? rd ?? d ?? env, dd != null || sq != null || env != null, m)) - 1}\u0000`);
      return esc(t)
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
        .replace(/\n/g, "<br>")
        .replace(/\u0000(\d+)\u0000/g, (_, i) => math[i]);
    };
    const out = [];
    for (const b of blocks) {
      if (!b.trim()) continue;
      const fence = b.match(/^```[\w+-]*\n([\s\S]*?)\n?```$/);
      if (fence) {
        out.push(`<pre><code>${esc(fence[1])}</code></pre>`);
        continue;
      }
      const lines = b.split("\n");
      if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || !l.trim())) {
        const ol = /^\s*\d/.test(lines[0]);
        out.push(`<${ol ? "ol" : "ul"}>${lines.filter((l) => l.trim()).map((l) => `<li>${inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</li>`).join("")}</${ol ? "ol" : "ul"}>`);
        continue;
      }
      out.push(`<p>${inline(b.replace(/^#{1,6}\s+(.*)$/gm, "**$1**"))}</p>`);
    }
    return out.join("");
  }

  // "Subject: …" and "Note title: …" on the answer's last lines sort and name the note (and are
  // taken off the answer). While it streams, a last line on its way to becoming one is held back.
  const TITLE_LINE = /^[\s>*_#-]*note\s*title\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  const SUBJECT_LINE = /^[\s>*_#-]*subject\s*[*_]*\s*[:：]\s*[*_]*\s*(.*?)[\s*_]*$/i;
  function splitTitle(text, streaming) {
    const lines = String(text || "").replace(/\s+$/, "").split("\n");
    let title = "";
    let subject = "";
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 5; i--) {
      const t = !title && lines[i].match(TITLE_LINE);
      const s = !subject && !t && lines[i].match(SUBJECT_LINE);
      if (t) title = t[1] || " ";
      if (s) subject = s[1] || " ";
      if (t || s) lines.splice(i, 1);
    }
    if (streaming && lines.length > 1) {
      const tail = lines[lines.length - 1].replace(/^[\s>*_#-]+/, "").toLowerCase();
      if (tail && ("note title:".startsWith(tail) || "subject:".startsWith(tail))) lines.pop();
    }
    while (lines.length && /^\s*(?:[-*_]\s*)*$/.test(lines[lines.length - 1])) lines.pop();
    title = title.replace(/^["'“”‘’«»]+|["'“”‘’«».]+$/g, "").replace(/\s+/g, " ").trim().slice(0, 70);
    if (!/\s/.test(title)) title = "";
    subject = subject.replace(/^["'“”‘’«»]+|["'“”‘’«».]+$/g, "").replace(/[\\/:*?"<>|#\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
    return { body: lines.join("\n"), title: title && title[0].toUpperCase() + title.slice(1), subject: subject && subject[0].toUpperCase() + subject.slice(1) };
  }

  // ---------- what the question is about ----------
  const BLOCKY = /^(block|list-item|table-cell|flex|grid|flow-root|table)$/;
  function blockOf(node) {
    let el = node && (node.nodeType === 1 ? node : node.parentElement);
    while (el && el !== document.body && el !== document.documentElement) {
      if (BLOCKY.test(getComputedStyle(el).display) && norm(el.innerText).length > 40) return el;
      el = el.parentElement;
    }
    return document.body;
  }
  // The paragraph around what you highlighted (a little more if it's short), at most ~1800 characters.
  function surrounding(range, quote) {
    const block = blockOf(range.commonAncestorContainer);
    let text = norm(block.innerText);
    if (text.length < 300 && block !== document.body) {
      const prev = block.previousElementSibling ? norm(block.previousElementSibling.innerText).slice(-600) : "";
      const next = block.nextElementSibling ? norm(block.nextElementSibling.innerText).slice(0, 600) : "";
      text = [prev, text, next].filter(Boolean).join("\n\n");
    }
    if (text.length > 1800) {
      const at = Math.max(0, text.indexOf(norm(quote).slice(0, 60)));
      const from = Math.max(0, at - 800);
      text = (from ? "… " : "") + text.slice(from, from + 1800) + " …";
    }
    return text;
  }
  const pageTitle = () => {
    const h1 = norm(document.querySelector("h1") && document.querySelector("h1").innerText);
    const t = norm(document.title);
    return h1 && !t.toLowerCase().includes(h1.toLowerCase()) ? `${t} — ${h1}` : t || h1 || location.hostname;
  };

  // ---------- the question, as the assistant sees it ----------
  const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const TITLE_ASK = 'Last, on its own final line, write "Note title:" and a 2 to 6 word title naming what you explained, so it makes sense on its own in a list of notes.';
  // A note's subject ("Economics", "Cooking") sorts it in your backup folder, next to your chat
  // notes; subjects you already have are offered first, so the same field keeps the same name.
  let subjects = [];
  chrome.storage.local.get("subjects").then((r) => Array.isArray(r.subjects) && (subjects = r.subjects)).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.subjects && Array.isArray(ch.subjects.newValue) && (subjects = ch.subjects.newValue));
  const subjectAsk = (last) => {
    const known = subjects.filter((x) => typeof x === "string").slice(0, 40).map((x) => x.replace(/["\n]/g, "").slice(0, 40));
    return `${last ? "Last, on its own final line" : "Just before that title line, on its own line"}, write "Subject:" and the school subject or broad field this belongs to, 1 to 3 words (for example "Economics", "Biology", "Cooking").${known.length ? ` If it fits one of these, use exactly that name: ${known.join("; ")}.` : ""}`;
  };
  const RULES = {
    study: [
      "Answer like a tiny note in the margin: one or two short sentences, under 40 words. Only the key point. No preamble.",
      "Answer like a note in the margin: as short as the question allows. Explain the why, not just the what. No preamble and no recap.",
      "Explain it thoroughly, step by step, with a small example if it helps (up to about 300 words). No preamble and no recap.",
    ],
  };
  // Formulas, when there are any: delimiters that every engine keeps (chatgpt.com's Markdown eats
  // the backslashes in $…$) and that the note typesets.
  const MATH_ASK = "If you write a formula, write it in LaTeX as \\(...\\) inline and \\[...\\] on its own line (never $), with balanced braces, never in a code block.";
  const rules = () => `${RULES.study[Math.max(0, Math.min(2, defaultLen))]} ${MATH_ASK}`;
  // The whole page, as text: the article if there is one, else the main part, else everything.
  // The page's main text (its article or main part, else the whole page), tidied
  // Pictures are in it too, where they sit, as "[Picture: its description — its caption]", so the
  // assistant knows they're there (only their words: a picture itself goes only when you ask
  // about it). mark: the picture you're asking about, marked ⟦like this⟧.
  function mainText(mark) {
    const pick = [...document.querySelectorAll("article, main, [role=main]")].sort((a, b) => (b.innerText || "").length - (a.innerText || "").length)[0];
    let el = pick && (pick.innerText || "").trim().length > 400 ? pick : document.body;
    if (mark && !el.contains(mark)) el = document.body;
    const text = String(el.innerText || "").replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();
    try {
      return withPictures(el, text, mark);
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
      const near = para ? t.indexOf(para) : -1;
      at = t.indexOf(q, Math.max(0, near));
      if (at < 0) at = t.indexOf(q);
      if (at >= 0) t = `${t.slice(0, at)}⟦${q}⟧${t.slice(at + q.length)}`;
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
    const above = [...document.querySelectorAll("h1, h2, h3, h4")].filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !h.contains(el) && h.getClientRects().length && norm(h.innerText));
    const chain = [];
    let level = 9;
    for (let i = above.length - 1; i >= 0 && level > 1; i--) {
      const l = +above[i].tagName[1];
      if (l < level) {
        chain.unshift(trimTo(norm(above[i].innerText), 100));
        level = l;
      }
    }
    return chain.join(" › ");
  }
  const SUMMARY_RULES = {
    study: "Summarise it in 3 to 5 bullet points with the key points (numbers and names where they matter), then one line starting \"Worth knowing:\" with the one idea or caveat that helps most to understand it. Under 160 words. No preamble.",
  };
  // A question about a picture says plainly whether the picture itself came along. (Whoever finds
  // it can't be attached, claude.ai's upload or a chat site's paste, swaps the one line for the other.)
  const PIC_LINE = "The picture itself is attached to this message. Look at it closely and answer about what it actually shows.";
  const NO_PIC_LINE = "The picture itself couldn't be attached, so you can't see it. Say so in a few words, then answer as well as you can from its description, caption and the page around it.";
  function picturePrompt(note) {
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
      `My question about the picture: ${note.turns[0].q}`,
      `${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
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
        `${SUMMARY_RULES.study}${SUMMARY_FOR[note.what] ? ` ${SUMMARY_FOR[note.what]}` : ""} ${subjectAsk(true)}`,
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
      `My question about that part: ${note.turns[0].q}`,
      `${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
    ].join("\n\n");
  }
  const followRule = (note) => `(Still about the same ${note && note.kind === "picture" ? "picture" : "part"}. As short as this question allows. Then end with a fresh "Note title:" line, 2 to 6 words, covering everything this note has answered so far.)`;

  // ---------- asking (through Margin's background part) ----------
  const waiting = new Map(); // reqId -> { onText, resolve, reject, heard }
  chrome.runtime.onMessage.addListener((m) => {
    if (!m) return;
    if ((m.type === "page-open" || m.type === "page-summary" || m.type === "page-picture-open") && !webOn) return;
    if (m.type === "page-open") return openFromMenu(m.text);
    if (m.type === "page-summary") return summarise();
    if (m.type === "page-picture-open") return pictureFromMenu(m.src);
    if (m.type !== "gpt-progress") return;
    const w = waiting.get(m.reqId);
    if (!w) return;
    w.heard = Date.now();
    if (m.noPicture) w.noPicture = true; // the picture couldn't go along: the answer is from its words
    if (m.error) {
      waiting.delete(m.reqId);
      w.reject(new Error(m.error));
    } else if (m.done) {
      waiting.delete(m.reqId);
      w.resolve({ ...m, noPicture: !!(w.noPicture || m.noPicture) });
    } else if (typeof m.text === "string") w.onText(m.text);
  });
  function send(payload, onText) {
    const reqId = uid();
    return new Promise((resolve, reject) => {
      const w = { onText, resolve, reject, heard: Date.now() };
      waiting.set(reqId, w);
      const watch = setInterval(() => {
        if (!waiting.has(reqId)) return clearInterval(watch);
        if (Date.now() - w.heard > 45000) {
          clearInterval(watch);
          waiting.delete(reqId);
          reject(new Error("Margin lost touch with its background tab. Try again."));
        }
      }, 2000);
      chrome.runtime.sendMessage({ type: "page-ask", reqId, ...payload }).catch(() => {
        waiting.delete(reqId);
        reject(new Error("Margin was just updated. Reload this page and ask again."));
      });
    });
  }

  // ---------- notes ----------
  let notes = [];
  const cards = new Map(); // id -> { card, range }
  let engineName = "Claude";
  chrome.runtime.sendMessage({ type: "page-engine" }).then((r) => r && r.name && (engineName = r.name)).catch(() => {});

  const lastTurn = (n) => n.turns[n.turns.length - 1];
  // Reading a page is a different job from studying a chat: the one-tap questions are about
  // understanding what you read, whether it holds up, and what's behind it
  // A word or short term you picked (double-click selects one): most often you just want to know
  // what it means, here, on this page
  const isTerm = (note) => note.kind !== "summary" && note.kind !== "picture" && norm(note.quote).split(" ").length <= 4 && norm(note.quote).length <= 40;
  const MEANS_Q = "What does this mean here?";
  const FACT_Q = "Is that true? What's the evidence, and is anything one-sided or missing?";
  // A picture: Enter on its own already asks the useful thing (a photo: what it is and what to
  // notice; a chart: what it shows and the takeaway), so the buttons are only the two next most
  // useful questions, nothing you'd have to read through.
  const PIC_Q = "What is this, and what should I notice?";
  const CHART_Q = "What does this chart show, and what's the main takeaway?";
  const READ_Q = "Read out all the text and numbers in this picture, then say in a line what they tell me.";
  const pictureQ = (note) => (chartLike(note.pic) ? CHART_Q : PIC_Q);
  const pictureAsks = (note) =>
    chartLike(note.pic)
      ? [["Is this chart fair, or could it mislead? Look at the axes, the scale and what's left out.", "Could it mislead?"], [READ_Q, "Read the numbers"]]
      : [["Why is this picture here: what does it show that the text around it doesn't?", "Why it's here"], [READ_Q, "Read the text"]];
  const BACKGROUND_Q ="Give me the background I need to follow this: who or what is involved, what led up to it, and why it's being talked about now.";

  // A study session is on (src/sessions.js, kept by the background): a new note on a website goes
  // into it too, when you ask its first question.
  function joinSession(note) {
    chrome.runtime
      .sendMessage({ type: "session-note", sid: "active", id: note.id, key: pageKey(), site: "web" })
      .then((r) => {
        if (!r || !r.ok) return;
        if (!notes.includes(note)) return chrome.runtime.sendMessage({ type: "session-unnote", key: pageKey(), id: note.id }); // (deleted meanwhile)
        note.session = r.id;
        save();
      })
      .catch(() => {});
  }
  async function run(note, q, extra) {
    const first = note.turns.length === 0;
    if (first && !note.session) joinSession(note);
    note.turns.push({ q, a: "", ...(extra || {}) });
    const turn = note.turns[note.turns.length - 1];
    note.busy = true;
    note.error = null;
    render(note);
    // A picture note: the picture itself goes along (usually ready by now: it's fetched while
    // you type). A follow-up in the same claude.ai chat doesn't upload it again; it's there
    // in case that chat is gone and the question has to start over.
    let image = null;
    if (note.kind === "picture") {
      const got = await pictureData(note).catch(() => null);
      if (got && got.data) image = { data: got.data, type: got.type, name: got.name, swap: [PIC_LINE, NO_PIC_LINE] };
      else if (first || !note.lastUuid) note.noPicture = true;
    }
    const asked = image ? { ...note, noPicture: false } : note; // (it goes along this time)
    const full = first
      ? firstPrompt(asked)
      : `${firstPrompt({ ...asked, turns: note.turns.slice(0, 1) })}\n\n${note.turns
          .slice(0, -1)
          .map((t) => `Earlier I asked: ${t.q}\nYou said: ${t.a}`)
          .join("\n\n")}\n\nNow: ${turn.ask || `${q}\n\n${followRule(note)}`}`;
    try {
      const res = await send(
        { key: note.id, prompt: first ? full : turn.ask || `${q}\n\n${followRule(note)}`, fullPrompt: full, convId: first ? null : note.convId, parentUuid: first ? null : note.lastUuid, ...(image ? { image } : {}) },
        (t) => {
          turn.a = splitTitle(t, true).body;
          render(note, true);
        }
      );
      const { body, title, subject } = splitTitle(res.text || turn.a);
      turn.a = body;
      if (title && note.kind !== "summary" && !turn.kind && !turn.ask) note.title = title; // a summary keeps its own title
      if (subject && !note.subject) note.subject = subject;
      if (res.noPicture && image) note.noPicture = true;
      if (res.uuid) {
        note.convId = res.convId;
        note.lastUuid = res.uuid;
      } else note.lastUuid = null; // typed in a tab: the next question goes with everything
      note.model = res.model || null;
      note.engine = ({ claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" })[res.engine] || res.engine || engineName;
    } catch (e) {
      note.error = String(e.message || e);
    }
    note.busy = false;
    render(note);
    save();
  }

  function render(note, streamingOnly) {
    // closed while it was still answering: the rest of the answer mustn't bring it back
    if (!notes.includes(note)) return;
    let rec = cards.get(note.id);
    if (!rec || !rec.card) {
      const card = document.createElement("div");
      card.className = "card";
      card.setAttribute("role", "dialog");
      root.append(card);
      rec = Object.assign(rec || {}, { card });
      cards.set(note.id, rec);
      wire(note, rec);
    }
    const { card } = rec;
    card.classList.toggle("folded", !!note.folded);
    card.classList.toggle("pinned", !!note.pin);
    const last = note.turns[note.turns.length - 1];
    if (streamingOnly) {
      const a = card.querySelector(".turns .a:last-child");
      if (a && last && last.a) a.innerHTML = renderMd(last.a, note.busy);
      else if (a && !a.querySelector(".skel")) a.innerHTML = skeleton();
      return layoutSoon();
    }
    const asking = !note.turns.length; // the question box, before anything is asked
    const pic = note.kind === "picture";
    const title = note.title || (note.turns[0] && note.turns[0].q) || (pic ? "Ask about this picture" : "Ask Margin");
    const typed = card.querySelector(".field input");
    const keep = typed ? typed.value : "";
    const focused = typed && shadow.activeElement === typed;
    card.innerHTML = `
      <div class="head" title="Drag to move · click the title to fold">
        <div class="title" data-act="fold">${esc(title)}</div>
        ${asking ? "" : `<button class="hb${note.pin ? " on" : ""}" data-act="pin" title="${note.pin ? "Unpin: back beside its text" : "Pin: keep it on screen as you scroll"}" aria-label="Pin" aria-pressed="${!!note.pin}">${ICON.pin}</button>`}
        ${asking ? "" : `<button class="hb" data-act="copy" title="Copy this note" aria-label="Copy">${ICON.copy}</button>`}
        <button class="hb" data-act="del" title="${asking ? "Cancel" : "Delete this note"}" aria-label="Delete">${ICON.close}</button>
      </div>
      <div class="body">
        ${pic ? pictureTop(note) : note.kind === "summary" ? "" : `<div class="quote">${esc(note.quote)}</div>`}
        <div class="turns">${note.turns
          .map((t, i) => {
            const tag = t.kind === "quiz" ? " quiz" : t.kind === "check" ? ` check${t.ok === true ? " ok" : t.ok === false ? " no" : ""}` : "";
            return `${i || note.turns.length > 1 ? `<div class="q">${esc(t.q)}</div>` : ""}<div class="a${tag}">${t.a ? renderMd(t.a) : note.busy && i === note.turns.length - 1 ? skeleton() : ""}</div>`;
          })
          .join("")}</div>
        ${note.error ? `<div class="err" role="alert">${esc(note.error)}<button data-act="retry">Try again</button></div>` : ""}
        ${pic && note.noPicture && !asking && !note.busy && last.a ? `<div class="nopic">Margin couldn't send the picture itself, so this answer comes from its description, caption and the page around it.</div>` : ""}
        ${!asking && !note.busy && !note.error && last.a ? `<div class="meta">${esc(note.engine || engineName)}${note.model ? ` · ${esc(modelName(note.model))}` : ""}</div>` : ""}
      </div>
      <div class="foot"><div class="field"><input placeholder="${asking ? (pic ? (chartLike(note.pic) ? "Ask, or press Enter for what it shows" : "Ask, or press Enter for what it is") : isTerm(note) ? "Ask, or press Enter for what it means" : "Ask about this, or press Enter") : note.busy ? "Answering…" : "Follow up…"}" aria-label="Your question" ${note.busy ? "disabled" : ""}><button class="go" data-act="send" aria-label="Ask" ${note.busy ? "disabled" : ""}>${ICON.up}</button></div></div>
      ${
        asking
          ? `<div class="more">${(note.kind === "summary" ? [] : pic ? pictureAsks(note) : isTerm(note) ? [[MEANS_Q, "What does it mean?"], ["Give me a simple, everyday example of it.", "Example"], ["Why does this matter?", "Why does it matter?"]] : [["Explain this simply.", "Explain simply"], ["Why does this matter?", "Why does it matter?"], [FACT_Q, "Is that true?"]]).map(([q, l]) => `<button data-q="${esc(q)}">${l}</button>`).join("")}</div>`
          : !note.busy && !note.error && last.a
            ? `<div class="more">${(pic ? [["Explain that more simply.", "Simpler"], [BACKGROUND_Q, "Background"], [READ_Q, "Read the text"]] : [["Explain that more simply.", "Simpler"], [BACKGROUND_Q, "Background"], [FACT_Q, "Is that true?"]]).map(([q, l]) => `<button data-q="${esc(q)}">${l}</button>`).join("")}</div>`
            : ""
      }`;
    if (pic) paintThumb(note, card);
    const input = card.querySelector(".field input");
    input.value = keep;
    if (asking || focused) input.focus({ preventScroll: true });
    const body = card.querySelector(".body");
    body.scrollTop = body.scrollHeight;
    layoutSoon();
  }
  const modelName = (m) => {
    const x = String(m || "").match(/(opus|sonnet|haiku)[-_ ]?(\d+)(?:[-_.](\d{1,2}))?(?!\d)/i);
    return x ? `${x[1][0].toUpperCase()}${x[1].slice(1).toLowerCase()} ${x[2]}${x[3] ? `.${x[3]}` : ""}` : "";
  };

  function wire(note, rec) {
    const { card } = rec;
    const ask = (q) => {
      q = norm(q);
      if (note.busy) return;
      const field = card.querySelector(".field input");
      if (field) field.value = "";
      if (!note.turns.length) {
        run(note, q || (note.kind === "picture" ? pictureQ(note) : isTerm(note) ? MEANS_Q : "Explain this."));
        return;
      }
      if (q) run(note, q);
    };
    card.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act], [data-q]");
      if (!b) return;
      if (b.dataset.q) return ask(b.dataset.q);
      const act = b.dataset.act;
      if (act === "send") return ask(card.querySelector(".field input").value);
      if (act === "fold" && note.turns.length && !rec.dragged) {
        note.folded = !note.folded;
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
        render(note);
        layout();
        save();
        toast(note.pin ? "Pinned: it stays on screen as you scroll" : "Unpinned");
      }
      if (act === "retry") {
        const t = note.turns.pop();
        note.error = null;
        run(note, t ? t.q : "Explain this.", t && (t.kind || t.ask) ? { kind: t.kind, ask: t.ask } : undefined);
      }
      if (act === "copy") {
        const text = [`> ${note.quote}`, "", ...note.turns.flatMap((t, i) => [...(i ? [`**${t.q}**`] : []), t.a, ""]), `${note.pageTitle} · ${note.url}`].join("\n");
        navigator.clipboard.writeText(text).then(() => toast("Copied")).catch(() => toast("Couldn't copy here"));
      }
    });
    card.addEventListener("keydown", (e) => {
      if (!e.target.matches(".field input")) return;
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        ask(e.target.value);
      }
      if (e.key === "Escape" && !note.turns.length) remove(note);
    });
    // drag a note by its title bar; it stays where you put it
    card.addEventListener("pointerdown", (e) => {
      const head = e.target.closest(".head");
      if (!head || e.target.closest("button") || e.button !== 0) return;
      const r = card.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      const sx = e.clientX;
      const sy = e.clientY;
      rec.dragged = false;
      const move = (ev) => {
        if (!rec.dragged && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        rec.dragged = true;
        card.classList.add("drag");
        // a pinned note moves on the screen; any other moves on the page
        const at = note.pin ? (note.pin = { x: Math.round(ev.clientX - dx), y: Math.round(ev.clientY - dy) }) : (note.off = { x: Math.round(ev.clientX - dx + scrollX), y: Math.round(ev.clientY - dy + scrollY) });
        card.style.left = `${at.x}px`;
        card.style.top = `${at.y}px`;
      };
      const up = () => {
        removeEventListener("pointermove", move, true);
        removeEventListener("pointerup", up, true);
        card.classList.remove("drag");
        if (rec.dragged) save();
        setTimeout(() => (rec.dragged = false), 0);
      };
      addEventListener("pointermove", move, true);
      addEventListener("pointerup", up, true);
    });
    card.addEventListener("dblclick", (e) => {
      if (!e.target.closest(".head") || !note.off || note.pin) return;
      delete note.off; // back beside its text
      layout();
      save();
    });
  }

  let undoTimer = 0;
  function remove(note) {
    const i = notes.indexOf(note);
    if (i < 0) return;
    notes.splice(i, 1);
    const rec = cards.get(note.id);
    if (rec) {
      rec.card.remove();
      if (rec.range && marks) marks.delete(rec.range);
    }
    cards.delete(note.id);
    picData.delete(note.id); // (the picture's bytes: fetched again if you undo and ask)
    if (!note.turns.length) return; // a question box you closed: nothing to undo
    save();
    const key = pageKey();
    if (note.session) chrome.runtime.sendMessage({ type: "session-unnote", key, id: note.id }).catch(() => {}); // (out of its session too)
    clearTimeout(undoTimer);
    toast("Note deleted", 5000, "Undo", () => {
      notes.splice(Math.min(i, notes.length), 0, note);
      note.busy = false;
      anchor(note);
      render(note);
      save();
      if (note.session) chrome.runtime.sendMessage({ type: "session-note", sid: note.session, id: note.id, key, site: "web", fresh: false }).catch(() => {});
    });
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
    undoTimer = setTimeout(() => t.remove(), ms);
  }

  // ---------- saving: notes belong to the page (its address without "?" or "#") ----------
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const keep = notes.filter((n) => n.turns.length && n.turns[0].a).map(({ busy, error, ...n }) => (n.kind === "summary" ? { ...n, context: undefined } : n));
      const key = pageKey();
      (keep.length ? chrome.storage.local.set({ [key]: { title: pageTitle(), url: location.origin + location.pathname, updated: Date.now(), notes: keep } }) : chrome.storage.local.remove(key)).catch(() => {});
    }, 200);
  }
  async function loadNotes() {
    const key = pageKey();
    const r = await chrome.storage.local.get(key).catch(() => ({}));
    const saved = ((r[key] || {}).notes || []).filter((n) => n && n.id && Array.isArray(n.turns) && n.turns.length);
    for (const n of saved) {
      if (cards.has(n.id)) continue;
      n.folded = true; // come back to a calm page: notes start folded, beside their text
      notes.push(n);
      anchor(n);
      render(n);
    }
  }

  // ---------- finding a note's text again ----------
  // Every text node, with where its characters land in one whitespace-collapsed string.
  function textIndex() {
    const map = []; // [node, startInFlat]
    let flat = "";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest("script,style,noscript,textarea,margin-page") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      map.push([n, flat.length, n.data]);
      flat += n.data;
    }
    return { flat, map };
  }
  function rangeFor(quote, before) {
    const q = norm(quote);
    if (!q || !document.body) return null;
    const { flat, map } = textIndex();
    // collapse whitespace while remembering positions
    let squashed = "";
    const pos = [];
    let space = false;
    for (let i = 0; i < flat.length; i++) {
      const c = flat[i];
      if (/\s/.test(c)) {
        if (!space && squashed) {
          squashed += " ";
          pos.push(i);
        }
        space = true;
      } else {
        squashed += c;
        pos.push(i);
        space = false;
      }
    }
    let at = -1;
    let best = -1;
    for (let i = squashed.indexOf(q); i >= 0; i = squashed.indexOf(q, i + 1)) {
      // several matches: the one whose words before it match best
      const pre = norm(before);
      const score = pre && squashed.slice(Math.max(0, i - pre.length - 1), i).includes(pre.slice(-20)) ? 2 : 1;
      if (score > best) {
        best = score;
        at = i;
      }
      if (score === 2) break;
    }
    if (at < 0) return null;
    const startFlat = pos[at];
    const endFlat = pos[at + q.length - 1] + 1;
    const locate = (f) => {
      for (let i = map.length - 1; i >= 0; i--) if (map[i][1] <= f) return [map[i][0], Math.min(f - map[i][1], map[i][2].length)];
      return null;
    };
    const a = locate(startFlat);
    const b = locate(endFlat - 1);
    if (!a || !b) return null;
    const r = document.createRange();
    r.setStart(a[0], a[1]);
    r.setEnd(b[0], b[1] + 1);
    return r;
  }
  function anchor(note, range) {
    const rec = cards.get(note.id) || {};
    const r = range || (note.kind === "summary" ? headline() : note.kind === "picture" ? pictureRange(note) : rangeFor(note.quote, note.before));
    if (rec.range && marks) marks.delete(rec.range);
    rec.range = r;
    if (r && marks && note.kind !== "summary" && note.kind !== "picture") marks.add(r); // (a summary doesn't highlight the headline; a picture has no words to)
    if (!cards.has(note.id)) cards.set(note.id, rec);
  }

  // ---------- layout: notes sit beside their text (or just under it, on narrow pages) ----------
  const W = 320;
  let layoutRaf = 0;
  const layoutSoon = () => layoutRaf || (layoutRaf = requestAnimationFrame(() => ((layoutRaf = 0), layout())));
  function layout() {
    mount();
    const vw = document.documentElement.clientWidth;
    const placed = [];
    const items = notes
      .map((n) => {
        const rec = cards.get(n.id);
        if (!rec || !rec.card) return null;
        const r = rec.range && rec.range.getClientRects().length ? rec.range.getBoundingClientRect() : null;
        return { n, rec, r };
      })
      .filter(Boolean)
      .sort((a, b) => (a.r ? a.r.top : -1e9) - (b.r ? b.r.top : -1e9));
    const vh = document.documentElement.clientHeight;
    for (const { n, rec, r } of items) {
      if (n.pin) {
        // on screen, never off its edge (the window may have shrunk)
        rec.card.style.left = `${Math.round(Math.max(8, Math.min(n.pin.x, vw - rec.card.offsetWidth - 8)))}px`;
        rec.card.style.top = `${Math.round(Math.max(8, Math.min(n.pin.y, vh - 44)))}px`;
        continue;
      }
      const h = rec.card.offsetHeight;
      let x;
      let y;
      if (n.off) ({ x, y } = n.off);
      else if (!r) {
        x = scrollX + vw - W - 16; // its text isn't on the page any more: top right
        y = scrollY + 72;
      } else {
        const block = n.kind === "picture" ? r : blockOf(rec.range.commonAncestorContainer).getBoundingClientRect(); // (a picture: beside the picture itself)
        if (block.right + 24 + W <= vw - 8) x = block.right + 24;
        else if (block.left - 24 - W >= 8) x = block.left - 24 - W;
        else x = Math.max(8, Math.min(r.left, vw - W - 8));
        y = block.right + 24 + W <= vw - 8 || block.left - 24 - W >= 8 ? r.top - 4 : r.bottom + 10;
        x += scrollX;
        y += scrollY;
        // never on top of the note above it in the same column
        for (const p of placed) if (Math.abs(p.x - x) < W && y < p.y + p.h + 10 && y + h > p.y) y = p.y + p.h + 10;
      }
      placed.push({ x, y, h });
      rec.card.style.left = `${Math.round(x)}px`;
      rec.card.style.top = `${Math.round(y)}px`;
    }
  }
  addEventListener("resize", layoutSoon, { passive: true });
  // Pages change under us (images load, menus open): keep notes beside their text.
  setInterval(() => {
    if (!notes.length) return;
    if (location.origin + location.pathname !== shownFor) return switchPage();
    for (const n of notes) {
      const rec = cards.get(n.id);
      if (rec && (!rec.range || !rec.range.startContainer.isConnected) && (rec.tries || 0) < (n.kind === "picture" ? 5 : 1)) {
        rec.tries = (rec.tries || 0) + 1; // a page that redraws itself: look for the text once more (a picture that loads late: a few times)
        anchor(n);
      }
    }
    layoutSoon();
  }, 1200);
  let shownFor = location.origin + location.pathname;
  function switchPage() {
    shownFor = location.origin + location.pathname;
    for (const rec of cards.values()) rec.card && rec.card.remove();
    cards.clear();
    if (marks) marks.clear();
    notes = [];
    liveEls.clear();
    loadNotes();
  }

  // ---------- highlight → "Ask Margin" ----------
  let pill = null;
  let picked = null; // { range, quote }
  const hidePill = () => {
    if (pill) pill.remove();
    pill = null;
  };
  function selectionInfo() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const quote = norm(sel.toString());
    if (!quote || quote.length > 4000) return null; // one symbol is enough to ask about
    const n = range.commonAncestorContainer;
    const el = n.nodeType === 1 ? n : n.parentElement;
    if (!el || el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], margin-page')) return null;
    return { range: range.cloneRange(), quote };
  }
  function showPill(info) {
    hidePill();
    picked = info;
    const rects = info.range.getClientRects();
    const firstR = rects[0] || info.range.getBoundingClientRect();
    const last = rects[rects.length - 1] || firstR;
    pill = document.createElement("div");
    pill.className = "pill";
    pill.innerHTML = `<button class="ask" title="Ask Margin about what you highlighted">${ICON.pen}Ask Margin</button><button class="no" title="Don't offer this on ${esc(location.hostname)}" aria-label="Not on this site">${ICON.small}</button>`;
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
    const at = tries.find((a) => a.top >= 4 && a.top + h <= innerHeight - 4 && !covers(a)) || tries[0];
    pill.style.left = `${Math.round(scrollX + at.left)}px`;
    pill.style.top = `${Math.round(scrollY + at.top)}px`;
    pill.style.transformOrigin = "left center";
    // pressing it mustn't clear your highlight
    pill.addEventListener("mousedown", (e) => e.preventDefault());
    pill.querySelector(".ask").onclick = () => {
      hidePill();
      compose(picked);
    };
    pill.querySelector(".no").onclick = notHere;
  }
  function notHere() {
    hidePill();
    chrome.storage.local
      .get("pageOff")
      .then(({ pageOff }) => chrome.storage.local.set({ pageOff: { ...(pageOff || {}), [location.hostname]: true } }))
      .catch(() => {});
    toast(`Margin won't offer here. Right-click → Ask Margin still works.`, 4500);
  }
  document.addEventListener(
    "mouseup",
    (e) => {
      if (e.button !== 0 || e.composedPath().includes(host)) return;
      // a double-click on a picture (looked at now: the event's details are gone a moment later)
      const pic = e.detail === 2 && webOn && auto && !offHere ? pictureAt(e) : null;
      setTimeout(() => {
        if (!webOn || !auto || offHere || sensitive()) return;
        // (a picture wins: double-clicking a chart can select a label's word on the way)
        if (pic && pic.isConnected) {
          if (getSelection().rangeCount) getSelection().removeAllRanges();
          return showPicturePill(pic, { x: e.clientX, y: e.clientY });
        }
        const info = selectionInfo();
        if (info) showPill({ ...info, pt: { x: e.clientX, y: e.clientY } });
        else hidePill();
      }, 10);
    },
    true
  );
  document.addEventListener("mousedown", (e) => !e.composedPath().includes(host) && hidePill(), true);
  document.addEventListener("keydown", (e) => e.key === "Escape" && hidePill(), true);
  document.addEventListener("selectionchange", () => pill && !pill.dataset.pic && !selectionInfo() && hidePill());

  // Opens a note's question box beside what you highlighted.
  function compose(info) {
    if (!info) return;
    paint();
    const flatBefore = (() => {
      try {
        const r = document.createRange();
        r.setStart(blockOf(info.range.startContainer), 0);
        r.setEnd(info.range.startContainer, info.range.startOffset);
        return norm(r.toString()).slice(-40);
      } catch {
        return "";
      }
    })();
    const note = {
      id: uid(),
      quote: info.quote.slice(0, 1500),
      before: flatBefore,
      context: surrounding(info.range, info.quote),
      where: headingsAbove(info.range.startContainer),
      pageTitle: pageTitle(),
      url: location.origin + location.pathname,
      turns: [],
      createdAt: Date.now(),
    };
    // an empty question box from before goes away
    for (const n of [...notes]) if (!n.turns.length) remove(n);
    notes.push(note);
    anchor(note, info.range);
    render(note);
    getSelection().removeAllRanges();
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
      const had = notes.find((n) => n.kind === "summary");
      if (had) {
        had.folded = false;
        render(had);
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
        url: location.origin + location.pathname,
        turns: [],
        createdAt: Date.now(),
      };
      hideChip();
      notes.push(note);
      anchor(note);
      run(note, "Summarise this page.");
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

  // ---------- pictures: double-click one (or right-click → Ask Margin about this picture) ----------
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
  function describe(el) {
    const kind = el.tagName === "IMG" ? "img" : el.tagName === "CANVAS" ? "canvas" : el instanceof SVGElement ? "svg" : "bg";
    const src = kind === "img" ? bestSrc(el) : kind === "bg" ? bgUrl(el) : "";
    const r = el.getBoundingClientRect();
    const p = { kind, key: picKey(src), file: fileOf(src), alt: altOf(el), caption: captionOf(el), w: Math.round(r.width), h: Math.round(r.height) };
    if (kind === "svg") p.words = trimTo(norm(el.textContent), 600); // a chart's labels and numbers
    if (kind === "svg" || kind === "canvas") p.idx = drawings(kind).indexOf(el);
    return p;
  }
  const chartLike = (p) => !!p && (p.kind === "svg" || p.kind === "canvas" || /chart|graph|plot|diagram|figure|infographic|table|screenshot|trend|percent|%/i.test(`${p.alt} ${p.caption} ${p.file}`));
  // The picture on the page again (after a reload): by its address, else its file name, else
  // its description; a drawing by its description or its place among the page's drawings.
  function findPicture(p) {
    if (!p) return null;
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
  // the words just before a picture, as you see them (not scripts or hidden text)
  function textBefore(el, within) {
    const tw = document.createTreeWalker(within, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest("script, style, noscript, template, margin-page") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    tw.currentNode = el;
    // (text from two different blocks, like a paragraph and the heading after it, gets a space
    // between, as in the page's text; text split inside one block, like Mar<b>gin</b>, doesn't)
    const blockOf = (n) => {
      for (let e = n.parentElement; e && e !== within; e = e.parentElement) if (!/^inline/.test(getComputedStyle(e).display)) return e;
      return within;
    };
    let s = "";
    let after = null; // the block of the text just after this one
    for (let n = tw.previousNode(); n && s.replace(/\s/g, "").length < 60; n = tw.previousNode()) {
      if (!n.parentElement.getClientRects().length) continue;
      const b = blockOf(n);
      s = n.data + (after && b !== after ? " " : "") + s;
      after = b;
    }
    return norm(s).slice(-80);
  }
  function withPictures(within, text, mark) {
    const pics = [...within.querySelectorAll("img, svg, canvas")].filter((x) => !(x instanceof SVGElement && x.ownerSVGElement) && x.getClientRects().length && bigEnough(x)).slice(0, 40);
    if (mark && !pics.includes(mark)) pics.push(mark), pics.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    let out = text;
    let from = 0;
    for (const el of pics) {
      let at = 0;
      const before = textBefore(el, within);
      if (before) {
        const ws = before.split(" ");
        const re = new RegExp((ws.length > 1 ? ws.slice(1) : ws).slice(-8).map(escRe).join("\\s+"), "g");
        re.lastIndex = from;
        const m = re.exec(out);
        if (m) {
          const nl = out.indexOf("\n", m.index + m[0].length); // after that line
          at = nl < 0 ? out.length : nl;
        } else if (el === mark) at = out.length;
        else continue;
      }
      const tag = el === mark ? `⟦${labelOf(el)}⟧` : labelOf(el);
      out = `${out.slice(0, at)}${at ? "\n" : ""}${tag}\n${out.slice(at).replace(/^\n/, "")}`;
      from = at + tag.length + 1;
    }
    return out;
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
  function encode(source, w, h, type, white) {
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
      const data = c.toDataURL(type, 0.9);
      if (data.length * 0.75 <= MAX_BYTES) return { data, type, w: c.width, h: c.height, thumb: smallCopy(c) };
      if (type === "image/png") type = "image/jpeg";
      else k *= 0.75;
    }
    return null;
  }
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
  const THUMB_W = 296;
  const THUMB_H = 176;
  const thumbSize = (w, h) => {
    const k = Math.min(THUMB_W / w, THUMB_H / h, 2);
    return { cw: Math.max(24, Math.round(w * k)), ch: Math.max(24, Math.round(h * k)) };
  };
  function pictureTop(note) {
    const p = note.pic || {};
    const { cw, ch } = thumbSize(p.w || 4, p.h || 3);
    const cap = p.caption || p.alt;
    return `<div class="pic"><canvas role="img" aria-label="${esc(p.alt || "The picture")}" style="width:${cw}px;height:${ch}px"></canvas></div>${cap ? `<div class="pic-cap">${esc(cap)}</div>` : ""}`;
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
      else if (el && el.tagName === "CANVAS" && el.width) bmp = await createImageBitmap(el, sized(el.width, el.height)).catch(() => null);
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
    if (!cv) return;
    const draw = (bmp) => {
      if (!cv.isConnected) return;
      if (!bmp) return void (cv.parentElement.innerHTML = `<div class="ph">${ICON.photo}</div>`);
      const { cw, ch } = thumbSize(bmp.width, bmp.height);
      const dpr = Math.min(3, devicePixelRatio || 1);
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
      cv.style.width = `${cw}px`;
      cv.style.height = `${ch}px`;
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
    if (sensitive()) return toast("Margin doesn't send pictures from sign-in, bank or payment pages.", 4000);
    paint();
    const p = el ? describe(el) : { kind: "img", key: picKey(src), file: fileOf(src), alt: "", caption: "", w: 0, h: 0 };
    const note = {
      id: uid(),
      kind: "picture",
      quote: trimTo(`Picture: ${p.alt || p.caption || p.file || "untitled"}`, 300),
      pic: p,
      context: el ? aroundPicture(el) : "",
      where: el ? headingsAbove(el) : "",
      pageTitle: pageTitle(),
      url: location.origin + location.pathname,
      turns: [],
      createdAt: Date.now(),
    };
    // an empty question box from before goes away
    for (const n of [...notes]) if (!n.turns.length) remove(n);
    notes.push(note);
    if (el) liveEls.set(note.id, el);
    if (src) srcs.set(note.id, src);
    anchor(note, el && el.parentNode ? pictureRange(note) : null);
    render(note);
    if (el) ring(el);
    // the picture gets ready while you type your question
    pictureData(note).then((got) => got && got.thumb && (note.pic.thumb = got.thumb));
    getSelection().removeAllRanges();
  }
  // Right-click → Ask Margin about this picture: the picture you right-clicked, else the one
  // with that address (Margin may only just have been let into this tab).
  let lastContext = null;
  document.addEventListener(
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
  // Double-click a picture: a small "Ask Margin" by your mouse (one more click opens the
  // question box beside the picture). Double-clicking never does anything else to the page.
  function showPicturePill(el, pt) {
    hidePill();
    paint();
    picked = null;
    pill = document.createElement("div");
    pill.className = "pill";
    pill.dataset.pic = "1";
    pill.innerHTML = `<button class="ask" title="Ask Margin about this picture">${ICON.pen}Ask Margin</button><button class="no" title="Don't offer this on ${esc(location.hostname)}" aria-label="Not on this site">${ICON.small}</button>`;
    root.append(pill);
    const vw = document.documentElement.clientWidth;
    const w = pill.offsetWidth || 140;
    const h = pill.offsetHeight || 30;
    const left = pt.x + 14 + w <= vw - 8 ? pt.x + 14 : Math.max(8, pt.x - 14 - w);
    const top = Math.max(4, Math.min(pt.y - h / 2, innerHeight - h - 4));
    pill.style.left = `${Math.round(scrollX + left)}px`;
    pill.style.top = `${Math.round(scrollY + top)}px`;
    pill.style.transformOrigin = "left center";
    pill.addEventListener("mousedown", (e) => e.preventDefault());
    pill.querySelector(".ask").onclick = () => composePicture(el);
    pill.querySelector(".no").onclick = notHere;
  }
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
  // { word: "article" | "email" | …, head: the element the button sits beside (null: the page's headline) }, or null
  function pageKind() {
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
    const paras = [...document.querySelectorAll("p")].filter((p) => norm(p.textContent).length > 80).length;
    // (the biggest of them: on a post with its comments open, the first <article> is a short comment)
    const body = [...document.querySelectorAll("article, main, [role=main]")].reduce((b, e) => ((e.textContent || "").length > (b ? b.textContent || "" : "").length ? e : b), null);
    const words = norm((body || document.body).innerText || "").split(" ").length;
    if (has(/^Recipe$/)) return { word: "recipe", head: null };
    if (has(/^JobPosting$/)) return { word: "job ad", head: null };
    if (has(/ScholarlyArticle/) || /(^|\.)(arxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|doi\.org|sciencedirect\.com|nature\.com|springer\.com|jstor\.org|ssrn\.com|biorxiv\.org|medrxiv\.org)$/.test(host) && words > 150)
      return { word: "paper", head: null };
    if (has(/^(DiscussionForumPosting|QAPage|SocialMediaPosting)$/) || (/(^|\.)(reddit\.com|stackoverflow\.com|stackexchange\.com|news\.ycombinator\.com|quora\.com|discourse\.)/.test(host) && /\/(comments|questions|item|t)\b|[?&]id=\d/.test(location.pathname + location.search)))
      return words > 120 ? { word: has(/^SocialMediaPosting$/) ? "post" : "thread", head: null } : null;
    if (has(/^Product$/) && words > 150) return { word: "product page", head: null };
    if (path === "/" || path === "") return has(/Article|BlogPosting/) && paras >= 4 ? { word: "article", head: null } : null; // a front page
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
      const paras = [...document.querySelectorAll("p")].filter((p) => norm(p.textContent).length > 80).length;
      const og = (document.querySelector('meta[property="og:type"]') || {}).content || "";
      const inOne = Math.max(0, ...[...document.querySelectorAll("article")].map((a) => [...a.querySelectorAll("p")].filter((p) => norm(p.textContent).length > 80).length));
      isArticle = paras >= 4 && (/article/i.test(og) || saysArticle || inOne >= 4);
    }
    return isArticle;
  }
  function placeChip() {
    const allowed = webOn && chipOn && auto && !offHere && !CHAT_HOST.test(location.hostname) && !notes.some((n) => n.kind === "summary") && !sensitive();
    let kind = allowed ? pageKind() : null;
    if (allowed && !kind && chipKind && chipKind.url === location.href) kind = chipKind.kind;
    if (kind) chipKind = { url: location.href, kind };
    const h = kind && (kind.head ? rangeOf(kind.head) : headline());
    const el = h && h.commonAncestorContainer;
    const lines = el && norm(el.innerText || el.textContent || "").length >= 6 ? h.getClientRects() : [];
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
  setInterval(placeChip, 1200);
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
    if (document.visibilityState !== "visible") return;
    const word = menuWord();
    if (!always && word === menuSent) return;
    menuSent = word;
    chrome.runtime.sendMessage({ type: "menu-word", word }).catch(() => {});
  };
  addEventListener("focus", () => tellMenu(true));
  document.addEventListener("visibilitychange", () => tellMenu(true));
  addEventListener("mousedown", (e) => e.button === 2 && tellMenu(true), true);
  addEventListener("contextmenu", () => tellMenu(false), true);
  setInterval(() => document.hasFocus() && tellMenu(false), 3000);
  setTimeout(() => document.hasFocus() && tellMenu(true), 800);
  addEventListener("resize", () => chip && placeChip(), { passive: true });

  readSettings().then(async () => {
    paint();
    if (!webOn) return applyWeb();
    if (!CHAT_HOST.test(location.hostname)) await loadNotes();
    setTimeout(placeChip, 600);
  });
})();
