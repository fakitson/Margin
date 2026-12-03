// Styles for Margin's UI. They live inside a shadow root, so the site's styles
// can't break them and they can't leak into the site.
//
// Design: quiet paper-and-glass surfaces, one accent colour, soft layered shadows,
// generous corners, and motion that feels physical (things grow out of the line
// they belong to, lift when you pick them up, and settle when you let go).
window.MarginCSS = `
:host { all: initial; }
.root {
  --ink: #1d1d1f; --muted: #6e6e73; --faint: #a1a1a6;
  --bg: #ffffff; --paper: #fffefb; --chip: #f2f1ee; --line: rgba(0,0,0,.08); --hair: rgba(0,0,0,.06);
  --glass: rgba(255,254,251,.84); --glass-strong: rgba(255,254,251,.94);
  --focus: #c96442;
  --ring: 0 0 0 .5px rgba(0,0,0,.08);
  --shadow: 0 0 0 .5px rgba(0,0,0,.07), 0 2px 6px rgba(0,0,0,.05), 0 12px 28px rgba(0,0,0,.09);
  --shadow-lift: 0 0 0 .5px rgba(0,0,0,.08), 0 4px 10px rgba(0,0,0,.06), 0 24px 56px rgba(0,0,0,.16);
  --spring: cubic-bezier(.32,1.28,.54,1);
  --ease: cubic-bezier(.22,.8,.24,1);
  position: fixed; inset: 0; pointer-events: none; z-index: 2147483000;
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  color: var(--ink); -webkit-font-smoothing: antialiased; letter-spacing: -.003em;
}
.root.dark {
  --ink: #f5f5f7; --muted: #a1a1a6; --faint: #6e6e73;
  --bg: #1c1c1e; --paper: #2a2927; --chip: #3a3936; --line: rgba(255,255,255,.10); --hair: rgba(255,255,255,.07);
  --glass: rgba(42,41,39,.82); --glass-strong: rgba(42,41,39,.95);
  --focus: #e08a67;
  --ring: 0 0 0 .5px rgba(255,255,255,.10);
  --shadow: 0 0 0 .5px rgba(255,255,255,.09), 0 2px 6px rgba(0,0,0,.3), 0 14px 36px rgba(0,0,0,.4);
  --shadow-lift: 0 0 0 .5px rgba(255,255,255,.12), 0 6px 14px rgba(0,0,0,.35), 0 28px 64px rgba(0,0,0,.5);
}
button { -webkit-tap-highlight-color: transparent; }
button:active:not(:disabled) { transform: scale(.94); }

.clip { position: absolute; inset: 0; }
svg.wires { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
/* lines with notes and the wires to their notes: quiet unless it's the note you're on */
svg.wires path.w { fill: none; stroke-width: 1.25; stroke-linecap: round; stroke-linejoin: round; opacity: .38; }
svg.wires path.w.on { opacity: .7; }

/* the line under your mouse: a soft wash that glides from line to line */
.hover-mark {
  position: absolute; border-radius: 10px; pointer-events: none; opacity: 0;
  background: color-mix(in srgb, var(--focus) 7%, transparent); box-shadow: inset 2.5px 0 0 color-mix(in srgb, var(--focus) 55%, transparent);
  transition: top .22s var(--spring), left .22s var(--spring), width .22s var(--spring), height .22s var(--spring), opacity .2s ease;
}
.hover-mark.on { opacity: 1; }
.hover-mark.snap { transition: opacity .2s ease; }
.dark .hover-mark { background: color-mix(in srgb, var(--focus) 11%, transparent); }
.hover-mark.hint.on::after {
  content: "double-click to ask"; position: absolute; left: calc(100% + 12px); top: 50%; transform: translate(-4px, -50%);
  font-size: 11px; font-weight: 500; color: var(--muted); background: var(--glass); backdrop-filter: blur(12px) saturate(180%); -webkit-backdrop-filter: blur(12px) saturate(180%);
  box-shadow: var(--shadow); border-radius: 999px; padding: 3px 9px; white-space: nowrap; opacity: 0; animation: hint .35s var(--ease) .6s forwards;
}
@keyframes hint { to { opacity: 1; transform: translate(0, -50%); } }

/* "✎ Ask in a note" next to a selection: Margin's own orange, so it never reads as the site's button */
.sel-chip {
  position: absolute; pointer-events: auto; cursor: pointer; box-sizing: border-box; height: 28px;
  display: inline-flex; align-items: center; gap: 5px; padding: 0 12px 0 10px; border-radius: 999px;
  background: #c96442; color: #fff; font-size: 12.5px; font-weight: 600; letter-spacing: -.005em; line-height: 1; white-space: nowrap;
  box-shadow: 0 0 0 .5px rgba(0,0,0,.08), 0 1px 2px rgba(0,0,0,.08), 0 6px 16px rgba(201,100,66,.28); user-select: none;
  animation: chip .22s var(--spring); transition: left .18s var(--ease), top .18s var(--ease), background .15s ease, box-shadow .15s ease;
}
.sel-chip .ic { font-size: 12px; opacity: .92; }
@keyframes chip { from { opacity: 0; transform: scale(.9); } to { opacity: 1; transform: none; } }
.sel-chip:hover { background: #b5532f; box-shadow: 0 0 0 .5px rgba(0,0,0,.1), 0 2px 4px rgba(0,0,0,.1), 0 8px 20px rgba(201,100,66,.36); }
.sel-chip:active { transform: scale(.96); }
.root.dark .sel-chip { box-shadow: 0 0 0 .5px rgba(255,255,255,.12), 0 6px 16px rgba(0,0,0,.4); }

/* ---------- notes ---------- */
.card {
  position: absolute; pointer-events: auto; overflow: hidden; display: flex; flex-direction: column; z-index: 1;
  background: var(--glass-strong);
  border-radius: 16px; box-shadow: var(--shadow); border: 0;
  animation: pop .38s var(--spring); transform-origin: 0 0;
  transition: box-shadow .25s var(--ease);
  box-sizing: border-box; /* sizes are measured with getBoundingClientRect and saved as is */
  contain: layout paint style; will-change: transform; /* each note paints once and then just moves */
}
@keyframes pop { from { opacity: 0; transform: translateY(-6px) scale(.94); } to { opacity: 1; transform: none; } }
/* real glass only on the short-lived question box: blur behind notes that move with the page costs frames */
.card.composer { background: var(--glass); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); }
.card.pinned { box-shadow: var(--shadow-lift); }
.card.seen { animation: none; }
.card.dragging { cursor: grabbing; box-shadow: var(--shadow-lift); animation: none; transition: none; }
.card.dragging, .card.resizing { user-select: none; }
.card.settle { animation: settle .32s var(--spring); }
@keyframes settle { from { transform: scale(1.012); } to { transform: none; } }
.card.flash { animation: flash 1.2s var(--ease); }
@keyframes flash { 0%, 55% { box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--accent) 70%, transparent), var(--shadow); } 100% { box-shadow: var(--shadow); } }

.head {
  display: flex; align-items: center; gap: 2px; padding: 9px 6px 4px 14px; cursor: grab; user-select: none; touch-action: none; flex: none;
}
.dot { flex: none; width: 12px; height: 12px; border-radius: 50%; border: 0; box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--accent) 22%, transparent); background: var(--accent); cursor: pointer; padding: 0; margin-right: 8px; transition: transform .2s var(--spring); }
.dot:hover { transform: scale(1.2); }
.dot { position: relative; }
.dot::after { content: ""; position: absolute; inset: -8px; border-radius: 50%; } /* easier to hit */
.dot.plain { width: 8px; height: 8px; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
.dot.plain:hover { transform: scale(1.35); }
/* colour-coded notes read like coloured sticky notes */
.card.tinted { background: color-mix(in srgb, var(--accent) 9%, var(--glass-strong)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent), var(--shadow); }
.root.dark .card.tinted { background: color-mix(in srgb, var(--accent) 14%, var(--glass-strong)); }
.card.tinted.dragging { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent), var(--shadow-lift); }
.card.tinted .field, .card.tinted .more button { background: color-mix(in srgb, var(--paper) 72%, transparent); }
.root.dark .card.tinted .field, .root.dark .card.tinted .more button { background: rgba(255,255,255,.07); }
.card.tinted .more button:hover { background: color-mix(in srgb, var(--accent) 16%, var(--paper)); }
.root.dark .card.tinted .more button:hover { background: color-mix(in srgb, var(--accent) 22%, transparent); }
.card.tinted .title b { color: color-mix(in srgb, var(--accent) 55%, var(--ink)); }
.title { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; color: var(--ink); }
.title b { font-weight: 600; }
.card:not(.folded) .title { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.35; }
.turns > .q:first-child { display: none; }
.hb {
  flex: none; border: 0; background: none; color: var(--faint); width: 24px; height: 24px; border-radius: 8px; cursor: pointer;
  font: inherit; font-size: 12px; line-height: 1; padding: 0; display: inline-flex; align-items: center; justify-content: center;
  transition: background .15s ease, color .15s ease, opacity .2s ease, transform .15s var(--spring);
}
.card:hover .hb, .hb:focus-visible { color: var(--muted); }
/* fewer buttons at rest: bigger/hide show up when you point at the note */
.card:not(:hover) .hb[data-act="expand"]:not(:focus-visible), .card:not(:hover) .hb[data-act="min"]:not(:focus-visible) { opacity: 0; }
.hb:hover { background: var(--chip); color: var(--ink); }
.hb.on { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); }
.hb[data-act="pin"] { font-size: 11px; filter: grayscale(1); opacity: .7; }
.card:hover .hb[data-act="pin"] { opacity: 1; }
.hb[data-act="pin"].on { filter: none; opacity: 1; }
.card.inline .quote { display: none; }

/* the line this note is about: a quiet quote with the note's colour beside it */
.quote {
  margin: 0 14px; padding: 1px 0 1px 9px; font-size: 12px; line-height: 1.45; color: var(--muted);
  box-shadow: inset 2px 0 0 color-mix(in srgb, var(--accent) 55%, transparent);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer;
}
.quote b { display: none; }
.body .quote { margin: 0 0 8px; }
.body .quote + .turns { padding-top: 0; }
.card.composer > .quote { margin: 12px 40px 0 14px; }
.body .quote:hover { color: var(--ink); }
.grip {
  position: absolute; right: 3px; bottom: 3px; width: 12px; height: 12px; cursor: nwse-resize; touch-action: none; opacity: 0; transition: opacity .2s ease;
  background: radial-gradient(circle at 70% 70%, var(--faint) 1.2px, transparent 1.6px) 0 0 / 6px 6px;
}
.card:hover .grip { opacity: .8; }
.card.folded .body, .card.folded .foot, .card.folded .grip { display: none; }
.card.folded .head { padding-bottom: 9px; }
.card.composer { display: block; }
.body { padding: 4px 14px 10px; max-height: 340px; overflow: auto; flex: 1 1 auto; min-height: 0; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.card.expanded .body { max-height: min(70vh, 720px); }
.card.sized .body { max-height: none; }
.card.expanded .a { font-size: 14.5px; }
.q { font-weight: 600; font-size: 13px; margin: 12px 0 4px; letter-spacing: -.01em; }
.q + .a { margin-bottom: 8px; }
.a { font-size: 13.5px; line-height: 1.55; }
.a p { margin: 0 0 7px; } .a p:last-child { margin-bottom: 0; }
.a strong, .a b { font-weight: 650; }
.a ul, .a ol { margin: 2px 0 7px; padding-left: 18px; }
.a li { margin: 2px 0; }
.a code { background: var(--chip); padding: 1px 5px; border-radius: 5px; font: 12.5px ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace; }
.a pre { background: var(--chip); padding: 10px; border-radius: 10px; overflow: auto; }
.a pre code { background: none; padding: 0; }
.a .katex-display { margin: 8px 0; overflow-x: auto; overflow-y: hidden; }
.a .katex { font-size: 1.05em; }
.a table { border-collapse: collapse; margin: 4px 0 8px; font-size: .95em; display: block; overflow-x: auto; }
.a th, .a td { border-bottom: 1px solid var(--chip); padding: 3px 10px 3px 0; text-align: left; vertical-align: top; }
.a th { font-weight: 650; }
.turns > .a:last-child > * { animation: rise .3s var(--ease) both; }
.card.seen .turns > .a:last-child > *, .card:not(.busy) .turns > .a:last-child > * { animation: none; }
@keyframes rise { from { opacity: 0; transform: translateY(2px); } to { opacity: 1; transform: none; } }
/* while an answer arrives: a breathing dot at its end */
.card.busy .turns > .a:last-child > :last-child::after {
  content: ""; display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-left: 5px; vertical-align: middle;
  background: var(--accent); animation: breathe 1.1s ease-in-out infinite;
}
@keyframes breathe { 50% { opacity: .25; transform: scale(.7); } }
/* thinking: three soft lines shimmering */
.skel { display: flex; flex-direction: column; gap: 7px; padding: 4px 0 2px; }
.skel i { display: block; height: 9px; border-radius: 5px; background: linear-gradient(90deg, var(--chip) 0%, color-mix(in srgb, var(--accent) 14%, var(--chip)) 50%, var(--chip) 100%) 0 0 / 200% 100%; animation: shimmer 1.3s ease-in-out infinite; }
.skel i:nth-child(1) { width: 92%; } .skel i:nth-child(2) { width: 78%; animation-delay: .1s; } .skel i:nth-child(3) { width: 54%; animation-delay: .2s; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
.more { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.more button, .chips button {
  border: 0; background: var(--chip); color: var(--muted); border-radius: 999px;
  font: inherit; font-size: 12px; font-weight: 500; padding: 4px 10px; cursor: pointer; transition: background .15s ease, color .15s ease, transform .15s var(--spring);
}
.more button:hover, .chips button:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--chip)); }
.err { color: #c4372c; font-size: 13px; }
.dark .err { color: #ff8a80; }
.dots::after { content: "…"; animation: blink 1s infinite; }
@keyframes blink { 50% { opacity: .2; } }

/* follow-up: one rounded field, send arrow inside */
.foot { flex: none; display: flex; gap: 4px; align-items: center; padding: 2px 8px 10px 12px; }
.field { flex: 1; min-width: 0; position: relative; display: flex; align-items: flex-end; background: var(--chip); border-radius: 14px; transition: box-shadow .2s ease, background .2s ease; }
.field:focus-within { background: var(--bg); box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--accent) 55%, transparent); }
.foot input, .compose textarea {
  flex: 1; min-width: 0; border: 0; background: transparent; color: var(--ink); outline: none;
  font: inherit; font-size: 13px; padding: 7px 34px 7px 12px; resize: none;
}
.foot input::placeholder, .compose textarea::placeholder { color: var(--faint); }
.go {
  position: absolute; right: 4px; bottom: 4px; width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
  background: var(--accent); color: #fff; font-size: 13px; font-weight: 700; line-height: 1; display: flex; align-items: center; justify-content: center;
  opacity: 0; transform: scale(.6); pointer-events: none; transition: opacity .18s ease, transform .25s var(--spring);
}
.field.has-text .go { opacity: 1; transform: none; pointer-events: auto; }
.icon {
  text-decoration: none; border: 0; background: none; color: var(--faint); cursor: pointer; font: inherit; font-size: 13px;
  width: 28px; height: 28px; padding: 0; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; transition: background .15s ease, color .15s ease;
}
.icon:hover { background: var(--chip); color: var(--ink); }
.icon.done { color: #2f9e6e; }
.keep { white-space: nowrap; font-size: 12px; }
.keep.on { color: var(--accent); font-weight: 600; }
.send {
  border: 0; background: var(--focus); color: #fff; font: inherit; font-weight: 600; font-size: 13px;
  border-radius: 999px; padding: 6px 14px; cursor: pointer; transition: filter .15s ease, transform .15s var(--spring);
}
.send:hover { filter: brightness(1.06); }
.send:disabled { opacity: .5; cursor: default; }

/* answer length: Brief · Normal · Deep */
.len { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; outline: none; flex: none; touch-action: none; }
.len-track { position: relative; width: 46px; height: 20px; display: flex; align-items: center; justify-content: space-between; }
.len-track::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 3px; margin-top: -1.5px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 11%, transparent); }
.len-track i { position: relative; width: 5px; height: 5px; border-radius: 50%; background: color-mix(in srgb, var(--ink) 24%, transparent); }
.len-thumb {
  position: absolute; top: 50%; left: 0; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: #fff;
  box-shadow: 0 0 0 .5px rgba(0,0,0,.14), 0 1px 3px rgba(0,0,0,.22), inset 0 0 0 4px var(--accent); transition: left .32s var(--spring), transform .2s var(--spring);
}
.len[data-len="1"] .len-thumb { left: 50%; }
.len[data-len="2"] .len-thumb { left: 100%; }
.len:hover .len-thumb { transform: scale(1.12); }
.len:focus-visible .len-thumb { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent), 0 1px 3px rgba(0,0,0,.22), inset 0 0 0 4px var(--accent); }
.len-name { font-size: 11.5px; font-weight: 500; color: var(--muted); min-width: 42px; }
.len.compact { margin: 0 4px 0 6px; opacity: 0; transition: opacity .2s ease; }
.len.compact .len-name { display: none; }
.card:hover .len.compact, .foot:focus-within .len.compact { opacity: 1; }
.meta { margin-top: 10px; font-size: 11px; color: var(--faint); letter-spacing: .01em; }
.meta .model {
  font: inherit; color: inherit; background: none; border: 0; padding: 2px 6px; margin: -2px -2px -2px -6px; border-radius: 999px; cursor: pointer;
  display: inline-flex; align-items: center; gap: 3px; transition: color .15s ease, background .15s ease;
}
.meta .model .caret { font-size: 8px; opacity: .5; transform: translateY(-1px); transition: opacity .15s ease; }
.meta .model:hover .caret, .meta .model:focus-visible .caret { opacity: 1; }
.meta .model:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); }
.meta .model .arrow { color: var(--accent); }
.palette.menu { display: flex; flex-direction: column; gap: 1px; padding: 6px; min-width: 200px; transform-origin: 20px 0; }
.menu-h { font-size: 11px; color: var(--faint); padding: 4px 10px 6px; }
.mi {
  display: flex; align-items: baseline; gap: 8px; width: 100%; padding: 7px 10px; border: 0; border-radius: 10px; background: none;
  font: inherit; font-size: 13px; color: var(--ink); text-align: left; cursor: pointer; transition: background .12s ease;
}
.mi b { font-weight: 600; }
.mi span { color: var(--faint); font-size: 11.5px; flex: 1; }
.mi i { font-style: normal; color: var(--focus); opacity: 0; font-weight: 700; }
.mi.on i { opacity: 1; }
.mi:hover, .mi:focus-visible { background: color-mix(in srgb, var(--focus) 10%, transparent); outline: none; }

/* the question box */
.compose { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
.compose .field { border-radius: 14px; }
.compose textarea { min-height: 22px; max-height: 140px; padding: 9px 40px 9px 12px; line-height: 1.45; }
.compose .go { width: 28px; height: 28px; right: 5px; bottom: 5px; font-size: 15px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.compose .row { min-height: 18px; }
.x {
  position: absolute; top: 9px; right: 9px; width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
  background: none; color: var(--faint); font-size: 12px; display: flex; align-items: center; justify-content: center; transition: background .15s ease, color .15s ease;
}
.x:hover { background: var(--chip); color: var(--ink); }
.row { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
.hint { font-size: 11.5px; color: var(--faint); }
.hint a, .link { color: var(--muted); text-decoration: none; cursor: pointer; background: none; border: 0; font: inherit; font-size: 11.5px; padding: 0; }
.link:hover { color: var(--accent); }
kbd { font: 10.5px -apple-system, system-ui, sans-serif; padding: 0 4px; border-radius: 4px; background: var(--chip); color: var(--muted); }

/* a hidden note: a small numbered ring in the margin, level with its line */
.pin {
  position: absolute; z-index: 1; pointer-events: auto; cursor: pointer; width: 20px; height: 20px; border-radius: 50%; box-sizing: border-box;
  background: var(--glass-strong); color: var(--accent); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 70%, transparent), var(--ring);
  font-size: 10.5px; font-weight: 650; font-variant-numeric: tabular-nums; line-height: 1; display: flex; align-items: center; justify-content: center;
  opacity: .8; transition: transform .2s var(--spring), opacity .15s ease, background .15s ease, color .15s ease;
}
.pin:hover { transform: scale(1.12); opacity: 1; background: var(--accent); color: #fff; }

/* popovers: the colour palette and the model menu */
.palette {
  position: absolute; pointer-events: auto; display: grid; grid-template-columns: repeat(4, 22px); gap: 8px; padding: 10px;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-radius: 16px; box-shadow: var(--shadow-lift); z-index: 2147483000; animation: pop .26s var(--spring); transform-origin: 21px 0;
}
.palette.up { transform-origin: 21px 100%; }
.root.dark .palette { background: rgba(56,55,52,.96); } /* a step lighter than the note under it */
.sw { width: 22px; height: 22px; border-radius: 50%; border: 0; cursor: pointer; padding: 0; transition: transform .2s var(--spring), box-shadow .15s ease; }
.sw:hover { transform: scale(1.15); }
.sw:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--paper), 0 0 0 3.5px var(--focus); }
.sw.on { box-shadow: 0 0 0 2px var(--paper), 0 0 0 3.5px var(--ink); }
.root.dark .sw.on { box-shadow: 0 0 0 2px #383734, 0 0 0 3.5px var(--ink); }

/* the line you jumped to: the same wash as the hover highlight, in the note's colour, fading out */
.line-flash {
  position: absolute; border-radius: 10px; pointer-events: none; opacity: 0;
  background: color-mix(in srgb, var(--accent) 16%, transparent); box-shadow: inset 2.5px 0 0 var(--accent);
}
.line-flash.on { animation: lineflash 1.2s var(--ease); }
@keyframes lineflash { 0%, 45% { opacity: 1; } 100% { opacity: 0; } }

/* the first time: one short card, next to ✎ */
.welcome {
  position: absolute; right: 16px; bottom: 58px; width: 284px; box-sizing: border-box; pointer-events: auto;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-radius: 18px; box-shadow: var(--shadow-lift); padding: 14px 16px 12px; font-size: 13px; animation: up .45s var(--spring); transform-origin: 90% 100%;
}
@keyframes up { from { opacity: 0; transform: translateY(8px) scale(.96); } to { opacity: 1; transform: none; } }
.welcome > b { display: block; font-size: 14px; font-weight: 650; letter-spacing: -.01em; }
.welcome p { margin: 5px 0 12px; color: var(--muted); line-height: 1.5; }
.welcome p b { color: var(--ink); font-weight: 600; }
.welcome .row { gap: 10px; align-items: flex-end; }
.welcome .hint { line-height: 1.4; }
.welcome .send { flex: none; white-space: nowrap; }

/* short messages: top centre, out of the way of ✎, your notes and the site's own message box */
.toast {
  position: absolute; top: 14px; left: 0; right: 0; margin: 0 auto; width: max-content; max-width: min(460px, calc(100vw - 32px)); box-sizing: border-box; pointer-events: auto;
  background: color-mix(in srgb, var(--ink) 90%, transparent); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  color: var(--bg); padding: 7px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 500; line-height: 1.4; box-shadow: var(--shadow-lift);
  display: flex; gap: 12px; align-items: center; z-index: 2147483001; animation: drop .32s var(--spring);
  transition: opacity .2s ease, transform .2s ease;
}
.toast.out { opacity: 0; transform: translateY(-6px); }
@keyframes drop { from { opacity: 0; transform: translateY(-8px) scale(.96); } to { opacity: 1; transform: none; } }
.toast-act { border: 0; background: none; color: color-mix(in srgb, var(--focus) 70%, #fff); font: inherit; font-weight: 650; cursor: pointer; padding: 2px 0; white-space: nowrap; }
.toast-act:hover { text-decoration: underline; }
.dark .toast-act { color: #b4532f; }

@media (prefers-reduced-motion: reduce) {
  .card, .palette, .welcome, .toast, .sel-chip, .card.settle, .turns > .a:last-child > * { animation: none !important; }
  .hover-mark, .go, .hb, .dot, .sw, .pin, .toast { transition: none; }
}
`;
