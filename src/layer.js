// What of the site lies over the text you read: its header and the box you type in, which the text runs under,
// and what it opens (a dialog, a menu, a panel that slides in). Margin's notes belong to the text, so they go
// under all of that too. Used in chats (content.js) and on websites (page.js), and loaded before them.
(() => {
  if (globalThis.MarginLayer) return;

  // ---------- what paints ----------
  // (a computed colour can be rgb(), or as new sites write it: oklch(), oklab(), lab(), color(srgb …))
  const num = (v) => (v === "none" ? 0 : parseFloat(v) / (/%$/.test(v) ? 100 : 1));
  const alphaOf = (bg) => {
    if (!bg || bg === "transparent") return 0;
    const a = bg.match(/\/\s*([\d.e-]+%?|none)\s*\)$/) || bg.match(/^rgba\((?:[^,]*,){3}\s*([\d.e-]+)\s*\)$/);
    return a ? num(a[1]) : 1;
  };
  // Is this colour dark? (null: it's see-through, or one Margin can't read)
  const darkOf = (bg) => {
    const m = alphaOf(bg) > 0.5 && bg.match(/^(rgb|ok|l|color)[a-z]*\((?:(?:srgb|display-p3) )?([^\s,]+)[\s,]+([^\s,]+)[\s,]+([^\s,)]+)/);
    if (!m) return null;
    const [x, y, z] = m.slice(2).map(num);
    if (m[1] === "ok") return x < 0.54; // (lightness, as the eye sees it: the same grey as below)
    if (m[1] === "l") return x < 46;
    return (0.2126 * x + 0.7152 * y + 0.0722 * z) / (m[1] === "rgb" ? 255 : 1) < 110 / 255;
  };
  let painted = new WeakMap(); // element -> does it paint (until forget)
  const paints = (el) => {
    let v = painted.get(el);
    if (v === undefined) {
      const cs = getComputedStyle(el);
      v = cs.backgroundImage !== "none" || (cs.backdropFilter && cs.backdropFilter !== "none") || alphaOf(cs.backgroundColor) > 0.05;
      painted.set(el, v);
    }
    return v;
  };
  // The nearest surface at or above this element that paints something.
  const surfaceOf = (el) => {
    for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) if (paints(p)) return p;
    return null;
  };
  const PICTURE = /^(iframe|img|video|canvas|embed|object|svg)$/i;
  const seenAs = (el) => (PICTURE.test(el.localName) ? el : surfaceOf(el));

  // ---------- how high up something is drawn ----------
  const LIFTS = /transform|opacity|filter|perspective|clip-path|mask|isolation|z-index|position/;
  // Does it make a layer of its own (a stacking context)? Its height in the pile, or null.
  function levelOf(el) {
    const s = getComputedStyle(el);
    const up = el.parentElement && getComputedStyle(el.parentElement).display;
    const placed = s.position !== "static" || /flex|grid/.test(up || "");
    if (placed && s.zIndex !== "auto") return parseInt(s.zIndex, 10) || 0;
    const own =
      s.position === "fixed" || s.position === "sticky" || +s.opacity < 1 || s.transform !== "none" || (s.translate || "none") !== "none" || (s.scale || "none") !== "none" || (s.rotate || "none") !== "none" ||
      s.filter !== "none" || (s.backdropFilter || "none") !== "none" || s.perspective !== "none" || s.clipPath !== "none" || (s.maskImage || "none") !== "none" || s.mixBlendMode !== "normal" || s.isolation === "isolate" ||
      LIFTS.test(s.willChange) || /layout|paint|strict|content/.test(s.contain);
    return own ? 0 : null;
  }
  // The outermost layer something is in (el: null if it's in none: drawn with the page itself), and that layer's height.
  function layerOf(el) {
    let at = { el: null, z: 0 };
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const z = levelOf(p);
      if (z !== null) at = { el: p, z };
    }
    return at;
  }
  // The browser itself keeps this above everything (a modal dialog, a popover, something in full screen): above Margin too.
  const ON_TOP = [":modal", ":popover-open", ":fullscreen"].filter((s) => CSS.supports(`selector(${s})`)).join();
  const onTop = (el) => !!ON_TOP && !!el.closest(ON_TOP);
  // A pop-up window a site built itself (Bootstrap, Radix, MUI…). It keeps the cursor inside, too: it says it does, or
  // the page behind it is closed off.
  const WINDOW = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';
  const closedOff = (win) => getComputedStyle(document.body).pointerEvents === "none" || [...document.body.children].some((b) => b.matches('[inert], [aria-hidden="true"]') && b.clientHeight > 200 && !b.contains(win));
  const itsOwn = (win) => win.checkVisibility({ visibilityProperty: true }) && (win.getAttribute("aria-modal") === "true" || closedOff(win));
  // …and what of all these this is in (null: just in the page)
  function heldUp(node) {
    for (let el = node && (node.nodeType === 1 ? node : node.parentElement); el; el = el.parentElement) {
      if ((ON_TOP && el.matches(ON_TOP) && el !== document.documentElement) || (el.matches(WINDOW) && itsOwn(el))) return el;
    }
    return null;
  }
  // Is it laid over the page the text is in (it stays on screen, or sits at a place of its own), rather than part of it?
  function laidOver(el, text, how = /fixed|sticky|absolute/) {
    for (let p = el; p && p !== document.body && !p.contains(text); p = p.parentElement) if (how.test(getComputedStyle(p).position)) return p;
    return null;
  }

  // ---------- what lies over the text ----------
  // Everything of the site that lies over it at one spot of the window, from the top down. `ours`: Margin's own element.
  // `own(surface)`: true: that's the text's own ground, so there's nothing more to find; null: it doesn't count.
  function above(x, y, { ours, own }) {
    const found = [];
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return found;
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === ours || onTop(el)) continue;
      if (el === document.body || el === document.documentElement) break;
      const s = seenAs(el);
      const mine = own(s || el);
      if (mine) break;
      if (s && mine === false && !found.includes(s)) found.push(s);
    }
    return found;
  }
  // Looking at one point of the page takes no time in most, but up to 15 ms in a very long chat full of formulas. So
  // these two take a break after each (yield), and whoever asks goes on in the next frame when it's been enough (go).
  function go(job, most = 4) {
    const start = performance.now();
    do if (job.next().done) return true;
    while (performance.now() - start < most);
    return false;
  }
  // When to look around, so that neither scrolling nor typing nor Margin's own notes ever wait for it.
  // look(quick): one look (goes on after each yield; quick: only what you may have opened just now).
  // next(): has run() called in the next frame.
  const SLOW = 40; // ms for a whole look: from here on it keeps out of the way
  function lookout(look, next) {
    let job = null; // the look that isn't done yet
    let quick = false; // ...is it a quick one?
    let want = false; // something may have come or gone since the last one
    let eager = false; // ...because of what you pressed: right away, and without breaks
    let from = 0; // no new look before
    let step = 0; // and it doesn't go on before
    let spent = 0; // ms it took so far
    let cost = 0; // ...and the last whole one
    let at = -1e4; // when the last one was done
    let [waking, resting, after] = [0, 0, []];
    const wake = (ms) => (clearTimeout(waking), (waking = setTimeout(next, Math.max(0, ms))));
    const again = () => ((want = true), next());
    const right = () => ((job = null), (from = step = 0), (eager = true), again());
    return {
      slow: () => cost > SLOW,
      run() {
        const now = performance.now();
        if (want && !job) {
          if (now < from) return wake(from - now);
          quick = eager && cost > SLOW;
          job = look(quick);
          want = false;
          spent = step = 0;
        }
        if (!job || now < step) return;
        const done = go(job);
        const took = performance.now() - now;
        spent += took;
        if (!done) return eager ? next() : ((step = now + 4 * took), void wake(3 * took));
        job = null;
        at = now + took;
        if (quick) want = true;
        else cost = spent;
        eager = false;
        from = at + Math.min(5000, Math.max(100, 20 * spent)); // (a twentieth of the time at most)
        if (want) wake(from - at);
      },
      again,
      // everything is new: another chat, another shape
      anew: () => ((job = null), (from = step = 0), again()),
      // you pressed something: what it opens is there at once, or slides in
      pressed() {
        after.forEach(clearTimeout);
        right();
        after = (cost > SLOW ? [420] : [160, 420]).map((ms) => setTimeout(right, ms));
      },
      // the page scrolls: its header can come and go, and other notes come into view
      moved() {
        const now = performance.now();
        this.settle(200);
        if (Math.max(cost, spent) < 12) return void (now - at > 250 && !want && again());
        if (job && !eager) (job = null), (want = true);
        from = Math.max(from, now + 200); // (not while it moves)
      },
      // (it rests: that's worth a look right away)
      settle: (ms) => (clearTimeout(resting), (resting = setTimeout(() => ((from = 0), again()), ms))),
      // now and then, for what comes and goes by itself (`open`: something is there now)
      idle: (open) => performance.now() - at > (open ? 20 : 100) * cost && again(),
      none: () => ((job = null), (want = eager = false)),
      stop() {
        this.none();
        [waking, resting, ...after].forEach(clearTimeout);
      },
    };
  }
  // Could this press, or this key, open something of the site's? Not one on plain text, nor a letter you type.
  const CONTROL = "a, button, summary, label, input, select, textarea, video, audio, [onclick], [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=checkbox], [role=switch], [aria-haspopup], [aria-expanded]";
  function opens(e) {
    const el = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    if (e.type.startsWith("key")) {
      const key = String(e.key || "");
      if (/^(|Shift|Control|Alt|AltGraph|Meta|CapsLock|Dead|Process|Unidentified)$/.test(key)) return false;
      const writing = el && (el.isContentEditable || el.matches("input, textarea")) && !e.ctrlKey && !e.metaKey && !e.altKey;
      return !(writing && (key.length === 1 || /^(Arrow|Backspace|Delete|Home|End|Page)/.test(key)));
    }
    return !el || !!el.closest(CONTROL) || getComputedStyle(el).cursor === "pointer";
  }
  // The same for several spots ([x, y, …]; `each` hears what lies over each of them)
  function* covers(spots, look, each) {
    const found = new Set();
    for (const spot of spots) {
      const list = above(spot[0], spot[1], look);
      for (const el of list) found.add(el);
      if (each) each(spot, list);
      yield;
    }
    return [...found];
  }
  // The site's own bars over the top and the foot of a column (`w` wide around `x`, seen from `top` to `bottom`).
  // Each goes across it and stays low; one may sit on another. `also`: something that's known to be one, if it's there.
  function* bars({ x, w, top, bottom }, look, also) {
    const found = new Set();
    const isBar = (el) => {
      const b = el.getBoundingClientRect();
      return b.left <= x && b.right >= x && Math.min(b.right, x + w / 2) - Math.max(b.left, x - w / 2) > w * 0.6 && b.height > 4 && b.height < (bottom - top) * 0.45 && b.bottom > top && b.top < bottom && b;
    };
    for (const down of [true, false]) {
      for (let i = 0, y = down ? top + 4 : bottom - 4; i < 4 && y > top && y < bottom; i++) {
        let box = null;
        for (const el of above(x, y, look)) {
          const b = !found.has(el) && isBar(el);
          if (b) found.add(el), (box = box && (down ? box.bottom > b.bottom : box.top < b.top) ? box : b);
        }
        yield;
        if (!box) break;
        y = down ? box.bottom + 4 : box.top - 4;
      }
    }
    if (also && isBar(also)) found.add(also);
    // (a header the mouse goes through can't be found with a look)
    for (const el of document.querySelectorAll("header, [role=banner]"))
      if (!found.has(el) && getComputedStyle(el).pointerEvents === "none" && paints(el) && look.own(el) === false && isBar(el)) found.add(el);
    return [...found];
  }
  // What you can see between them of a box, from top to bottom (all of it, if they'd leave next to nothing)
  function between({ top, bottom }, list) {
    const mid = (top + bottom) / 2;
    let [a, b] = [top, bottom];
    for (const el of list) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom <= top || r.top >= bottom) continue;
      if ((r.top + r.bottom) / 2 < mid) a = Math.max(a, r.bottom);
      else b = Math.min(b, r.top);
    }
    return b - a < 160 ? { top, bottom } : { top: a, bottom: b };
  }

  // Where Margin's element goes so it's above the text and under all of these: a z-index; or null when the
  // site draws them in one layer with the text, so there's no room in between.
  function under(list, text) {
    const mine = layerOf(text);
    let z = Infinity;
    for (const el of list) {
      const l = layerOf(el);
      if (l.el && l.el === mine.el) return null;
      z = Math.min(z, l.z);
    }
    return z - 1 >= mine.z ? z - 1 : null; // (as high as the text's is enough: Margin's element comes last in the page)
  }

  // ---------- text that's put away ----------
  // Is this line shut away: in a closed section, however the site closes it? (The browser still gives it a
  // place then.) Asked for every note in every layout, so styles are only read where a box leaves it out.
  // line: where it is; across: the same before anything is cut off at the sides
  function shutAway(el, line, across = line) {
    for (let p = el; p && p.checkVisibility; p = p.parentElement) {
      if (p.checkVisibility({ visibilityProperty: true })) break;
      if (getComputedStyle(p).display !== "contents") return true;
    }
    // (what's placed on its own isn't cut off by a box it isn't placed in)
    const heldBy = (box) => {
      let loose = false;
      for (let p = el; p !== box; p = p.parentElement) {
        const { position } = getComputedStyle(p);
        if (position === "fixed") return false;
        if (position !== "static") loose = position === "absolute";
      }
      return !loose || getComputedStyle(box).position !== "static";
    };
    for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const b = p.getBoundingClientRect();
      const over = line.top >= b.bottom - 1 || line.bottom <= b.top + 1;
      const beside = across.left >= b.right - 1 || across.right <= b.left + 1; // (a slide that moved out)
      if (!over && !beside) continue;
      const { overflowX, overflowY, display } = getComputedStyle(p);
      if (display === "contents" || display === "inline") continue;
      if (((over && /hidden|clip/.test(overflowY)) || (beside && /hidden|clip/.test(overflowX))) && heldBy(p)) return true;
      // (you can scroll to it, so it isn't closed: from here on that box is what has to be seen)
      if (over && /auto|scroll/.test(overflowY)) line = b;
      if (beside && /auto|scroll/.test(overflowX)) across = b;
    }
    return false;
  }
  // You want to see it: the closed sections it's in open (those the browser itself knows how to)
  function openUp(el) {
    for (let p = el && el.closest("details:not([open])"); p; p = p.parentElement && p.parentElement.closest("details:not([open])")) p.open = true;
  }

  globalThis.MarginLayer = { darkOf, heldUp, shutAway, openUp, surfaceOf, layerOf, laidOver, go, lookout, opens, covers, bars, between, under, forget: () => (painted = new WeakMap()) };
})();
