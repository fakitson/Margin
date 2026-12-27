// Margin notes bar: a small notebook-style index of every note in this chat.
// Docked bottom-right. Collapsed it's a pill ("✎ Margin · 5 notes"); open it's a tray:
// the title, the next useful step when there is one, and your notes, grouped by how well
// you understand them (Focus, Review, not sorted, Got it). Everything else is in its ⋯ menu.
// It only draws; content.js owns the notes and passes actions in. (On a PDF: page.js. No ✎ there, but ↑ ↓
// to go from note to note, and Create your notes.)
// Plain JS, no dependencies. Everything is prefixed mb- so it can't clash.
(() => {
  if (window.MarginBar) return;
  const { dir, composing, plain, swirl } = window.MarginMd;

  const css = `
:where(.mb-bar) button { font: inherit; color: inherit; background: none; border: 0; margin: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.mb-bar {
  position: absolute; right: 16px; bottom: 16px; display: flex; flex-direction: column; align-items: flex-end;
  pointer-events: none; font-size: 13px; line-height: 1.4; color: var(--ink); --mb-red: #c4372c;
  transition: translate .35s cubic-bezier(.3, .7, .2, 1);
}
.dark .mb-bar { --mb-red: #ff7b70; }
.mb-bar[hidden], .mb-bar [hidden] { display: none !important; }
.mb-bar button:focus { outline: none; }
.mb-bar button:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 75%, transparent); outline-offset: 2px; }
.mb-bar svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; display: block; }

/* the round ✎ button: point at it for Turn off / Settings, drag it anywhere.
   It fades back when you're not using it and lights up when you point at it. */
.mb-row { display: flex; align-items: center; gap: 8px; pointer-events: none; transition: opacity .7s ease; }
.mb-idle:not(.mb-busy):not(.mb-has-badge) .mb-row { opacity: .4; }
.mb-left { align-items: flex-start; }
/* (you're writing in a note it lies on: it makes way, and comes back) */
.mb-row.mb-way { opacity: 0 !important; transition-duration: .15s; }
.mb-way * { pointer-events: none !important; }
.mb-penwrap { position: relative; pointer-events: auto; display: inline-flex; }
.mb-dragging, .mb-dragging * { cursor: grabbing !important; }
.mb-dragging .mb-row { opacity: 1; }
.mb-dragging { transition: none; }
.mb-dragging .mb-power { transform: scale(1.12); }
.mb-power {
  pointer-events: auto; position: relative; width: 32px; height: 32px; border-radius: 50%; padding: 0; cursor: pointer; touch-action: none;
  display: inline-flex; align-items: center; justify-content: center; font-size: 14px; line-height: 1;
  background: linear-gradient(160deg, color-mix(in srgb, var(--focus) 82%, #fff) 0%, var(--focus) 60%); color: #fff; box-shadow: 0 0 0 .5px rgba(0,0,0,.12), 0 2px 6px color-mix(in srgb, var(--focus) 35%, transparent), 0 8px 20px rgba(0,0,0,.10);
  transition: background .3s ease, color .3s ease, opacity .3s ease, transform .25s var(--spring), box-shadow .3s ease;
}
.mb-bar .mb-power:hover, .mb-menu-open .mb-power, .mb-bar .mb-power:focus-visible {
  transform: scale(1.08); color: #fff;
  background: linear-gradient(160deg, #ffa477 0%, color-mix(in srgb, var(--focus) 55%, #ff6a2b) 70%);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--focus) 20%, transparent), 0 4px 14px color-mix(in srgb, #ff6a2b 45%, transparent), 0 10px 26px rgba(0,0,0,.12);
}
.mb-bar .mb-power:active { transform: scale(.92); }
.mb-power::after {
  content: ""; position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%;
  background: #34c759; box-shadow: 0 0 0 2px var(--paper); transition: background .3s ease, transform .3s var(--spring);
}
.mb-off .mb-power { background: var(--glass-strong); color: var(--faint); box-shadow: var(--shadow); opacity: .85; }
.mb-off .mb-power::after { background: var(--faint); transform: scale(.8); }
.mb-off .mb-power:hover, .mb-off.mb-menu-open .mb-power { opacity: 1; }

/* the little menu that appears when you point at ✎: one small card, same order wherever ✎ is.
   (.mb-menu is a see-through bridge so the pointer can travel from ✎ to the card.) */
.mb-menu {
  position: absolute; left: 0; bottom: 100%; padding-bottom: 8px;
  opacity: 0; visibility: hidden; transform: translateY(6px) scale(.94); transform-origin: 16px 100%;
  transition: opacity .14s ease, transform .18s var(--ease), visibility 0s linear .18s;
}
.mb-right .mb-menu { left: auto; right: 0; transform-origin: calc(100% - 16px) 100%; }
.mb-top .mb-menu { bottom: auto; top: 100%; padding: 8px 0 0; transform: translateY(-6px) scale(.94); transform-origin: 16px 0; }
.mb-top.mb-right .mb-menu { transform-origin: calc(100% - 16px) 0; }
.mb-menu-open .mb-menu { opacity: 1; visibility: visible; transform: none; transition: opacity .18s ease, transform .34s var(--spring), visibility 0s; }
.mb-menu-card {
  display: flex; flex-direction: column; gap: 1px; min-width: 176px; padding: 5px; border-radius: 14px; box-sizing: border-box;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); box-shadow: var(--shadow-lift);
}
.mb-mi {
  display: flex; align-items: center; gap: 9px; width: 100%; height: 32px; padding: 0 9px; border-radius: 9px; white-space: nowrap; box-sizing: border-box;
  font-size: 13px; font-weight: 500; color: var(--ink); text-align: left; transition: color .12s ease, background-color .12s ease;
}
.mb-kbd { margin-left: auto; padding-left: 14px; color: var(--faint); font-size: 11.5px; font-weight: 500; font-variant-numeric: tabular-nums; transition: color .12s ease; }
.mb-mi .mb-ic { flex: none; width: 16px; height: 16px; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); transition: color .12s ease; }
.mb-mi:hover, .mb-mi:focus-visible { color: var(--focus); background: color-mix(in srgb, var(--focus) 11%, transparent); }
.mb-mi:hover .mb-ic, .mb-mi:focus-visible .mb-ic, .mb-mi:hover .mb-kbd, .mb-mi:focus-visible .mb-kbd { color: var(--focus); }
.mb-bar .mb-mi:focus-visible { outline: none; }
.mb-bar .mb-mi:active { transform: none; background: color-mix(in srgb, var(--focus) 18%, transparent); }

/* quick settings */
.mb-quick {
  pointer-events: auto; position: absolute; right: 0; bottom: calc(100% + 8px); width: min(320px, calc(100vw - 24px)); box-sizing: border-box; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); border-radius: 18px; box-shadow: var(--shadow-lift); padding: 4px 0 6px;
  transform-origin: 85% 100%; opacity: 0; transform: translateY(8px) scale(.96); visibility: hidden;
  transition: opacity .16s ease, transform .2s var(--ease), visibility 0s linear .2s;
}
.mb-quick-open .mb-quick { opacity: 1; transform: none; visibility: visible; transition: opacity .2s ease, transform .38s var(--spring), visibility 0s; }
.mb-qrow { padding: 6px 18px 12px; }
.mb-qlabel { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--ink); margin-bottom: 8px; }
.mb-qsays { margin-top: 8px; font-size: 12px; line-height: 17px; color: var(--muted); }
.mb-qlabel small { font-weight: 400; color: var(--muted); font-size: 11.5px; white-space: nowrap; }
.mb-seg { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 2px; border-radius: 10px; background: var(--chip); }
.mb-seg-thumb {
  position: absolute; top: 2px; bottom: 2px; left: 2px; width: calc((100% - 4px) / var(--n)); border-radius: 8px;
  background: var(--paper); box-shadow: 0 0 0 .5px rgba(0,0,0,.06), 0 1px 3px rgba(0,0,0,.12);
  transform: translateX(calc(var(--i) * 100%)); transition: transform .34s var(--spring);
}
.dark .mb-seg-thumb { background: #55534f; }
.mb-seg button { position: relative; height: 28px; min-width: 0; font-size: 12px; font-weight: 500; color: var(--muted); border-radius: 8px; transition: color .15s ease; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mb-bar .mb-seg button:focus-visible { outline-offset: -2px; }
.mb-seg button:hover { color: var(--ink); }
.mb-seg button[aria-checked="true"] { color: var(--ink); font-weight: 600; }
.mb-bar .mb-seg button:active { transform: none; }
.mb-qswitch { display: flex; align-items: center; justify-content: space-between; gap: 14px; width: 100%; min-height: 40px; padding: 10px 18px 14px; font-size: 12.5px; color: var(--ink); text-align: left; box-sizing: border-box; }
.mb-qst { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mb-qst b { font-weight: 600; }
.mb-qst span { font-size: 12px; line-height: 17px; color: var(--muted); }
.mb-bar .mb-qswitch:focus-visible { outline-offset: -3px; border-radius: 12px; }
.mb-sw { position: relative; flex: none; width: 34px; height: 20px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 16%, transparent); transition: background .2s ease; }
.mb-sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .3s var(--spring); }
.mb-qswitch[aria-checked="true"] .mb-sw { background: #34c759; }
.mb-qswitch[aria-checked="true"] .mb-sw::after { transform: translateX(14px); }
.mb-bar .mb-qswitch:active { transform: none; }
.mb-qfoot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0; padding: 11px 18px 8px; border-top: .5px solid var(--line); font-size: 11.5px; color: var(--muted); }
.mb-qfoot span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mb-qall { flex: none; color: var(--focus); font-weight: 600; font-size: 12px; padding: 3px 7px; margin-right: -7px; border-radius: 7px; }
.mb-qall:hover { background: color-mix(in srgb, var(--focus) 11%, transparent); }

/* when ✎ has been moved to the left or top of the screen, things open the other way */
.mb-left .mb-tray, .mb-left .mb-quick { right: auto; left: 0; transform-origin: 15% 100%; }
.mb-top .mb-tray, .mb-top .mb-quick { bottom: auto; top: calc(100% + 10px); transform-origin: 85% 0; }
.mb-top.mb-left .mb-tray, .mb-top.mb-left .mb-quick { transform-origin: 15% 0; }
.mb-top .mb-tray, .mb-top .mb-quick { transform: translateY(-8px) scale(.96); }
.mb-top.mb-open .mb-tray, .mb-top.mb-quick-open .mb-quick { transform: none; }

/* collapsed pill */
.mb-pill {
  pointer-events: auto; position: relative; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px;
  border-radius: 999px; background: var(--glass-strong); box-shadow: var(--shadow);
  font-size: 12.5px; font-weight: 500; color: var(--muted); white-space: nowrap; user-select: none;
  transition: color .2s ease, box-shadow .2s ease, transform .25s var(--spring);
}
.mb-pill:hover, .mb-open .mb-pill { color: var(--ink); }
.mb-bar .mb-pill:active { transform: scale(.96); }
.mb-pill b { color: var(--focus); font-weight: 650; }
.mb-sep { opacity: .55; }
.mb-caret { display: inline-block; font-size: 9px; margin-left: 1px; opacity: .75; transition: transform .2s ease; }
.mb-open .mb-caret { transform: rotate(180deg); }
.mb-badge {
  display: none; align-items: center; height: 18px; padding: 0 7px; border-radius: 999px; margin-left: 2px;
  background: var(--focus); color: #fff; font-size: 11px; font-weight: 600;
}
.mb-has-badge .mb-badge { display: inline-flex; }
.mb-pulse { display: none; width: 6px; height: 6px; border-radius: 50%; background: var(--focus); animation: mb-pulse 1.1s ease-in-out infinite; }
.mb-busy .mb-pulse { display: inline-block; }
@keyframes mb-pulse { 50% { opacity: .25; } }

/* tray: the title, the next step (when there is one), your notes. Everything else is in ⋯.
   One left edge for all of it: 22px. */
.mb-tray {
  pointer-events: auto; position: absolute; right: 0; bottom: calc(100% + 10px);
  width: min(384px, calc(100vw - 24px)); max-height: min(60vh, calc(100vh - 80px)); box-sizing: border-box;
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); border-radius: 20px; box-shadow: var(--shadow-lift);
  transform-origin: 85% 100%; opacity: 0; transform: translateY(8px) scale(.96); visibility: hidden;
  transition: opacity .16s ease, transform .2s var(--ease), visibility 0s linear .2s;
}
.mb-open .mb-tray { opacity: 1; transform: none; visibility: visible; transition: opacity .2s ease, transform .38s var(--spring), visibility 0s; }

/* one message at a time: what needs you on top; good news as a quiet line at the foot */
.mb-notice {
  flex: none; display: flex; align-items: center; gap: 8px; margin: 12px 12px 0; padding: 10px 10px 10px 14px; border-radius: 12px;
  background: color-mix(in srgb, var(--focus) 10%, var(--paper)); font-size: 12.5px; line-height: 18px; color: var(--ink);
}
.mb-notice-text { flex: 1; min-width: 0; }
.mb-notice-act { flex: none; color: var(--focus); font-weight: 600; font-size: 12.5px; padding: 3px 8px; border-radius: 8px; white-space: nowrap; }
.mb-notice-act:hover { background: color-mix(in srgb, var(--focus) 12%, transparent); }
.mb-notice-x { flex: none; width: 24px; height: 24px; margin-right: -2px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; color: var(--faint); }
.mb-notice-x:hover { background: var(--chip); color: var(--ink); }
.mb-notice-x svg { width: 12px; height: 12px; }
.mb-notice.mb-low { order: 9; margin: 0; padding: 11px 12px 12px 22px; border-radius: 0; background: none; border-top: .5px solid var(--line); color: var(--muted); }

.mb-head { flex: none; display: flex; align-items: flex-start; gap: 2px; padding: 18px 14px 10px 22px; }
.mb-heads { flex: 1; min-width: 0; }
.mb-title { display: block; font-weight: 650; font-size: 16px; line-height: 22px; letter-spacing: -.015em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.mb-sub { margin-top: 2px; font-size: 12.5px; line-height: 18px; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mb-sub b { color: var(--ink); font-weight: 600; }
.mb-prog-txt, .mb-grouped .mb-count { display: none; }
.mb-grouped .mb-prog-txt { display: inline; }
.mb-allgreen .mb-prog-txt { color: var(--mb-got); font-weight: 600; }
.mb-close { width: 30px; height: 30px; margin-top: -4px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); flex: none; transition: color .12s ease, background-color .12s ease; }
.mb-close:hover, .mb-more[aria-expanded="true"] { background: var(--chip); color: var(--ink); }
.mb-streak { flex: none; display: inline-flex; align-items: center; height: 30px; margin-top: -4px; padding: 0 9px; border-radius: 10px; font-size: 12.5px; font-weight: 650; color: var(--ink); font-variant-numeric: tabular-nums; transition: background-color .15s ease, transform .2s var(--spring); }
.mb-streak:hover { background: var(--chip); }
.mb-bar .mb-streak:active { transform: scale(.94); }
.mb-quick .mb-head { align-items: center; padding: 12px 10px 8px 18px; }
.mb-quick .mb-title { flex: 1; }
.mb-quick .mb-close { margin: 0; }

/* progress toward all green: one slim bar in the level colours */
.mb-prog { flex: none; margin: 4px 22px 16px; }
.mb-prog-bar { display: flex; height: 4px; border-radius: 999px; overflow: hidden; background: var(--chip); gap: 2px; }
.mb-prog-bar i { display: block; height: 100%; background: var(--mb-c); transition: flex-grow .4s var(--ease); min-width: 0; }

/* the next step: at most two buttons, and only when there's something to do */
.mb-next { flex: none; display: flex; gap: 8px; padding: 0 22px; }
.mb-revise, .mb-send, .mb-make {
  flex: 1 1 0; min-width: 0; height: 34px; margin-bottom: 16px; padding: 0 12px; border-radius: 11px; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  color: var(--focus); background: color-mix(in srgb, var(--focus) 13%, transparent); transition: background-color .15s ease, transform .2s var(--spring);
}
.mb-next .mb-make { margin-bottom: 0; text-box: trim-both cap alphabetic; }
/* on a PDF: from note to note, beside the pill */
.mb-steps { pointer-events: auto; display: flex; height: 32px; border-radius: 999px; background: var(--glass-strong); box-shadow: var(--shadow); color: var(--muted); }
.mb-bar .mb-steps button { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; transition: color .15s ease, background-color .15s ease; }
.mb-bar .mb-steps button:hover { color: var(--focus); background: color-mix(in srgb, var(--focus) 11%, transparent); }
.mb-revise:hover, .mb-send:hover, .mb-make:hover { background: color-mix(in srgb, var(--focus) 20%, transparent); }
.mb-bar .mb-revise:active, .mb-bar .mb-send:active, .mb-bar .mb-make:active { transform: scale(.97); }
.mb-next .mb-quiet { color: var(--muted); background: var(--chip); }
.mb-next .mb-quiet:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }

/* a study session (IDEAS step 10): one line, only while one is on (or while you name it) */
.mb-sess { flex: none; display: flex; align-items: center; gap: 4px; box-sizing: border-box; margin: 0 14px 14px; padding: 9px 8px 9px 14px; border-radius: 12px; background: var(--chip); font-size: 12.5px; line-height: 18px; color: var(--muted); }
.mb-sess-dot { width: 7px; height: 7px; margin: 0 8px 0 2px; border-radius: 50%; background: #34c759; flex: none; box-shadow: 0 0 0 3px color-mix(in srgb, #34c759 20%, transparent); }
.mb-sess-t { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.mb-sess-name { font-size: 13px; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.mb-sess-n { white-space: nowrap; font-variant-numeric: tabular-nums; }
.mb-sess-act { flex: none; height: 28px; padding: 0 9px; border-radius: 9px; font-size: 12.5px; font-weight: 600; color: var(--focus); white-space: nowrap; transition: color .15s ease, background-color .15s ease; }
.mb-sess-act:hover { background: color-mix(in srgb, var(--focus) 12%, transparent); }
.mb-sess-act.mb-quiet { color: var(--muted); font-weight: 500; }
.mb-sess-act.mb-quiet:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 7%, transparent); }
.mb-sess.mb-typing { padding: 0; background: none; }
.mb-sess-form { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.mb-sess-form input {
  flex: 1; min-width: 0; height: 36px; box-sizing: border-box; padding: 0 12px; border: 0; border-radius: 11px; background: var(--paper); color: var(--ink);
  font: inherit; font-size: 13px; outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus) 45%, transparent);
}
.mb-sess-form input::placeholder { color: var(--muted); }
.mb-sess-go { flex: none; height: 36px; padding: 0 16px; border-radius: 11px; background: var(--focus); color: #fff; font-size: 13px; font-weight: 600; transition: transform .2s var(--spring), opacity .15s ease; }
.mb-sess-go:hover { opacity: .9; }
.mb-bar .mb-sess-go:active { transform: scale(.96); }
/* while a session is on, a small green dot on the pill says so */
.mb-in-session .mb-pill::before { content: ""; width: 6px; height: 6px; margin-left: -3px; border-radius: 50%; background: #34c759; flex: none; }

/* search: once a chat has more notes than you can see at once */
.mb-search { flex: none; position: relative; margin: 0 14px 12px; }
.mb-search svg { position: absolute; left: 12px; top: 50%; width: 14px; height: 14px; margin-top: -7px; color: var(--muted); pointer-events: none; }
.mb-search input {
  width: 100%; box-sizing: border-box; height: 34px; padding: 0 32px 0 35px; border: 0; border-radius: 11px;
  background: var(--chip); color: var(--ink); font: inherit; font-size: 13px; outline: none;
  transition: box-shadow .15s ease, background-color .15s ease;
}
.mb-search input::placeholder { color: var(--muted); }
.mb-search input:focus { background: var(--paper); box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus) 45%, transparent); }
.mb-search input::-webkit-search-cancel-button { display: none; }
.mb-clear {
  position: absolute; right: 7px; top: 50%; width: 22px; height: 22px; margin-top: -11px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center; color: var(--muted);
}
.mb-clear:hover { color: var(--ink); }
.mb-clear svg { position: static; margin: 0; width: 12px; height: 12px; }
.mb-nomatch { padding: 22px 24px 28px; text-align: center; font-size: 13px; color: var(--muted); }

/* groups by level (only once something is sorted), and by topic (only when notes share one) */
.mb-sec + .mb-sec { margin-top: 10px; }
.mb-sec-h { display: none; align-items: center; gap: 6px; min-height: 28px; padding: 2px 6px 2px 12px; font-size: 12px; font-weight: 650; color: var(--muted); }
.mb-grouped .mb-sec-h { display: flex; }
.mb-sec-name { color: color-mix(in srgb, var(--mb-c) 62%, var(--ink)); }
.mb-sec[data-sec="none"] .mb-sec-name { color: inherit; }
.mb-sec-n { font-weight: 500; font-variant-numeric: tabular-nums; opacity: .8; }
.mb-sec-acts { margin-left: auto; display: flex; gap: 4px; }
.mb-sec-act { height: 26px; padding: 0 9px; border-radius: 9px; font-size: 12px; font-weight: 600; color: var(--muted); white-space: nowrap; transition: background-color .15s ease, color .15s ease; }
.mb-sec-act:hover { color: var(--ink); background: var(--chip); }
.mb-sec-act.mb-confirm, .mb-sec-act.mb-confirm:hover { color: #fff; background: #c4372c; }
.mb-topic { display: flex; align-items: center; gap: 6px; min-height: 26px; padding: 8px 6px 2px 12px; font-size: 12px; font-weight: 600; color: var(--muted); }
.mb-topic-n { font-weight: 500; opacity: .7; font-variant-numeric: tabular-nums; }
.mb-topic-send { margin-left: auto; height: 24px; padding: 0 9px; border-radius: 9px; font-size: 12px; font-weight: 600; color: var(--focus); transition: background-color .15s ease; }
.mb-topic-send:hover { background: color-mix(in srgb, var(--focus) 12%, transparent); }

/* Recently deleted, at the bottom of the list */
.mb-trash { margin: 10px 0 0; }
.mb-trash-t { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 0 12px; border-radius: 11px; font-size: 12.5px; color: var(--muted); text-align: left; }
.mb-trash-t:hover { color: var(--ink); background: var(--chip); }
.mb-trash-t .mb-caret2 { width: 12px; font-size: 9px; transition: transform .2s ease; }
.mb-trash-open .mb-trash-t .mb-caret2 { transform: rotate(90deg); }
.mb-trash-list { display: none; }
.mb-trash-open .mb-trash-list { display: block; }
.mb-trow { display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 6px 0 32px; font-size: 12.5px; }
.mb-trow span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
.mb-trow button, .mb-trash-act { font-size: 12px; font-weight: 600; color: var(--focus); padding: 4px 9px; border-radius: 9px; white-space: nowrap; }
.mb-trow button:hover, .mb-trash-act:hover { background: color-mix(in srgb, var(--focus) 12%, transparent); }
.mb-trash-foot { display: flex; gap: 2px; margin: 2px 0 4px 23px; }
.mb-trash-act.mb-trash-empty { color: var(--muted); font-weight: 500; }
.mb-trash-act.mb-confirm, .mb-trash-act.mb-confirm:hover { color: #fff; background: #c4372c; font-weight: 600; }

/* ⋯: everything you can do with your notes. What you do with all of them is on top, in tiles
   side by side; the rest is a line each. It opens over the tray, downwards or upwards, wherever it fits. */
.mb-pop {
  position: absolute; z-index: 2; pointer-events: auto; box-sizing: border-box; min-width: 268px; max-width: calc(100vw - 24px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 6px; border-radius: 16px;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); box-shadow: var(--shadow-lift);
  opacity: 0; visibility: hidden; transform: scale(.94); transform-origin: calc(100% - 18px) 0; transition: opacity .12s ease, transform .16s var(--ease), visibility 0s linear .16s;
}
.mb-pop.mb-up { transform-origin: calc(100% - 18px) 100%; }
.dark .mb-pop { background: rgba(56,55,52,.97); } /* a step lighter than the tray under it */
.mb-more-open .mb-pop { opacity: 1; visibility: visible; transform: none; transition: opacity .14s ease, transform .3s var(--spring), visibility 0s; }
.mb-pop-g:not([hidden]) ~ .mb-pop-g { margin-top: 6px; padding-top: 6px; border-top: .5px solid var(--line); }
.mb-tool {
  display: flex; align-items: center; gap: 12px; width: 100%; height: 34px; box-sizing: border-box; padding: 0 16px 0 12px; border-radius: 11px;
  font-size: 13.5px; font-weight: 500; color: var(--ink); text-align: left; white-space: nowrap; transition: color .12s ease, background-color .12s ease;
}
.mb-tool svg { flex: none; width: 16px; height: 16px; color: var(--muted); transition: color .12s ease; }
.mb-tool:hover, .mb-tool:focus-visible, .mb-tool.mb-done { color: var(--focus); background: color-mix(in srgb, var(--focus) 11%, transparent); }
.mb-tool:hover svg, .mb-tool:focus-visible svg, .mb-tool.mb-done svg { color: var(--focus); }
.mb-bar .mb-tool:focus-visible { outline: none; }
.mb-tiles { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 5px; }
.mb-tiles .mb-tool { flex-direction: column; justify-content: center; gap: 6px; height: 60px; padding: 2px 0 0; border-radius: 11px; font-size: 11.5px; line-height: 14px; background: color-mix(in srgb, var(--ink) 4.5%, transparent); }
.mb-tiles .mb-tool svg { width: 18px; height: 18px; color: var(--ink); }
.mb-tiles .mb-tool:is(:hover, :focus-visible, .mb-done) { background: color-mix(in srgb, var(--focus) 12%, transparent); }
.mb-tiles .mb-tool:is(:hover, :focus-visible, .mb-done) svg { color: var(--focus); }
.mb-bar .mb-tool:active { transform: none; background: color-mix(in srgb, var(--focus) 18%, transparent); }
.mb-bar .mb-tool:disabled { cursor: default; background: none; }
.mb-tool:disabled > * { opacity: .38; }
.mb-bar .mb-tool:disabled:hover, .mb-bar .mb-tool:disabled:hover svg { color: var(--ink); }

/* flashcards: what to do with the file, in three steps (until you say Got it) */
.mb-ch {
  flex: none; position: relative; margin: 0 14px 4px; padding: 14px 16px; border-radius: 14px;
  background: color-mix(in srgb, var(--focus) 7%, var(--paper)); box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--focus) 24%, transparent);
  font-size: 12.5px; line-height: 1.45; color: var(--ink);
}
/* while the steps show they have the list to themselves (✕ or Got it brings it back), and scroll on a short window */
.mb-ch-on .mb-ch { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.mb-ch-on .mb-search, .mb-ch-on .mb-list, .mb-ch-on .mb-nomatch, .mb-ch-on .mb-empty { display: none !important; }
.mb-ch-on .mb-ch { margin-bottom: 14px; }
.mb-ch-top { display: flex; align-items: center; gap: 8px; }
.mb-ch-t { flex: 1; min-width: 0; font-weight: 650; font-size: 13.5px; letter-spacing: -.01em; }
.mb-ch-x { flex: none; width: 24px; height: 24px; margin: -3px -7px -3px 0; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); transition: color .12s ease, background-color .12s ease; }
.mb-ch-x:hover { background: var(--chip); color: var(--ink); }
.mb-ch-what { margin: 2px 0 10px; color: var(--muted); }
.mb-ch-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; counter-reset: mb-step; }
.mb-ch-steps li { display: grid; grid-template-columns: 19px minmax(0, 1fr); column-gap: 9px; counter-increment: mb-step; }
.mb-ch-steps li::before {
  content: counter(mb-step); width: 19px; height: 19px; border-radius: 50%; margin-top: -.5px;
  display: flex; align-items: center; justify-content: center; background: var(--focus); color: #fff; font-size: 11px; font-weight: 650;
}
.mb-ch b { font-weight: 600; }
.mb-ch-file { font-weight: 600; overflow-wrap: anywhere; }
.mb-ch a { color: var(--focus); font-weight: 600; text-decoration: none; border-radius: 4px; }
.mb-ch a:hover { text-decoration: underline; }
.mb-ch a:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 75%, transparent); outline-offset: 2px; }
.mb-ch-more { margin: 10px 0 0; font-size: 11.5px; color: var(--muted); }
.mb-ch-alt { margin: 4px 0 0; font-size: 11.5px; color: var(--muted); }
.mb-ch-foot { display: flex; justify-content: flex-end; gap: 6px; margin-top: 10px; }
.mb-ch-ok, .mb-ch-save { height: 26px; padding: 0 13px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; transition: background-color .15s ease, transform .2s var(--spring); }
.mb-bar .mb-ch-ok { background: var(--focus); color: #fff; }
.mb-bar .mb-ch-ok:hover { background: color-mix(in srgb, var(--focus) 88%, #000); }
.mb-bar .mb-ch-save { color: var(--focus); background: color-mix(in srgb, var(--focus) 10%, var(--chip)); }
.mb-bar .mb-ch-save:hover { background: color-mix(in srgb, var(--focus) 16%, var(--chip)); }
.mb-bar .mb-ch-ok:active, .mb-bar .mb-ch-save:active { transform: scale(.95); }

/* your notes: what you asked, and the line it's on (with colours on, a circle to tick it off) */
.mb-list {
  overflow-y: auto; overscroll-behavior: contain; flex: 1 1 auto; min-height: 0; padding: 0 10px 12px; border-top: .5px solid transparent;
  scrollbar-width: thin; scrollbar-color: var(--line) transparent; transition: border-color .15s ease;
}
.mb-scrolled .mb-list { border-top-color: var(--line); }
.mb-list:empty, .mb-empty-list .mb-list { display: none; }
.mb-item { position: relative; border-radius: 12px; --mb-bg: transparent; }
.mb-item + .mb-item { margin-top: 2px; }
.mb-item:hover, .mb-item:focus-within { --mb-bg: color-mix(in srgb, var(--chip) 60%, var(--paper)); }
.mb-item.mb-focused { --mb-bg: var(--chip); }
.mb-main {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start;
  width: 100%; text-align: start; padding: 10px 12px 11px; border-radius: 12px;
  background: var(--mb-bg); transition: background-color .15s ease;
}
.mb-bar .mb-main:active { transform: none; }
.mb-bar .mb-main:focus-visible { outline-offset: -2px; }
.mb-text { display: contents; }
.mb-q { grid-area: 1 / 1; font-weight: 600; font-size: 13.5px; line-height: 20px; letter-spacing: -.005em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.mb-under { grid-area: 2 / 1 / 3 / -1; display: flex; gap: 12px; margin-top: 2px; font-size: 12.5px; line-height: 18px; color: var(--muted); }
.mb-quote { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mb-quote::before { content: "“"; }
.mb-quote::after { content: "”"; }
.mb-quote:empty, .mb-qs:empty { display: none; }
.mb-quote:empty + .mb-qs { margin-left: 0; }
.mb-qs { flex: none; color: var(--faint); font-variant-numeric: tabular-nums; }
.mb-status { grid-area: 1 / 2; display: flex; margin-left: 12px; align-items: center; gap: 7px; min-height: 20px; font-size: 12px; color: var(--muted); white-space: nowrap; transition: opacity .12s ease; }
.mb-status:empty { display: none; }
.mb-item:hover .mb-status, .mb-item:focus-within .mb-status { opacity: 0; }
.mb-st-busy { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.mb-st-busy .swirl { width: 18px; height: 18px; margin: 0; }
.mb-st-err {
  width: 16px; height: 16px; border-radius: 50%; background: #c4372c; color: #fff; font-weight: 700; font-size: 11px;
  display: inline-flex; align-items: center; justify-content: center;
}
.mb-st-pin { font-size: 11px; }
.mb-key { color: #b7791f; font-size: 12px; }
.mb-hidden .mb-q, .mb-hidden .mb-under { opacity: .55; }
.mb-item.mb-got .mb-q { color: color-mix(in srgb, var(--ink) 66%, transparent); }

/* the circle: tap it when you've got it, as on a to-do list */
.mb-tick { display: none; position: absolute; z-index: 1; left: 6px; top: 5px; width: 30px; height: 30px; place-items: center; border-radius: 50%; }
.mb-ticks .mb-tick { display: grid; }
.mb-ticks .mb-main { padding-left: 42px; }
.mb-tick i { width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; border: 1.5px solid color-mix(in srgb, var(--muted) 55%, transparent); display: grid; place-items: center; transition: background-color .15s ease, border-color .15s ease, transform .25s var(--spring); }
.mb-sorted .mb-tick i { border-color: var(--mb-c); }
.mb-tick svg { width: 11px; height: 11px; stroke-width: 2.4; color: var(--mb-got); opacity: 0; transition: opacity .12s ease; }
.mb-tick:hover i { border-color: var(--mb-got); background: color-mix(in srgb, var(--mb-got) 16%, transparent); }
.mb-tick:hover svg { opacity: 1; }
.mb-tick.mb-on i, .mb-sorted .mb-tick.mb-on i { border-color: var(--mb-got); background: var(--mb-got); }
.mb-tick.mb-on svg { opacity: 1; color: #fff; }
.mb-bar .mb-tick:active { transform: none; }
.mb-bar .mb-tick:active i { transform: scale(.86); }

.mb-acts {
  position: absolute; right: 0; top: 0; bottom: 0; display: flex; align-items: center; padding: 0 8px 0 22px; border-radius: 0 12px 12px 0;
  background: linear-gradient(to right, transparent, var(--mb-bg) 18px); opacity: 0; pointer-events: none; transition: opacity .12s ease;
}
.mb-rtl .mb-acts { left: 0; right: auto; padding: 0 22px 0 8px; border-radius: 12px 0 0 12px; background: linear-gradient(to left, transparent, var(--mb-bg) 18px); } /* (its title ends on the left) */
.mb-ticks .mb-rtl .mb-acts { left: 36px; padding-left: 2px; border-radius: 0; }
.mb-item:hover .mb-acts, .mb-item:focus-within .mb-acts { opacity: 1; pointer-events: auto; }
.mb-act { width: 28px; height: 28px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); }
.mb-act:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
.mb-act svg { width: 14px; height: 14px; }

/* deleting several at once (⋯, Delete…): a circle before each note, and at the foot what to do
   with the ones you picked. Whatever else is in the list waits, where it is. */
.mb-pick-all, .mb-pick-off { display: none; flex: none; align-items: center; height: 30px; margin-top: -4px; padding: 0 9px; border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--focus); white-space: nowrap; transition: color .12s ease, background-color .12s ease; }
.mb-pick-all:hover { background: color-mix(in srgb, var(--focus) 11%, transparent); }
.mb-pick-off { color: var(--muted); font-weight: 500; }
.mb-pick-off:hover { color: var(--ink); background: var(--chip); }
.mb-picking .mb-pick-all, .mb-picking .mb-pick-off { display: inline-flex; }
.mb-picking :is(.mb-more, .mb-shut, .mb-streak, .mb-prog-txt, .mb-prog-stuck, .mb-acts, .mb-tick, .mb-sec-acts, .mb-topic-send) { display: none; }
.mb-picking .mb-count { display: inline; }
.mb-picking :is(.mb-prog, .mb-next, .mb-sess, .mb-notice, .mb-trash) { opacity: .35; pointer-events: none; }
.mb-picking .mb-main { position: relative; padding-left: 42px; }
.mb-picking .mb-main::before, .mb-picking .mb-main::after { content: ""; position: absolute; box-sizing: border-box; }
.mb-picking .mb-main::before { left: 12px; top: 11px; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--muted) 55%, transparent); transition: background-color .15s ease, border-color .15s ease; animation: mb-pick-in .22s var(--ease); }
.mb-picking .mb-main::after { left: 18.5px; top: 14.5px; width: 5px; height: 9px; border: solid #fff; border-width: 0 2px 2px 0; opacity: 0; transform: rotate(45deg) scale(.5); transition: opacity .12s ease, transform .25s var(--spring); }
.mb-picking .mb-main:hover::before { border-color: var(--focus); }
.mb-picking .mb-item { --mb-bg: transparent; }
.mb-picking .mb-item:hover { --mb-bg: color-mix(in srgb, var(--chip) 60%, var(--paper)); }
.mb-picking .mb-item.mb-picked { --mb-bg: color-mix(in srgb, var(--focus) 9%, transparent); }
.mb-picked .mb-main::before { background: var(--focus); border-color: var(--focus); }
.mb-picked .mb-main::after { opacity: 1; transform: rotate(45deg); }
.mb-picking .mb-item .mb-status { opacity: 1; }
.mb-pick-foot { flex: none; display: grid; grid-template-rows: 0fr; visibility: hidden; transition: grid-template-rows .24s var(--ease), visibility 0s linear .24s; }
.mb-picking .mb-pick-foot { grid-template-rows: 1fr; visibility: visible; transition: grid-template-rows .24s var(--ease), visibility 0s; }
.mb-pick-clip { min-height: 0; overflow: hidden; }
.mb-pick-row { display: flex; align-items: center; gap: 8px; padding: 12px 14px 14px; border-top: .5px solid var(--line); }
.mb-pick-row button { height: 36px; padding: 0 14px; border-radius: 11px; font-size: 13px; font-weight: 600; white-space: nowrap; transition: color .15s ease, background-color .15s ease, transform .2s var(--spring); }
.mb-pick-go { flex: 1; color: var(--mb-red); background: color-mix(in srgb, var(--mb-red) 11%, transparent); font-variant-numeric: tabular-nums; }
.mb-pick-go:hover { background: color-mix(in srgb, var(--mb-red) 18%, transparent); }
.mb-pick-go:disabled, .mb-pick-go:disabled:hover { color: var(--faint); background: var(--chip); }
.mb-pick-ask { flex: 1; min-width: 0; padding-left: 8px; font-size: 13px; line-height: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.mb-pick-no { color: var(--ink); background: var(--chip); }
.mb-pick-no:hover { background: color-mix(in srgb, var(--ink) 9%, transparent); }
.mb-bar .mb-pick-yes { color: #fff; background: #c4372c; }
.mb-bar .mb-pick-yes:hover { background: #ad2f25; }
.mb-pick-row:not(.mb-asking) :is(.mb-pick-ask, .mb-pick-no, .mb-pick-yes), .mb-asking .mb-pick-go { display: none; }
/* (the words glide aside for the circles, and back) */
.mb-bar:not(.mb-ticks).mb-picking :is(.mb-q, .mb-under) { animation: mb-aside .24s var(--ease); }
.mb-bar:not(.mb-ticks).mb-picked-off :is(.mb-q, .mb-under) { animation: mb-back .24s var(--ease); }
@keyframes mb-aside { from { transform: translateX(-30px); } }
@keyframes mb-back { from { transform: translateX(30px); } }
@keyframes mb-pick-in { from { opacity: 0; transform: scale(.5); } }

.mb-empty { padding: 14px 30px 32px; text-align: center; }
.mb-empty-icon {
  width: 38px; height: 38px; margin: 0 auto 12px; border-radius: 50%; background: var(--chip); color: var(--focus);
  display: flex; align-items: center; justify-content: center; font-size: 17px;
}
.mb-empty-main { font-size: 14px; line-height: 20px; font-weight: 600; text-wrap: balance; }
.mb-empty-sub { font-size: 12.5px; color: var(--muted); margin-top: 6px; }

.dark .mb-st-err { background: #d9534a; }
.dark .mb-key { color: #d9a441; }

@media (max-width: 480px) {
  .mb-bar { right: 12px; bottom: 12px; }
  .mb-tray, .mb-quick { width: calc(100vw - 24px); }
}
/* the narrowest windows, whatever the computer's font: "Select notes · All · Cancel", and the question above its two buttons */
@media (max-width: 380px) {
  .mb-pick-all .mb-wide { display: none; }
  .mb-pick-all .mb-cap { display: inline-block; }
  .mb-pick-all .mb-cap::first-letter { text-transform: uppercase; }
  .mb-asking { flex-wrap: wrap; }
  .mb-asking .mb-pick-ask { flex: 1 0 100%; padding: 0 2px 2px; }
  .mb-asking :is(.mb-pick-no, .mb-pick-yes) { flex: 1; }
}
/* Windows' high contrast: see ui-css.js */
@media (forced-colors: active) {
  .mb-bar :is(.mb-pill, .mb-power, .mb-tray, .mb-pop, .mb-quick, .mb-menu-card, .mb-pick-row button):not(:focus-visible) { outline: 1px solid CanvasText; outline-offset: -1px; }
  .mb-seg button[aria-checked="true"], .mb-bar :is(.mb-mi, .mb-tool, .mb-main):is(:hover, :focus-visible) { outline: 2px solid Highlight; outline-offset: -2px; }
  .mb-sw, .mb-tick i { forced-color-adjust: none; }
}
@media (prefers-reduced-motion: reduce) {
  .mb-menu, .mb-menu-open .mb-menu, .mb-quick, .mb-quick-open .mb-quick, .mb-seg-thumb, .mb-sw::after { transition: none; }
  .mb-tray, .mb-open .mb-tray, .mb-pop, .mb-more-open .mb-pop, .mb-caret, .mb-main, .mb-acts, .mb-status, .mb-tick i { transition: none; }
  .mb-tray, .mb-pop { transform: none; }
  .mb-pulse { animation-duration: 2.4s; }
  .mb-pick-foot, .mb-picking .mb-pick-foot { transition: none; }
  .mb-bar .mb-main::before, .mb-bar .mb-q, .mb-bar .mb-under { animation: none !important; }
}
`;

  const ICON = {
    eye: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.6 8S4 3.6 8 3.6 14.4 8 14.4 8 12 12.4 8 12.4 1.6 8 1.6 8z"/><circle cx="8" cy="8" r="2"/></svg>',
    eyeOff:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.3 3.8A6.9 6.9 0 0 1 8 3.6C12 3.6 14.4 8 14.4 8a12 12 0 0 1-1.7 2.3M10.2 11.9a5.9 5.9 0 0 1-2.2.5C4 12.4 1.6 8 1.6 8a12.3 12.3 0 0 1 2.6-3.1"/><path d="M2.5 2.5l11 11"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
    bin: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.9 4.5h10.2M6.2 4.5V3.4a.9.9 0 0 1 .9-.9h1.8a.9.9 0 0 1 .9.9v1.1"/><path d="M4.2 4.5l.5 7.7a1.3 1.3 0 0 0 1.3 1.2h4a1.3 1.3 0 0 0 1.3-1.2l.5-7.7M6.8 7.2v3.5M9.2 7.2v3.5"/></svg>',
    power: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2v5.3"/><path d="M4.6 4.4a5 5 0 1 0 6.8 0"/></svg>',
    sliders:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h6M12 4.5h1.5M2.5 11.5h1.5M7.5 11.5h6"/><circle cx="10.2" cy="4.5" r="1.7"/><circle cx="5.8" cy="11.5" r="1.7"/></svg>',
    up: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 9.5L8 6l3.5 3.5"/></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5L8 10l3.5-3.5"/></svg>',
    tick: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4 6.6 11.3 12.5 4.9"/></svg>',
    search: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4L14 14"/></svg>',
    more: '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor" stroke="none"><circle cx="3.1" cy="8" r="1.35"/><circle cx="8" cy="8" r="1.35"/><circle cx="12.9" cy="8" r="1.35"/></g></svg>',
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.6" y="5.6" width="8" height="8" rx="2"/><path d="M10.4 5.6V4.4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1.2"/></svg>',
    share: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 9.6V2.2M5.5 4.6L8 2.1l2.5 2.5"/><path d="M5.2 7H4.3a1.7 1.7 0 0 0-1.7 1.7v3.5a1.7 1.7 0 0 0 1.7 1.7h7.4a1.7 1.7 0 0 0 1.7-1.7V8.7A1.7 1.7 0 0 0 11.7 7h-.9"/></svg>',
    sheet: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.6 2.2h4.6l3.4 3.3v6.8a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 12.3V3.8a1.6 1.6 0 0 1 1.6-1.6z"/><path d="M5.6 7.6h4.6M5.6 10.4h3"/></svg>',
    cards: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="5.4" width="9" height="7.8" rx="1.8"/><path d="M5.2 2.8h6.5a2.1 2.1 0 0 1 2.1 2.1v5.4"/></svg>',
    flag: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.8 14V2.8c2.7-1.3 5 1.3 8.6 0v6.4c-3.6 1.3-5.9-1.3-8.6 0"/></svg>',
    fold: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M5.4 2.6L8 5l2.6-2.4M5.4 13.4L8 11l2.6 2.4"/></svg>',
    unfold: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M5.4 4.8L8 2.4l2.6 2.4M5.4 11.2L8 13.6l2.6-2.4"/></svg>',
    back: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.4 3L2.5 5.9l2.9 2.9"/><path d="M2.8 5.9h6.8a3.6 3.6 0 0 1 0 7.2H6.4"/></svg>',
    session: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.7"/><circle cx="8" cy="8" r="1.9" fill="currentColor" stroke="none"/></svg>',
    folder: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.2 11.7V4.2a1.4 1.4 0 0 1 1.4-1.4h2.5l1.6 1.8h4.7a1.4 1.4 0 0 1 1.4 1.4v5.7a1.4 1.4 0 0 1-1.4 1.4H3.6a1.4 1.4 0 0 1-1.4-1.4z"/></svg>',
  };

  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent || "");
  const KEY_LABEL = () => ({ Control: "Ctrl", Alt: IS_MAC ? "⌥" : "Alt", Shift: "Shift", Meta: IS_MAC ? "⌘" : "Win", off: "Off" });
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, title) {
    const b = el("button", cls, text);
    b.type = "button";
    if (title) b.title = title;
    return b;
  }

  function create(opts) {
    const mount = opts.mount;
    const getNotes = opts.getNotes || (() => []);
    const actions = opts.actions || {};
    const label = opts.label || "Claude";
    const W = { list: "Notes in this chat", pill: `Margin notes for this ${label} chat`, all: "All notes in this chat", copy: "This chat's notes as text, to paste anywhere", del: "Delete (it goes to Recently deleted)", some: "Pick the ones you don't need, or all of them. They go to Recently deleted, so you can get them back", ...opts.words };
    const call = (name, ...args) => {
      try {
        return actions[name] && actions[name](...args);
      } catch (err) {
        console.warn("[Margin bar]", name, err);
      }
    };

    // ---- state (in memory only) ----
    let isOpen = false;
    // Study mode (Settings): off, this is the simple version, just your notes. On, it adds how far
    // you've got, what to revise, sessions, the study sheet… each part only if you picked it.
    const ALL = { on: true, colors: true, quiz: true, cards: true };
    let study = opts.study ? { ...opts.study } : { ...ALL };
    let allHidden = false;
    let allFolded = false; // every note on the page is folded: the button unfolds them
    let notice = null;
    const getLevels = opts.getLevels || (() => []);
    const getTrash = opts.getTrash || (() => []);
    let trashOpen = false;
    let lastTrashSig = null;
    let query = ""; // search text
    let foldable = true; // false while every note is hidden: there is nothing to fold
    let lastSig = null;
    let lastFocusedId = null;
    let notes = [];
    const rows = new Map(); // String(id) -> { row, sig, note }

    // ---- DOM ----
    const bar = el("div", "mb-bar");
    const tray = el("div", "mb-tray");
    tray.setAttribute("role", "dialog");
    tray.setAttribute("aria-label", W.list);

    const noticeBox = el("div", "mb-notice");
    noticeBox.setAttribute("role", "status");
    noticeBox.hidden = true;
    const noticeText = el("span", "mb-notice-text");
    const noticeAct = button("mb-notice-act");
    const noticeX = button("mb-notice-x", null, "Not now");
    noticeX.innerHTML = ICON.x;
    noticeX.setAttribute("aria-label", "Close this message");
    noticeBox.append(noticeText, noticeAct, noticeX);

    // The title, and under it one quiet line: how many notes, or how many of them you've got
    const head = el("div", "mb-head");
    const heads = el("div", "mb-heads");
    const title = el("span", "mb-title", W.list);
    const sub = el("div", "mb-sub");
    const count = el("span", "mb-count");
    const progTxt = el("span", "mb-prog-txt");
    const progStuck = el("span", "mb-prog-stuck");
    sub.append(count, progTxt, progStuck);
    heads.append(title, sub);
    // progress toward all green
    const prog = el("div", "mb-prog");
    const progBar = el("div", "mb-prog-bar");
    prog.append(progBar);
    prog.hidden = true;
    // the next step, only when there is one
    const next = el("div", "mb-next");
    const progRev = button("mb-revise", "Revise", "Test yourself on these notes, one at a time: red ones first, green ones when they're due again");
    // Send to chat: what you got stuck on, as one ready prompt in the main chat box (you check it, then send)
    const progSend = button("mb-send", "Send to chat", "");
    // Create your notes (on a PDF): what you asked and learned, as one page to keep or print
    const makeBtn = button("mb-make", "Create your notes", "Everything you asked on this PDF on one page, to print or save");
    makeBtn.addEventListener("click", () => call("make"));
    next.append(makeBtn, progSend, progRev);
    const moreBtn = button("mb-close mb-more", null, "More");
    moreBtn.innerHTML = ICON.more;
    moreBtn.setAttribute("aria-label", "More: copy, share, fold, settings");
    moreBtn.setAttribute("aria-haspopup", "menu");
    moreBtn.setAttribute("aria-expanded", "false");
    const closeBtn = button("mb-close mb-shut", null, "Close");
    closeBtn.innerHTML = ICON.down;
    closeBtn.setAttribute("aria-label", "Close notes list");
    // Study mode: 🔥 days in a row you've used Margin (from 2). Tap it for a card to share
    const streakBtn = button("mb-streak", "", "");
    streakBtn.hidden = true;
    streakBtn.addEventListener("click", () => call("showCard"));
    let streak = 0;
    function renderStreak() {
      const on = study.on && streak >= 2 && !!actions.showCard;
      streakBtn.hidden = !on;
      if (!on) return;
      streakBtn.textContent = `🔥 ${streak}`;
      streakBtn.title = `${streak} days in a row with Margin. Tap to see how you're doing`;
      streakBtn.setAttribute("aria-label", streakBtn.title);
    }
    // while you pick notes to delete: these two instead
    const pickAll = button("mb-pick-all", "Select all");
    const pickOff = button("mb-pick-off", "Cancel", "Keep them all");
    head.append(heads, streakBtn, moreBtn, pickAll, pickOff, closeBtn);

    // A study session (IDEAS step 10): while one is on, ● its name · its notes, from every chat ·
    // See all · End. Starting one is in ⋯ (a name, then Enter).
    const canSession = !!(actions.startSession && actions.seeSession);
    const sess = el("div", "mb-sess");
    sess.hidden = true;
    const sessDot = el("span", "mb-sess-dot");
    const sessName = el("span", "mb-sess-name");
    const sessN = el("span", "mb-sess-n");
    const sessT = el("span", "mb-sess-t");
    sessT.append(sessName, sessN);
    const sessSee = button("mb-sess-act", "See all", "All this session's notes, from every chat, on one page");
    const sessEnd = button("mb-sess-act mb-quiet", "End", "End this session. Its notes stay where they are");
    const sessForm = el("form", "mb-sess-form");
    const sessIn = el("input");
    sessIn.type = "text";
    sessIn.maxLength = 80;
    sessIn.placeholder = "Name it, like Thermo Chapter 5";
    sessIn.setAttribute("aria-label", "Session name");
    sessIn.spellcheck = false;
    sessIn.autocomplete = "off";
    const sessGo = button("mb-sess-go", "Start");
    sessGo.type = "submit";
    sessForm.append(sessIn, sessGo);
    sess.append(sessDot, sessT, sessSee, sessEnd, sessForm);
    let session = null; // { id, name, count, chats } while one is on
    let sessTyping = false;
    function renderSession() {
      const on = !!session;
      bar.classList.toggle("mb-in-session", on);
      sess.classList.toggle("mb-typing", !on && sessTyping);
      sess.hidden = !canSession || !(on || sessTyping);
      sessForm.hidden = on || !sessTyping;
      for (const e of [sessDot, sessT, sessSee, sessEnd]) e.hidden = !on;
      sessBtn.hidden = !canSession || !study.on || on;
      pill.title = on ? `Margin notes for this ${label} chat · Session: ${session.name}` : `Margin notes for this ${label} chat`;
      if (!on) return;
      sessName.textContent = session.name;
      sessName.title = `Session: ${session.name}`;
      const c = session.count;
      sessN.textContent = `${c} note${c === 1 ? "" : "s"}${session.chats > 1 ? ` in ${session.chats} chats` : ""}`;
      sess.setAttribute("aria-label", `Session on: ${session.name}, ${c} note${c === 1 ? "" : "s"}`);
    }
    function typeSession(v) {
      sessTyping = !!v && !session;
      renderSession();
      if (sessTyping) {
        sessIn.value = "";
        sessIn.focus({ preventScroll: true });
      }
    }
    sessForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = sessIn.value.replace(/\s+/g, " ").trim() || "Study session";
      typeSession(false);
      session = { id: "", name, count: 0, chats: 0 }; // shown right away; the real one follows in a moment
      renderSession();
      call("startSession", name);
    });
    for (const t of ["keydown", "keyup", "keypress"]) sessIn.addEventListener(t, (e) => e.stopPropagation()); // (for Margin only, not the page's shortcuts)
    // clicking away from an empty name puts the field away
    sessIn.addEventListener("blur", () =>
      setTimeout(() => {
        const r = mount.getRootNode();
        if (sessTyping && !sessIn.value.trim() && !sess.contains(r && r.activeElement)) typeSession(false);
      }, 120)
    );
    sessSee.addEventListener("click", () => call("seeSession", session && session.id));
    sessEnd.addEventListener("click", () => {
      const was = session;
      session = null;
      renderSession();
      moreBtn.focus({ preventScroll: true });
      call("endSession", was);
    });

    // ⋯: everything else you can do with your notes. On top, side by side, what you do with all of
    // them (fold, hide, copy, delete); under that a line for each other thing. In the simple version
    // there are two of those; Study mode adds its own.
    const pop = el("div", "mb-pop");
    pop.setAttribute("role", "menu");
    pop.setAttribute("aria-label", "More");
    const tool = (cls, icon, text, hint) => {
      const b = button(`mb-tool ${cls}`, null, hint);
      b.setAttribute("role", "menuitem");
      b.tabIndex = -1;
      b.innerHTML = icon;
      b.append(el("span", null, text));
      return b;
    };
    // (a tile has one word under its sign; its whole name is there for who can't see it)
    const tile = (cls, icon, word, name, hint) => {
      const b = tool(cls, icon, word, hint);
      b.setAttribute("aria-label", name);
      return b;
    };
    const say = (b, text) => {
      if (b.lastChild.textContent !== text) b.lastChild.textContent = text;
    };
    // all the notes of this chat
    const foldBtn = tile("mb-fold", ICON.fold, "Fold", "Fold all notes", "");
    const hideBtn = tile("mb-hide", ICON.eyeOff, "Hide", "Hide all notes", "");
    const copyBtn = tile("mb-copy", ICON.copy, "Copy", "Copy all notes", W.copy);
    const delBtn = tile("mb-del-some", ICON.bin, "Delete…", "Delete notes…", W.some);
    const tidyBtn = tool("mb-tidy", ICON.back, "Put notes back", "Every note back beside its line, folded except the newest");
    // take them with you
    const shareBtn = tool("mb-share", ICON.share, "Share a summary", "This chat's notes as a short summary for your group: the line, your question, the key answer. Copy it or save it");
    const sheetBtn = tool("mb-sheet", ICON.sheet, "Study sheet to print", "This chat's notes on one printable page: key ideas first, then what you're stuck on (print it, or save it as a PDF)");
    const cardsBtn = tool("mb-cards", ICON.cards, "Flashcards for Anki", "Save your notes from every chat as flashcards for Anki, the free flashcard app: one card per note");
    const stuckBtn = tool("mb-stuck", ICON.flag, "What I'm stuck on, as a file", "Download what you got stuck on as a file, with a ready-made prompt: drop it into this chat or any AI");
    // beyond this chat (saving every note as one file is on that page)
    const allBtn = tool("mb-all", ICON.folder, "Notes from all chats", "Every note from every chat, in folders by subject, on one page");
    const sessBtn = tool("mb-sess-start", ICON.session, "Start a study session", "Name what you're working on. Every note you make after that, in any chat on any AI, goes into it until you end it");
    const setBtn = tool("mb-set", ICON.sliders, "Settings", "");
    const popGroups = [
      [foldBtn, hideBtn, copyBtn, delBtn],
      [tidyBtn, shareBtn, sheetBtn, cardsBtn, stuckBtn, sessBtn],
      [allBtn, setBtn],
    ].map((items) => {
      const g = el("div", "mb-pop-g");
      g.setAttribute("role", "group");
      if (items.includes(foldBtn)) (g.classList.add("mb-tiles"), g.setAttribute("aria-label", W.all));
      g.append(...items);
      pop.append(g);
      return { g, items };
    });

    // Flashcards are for Anki, which most people have never heard of: once the file is saved,
    // three short steps say what it is and what to do with the file. "Got it" puts them away for good
    // (saving again then just says so, with a How? that brings them back).
    const cardHelp = el("div", "mb-ch");
    cardHelp.setAttribute("role", "group");
    cardHelp.setAttribute("aria-label", "How to use your flashcards");
    cardHelp.hidden = true;
    const chTitle = el("span", "mb-ch-t");
    chTitle.setAttribute("aria-live", "polite");
    const chClose = button("mb-ch-x", null, "Close");
    chClose.innerHTML = ICON.x;
    chClose.setAttribute("aria-label", "Close");
    const chTop = el("div", "mb-ch-top");
    chTop.append(chTitle, chClose);
    const chWhat = el("p", "mb-ch-what");
    const chSteps = el("ol", "mb-ch-steps");
    const link = (text, href) => {
      const a = el("a", null, text);
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      return a;
    };
    const chMore = el("p", "mb-ch-more", "Phone: AnkiDroid (free), AnkiMobile on iPhone (paid), or AnkiWeb in a browser (free).");
    const chAlt = el("p", "mb-ch-alt");
    chAlt.append("No Anki? ", el("b", null, "Revise"), " does it right here: it tests you on notes when they're due.");
    const chFoot = el("div", "mb-ch-foot");
    const chSave = button("mb-ch-save", "Save flashcards ↓", "Save your notes from every chat as a flashcards file");
    const chOk = button("mb-ch-ok", "Got it", "Don't show these steps again");
    chFoot.append(chSave, chOk);
    cardHelp.append(chTop, chWhat, chSteps, chMore, chAlt, chFoot);
    let cardInfo = null; // the last file saved: { count, file }
    function showCardsHelp(info) {
      if (info && info.file) cardInfo = info;
      const c = cardInfo;
      chTitle.textContent = c ? `${c.count} flashcard${c.count === 1 ? "" : "s"} saved` : "Flashcards for Anki";
      chWhat.textContent = `${c ? "They're for Anki," : "Anki is"} a free flashcard app that shows each card again just before you'd forget it.`;
      chSteps.textContent = "";
      const step = (...parts) => {
        const li = el("li");
        const span = el("span"); // one grid cell beside the number
        span.append(...parts);
        li.append(span);
        return li;
      };
      const s1 = step(link("Get Anki", "https://apps.ankiweb.net"), ", free for your computer.");
      const s2 = step("In Anki: ", el("b", null, "File → Import"), ", and pick ", ...(c ? [el("span", "mb-ch-file", c.file), " (in Downloads)."] : ["the ", el("span", "mb-ch-file", "Margin flashcards"), " file (in Downloads)."]));
      const s3 = step("Click ", el("b", null, "Import"), ", then open the ", el("b", null, "Margin"), " deck and tap ", el("b", null, "Study Now"), ".");
      chSteps.append(s1, s2, s3);
      chSave.hidden = !!c;
      chAlt.hidden = !study.quiz; // (Revise is only there with Test me on)
      cardHelp.hidden = false;
      bar.classList.add("mb-ch-on");
      if (!isOpen) setOpen(true);
    }
    function hideCardsHelp(done) {
      if (cardHelp.hidden) return;
      const back = focusInside() && cardHelp.contains(shadowRoot().activeElement);
      cardHelp.hidden = true;
      bar.classList.remove("mb-ch-on");
      if (done) call("cardsHelpDone");
      if (back) moreBtn.focus({ preventScroll: true });
    }

    const searchBox = el("div", "mb-search");
    searchBox.innerHTML = ICON.search;
    const searchIn = el("input");
    searchIn.type = "search";
    searchIn.placeholder = "Search notes";
    searchIn.setAttribute("aria-label", "Search notes");
    searchIn.spellcheck = false;
    searchIn.autocomplete = "off";
    const clearBtn = button("mb-clear", null, "Clear search");
    clearBtn.innerHTML = ICON.x;
    clearBtn.setAttribute("aria-label", "Clear search");
    clearBtn.hidden = true;
    searchBox.append(searchIn, clearBtn);
    searchBox.hidden = true;
    const SEARCH_FROM = 8; // notes in a chat before the search field shows (fewer, you see them all)

    const nomatch = el("div", "mb-nomatch");
    nomatch.hidden = true;

    const list = el("div", "mb-list");

    const empty = el("div", "mb-empty");
    empty.append(
      el("div", "mb-empty-icon", "✎"),
      el("div", "mb-empty-main", "Double-click any line of an answer to ask about it"),
      el("div", "mb-empty-sub", "Your notes will be listed here.")
    );

    // the list: one section per level, in the order you'd work through them
    const SECS = ["focus", "review", "none", "got"];
    const secs = new Map();
    for (const key of SECS) {
      const sec = el("div", "mb-sec");
      sec.dataset.sec = key;
      const h = el("div", "mb-sec-h");
      const name = el("span", "mb-sec-name");
      const n = el("span", "mb-sec-n");
      const acts = el("span", "mb-sec-acts");
      h.append(name, n, acts);
      const rowsEl = el("div", "mb-sec-rows");
      rowsEl.setAttribute("role", "list");
      sec.append(h, rowsEl);
      sec.hidden = true;
      list.append(sec);
      secs.set(key, { sec, h, name, n, acts, rowsEl, actSig: null });
    }
    const trash = el("div", "mb-trash");
    const trashT = button("mb-trash-t");
    const trashList = el("div", "mb-trash-list");
    trash.append(trashT, trashList);
    trash.hidden = true;
    list.append(trash);

    // ...and what to do with them, at the foot. Every note of the chat: it asks once.
    const pickFoot = el("div", "mb-pick-foot");
    const pickRow = el("div", "mb-pick-row");
    const pickGo = button("mb-pick-go");
    const pickAsk = el("span", "mb-pick-ask");
    pickAsk.setAttribute("role", "status");
    const pickNo = button("mb-pick-no", "Keep them");
    const pickYes = button("mb-pick-yes", "Delete all");
    pickRow.append(pickGo, pickAsk, pickNo, pickYes);
    pickFoot.append(el("div", "mb-pick-clip"));
    pickFoot.firstChild.append(pickRow);
    pickFoot.inert = true;

    tray.append(noticeBox, head, prog, next, sess, searchBox, cardHelp, list, nomatch, empty, pickFoot);

    const pill = button("mb-pill");
    pill.setAttribute("aria-expanded", "false");
    pill.setAttribute("aria-haspopup", "dialog");
    pill.title = W.pill;
    const pillText = el("span", "mb-pill-text");
    const pulse = el("span", "mb-pulse");
    pulse.title = "Answering…";
    const badge = el("span", "mb-badge");
    const caret = el("span", "mb-caret", "▴");
    pill.append(pillText, pulse, badge, caret);

    const power = button("mb-power", "✎");
    power.setAttribute("aria-haspopup", "menu");
    power.setAttribute("aria-expanded", "false");
    const menu = el("div", "mb-menu");
    menu.setAttribute("role", "menu");
    const miPower = button("mb-mi mb-mi-power");
    miPower.setAttribute("role", "menuitem");
    const miSet = button("mb-mi mb-mi-set");
    miSet.setAttribute("role", "menuitem");
    miSet.innerHTML = `<span class="mb-ic">${ICON.sliders}</span>Settings`;
    miSet.title = "Answer length, shortcut, Study mode";
    const menuCard = el("div", "mb-menu-card");
    menuCard.append(miPower, miSet);
    menu.append(menuCard);
    const penWrap = el("div", "mb-penwrap");
    penWrap.append(menu, power);
    const row = el("div", "mb-row");
    row.append(penWrap, pill);
    penWrap.hidden = !actions.setOn;
    if (actions.step) {
      const steps = el("div", "mb-steps");
      for (const [cls, icon, name, by] of [["mb-prev", ICON.up, "Previous note", -1], ["mb-nextn", ICON.down, "Next note", 1]]) {
        const b = button(cls, null, name);
        b.innerHTML = icon;
        b.setAttribute("aria-label", name);
        b.addEventListener("click", () => call("step", by));
        steps.append(b);
      }
      row.append(steps);
    }

    // quick settings: the model, how detailed answers are, colours
    const quick = el("div", "mb-quick");
    quick.setAttribute("role", "dialog");
    quick.setAttribute("aria-label", "Margin settings");
    bar.append(tray, pop, quick, row);
    let off = false;
    function renderPower() {
      bar.classList.toggle("mb-off", off);
      const t = off ? `Margin is off on ${label}. Your notes stay. Drag to move` : `Margin. Drag to move`;
      power.title = t;
      power.setAttribute("aria-label", off ? `Margin (off on ${label})` : "Margin");
      let key = "";
      try {
        const p = opts.getPrefs && opts.getPrefs();
        key = p && p.toggleKey && p.toggleKey !== "off" ? KEY_LABEL()[p.toggleKey] || p.toggleKey : "";
      } catch (_) {} // (settings not loaded yet)
      miPower.innerHTML = `<span class="mb-ic">${ICON.power}</span>${off ? "Turn on" : "Turn off"}`;
      if (key) {
        const k = el("span", "mb-kbd", `${key} ×2`);
        k.title = `Double-tap ${key}`;
        miPower.append(k);
      }
      miPower.title = (off ? `Turn Margin back on on ${label}` : `Turn Margin off on ${label}: no highlighting, no double-click. Your notes stay`) + (key ? `. Shortcut: double-tap ${key}` : "");
    }
    renderPower();
    mount.appendChild(bar);

    // ---- in a narrow window it can lie on the note you're writing in, over the arrow that sends it ----
    let wayTimer = 0;
    function makeWay() {
      clearTimeout(wayTimer);
      if (!bar.isConnected) return;
      const at = bar.getRootNode().activeElement;
      const card = at && !bar.contains(at) && at.matches("input, textarea") && at.closest(".card");
      const [a, b] = card ? [card.getBoundingClientRect(), restAt()] : [];
      const inTheWay = !!card && !drag && !bar.matches(".mb-open, .mb-menu-open, .mb-more-open, .mb-quick-open") && a.right > b.left - 4 && a.left < b.right + 4 && a.bottom > b.top - 4 && a.top < b.bottom + 4;
      row.classList.toggle("mb-way", inTheWay);
      if (card) wayTimer = setTimeout(makeWay, 150); // (the page scrolls, the note grows)
    }
    mount.getRootNode().addEventListener("focusin", makeWay);
    mount.getRootNode().addEventListener("focusout", () => (clearTimeout(wayTimer), (wayTimer = setTimeout(makeWay, 200))));

    // ---- ...or over something you can press in the note you're using: then it waits beside that note ----
    let aside = 0; // how far it has gone
    let asideTimers = [];
    // where it is when it hasn't gone anywhere
    function restAt() {
      const b = row.getBoundingClientRect();
      const now = parseFloat(getComputedStyle(bar).translate) || 0; // (it may still be gliding)
      return { left: b.left - now, right: b.right - now, top: b.top, bottom: b.bottom, width: b.width };
    }
    const meet = (a, b, by = 0) => a.right > b.left - by && a.left < b.right + by && a.bottom > b.top - by && a.top < b.bottom + by;
    function goAside() {
      if (!bar.isConnected || document.hidden || drag) return;
      // (you're at it: it stays where it is)
      if (pointerIn || bar.matches(".mb-open, .mb-menu-open, .mb-more-open, .mb-quick-open") || bar.querySelector(":focus-visible")) return;
      const card = mount.getRootNode().querySelector(".card:is(.on, .focus):not(.big)");
      let to = 0;
      const b = card && restAt();
      const c = b && b.width && card.getBoundingClientRect();
      if (c && meet(c, b, 4) && [...card.querySelectorAll("button, textarea, input, a, .title")].some((x) => {
        const r = x.getBoundingClientRect();
        if (!r.width || !meet(r, b)) return false;
        // (what the site's own bars cut off can't be pressed anyway)
        const mid = (lo, hi, lo2, hi2) => (Math.max(lo, lo2) + Math.min(hi, hi2)) / 2;
        return mount.getRootNode().elementsFromPoint(mid(r.left, r.right, b.left, b.right), mid(r.top, r.bottom, b.top, b.bottom)).some((e) => x.contains(e));
      })) {
        const left = bar.classList.contains("mb-left");
        to = Math.round(left ? c.right + 10 - b.left : c.left - 10 - b.right);
        const at = { left: b.left + to, right: b.right + to, top: b.top, bottom: b.bottom };
        const box = opts.box && opts.box();
        if (at.left < 8 || at.right > innerWidth - 8 || (box && box.width && meet(at, box))) to = 0; // (no room there)
      }
      if (to !== aside) bar.style.translate = (aside = to) ? `${to}px 0` : "";
      if (card && card.matches(".busy")) lookAgain(); // (it's still growing)
    }
    // (a press, a scroll: once it's done, and once the note has its new height)
    function lookAgain() {
      asideTimers.forEach(clearTimeout);
      asideTimers = [250, 700].map((ms) => setTimeout(goAside, ms));
    }
    for (const t of ["click", "scroll", "resize", "keyup"]) window.addEventListener(t, lookAgain, { capture: true, passive: true });

    // ---- the ✎ menu: appears when you point at ✎ (or click it) ----
    let menuOpen = false;
    let menuPinned = false;
    let menuTimer = 0;
    function setMenu(v, pinned) {
      clearTimeout(menuTimer);
      menuPinned = v && !!pinned;
      if (v === menuOpen) return;
      if (v) renderPower();
      menuOpen = v;
      bar.classList.toggle("mb-menu-open", v);
      power.setAttribute("aria-expanded", String(v));
      wake();
    }
    penWrap.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "touch" || drag) return;
      clearTimeout(menuTimer);
      if (!menuOpen) menuTimer = setTimeout(() => !drag && setMenu(true), 70);
    });
    penWrap.addEventListener("pointerleave", () => {
      clearTimeout(menuTimer);
      if (menuOpen && !menuPinned) menuTimer = setTimeout(() => setMenu(false), 320);
    });
    power.addEventListener("click", () => {
      if (justDragged) return;
      if (menuOpen && menuPinned) setMenu(false);
      else {
        setMenu(true, true);
        if (document.activeElement && power.matches(":focus-visible")) miPower.focus({ preventScroll: true });
      }
    });
    miPower.addEventListener("click", () => {
      const turnOn = off;
      off = !off; // show it right away; the page catches up in a moment
      setMenu(false);
      renderPower();
      call("setOn", turnOn);
    });
    miSet.addEventListener("click", () => {
      setMenu(false);
      setQuick(!quickOpen);
    });
    menu.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      (document.activeElement === miPower ? miSet : miPower).focus();
    });

    // ---- ⋯ ----
    let popOpen = false;
    const popItems = () => [...pop.querySelectorAll(".mb-tool:not([hidden]):not(:disabled)")];
    function renderPop() {
      const any = notes.length > 0;
      const has = (name) => !!actions[name];
      copyBtn.hidden = !any || !has("exportMarkdown");
      shareBtn.hidden = !any || !study.on || !has("shareFindings");
      sheetBtn.hidden = !any || !study.on || !has("studySheet");
      cardsBtn.hidden = !study.on || !study.cards || !has("exportCards");
      stuckBtn.hidden = !study.on || !has("stuckFile") || !notes.some((n) => n.stuck);
      foldBtn.hidden = !any;
      hideBtn.hidden = !any || !has("setAllHidden");
      delBtn.hidden = !any || !has("removeMany");
      tidyBtn.hidden = !notes.some((n) => n.moved);
      allBtn.hidden = !has("allNotes");
      sessBtn.hidden = !canSession || !study.on || !!session;
      setBtn.hidden = !has("settings");
      for (const { g, items } of popGroups) g.hidden = items.every((b) => b.hidden);
    }
    function setPop(v, how) {
      v = !!v;
      if (v === popOpen) return;
      popOpen = v;
      clearTimeout(doneTimer);
      if (v) {
        if (undone) undone();
        renderPop();
        placePop();
      }
      bar.classList.toggle("mb-more-open", v);
      moreBtn.setAttribute("aria-expanded", String(v));
      if (v && how === "keyboard") (popItems()[0] || moreBtn).focus({ preventScroll: true });
    }
    // Under ⋯, or over it when there's no room below; never past the window's edges.
    function placePop() {
      const b = bar.getBoundingClientRect();
      const m = moreBtn.getBoundingClientRect();
      pop.style.maxHeight = "";
      const h = pop.offsetHeight;
      const w = pop.offsetWidth;
      const below = innerHeight - m.bottom - 6 - 8;
      const above = m.top - 6 - 8;
      const up = h > below && above > below;
      const room = Math.max(120, up ? above : below);
      pop.classList.toggle("mb-up", up);
      pop.style.maxHeight = `${Math.floor(room)}px`;
      const hh = Math.min(h, room);
      const left = Math.max(8, Math.min(m.right + 6 - w, innerWidth - w - 8));
      const top = up ? m.top - 6 - hh : m.bottom + 6;
      Object.assign(pop.style, { left: `${Math.round(left - b.left)}px`, top: `${Math.round(top - b.top)}px` });
    }
    // it says it's done, then gets out of the way (its own name is back when you open ⋯ again)
    let doneTimer = 0;
    let undone = null;
    function popDone(b, text, ok = true) {
      clearTimeout(doneTimer);
      if (undone) undone();
      const was = b.lastChild.textContent;
      const name = b.getAttribute("aria-label");
      const icon = b.firstElementChild.outerHTML;
      say(b, text);
      if (name) b.setAttribute("aria-label", text);
      b.classList.toggle("mb-done", ok);
      if (ok) b.firstElementChild.outerHTML = ICON.tick;
      undone = () => {
        undone = null;
        say(b, was);
        if (name) b.setAttribute("aria-label", name);
        b.classList.remove("mb-done");
        if (ok) b.firstElementChild.outerHTML = icon;
      };
      doneTimer = setTimeout(() => setPop(false), 1100);
    }
    moreBtn.addEventListener("click", (e) => setPop(!popOpen, e.detail === 0 ? "keyboard" : "mouse"));
    pop.addEventListener("keydown", (e) => {
      const all = popItems();
      const i = all.indexOf(e.target.closest(".mb-tool"));
      const n = all.filter((b) => popGroups[0].items.includes(b)).length; // the tiles: ← → between them, ↑ ↓ past them
      const down = i < n ? n : i + 1;
      const up = i < n ? all.length - 1 : i === n ? 0 : i - 1;
      const to = { ArrowDown: down, ArrowUp: up, ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to === undefined || !all.length) return;
      e.preventDefault();
      e.stopPropagation();
      all[(to + all.length) % all.length].focus({ preventScroll: false });
    });
    // clicking anywhere else in the panel puts it away
    tray.addEventListener("pointerdown", (e) => popOpen && !moreBtn.contains(e.target) && setPop(false), true);

    // ---- quick settings ----
    let quickOpen = false;
    const models = Array.isArray(opts.models) && opts.models.length ? opts.models : null;
    const LEN_NAMES = ["Brief", "Normal", "Detailed"];
    const LEN_SAYS = ["One or two sentences. Tap More detail for more.", "A few sentences, more if the question needs it.", "Step by step, with an example when it helps."];
    const KEYS = ["Control", "Alt", "Shift", "Meta", "off"];
    function seg(name, items, current, onPick) {
      const s = el("div", "mb-seg");
      s.setAttribute("role", "radiogroup");
      s.setAttribute("aria-label", name);
      const thumb = el("span", "mb-seg-thumb");
      s.append(thumb);
      const set = (i) => {
        s.style.setProperty("--n", items.length);
        s.style.setProperty("--i", Math.max(0, i));
        [...s.querySelectorAll("button")].forEach((b, j) => b.setAttribute("aria-checked", String(j === i)));
      };
      items.forEach((it, i) => {
        const b = button("", it.name, it.hint);
        b.setAttribute("role", "radio");
        b.addEventListener("click", () => {
          set(i);
          onPick(it.id);
        });
        s.append(b);
      });
      set(items.findIndex((it) => it.id === current));
      return s;
    }
    function renderQuick() {
      const p = (opts.getPrefs && opts.getPrefs()) || {};
      quick.textContent = "";
      const head = el("div", "mb-head");
      const x = button("mb-close", null, "Close");
      x.innerHTML = ICON.x;
      x.setAttribute("aria-label", "Close settings");
      x.addEventListener("click", () => setQuick(false));
      head.append(el("span", "mb-title", "Settings"), x);
      quick.append(head);
      // what you'd change first: how long answers are, with what that means in plain words
      const row = (cls, name, hint, control) => {
        const r = el("div", `mb-qrow ${cls}`);
        const l = el("div", "mb-qlabel", name);
        if (hint) l.append(el("small", null, hint));
        r.append(l, control);
        quick.append(r);
        return r;
      };
      const len = Number.isInteger(p.length) ? p.length : 0;
      const says = el("div", "mb-qsays", LEN_SAYS[len]);
      row("mb-qlen", "Answer length", "", seg("Answer length", LEN_NAMES.map((n, i) => ({ id: i, name: n, hint: LEN_SAYS[i] })), len, (v) => {
        says.textContent = LEN_SAYS[v];
        call("setPref", "length", v);
      })).append(says);
      if (models) row("mb-qmodel", "Model", "for new notes", seg("Model", models, p.model || "", (v) => call("setPref", "model", v)));
      const names = KEY_LABEL();
      row("mb-qkey", "Turn Margin on or off", "double-tap a key", seg("On/off shortcut", KEYS.map((k) => ({ id: k, name: names[k] || "Off", hint: k === "off" ? "No shortcut" : `Double-tap ${names[k]} to turn Margin on or off` })), p.toggleKey || "Shift", (v) => {
        call("setPref", "toggleKey", v);
        setTimeout(renderQuick, 0); // the notes shortcut may have moved to another key
      }));
      // everything for studying, behind one switch
      const sw = button("mb-qswitch");
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", String(!!p.study));
      const st = el("span", "mb-qst");
      st.append(el("b", null, "Study mode"), el("span", null, "Colours, Test me, flashcards and study sheets"));
      sw.append(st, el("span", "mb-sw"));
      sw.addEventListener("click", () => {
        const on = sw.getAttribute("aria-checked") !== "true";
        sw.setAttribute("aria-checked", String(on));
        call("setPref", "studyMode", on);
      });
      quick.append(sw);
      const foot = el("div", "mb-qfoot");
      const all = button("mb-qall", "All settings");
      all.addEventListener("click", () => {
        setQuick(false);
        call("settings");
      });
      foot.append(el("span", null, p.hint || ""), all);
      quick.append(foot);
    }
    function setQuick(v) {
      v = !!v;
      if (v === quickOpen) return;
      quickOpen = v;
      if (v) {
        setOpen(false);
        renderQuick();
        fit(quick);
      }
      bar.classList.toggle("mb-quick-open", v);
      wake();
    }

    // Keep a panel inside the window wherever ✎ has been dragged: it opens toward the
    // middle of the screen, is never taller than the room it has, and slides sideways if needed.
    function fit(panel) {
      const r = bar.getBoundingClientRect();
      const top = bar.classList.contains("mb-top");
      const room = Math.floor((top ? innerHeight - r.bottom : r.top) - 8 - 12);
      const cap = panel === tray ? innerHeight * 0.6 : Infinity;
      panel.style.maxHeight = `${Math.max(140, Math.min(cap, room))}px`;
      const w = panel.offsetWidth;
      let dx = 0;
      if (bar.classList.contains("mb-left")) dx = Math.min(0, innerWidth - 12 - w - r.left);
      else dx = Math.max(0, 12 - (r.right - w));
      panel.style.translate = dx ? `${Math.round(dx)}px 0` : "";
    }

    // ---- drag ✎ anywhere; it remembers where ----
    let drag = null;
    let justDragged = false;
    let pos = null; // { h: "l"|"r", x, v: "t"|"b", y, vw: the window's width when you put it there }
    function applyPos() {
      const s = bar.style;
      if (!pos) {
        s.left = s.top = s.right = s.bottom = "";
        bar.classList.remove("mb-left", "mb-top");
        bar.classList.add("mb-right");
        offTheBox();
        return;
      }
      const x = Math.max(4, Math.min(pos.x, innerWidth - 44));
      const y = Math.max(4, Math.min(pos.y, innerHeight - 44));
      s.left = pos.h === "l" ? `${x}px` : "auto";
      s.right = pos.h === "r" ? `${x}px` : "auto";
      s.top = pos.v === "t" ? `${y}px` : "auto";
      s.bottom = pos.v === "b" ? `${y}px` : "auto";
      bar.classList.toggle("mb-left", pos.h === "l");
      bar.classList.toggle("mb-right", pos.h === "r");
      bar.classList.toggle("mb-top", pos.v === "t");
    }
    // After the window changes size, ✎ must not end up on top of the answer text:
    // move it into the nearest side gutter, or back to its corner (the saved spot is kept).
    function keepOffText() {
      if (!pos || !opts.avoid) return;
      // you put it there in a window this size (split screen too): it stays exactly there
      if (pos.vw && Math.abs(innerWidth - pos.vw) < 40) return;
      let a = null;
      try {
        a = opts.avoid();
      } catch (_) {}
      const r = row.getBoundingClientRect();
      if (!a || !r.width || r.right <= a.left || r.left >= a.right || r.bottom <= a.top || r.top >= a.bottom) return;
      const s = bar.style;
      if (innerWidth - a.right - r.width - 12 >= 4) Object.assign(s, { left: "auto", right: "12px" });
      else if (a.left - r.width - 12 >= 4) Object.assign(s, { left: "12px", right: "auto" });
      else {
        Object.assign(s, { left: "", top: "", right: "", bottom: "" });
        bar.classList.remove("mb-left", "mb-top");
        bar.classList.add("mb-right");
        offTheBox(true); // back in its corner: off the message box there too
        return;
      }
      bar.classList.toggle("mb-left", s.left === "12px");
      bar.classList.toggle("mb-right", s.right === "12px");
    }
    // In its own corner, ✎ (and how many notes there are, beside it) mustn't sit on the site's message box (its model menu and Send
    // live there, and in a half-width window the box reaches the corner): it waits just above it.
    // And with a panel of the site's open beside the chat, its corner is the chat's (`beside`: how wide that is).
    let beside = 0;
    function offTheBox(inCorner) {
      if ((pos && !inCorner) || drag || !opts.box || document.hidden) return;
      let b = null;
      try {
        b = opts.box();
      } catch (_) {}
      const s = bar.style;
      const gap = innerWidth <= 480 ? 12 : 16; // the corner's margin (smaller on narrow windows)
      const w = power.offsetWidth || 32;
      // (with the dot it gets while an answer comes, or it would hop up and down with every question)
      const all = Math.max(w, row.offsetWidth + (bar.classList.contains("mb-busy") ? 0 : 12));
      const right = innerWidth - beside - gap;
      const from = beside ? `${beside + gap}px` : "";
      if (s.right !== from) s.right = from;
      const want = b && b.width && right - all < b.right && right > b.left && b.bottom > innerHeight - gap - w && b.top < innerHeight - gap ? `${Math.round(Math.max(gap, innerHeight - b.top + 10))}px` : "";
      if (s.bottom !== want) s.bottom = want;
    }
    const boxTimer = setInterval(() => offTheBox(), 1000); // the box grows as you type, and moves when the page changes
    applyPos();
    power.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = row.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height, on: false, id: e.pointerId };
    });
    function onDragMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.on) {
        if (Math.hypot(dx, dy) < 5) return;
        drag.on = true;
        bar.style.translate = ""; // (it's where your mouse is from now on)
        aside = 0;
        bar.classList.add("mb-dragging");
        setMenu(false);
        setOpen(false);
        setQuick(false);
      }
      e.preventDefault();
      const l = Math.max(4, Math.min(drag.l + dx, innerWidth - drag.w - 4));
      const t = Math.max(4, Math.min(drag.t + dy, innerHeight - drag.h - 4));
      // while dragging, the row's top-left follows the pointer
      Object.assign(bar.style, { left: `${l}px`, top: `${t}px`, right: "auto", bottom: "auto" });
      bar.classList.remove("mb-left", "mb-top", "mb-right");
      bar.classList.add("mb-left", "mb-top");
      drag.last = { l, t };
    }
    function onDragEnd(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const d = drag;
      drag = null;
      if (!d.on) return;
      bar.classList.remove("mb-dragging");
      justDragged = true;
      setTimeout(() => (justDragged = false), 0);
      const { l, t } = d.last || { l: d.l, t: d.t };
      // stick to the nearest corner, so it stays put when the window changes size
      const right = l + d.w / 2 > innerWidth / 2;
      const bottom = t + d.h / 2 > innerHeight / 2;
      pos = { h: right ? "r" : "l", x: Math.round(right ? innerWidth - l - d.w : l), v: bottom ? "b" : "t", y: Math.round(bottom ? innerHeight - t - d.h : t), vw: innerWidth };
      applyPos();
      call("savePos", pos);
      wake();
    }
    window.addEventListener("pointermove", onDragMove, true);
    window.addEventListener("pointerup", onDragEnd, true);
    window.addEventListener("pointercancel", onDragEnd, true);
    let resizeT = 0;
    const onResize = () => {
      if (!pos) offTheBox();
      if (pos) {
        applyPos();
        clearTimeout(resizeT);
        resizeT = setTimeout(keepOffText, 150);
      }
      if (isOpen) fit(tray);
      if (popOpen) placePop();
      if (quickOpen) fit(quick);
    };
    window.addEventListener("resize", onResize);

    // ---- fade back when it's not in use ----
    let idleTimer = 0;
    let pointerIn = false;
    function wake() {
      clearTimeout(idleTimer);
      bar.classList.remove("mb-idle");
      if (!pointerIn && !isOpen && !quickOpen && !menuOpen && !drag) idleTimer = setTimeout(() => bar.classList.add("mb-idle"), 2200);
    }
    for (const t of [row, tray, pop, quick]) {
      t.addEventListener("pointerenter", () => {
        pointerIn = true;
        wake();
      });
      t.addEventListener("pointerleave", () => {
        pointerIn = false;
        wake();
        lookAgain();
      });
    }
    bar.addEventListener("focusin", wake);
    wake();

    // ---- rendering ----
    const noteSig = (n) =>
      [n.id, n.color, n.level || "", n.askedAt || 0, n.title, n.quote, n.questions || 1, n.answered ? 1 : 0, n.busy ? 1 : 0, n.error || "", n.pinned ? 1 : 0, n.hidden ? 1 : 0, n.lost || 0, n.focused ? 1 : 0, n.key ? 1 : 0, n.due ? 1 : 0, n.topic || "", n.stuck ? 1 : 0, n.moved ? 1 : 0].join("\u0001");

    function makeRow(n) {
      const row = el("div", "mb-item");
      row.setAttribute("role", "listitem");
      row.dataset.id = String(n.id);
      const main = button("mb-main");
      const text = el("span", "mb-text");
      const under = el("span", "mb-under");
      under.append(el("span", "mb-quote"), el("span", "mb-qs"));
      under.lastChild.dir = "ltr"; // ("3 questions", also under a title that reads from right to left)
      text.append(el("span", "mb-q"), under);
      main.append(text, el("span", "mb-status"));
      const tick = button("mb-tick");
      tick.innerHTML = `<i>${ICON.tick}</i>`;
      const acts = el("span", "mb-acts");
      const del = button("mb-act mb-del", null, W.del);
      del.setAttribute("aria-label", "Delete note");
      del.innerHTML = ICON.x;
      acts.append(del);
      row.append(main, tick, acts);
      return row;
    }

    function fillRow(row, n) {
      const [main, tick] = row.children;
      const [text, status] = main.children;
      const [q, under] = text.children;
      const titleText = String(n.title || "").replace(/\s+/g, " ").trim() || "Untitled note";
      const quoteText = plain(n.quote);
      row.style.setProperty("--mb-c", n.color || "var(--focus)");
      row.classList.toggle("mb-focused", !!n.focused);
      row.classList.toggle("mb-hidden", !!n.hidden);
      row.classList.toggle("mb-is-busy", !!n.busy);
      row.classList.toggle("mb-is-error", !!n.error);
      row.classList.toggle("mb-is-pinned", !!n.pinned);
      row.classList.toggle("mb-sorted", SECS.includes(n.level));
      row.classList.toggle("mb-got", n.level === "got");
      q.textContent = titleText;
      q.dir = dir(titleText) && "rtl";
      row.classList.toggle("mb-rtl", !!q.dir);
      under.children[0].textContent = quoteText;
      under.dir = dir(quoteText) && "rtl";
      under.children[1].textContent = [n.place, n.questions > 1 ? `${n.questions} questions` : ""].filter(Boolean).join(" · ");
      const asked = String(n.asked || "").replace(/\s+/g, " ").trim();
      main.title = [titleText, asked && asked !== titleText ? `You asked: ${asked}` : "", quoteText ? `On: “${quoteText}”` : ""].filter(Boolean).join("\n");
      main.setAttribute("aria-label", `${titleText}${quoteText ? `, on “${quoteText}”` : ""}${n.key ? ", key idea" : ""}${n.busy ? ", thinking" : ""}${n.error ? ", error" : ""}${n.hidden ? ", hidden" : ""}${n.lost === "which" ? ", which line?" : n.lost ? ", line not found" : ""}`);
      if (n.focused) main.setAttribute("aria-current", "true");
      else main.removeAttribute("aria-current");

      status.textContent = "";
      const mark = (cls, words, hint) => {
        const e = el("span", cls, words);
        if (hint) e.title = hint;
        status.append(e);
        return e;
      };
      if (n.busy) mark("mb-st-busy", "", "Waiting for the answer").innerHTML = swirl();
      if (n.error) mark("mb-st-err", "!", String(n.error));
      if (n.hidden) mark("mb-st-hidden", "hidden", "Hidden on the page. Click to bring it back");
      if (n.lost === "which") mark("mb-st-lost", "which line?", "Several lines say the same. Click to see the note.");
      else if (n.lost) mark("mb-st-lost", "line not found", "Its line is gone. Click to see the note.");
      if (n.pinned) mark("mb-st-pin", "📌", "Pinned to the screen");
      if (n.key && study.on) mark("mb-key", "★", "Key idea: other parts build on it");

      const got = n.level === "got";
      const gotName = (levelById("got") || {}).name || "Got it";
      tick.classList.toggle("mb-on", got);
      tick.title = got ? `${gotName} (click to undo)` : `Tick it off: ${gotName}`;
      tick.setAttribute("aria-label", tick.title);
      tick.setAttribute("aria-pressed", String(got));
    }

    const levelById = (id) => getLevels().find((l) => l.id === id);
    const fold = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    function matches(note, words) {
      if (!words.length) return true;
      const hay = fold(`${note.title}\n${note.quote}\n${plain(note.quote)}\n${note.text || note.asked || ""}`);
      return words.every((w) => hay.includes(w));
    }
    // A topic's label: its name, how many notes, and Send (to the chat) when some are stuck
    const topicOf = (n) => String(n.topic || "").trim().toLowerCase();
    const topicLabels = new Map();
    function topicLabel(sec, k, g, keep) {
      const id = `${sec}|${k}`;
      keep.add(id);
      let l = topicLabels.get(id);
      if (!l) {
        const e = el("div", "mb-topic");
        e.append(el("span", "mb-topic-name"), el("span", "mb-topic-n"), button("mb-topic-send", "Send", ""));
        l = { el: e, sig: null };
        topicLabels.set(id, l);
      }
      const name = k ? g.name : "Other";
      const stuck = k ? g.notes.filter((n) => n.stuck).length : 0;
      const sig = `${name}|${g.notes.length}|${stuck}`;
      if (sig !== l.sig) {
        l.sig = sig;
        const [nm, n, send] = l.el.children;
        nm.textContent = name;
        n.textContent = String(g.notes.length);
        send.hidden = !stuck || !actions.sendToChat;
        send.dataset.topic = name;
        send.title = `Put what you got stuck on in ${name} (${stuck}) into the chat box as one prompt. You check it, then send`;
        send.setAttribute("aria-label", `Send what you got stuck on in ${name} to the chat`);
      }
      return l.el;
    }
    function applyFilter() {
      const words = fold(query).split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const { row, note } of rows.values()) {
        row.hidden = !matches(note, words);
        if (!row.hidden) shown++;
      }
      for (const { sec, rowsEl } of secs.values()) {
        sec.hidden = !rowsEl.querySelector(".mb-item:not([hidden])");
        // a topic's label goes when none of its notes match
        let label = null;
        let any = false;
        for (const c of [...rowsEl.children, null]) {
          if (!c || c.classList.contains("mb-topic")) {
            if (label) label.hidden = !any;
            [label, any] = [c, false];
          } else if (!c.hidden) any = true;
        }
      }
      nomatch.hidden = !(notes.length && !shown && words.length);
      if (!nomatch.hidden) nomatch.textContent = `No notes match “${query.trim()}”`;
      renderPicking();
    }

    function renderPill() {
      const n = notes.length;
      pillText.innerHTML = "";
      if (n) {
        pillText.append("Margin ", el("span", "mb-sep", "·"), " ", el("b", null, String(n)), ` note${n === 1 ? "" : "s"}`);
      } else {
        pillText.append("Margin"); // (how to start is said once, by the welcome card and the hint beside a line)
      }
      caret.style.display = n ? "" : "none";
      bar.classList.toggle("mb-busy", notes.some((x) => x.busy));
      offTheBox(); // (it may be wider now)
    }

    function render(force) {
      let list0;
      try {
        list0 = getNotes() || [];
      } catch (err) {
        console.warn("[Margin bar] getNotes", err);
        list0 = [];
      }
      // Cheap change check: one string per note, joined.
      const sigs = new Array(list0.length);
      for (let i = 0; i < list0.length; i++) sigs[i] = noteSig(list0[i]);
      const sig = sigs.join("\u0002");
      if (!force && sig === lastSig) {
        renderTrash(); // Recently deleted changes without the notes changing
        bar.classList.toggle("mb-empty-list", !notes.length && trash.hidden);
        return;
      }
      lastSig = sig;
      notes = list0;

      renderPill();
      sub.hidden = !notes.length;
      bar.classList.toggle("mb-ticks", study.colors);

      renderProgress();

      // Update rows in place; create new ones; drop missing ones.
      const seen = new Set();
      let focusedId = null;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        const key = String(n.id);
        seen.add(key);
        let rec = rows.get(key);
        if (!rec) {
          rec = { row: makeRow(n), sig: null, note: n };
          rows.set(key, rec);
        }
        rec.note = n;
        if (rec.sig !== sigs[i]) {
          fillRow(rec.row, n);
          rec.sig = sigs[i];
        }
        if (n.focused) focusedId = key;
      }
      for (const [key, rec] of rows) {
        if (!seen.has(key)) {
          rec.row.remove();
          rows.delete(key);
        }
      }
      // Each row in its level's section, in reading order, moving only the ones out of place.
      // In Study mode, notes on the same topic sit together under a small label, in the order the
      // topics came up; the ones with a topic to themselves come last, under Other.
      const byTopic = study.on && new Set(notes.map(topicOf).filter(Boolean)).size >= 2;
      bar.classList.toggle("mb-topics", byTopic);
      const keep = new Set();
      for (const [key, S] of secs) {
        const inSec = notes.filter((n) => secOf(n) === key);
        const seq = [];
        if (byTopic) {
          const groups = new Map();
          for (const n of inSec) {
            const k = topicOf(n);
            if (!groups.has(k)) groups.set(k, { name: n.topic, notes: [] });
            groups.get(k).notes.push(n);
          }
          const shared = [...groups.keys()].filter((k) => k && groups.get(k).notes.length > 1);
          const rest = inSec.filter((n) => !shared.includes(topicOf(n)));
          for (const k of shared) {
            const g = groups.get(k);
            seq.push(topicLabel(key, k, g, keep));
            for (const n of g.notes) seq.push(rows.get(String(n.id)).row);
          }
          if (shared.length && rest.length) seq.push(topicLabel(key, "", { notes: rest }, keep));
          for (const n of rest) seq.push(rows.get(String(n.id)).row);
        } else for (const n of inSec) seq.push(rows.get(String(n.id)).row);
        let cursor = S.rowsEl.firstElementChild;
        for (const e of seq) {
          if (e === cursor) cursor = cursor.nextElementSibling;
          else S.rowsEl.insertBefore(e, cursor);
        }
      }
      for (const [id, l] of topicLabels) {
        if (keep.has(id)) continue;
        l.el.remove();
        topicLabels.delete(id);
      }
      renderSections();
      applyFilter(); // (and what you've picked)

      const none = !notes.length;
      empty.hidden = !none;
      renderTrash();
      bar.classList.toggle("mb-empty-list", none && trash.hidden);
      renderFoldBtn();
      if (popOpen) renderPop();
      const wantSearch = notes.length >= SEARCH_FROM || !!query;
      if (searchBox.hidden === wantSearch) searchBox.hidden = !wantSearch;

      if (focusedId !== lastFocusedId) {
        lastFocusedId = focusedId;
        if (focusedId && isOpen) revealRow(focusedId);
      }
    }

    // Scroll the list (only the list, never the page) so a row is visible.
    function revealRow(key, centre) {
      const rec = rows.get(key);
      if (!rec || rec.row.hidden) return;
      const r = rec.row;
      const top = r.offsetTop - list.offsetTop;
      const pad = 6;
      if (centre) list.scrollTop = Math.max(0, top - (list.clientHeight - r.offsetHeight) / 2);
      else if (top < list.scrollTop + pad) list.scrollTop = Math.max(0, top - pad);
      else if (top + r.offsetHeight > list.scrollTop + list.clientHeight - pad) list.scrollTop = top + r.offsetHeight - list.clientHeight + pad;
    }

    // Which part of the list a note is in: by how well you get it, once you mark that
    const secOf = (n) => (study.colors && SECS.includes(n.level) ? n.level : "none");

    function renderProgress() {
      const L = getLevels();
      const c = { focus: 0, review: 0, got: 0, none: 0 };
      for (const n of notes) c[secOf(n)]++;
      const sorted = c.focus + c.review + c.got;
      const allGreen = notes.length > 0 && c.got === notes.length;
      prog.hidden = !sorted;
      bar.classList.toggle("mb-grouped", sorted > 0);
      bar.classList.toggle("mb-allgreen", allGreen);
      const got = L.find((l) => l.id === "got");
      if (got) bar.style.setProperty("--mb-got", got.color);
      progBar.textContent = "";
      for (const key of ["got", "review", "focus", "none"]) {
        if (!c[key]) continue;
        const i = el("i");
        i.style.flexGrow = String(c[key]);
        i.style.setProperty("--mb-c", key === "none" ? "color-mix(in srgb, var(--muted) 22%, transparent)" : (L.find((l) => l.id === key) || {}).color || "var(--focus)");
        progBar.append(i);
      }
      progBar.title = SECS.filter((k) => c[k]).map((k) => `${c[k]} ${k === "none" ? "not sorted" : (L.find((l) => l.id === k) || {}).name || k}`).join(" · ");
      progTxt.textContent = "";
      if (allGreen) progTxt.append(notes.length === 1 ? "All green" : `All ${notes.length} green. Nicely done`);
      else progTxt.append(el("b", null, String(c.got)), ` of ${notes.length} ${got ? got.name.toLowerCase() : "got it"}`);

      // The next step: what you got stuck on goes to the chat first; then revise what's due.
      // Whichever comes first is the filled one.
      const stuck = study.on ? notes.filter((n) => n.stuck) : [];
      const sent = stuck.length > 0 && stuck.every((n) => n.askedAt);
      const due = study.quiz ? notes.filter((n) => n.due).length : 0;
      progStuck.textContent = stuck.length ? ` · stuck on ${stuck.length}` : "";
      progSend.hidden = !stuck.length || !actions.sendToChat;
      progSend.textContent = sent ? "Send to chat again" : "Send to chat";
      progSend.title = `Put what you got stuck on (${stuck.length} note${stuck.length === 1 ? "" : "s"}) into the chat box as one prompt, so the chat can plan your revision around it. You check it, then send`;
      progRev.hidden = !due || !actions.revise;
      progRev.textContent = `Revise ${due} note${due === 1 ? "" : "s"}`;
      progSend.classList.toggle("mb-quiet", sent);
      progRev.classList.toggle("mb-quiet", !progSend.hidden && !sent);
      makeBtn.hidden = !actions.make || !notes.some((n) => n.answered);
      next.hidden = progSend.hidden && progRev.hidden && makeBtn.hidden;
    }

    function renderSections() {
      const L = getLevels();
      for (const [key, S] of secs) {
        const lv = L.find((l) => l.id === key);
        const inSec = notes.filter((n) => secOf(n) === key);
        S.sec.style.setProperty("--mb-c", lv ? lv.color : "var(--muted)");
        S.name.textContent = lv ? lv.name : "Not sorted";
        S.n.textContent = String(inSec.length);
        // actions: ask the main chat about every Focus note at once; tick them off after; clear Got it
        const asked = key === "focus" && inSec.some((n) => n.askedAt);
        const sig = `${key}|${inSec.length}|${asked}`;
        if (sig === S.actSig) continue;
        S.actSig = sig;
        S.acts.textContent = "";
        // (Send to chat, at the top, asks about these; after that, tick them all off in one tap)
        if (key === "focus" && asked && actions.settleFocus) {
          const done = button("mb-sec-act mb-settle", `Mark all ${((L.find((l) => l.id === "got") || {}).name || "got it").toLowerCase()}`, "The main chat cleared them up: tick them all off");
          S.acts.append(done);
        }
        if (key === "got" && inSec.length && actions.clearGot) S.acts.append(button("mb-sec-act mb-quiet mb-clear-got", "Clear", "Move these notes to Recently deleted"));
      }
    }

    function renderTrash() {
      const t = (() => {
        try {
          return getTrash() || [];
        } catch {
          return [];
        }
      })();
      const sig = t.map((x) => x.id).join("|") + (trashOpen ? "#o" : "");
      if (sig === lastTrashSig) return;
      lastTrashSig = sig;
      trash.hidden = !t.length;
      trash.classList.toggle("mb-trash-open", trashOpen && !!t.length);
      trashT.textContent = "";
      trashT.append(el("span", "mb-caret2", "▸"), `Recently deleted · ${t.length}`);
      trashT.setAttribute("aria-expanded", String(trashOpen));
      trashList.textContent = "";
      for (const x of t) {
        const r = el("div", "mb-trow");
        r.dataset.id = String(x.id);
        r.append(el("span", null, String(x.title || "Untitled note")), button("mb-restore", "Restore", "Put this note back"));
        trashList.append(r);
      }
      if (!t.length) return;
      const foot = el("div", "mb-trash-foot");
      if (t.length > 1 && actions.restoreAll) foot.append(button("mb-trash-act mb-restore-all", "Restore all", `Put these ${t.length} notes back`));
      foot.append(button("mb-trash-act mb-trash-empty", "Empty", "Delete these for good"));
      trashList.append(foot);
    }

    function renderNotice() {
      noticeBox.hidden = !notice;
      bar.classList.toggle("mb-has-badge", !!(notice && notice.badge));
      badge.textContent = (notice && notice.badge) || "";
      if (!notice) return;
      noticeText.textContent = notice.text || "";
      const a = notice.action;
      noticeAct.hidden = !a;
      noticeAct.textContent = a ? a.label : "";
      noticeX.hidden = !notice.close; // good news can be put away; what needs you stays
      noticeBox.classList.toggle("mb-low", !!notice.quiet);
    }

    const setIcon = (b, svg) => {
      if (b.dataset.icon !== svg) (b.firstElementChild.outerHTML = svg), (b.dataset.icon = svg);
    };
    function renderFoldBtn() {
      say(foldBtn, allFolded ? "Unfold" : "Fold");
      foldBtn.setAttribute("aria-label", allFolded ? "Unfold all notes" : "Fold all notes");
      setIcon(foldBtn, allFolded ? ICON.unfold : ICON.fold);
      foldBtn.disabled = !foldable;
      foldBtn.title = !foldable ? "Your notes are hidden. Show them to fold or unfold them" : allFolded ? "Open every note on the page again" : "Every note down to just its title";
    }
    function renderHiddenBtn() {
      say(hideBtn, allHidden ? "Show" : "Hide");
      hideBtn.setAttribute("aria-label", allHidden ? "Show all notes" : "Hide all notes");
      setIcon(hideBtn, allHidden ? ICON.eye : ICON.eyeOff);
      hideBtn.title = allHidden ? "Every note back on the page" : "The chat on its own. Your notes stay listed here";
    }

    // ---- open / close ----
    const shadowRoot = () => mount.getRootNode();
    function focusInside() {
      const r = shadowRoot();
      const a = r && r.activeElement;
      return !!(a && bar.contains(a));
    }
    function setOpen(v, how) {
      v = !!v;
      if (v === isOpen) return;
      isOpen = v;
      if (v) {
        setQuick(false);
        setMenu(false);
      }
      bar.classList.toggle("mb-open", v);
      wake();
      pill.setAttribute("aria-expanded", String(v));
      if (v) {
        call("opened");
        render(true);
        fit(tray);
        if (lastFocusedId) revealRow(lastFocusedId, true);
        if (how === "keyboard") {
          const target = (lastFocusedId && rows.get(lastFocusedId) && rows.get(lastFocusedId).row.querySelector(".mb-main")) || list.querySelector(".mb-item:not([hidden]) .mb-main") || closeBtn;
          target.focus({ preventScroll: true });
        }
      } else {
        if (focusInside()) pill.focus({ preventScroll: true });
        setPop(false);
        setPicking(false);
        clearSearch(); // the list opens complete next time
        cardHelp.hidden = true; // and without the flashcard steps (they come back with the next file until you say Got it)
        bar.classList.remove("mb-ch-on");
      }
    }

    // ---- events ----
    pill.addEventListener("click", (e) => setOpen(!isOpen, e.detail === 0 ? "keyboard" : "mouse"));
    closeBtn.addEventListener("click", () => setOpen(false));

    noticeAct.addEventListener("click", () => {
      if (notice && notice.action && notice.action.run) {
        try {
          notice.action.run();
        } catch (err) {
          console.warn("[Margin bar] notice", err);
        }
      }
    });

    noticeX.addEventListener("click", () => {
      const n = notice;
      notice = null;
      renderNotice();
      if (n && n.close) n.close();
    });
    list.addEventListener("scroll", () => bar.classList.toggle("mb-scrolled", list.scrollTop > 2), { passive: true });

    progRev.addEventListener("click", () => call("revise"));
    progSend.addEventListener("click", () => call("sendToChat"));
    list.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.classList.contains("mb-topic-send")) return call("sendToChat", b.dataset.topic);
      if (b.classList.contains("mb-settle")) return call("settleFocus");
      // two steps, though it can be undone: a whole group at once deserves a second look
      if (b.classList.contains("mb-clear-got")) return twice(b, "Clear all?") && call("clearGot");
      if (b === trashT) {
        trashOpen = !trashOpen;
        lastTrashSig = null;
        return renderTrash();
      }
      if (b.classList.contains("mb-restore")) return call("restore", b.closest(".mb-trow").dataset.id);
      if (b.classList.contains("mb-restore-all")) return call("restoreAll");
      if (b.classList.contains("mb-trash-empty") && twice(b, "Delete for good?")) {
        trashOpen = false;
        return call("emptyTrash");
      }
    });
    // The first click asks, on the button itself, the second does it. (Not a double-click.)
    const asking = new WeakMap(); // the button -> since when
    function twice(b, question) {
      if (asking.has(b)) return performance.now() - asking.get(b) > 350;
      const was = b.textContent;
      b.classList.add("mb-confirm");
      b.textContent = question;
      asking.set(b, performance.now());
      setTimeout(() => {
        asking.delete(b);
        b.classList.remove("mb-confirm");
        b.textContent = was;
      }, 2600);
      return false;
    }

    searchIn.addEventListener("input", () => {
      query = searchIn.value;
      clearBtn.hidden = !query;
      applyFilter();
      list.scrollTop = 0;
    });
    function clearSearch() {
      if (!query) return false;
      searchIn.value = query = "";
      clearBtn.hidden = true;
      applyFilter();
      return true;
    }
    clearBtn.addEventListener("click", () => {
      clearSearch();
      searchIn.focus({ preventScroll: true });
    });
    searchIn.addEventListener("keydown", (e) => {
      if (composing(e)) return;
      if (e.key === "Escape" && clearSearch()) {
        e.preventDefault();
        e.stopPropagation(); // first Esc clears the search, the next one closes the list
      } else if (e.key === "ArrowDown" || e.key === "Enter") {
        const first = list.querySelector(".mb-item:not([hidden]) .mb-main");
        if (!first) return;
        e.preventDefault();
        if (e.key === "Enter") first.click();
        else first.focus();
      }
    });

    // typing here is for Margin only: keep the page's own shortcuts out of it
    for (const t of ["keydown", "keyup", "keypress"]) searchIn.addEventListener(t, (e) => e.stopPropagation());

    // Each one closes the menu: at once when you see what it did on the page, else after saying it's done
    const pick = (b, run) =>
      b.addEventListener("click", () => {
        setPop(false);
        moreBtn.focus({ preventScroll: true });
        run();
      });
    pick(tidyBtn, () => call("tidy"));
    pick(delBtn, () => setPicking(true));
    pick(foldBtn, () => {
      allFolded = !allFolded;
      renderFoldBtn();
      call(allFolded ? "foldAll" : "unfoldAll");
    });
    pick(hideBtn, () => {
      allHidden = !allHidden;
      renderHiddenBtn();
      call("setAllHidden", allHidden);
    });
    pick(sheetBtn, () => call("studySheet"));
    pick(shareBtn, () => call("shareFindings"));
    pick(allBtn, () => call("allNotes"));
    pick(setBtn, () => setQuick(true));
    pick(sessBtn, () => typeSession(true));
    copyBtn.addEventListener("click", async () => {
      const md = String(call("exportMarkdown") || "");
      let ok = false;
      try {
        await navigator.clipboard.writeText(md);
        ok = true;
      } catch (_) {
        ok = fallbackCopy(md);
      }
      popDone(copyBtn, ok ? "Copied" : "Not copied", ok);
    });
    stuckBtn.addEventListener("click", async () => {
      await call("stuckFile");
      popDone(stuckBtn, "Saved");
    });
    const saveCards = async () => {
      const r = await call("exportCards");
      if (r && r.count && (r.help || !cardHelp.hidden)) {
        setPop(false);
        showCardsHelp(r); // (already open: now it names the file)
      } else if (r && r.count) {
        cardInfo = r;
        if (popOpen) popDone(cardsBtn, "Saved");
      } else setPop(false);
      return r;
    };
    cardsBtn.addEventListener("click", saveCards);
    chSave.addEventListener("click", saveCards);
    chClose.addEventListener("click", () => hideCardsHelp(true));
    chOk.addEventListener("click", () => hideCardsHelp(true));
    // Old-school copy for pages where the clipboard API is blocked.
    function fallbackCopy(text) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
      document.body.appendChild(ta);
      const prev = document.activeElement;
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (_) {}
      ta.remove();
      if (prev && prev.focus) prev.focus({ preventScroll: true });
      return ok;
    }

    const idOf = (row) => {
      const rec = row && rows.get(row.dataset.id);
      return rec ? rec.note.id : undefined;
    };
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      const row = e.target.closest(".mb-item");
      if (!btn || !row) return;
      const id = idOf(row);
      if (id === undefined) return;
      if (picked || (actions.removeMany && btn.classList.contains("mb-main") && (e.shiftKey || e.ctrlKey || e.metaKey))) return pickNote(row.dataset.id, e);
      if (btn.classList.contains("mb-main")) {
        call("jump", id);
        // On smaller screens get out of the way so the bubble is visible.
        if (window.innerWidth < 1100) setOpen(false);
      } else if (btn.classList.contains("mb-tick")) {
        call("setLevel", id, "got");
      } else if (btn.classList.contains("mb-del")) {
        // it goes to Recently deleted (and Undo), so one click is enough
        const next = row.nextElementSibling || row.previousElementSibling;
        const hadFocus = focusInside();
        call("remove", id);
        if (hadFocus && next && next.isConnected) next.querySelector(".mb-main").focus({ preventScroll: true });
        else if (hadFocus && !row.isConnected) closeBtn.focus({ preventScroll: true });
      }
    });

    // ---- deleting several at once ----
    // ⋯, Delete… (or Ctrl, ⌘ or Shift and a click on one): then a click picks a note instead of
    // going to it, Shift takes all from the last one, and Select all takes what you see (search first
    // for "all about X"). They go to Recently deleted, like one you delete by itself.
    let picked = null; // the ids, while you're picking
    let pickedLast = null;
    const plural = (n) => `${n} note${n === 1 ? "" : "s"}`;
    const inSight = () => [...list.querySelectorAll(".mb-item:not([hidden])")].map((x) => x.dataset.id);
    const everySeen = (ids = inSight()) => ids.length > 0 && ids.every((k) => picked.has(k));
    function setPicking(on, focus = true) {
      if (on === !!picked || (on && !(actions.removeMany && notes.length))) return;
      const inside = focusInside();
      picked = on ? new Set() : null;
      pickedLast = null;
      bar.classList.toggle("mb-picking", on);
      bar.classList.toggle("mb-picked-off", !on);
      pickFoot.inert = !on;
      for (const x of [noticeBox, prog, next, sess, trash]) x.inert = on; // (they wait)
      askAll(false);
      title.textContent = on ? "Select notes" : "Notes in this chat";
      if (on && !isOpen) setOpen(true);
      if (!on) for (const { row } of rows.values()) drawPick(row, false);
      renderPicking();
      if (on && focus) (list.querySelector(".mb-item:not([hidden]) .mb-main") || pickOff).focus({ preventScroll: true });
      else if (!on && inside && isOpen) moreBtn.focus({ preventScroll: true });
    }
    function drawPick(row, on) {
      const main = row.firstElementChild;
      row.classList.toggle("mb-picked", !!on);
      if (!picked) return main.removeAttribute("role"), main.removeAttribute("aria-checked"); // (a button again: it goes to the note)
      main.setAttribute("role", "checkbox");
      main.setAttribute("aria-checked", String(!!on));
    }
    function renderPicking() {
      count.textContent = notes.length ? plural(notes.length) : "";
      if (!picked) return;
      for (const k of [...picked]) if (!rows.has(k)) picked.delete(k); // (deleted in another tab meanwhile)
      if (!notes.length) return setPicking(false);
      for (const [k, { row }] of rows) drawPick(row, picked.has(k));
      const n = picked.size;
      count.textContent = !n ? "None selected" : n < notes.length ? `${n} of ${notes.length} selected` : n > 1 ? `All ${n} selected` : "1 selected";
      pickAll.innerHTML = `<span><span class="mb-wide">Select </span><span class="mb-cap">${everySeen() ? "none" : "all"}</span></span>`;
      pickAll.disabled = !inSight().length;
      pickGo.disabled = !n;
      pickGo.textContent = n ? `Delete ${plural(n)}` : "Delete";
      if (n < notes.length) askAll(false);
    }
    function pickNote(k, { shiftKey } = {}) {
      if (!picked) setPicking(true, false);
      const ids = inSight();
      const on = !picked.has(k);
      const [a, b] = [shiftKey && pickedLast !== null ? ids.indexOf(pickedLast) : -1, ids.indexOf(k)];
      for (const x of a < 0 ? [k] : ids.slice(Math.min(a, b), Math.max(a, b) + 1)) picked[on ? "add" : "delete"](x);
      pickedLast = k;
      renderPicking();
    }
    function pickEvery() {
      const ids = inSight();
      const off = everySeen(ids);
      for (const k of ids) picked[off ? "delete" : "add"](k);
      renderPicking();
    }
    let askedAt = 0;
    function askAll(v) {
      const was = pickRow.classList.contains("mb-asking");
      if (v === was) return;
      const inside = focusInside();
      pickRow.classList.toggle("mb-asking", v);
      askedAt = v ? performance.now() : 0;
      if (v) pickAsk.textContent = `Delete all ${plural(notes.length)}?`;
      if (inside && picked) (v ? pickNo : pickGo).focus({ preventScroll: true });
    }
    function deletePicked(sure) {
      if (!picked || !picked.size) return;
      if (!sure && picked.size > 1 && picked.size === notes.length) return askAll(true);
      const ids = notes.filter((n) => picked.has(String(n.id))).map((n) => n.id);
      setPicking(false);
      call("removeMany", ids);
    }
    pickAll.addEventListener("click", pickEvery);
    pickOff.addEventListener("click", () => setPicking(false));
    pickGo.addEventListener("click", () => deletePicked());
    // (the second click of a double-click on Delete is no answer)
    const answered = (e) => e.detail < 2 && performance.now() - askedAt > 350;
    pickNo.addEventListener("click", (e) => answered(e) && askAll(false));
    pickYes.addEventListener("click", (e) => answered(e) && deletePicked(true));
    list.addEventListener("mousedown", (e) => {
      const main = e.shiftKey && actions.removeMany && e.target.closest && e.target.closest(".mb-main");
      if (!main) return;
      e.preventDefault(); // (Shift and a click would select text up to there)
      main.focus({ preventScroll: true });
    });
    tray.addEventListener("keydown", (e) => {
      if (!picked || e.target === searchIn || composing(e)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") pickEvery();
      else if ((e.key === "Delete" || e.key === "Backspace") && !e.repeat) deletePicked();
      else return;
      e.preventDefault();
      e.stopPropagation();
    });

    // Arrow keys move between notes.
    list.addEventListener("keydown", (e) => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      const mains = [...list.querySelectorAll(".mb-item:not([hidden]) .mb-main")];
      if (!mains.length) return;
      const cur = mains.indexOf(e.target.closest(".mb-item") && e.target.closest(".mb-item").querySelector(".mb-main"));
      if (e.key === "ArrowUp" && cur === 0 && !searchBox.hidden) {
        e.preventDefault();
        return searchIn.focus();
      }
      let i = e.key === "Home" ? 0 : e.key === "End" ? mains.length - 1 : cur + (e.key === "ArrowDown" ? 1 : -1);
      i = Math.max(0, Math.min(mains.length - 1, i));
      e.preventDefault();
      mains[i].focus();
    });

    // Esc closes the tray. Leave Esc alone while the user types somewhere else
    // (e.g. a bubble's question box), so it only closes what they're in.
    function onKey(e) {
      if (composing(e)) return;
      if (e.key === "Escape" && popOpen) {
        // the first Esc closes ⋯, the next one the list
        e.preventDefault();
        e.stopPropagation();
        setPop(false);
        return moreBtn.focus({ preventScroll: true });
      }
      if (e.key === "Escape" && (menuOpen || quickOpen) && (e.composedPath ? e.composedPath() : []).includes(bar)) {
        e.stopPropagation();
        const back = quickOpen;
        setMenu(false);
        setQuick(false);
        if (back) power.focus({ preventScroll: true });
        return;
      }
      if (!isOpen || e.key !== "Escape") return;
      const path = e.composedPath ? e.composedPath() : [];
      if (path.includes(bar)) {
        e.stopPropagation();
        if (path.includes(sessIn) && sessTyping) {
          // first Esc puts the session name away
          e.preventDefault();
          typeSession(false);
          return moreBtn.focus({ preventScroll: true });
        }
        if (path.includes(searchIn) && clearSearch()) return e.preventDefault(); // first Esc clears the search
        if (picked) return e.preventDefault(), pickRow.classList.contains("mb-asking") ? askAll(false) : setPicking(false);
        setOpen(false);
        return;
      }
      const t = path[0] || e.target;
      if (t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (picked) return setPicking(false);
      setOpen(false);
    }
    // A click on the page closes the tray (not one on "Undo" in a message: what comes back shows in the list).
    function onDown(e) {
      const path = e.composedPath ? e.composedPath() : [];
      if (path.includes(mount) || path.some((x) => x.classList && x.classList.contains("toast"))) return;
      if (menuOpen) setMenu(false);
      if (quickOpen) setQuick(false);
      if (isOpen) setOpen(false);
    }
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);

    renderNotice();
    renderHiddenBtn();
    renderFoldBtn();
    render(true);
    renderSession();

    return {
      update: () => (lookAgain(), render(false)),
      // Study mode and its parts ({ on, colors, quiz, cards }): what the panel shows
      setStudy(v) {
        const now = v ? { ...v } : { ...ALL };
        if (JSON.stringify(now) === JSON.stringify(study)) return;
        study = now;
        for (const r of rows.values()) r.sig = null; // (rows show ★ only in Study mode)
        for (const S of secs.values()) S.actSig = null;
        if (!study.on) typeSession(false);
        if (!study.cards) hideCardsHelp(false);
        renderStreak();
        renderSession();
        render(true);
      },
      // the study session that's on ({ id, name, count, chats }), or null
      setSession(s) {
        session = s && s.name ? { id: s.id, name: String(s.name), count: s.count | 0, chats: s.chats | 0 } : null;
        if (session) sessTyping = false;
        renderSession();
      },
      setNotice(n) {
        notice = n && (n.text || n.badge) ? n : null;
        renderNotice();
      },
      setStreak(n) {
        streak = n;
        renderStreak();
      },
      setAllFolded(v) {
        allFolded = !!v;
        renderFoldBtn();
      },
      setAllHidden(v) {
        allHidden = !!v;
        renderHiddenBtn();
      },
      setFoldable(v) {
        if (foldable === !!v) return;
        foldable = !!v;
        renderFoldBtn();
      },
      open: () => setOpen(true),
      close: () => setOpen(false),
      isOpen: () => isOpen,
      isEngaged: () => isOpen || quickOpen || menuOpen, // something of Margin's is open: the page stays quiet
      setVisible(v) {
        bar.hidden = !v;
        if (!v) setOpen(false);
      },
      setOff(v) {
        if (off === !!v) return;
        off = !!v; // off: no hover highlight, no new questions; notes and this list stay
        renderPower();
      },
      setPos(p) {
        pos = p && (p.h === "l" || p.h === "r") && (p.v === "t" || p.v === "b") && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
        applyPos();
        setTimeout(keepOffText, 300);
      },
      setBeside(px) {
        if (px === beside) return;
        beside = px;
        if (pos) return; // (you put it where it is)
        offTheBox();
        if (isOpen) fit(tray);
        if (quickOpen) fit(quick);
      },
      refreshPrefs() {
        if (quickOpen) renderQuick();
      },
      openSettings: () => setQuick(true),
      showCardsHelp: (info) => showCardsHelp(info),
      destroy() {
        clearInterval(boxTimer);
        asideTimers.forEach(clearTimeout);
        for (const t of ["click", "scroll", "resize", "keyup"]) window.removeEventListener(t, lookAgain, true);
        window.removeEventListener("keydown", onKey, true);
        document.removeEventListener("pointerdown", onDown, true);
        window.removeEventListener("pointermove", onDragMove, true);
        window.removeEventListener("pointerup", onDragEnd, true);
        window.removeEventListener("pointercancel", onDragEnd, true);
        window.removeEventListener("resize", onResize);
        clearTimeout(idleTimer);
        clearTimeout(menuTimer);
        clearTimeout(doneTimer);
        bar.remove();
        rows.clear();
      },
    };
  }

  window.MarginBar = { css, create };
})();
