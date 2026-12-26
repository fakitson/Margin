// "Open with Margin", on a PDF in the browser's own viewer (Chrome's, Edge's…).
//
// Margin can't reach inside that viewer: it can't see what you highlight there, or where the PDF
// has scrolled to, so a note couldn't sit beside its line. This small button in its corner opens
// the PDF in Margin's viewer instead (src/pdf.js), in the same tab. It's on every PDF from your
// computer, and on websites where Margin may look (background.js decides). On anything that isn't
// a PDF this does nothing at all.
//
// Small and quiet: bottom left, over the browser's page list or the grey beside the page, never
// the text. It says what it does until you've used it a few times; after that it's just Margin's
// pen, and pointing at it shows the words. ✕ hides it on that PDF; Settings turns it off for all.
(() => {
  if (document.contentType !== "application/pdf" || window !== top || window.__marginPdfButton) return;
  window.__marginPdfButton = true;
  if (chrome.extension && chrome.extension.inIncognitoContext) return; // (Margin's viewer can't open in a private window)
  const store = chrome.storage.local;
  const here = location.origin + location.pathname;
  const KNOWN = 3; // after this many times you know what the pen does
  // Never by itself on a bank's or a sign-in site (the same list as page.js), unless you said yes
  // for that very site. Right-click works there too: your call.
  const SENSITIVE_HOST = /bank|banque|banco|sparkasse|raiffeisen|paypal|revolut|klarna|venmo|coinbase|binance|kraken|wellsfargo|americanexpress|capitalone|schwab|fidelity|vanguard|barclays|santander|natwest|1password|bitwarden|lastpass|dashlane|elster|finanzamt|steuer|mychart|(^|[.-])(n26|ing|dkb|comdirect|consorsbank|wise|stripe|cash|chase|citi|amex|hsbc|lloyds|keeper|irs|hmrc|patient|login|signin|auth|accounts|id|sso|secure|checkout|pay|wallet)([.-]|$)/i;
  // is this site one of these ("https://school.example/*", "https://*.school.example/*")?
  const covers = (pattern) => {
    const [, scheme, host] = /^(\*|https?):\/\/([^/]+)\//.exec(pattern) || [];
    return !!host && (scheme === "*" || `${scheme}:` === location.protocol) && (host === "*" || host === location.host || host === location.hostname || (host.startsWith("*.") && `.${location.hostname}`.endsWith(host.slice(1))));
  };
  let el = null;

  async function button() {
    const got = await store.get(["pdfButton", "pdfHidden", "pdfUsed", "pdfOn", "pageOff"]).catch(() => null);
    const onDisk = location.protocol === "file:"; // (a website: only where Margin may look, see syncPdfButton)
    const may = onDisk || (got && (Array.isArray(got.pdfOn) ? got.pdfOn.some(covers) : got.pdfOn === "all" && !SENSITIVE_HOST.test(location.hostname)) && !(got.pageOff || {})[location.hostname]);
    const on = got && may && got.pdfButton !== false && !(got.pdfHidden || {})[here];
    if (!on || el) {
      if (!on && el) el.remove(), (el = null);
      return;
    }
    el = document.createElement("margin-pdf-button");
    el.style.cssText = "all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483647;";
    const kept = await keptHere();
    if (!el) return;
    const words = kept === 1 ? "1 note" : `${kept} notes`;
    const sh = el.attachShadow({ mode: "open" });
    const css = new CSSStyleSheet();
    css.replaceSync(`
.b { display: flex; align-items: center; height: 36px; border-radius: 999px; color: #f5f5f7;
  background: rgba(32,33,36,.82); -webkit-backdrop-filter: saturate(1.5) blur(16px); backdrop-filter: saturate(1.5) blur(16px);
  box-shadow: 0 0 0 .5px rgba(255,255,255,.16), 0 4px 14px rgba(0,0,0,.26);
  font: 600 13px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", system-ui, sans-serif; letter-spacing: -.005em;
  opacity: 0; transform: translateY(6px) scale(.98); transition: opacity .35s ease, transform .45s cubic-bezier(.32,1.28,.54,1); }
.b.in { opacity: 1; transform: none; }
.b.out { opacity: 0; transform: translateY(6px) scale(.96); pointer-events: none; }
button { all: unset; cursor: pointer; display: flex; align-items: center; box-sizing: border-box; -webkit-user-select: none; user-select: none; }
.go { height: 36px; padding: 0 10px; border-radius: 999px; }
.go:focus-visible, .x:focus-visible { outline: 2px solid rgba(233,135,95,.85); outline-offset: 2px; }
.go svg { flex: none; color: #ee8f68; }
.go:active { transform: scale(.97); }
.label { max-width: 0; overflow: hidden; white-space: nowrap; line-height: 18px; opacity: 0; transition: max-width .4s cubic-bezier(.32,1.1,.54,1), opacity .25s ease, margin .4s ease; }
.n { min-width: 16px; height: 16px; padding: 0 4px; margin-left: 5px; border-radius: 999px; background: #c96442; color: #fff; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; box-sizing: border-box; }
.x { width: 0; height: 36px; overflow: hidden; opacity: 0; color: rgba(245,245,247,.62); justify-content: center; border-radius: 999px; transition: width .3s ease, opacity .2s ease; }
.x:hover { color: #fff; }
.b.open .label, .b:hover .label, .b:focus-within .label { max-width: 200px; opacity: 1; margin: 0 2px 0 7px; }
.b.open .x, .b:hover .x, .b:focus-within .x { width: 28px; opacity: 1; }
.b.open .go, .b:hover .go, .b:focus-within .go { padding-right: 4px; }
@media (prefers-reduced-motion: reduce) { .b, .label, .x { transition-duration: .01s; } }
`);
    sh.adoptedStyleSheets = [css];
    const pen = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.8 2.7a1.6 1.6 0 0 1 2.3 2.3L5.6 12.5l-3 .8.8-3z"/><path d="M9.6 3.9l2.5 2.5"/></svg>';
    const cross = '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
    sh.innerHTML = `<div class="b"><button class="go" aria-label="Open with Margin" title="Double-click any line of this PDF, and the answer appears beside it${kept ? ` (you kept ${words} on it)` : ""}">${pen}<span class="label">Open with Margin</span>${kept ? `<span class="n" aria-label="${words} kept">${kept}</span>` : ""}</button><button class="x" aria-label="Hide on this PDF" title="Hide on this PDF">${cross}</button></div>`;
    const b = sh.querySelector(".b");
    const go = sh.querySelector(".go");
    // The background opens it. A click right as that falls asleep would be lost: no word back, so ask again.
    const open = (tries) => {
      let again = () => {
        again = () => {};
        if (tries > 1) open(tries - 1);
      };
      try {
        chrome.runtime.sendMessage({ type: "pdf-open" }).then((done) => (done ? (again = () => {}) : again()), () => again());
        setTimeout(() => again(), 700);
      } catch {
        location.reload(); // (Margin was just updated: this tab still has the old one)
      }
    };
    go.onclick = () => {
      store.set({ pdfUsed: (got.pdfUsed || 0) + 1 }).catch(() => {});
      open(4);
    };
    go.onpointerenter = () => {
      try {
        chrome.runtime.sendMessage({ type: "pdf-soon" }).catch(() => {}); // (wakes Margin's background, so the click is instant)
      } catch {}
    };
    sh.querySelector(".x").onclick = () => {
      b.classList.add("out");
      setTimeout(() => el && el.remove(), 400);
      store
        .get("pdfHidden")
        .then(({ pdfHidden }) => {
          const all = Object.entries({ ...(pdfHidden || {}), [here]: Date.now() }).sort((x, y) => y[1] - x[1]).slice(0, 300);
          return store.set({ pdfHidden: Object.fromEntries(all) });
        })
        .catch(() => {});
    };
    document.documentElement.append(el);
    setTimeout(() => b.classList.add("in"), 300);
    // its words: until you know it. In a narrow window, where they could lie over the page, only for a moment
    if ((got.pdfUsed || 0) < KNOWN) {
      b.classList.add("open");
      if (innerWidth < 1000) setTimeout(() => b.classList.remove("open"), 6000);
    }
  }
  // how many notes you kept on this PDF (a file's are kept under its name and a bit of its fingerprint)
  async function keptHere() {
    try {
      let keys = [`margin-web:${here}`];
      if (location.protocol === "file:") {
        const start = `margin-web:file:///${encodeURIComponent(decodeURIComponent(location.pathname.split("/").pop()))}~`;
        keys = store.getKeys ? (await store.getKeys()).filter((k) => k.startsWith(start)) : [];
      }
      return keys.length ? Object.values(await store.get(keys)).reduce((n, v) => n + ((v && v.notes) || []).length, 0) : 0;
    } catch {
      return 0;
    }
  }
  button();
  // right-click here offers one thing: Open this PDF with Margin (background.js)
  const onTop = () => {
    try {
      if (document.visibilityState === "visible") chrome.runtime.sendMessage({ type: "menu-word", word: "pdf" }).catch(() => {});
    } catch {}
  };
  onTop();
  document.addEventListener("visibilitychange", onTop);
  addEventListener("focus", onTop);
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && (ch.pdfButton || ch.pdfOn || ch.pageOff) && button());
})();
