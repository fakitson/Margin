// The first page (popup.html#welcome, right after installing, or "How to use"): Margin itself, to
// try. The lines are a chat answer in miniature; the question box and the note have the look they
// have in a chat (src/ui-css.js). The answers are written here: nothing is asked anywhere.
(async () => {
  const box = document.getElementById("try");
  if (!box) return;
  for (const src of ["md.js", "words.js", "within.js", "ui-css.js"])
    await new Promise((ok) => document.head.append(Object.assign(document.createElement("script"), { src, onload: ok, onerror: ok })));
  const QUICK = ["Why?", "Explain simply", "Where's this from?"];
  // One for each line: [title, answer] for just Enter and the quick questions, and the two follow-ups
  const SAY = [
    {
      "": ["White light is a mix", "White is what all the colours look like together. A prism or a rainbow spreads them out again."],
      "Why?": ["Why a mix looks white", "Your eyes have three kinds of colour sensors. Sunlight sets off all three at once, and your brain reads that as **white**."],
      "Where's this from?": ["Newton's prism", "Isaac Newton showed it in the 1660s. He split sunlight into colours with a prism, then joined them back into white with a second one."],
      "Explain simply": ["All the colours at once", "Mix light of every colour and you see white. Sunlight is that mix."],
      Simpler: "Every colour of light, all at once, looks white.",
      "More detail": "Sunlight holds every colour from red to violet, and each has its own wavelength: long for red, short for violet. All of them together set off every colour sensor in your eye, which you see as white.\n\nYou can take it apart again. Glass and water bend each colour by a slightly different amount, so a prism or a raindrop fans them out into a rainbow.",
    },
    {
      "": ["Why blue scatters most", "Air molecules are tiny, and they bounce **short** waves around much more than long ones. Blue light has short waves, so it ends up coming from everywhere."],
      "Why?": ["Why blue and not red", "Blue light has shorter waves than red, and tiny air molecules scatter short waves much more: blue about **four times** as much as red."],
      "Where's this from?": ["Rayleigh scattering", "It's called **Rayleigh scattering**, after the physicist Lord Rayleigh, who worked it out in 1871."],
      "Explain simply": ["Blue bounces, red doesn't", "Blue light bounces around in the air. Red mostly goes straight through. So wherever you look, you see blue."],
      Simpler: "Blue bounces around the sky. Red goes straight.",
      "More detail": "Light travels as waves, and blue waves are shorter than red ones. Air molecules are much smaller than either, and things that small scatter short waves far more: blue about four times as much as red.\n\nSo red comes mostly straight from the sun, while blue reaches you from every direction. Violet scatters even more, but sunlight has less of it and your eyes see it less well, so the sky looks blue.",
    },
    {
      "": ["Why sunsets are red", "The sun is low, so its light takes a long, slanted way through the air. The blue is scattered out on the way, and the red gets through."],
      "Why?": ["The long way through the air", "At sunset the light comes in at a slant and crosses almost **40 times** as much air as at noon. Nearly all the blue is gone before it reaches you."],
      "Where's this from?": ["Same effect, longer path", "It follows from the line above: the same scattering, over a longer path. The longer the path, the less blue is left."],
      "Explain simply": ["The blue gets lost", "The light has a long way to go through the air. The blue gets lost on the way, and the red makes it."],
      Simpler: "Long way through the air, so only red is left.",
      "More detail": "At noon, sunlight comes almost straight down through the air. At sunset it comes in at a slant and crosses almost 40 times as much of it.\n\nAll along the way, blue is scattered off to the side, so other places see a blue sky with it. What's left for you is orange and red. Dust and smoke scatter light too, which is why sunsets after a fire or a volcano can be so strong.",
    },
  ];
  const HERE = "In a chat, your AI answers exactly what you ask. This page only shows how it feels. ";

  const { JUST_ENTER } = window.MarginWords;

  const icon = (d, s = 14, w = 1.5) => `<svg viewBox="0 0 16 16" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const CLOSE = icon('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>');
  const UP = icon('<path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25"/>', 13, 1.9);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const md = (s) => window.MarginMd.md(s, { note: true });
  const { dir, composing, copying, waits, aboutHtml, fitField } = window.MarginMd;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const night = matchMedia("(prefers-color-scheme: dark)");

  const host = document.createElement("margin-try");
  const shadow = host.attachShadow({ mode: "open" });
  copying(shadow);
  shadow.innerHTML = `<style>${window.MarginCSS || ""}
    :host { position: absolute; inset: 0; pointer-events: none; }
    .root { position: absolute; contain: none; z-index: 1; --accent: var(--focus); }
    .card { pointer-events: auto; }
    circle { fill: var(--focus); }
    .more[hidden] { display: none; }
  </style><div class="root nocolors noquiz nocards"><svg class="wires" aria-hidden="true"></svg></div>`;
  const root = shadow.querySelector(".root");
  const meanwhile = waits(() => shadow);
  const wires = shadow.querySelector(".wires");
  const dark = () => root.classList.toggle("dark", night.matches);
  dark();
  night.addEventListener("change", dark);
  box.append(host);

  const lines = [...box.querySelectorAll(".ln")];
  const notes = new Map(); // line -> its note (or the question box)
  // Beside its line where there's room, as in a chat in a wide window; else right under it
  function layout() {
    const b = box.getBoundingClientRect();
    if (!b.width) return; // (Settings is showing instead)
    const wide = document.documentElement.clientWidth - b.right > 300;
    let svg = "";
    let free = -1e9;
    for (const ln of lines) {
      const card = notes.get(ln);
      const p = ln.parentElement;
      if (!card) {
        p.style.marginBottom = "";
        continue;
      }
      const rows = [...ln.getClientRects()];
      const [first, last] = [rows[0], rows[rows.length - 1]];
      const color = "var(--focus)";
      const on = card.matches(".focus, .composer") ? " on" : "";
      if (wide) {
        p.style.marginBottom = "";
        const x = b.width + 44;
        const mid = first.top - b.top + first.height / 2;
        const y = Math.max(mid - 24, free);
        free = y + card.offsetHeight + 10;
        Object.assign(card.style, { left: `${x}px`, top: `${y}px`, width: `${Math.min(350, document.documentElement.clientWidth - b.right - 60)}px` });
        const from = first.right - b.left + 8;
        const edge = b.width;
        svg += `<path class="w${on}" stroke="${color}" d="M${from},${mid} H${edge} C${edge + 22},${mid} ${x - 22},${y + 24} ${x},${y + 24}"/><circle cx="${from}" cy="${mid}" r="2.5"/>`;
      } else {
        const x = first.left - b.left;
        Object.assign(card.style, { left: `${x + 20}px`, width: `${Math.min(560, b.width - x * 2 - 20)}px` });
        p.style.marginBottom = `${card.offsetHeight + 28}px`;
        const y = last.bottom - b.top + 14;
        card.style.top = `${y}px`;
        svg += `<path class="w${on}" stroke="${color}" d="M${x + 1},${last.bottom - b.top + 4} V${y + 16} Q${x + 1},${y + 24} ${x + 9},${y + 24} H${x + 20}"/>`;
      }
    }
    // (beside the text, notes can be longer than the page: it grows with them)
    const page = box.closest(".first");
    page.style.minHeight = wide && notes.size ? `${Math.round(b.top - page.getBoundingClientRect().top + free + 20)}px` : "";
    wires.innerHTML = svg;
  }
  // A note glides to its new height, as in a chat
  function change(card, act, from = card.offsetHeight) {
    if (card.glide) card.glide.cancel();
    act();
    const to = card.offsetHeight;
    card.glide = calm.matches || Math.abs(to - from) < 3 ? null : card.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 240, easing: "cubic-bezier(.22,.8,.24,1)", fill: "backwards" });
  }
  const sizes = new ResizeObserver(layout);
  addEventListener("resize", layout);

  function close(ln) {
    const card = notes.get(ln);
    if (!card) return;
    sizes.unobserve(card);
    if (card.told) within.take(card.told), within.leave(card.told.id);
    card.remove();
    notes.delete(ln);
    ln.classList.remove("noted");
    layout();
  }
  function show(ln, cls, html) {
    const was = notes.has(ln) && notes.get(ln).offsetHeight; // (the question box becomes the note: it's there already, and grows)
    close(ln);
    const card = document.createElement("div");
    card.className = `card ${cls}${was ? " seen" : ""}`;
    card.innerHTML = html;
    root.append(card);
    if (was) change(card, () => {}, was);
    notes.set(ln, card);
    ln.classList.add("noted");
    // the note you're on: its follow-ups show, the others stay quiet
    const focus = () => {
      for (const c of notes.values()) c.classList.toggle("focus", c === card && !c.classList.contains("composer"));
      layout();
    };
    card.addEventListener("pointerdown", focus);
    card.addEventListener("focusin", focus);
    focus();
    layout();
    sizes.observe(card);
    window.MarginMd.ends(card);
    return card;
  }
  // A line of the answer itself, double-clicked: asked about in the same note, as everywhere (within.js)
  const within = window.MarginWithin.create({
    hear: (where, type, fn, opts) => where.addEventListener(type, fn, opts),
    leaving: new AbortController(),
    may: () => true,
    draw: (told, focus) => redraw(told, focus),
  });
  function redraw({ card, field }, focus) {
    change(card, () => {
      card.querySelector(".asks-on")?.remove();
      field.parentElement.insertAdjacentHTML("beforebegin", within.html(card.told));
      const picked = within.has(card.told);
      card.querySelector(".more")?.toggleAttribute("hidden", picked);
      field.placeholder = picked ? "Ask, or just press Enter" : "Follow up…";
    });
    if (focus) field.focus({ preventScroll: true });
  }
  // The question box: ask, or just press Enter
  function ask(ln) {
    for (const [other, card] of notes) if (card.classList.contains("composer")) close(other);
    lines.forEach((l) => l.classList.remove("invite"));
    const card = show(ln, "composer inline", `
      <button class="x" title="Close (Esc)" aria-label="Close">${CLOSE}</button>
      <div class="compose">
        <div class="field"><textarea rows="1" placeholder="Ask, or just press Enter" aria-label="Your question"></textarea><button class="go send" title="Ask (Enter)" aria-label="Ask">${UP}</button></div>
        <div class="chips" aria-label="Quick questions">${QUICK.map((q) => `<button>${q}</button>`).join("")}</div>
      </div>`);
    const ta = card.querySelector("textarea");
    ta.focus({ preventScroll: true });
    card.querySelector(".x").onclick = () => close(ln);
    card.querySelector(".send").onclick = () => note(ln, ta.value);
    card.querySelectorAll(".chips button").forEach((b) => (b.onclick = () => note(ln, b.textContent)));
    ta.onkeydown = (e) => {
      if (composing(e)) return;
      if (e.key === "Escape") close(ln);
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      note(ln, ta.value);
    };
  }
  // The answer, arriving the way it does in a chat
  async function type(el, text) {
    const card = el.closest(".card");
    const put = (html) => change(card, () => (el.innerHTML = html));
    put(meanwhile.html({}));
    await new Promise((r) => setTimeout(r, 650));
    const words = text.split(/(?<= )/);
    if (!calm.matches)
      for (let i = 3; i < words.length && el.isConnected; i += 3) {
        put(md(words.slice(0, i).join("")));
        await new Promise((r) => setTimeout(r, 45));
      }
    put(md(text));
  }
  async function note(ln, asked) {
    const say = SAY[lines.indexOf(ln)];
    const q = asked.trim();
    const [title, answer] = say[q] || say[""];
    const card = show(ln, "", `
      <div class="head"><div class="title"><b>${esc(q && !say[q] ? q : title)}</b></div><div class="hbs"><button class="hb" title="Close" aria-label="Close">${CLOSE}</button></div></div>
      <div class="body"><div class="turns"><div class="a"></div></div></div>
      <div class="foot"><div class="field"><textarea rows="1" placeholder="Follow up…" aria-label="Follow up"></textarea><button class="go" title="Ask (Enter)" aria-label="Ask">${UP}</button></div></div>`);
    card.querySelector(".hb").onclick = () => close(ln);
    const turns = card.querySelector(".turns");
    const input = card.querySelector(".foot textarea");
    card.told = { id: String(lines.indexOf(ln)), card, field: input };
    within.watch(card.told.id, card, () => card.told);
    let busy = false;
    const used = new Set();
    const reply = async (text, asked, on) => {
      if (busy) return;
      busy = true;
      used.add(asked);
      change(card, () => {
        const more = card.querySelector(".more");
        if (more) more.remove();
        if (asked) turns.insertAdjacentHTML("beforeend", `<div class="q"${dir(asked)}>${on ? aboutHtml(on) + (asked === JUST_ENTER ? "" : `<div>${esc(asked)}</div>`) : esc(asked)}</div><div class="a"></div>`);
      });
      await type(turns.lastElementChild, text);
      busy = false;
      const left = ["Simpler", "More detail"].filter((f) => !used.has(f));
      if (left.length) {
        change(card, () => card.insertAdjacentHTML("beforeend", `<div class="more"${within.has(card.told) ? " hidden" : ""}><div class="more-in"><div class="more-row">${left.map((f) => `<button>${f}</button>`).join("")}</div></div></div>`));
        card.querySelectorAll(".more button").forEach((b) => (b.onclick = () => reply(say[b.textContent], b.textContent)));
      }
    };
    const follow = () => {
      const t = input.value.trim() || (within.has(card.told) ? JUST_ENTER : "");
      if (!t || busy) return;
      const on = within.take(card.told);
      input.value = "";
      if (on) redraw(card.told);
      const easy = on && !used.has("Simpler") ? "Simpler" : "More detail"; // (what this page can say about a line)
      if (on) used.add(easy);
      reply(on ? (t === JUST_ENTER ? say[easy] : HERE + say[easy]) : say[t] || `${HERE}${say["More detail"]}`, t, on);
    };
    input.oninput = () => fitField(card);
    input.onkeydown = (e) => e.key === "Enter" && !e.shiftKey && !composing(e) && (e.preventDefault(), follow());
    card.querySelector(".foot .go").onclick = follow;
    await reply(q && !say[q] ? HERE + answer : answer);
    document.getElementById("firstTitle").textContent = "That's all there is to it.";
    document.getElementById("firstSays").textContent = "Still stuck? Double-click a line in the answer too.";
  }

  for (const ln of lines) {
    ln.tabIndex = 0;
    ln.setAttribute("role", "button");
    ln.setAttribute("aria-label", `Ask about: ${ln.textContent}`);
    ln.addEventListener("dblclick", () => ask(ln));
    ln.addEventListener("pointerenter", () => lines.forEach((l) => l.classList.remove("invite")));
    ln.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), ask(ln)));
  }
  lines[1].classList.add("invite");
  const early = globalThis.MarginEarly && globalThis.MarginEarly(); // (you were quicker than this page: popup.js)
  if (early) ask(early);
})();
