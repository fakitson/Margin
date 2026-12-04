// Ask Margin on any website: highlight some text, tap "Ask Margin" (or right-click → Ask
// Margin), and a short answer appears beside it as a note, from your own Claude (or
// ChatGPT / Gemini). Notes stay with the page: come back and they're still there.
//
// What leaves this page, and only when you ask: the text you highlighted, the paragraph
// around it, and the page's title and address (without the part after "?"). It goes to
// Margin's background part, which asks your own logged-in assistant. Nothing else is read.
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
  let study = false; // Study tools → "Revise" on (Test me itself is always under a note)
  let defaultLen = 1;
  let offHere = false; // you said "not on this site"
  let auto = false; // "Ask Margin on every website" is on
  let chipOn = true; // the "Summarise" button beside an article's headline
  let webOn = false; // "Margin on websites" (Settings): off = nothing of Margin on websites at all
  const pageKey = () => `margin-web:${location.origin}${location.pathname}`;
  const readSettings = () =>
    chrome.storage.local
      .get(["studyPick", "length", "pageOff", "everywhereActive", "summaryChip", "web"])
      .then((r) => {
        study = !!r.studyPick && r.studyPick.quiz === true; // Study tools → Revise
        if (Number.isInteger(r.length)) defaultLen = r.length;
        offHere = !!(r.pageOff || {})[location.hostname];
        auto = !!r.everywhereActive;
        chipOn = r.summaryChip !== false;
        webOn = r.web === true;
        root.classList.toggle("nostudy", !study);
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
  root.className = "root nostudy";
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
.skel { display: grid; gap: 7px; padding: 4px 0 2px; }
.skel i { display: block; height: 9px; border-radius: 5px; background: linear-gradient(90deg, var(--chip) 25%, color-mix(in srgb, var(--chip) 40%, var(--paper)) 50%, var(--chip) 75%); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
.skel i:nth-child(2) { width: 86%; } .skel i:nth-child(3) { width: 58%; }
@keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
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
.more button.quiz { color: var(--focus); font-weight: 650; }
.a.quiz { border-left: 2.5px solid var(--focus); padding-left: 9px; font-weight: 500; }
.a.check.ok { border-left: 2.5px solid #2e9c5a; padding-left: 9px; }
.a.check.no { border-left: 2.5px solid #d6443a; padding-left: 9px; }
.mc { display: flex; flex-direction: column; gap: 5px; margin: 8px 0 2px; font-weight: 400; }
.mc-opt { display: flex; align-items: flex-start; gap: 8px; width: 100%; text-align: left; font: inherit; font-size: 12.5px; line-height: 1.4; color: var(--ink); background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 7px 10px; cursor: pointer; transition: border-color .15s ease, background .15s ease; }
.mc-opt:not([disabled]):hover { border-color: color-mix(in srgb, var(--focus) 55%, transparent); background: color-mix(in srgb, var(--focus) 6%, var(--paper)); }
.mc-opt[disabled] { cursor: default; }
.mc-k { flex: none; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 650; color: var(--muted); background: var(--chip); margin-top: 1px; }
.mc-t { flex: 1; min-width: 0; }
.mc-t p { margin: 0; }
.mc-opt.right { border-color: #2e9c5a; background: color-mix(in srgb, #2e9c5a 10%, var(--paper)); }
.mc-opt.right .mc-k { background: #2e9c5a; color: #fff; }
.mc-opt.wrong { border-color: #d6443a; background: color-mix(in srgb, #d6443a 9%, var(--paper)); }
.mc-opt.wrong .mc-k { background: #d6443a; color: #fff; }
.mc-opt.dim { opacity: .55; }

.toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 12px;
  padding: 9px 14px; border-radius: 12px; background: var(--paper); box-shadow: var(--lift); font-size: 13px; animation: pop .26s var(--spring) both;
}
.toast button { color: var(--focus); font-weight: 650; }
@media (prefers-reduced-motion: reduce) { .pill, .card, .toast { animation: none; } .card { transition: none; } }
`);

  // ---------- small helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const svg = (d, s = 14) => `<svg viewBox="0 0 16 16" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    pen: svg('<path d="M10.8 2.7a1.6 1.6 0 0 1 2.3 2.3L5.6 12.5l-3 .8.8-3z"/><path d="M9.6 3.9l2.5 2.5"/>', 15),
    close: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'),
    small: svg('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', 11),
    copy: svg('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="2"/><path d="M10.5 3.5A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5"/>'),
    up: svg('<path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" stroke-width="1.9"/>', 13),
    pin: svg('<path d="M10 2.5 13.5 6l-1.6.6-2.3 2.3.2 2.6-1.1 1.1L4.4 8.3l1.1-1.1 2.6.2 2.3-2.3z"/><path d="M6.2 10.2 2.75 13.65"/>'),
  };
  const SKELETON = '<div class="skel" aria-label="Thinking"><i></i><i></i><i></i></div>';

  // Light, safe Markdown: everything is escaped first, then a few marks become tags.
  function renderMd(src) {
    const blocks = String(src || "").replace(/\r/g, "").split(/\n{2,}/);
    const inline = (t) =>
      esc(t)
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
        .replace(/\n/g, "<br>");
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
  const rules = () => RULES.study[Math.max(0, Math.min(2, defaultLen))];
  // The whole page, as text: the article if there is one, else the main part, else everything.
  function pageText() {
    const pick = [...document.querySelectorAll("article, main, [role=main]")].sort((a, b) => (b.innerText || "").length - (a.innerText || "").length)[0];
    const el = pick && (pick.innerText || "").trim().length > 400 ? pick : document.body;
    const t = String(el.innerText || "").replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();
    return t.length > 24000 ? `${t.slice(0, 24000)}\n[… the rest of the page is left out …]` : t;
  }
  const SUMMARY_RULES = {
    study: "Summarise it in 3 to 5 bullet points with the key points (numbers and names where they matter), then one line starting \"Worth knowing:\" with the one idea or caveat that helps most to understand it. Under 160 words. No preamble.",
  };
  function firstPrompt(note) {
    if (note.kind === "summary")
      return [
        `I'm reading this web page. Give me a quick summary, like a knowledgeable friend who just read it for me. (Today is ${today()}.)`,
        "Everything you need is below; don't comment on whether you can open the page. Ignore menus, ads and cookie notices. If it's one-sided or the facts may have changed since your training (news, prices, versions), say so in a few words.",
        `The page: "${note.pageTitle}" (${note.url})`,
        `<page>\n${note.context || pageText()}\n</page>`,
        `${SUMMARY_RULES.study} ${subjectAsk(true)}`,
      ].join("\n\n");
    return [
      `I'm reading a web page and have a question about one part of it. Help me understand it, like a knowledgeable friend: clear, honest and to the point. (Today is ${today()}.)`,
      "Everything you need is below. Don't comment on whether you can open the page. Use what it says plus what you know; if something in it looks wrong or one-sided, say so in a sentence. If the answer may have changed after your training (news, prices, versions), say so in a few words.",
      `The page: "${note.pageTitle}" (${note.url})`,
      `<the_paragraph_it_is_in>\n${note.context}\n</the_paragraph_it_is_in>`,
      `<the_part_i_mean>\n${note.quote}\n</the_part_i_mean>`,
      `My question about that part: ${note.turns[0].q}`,
      `${rules()} ${TITLE_ASK} ${subjectAsk(false)}`,
    ].join("\n\n");
  }
  const followRule = () => `(Still about the same part. As short as this question allows. Then end with a fresh "Note title:" line, 2 to 6 words, covering everything this note has answered so far.)`;

  // ---------- asking (through Margin's background part) ----------
  const waiting = new Map(); // reqId -> { onText, resolve, reject, heard }
  chrome.runtime.onMessage.addListener((m) => {
    if (!m) return;
    if ((m.type === "page-open" || m.type === "page-summary") && !webOn) return;
    if (m.type === "page-open") return openFromMenu(m.text);
    if (m.type === "page-summary") return summarise();
    if (m.type !== "gpt-progress") return;
    const w = waiting.get(m.reqId);
    if (!w) return;
    w.heard = Date.now();
    if (m.error) {
      waiting.delete(m.reqId);
      w.reject(new Error(m.error));
    } else if (m.done) {
      waiting.delete(m.reqId);
      w.resolve(m);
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

  // "Test me" (Study tools): one multiple-choice question about this part (or page); tap an
  // answer and it's marked at once (or type one, and the AI checks it)
  const QUIZ_ASK = (what) => `(Test me on ${what} with ONE multiple-choice question that checks whether I really understood it: make me apply it, predict what happens, or pick the right reason, never just recall a sentence. Keep it quick: a short question, then 3 or 4 short options, each on its own line, labelled A), B), C), D). The wrong options should be the mistakes people really make with this idea, not silly ones, and exactly one option is right. Then on its own line write "Answer:" and the letter, and on the next line "Why:" and one sentence on why it's right (and what the tempting wrong one misses). Nothing else: no hints, no preamble. No "Note title:" line.)`;
  function mcOf(text) {
    const stem = [];
    const opts = [];
    let key = null;
    let why = "";
    for (const line of String(text || "").split("\n")) {
      const t = line.replace(/^[\s>*_]+|^[-•]\s+/g, "").replace(/^[*_]+/, "");
      let m;
      if ((m = t.match(/^(?:correct\s+)?answer[*_]*\s*[:：][*_\s]*\(?([A-D])\b/i))) key = m[1].toUpperCase();
      else if ((m = t.match(/^why[*_]*\s*[:：][*_\s]*(.*)$/i))) why = m[1].replace(/[*_]+$/, "").trim();
      else if ((m = t.match(/^\(?([A-D])[).:][*_]*\s+(.+)$/)) && m[1] === "ABCD"[opts.length]) opts.push({ k: m[1], text: m[2].trim() });
      else if (why && t.trim()) why += ` ${t.trim()}`;
      else if (!opts.length) stem.push(line);
    }
    if (opts.length < 2 || !key || !opts.some((o) => o.k === key)) return null;
    return { stem: stem.join("\n").trim(), opts, key, why };
  }
  // What a "Test me" question shows: never its Answer:/Why: lines (nor one still arriving)
  const quizShown = (text, live) => {
    const lines = String(text || "").split("\n");
    const cut = lines.findIndex((l) => /^[\s*_]*(correct\s+)?(answer|why)[*_]*\s*[:：]/i.test(l));
    let out = cut >= 0 ? lines.slice(0, cut) : lines;
    const tail = norm(out[out.length - 1] || "").replace(/^[*_]+/, "").toLowerCase();
    if (live && tail && ("answer:".startsWith(tail) || "why:".startsWith(tail) || "correct answer:".startsWith(tail))) out = out.slice(0, -1);
    return out.join("\n");
  };

  const CHECK_ASK = (answer) => `My answer: ${answer}\n\n(Check my answer to your test question. Start with exactly "✓ Right." or "✗ Not quite." Then in 1 to 3 short sentences: what I got right, what's missing or wrong, and the right answer if I missed it. If what I wrote is a question rather than an answer, start with "?" and just answer it. No "Note title:" line.)`;
  const lastTurn = (n) => n.turns[n.turns.length - 1];
  const awaitingAnswer = (n) => !n.busy && !n.error && !!lastTurn(n) && lastTurn(n).kind === "quiz" && !!lastTurn(n).a;
  const verdict = (a) => {
    const first = String(a || "").replace(/^[\s>*_#]+/, "").slice(0, 40);
    if (/^(✓|✔|✅|right\b|correct\b|yes\b|exactly\b)/i.test(first)) return true;
    if (/^(✗|✘|❌|not quite|not right|not yet|incorrect|wrong|no\b|partly|partially|almost|close\b|nearly)/i.test(first)) return false;
    return null;
  };

  async function run(note, q, extra) {
    const first = note.turns.length === 0;
    note.turns.push({ q, a: "", ...(extra || {}) });
    const turn = note.turns[note.turns.length - 1];
    note.busy = true;
    note.error = null;
    render(note);
    // answers you tapped (marked here, never sent): the AI hears of them with your next question
    const tapped = note.turns.filter((t) => t.local && !t.told && t !== turn);
    const told = tapped.length ? `(To your test question I picked ${tapped.map((t) => `${t.pick}: ${t.ok ? "right" : "wrong"}`).join(", then ")}.)\n\n` : "";
    const full = first
      ? firstPrompt(note)
      : `${firstPrompt({ ...note, turns: note.turns.slice(0, 1) })}\n\n${note.turns
          .slice(0, -1)
          .map((t) => `Earlier I asked: ${t.q}\nYou said: ${t.a}`)
          .join("\n\n")}\n\nNow: ${turn.ask || `${q}\n\n${followRule()}`}`;
    try {
      const res = await send(
        { key: note.id, prompt: first ? full : `${told}${turn.ask || `${q}\n\n${followRule()}`}`, fullPrompt: full, convId: first ? null : note.convId, parentUuid: first ? null : note.lastUuid },
        (t) => {
          turn.a = splitTitle(t, true).body;
          render(note, true);
        }
      );
      const { body, title, subject } = splitTitle(res.text || turn.a);
      turn.a = body;
      if (title && note.kind !== "summary" && !turn.kind && !turn.ask) note.title = title; // a quiz never renames the note
      if (turn.kind === "check") {
        turn.ok = verdict(turn.a);
        if (turn.ok != null) note.tests = [...(note.tests || []).slice(-19), { at: Date.now(), ok: turn.ok }];
      }
      if (subject && !note.subject) note.subject = subject;
      if (res.uuid) {
        note.convId = res.convId;
        note.lastUuid = res.uuid;
      } else note.lastUuid = null; // typed in a tab: the next question goes with everything
      note.model = res.model || null;
      note.engine = ({ claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" })[res.engine] || res.engine || engineName;
      for (const t of note.turns) if (t.local) t.told = true;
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
      if (a) a.innerHTML = last && last.a ? renderMd(last.a) : SKELETON;
      return layoutSoon();
    }
    const asking = !note.turns.length; // the question box, before anything is asked
    const title = note.title || (note.turns[0] && note.turns[0].q) || "Ask Margin";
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
        ${note.kind === "summary" ? "" : `<div class="quote">${esc(note.quote)}</div>`}
        <div class="turns">${note.turns
          .map((t, i) => {
            const live = note.busy && i === note.turns.length - 1;
            const mc = t.kind === "quiz" && !live && mcOf(t.a);
            if (mc) {
              // the options are buttons; once you've picked, they show what was right
              const next = note.turns[i + 1];
              const pick = next && next.kind === "check" ? next.pick || "?" : null;
              const btns = mc.opts
                .map((o) => `<button class="mc-opt${pick ? (o.k === mc.key ? " right" : o.k === pick ? " wrong" : " dim") : ""}" ${pick ? "disabled" : `data-act="pick" data-pick="${o.k}"`}><span class="mc-k">${o.k}</span><span class="mc-t">${renderMd(o.text)}</span></button>`)
                .join("");
              return `<div class="q">${esc(t.q)}</div><div class="a quiz">${renderMd(mc.stem)}<div class="mc">${btns}</div></div>`;
            }
            if (t.kind === "check" && t.pick) return `<div class="a check${t.ok ? " ok" : " no"}">${renderMd(t.a)}</div>`;
            if (t.kind === "quiz") return `<div class="q">${esc(t.q)}</div><div class="a quiz">${t.a ? renderMd(quizShown(t.a, live)) : live ? SKELETON : ""}</div>`;
            const tag = t.kind === "quiz" ? " quiz" : t.kind === "check" ? ` check${t.ok === true ? " ok" : t.ok === false ? " no" : ""}` : "";
            return `${i || note.turns.length > 1 ? `<div class="q">${esc(t.q)}</div>` : ""}<div class="a${tag}">${t.a ? renderMd(t.a) : note.busy && i === note.turns.length - 1 ? SKELETON : ""}</div>`;
          })
          .join("")}</div>
        ${note.error ? `<div class="err" role="alert">${esc(note.error)}<button data-act="retry">Try again</button></div>` : ""}
        ${!asking && !note.busy && !note.error && last.a ? `<div class="meta">${esc(note.engine || engineName)}${note.model ? ` · ${esc(modelName(note.model))}` : ""}</div>` : ""}
      </div>
      <div class="foot"><div class="field"><input placeholder="${asking ? "Ask about this, or press Enter" : note.busy ? "Answering…" : awaitingAnswer(note) ? (mcOf(lastTurn(note).a) ? "Tap an answer, or type your own…" : "Your answer…") : "Follow up…"}" aria-label="${awaitingAnswer(note) ? "Your answer" : "Your question"}" ${note.busy ? "disabled" : ""}><button class="go" data-act="send" aria-label="Ask" ${note.busy ? "disabled" : ""}>${ICON.up}</button></div></div>
      ${
        asking
          ? `<div class="more"><button data-q="Explain this simply.">Explain simply</button><button data-q="Why does this matter?">Why does it matter?</button></div>`
          : !note.busy && !note.error && last.a && !awaitingAnswer(note)
            ? `<div class="more"><button class="quiz" data-act="quiz" title="Check yourself: one question, and Margin marks your answer">✓ Test me</button><button data-q="Explain that more simply.">Simpler</button><button data-q="Is that true? What's the evidence?">Is that true?</button></div>`
            : ""
      }`;
    const input = card.querySelector(".field input");
    input.value = keep;
    const wantAnswer = rec.focusNext && awaitingAnswer(note);
    if (wantAnswer) rec.focusNext = false;
    if (asking || focused || wantAnswer) input.focus({ preventScroll: true });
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
    // you tapped an option: marked right away, no waiting on the AI
    const pick = (k) => {
      const mc = awaitingAnswer(note) && mcOf(lastTurn(note).a);
      const o = mc && mc.opts.find((x) => x.k === k);
      if (!o) return;
      const ok = k === mc.key;
      const right = mc.opts.find((x) => x.k === mc.key);
      const why = mc.why ? ` ${mc.why}` : "";
      note.turns.push({ q: `${k}) ${o.text}`, a: ok ? `✓ Right.${why}` : `✗ Not quite: it's ${right.k}) ${right.text}.${why}`, kind: "check", ok, pick: k, local: true });
      note.tests = [...(note.tests || []).slice(-19), { at: Date.now(), ok }];
      render(note);
      save();
    };
    const ask = (q) => {
      q = norm(q);
      if (note.busy) return;
      const field = card.querySelector(".field input");
      if (field) field.value = "";
      if (!note.turns.length) {
        run(note, q || "Explain this.");
        return;
      }
      if (q && awaitingAnswer(note)) {
        const mc = mcOf(lastTurn(note).a);
        const k = mc && (q.match(/^\(?([a-d])\)?[.)]?$/i) || [])[1];
        if (k) return pick(k.toUpperCase());
        return run(note, q, { kind: "check", ask: CHECK_ASK(q) });
      }
      if (/^(please\s+)?(test|quiz|check)\s+(me|my understanding)(\s+on\s+(this|it|that))?(\s+please)?[.!?]*$/i.test(q)) {
        rec.focusNext = true;
        return run(note, "Test me", { kind: "quiz", ask: QUIZ_ASK(note.kind === "summary" ? "this page" : "this part") });
      }
      if (q) run(note, q);
    };
    card.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act], [data-q]");
      if (!b) return;
      if (b.dataset.q) return ask(b.dataset.q);
      const act = b.dataset.act;
      if (act === "send") return ask(card.querySelector(".field input").value);
      if (act === "pick") return pick(b.dataset.pick);
      if (act === "quiz" && !note.busy) {
        rec.focusNext = true; // the answer box is ready as soon as the question is
        run(note, "Test me", { kind: "quiz", ask: QUIZ_ASK(note.kind === "summary" ? "this page" : "this part") });
        return;
      }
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
    if (!note.turns.length) return; // a question box you closed: nothing to undo
    save();
    clearTimeout(undoTimer);
    toast("Note deleted", 5000, "Undo", () => {
      notes.splice(Math.min(i, notes.length), 0, note);
      note.busy = false;
      anchor(note);
      render(note);
      save();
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
    const r = range || (note.kind === "summary" ? headline() : rangeFor(note.quote, note.before));
    if (rec.range && marks) marks.delete(rec.range);
    rec.range = r;
    if (r && marks && note.kind !== "summary") marks.add(r); // (a summary doesn't highlight the headline)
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
        const block = blockOf(rec.range.commonAncestorContainer).getBoundingClientRect();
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
      if (rec && (!rec.range || !rec.range.startContainer.isConnected) && !rec.retried) {
        rec.retried = true; // a page that redraws itself: look for the text once more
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
    if (quote.length < 2 || quote.length > 4000) return null;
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
    pill.querySelector(".no").onclick = () => {
      hidePill();
      chrome.storage.local
        .get("pageOff")
        .then(({ pageOff }) => chrome.storage.local.set({ pageOff: { ...(pageOff || {}), [location.hostname]: true } }))
        .catch(() => {});
      toast(`Margin won't offer here. Right-click → Ask Margin still works.`, 4500);
    };
  }
  document.addEventListener(
    "mouseup",
    (e) => {
      if (e.button !== 0 || e.composedPath().includes(host)) return;
      setTimeout(() => {
        if (!webOn || !auto || offHere || sensitive()) return;
        const info = selectionInfo();
        if (info) showPill({ ...info, pt: { x: e.clientX, y: e.clientY } });
        else hidePill();
      }, 10);
    },
    true
  );
  document.addEventListener("mousedown", (e) => !e.composedPath().includes(host) && hidePill(), true);
  document.addEventListener("keydown", (e) => e.key === "Escape" && hidePill(), true);
  document.addEventListener("selectionchange", () => pill && !selectionInfo() && hidePill());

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
  // The page's headline, for the summary to sit beside (null: the summary goes top right).
  function headline() {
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
        title: "Summary of this page",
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

  // ---------- one tap: "Summarise" beside an article's headline ----------
  // Only where Margin runs by itself, only on pages that read like an article, never twice.
  let chip = null;
  let articleFor = "";
  let articleSince = 0;
  let isArticle = false;
  function hideChip() {
    if (chip) chip.remove();
    chip = null;
  }
  function articleLike() {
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
      isArticle = paras >= 4 && (/article/i.test(og) || !!document.querySelector("article") || paras >= 8);
    }
    return isArticle;
  }
  function placeChip() {
    const h = webOn && chipOn && auto && !offHere && !CHAT_HOST.test(location.hostname) && !notes.some((n) => n.kind === "summary") && !sensitive() && articleLike() && headline();
    const el = h && h.commonAncestorContainer;
    const lines = el && norm(el.innerText).length >= 12 ? h.getClientRects() : [];
    if (!lines.length) return hideChip();
    if (!chip) {
      paint();
      chip = document.createElement("div");
      chip.className = "sumchip";
      chip.innerHTML = `<button class="ask" title="Summarise this page beside its headline">${ICON.pen}Summarise</button><button class="no" title="Don't show this button" aria-label="Don't show the Summarise button">${ICON.small}</button>`;
      root.append(chip);
      chip.querySelector(".ask").onclick = () => summarise();
      chip.querySelector(".no").onclick = () => {
        hideChip();
        chrome.storage.local.set({ summaryChip: false }).catch(() => {});
        toast("Got it. Margin's toolbar button still summarises any page.", 4500);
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
  addEventListener("resize", () => chip && placeChip(), { passive: true });

  readSettings().then(async () => {
    paint();
    if (!webOn) return applyWeb();
    if (!CHAT_HOST.test(location.hostname)) await loadNotes();
    setTimeout(placeChip, 600);
  });
})();
