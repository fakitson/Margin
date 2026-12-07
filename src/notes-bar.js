// Margin notes bar: a small notebook-style index of every note in this chat.
// Docked bottom-right. Collapsed it's a pill ("✎ Margin · 5 notes"); open it's
// a tray listing the notes grouped by how well you understand them (Focus,
// Review, not sorted, Got it), with progress toward all green and a few tools. It only draws; content.js owns the notes and passes actions in.
// Plain JS, no dependencies. Everything is prefixed mb- so it can't clash.
(() => {
  if (window.MarginBar) return;

  const css = `
:where(.mb-bar) button { font: inherit; color: inherit; background: none; border: 0; margin: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.mb-bar {
  position: absolute; right: 16px; bottom: 16px; display: flex; flex-direction: column; align-items: flex-end;
  pointer-events: none; font-size: 13px; line-height: 1.4; color: var(--ink);
}
.mb-bar[hidden], .mb-bar [hidden] { display: none !important; }
.mb-bar button:focus { outline: none; }
.mb-bar button:focus-visible { outline: 2px solid color-mix(in srgb, var(--focus) 75%, transparent); outline-offset: 2px; }
.mb-bar svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; display: block; }

/* the round ✎ button: point at it for Turn off / Settings, drag it anywhere.
   It fades back when you're not using it and lights up when you point at it. */
.mb-row { display: flex; align-items: center; gap: 8px; pointer-events: none; transition: opacity .7s ease; }
.mb-idle:not(.mb-busy):not(.mb-has-badge) .mb-row { opacity: .4; }
.mb-left { align-items: flex-start; }
.mb-penwrap { position: relative; pointer-events: auto; display: inline-flex; }
.mb-dragging, .mb-dragging * { cursor: grabbing !important; }
.mb-dragging .mb-row { opacity: 1; }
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
  pointer-events: auto; position: absolute; right: 0; bottom: calc(100% + 8px); width: min(300px, calc(100vw - 24px)); box-sizing: border-box; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); border-radius: 18px; box-shadow: var(--shadow-lift); padding: 4px 0 6px;
  transform-origin: 85% 100%; opacity: 0; transform: translateY(8px) scale(.96); visibility: hidden;
  transition: opacity .16s ease, transform .2s var(--ease), visibility 0s linear .2s;
}
.mb-quick-open .mb-quick { opacity: 1; transform: none; visibility: visible; transition: opacity .2s ease, transform .38s var(--spring), visibility 0s; }
.mb-qrow { padding: 8px 16px 6px; }
.mb-qlabel { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--ink); margin-bottom: 7px; }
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
.mb-qswitch { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 40px; padding: 6px 16px; margin-top: 2px; font-size: 12.5px; font-weight: 600; color: var(--ink); text-align: left; box-sizing: border-box; }
.mb-bar .mb-qswitch:focus-visible { outline-offset: -3px; border-radius: 12px; }
.mb-sw { position: relative; flex: none; width: 34px; height: 20px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 16%, transparent); transition: background .2s ease; }
.mb-sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .3s var(--spring); }
.mb-qswitch[aria-checked="true"] .mb-sw { background: #34c759; }
.mb-qswitch[aria-checked="true"] .mb-sw::after { transform: translateX(14px); }
.mb-bar .mb-qswitch:active { transform: none; }
.mb-qfoot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 2px 0 0; padding: 9px 16px 5px; border-top: .5px solid var(--line); font-size: 11.5px; color: var(--muted); }
.mb-qfoot span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mb-qall { flex: none; color: var(--focus); font-weight: 600; font-size: 12px; padding: 3px 7px; margin-right: -7px; border-radius: 7px; }
.mb-qall:hover { background: color-mix(in srgb, var(--focus) 11%, transparent); }

/* when ✎ has been moved to the left or top of the screen, things open the other way */
.mb-left .mb-tray, .mb-left .mb-quick { right: auto; left: 0; transform-origin: 15% 100%; }
.mb-top .mb-tray, .mb-top .mb-quick { bottom: auto; top: calc(100% + 8px); transform-origin: 85% 0; }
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
.mb-pen { color: var(--focus); font-size: 13px; }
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

/* tray */
.mb-tray {
  pointer-events: auto; position: absolute; right: 0; bottom: calc(100% + 8px);
  width: min(360px, calc(100vw - 24px)); max-height: min(60vh, calc(100vh - 80px)); box-sizing: border-box;
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); border-radius: 18px; box-shadow: var(--shadow-lift);
  transform-origin: 85% 100%; opacity: 0; transform: translateY(8px) scale(.96); visibility: hidden;
  transition: opacity .16s ease, transform .2s var(--ease), visibility 0s linear .2s;
}
.mb-open .mb-tray { opacity: 1; transform: none; visibility: visible; transition: opacity .2s ease, transform .38s var(--spring), visibility 0s; }

.mb-notice {
  display: flex; align-items: center; gap: 8px; margin: 10px 10px 0; padding: 7px 8px 7px 11px; border-radius: 9px;
  background: color-mix(in srgb, var(--focus) 10%, var(--paper)); font-size: 12px; color: var(--ink);
}
.mb-notice[hidden] { display: none; }
.mb-notice-text { flex: 1; min-width: 0; }
.mb-notice-act { flex: none; color: var(--focus); font-weight: 600; font-size: 12px; padding: 2px 6px; border-radius: 6px; white-space: nowrap; }
.mb-notice-act:hover { background: color-mix(in srgb, var(--focus) 12%, transparent); }

.mb-head { display: flex; align-items: center; gap: 2px; min-height: 28px; padding: 10px 8px 8px 16px; }
.mb-title { font-weight: 650; font-size: 14px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.mb-count { margin: 0 auto 0 5px; color: var(--muted); font-size: 12.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
/* progress toward all green: one slim bar in the level colours */
.mb-prog { display: flex; align-items: center; gap: 10px; padding: 0 16px 10px; font-size: 12px; color: var(--muted); }
.mb-prog[hidden] { display: none; }
.mb-prog-bar { flex: 1; display: flex; height: 6px; border-radius: 999px; overflow: hidden; background: var(--chip); gap: 1.5px; }
.mb-prog-bar i { display: block; height: 100%; background: var(--mb-c); transition: flex-grow .4s var(--ease); min-width: 0; }
.mb-prog-txt { white-space: nowrap; font-variant-numeric: tabular-nums; }
.mb-prog-txt b { color: var(--ink); font-weight: 600; }
.mb-allgreen .mb-prog-txt { color: var(--mb-got); font-weight: 600; }
.mb-prog-act, .mb-revise { color: var(--focus); font-weight: 600; font-size: 12px; padding: 2px 8px; border-radius: 999px; background: color-mix(in srgb, var(--focus) 10%, var(--chip)); white-space: nowrap; }
.mb-prog-act[hidden], .mb-revise[hidden], .mb-send[hidden], .mb-prog-bar[hidden] { display: none; }
.mb-send { color: #fff; font-weight: 600; font-size: 12px; padding: 2px 10px; border-radius: 999px; background: var(--focus); white-space: nowrap; transition: transform .2s var(--spring), opacity .15s ease; }
.mb-send:hover { opacity: .9; }
.mb-bar .mb-send:active { transform: scale(.94); }
.mb-streak { flex: none; height: 24px; padding: 0 8px; border-radius: 999px; font-size: 12.5px; font-weight: 650; color: var(--ink); font-variant-numeric: tabular-nums; transition: background-color .15s ease, transform .2s var(--spring); }
.mb-streak:hover { background: var(--chip); }
.mb-bar .mb-streak:active { transform: scale(.94); }
.mb-streak[hidden] { display: none; }
.mb-send.mb-quiet { color: var(--muted); background: var(--chip); }
/* a study session (IDEAS step 10): one quiet line under the title, in every chat */
.mb-sess { display: flex; align-items: center; gap: 4px; min-height: 26px; margin: -4px 10px 8px; padding: 0 4px 0 6px; font-size: 12px; color: var(--muted); }
.mb-sess[hidden], .mb-sess [hidden] { display: none !important; }
.mb-sess-start { display: inline-flex; align-items: center; gap: 7px; height: 24px; margin-left: -2px; padding: 0 9px 0 8px; border-radius: 999px; font-size: 12px; font-weight: 500; color: var(--muted); transition: color .15s ease, background-color .15s ease; }
.mb-sess-start::before { content: ""; width: 7px; height: 7px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px currentColor; flex: none; }
.mb-sess-start:hover { color: var(--focus); background: color-mix(in srgb, var(--focus) 10%, var(--chip)); }
.mb-sess-dot { width: 7px; height: 7px; margin-right: 3px; border-radius: 50%; background: #34c759; flex: none; box-shadow: 0 0 0 3px color-mix(in srgb, #34c759 20%, transparent); }
.mb-sess-name { font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.mb-sess-n { white-space: nowrap; font-variant-numeric: tabular-nums; margin-right: auto; padding-left: 2px; }
.mb-sess-act { flex: none; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; color: var(--focus); white-space: nowrap; transition: color .15s ease, background-color .15s ease; }
.mb-sess-act:hover { background: color-mix(in srgb, var(--focus) 10%, var(--chip)); }
.mb-sess-act.mb-quiet { color: var(--muted); font-weight: 500; }
.mb-sess-act.mb-quiet:hover { color: var(--ink); background: var(--chip); }
.mb-sess-all { margin-left: auto; }
.mb-sess-form { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
.mb-sess-form input {
  flex: 1; min-width: 0; height: 28px; box-sizing: border-box; padding: 0 10px; border: 0; border-radius: 9px; background: var(--paper); color: var(--ink);
  font: inherit; font-size: 12.5px; outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus) 45%, transparent);
}
.mb-sess-form input::placeholder { color: var(--muted); }
.mb-sess-go { flex: none; height: 26px; padding: 0 12px; border-radius: 999px; background: var(--focus); color: #fff; font-size: 12px; font-weight: 600; transition: transform .2s var(--spring), opacity .15s ease; }
.mb-sess-go:hover { opacity: .9; }
.mb-bar .mb-sess-go:active { transform: scale(.94); }
/* while a session is on, a small green dot on the pill says so */
.mb-in-session .mb-pill::before { content: ""; width: 6px; height: 6px; margin-left: -3px; border-radius: 50%; background: #34c759; flex: none; }
.mb-prog-stuck { display: none; flex: 1; white-space: nowrap; }
.mb-prog-stuck b { color: var(--ink); font-weight: 600; }
.mb-prog.mb-plain .mb-prog-bar, .mb-prog.mb-plain .mb-prog-txt { display: none; }
.mb-prog.mb-plain.mb-has-stuck .mb-prog-stuck { display: inline; }
.mb-topic { display: flex; align-items: center; gap: 6px; min-height: 22px; padding: 8px 8px 2px 14px; font-size: 11px; font-weight: 600; color: var(--muted); letter-spacing: .01em; }
.mb-topic[hidden] { display: none; }
.mb-topic-n { font-weight: 500; opacity: .7; font-variant-numeric: tabular-nums; }
.mb-topic-send { margin-left: auto; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 600; color: var(--focus); background: transparent; opacity: 0; transition: opacity .15s ease, background-color .15s ease; }
.mb-topic:hover .mb-topic-send, .mb-topic-send:focus-visible { opacity: 1; }
.mb-topic-send:hover { background: color-mix(in srgb, var(--focus) 10%, var(--chip)); }
.mb-topic-send[hidden] { display: none; }
/* sections by level (only once something is sorted) */
.mb-sec[hidden] { display: none; }
.mb-sec + .mb-sec { margin-top: 4px; }
.mb-sec-h { display: none; align-items: center; gap: 7px; min-height: 26px; padding: 4px 6px 2px 12px; font-size: 11.5px; font-weight: 650; letter-spacing: .02em; color: var(--muted); }
.mb-grouped .mb-sec-h { display: flex; }
.mb-sec-h::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--mb-c); flex: none; }
.mb-grouped .mb-sec[data-sec="none"] .mb-dot { background: transparent; border: 1.5px solid color-mix(in srgb, var(--muted) 55%, transparent); }
.mb-sec[data-sec="none"] .mb-sec-h::before { background: transparent; box-shadow: inset 0 0 0 1.5px var(--line); }
.mb-sec-n { font-weight: 500; font-variant-numeric: tabular-nums; opacity: .8; }
.mb-sec-acts { margin-left: auto; display: flex; gap: 4px; }
.mb-sec-act { height: 22px; padding: 0 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; color: var(--mb-c); background: color-mix(in srgb, var(--mb-c) 11%, var(--chip)); white-space: nowrap; letter-spacing: 0; transition: background-color .15s ease, transform .2s var(--spring); }
.mb-sec-act:hover { background: color-mix(in srgb, var(--mb-c) 18%, var(--chip)); }
.mb-bar .mb-sec-act:active { transform: scale(.94); }
.mb-sec-act.mb-quiet { color: var(--muted); background: transparent; }
.mb-sec-act.mb-quiet:hover { color: var(--ink); background: var(--chip); }
.mb-sec-act.mb-confirm { color: #fff; background: #c4372c; }
/* Recently deleted, at the bottom of the list */
.mb-trash { margin: 6px 0 0; border-top: .5px solid var(--line); padding-top: 4px; }
.mb-trash[hidden] { display: none; }
.mb-trash-t { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 12px; border-radius: 10px; font-size: 12px; color: var(--muted); text-align: left; }
.mb-trash-t:hover { color: var(--ink); background: var(--chip); }
.mb-trash-t .mb-caret2 { font-size: 9px; transition: transform .2s ease; }
.mb-trash-open .mb-trash-t .mb-caret2 { transform: rotate(90deg); }
.mb-trash-list { display: none; }
.mb-trash-open .mb-trash-list { display: block; }
.mb-trow { display: flex; align-items: center; gap: 8px; padding: 5px 8px 5px 26px; font-size: 12.5px; }
.mb-trow span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
.mb-trow button, .mb-trash-empty { font-size: 11.5px; font-weight: 600; color: var(--focus); padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
.mb-trow button:hover, .mb-trash-empty:hover { background: color-mix(in srgb, var(--focus) 10%, var(--chip)); }
.mb-trash-empty { color: var(--muted); margin: 2px 0 4px 18px; font-weight: 500; }
.mb-close { width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); flex: none; transition: color .12s ease, background-color .12s ease; }
.mb-close:hover { background: var(--chip); color: var(--ink); }

/* search: once a chat has enough notes to need it */
.mb-search { position: relative; margin: 0 12px 10px; }
.mb-search[hidden] { display: none; }
.mb-search svg { position: absolute; left: 10px; top: 50%; width: 13px; height: 13px; margin-top: -6.5px; color: var(--muted); pointer-events: none; }
.mb-search input {
  width: 100%; box-sizing: border-box; height: 30px; padding: 0 28px 0 30px; border: 0; border-radius: 9px;
  background: var(--chip); color: var(--ink); font: inherit; font-size: 13px; outline: none;
  transition: box-shadow .15s ease, background-color .15s ease;
}
.mb-search input::placeholder { color: var(--muted); }
.mb-search input:focus { background: var(--paper); box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus) 45%, transparent); }
.mb-search input::-webkit-search-cancel-button { display: none; }
.mb-clear {
  position: absolute; right: 5px; top: 50%; width: 20px; height: 20px; margin-top: -10px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center; color: var(--muted);
}
.mb-clear[hidden] { display: none; }
.mb-clear:hover { color: var(--ink); }
.mb-clear svg { position: static; margin: 0; width: 12px; height: 12px; }
.mb-nomatch { padding: 18px 20px 22px; text-align: center; font-size: 12.5px; color: var(--muted); }
.mb-nomatch[hidden] { display: none; }
.mb-qs { color: var(--muted); font-weight: 500; font-size: 11px; margin-left: 6px; font-variant-numeric: tabular-nums; }
.mb-tools { display: flex; gap: 5px; padding: 2px 16px 12px; border-bottom: .5px solid var(--line); flex-wrap: wrap; }
.mb-tool {
  height: 26px; padding: 0 10px; border-radius: 999px; background: var(--chip); color: var(--muted);
  font-size: 12px; font-weight: 500; white-space: nowrap; transition: color .15s ease, background .15s ease, transform .2s var(--spring);
}
.mb-tool:hover:not(:disabled) { color: var(--focus); background: color-mix(in srgb, var(--focus) 12%, var(--chip)); }
.mb-bar .mb-tool:active:not(:disabled) { transform: scale(.94); }
.mb-tool:disabled { opacity: .4; cursor: default; }
.mb-tool[hidden] { display: none; }
.mb-export { margin-right: 4px; color: var(--focus); background: color-mix(in srgb, var(--focus) 10%, var(--chip)); }
.mb-tool.mb-done { color: var(--focus); background: color-mix(in srgb, var(--focus) 12%, var(--chip)); }
.mb-cards-how { width: 26px; padding: 0; font-weight: 650; }

/* flashcards: what to do with the file, in three steps (until you say Got it) */
.mb-ch {
  flex: none; position: relative; margin: 10px 12px 4px; padding: 11px 14px 12px; border-radius: 14px;
  background: color-mix(in srgb, var(--focus) 7%, var(--paper)); box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--focus) 24%, transparent);
  font-size: 12.5px; line-height: 1.45; color: var(--ink);
}
.mb-ch[hidden] { display: none; }
/* while the steps show they have the list to themselves (✕ or Got it brings it back), and scroll on a short window */
.mb-ch-on .mb-ch { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.mb-ch-on .mb-search, .mb-ch-on .mb-list, .mb-ch-on .mb-nomatch, .mb-ch-on .mb-empty { display: none !important; }
.mb-ch-on .mb-ch { margin-bottom: 12px; }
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

.mb-list {
  overflow-y: auto; overscroll-behavior: contain; flex: 1 1 auto; min-height: 0; padding: 6px;
  scrollbar-width: thin; scrollbar-color: var(--line) transparent;
}
.mb-list:empty, .mb-empty-list .mb-list { display: none; }
.mb-item { position: relative; border-radius: 12px; --mb-bg: transparent; }
.mb-item[hidden] { display: none; }
.mb-item + .mb-item { margin-top: 1px; }
.mb-item:hover, .mb-item:focus-within { --mb-bg: var(--chip); }
.mb-item.mb-focused { --mb-bg: color-mix(in srgb, var(--mb-c) 10%, var(--paper)); }
.mb-item.mb-focused:hover, .mb-item.mb-focused:focus-within { --mb-bg: color-mix(in srgb, var(--mb-c) 15%, var(--paper)); }
.mb-main {
  display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; column-gap: 10px; align-items: center;
  width: 100%; text-align: left; padding: 8px 10px; border-radius: 12px;
  background: var(--mb-bg); transition: background-color .15s ease;
}
.mb-bar .mb-main:focus-visible { outline-offset: -2px; }
.mb-focused .mb-main { box-shadow: inset 3px 0 0 var(--mb-c); }
.mb-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--mb-c); align-self: start; margin-top: 6px; box-sizing: border-box; }
.mb-text { min-width: 0; display: flex; flex-direction: column; }
.mb-quote { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mb-q { font-weight: 600; font-size: 13px; line-height: 18px; letter-spacing: -.005em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.mb-quote { font-size: 12px; line-height: 17px; color: var(--muted); margin-top: 1px; }
.mb-quote::before { content: "“"; }
.mb-quote::after { content: "”"; }
.mb-quote:empty { display: none; }
.mb-status { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--muted); white-space: nowrap; transition: opacity .12s ease; }
.mb-status:empty { display: none; }
.mb-item:hover .mb-status, .mb-item:focus-within .mb-status { opacity: 0; }
.mb-st-busy { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.mb-say { max-width: 150px; overflow: hidden; text-overflow: ellipsis; animation: mb-say-in .4s ease both; }
@keyframes mb-say-in { from { opacity: 0; } to { opacity: 1; } }
.mb-spin { width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--line); border-top-color: var(--focus); animation: mb-spin .8s linear infinite; }
@keyframes mb-spin { to { transform: rotate(360deg); } }
.mb-st-err {
  width: 16px; height: 16px; border-radius: 50%; background: #c4372c; color: #fff; font-weight: 700; font-size: 11px;
  display: inline-flex; align-items: center; justify-content: center;
}
.mb-st-pin { font-size: 11px; }
.mb-st-hidden { font-style: italic; }
.mb-st-lost { font-style: italic; }
.mb-hidden .mb-dot { background: transparent; border: 1.5px solid var(--mb-c); }
.mb-hidden .mb-q, .mb-hidden .mb-quote { opacity: .6; }

.mb-acts {
  position: absolute; right: 0; top: 0; bottom: 0; display: flex; align-items: center; gap: 2px; padding: 0 6px 0 16px; border-radius: 0 12px 12px 0;
  background: linear-gradient(to right, transparent, var(--mb-bg) 14px); opacity: 0; pointer-events: none; transition: opacity .12s ease;
}
.mb-item:hover .mb-acts, .mb-item:focus-within .mb-acts { opacity: 1; pointer-events: auto; }
.mb-act { width: 26px; height: 26px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); }
.mb-act:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
.mb-act svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.mb-tick:hover, .mb-tick.mb-on { color: var(--mb-got); }
.mb-tick.mb-on { background: color-mix(in srgb, var(--mb-got) 14%, transparent); }
.mb-key { color: #b7791f; }
.mb-item.mb-got .mb-q { color: color-mix(in srgb, var(--ink) 72%, transparent); }
.mb-act.mb-confirm { width: auto; padding: 0 9px; background: #c4372c; color: #fff; font-size: 11.5px; font-weight: 600; }
.mb-act.mb-confirm:hover { background: #a92e24; color: #fff; }

.mb-empty { padding: 22px 26px 26px; text-align: center; }
.mb-empty[hidden] { display: none; }
.mb-empty-icon {
  width: 34px; height: 34px; margin: 0 auto 10px; border-radius: 50%; background: var(--chip); color: var(--focus);
  display: flex; align-items: center; justify-content: center; font-size: 16px;
}
.mb-empty-main { font-size: 13px; font-weight: 600; }
.mb-empty-sub { font-size: 12px; color: var(--muted); margin-top: 4px; }

.dark .mb-st-err, .dark .mb-act.mb-confirm { background: #d9534a; }
.mb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

@media (max-width: 480px) {
  .mb-bar { right: 12px; bottom: 12px; }
  .mb-tray, .mb-quick { width: calc(100vw - 24px); }
}
@media (prefers-reduced-motion: reduce) {
  .mb-menu, .mb-menu-open .mb-menu, .mb-quick, .mb-quick-open .mb-quick, .mb-seg-thumb, .mb-sw::after { transition: none; }
  .mb-tray, .mb-open .mb-tray, .mb-caret, .mb-main, .mb-acts, .mb-status { transition: none; }
  .mb-tray { transform: none; }
  .mb-spin, .mb-pulse { animation-duration: 2.4s; }
  .mb-say { animation: none; }
}
`;

  const ICON = {
    eye: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.6 8S4 3.6 8 3.6 14.4 8 14.4 8 12 12.4 8 12.4 1.6 8 1.6 8z"/><circle cx="8" cy="8" r="2"/></svg>',
    eyeOff:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.3 3.8A6.9 6.9 0 0 1 8 3.6C12 3.6 14.4 8 14.4 8a12 12 0 0 1-1.7 2.3M10.2 11.9a5.9 5.9 0 0 1-2.2.5C4 12.4 1.6 8 1.6 8a12.3 12.3 0 0 1 2.6-3.1"/><path d="M2.5 2.5l11 11"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
    power: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2v5.3"/><path d="M4.6 4.4a5 5 0 1 0 6.8 0"/></svg>',
    sliders:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h6M12 4.5h1.5M2.5 11.5h1.5M7.5 11.5h6"/><circle cx="10.2" cy="4.5" r="1.7"/><circle cx="5.8" cy="11.5" r="1.7"/></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5L8 10l3.5-3.5"/></svg>',
    tick: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4 6.6 11.3 12.5 4.9"/></svg>',
    search: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4L14 14"/></svg>',
  };

  // Turn light LaTeX into readable plain text for the one-line quote preview.
  // (No KaTeX here: the list should stay cheap.)
  const GREEK = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega".split(" ");
  const GREEK_CH = "αβγδεζηθικλμνξπρστυφχψω";
  const SYM = { cdot: "·", cdots: "⋯", times: "×", div: "÷", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡", sim: "∼", propto: "∝", infty: "∞", to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", implies: "⇒", iff: "⇔", mapsto: "↦", pm: "±", mp: "∓", partial: "∂", int: "∫", iint: "∬", oint: "∮", sum: "Σ", prod: "Π", nabla: "∇", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅", forall: "∀", exists: "∃", neg: "¬", land: "∧", lor: "∨", mid: "|", vert: "|", lvert: "|", rvert: "|", Vert: "‖", lVert: "‖", rVert: "‖", langle: "⟨", rangle: "⟩", lt: "<", gt: ">", ell: "ℓ", hbar: "ℏ", varepsilon: "ε", varphi: "φ", vartheta: "θ", Delta: "Δ", Sigma: "Σ", Omega: "Ω", Theta: "Θ", Phi: "Φ", Psi: "Ψ", Lambda: "Λ", Gamma: "Γ", Pi: "Π", ldots: "…", dots: "…", circ: "∘", quad: " ", qquad: " " };
  GREEK.forEach((g, i) => (SYM[g] = GREEK_CH[i]));
  const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ", T: "ᵀ" };
  const SUB = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉", "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎", a: "ₐ", e: "ₑ", i: "ᵢ", j: "ⱼ", k: "ₖ", m: "ₘ", n: "ₙ", o: "ₒ", t: "ₜ", x: "ₓ" };
  // x^{n+1} -> xⁿ⁺¹ when every character has a small form, else x^(n+1)
  const ATOM = /^\s*(?:[^\s\\]|\\[A-Za-z]+)\s*$/; // one symbol: "x", "2" or "\\pi"
  const script = (mark, map, g) => (g && [...g].every((c) => map[c]) ? [...g].map((c) => map[c]).join("") : ATOM.test(g) ? mark + g.trim() : `${mark}(${g})`);
  // commands whose argument is simply shown (\mathbb{R} -> R, \hat{x} -> x)
  const KEEP_ARG = /\\(?:text(?:rm|bf|it|sf|tt)?|math(?:rm|bf|it|sf|tt|bb|cal|frak|scr)|operatorname\*?|boldsymbol|bm|mbox|hat|bar|vec|tilde|dot|ddot|overline|underline|widehat|widetilde|overrightarrow|underbrace|overbrace|boxed|(?:text)?color\{[^{}]*\})\s*\{([^{}]*)\}/g;
  function plain(s) {
    s = String(s == null ? "" : s);
    if (!/[$\\]/.test(s)) return s.replace(/\s+/g, " ").trim();
    const wrap = (x) => (ATOM.test(x) ? x.trim() : `(${x.trim()})`);
    for (let i = 0; i < 3; i++) {
      s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => `${wrap(a)}/${wrap(b)}`);
      s = s.replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, "$1√($2)").replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)");
      s = s.replace(KEEP_ARG, "$1");
    }
    s = s
      // a box or style around more than one level of braces: just its content (\boxed{…} -> …, not "boxed…")
      .replace(/\\(?:boxed|text(?:rm|bf|it|sf|tt)?|math(?:rm|bf|it|sf|tt|bb|cal|frak|scr)|operatorname\*?|boldsymbol|bm|mbox|overline|underline|widehat|widetilde)\s*(?=\{)/g, "")
      .replace(/\^\s*\{?\s*\\circ\s*\}?/g, "°") // 90^\circ -> 90°
      .replace(/\\begin\{[^{}]*\}(\{[^{}]*\})?|\\end\{[^{}]*\}/g, " ") // \begin{aligned} … \end{aligned}
      .replace(/\\\\(\[[^\]]*\])?/g, "; ") // line breaks in aligned / cases / matrices
      .replace(/\\[()[\]]/g, " ") // \( \) \[ \]
      .replace(/(?<!\\)\$\$?/g, "") // $ and $$, not \$
      .replace(/(?<!\\)&/g, " ") // alignment marks
      .replace(/\\(?:left|right|[bB]igg?)[lr]?(?![A-Za-z])\.?/g, "")
      .replace(/\\(?:displaystyle|textstyle|limits|nolimits)(?![A-Za-z])|\\!/g, "")
      .replace(/\\[,;:> ]/g, " ")
      .replace(/\^\{([^{}]*)\}/g, (_, g) => script("^", SUP, g))
      .replace(/_\{([^{}]*)\}/g, (_, g) => script("_", SUB, g))
      .replace(/\^([A-Za-z0-9+])/g, (_, g) => script("^", SUP, g)) // (x^+: the positive part)
      .replace(/_([A-Za-z0-9])/g, (_, g) => script("_", SUB, g))
      .replace(/(?<!\\)[{}]/g, "")
      .replace(/\\([A-Za-z]+)/g, (m, w) => (w in SYM ? SYM[w] : w))
      .replace(/\\([{}$%&#_|])/g, "$1");
    return s.replace(/\s+/g, " ").replace(/ ([,.;:)])/g, "$1").replace(/\( /g, "(").trim();
  }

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
    const call = (name, ...args) => {
      try {
        return actions[name] && actions[name](...args);
      } catch (err) {
        console.warn("[Margin bar]", name, err);
      }
    };

    // ---- state (in memory only) ----
    let isOpen = false;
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
    let lastFilterSig = null;
    let lastFocusedId = null;
    let notes = [];
    const rows = new Map(); // String(id) -> { row, sig, note }

    // ---- DOM ----
    const bar = el("div", "mb-bar");
    const tray = el("div", "mb-tray");
    tray.setAttribute("role", "dialog");
    tray.setAttribute("aria-label", "Notes in this chat");

    const noticeBox = el("div", "mb-notice");
    noticeBox.setAttribute("role", "status");
    noticeBox.hidden = true;
    const noticeText = el("span", "mb-notice-text");
    const noticeAct = button("mb-notice-act");
    noticeBox.append(noticeText, noticeAct);

    const head = el("div", "mb-head");
    const title = el("span", "mb-title", "Notes in this chat");
    const count = el("span", "mb-count");
    // progress toward all green
    const prog = el("div", "mb-prog");
    const progBar = el("div", "mb-prog-bar");
    const progTxt = el("span", "mb-prog-txt");
    const progAct = button("mb-prog-act", "Export ↓", "Download all your notes as one Markdown (.md) file");
    const progRev = button("mb-revise", "Revise", "Test yourself on these notes, one at a time: red ones first, green ones when they're due again");
    // Send to chat: what you got stuck on, as one ready prompt in the main chat box (you check it, then send)
    const progSend = button("mb-send", "Send to chat", "Put what you got stuck on into the chat box as one prompt, so the chat can plan your revision around it. You check it, then send");
    progSend.hidden = true;
    const progStuck = el("span", "mb-prog-stuck");
    prog.append(progBar, progTxt, progStuck, progRev, progSend, progAct);
    prog.hidden = true;
    const gearBtn = button("mb-close mb-gear", null, "All settings");
    gearBtn.innerHTML = ICON.sliders;
    gearBtn.setAttribute("aria-label", "All settings");
    gearBtn.hidden = !(opts.actions && opts.actions.settings);
    gearBtn.addEventListener("click", () => call("settings"));
    const closeBtn = button("mb-close", null, "Close");
    closeBtn.innerHTML = ICON.down;
    closeBtn.setAttribute("aria-label", "Close notes list");
    // 🔥 days in a row you've used Margin (from 2): tap it for a card to share
    const streakBtn = button("mb-streak", "", "");
    streakBtn.hidden = true;
    streakBtn.addEventListener("click", () => call("showCard"));
    head.append(title, count, streakBtn, gearBtn, closeBtn);

    // A study session (IDEAS step 10): "Start a session" when none is on (a name, then Enter);
    // while one is on: ● its name · its notes, from every chat · See all · End.
    const sess = el("div", "mb-sess");
    sess.hidden = !(actions.startSession && actions.seeSession);
    const sessStart = button("mb-sess-start", "Start a session", "Name what you're working on. Every note you make after that, in any chat on any AI, goes into it until you end it");
    const sessDot = el("span", "mb-sess-dot");
    const sessName = el("span", "mb-sess-name");
    const sessN = el("span", "mb-sess-n");
    const sessSee = button("mb-sess-act", "See all", "All this session's notes, from every chat, on one page");
    const sessEnd = button("mb-sess-act mb-quiet", "End", "End this session. Its notes stay where they are");
    // your notes page, on this chat's folder (every note from every chat, by subject)
    const sessAll = button("mb-sess-act mb-quiet mb-sess-all", "All notes", "Every note from every chat, in folders by subject, on your notes page");
    sessAll.hidden = !actions.allNotes;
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
    sess.append(sessStart, sessDot, sessName, sessN, sessSee, sessEnd, sessAll, sessForm);
    let session = null; // { id, name, count, chats } while one is on
    let sessTyping = false;
    function renderSession() {
      const on = !!session;
      bar.classList.toggle("mb-in-session", on);
      sessStart.hidden = on || sessTyping;
      sessForm.hidden = on || !sessTyping;
      for (const e of [sessDot, sessName, sessN, sessSee, sessEnd]) e.hidden = !on;
      sessAll.hidden = on || sessTyping || !actions.allNotes;
      pill.title = on ? `Margin notes for this ${label} chat · Session: ${session.name}` : `Margin notes for this ${label} chat`;
      if (!on) return;
      sessName.textContent = session.name;
      sessName.title = `Session: ${session.name}`;
      const c = session.count;
      sessN.textContent = `· ${c} note${c === 1 ? "" : "s"}${session.chats > 1 ? ` in ${session.chats} chats` : ""}`;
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
    sessStart.addEventListener("click", () => typeSession(true));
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
    sessAll.addEventListener("click", () => call("allNotes"));
    sessEnd.addEventListener("click", () => {
      const was = session;
      session = null;
      renderSession();
      sessStart.focus({ preventScroll: true });
      call("endSession", was);
    });

    const tools = el("div", "mb-tools");
    const tidyBtn = button("mb-tool", "Put all back", "Every note back beside its line, folded except the newest");
    const foldBtn = button("mb-tool", "Fold all", "Fold every note down to its question");
    const hideBtn = button("mb-tool", "Hide all", "Hide every note on the page (they stay listed here)");
    const copyBtn = button("mb-tool", "Copy all", "Copy this chat's notes as Markdown");
    const exportBtn = button("mb-tool mb-export", "Export", "Download all your notes, from every chat, as one Markdown (.md) file");
    exportBtn.hidden = !(opts.actions && opts.actions.exportAll);
    const cardsBtn = button("mb-tool mb-cards", "Flashcards ↓", "Save your notes from every chat as flashcards for Anki, the free flashcard app: one card per note");
    cardsBtn.hidden = !(opts.actions && opts.actions.exportCards);
    const cardsHow = button("mb-tool mb-cards-how", "?", "How do I use this?");
    cardsHow.setAttribute("aria-label", "How do I use flashcards?");
    cardsHow.hidden = cardsBtn.hidden;
    const sheetBtn = button("mb-tool mb-sheet", "Study sheet", "This chat's notes on one printable page: key ideas first, then what you're stuck on (print it, or save it as a PDF)");
    sheetBtn.hidden = !(opts.actions && opts.actions.studySheet);
    const shareBtn = button("mb-tool mb-share", "Share", "This chat's notes as a short summary for your group: the line, your question, the key answer. Copy it or save it");
    shareBtn.hidden = !(opts.actions && opts.actions.shareFindings);
    head.insertBefore(exportBtn, gearBtn); // it's about every chat, so it sits up top, not with this chat's tools
    const stuckBtn = button("mb-tool mb-stuck", "Stuck list ↓", "Download what you got stuck on as a file, with a ready-made prompt: drop it into this chat or any AI");
    stuckBtn.hidden = true;
    tools.append(tidyBtn, foldBtn, hideBtn, copyBtn, sheetBtn, shareBtn, stuckBtn, cardsBtn, cardsHow);

    // Flashcards are for Anki, which most people have never heard of: once the file is saved,
    // three short steps say what it is and what to do with the file. "Got it" puts them away for good
    // (saving again then just says so); the ? beside the button brings them back.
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
    const chOk = button("mb-ch-ok", "Got it", "Don't show these steps again (the ? beside Flashcards brings them back)");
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
      if (back) (cardsHow.hidden ? closeBtn : cardsHow).focus({ preventScroll: true });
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
    const SEARCH_FROM = 5; // notes in a chat before the search field shows

    const nomatch = el("div", "mb-nomatch");
    nomatch.hidden = true;

    const list = el("div", "mb-list");

    const empty = el("div", "mb-empty");
    empty.append(
      el("div", "mb-empty-icon", "✎"),
      el("div", "mb-empty-main", "Double-click any line of an answer to ask about just that line."),
      el("div", "mb-empty-sub", `Your notes on this ${label} chat will be listed here.`)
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

    tray.append(noticeBox, head, sess, searchBox, prog, tools, cardHelp, list, nomatch, empty);

    const pill = button("mb-pill");
    pill.setAttribute("aria-expanded", "false");
    pill.setAttribute("aria-haspopup", "dialog");
    pill.title = `Margin notes for this ${label} chat`;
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
    miSet.title = "Model, detail, shortcut";
    const menuCard = el("div", "mb-menu-card");
    menuCard.append(miPower, miSet);
    menu.append(menuCard);
    const penWrap = el("div", "mb-penwrap");
    penWrap.append(menu, power);
    const row = el("div", "mb-row");
    row.append(penWrap, pill);

    // quick settings: the model, how detailed answers are, colours
    const quick = el("div", "mb-quick");
    quick.setAttribute("role", "dialog");
    quick.setAttribute("aria-label", "Margin settings");
    bar.append(tray, quick, row);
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

    // ---- quick settings ----
    let quickOpen = false;
    const models = Array.isArray(opts.models) && opts.models.length ? opts.models : null;
    const LEN_NAMES = ["Brief", "Normal", "Deep"];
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
      head.append(el("span", "mb-title", "Settings"), el("span", "mb-count"), x);
      quick.append(head);
      const rk = el("div", "mb-qrow mb-qkey");
      const lk = el("div", "mb-qlabel", "Turn on/off");
      lk.append(el("small", null, "double-tap a key"));
      const names = KEY_LABEL();
      rk.append(lk, seg("On/off shortcut", KEYS.map((k) => ({ id: k, name: names[k] || "Off", hint: k === "off" ? "No shortcut" : `Double-tap ${names[k]} to turn Margin on or off` })), p.toggleKey || "Shift", (v) => {
        call("setPref", "toggleKey", v);
        setTimeout(renderQuick, 0); // the notes shortcut may have moved to another key
      }));
      quick.append(rk);
      if (models) {
        const r = el("div", "mb-qrow mb-qmodel");
        const l = el("div", "mb-qlabel", "Model");
        l.append(el("small", null, "for new notes"));
        r.append(l, seg("Model", models, p.model || "", (v) => call("setPref", "model", v)));
        quick.append(r);
      }
      const r2 = el("div", "mb-qrow mb-qlen");
      const l2 = el("div", "mb-qlabel", "Detail");
      l2.append(el("small", null, "answer length"));
      r2.append(l2, seg("Detail", LEN_NAMES.map((n, i) => ({ id: i, name: n })), Number.isInteger(p.length) ? p.length : 1, (v) => call("setPref", "length", v)));
      quick.append(r2);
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
    // In its own corner, ✎ mustn't sit on the site's message box (its model menu and Send
    // live there, and in a half-width window the box reaches the corner): it waits just above it.
    function offTheBox(inCorner) {
      if ((pos && !inCorner) || drag || !opts.box || document.hidden) return;
      let b = null;
      try {
        b = opts.box();
      } catch (_) {}
      const s = bar.style;
      const gap = innerWidth <= 480 ? 12 : 16; // the corner's margin (smaller on narrow windows)
      const w = power.offsetWidth || 32;
      const want = b && b.width && innerWidth - gap - w < b.right && innerWidth - gap > b.left && b.bottom > innerHeight - gap - w && b.top < innerHeight - gap ? `${Math.round(Math.max(gap, innerHeight - b.top + 10))}px` : "";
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
    for (const t of [row, tray, quick]) {
      t.addEventListener("pointerenter", () => {
        pointerIn = true;
        wake();
      });
      t.addEventListener("pointerleave", () => {
        pointerIn = false;
        wake();
      });
    }
    bar.addEventListener("focusin", wake);
    wake();

    // ---- rendering ----
    const noteSig = (n) =>
      [n.id, n.color, n.level || "", n.askedAt || 0, n.title, n.quote, n.questions || 1, n.busy ? n.say || 1 : 0, n.error || "", n.pinned ? 1 : 0, n.hidden ? 1 : 0, n.lost ? 1 : 0, n.focused ? 1 : 0, n.key ? 1 : 0, n.due ? 1 : 0, n.topic || "", n.stuck ? 1 : 0].join("\u0001");

    function makeRow(n) {
      const row = el("div", "mb-item");
      row.setAttribute("role", "listitem");
      row.dataset.id = String(n.id);
      const main = button("mb-main");
      const dot = el("span", "mb-dot");
      const text = el("span", "mb-text");
      text.append(el("span", "mb-q"), el("span", "mb-quote"));
      main.append(dot, text, el("span", "mb-status"));
      const acts = el("span", "mb-acts");
      const tick = button("mb-act mb-tick");
      tick.innerHTML = ICON.tick;
      const eye = button("mb-act mb-eye");
      const del = button("mb-act mb-del", null, "Delete (it goes to Recently deleted)");
      del.setAttribute("aria-label", "Delete note");
      del.innerHTML = ICON.x;
      acts.append(tick, eye, del);
      row.append(main, acts);
      return row;
    }

    function fillRow(row, n) {
      const [main, acts] = row.children;
      const [, text, status] = main.children;
      const titleText = String(n.title || "").replace(/\s+/g, " ").trim() || "Untitled note";
      const quoteText = plain(n.quote);
      row.style.setProperty("--mb-c", n.color || "var(--focus)");
      row.classList.toggle("mb-focused", !!n.focused);
      row.classList.toggle("mb-hidden", !!n.hidden);
      row.classList.toggle("mb-is-busy", !!n.busy);
      row.classList.toggle("mb-is-error", !!n.error);
      row.classList.toggle("mb-is-pinned", !!n.pinned);
      row.classList.toggle("mb-got", n.level === "got");
      text.children[0].textContent = titleText;
      if (n.key) text.children[0].prepend(el("span", "mb-key", "★ ")); // a key idea (Margin's guess from the conversation)
      if (n.questions > 1) text.children[0].append(el("span", "mb-qs", `${n.questions} questions`));
      text.children[1].textContent = quoteText;
      const asked = String(n.asked || "").replace(/\s+/g, " ").trim();
      main.title = [titleText, asked && asked !== titleText ? `You asked: ${asked}` : "", quoteText ? `On: “${quoteText}”` : ""].filter(Boolean).join("\n");
      main.setAttribute("aria-label", `${titleText}${quoteText ? `, on “${quoteText}”` : ""}${n.busy ? ", thinking" : ""}${n.error ? ", error" : ""}${n.hidden ? ", hidden" : ""}${n.lost ? ", its line isn't on the page" : ""}. Jump to note`);
      if (n.focused) main.setAttribute("aria-current", "true");
      else main.removeAttribute("aria-current");

      status.textContent = "";
      if (n.busy) {
        const b = el("span", "mb-st-busy");
        b.append(el("span", "mb-spin"), el("span", "mb-say", n.say || "Thinking…"));
        status.append(b);
      }
      if (n.error) {
        const e = el("span", "mb-st-err", "!");
        e.title = String(n.error);
        status.append(e);
      }
      if (n.pinned) {
        const p = el("span", "mb-st-pin", "📌");
        p.title = "Pinned to the screen";
        status.append(p);
      }
      if (n.hidden) status.append(el("span", "mb-st-hidden", "hidden"));
      if (n.lost) {
        const l = el("span", "mb-st-lost", "line not found");
        l.title = "Its line isn't on the page right now. Click to see the note anyway.";
        status.append(l);
      }

      const tick = acts.children[0];
      const got = n.level === "got";
      const gotName = (levelById("got") || {}).name || "Got it";
      tick.classList.toggle("mb-on", got);
      tick.title = got ? `${gotName} ✓ (click to undo)` : `${gotName}: tick it off`;
      tick.setAttribute("aria-label", tick.title);
      tick.setAttribute("aria-pressed", String(got));
      const eye = acts.children[1];
      eye.innerHTML = n.hidden ? ICON.eyeOff : ICON.eye;
      const eyeLabel = n.hidden ? "Show note" : "Hide note";
      eye.title = eyeLabel;
      eye.setAttribute("aria-label", eyeLabel);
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
      count.textContent = notes.length ? `· ${notes.length}` : "";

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
      // Once a chat has two or more topics, notes on the same topic sit together under a small
      // label, in the order the topics came up (notes without one last, under Other).
      const secOf = (n) => (SECS.includes(n.level) ? n.level : "none");
      const byTopic = new Set(notes.map(topicOf).filter(Boolean)).size >= 2;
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
          const order = [...groups.keys()].filter(Boolean).concat(groups.has("") ? [""] : []);
          for (const k of order) {
            const g = groups.get(k);
            if (k || order.length > 1) seq.push(topicLabel(key, k, g, keep));
            for (const n of g.notes) seq.push(rows.get(String(n.id)).row);
          }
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
      applyFilter();

      const none = !notes.length;
      empty.hidden = !none;
      renderTrash();
      bar.classList.toggle("mb-empty-list", none && trash.hidden);
      for (const b of [tidyBtn, hideBtn, copyBtn, exportBtn]) b.disabled = none;
      renderFoldBtn();
      tools.hidden = none; // nothing to tidy, fold or copy yet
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

    function renderProgress() {
      const L = getLevels();
      const c = { focus: 0, review: 0, got: 0, none: 0 };
      for (const n of notes) c[SECS.includes(n.level) ? n.level : "none"]++;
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
      progTxt.textContent = "";
      if (allGreen) progTxt.append(notes.length === 1 ? "All green" : `All ${notes.length} green. Nicely done`);
      else progTxt.append(el("b", null, String(c.got)), ` of ${notes.length} ${got ? got.name.toLowerCase() : "got it"}`);
      progAct.hidden = !allGreen || !actions.exportAll;
      const due = notes.filter((n) => n.due).length;
      progRev.hidden = !due || !actions.revise;
      progRev.textContent = `Revise ${due}`;
      if (due && !sorted) prog.hidden = false;
      // what you got stuck on (colours or not): one tap puts it in the chat box
      const stuck = notes.filter((n) => n.stuck);
      const sent = stuck.length && stuck.every((n) => n.askedAt);
      progSend.hidden = !stuck.length || !actions.sendToChat;
      progSend.textContent = sent ? "Send again" : "Send to chat";
      progSend.classList.toggle("mb-quiet", !!sent);
      stuckBtn.hidden = !stuck.length || !actions.stuckFile;
      progStuck.textContent = "";
      progStuck.append("Stuck on ", el("b", null, String(stuck.length)));
      prog.classList.toggle("mb-has-stuck", !progSend.hidden);
      prog.classList.toggle("mb-plain", !sorted);
      if (!progSend.hidden) prog.hidden = false;
      progBar.title = SECS.filter((k) => c[k]).map((k) => `${c[k]} ${k === "none" ? "not sorted" : (L.find((l) => l.id === k) || {}).name || k}`).join(" · ");
    }

    function renderSections() {
      const L = getLevels();
      for (const [key, S] of secs) {
        const lv = L.find((l) => l.id === key);
        const inSec = notes.filter((n) => (SECS.includes(n.level) ? n.level : "none") === key);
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
          const done = button("mb-sec-act mb-settle", `All ${((L.find((l) => l.id === "got") || {}).name || "got it").toLowerCase()} ✓`, "The main chat cleared them up: tick them all off");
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
      if (t.length) trashList.append(button("mb-trash-empty", "Empty", "Delete these for good"));
    }

    function renderNotice() {
      noticeBox.hidden = !notice;
      bar.classList.toggle("mb-has-badge", !!(notice && notice.badge));
      badge.textContent = (notice && notice.badge) || "";
      if (!notice) return;
      noticeText.textContent = notice.text || "";
      const a = notice.action;
      noticeAct.hidden = !a;
      noticeAct.textContent = a ? `${a.label} →` : "";
    }

    function renderFoldBtn() {
      foldBtn.textContent = allFolded ? "Unfold all" : "Fold all";
      foldBtn.disabled = !notes.length || !foldable;
      foldBtn.title = !foldable ? "Your notes are hidden. Show them to fold or unfold them" : allFolded ? "Open every note on the page again" : "Fold every note down to its title";
    }
    function renderHiddenBtn() {
      hideBtn.textContent = allHidden ? "Show all" : "Hide all";
      hideBtn.title = allHidden ? "Show every note on the page again" : "Hide every note on the page (they stay listed here)";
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

    progAct.addEventListener("click", () => call("exportAll"));
    progRev.addEventListener("click", () => call("revise"));
    progSend.addEventListener("click", () => call("sendToChat"));
    stuckBtn.addEventListener("click", () => call("stuckFile"));
    list.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.classList.contains("mb-topic-send")) return call("sendToChat", b.dataset.topic);
      if (b.classList.contains("mb-settle")) return call("settleFocus");
      if (b.classList.contains("mb-clear-got")) {
        // two steps, though it can be undone: a whole group at once deserves a second look
        if (!b.classList.contains("mb-confirm")) {
          b.classList.add("mb-confirm");
          b.textContent = "Clear all?";
          setTimeout(() => {
            if (b.isConnected) {
              b.classList.remove("mb-confirm");
              b.textContent = "Clear";
            }
          }, 2600);
          return;
        }
        return call("clearGot");
      }
      if (b === trashT) {
        trashOpen = !trashOpen;
        lastTrashSig = null;
        return renderTrash();
      }
      if (b.classList.contains("mb-restore")) return call("restore", b.closest(".mb-trow").dataset.id);
      if (b.classList.contains("mb-trash-empty")) {
        trashOpen = false;
        return call("emptyTrash");
      }
    });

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

    tidyBtn.addEventListener("click", () => call("tidy"));
    foldBtn.addEventListener("click", () => {
      allFolded = !allFolded;
      renderFoldBtn();
      call(allFolded ? "foldAll" : "unfoldAll");
    });
    hideBtn.addEventListener("click", () => {
      allHidden = !allHidden;
      renderHiddenBtn();
      call("setAllHidden", allHidden);
    });

    let copyTimer = 0;
    copyBtn.addEventListener("click", async () => {
      const md = String(call("exportMarkdown") || "");
      let ok = false;
      try {
        await navigator.clipboard.writeText(md);
        ok = true;
      } catch (_) {
        ok = fallbackCopy(md);
      }
      clearTimeout(copyTimer);
      copyBtn.textContent = ok ? "Copied ✓" : "Couldn't copy";
      copyBtn.classList.toggle("mb-done", ok);
      copyTimer = setTimeout(() => {
        copyBtn.textContent = "Copy all";
        copyBtn.classList.remove("mb-done");
      }, 1600);
    });
    const saveCards = async () => {
      const r = await call("exportCards");
      if (r && r.count && (r.help || !cardHelp.hidden)) showCardsHelp(r); // (already open: now it names the file)
      else if (r && r.count) cardInfo = r;
      return r;
    };
    cardsBtn.addEventListener("click", saveCards);
    chSave.addEventListener("click", saveCards);
    cardsHow.addEventListener("click", () => (cardHelp.hidden ? showCardsHelp() : hideCardsHelp(false)));
    chClose.addEventListener("click", () => hideCardsHelp(true));
    chOk.addEventListener("click", () => hideCardsHelp(true));
    sheetBtn.addEventListener("click", () => call("studySheet"));
    shareBtn.addEventListener("click", () => call("shareFindings"));
    let exportTimer = 0;
    exportBtn.addEventListener("click", async () => {
      const n = await call("exportAll");
      if (!n) return;
      clearTimeout(exportTimer);
      exportBtn.textContent = "Saved ✓";
      exportBtn.classList.add("mb-done");
      exportTimer = setTimeout(() => {
        exportBtn.textContent = "Export";
        exportBtn.classList.remove("mb-done");
      }, 1600);
    });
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
      if (btn.classList.contains("mb-main")) {
        call("jump", id);
        // On smaller screens get out of the way so the bubble is visible.
        if (window.innerWidth < 1100) setOpen(false);
      } else if (btn.classList.contains("mb-eye")) {
        call("toggleHidden", id);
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
          return sessStart.focus({ preventScroll: true });
        }
        if (path.includes(searchIn) && clearSearch()) return e.preventDefault(); // first Esc clears the search
        setOpen(false);
        return;
      }
      const t = path[0] || e.target;
      if (t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      setOpen(false);
    }
    // A click on the page (not on Margin's own UI) closes the tray.
    function onDown(e) {
      const path = e.composedPath ? e.composedPath() : [];
      if (path.includes(mount)) return;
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
      update: () => render(false),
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
        const on = n >= 2 && !!actions.showCard;
        streakBtn.hidden = !on;
        if (!on) return;
        streakBtn.textContent = `🔥 ${n}`;
        streakBtn.title = `${n} days in a row with Margin. Tap to see how you're doing`;
        streakBtn.setAttribute("aria-label", streakBtn.title);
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
        off = !!v; // off: no hover highlight, no new questions; notes and this list stay
        renderPower();
      },
      setPos(p) {
        pos = p && (p.h === "l" || p.h === "r") && (p.v === "t" || p.v === "b") && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
        applyPos();
        setTimeout(keepOffText, 300);
      },
      refreshPrefs() {
        if (quickOpen) renderQuick();
      },
      openSettings: () => setQuick(true),
      showCardsHelp: (info) => showCardsHelp(info),
      destroy() {
        clearInterval(boxTimer);
        window.removeEventListener("keydown", onKey, true);
        document.removeEventListener("pointerdown", onDown, true);
        window.removeEventListener("pointermove", onDragMove, true);
        window.removeEventListener("pointerup", onDragEnd, true);
        window.removeEventListener("pointercancel", onDragEnd, true);
        window.removeEventListener("resize", onResize);
        clearTimeout(idleTimer);
        clearTimeout(menuTimer);
        clearTimeout(copyTimer);
        bar.remove();
        rows.clear();
      },
    };
  }

  window.MarginBar = { css, create };
})();
