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
  /* Margin's layer is laid out and painted on its own: opening the question box or moving a
     note never makes the browser walk the whole (often very long) chat page again */
  contain: strict;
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
/* the noted text: an airy tint that deepens softly to a hairline at its foot (Apple Books-like);
   a touch brighter under the mouse, a little more for the note you're on */
svg.wires .mk rect { transition: opacity .22s var(--ease); }
svg.wires .mk .t { opacity: .13; }
svg.wires .mk .b { opacity: .05; }
svg.wires .mk .u { opacity: .3; }
svg.wires .mk.hv .t { opacity: .18; }
svg.wires .mk.hv .b { opacity: .07; }
svg.wires .mk.hv .u { opacity: .44; }
svg.wires .mk.on .t { opacity: .22; }
svg.wires .mk.on .b { opacity: .085; }
svg.wires .mk.on .u { opacity: .56; }
.dark svg.wires .mk .t { opacity: .17; }
.dark svg.wires .mk .b { opacity: .07; }
.dark svg.wires .mk .u { opacity: .38; }
.dark svg.wires .mk.hv .t { opacity: .23; }
.dark svg.wires .mk.hv .b { opacity: .095; }
.dark svg.wires .mk.hv .u { opacity: .52; }
.dark svg.wires .mk.on .t { opacity: .28; }
.dark svg.wires .mk.on .b { opacity: .12; }
.dark svg.wires .mk.on .u { opacity: .66; }

/* the line under your mouse: a soft wash that glides from line to line */
.hover-mark {
  position: absolute; border-radius: 10px; pointer-events: none; opacity: 0;
  background: color-mix(in srgb, var(--focus) 7%, transparent); box-shadow: inset 2.5px 0 0 color-mix(in srgb, var(--focus) 55%, transparent);
  transition: top .12s var(--ease), left .12s var(--ease), width .12s var(--ease), height .12s var(--ease), opacity .06s linear;
}
.hover-mark.on { opacity: 1; }
.hover-mark.snap { transition: opacity .06s linear; }
.dark .hover-mark { background: color-mix(in srgb, var(--focus) 11%, transparent); }
.hover-mark.hint.on::after {
  content: "double-click to ask"; position: absolute; left: calc(100% + 12px); top: 50%; transform: translate(-4px, -50%);
  font-size: 11px; font-weight: 500; color: var(--muted); background: var(--glass); backdrop-filter: blur(12px) saturate(180%); -webkit-backdrop-filter: blur(12px) saturate(180%);
  box-shadow: var(--shadow); border-radius: 999px; padding: 3px 9px; white-space: nowrap; opacity: 0; animation: hint .35s var(--ease) .6s forwards;
}
@keyframes hint { to { opacity: 1; transform: translate(0, -50%); } }

/* "✎ Ask Margin" next to a selection: Margin's own orange, so it never reads as the site's button */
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
/* One grid for every note: 16px from the left edge for the title, the line, the answer,
   the chips and the follow-up field; 10px from the right for the buttons. Notes are opaque
   (the page never shows through the text you're reading); only the question box is glass. */
.card {
  --quiet: #8a8a8f; /* captions: quieter than body text, still readable */
  position: absolute; pointer-events: auto; overflow: hidden; display: flex; flex-direction: column; z-index: 1;
  max-height: var(--room, 92vh); /* never taller than what you see of the chat */
  container-type: inline-size; --pad: 16px;
  --card-bg: var(--paper);
  background: var(--card-bg);
  border-radius: 18px; box-shadow: var(--shadow); border: 0;
  animation: pop .32s var(--ease); transform-origin: 0 0;
  transition: box-shadow .25s var(--ease);
  box-sizing: border-box; /* sizes are measured with getBoundingClientRect and saved as is */
  contain: layout paint style; will-change: transform; /* each note paints once and then just moves */
}
.root.dark .card { --quiet: #8e8e93; }
@keyframes pop { from { opacity: 0; transform: translateY(-4px) scale(.97); } to { opacity: 1; transform: none; } }
/* real glass only on the short-lived question box: blur behind notes that move with the page costs frames */
.card.composer { background: var(--glass); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%); }
/* the question box is there the moment you double-click: a quick settle, never a slow fade-in */
.card.composer { animation: compose-in .1s var(--ease); }
@keyframes compose-in { from { opacity: .6; transform: translateY(-2px); } to { opacity: 1; transform: none; } }
.card.pinned { box-shadow: var(--shadow-lift); }
.card.seen { animation: none; }
.card.dragging { cursor: grabbing; box-shadow: var(--shadow-lift); animation: none; transition: none; }
.card.dragging, .card.resizing { user-select: none; }
.card.settle { animation: settle .28s var(--ease); }
@keyframes settle { from { transform: scale(1.012); } to { transform: none; } }
.card.flash { animation: flash 1.2s var(--ease); }
@keyframes flash { 0%, 55% { box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--accent) 70%, transparent), var(--shadow); } 100% { box-shadow: var(--shadow); } }
.card svg { display: block; flex: none; }

/* header: dot · question · buttons, all centred on the title's first line */
.head {
  display: flex; align-items: flex-start; gap: 0; padding: 12px 16px 7px; cursor: grab; user-select: none; touch-action: none; flex: none;
}
.dot { flex: none; position: relative; width: 10px; height: 10px; margin: 7px 9px 0 0; border-radius: 50%; border: 0; padding: 0; cursor: pointer; background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); transition: transform .2s var(--spring); }
.dot::after { content: ""; position: absolute; inset: -8px; border-radius: 50%; } /* easier to hit */
.dot:hover { transform: scale(1.25); }
.dot.plain { width: 8px; height: 8px; margin: 8px 10px 0 1px; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
.dot.plain:hover { transform: scale(1.4); }
.title { flex: 1; min-width: 0; padding-top: 3px; font-size: 13px; line-height: 18px; font-weight: 600; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; color: var(--ink); }
.title b { font-weight: 600; }
.star { margin-left: 6px; font-size: 11.5px; color: #d99a2b; }
.card:is(:not(.folded, .tight), .folding) .title { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.turns > .q:first-child { display: none; }
/* the buttons: they appear over the end of the title when you point at the note, so at rest the
   question gets the whole width and nothing reflows when they show up */
.hbs {
  position: absolute; top: 12px; right: 10px; display: flex; gap: 1px; padding-left: 28px; pointer-events: none;
  background: linear-gradient(90deg, transparent, var(--card-bg) 26px); opacity: 0; transition: opacity .18s ease;
}
.card:hover .hbs, .card:focus-within .hbs { opacity: 1; }
.hbs .hb { pointer-events: auto; } /* (the fade itself lets clicks through to the title) */
/* a pinned note shows its lit pin at rest, and nothing else: its title always leaves room for the
   pin (so nothing reflows on hover), and at rest there's no fade over the end of the title */
.card.pinned .title { padding-right: 24px; }
.card.pinned:not(:hover):not(:focus-within) .hbs { opacity: 1; background: none; padding-left: 0; }
.card.pinned:not(:hover):not(:focus-within) .hbs .hb:not(.on) { display: none; }
.hb {
  flex: none; border: 0; background: none; color: var(--faint); width: 24px; height: 24px; border-radius: 7px; cursor: pointer;
  font: inherit; font-size: 12px; line-height: 1; padding: 0; display: inline-flex; align-items: center; justify-content: center;
  transition: background .15s ease, color .15s ease, opacity .2s ease, transform .15s var(--spring);
}
.hb svg { width: 14px; height: 14px; }
.hb[data-act="min"] svg, .hb[data-act="del"] svg { width: 13px; height: 13px; }
/* at rest a note is just its dot, its question and its answer: the buttons come when you point at it
   (a pinned note keeps its pin lit, so you can see it's pinned) */
.card:hover .hb, .hb:focus-visible { color: var(--muted); }
.hb:hover { background: var(--chip); color: var(--ink); }
.hb.on, .card:hover .hb.on { color: var(--accent); }
.hb.on:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
/* reading it big is offered when there's more than the note can show */
.card:is(:not(.long), .folded):not(.big):not(.expanded) .hb[data-act="expand"], .card:not(.long) .read-big, .card.big .read-big { display: none; }
.hb .fill { fill: none; transition: fill .15s ease; }
.hb.on .fill { fill: currentColor; }
.card.inline .quote { display: none; }
.card:not(.composer):not(.free):not(.pinned) .body .quote { display: none; }

/* the line this note is about: a quiet quote with the note's colour beside it */
.quote {
  margin: 0 16px; padding: 0 0 0 10px; font-size: 12px; line-height: 17px; color: var(--muted);
  box-shadow: inset 2px 0 0 color-mix(in srgb, var(--accent) 50%, transparent);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer;
  transition: color .15s ease;
}
.quote b { display: none; }
.quote .katex { font-size: 1em; }
.body .quote { margin: 1px 0 12px; }
.body .quote:hover { color: var(--ink); }
.grip {
  position: absolute; right: 3px; bottom: 3px; width: 12px; height: 12px; cursor: nwse-resize; touch-action: none; opacity: 0; transition: opacity .2s ease;
  background: radial-gradient(circle at 70% 70%, var(--faint) 1.2px, transparent 1.6px) 0 0 / 6px 6px;
}
.card:hover .grip { opacity: .8; }
/* only its title: folded, or (tight) no room for more near the top of the chat until you click it
   (folding: on its way there. What's in it stays to be seen, until the note has closed over it) */
.card:is(.folded, .tight):not(.folding) :is(.body, .foot, .more, .lv-row), .card:is(.folded, .tight) .grip { display: none; }
.card:is(.folded, .tight):not(.folding) .head { padding-bottom: 12px; }
.card.folding :is(.body, .foot, .more) { pointer-events: none; animation: fold-away .16s ease both; }
@keyframes fold-away { to { opacity: 0; } }
.card.tight.sized { height: auto !important; }
/* ...and while its answer is on the way, a small circle in front of it */
.card.busy:is(.folded, .tight) .dot { display: none; }
.card.busy:is(.folded, .tight) .title::before { content: ""; box-sizing: border-box; display: inline-block; width: 12px; height: 12px; margin: 0 8px 0 0; vertical-align: -1.5px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 20%, transparent); border-top-color: var(--accent); animation: spin-turn 1.1s linear infinite; }
.card.composer { display: block; }

/* the answer */
.body { padding: 0 0 14px var(--pad); max-height: 340px; overflow: auto; flex: 1 1 auto; min-height: 0; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
/* a scrollbar stands in the margin: the text is as wide with it as without, so it never wraps anew */
.body > * { box-sizing: border-box; width: calc(100cqw - 2 * var(--pad)); }
.card.inline .body { padding-top: 2px; }
.card.expanded .body { max-height: min(70vh, 720px); }
.card.sized .body { max-height: none; }
.card.expanded .a { font-size: 14.5px; }
/* Read big: the note in the middle of the screen, in bigger type, over a soft shade */
.big-shade { position: fixed; inset: 0; background: rgba(0,0,0,.22); pointer-events: auto; z-index: 2147482990; animation: fade .2s ease; transition: opacity .18s ease; }
.root.dark .big-shade { background: rgba(0,0,0,.45); }
.big-shade.out { opacity: 0; pointer-events: none; }
.card.big {
  position: fixed !important; left: 50% !important; top: 4vh !important; width: min(860px, calc(100vw - 32px)) !important; height: auto !important; max-height: 92vh;
  transform: translateX(-50%) !important; z-index: 2147482991 !important; box-shadow: var(--shadow-lift); outline: none; animation: bigin .26s var(--ease);
}
@keyframes bigin { from { opacity: 0; transform: translateX(-50%) scale(.97); } }
.card.big { --pad: 28px; }
.card.big .body { max-height: none; padding-top: 4px; padding-bottom: 20px; }
.card.big .head { padding-left: 28px; }
.card.big .title { font-size: 16px; line-height: 22px; -webkit-line-clamp: 3; }
.card.big .a { font-size: 16.5px; line-height: 1.62; }
.card.big .quote { font-size: 14px; }
.card.big .q { font-size: 15px; line-height: 21px; }
.card.big .hbs { opacity: 1; }
.card.big .grip, .card.big .hb[data-act="pin"], .card.big .hb[data-act="dock"], .card.big .hb[data-act="min"] { display: none; }
.card.big .foot, .card.big .more-row { padding-left: 28px; padding-right: 28px; }
/* a follow-up starts a new little section: a hairline, then your question */
.q { font-weight: 600; font-size: 13px; line-height: 18px; letter-spacing: -.01em; margin: 14px 0 6px; padding-top: 14px; border-top: 1px solid var(--hair); }
/* Long words and links wrap instead of pushing the note wider; anything that really can't
   (a wide table, a code line, a long formula) scrolls sideways on its own. */
.a { font-size: 13.5px; line-height: 1.55; overflow-wrap: break-word; font-feature-settings: "kern"; text-rendering: optimizeLegibility; }
.a p { margin: 0 0 8px; } .a > :last-child, .a li > :last-child { margin-bottom: 0; }
.a p { overflow-x: auto; overflow-y: hidden; scrollbar-width: none; } /* (only a formula too long to wrap ever scrolls) */
.a strong, .a b { font-weight: 650; }
.a ul, .a ol { margin: 2px 0 8px; padding-left: 20px; }
.a li { margin: 3px 0; padding-left: 2px; }
.a li::marker { color: var(--quiet); }
.a ol > li::marker { font-variant-numeric: tabular-nums; font-size: .92em; }
.a code { background: color-mix(in srgb, var(--ink) 6.5%, transparent); padding: 1.5px 5px; border-radius: 5px; font: 12px/1.4 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.a pre { margin: 6px 0 10px; background: color-mix(in srgb, var(--ink) 5%, transparent); box-shadow: inset 0 0 0 .5px var(--line); padding: 10px 12px; border-radius: 10px; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; tab-size: 4; }
.a pre code { background: none; padding: 0; font-size: 12px; line-height: 1.55; white-space: pre; overflow-wrap: normal; }
.a blockquote { margin: 4px 0 8px; padding: 0 0 0 10px; color: var(--muted); box-shadow: inset 2px 0 0 var(--line); }
.a hr { border: 0; height: 1px; background: var(--hair); margin: 10px 0; }
.a .katex-display { margin: 8px 0; overflow-x: auto; overflow-y: hidden; padding: 3px 0; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.a .katex { font-size: 1.05em; }
/* tables: hairline rules, numbers in columns, and they scroll sideways instead of overflowing */
.a table { border-collapse: collapse; margin: 6px 0 10px; font-size: 12.5px; line-height: 1.45; display: block; max-width: 100%; overflow-x: auto; font-variant-numeric: tabular-nums; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.a th, .a td { border-bottom: 1px solid var(--line); padding: 5px 14px 5px 0; text-align: left; vertical-align: top; overflow-wrap: normal; min-width: 2em; }
.a th:last-child, .a td:last-child { padding-right: 2px; }
.a th { font-weight: 600; color: var(--ink); border-bottom-color: color-mix(in srgb, var(--ink) 22%, transparent); }
.a tr:last-child td { border-bottom: 0; }
.turns > .a:last-child > * { animation: rise .3s var(--ease) both; }
.card.seen .turns > .a:last-child > *, .card:not(.busy) .turns > .a:last-child > * { animation: none; }
@keyframes rise { from { opacity: 0; } to { opacity: 1; } }
/* while an answer arrives it keeps at least the room the "thinking" lines took, so the note
   doesn't shrink when the first words replace them and then grow again */
.card.busy .turns > .a:last-child { min-height: 50px; overflow-x: clip; }
/* (a new note: at least as high as the question box it comes from) */
.card.busy:not(.folded, .tight, .sized) { min-height: var(--least, 0px); }
/* …and a breathing dot at the end of the text (not under the "thinking" lines, not on its own line; it takes no room, so it never sends a word to the next line) */
.card.busy .turns > .a:last-child > p:last-child::after, .card.busy .turns > .a:last-child > :is(ul, ol):last-child > li:last-child::after {
  content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin: 0 -11px 0 5px; vertical-align: .1em;
  background: var(--accent); animation: breathe 1.4s ease-in-out infinite;
}
@keyframes breathe { 50% { opacity: .3; } }
/* waiting for the answer: one small circle turning, calm enough to keep reading beside it */
.skel { display: flex; align-items: center; min-height: 20px; padding: 2px 0; }
.spin { display: block; animation: spin-in .3s ease .15s both, spin-turn 1.1s linear infinite; }
.spin circle { fill: none; stroke-width: 2; stroke: color-mix(in srgb, var(--accent) 16%, transparent); }
.spin .arc { stroke: var(--accent); stroke-linecap: round; stroke-dasharray: 39.3; stroke-dashoffset: 30; transform-origin: 8px 8px; animation: spin-arc 1.6s ease-in-out infinite; }
@keyframes spin-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes spin-turn { to { transform: rotate(360deg); } }
@keyframes spin-arc { 0% { stroke-dashoffset: 33; transform: rotate(0); } 50% { stroke-dashoffset: 13; transform: rotate(140deg); } 100% { stroke-dashoffset: 33; transform: rotate(360deg); } }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
/* a formula still being written: a quiet placeholder until it's complete */
.tex-wait { display: block; height: 22px; margin: 8px auto; width: 40%; border-radius: 6px; background: linear-gradient(90deg, var(--chip) 0%, color-mix(in srgb, var(--accent) 12%, var(--chip)) 50%, var(--chip) 100%) 0 0 / 200% 100%; animation: shimmer 1.8s ease-in-out infinite; }
.tex-wait.inline { display: inline-block; height: .9em; width: 3em; margin: 0 2px; vertical-align: -.05em; }
.tex-src { font: 12px ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace; color: var(--muted); }

/* on the note you're on, after its one-click follow-ups: which model answered, copy, its chat */
.tail { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; min-width: 0; }
/* (the simple version: copy, the model and the chat's link show when you point at the note, like its other buttons) */
@media (hover: hover) {
  .root.nocolors.noquiz.nocards .card .tail { opacity: 0; transition: opacity .16s ease; }
  /* beside Simpler and the others, never on a row of its own (which would look empty until then): where there's little room, copy comes first */
  .root.nocolors.noquiz.nocards .card .tail { flex: 1 1 28px; flex-flow: row-reverse wrap; gap: 8px 2px; height: 28px; overflow: clip; overflow-clip-margin: 3px; }
  .root.nocolors.noquiz.nocards .card .tail > a { order: 1; }
  .root.nocolors.noquiz.nocards .card .tail > .meta { order: 2; }
  .root.nocolors.noquiz.nocards .card:is(:hover, :focus-within) .tail { opacity: 1; }
}
.meta { display: inline-flex; align-items: center; gap: 0 5px; margin-right: 4px; font-size: 11.5px; line-height: 20px; color: var(--quiet); letter-spacing: 0; white-space: nowrap; }
.ghost { height: 38px; } /* = .lv-row (12 + 26) */
/* how well you get it: three pills under the answer. Sorted, only the chosen one keeps its name. */
.lv-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-top: 12px; min-height: 26px; }
.lv-row.fresh { animation: fadein .35s var(--ease) both; }
.lv-ask { font-size: 11.5px; color: var(--quiet); margin-right: auto; }
.lv-row.sorted .lv-ask { display: none; }
.lv { display: flex; gap: 5px; margin-left: auto; }
.lv button {
  display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 11px 0 9px; border: 0; border-radius: 999px; cursor: pointer;
  background: var(--chip); color: var(--muted); font: inherit; font-size: 11.5px; font-weight: 550; white-space: nowrap;
  transition: background-color .15s ease, color .15s ease, transform .25s var(--spring), padding .2s var(--ease);
}
.lv button i { width: 8px; height: 8px; border-radius: 50%; background: var(--lv); flex: none; display: inline-flex; align-items: center; justify-content: center; }
.lv button i svg { width: 9px; height: 9px; stroke: #fff; stroke-width: 2.4; opacity: 0; }
.lv button:hover { color: color-mix(in srgb, var(--lv) 80%, var(--ink)); background: color-mix(in srgb, var(--lv) 14%, var(--chip)); }
.lv button:active { transform: scale(.93); }
.lv button.on { color: #fff; background: var(--lv); }
.lv button.on i { background: rgba(255,255,255,.95); width: 6px; height: 6px; }
.lv button.on .tick { width: 12px; height: 12px; background: transparent; }
.lv button.on .tick svg { opacity: 1; width: 12px; height: 12px; }
.lv-row.sorted .lv button:not(.on) { font-size: 0; gap: 0; padding: 0 8px; background: transparent; }
.lv-row.sorted .lv button:not(.on):hover { background: color-mix(in srgb, var(--lv) 14%, var(--chip)); }
/* the tick: a pop on the pill and the dot, then the note folds down to its title */
.card.ticked .lv button.on { animation: tickpop .5s var(--spring); }
.card.ticked .dot { animation: tickpop .5s var(--spring); }
@keyframes tickpop { 0% { transform: scale(.8); } 45% { transform: scale(1.18); } 100% { transform: scale(1); } }
/* a got-it note's dot is a little tick */
.dot.got { width: 13px; height: 13px; margin: 5.5px 8px 0 -1px; }
.dot.got::before { content: ""; position: absolute; left: 4.4px; top: 2.2px; width: 3px; height: 6px; border: solid #fff; border-width: 0 1.7px 1.7px 0; transform: rotate(45deg); }
@keyframes fadein { from { opacity: 0; } to { opacity: 1; } }
/* suggestions under the follow-up field: open (smoothly) only on the note you're working with */
.more { flex: none; display: grid; grid-template-rows: 0fr; opacity: 0; visibility: hidden; transition: grid-template-rows .26s var(--ease), opacity .2s ease, visibility 0s linear .26s; }
.more-in { min-height: 0; overflow: hidden; }
.more-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 0 16px 14px; }
.card.focus .more { grid-template-rows: 1fr; opacity: 1; visibility: visible; transition: grid-template-rows .26s var(--ease), opacity .2s ease .05s, visibility 0s; }
.card.focus .more.fresh { animation: grow .3s var(--ease) both; }
@keyframes grow { from { grid-template-rows: 0fr; opacity: 0; } to { grid-template-rows: 1fr; opacity: 1; } }
.more-row > button, .chips button {
  border: 0; background: var(--chip); color: var(--muted); border-radius: 999px; height: 28px; line-height: 28px; white-space: nowrap;
  font: inherit; font-size: 12.5px; font-weight: 500; padding: 0 12px; cursor: pointer; transition: background .15s ease, color .15s ease, box-shadow .15s ease, transform .15s var(--spring);
}
/* Claude Code: hand the line and question to the session, which can act on the repo */
.more-row > button.to-session { display: inline-flex; align-items: center; gap: 5px; color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--chip)); }
.more button.to-session svg { width: 12px; height: 12px; flex: none; }
/* importance: Margin's guess, tap to change */
.meta .imp { border: 0; background: none; padding: 0; font: inherit; font-size: inherit; color: var(--muted); cursor: pointer; }
.meta .imp.key { color: #b7791f; font-weight: 650; }
.meta .imp:hover { color: var(--accent); }
/* Test me: active recall in the note */
.more-row > button.quiz { display: inline-flex; align-items: center; gap: 5px; color: var(--accent); font-weight: 600; background: color-mix(in srgb, var(--accent) 10%, var(--chip)); }
.more button.quiz svg { width: 12px; height: 12px; flex: none; }
.tested { color: var(--muted); font-size: 11.5px; font-weight: 600; margin: 8px 0 2px; }
.a.quiz { border-left: 2.5px solid var(--accent); padding-left: 9px; font-weight: 500; }
.a.check.ok { border-left: 2.5px solid #2e9c5a; padding-left: 9px; }
.a.check.no { border-left: 2.5px solid #d6443a; padding-left: 9px; }
.mc { display: flex; flex-direction: column; gap: 5px; margin: 8px 0 2px; font-weight: 400; }
.mc-opt {
  display: flex; align-items: flex-start; gap: 8px; width: 100%; text-align: left; font: inherit; font-size: 12.5px; line-height: 1.4; color: var(--ink);
  background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 7px 10px; cursor: pointer;
  transition: border-color .15s ease, background .15s ease, transform .15s var(--spring);
}
.mc-opt:not([disabled]):hover { border-color: color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 6%, var(--paper)); }
.mc-opt:not([disabled]):active { transform: scale(.985); }
.mc-opt[disabled] { cursor: default; }
.mc-k { flex: none; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 650; color: var(--muted); background: var(--chip); margin-top: 1px; }
.mc-t { flex: 1; min-width: 0; }
.mc-t p { margin: 0; }
.mc-opt.right { border-color: #2e9c5a; background: color-mix(in srgb, #2e9c5a 10%, var(--paper)); }
.mc-opt.right .mc-k { background: #2e9c5a; color: #fff; }
.mc-opt.wrong { border-color: #d6443a; background: color-mix(in srgb, #d6443a 9%, var(--paper)); }
.mc-opt.wrong .mc-k { background: #d6443a; color: #fff; }
.mc-opt.dim { opacity: .55; }
.a.check.skip { border-left: 2.5px solid var(--line); padding-left: 9px; color: var(--muted); }
/* under a test question: how hard (one tap) and Not now, quiet until you point at them */
.mc-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 7px 0 0; font-weight: 400; }
.tlv { display: inline-flex; padding: 2px; border-radius: 999px; background: var(--chip); }
.tlv button, .mc-skip {
  font: inherit; font-size: 11.5px; line-height: 1; height: 22px; padding: 0 9px; border: 0; border-radius: 999px; cursor: pointer;
  color: var(--muted); background: none; transition: color .15s ease, background .15s ease, box-shadow .15s ease;
}
.tlv button:hover, .mc-skip:hover { color: var(--ink); }
.tlv button.on { color: var(--ink); background: var(--paper); box-shadow: 0 1px 2px rgba(0, 0, 0, .12); cursor: default; }
.mc-skip:hover { background: var(--chip); }
.more-row > button:hover, .chips button:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--chip)); }
.meta .model, .meta .by {
  font: inherit; color: inherit; background: none; border: 0; padding: 0 6px; margin: 0 -6px 0 -6px; height: 20px; border-radius: 999px;
  display: inline-flex; align-items: center; gap: 3px;
}
.meta .model { cursor: pointer; transition: color .15s ease, background .15s ease; }
.meta .model .caret { font-size: 8px; opacity: .55; transition: opacity .15s ease; }
.meta .model:hover .caret, .meta .model:focus-visible .caret { opacity: 1; }
.meta .model:hover, .meta .model:focus-visible { color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); outline: none; }
.meta .model .arrow { color: var(--accent); }

/* something went wrong: what happened, then what you can do */
.err { margin-top: 6px; padding: 8px 10px; border-radius: 10px; font-size: 12.5px; line-height: 1.45; color: #b3261e; background: color-mix(in srgb, #d93025 7%, transparent); }
.dark .err { color: #ff9b91; background: color-mix(in srgb, #ff6b5e 11%, transparent); }
.err-msg { display: block; }
.err-acts { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px; }
.err .link { font-size: 12px; color: var(--muted); }
.err .link.strong { color: inherit; font-weight: 600; }
.err .link:hover { color: var(--ink); text-decoration: underline; }
.dots::after { content: "…"; animation: blink 1s infinite; }
@keyframes blink { 50% { opacity: .2; } }

/* follow-up: one rounded field, send arrow inside, then ↗ and copy */
.foot { flex: none; display: flex; align-items: center; padding: 0 16px 14px; }
.field { flex: 1; min-width: 0; position: relative; display: flex; align-items: flex-end; background: var(--chip); border-radius: 17px; transition: box-shadow .2s ease, background .2s ease; }
.field:focus-within { background: var(--bg); box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 50%, transparent), 0 0 0 4px color-mix(in srgb, var(--accent) 12%, transparent); }
.foot input, .compose textarea {
  flex: 1; min-width: 0; border: 0; background: transparent; color: var(--ink); outline: none;
  font: inherit; font-size: 13px; line-height: 18px; padding: 8px 36px 8px 14px; resize: none;
}
.foot input:disabled { cursor: default; }
.foot input::placeholder, .compose textarea::placeholder { color: var(--faint); }
.go {
  position: absolute; right: 5px; bottom: 5px; width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
  background: var(--accent); color: #fff; display: flex; align-items: center; justify-content: center;
  opacity: 0; transform: scale(.6); pointer-events: none; transition: opacity .18s ease, transform .25s var(--spring), filter .15s ease;
}
.go svg { width: 13px; height: 13px; }
.go:hover { filter: brightness(1.08); }
.field.has-text .go { opacity: 1; transform: none; pointer-events: auto; }
.icon {
  flex: none; text-decoration: none; border: 0; background: none; color: var(--faint); cursor: pointer; font: inherit; font-size: 13px;
  width: 28px; height: 28px; padding: 0; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; transition: background .15s ease, color .15s ease;
}
.card:hover .icon { color: var(--muted); }
.icon:hover, .card:hover .icon:hover { background: var(--chip); color: var(--ink); }
.icon.done, .card:hover .icon.done { color: #2f9e6e; }
.keep { white-space: nowrap; font-size: 12px; }
.keep.on { color: var(--accent); font-weight: 600; }
.send {
  border: 0; background: var(--focus); color: #fff; font: inherit; font-weight: 600; font-size: 13px;
  border-radius: 999px; padding: 6px 14px; cursor: pointer; transition: filter .15s ease, transform .15s var(--spring);
}
.send:hover { filter: brightness(1.06); }
.send:disabled { opacity: .5; cursor: default; }

/* answer length: Brief · Normal · Detailed */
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
/* on a note: "Normal" in the caption; point at the note and a small slider appears after it */
.len.compact { gap: 0; }
.len.compact .len-name { min-width: 0; font-weight: inherit; color: inherit; transition: color .15s ease; }
.len.compact:hover .len-name, .len.compact:focus-visible .len-name { color: var(--accent); }
.len.compact .len-track { width: 0; height: 20px; opacity: 0; transition: width .22s var(--ease), margin .22s var(--ease), opacity .18s ease; } /* (only the word, until you point at the note) */
.len.compact .len-thumb { width: 12px; height: 12px; margin: -6px 0 0 -6px; box-shadow: 0 0 0 .5px rgba(0,0,0,.14), 0 1px 2px rgba(0,0,0,.2), inset 0 0 0 3.5px var(--accent); }
.card:hover .len.compact .len-track, .len.compact:focus-visible .len-track { width: 34px; margin: 0 7px 0 13px; opacity: 1; }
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
/* the level menu on a note's dot */
.palette.levels { display: flex; flex-direction: column; gap: 1px; padding: 6px; min-width: 230px; transform-origin: 20px 0; }
.palette.levels .mi { align-items: center; }
.palette.levels .mi em { width: 10px; height: 10px; border-radius: 50%; background: var(--lv, transparent); flex: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--lv, var(--line)) 20%, transparent); }
.palette.levels .mi.clear em { background: none; box-shadow: inset 0 0 0 1.5px var(--faint); }
.palette.levels .mi i { color: var(--lv, var(--focus)); }
.palette.levels .mi:hover { background: color-mix(in srgb, var(--lv, var(--focus)) 11%, transparent); }

/* the question box: the line, then the field (the thing that matters), then quieter extras */
.card.composer > .quote { margin: 15px 46px 0 16px; }
.compose { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 12px; }
.compose .field { border-radius: 13px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); }
.compose .field:focus-within { box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 50%, transparent), 0 0 0 4px color-mix(in srgb, var(--accent) 12%, transparent); }
.compose textarea { box-sizing: border-box; min-height: 42px; max-height: 140px; padding: 11px 44px 11px 14px; font-size: 14px; line-height: 20px; }
.compose .go { width: 28px; height: 28px; right: 7px; bottom: 7px; }
.compose .go svg { width: 15px; height: 15px; }
/* quick questions: quiet outlines; they fade back once you start typing your own (and keep their place, so nothing moves) */
.chips { display: flex; flex-wrap: wrap; gap: 6px; height: 28px; overflow: hidden; transition: opacity .2s ease; } /* (one row: a question there's no room for isn't there, rather than cut in half) */
.chips button { flex: none; }
.chips button { background: transparent; box-shadow: inset 0 0 0 1px var(--line); }
.chips button:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 30%, transparent); }
.compose:has(.field.has-text) .chips:not(:hover, :focus-within) { opacity: .4; }
.compose .row { min-height: 20px; padding: 0 4px; }
.compose .row .len-name { color: var(--quiet, var(--faint)); }
.card.composer { --quiet: #8a8a8f; }
.x {
  position: absolute; z-index: 2; top: 11px; right: 11px; width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
  background: none; color: var(--faint); display: flex; align-items: center; justify-content: center; transition: background .15s ease, color .15s ease;
}
.x svg { width: 12px; height: 12px; }
.x:hover { background: var(--chip); color: var(--ink); }
/* right under its line (narrow window) the line isn't repeated: ✕ sits beside the field instead */
.card.composer.inline .compose, .card.composer:has(> .quote:empty) .compose { padding-top: 14px; }
.card.composer.inline .compose .field, .card.composer:has(> .quote:empty) .compose .field { margin-right: 30px; }
.card.composer.inline .x, .card.composer:has(> .quote:empty) .x { top: 23px; right: 10px; }
.card.composer > .quote:empty { display: none; }
.row { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
.hint { font-size: 11.5px; color: var(--faint); }
.hint.outside { margin: 4px 0 2px; line-height: 1.45; color: var(--muted); }
.hint a, .link { color: var(--muted); text-decoration: none; cursor: pointer; background: none; border: 0; font: inherit; font-size: 11.5px; padding: 0; }
.compose .row .link { color: var(--quiet, var(--faint)); }
.link:hover, .compose .row .link:hover { color: var(--accent); }

/* colour-coded notes read like coloured sticky notes: a soft wash of their colour, a coloured title,
   white fields and chips on top so they still read as things you can press */
.card.tinted { --card-bg: color-mix(in srgb, var(--accent) 8%, var(--paper)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 20%, transparent), var(--shadow); }
.root.dark .card.tinted { --card-bg: color-mix(in srgb, var(--accent) 15%, var(--paper)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 30%, transparent), var(--shadow); }
.card.tinted.pinned { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 20%, transparent), var(--shadow-lift); }
.card.tinted.dragging { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent), var(--shadow-lift); }
.card.tinted .title b { color: color-mix(in srgb, var(--accent) 78%, var(--ink)); }
.root.dark .card.tinted .title b { color: color-mix(in srgb, var(--accent) 45%, var(--ink)); }
.root.dark .card .dot { background: color-mix(in srgb, var(--accent) 82%, #fff); }
.card.tinted .dot { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 24%, transparent); }
.card.tinted .quote { color: color-mix(in srgb, var(--accent) 22%, var(--muted)); box-shadow: inset 2px 0 0 color-mix(in srgb, var(--accent) 70%, transparent); }
.card.tinted .meta { color: color-mix(in srgb, var(--accent) 25%, var(--quiet)); }
.card.tinted .q { border-top-color: color-mix(in srgb, var(--accent) 16%, transparent); }
.card.tinted .field, .card.tinted .more-row > button { background: rgba(255,255,255,.78); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 14%, transparent); }
.card.tinted .field:focus-within { background: #fff; box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 50%, transparent), 0 0 0 4px color-mix(in srgb, var(--accent) 14%, transparent); }
.card.tinted .more-row > button:hover { background: #fff; color: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.root.dark .card.tinted .field, .root.dark .card.tinted .more-row > button { background: rgba(255,255,255,.08); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06); }
.root.dark .card.tinted .field:focus-within { background: rgba(0,0,0,.18); box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 65%, transparent), 0 0 0 4px color-mix(in srgb, var(--accent) 18%, transparent); }
.root.dark .card.tinted .more-row > button:hover { background: color-mix(in srgb, var(--accent) 26%, transparent); color: var(--ink); }
.card.tinted .a code, .card.tinted .a pre { background: color-mix(in srgb, var(--accent) 9%, var(--chip)); }
.card.tinted .hb:hover, .card.tinted .icon:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }

@media (prefers-reduced-motion: reduce) {
  .spin .arc, .tex-wait, .card.busy .turns > .a:last-child *::after, .more.fresh { animation: none !important; }
  .spin, .card.busy .title::before { animation: spin-turn 2.4s linear infinite !important; }
  .more, .card.focus .more { transition: none; }
  .len-thumb, .chips, .grip, .quote, .hb, .hbs, .icon, .go, .len.compact .len-track { transition: none; }
}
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
  border-radius: 16px; box-shadow: var(--shadow-lift); z-index: 2147483000; animation: pop .22s var(--ease); transform-origin: 21px 0;
}
.palette.up { transform-origin: 21px 100%; }
.root.dark .palette { background: rgba(56,55,52,.96); } /* a step lighter than the note under it */
.sw { width: 22px; height: 22px; border-radius: 50%; border: 0; cursor: pointer; padding: 0; transition: transform .2s var(--spring), box-shadow .15s ease; }
.sw { position: relative; }
.sw:hover { transform: scale(1.15); }
.sw:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--paper), 0 0 0 3.5px var(--focus); }
/* the note's colour now: a ring and a tick */
.sw.on { box-shadow: 0 0 0 2px var(--paper), 0 0 0 3.5px color-mix(in srgb, var(--ink) 70%, transparent); }
.root.dark .sw.on { box-shadow: 0 0 0 2px #383734, 0 0 0 3.5px var(--ink); }
.sw.on::after { content: ""; position: absolute; inset: 0; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 8.5l2.6 2.6L12 5.5' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center / 13px no-repeat; }

/* the line you jumped to: the same wash as the hover highlight, in the note's colour, fading out */
.line-flash {
  position: absolute; border-radius: 10px; pointer-events: none; opacity: 0;
  background: color-mix(in srgb, var(--accent) 16%, transparent); box-shadow: inset 2.5px 0 0 var(--accent);
}
.line-flash.on { animation: lineflash 1.2s var(--ease); }
@keyframes lineflash { 0%, 45% { opacity: 1; } 100% { opacity: 0; } }

/* the first time: one short card, next to ✎ */
.welcome {
  position: absolute; right: 16px; bottom: 58px; width: max-content; max-width: min(360px, calc(100vw - 32px)); box-sizing: border-box; pointer-events: auto;
  background: var(--glass-strong); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-radius: 18px; box-shadow: var(--shadow-lift); padding: 14px 16px 12px; font-size: 13px; animation: up .45s var(--spring); transform-origin: 90% 100%;
}
@keyframes up { from { opacity: 0; transform: translateY(8px) scale(.96); } to { opacity: 1; transform: none; } }
.welcome > b { display: block; font-size: 14px; font-weight: 650; letter-spacing: -.01em; }
.welcome p { margin: 2px 0 0; color: var(--muted); line-height: 1.45; }
.welcome p b { color: var(--ink); font-weight: 600; }
.welcome .row { gap: 14px; align-items: center; }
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
/* the share card: shown at a proud moment, or from 🔥 in your notes */
.mcard-wrap { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(0,0,0,.28); pointer-events: auto; z-index: 2147483002; animation: fade .2s ease; transition: opacity .18s ease; }
.mcard-wrap.out { opacity: 0; }
@keyframes fade { from { opacity: 0; } }
.mcard { width: min(560px, calc(100vw - 32px)); box-sizing: border-box; background: var(--paper); color: var(--ink); border-radius: 18px; padding: 14px; box-shadow: var(--shadow-lift); animation: drop .32s var(--spring); }
.mcard-pic { display: block; width: 100%; height: auto; border-radius: 10px; box-shadow: 0 0 0 .5px var(--line); }
.mcard-note { margin: 10px 4px 0; font-size: 11.5px; line-height: 1.45; color: var(--muted); }
.mcard-acts { display: flex; gap: 8px; margin-top: 12px; }
.mcard-acts button { border: 0; font: inherit; font-size: 13px; font-weight: 600; height: 32px; padding: 0 14px; border-radius: 999px; cursor: pointer; background: var(--chip); color: var(--ink); transition: transform .2s var(--spring), opacity .15s ease; }
.mcard-acts button:active { transform: scale(.96); }
.mcard-acts .mcard-main { background: var(--focus); color: #fff; }
.mcard-acts .mcard-done { margin-left: auto; background: transparent; color: var(--muted); }
@keyframes drop { from { opacity: 0; transform: translateY(-8px) scale(.96); } to { opacity: 1; transform: none; } }
.toast-act { border: 0; background: none; color: color-mix(in srgb, var(--focus) 70%, #fff); font: inherit; font-weight: 650; cursor: pointer; padding: 2px 0; white-space: nowrap; }
.toast-act:hover { text-decoration: underline; }
.dark .toast-act { color: #b4532f; }

@media (prefers-reduced-motion: reduce) {
  .card, .palette, .welcome, .toast, .sel-chip, .card.settle, .turns > .a:last-child > * { animation: none !important; }
  .hover-mark, .go, .hb, .dot, .sw, .pin, .toast, svg.wires .mk rect { transition: none; }
}
`;

// Study mode off (as you download Margin), or one of its parts: the understanding colours stay out
// of sight. Your questions and their answers are the whole thing.
window.MarginCSS += `
.root.nocolors .lv-row, .root.nocolors .head .dot { display: none !important; }
`;
