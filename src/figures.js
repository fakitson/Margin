// Finds the pictures, graphs, tables and drawings on a page of a PDF, so you can ask about one.
// A PDF never says "here's a graph". It only says what to draw where: a line, a box, a photo, some
// words. So: what's drawn close together belongs together; the slide's own decoration (its
// background, bars, logo, the line under the title) and a box that only holds text are left out; and
// the numbers along a graph's axes come along. (pdf.js calls this once for each page it has drawn.)

const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
// a box { l, t, r, b } around a rectangle seen through a transform
function through(m, x0, y0, x1, y1) {
  const p = [at(m, x0, y0), at(m, x1, y0), at(m, x0, y1), at(m, x1, y1)];
  const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
  return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
}
const meet = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
const join = (a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) });
const wide = (q) => q.r - q.l;
const high = (q) => q.b - q.t;
const area = (q) => Math.max(0, wide(q)) * Math.max(0, high(q));
const shared = (a, b) => area(meet(a, b)) * (a.r > b.l && b.r > a.l && a.b > b.t && b.b > a.t ? 1 : 0);
const gapOf = (a, b) => Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b); // (below 0: they overlap)
const around = (list) => list.reduce(join);

// ---------- what's drawn ----------
// Every shape and picture on the page, where it is: { l, t, r, b, kind: "image" | "box" | "line" | "curve", ends (a straight line's) }
async function shapesOf({ fnArray, argsArray }, OPS, view, page, breathe) {
  const out = [];
  const frames = (out.frames = []); // (what could be a slide on a handout: a page put on this one, a box, what's cut to one)
  const frame = (q) => area(q) > 0.04 * area(page) && area(q) < 0.6 * area(page) && frames.length < 400 && frames.push(q);
  const stack = [];
  let m = view.transform;
  let clip = page;
  let fill = "#000000";
  let shows = [1, 1]; // how see-through: fills, strokes
  let clipNext = false;
  let mode = 0; // how words are drawn (3 = not at all: that's how a scan carries the words found in it)
  let [words, unseen] = [0, 0];
  const keep = () => stack.push([m, clip, fill, shows, mode]);
  const back = () => stack.length && ([m, clip, fill, shows, mode] = stack.pop());
  const u = Math.sqrt(wide(page) * high(page)) / 720;
  const add = (box, kind, more) => {
    const seen = meet(box, clip);
    if (seen.r >= seen.l && seen.b >= seen.t && !(kind === "image" && area(seen) <= 0)) out.push({ ...seen, kind, ...more });
  };
  const image = (tm) => shows[0] > 0.04 && add(through(tm, 0, 0, 1, 1), "image");
  const FILLS = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke, OPS.rawFillPath]);
  const STROKES = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  for (let i = 0; i < fnArray.length; i++) {
    if (i % 1500 === 1499) await breathe();
    const a = argsArray[i];
    switch (fnArray[i]) {
      case OPS.save:
        keep();
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
      case OPS.endGroup:
      case OPS.endAnnotation:
        back();
        break;
      case OPS.transform:
        m = mul(m, a);
        break;
      case OPS.paintFormXObjectBegin:
        keep();
        if (a[0]) m = mul(m, a[0]);
        if (a[1]) frame((clip = meet(clip, through(m, ...a[1]))));
        break;
      case OPS.beginGroup:
        keep();
        if (a[0] && a[0].bbox) clip = meet(clip, through(a[0].matrix ? mul(m, a[0].matrix) : m, ...a[0].bbox));
        break;
      case OPS.beginAnnotation:
        keep();
        m = view.transform;
        if (a[2]) m = mul(m, a[2]);
        if (a[3]) m = mul(m, a[3]);
        break;
      case OPS.setFillRGBColor:
        fill = String(a[0]);
        break;
      case OPS.setFillColorN:
        fill = "pattern";
        break;
      case OPS.setFillTransparent:
        fill = "transparent";
        break;
      case OPS.setGState:
        for (const [k, v] of a[0] || []) if (k === "ca") shows = [v, shows[1]];
          else if (k === "CA") shows = [shows[0], v];
        break;
      case OPS.clip:
      case OPS.eoClip:
        clipNext = true;
        break;
      case OPS.constructPath: {
        const [op, data, size] = a;
        if (size && size[2] >= size[0]) {
          const box = through(m, ...size);
          const fills = FILLS.has(op) && fill !== "transparent" && shows[0] > 0.04;
          const strokes = STROKES.has(op) && shows[1] > 0.04;
          if (fills || strokes) {
            const p = data && data[0] ? pointsOf(data[0]) : [];
            const ends = p.length < 40 && straight(p.map(([x, y]) => at(m, x, y)), u);
            if (ends) add(box, "line", { ends });
            else add(box, p.length > 5 ? "curve" : "box", { fill: strokes ? "" : fill, full: p.length > 5 || p.length === 3 ? areaIn(p) / Math.max(1e-6, (size[2] - size[0]) * (size[3] - size[1])) : 1 });
          }
          if (clipNext) clip = meet(clip, box);
          if (clipNext || (fills || strokes)) frame(clipNext ? clip : meet(box, clip));
        }
        clipNext = false;
        break;
      }
      case OPS.setTextRenderingMode:
        mode = a[0];
        break;
      case OPS.showText:
        words++;
        if (mode === 3) unseen++;
        break;
      case OPS.shadingFill:
        if (shows[0] > 0.04) add(clip, "box", { fill: "pattern" });
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask:
        image(m);
        break;
      case OPS.paintImageXObjectRepeat:
        for (let j = 0; j < a[3].length; j += 2) image(mul(m, [a[1], 0, 0, a[2], a[3][j], a[3][j + 1]]));
        break;
      case OPS.paintImageMaskXObjectRepeat:
        for (let j = 0; j < a[5].length; j += 2) image(mul(m, [a[1], a[2], a[3], a[4], a[5][j], a[5][j + 1]]));
        break;
      case OPS.paintImageMaskXObjectGroup:
        for (const x of a[0]) image(mul(m, x.transform));
        break;
      case OPS.paintInlineImageXObjectGroup:
        for (const x of a[1]) image(mul(m, x.transform));
        break;
    }
  }
  out.scan = unseen > 0.5 * words;
  return out;
}

// The points of a path (0 = move to x y, 1 = line to x y, 2 = curve by x1 y1 x2 y2 to x y, 3 = curve by x1 y1 to x y, 4 = close)
const LONG = [2, 2, 6, 4, 0];
function pointsOf(d) {
  const p = [];
  for (let i = 0; i < d.length && p.length < 4000; ) {
    const n = LONG[d[i++]];
    if (n === undefined) break;
    for (let j = 0; j < n; j += 2) p.push([d[i + j], d[i + j + 1]]);
    i += n;
  }
  return p;
}
const areaIn = (p) => Math.abs(p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2;
// Is it one straight line, maybe with an arrow's head, or a very thin bar? Then where it goes, from and to
function straight(p, u) {
  if (p.length < 2) return null;
  const far = ([x, y]) => p.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) > Math.hypot(a[0] - x, a[1] - y) ? b : a));
  const a = far(p[0]);
  const b = far(a);
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (long < 10 * u) return null;
  const off = ([x, y]) => Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / long;
  const head = (q) => long > 40 * u && Math.min(Math.hypot(q[0] - a[0], q[1] - a[1]), Math.hypot(q[0] - b[0], q[1] - b[1])) < 15 * u;
  return p.every((q) => off(q) < 1.8 * u || head(q)) ? [...a, ...b] : null;
}

// ---------- the words ----------
// The page's words as lines: { l, t, r, b, text, size, font }. Words side by side at one height are one line
// (a table's cells stay apart: there's a gap between them).
export function linesOf(items, view) {
  const out = [];
  for (const i of items) {
    if (!i.str || !i.str.trim() || !i.transform) continue;
    const [a, b, c, d, e, f] = i.transform;
    const long = Math.hypot(a, b) || 1;
    const tall = Math.hypot(c, d) || 1;
    const up = i.height || tall;
    const m = mul(view.transform, [a / long, b / long, c / tall, d / tall, e, f]);
    const box = through(m, 0, -0.2 * up, i.width, 0.8 * up);
    const flat = Math.abs(m[1]) < 0.3;
    const last = out[out.length - 1];
    if (last && flat && last.flat && Math.abs(last.b - box.b) < 0.5 * Math.min(high(last), high(box)) && box.l > last.l && box.l - last.r < 0.9 * Math.max(high(box), high(last))) Object.assign(last, join(last, box), { text: `${last.text}${box.l - last.r > 0.12 * high(box) ? " " : ""}${i.str}` });
    else if (last && !flat && !last.flat && Math.abs(last.l - box.l) < 0.5 * wide(box) && gapOf(last, box) < 0.9 * wide(box)) Object.assign(last, join(last, box), { text: last.text + i.str });
    else out.push({ ...box, flat, size: up, font: i.fontName, text: i.str });
  }
  for (const l of out) {
    l.text = l.text.replace(/\s+/g, " ").trim();
    const signs = (l.text.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/gu) || []).length; // (no spaces between those words)
    l.words = l.text.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length + Math.round(signs / 2);
    // a line you read, not a word or two that name something in a picture
    l.prose = l.flat && (signs > 11 || (l.words >= 5 && (l.text.match(/\p{L}{3,}/gu) || []).length >= 3));
  }
  return out.filter((l) => l.r > l.l && l.b > l.t);
}

// ---------- what belongs together ----------
// Shapes that touch or nearly do are one group. (Painted on a coarse grid: a graph can be thousands of
// tiny shapes, and comparing each with each would take forever.)
function groups(shapes, page, reach, cell) {
  const [cols, rows] = [Math.ceil(wide(page) / cell) + 1, Math.ceil(high(page) / cell) + 1];
  const grid = new Int32Array(cols * rows).fill(-1);
  const boss = shapes.map((_, i) => i);
  const top = (i) => {
    while (boss[i] !== i) i = boss[i] = boss[boss[i]];
    return i;
  };
  const same = (i, j) => (([i, j] = [top(i), top(j)]), i !== j && (boss[Math.max(i, j)] = Math.min(i, j)));
  const paint = (i, l, t, r, b) => {
    const [c0, r0, c1, r1] = [Math.max(0, Math.floor(l / cell)), Math.max(0, Math.floor(t / cell)), Math.min(cols - 1, Math.floor(r / cell)), Math.min(rows - 1, Math.floor(b / cell))];
    for (let y = r0; y <= r1; y++)
      for (let x = c0; x <= c1; x++) {
        const at = y * cols + x;
        if (grid[at] < 0) grid[at] = i;
        else same(i, grid[at]);
      }
  };
  // (the biggest first: what lies inside one of them needs no painting)
  const order = shapes.map((s, i) => i).sort((i, j) => area(shapes[j]) - area(shapes[i]));
  const big = [];
  for (const i of order) {
    const s = shapes[i];
    const inside = big.find((j) => shapes[j].l <= s.l && shapes[j].t <= s.t && shapes[j].r >= s.r && shapes[j].b >= s.b);
    if (inside !== undefined) same(i, inside);
    else if (s.ends) {
      const [x0, y0, x1, y1] = s.ends;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / cell));
      for (let k = 0; k <= steps; k++) {
        const [x, y] = [x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps];
        paint(i, x - reach, y - reach, x + reach, y + reach);
      }
    } else {
      paint(i, s.l - reach, s.t - reach, s.r + reach, s.b + reach);
      if (big.length < 60) big.push(i);
    }
  }
  const found = new Map();
  shapes.forEach((s, i) => {
    const g = top(i);
    found.has(g) ? found.get(g).push(s) : found.set(g, [s]);
  });
  return [...found.values()];
}

// The figures on a page: [{ l, t, r, b (parts of the page, 0 to 1), kind: "picture" | "table" | "drawing" | "page", caption, words }]
// (breathe: called often, so that a page with thousands of shapes never holds anything up)
export async function figuresOn(ops, OPS, view, items = [], breathe = () => {}) {
  const [W, H] = [view.width, view.height];
  const lines = linesOf(items, view);
  const all = await shapesOf(ops, OPS, view, { l: 0, t: 0, r: W, b: H }, breathe);
  await breathe();
  const slides = slidesOn(all.frames, lines, W, H);
  if (!slides.length) return figuresIn(all, lines, W, H, all.scan, breathe);
  // a handout: each slide on it is a page of its own
  const found = [];
  for (const q of slides) {
    const [w, h] = [wide(q), high(q)];
    const mine = (s) => (s.l + s.r) / 2 > q.l && (s.l + s.r) / 2 < q.r && (s.t + s.b) / 2 > q.t && (s.t + s.b) / 2 < q.b && wide(s) < 1.05 * w && high(s) < 1.05 * h;
    const moved = (s) => ({ ...s, l: s.l - q.l, r: s.r - q.l, t: s.t - q.t, b: s.b - q.t, ...(s.ends ? { ends: s.ends.map((v, i) => v - (i % 2 ? q.t : q.l)) } : {}) });
    for (const f of await figuresIn(all.filter(mine).map(moved), lines.filter(mine).map(moved), w, h, false, breathe))
      found.push({ ...f, kind: f.kind === "page" ? "picture" : f.kind, l: (q.l + f.l * w) / W, r: (q.l + f.r * w) / W, t: (q.t + f.t * h) / H, b: (q.t + f.b * h) / H });
  }
  return found;
}
// The slides on a handout: two frames or more, all as big and shaped like a page, beside or under each other,
// with (nearly) all of the page's words in them. None: it's a page like any other.
function slidesOn(frames, lines, W, H) {
  const by = 0.01 * Math.sqrt(W * H);
  const like = (a, b) => Math.abs(wide(a) - wide(b)) < by && Math.abs(high(a) - high(b)) < by;
  const shape = (q) => { const x = wide(q) / high(q); return (x > 1.2 && x < 1.9) || (x > 0.6 && x < 0.82); }; // prettier-ignore
  let best = [];
  const seen = [];
  for (const q of frames.filter(shape)) {
    if (seen.some((o) => like(o, q))) continue;
    seen.push(q);
    const set = [];
    for (const o of frames) if (like(o, q) && set.every((x) => gapOf(x, o) > -by)) set.push(o);
    const row = set.every((a) => set.some((b) => a !== b && (Math.abs(a.l - b.l) < by || Math.abs(a.t - b.t) < by)));
    const covered = set.length * area(q);
    if (set.length < 2 || set.length > 16 || !row || covered < 0.35 * W * H || covered <= best.length * area(best[0] || q)) continue;
    const out = lines.filter((l) => !set.some((o) => shared(l, o) > 0.6 * area(l)));
    if (lines.length - out.length < 2 * set.length || out.reduce((n, l) => n + l.text.length, 0) > 0.1 * lines.reduce((n, l) => n + l.text.length, 0)) continue;
    best = set;
  }
  return best;
}
async function figuresIn(all, lines, W, H, scan, breathe) {
  const page = { l: 0, t: 0, r: W, b: H };
  const u = Math.sqrt(W * H) / 720; // a point, on a page as big as A4 or a PowerPoint slide
  if (all.length > 40000) all = all.filter((s, i) => s.kind === "image" || i % Math.ceil(all.length / 40000) === 0);
  for (const s of all) s.thin = Math.min(wide(s), high(s)) < 2.5 * u;
  // (a soft shadow is a picture too, of a line or a box)
  const drawn = all.filter((s) => s.kind !== "image");
  const shadow = (s) => drawn.length < 3000 && drawn.find((o) => (o.ends ? gapOf(o, s) < 0 && s.l > o.l - 9 * u && s.t > o.t - 9 * u && s.r < o.r + 9 * u && s.b < o.b + 9 * u : shared(o, s) > 0.75 * Math.max(area(o), area(s))));
  const images = all.filter((s) => s.kind === "image");
  if (images.length < 200) for (const s of images) if (!(wide(s) > 0.9 * W) && shadow(s)) s.kind = shadow(s).ends ? "none" : "box";
  all = all.filter((s) => s.kind !== "none");
  const flat = (s) => s.thin && high(s) < 2.5 * u;

  // the page itself, and what a slide is dressed with: its background, bars, logo, squared paper
  const covers = (s) => wide(s) > 0.9 * W && high(s) > 0.88 * H;
  const paper = (all.findLast((s) => covers(s) && s.fill) || { fill: "#ffffff" }).fill;
  const band = (s) => (wide(s) > 0.88 * W && high(s) < 0.24 * H && (s.t < 0.03 * H || s.b > 0.97 * H)) || (high(s) > 0.88 * H && wide(s) < 0.24 * W && (s.l < 0.03 * W || s.r > 0.97 * W));
  const badge = (s) => high(s) < 0.13 * H && wide(s) < 0.24 * W && (s.t < 0.11 * H || s.b > 0.89 * H) && (s.b < 0.16 * H || s.t > 0.84 * H);
  const ruled = [(s) => flat(s) && wide(s) > 0.8 * W, (s) => s.thin && high(s) > 0.8 * H].filter((f) => all.filter(f).length > 9);
  // (bars lie under each other: the menu, the section, the title. And what's in a menu down the side goes with it)
  const dress = new Set(all.filter(band));
  const bar = (s) => s.kind !== "image" && wide(s) > 0.88 * W && high(s) < 0.24 * H;
  for (let more = dress.size > 0 && dress.size < 200; more; ) {
    more = all.filter((s) => bar(s) && !dress.has(s) && (s.b < 0.3 * H || s.t > 0.7 * H) && [...dress].some((d) => bar(d) && Math.abs(gapOf(d, s)) < 4 * u));
    more.forEach((s) => dress.add(s));
    more = more.length > 0;
  }
  const menus = [...dress].filter((s) => high(s) > 0.88 * H && lines.filter((l) => !l.prose && shared(l, s) > 0.6 * area(l)).length > 5);
  const inMenu = (s) => menus.some((q) => s.l > q.l - 3 * u && s.r < q.r + 3 * u && high(s) < 0.3 * H);
  let shapes = all.filter((s) => !covers(s) && !dress.has(s) && !inMenu(s) && !badge(s) && !(s.kind !== "image" && s.fill && s.fill === paper) && !ruled.some((f) => f(s)));

  // a box around what you read (a definition, a card with text) isn't a picture, nor is a mark behind words
  const inside = (l, s) => shared(l, s) > 0.6 * area(l);
  const textIn = (s) => lines.filter((l) => inside(l, s));
  const reads = (s) => textIn(s).filter((l) => l.prose);
  const cells = shapes.filter((s) => s.kind === "box" && !s.thin);
  const inRow = (s) => cells.some((c) => c !== s && Math.abs(c.t - s.t) < 2 * u && Math.abs(c.b - s.b) < 2 * u && gapOf(c, s) < 6 * u && gapOf(c, s) > -2 * u);
  const aroundText = (s) => {
    const read = reads(s);
    if (!read.length) return false;
    if (s.kind === "image") return read.reduce((n, l) => n + area(l), 0) > 0.2 * area(s);
    return area(s) > 0.3 * W * H || !inRow(s);
  };
  if (shapes.length < 3000) shapes = shapes.filter((s) => s.thin || !aroundText(s));

  // long lines on their own part the page: they aren't in a picture. Two or more, one under the other and
  // as long as each other, with rows of short words between them, are a table's.
  const sameEnds = (a, b) => Math.abs(a.l - b.l) < 3 * u && Math.abs(a.r - b.r) < 3 * u;
  const bars = shapes.filter((s) => s.kind !== "image" && wide(s) > 30 * u && high(s) < 40 * u);
  const lone = new Set(bars.filter((s) => flat(s) && wide(s) > 0.25 * W && !shapes.some((o) => o !== s && !(o.thin && sameEnds(o, s)) && gapOf(o, s) < 2 * u)));
  const taken = new Set();
  const tables = [];
  const nets = [];
  for (const s of bars.length < 2000 ? bars : []) {
    if (taken.has(s)) continue;
    const pile = bars.filter((o) => !taken.has(o) && sameEnds(o, s)).sort((a, b) => a.t - b.t);
    pile.forEach((o) => taken.add(o));
    const gaps = pile.slice(1).map((o, i) => o.t - pile[i].b);
    // "Table 7: …" right above or below three lines or more, with the names of the columns between the first two: surely one
    if (pile.length > 2 && pile.every(flat) && pile.length < 60) {
      const whole = around(pile);
      const named = lines.some((l) => /^tab/i.test(l.text) && CAPTION.test(l.text) && Math.min(l.r, whole.r) > Math.max(l.l, whole.l) && (l.t > whole.b - 2 * u ? l.t - whole.b : whole.t - l.b) < 34 * u && !inside(l, whole));
      const head = rowsOf(textIn({ l: s.l, r: s.r, t: pile[0].b, b: pile[1].t })).rows;
      const all = rowsOf(textIn(whole));
      if (named && head.length && head.length < 4 && head.some((r) => r.length > 1) && all.many > 2 && !all.rows.some((r) => r.length === 1 && wide(r[0]) > 0.75 * wide(whole))) {
        pile.forEach((o) => lone.delete(o));
        tables.push({ ...whole, kind: "box", table: true });
        continue;
      }
    }
    const usual = gaps.filter((g) => g > 3 * u).sort((a, b) => a - b);
    const most = Math.max(40 * u, 3 * (usual[usual.length >> 1] || 0));
    for (let i = 0, from = 0; i < pile.length; i++) {
      const between = i + 1 < pile.length && textIn({ l: s.l, r: s.r, t: pile[i].b, b: pile[i + 1].t });
      const goesOn = between && (gaps[i] < most || rowsOf(between).good) && !rowsOf(between).read;
      if (goesOn) continue;
      const list = pile.slice(from, i + 1);
      from = i + 1;
      const box = around(list);
      const levels = list.filter((o, j) => !j || o.t - list[j - 1].t > 2 * u).length;
      const rows = rowsOf(textIn(box));
      if (levels < 2 || rows.many < (levels < 3 ? 3 : 1) || !rows.good) continue;
      list.forEach((o) => lone.delete(o));
      tables.push({ ...box, kind: "box", table: true });
    }
    // the lines across a graph: evenly spaced, and something is drawn on some of them
    const across = pile.filter(flat);
    const even = across.slice(1).map((o, i) => o.t - across[i].t).sort((a, b) => a - b);
    if (even.length > 1 && even[0] > 6 * u && even.at(-1) < 1.15 * even[0] && across.some((o) => lone.has(o)) && across.some((o) => !lone.has(o)) && !tables.some((t) => shared(t, around(across)) > 0)) {
      across.forEach((o) => lone.delete(o));
      nets.push({ ...around(across), kind: "box" });
    }
  }
  // …or there's only one, under the names of the columns
  for (const s of lone) {
    if (wide(s) < 100 * u || tables.some((t) => gapOf(t, s) < 0)) continue;
    const wideAs = lines.filter((l) => l.l > s.l - 6 * u && l.r < s.r + 6 * u);
    const { rows } = rowsOf(wideAs.filter((l) => l.t > s.t - 3 * u));
    let end = 0;
    for (; end < rows.length; end++) {
      const [r, last] = [around(rows[end]), end ? around(rows[end - 1]) : s];
      if (rows[end].length < 3 || rows[end].filter((l) => l.prose).length > 1 || r.t - last.b > 1.6 * high(r)) break;
    }
    if (end < 3) continue;
    const names = wideAs.filter((l) => l.b < s.b + 3 * u && s.t - l.b < 9 * u);
    if (names.length < 2) continue;
    lone.delete(s);
    tables.push({ ...around([s, ...rows.slice(0, end).flat(), ...names]), kind: "box", table: true });
  }
  shapes = shapes.filter((s) => !lone.has(s)).concat(tables, nets);

  await breathe();
  let got = shapes.length ? groups(shapes, page, 5 * u, 3 * u).map((list) => ({ list, box: around(list) })) : [];
  await breathe();
  // (a graph's dots lie inside its axes: what's inside another one's box is part of it)
  const within = (a, b) => shared(a, b) > 0.5 * Math.max(area(b), 1e-6) || (area(b) < 1 && gapOf(a, b) < 0);
  for (let again = got.length < 600; again; ) {
    again = false;
    got.sort((a, b) => area(b.box) - area(a.box));
    for (let i = 0; i < got.length; i++)
      for (let j = got.length - 1; j > i; j--)
        if (within(got[i].box, got[j].box)) {
          got[i] = { list: got[i].list.concat(got[j].list), box: join(got[i].box, got[j].box) };
          got.splice(j, 1);
          again = true;
        }
  }

  const figs = [];
  const crumbs = []; // (what's too small to be one: the squares of a legend, a dot beside a graph)
  for (const { list, box: whole } of got) {
    const photos = list.filter((s) => s.kind === "image");
    const grid = gridlike(list, whole, textIn(whole), u);
    const table = list.some((s) => s.table) || grid > 1 || (grid && rowsOf(textIn(whole)).good);
    const box = trimmed(list, table, whole);
    const [w, h] = [wide(box), high(box)];
    const words = textIn(box);
    const picture = photos.some((s) => area(s) > 0.2 * area(box) && Math.min(wide(s), high(s)) > 13 * u && Math.max(wide(s), high(s)) > 40 * u);
    const enough = Math.min(w, h) > (picture ? 14 : 26) * u && w * h > (picture ? 1000 : 3000) * u * u && Math.max(w, h) > 40 * u;
    const places = new Set(list.map((s) => [s.l, s.t, s.r, s.b].map((v) => Math.round(v / (2 * u))).join())).size;
    const round = list.filter((s) => s.kind === "curve" && s.full < 0.9 && Math.min(wide(s), high(s)) > 26 * u).length; // (a pie, circles, a curve: not a box)
    if (!enough || !(picture || table || places > 3 || (round && (places > 1 || Math.min(w, h) > 80 * u)))) {
      if (Math.max(wide(whole), high(whole)) < 60 * u && Math.min(wide(whole), high(whole)) < 30 * u) crumbs.push({ ...whole });
      continue;
    }
    if (!picture && !table) {
      if (written(list, box) || list.every((s) => s.thin && Math.min(s.l - box.l, box.r - s.r, s.t - box.t, box.b - s.b) < 2 * u && (flat(s) ? Math.min(s.t - box.t, box.b - s.b) : Math.min(s.l - box.l, box.r - s.r)) < 2 * u)) continue; // (words, or only a frame)
      // boxes with text in them: only when there are lines between them (a scheme) is that a drawing
      const read = reads(box);
      const letters = (ls) => ls.reduce((n, l) => n + l.text.length, 0);
      const boxed = list.filter((s) => !s.thin && !s.ends && textIn(s).length).length;
      const links = list.filter((s) => s.ends || s.thin).length;
      if (letters(read) > 0.6 * letters(words) && read.reduce((n, l) => n + area(l), 0) > 0.12 * area(box) && !(boxed > 2 && links > 1)) continue;
    }
    figs.push({ ...box, kind: picture ? "picture" : table ? "table" : "drawing" });
  }
  for (const f of figs) grow(f);
  for (let i = 0; i < figs.length; i++)
    for (let j = figs.length - 1; j > i; j--)
      if (shared(figs[i], figs[j]) > 0.3 * Math.min(area(figs[i]), area(figs[j]))) {
        Object.assign(figs[i], join(figs[i], figs[j]), { kind: area(figs[i]) > area(figs[j]) ? figs[i].kind : figs[j].kind });
        figs.splice(j, 1);
        j = figs.length;
      }

  // the whole page: a scan, or a photo that fills the slide
  if (!figs.length && all.some((s) => s.kind === "image" && covers(s)) && (scan || lines.reduce((n, l) => n + l.text.length, 0) < 40)) figs.push({ ...page, kind: "page" });

  const pad = 3 * u;
  return figs.map((f) => {
    const seen = meet({ l: f.l - pad, t: f.t - pad, r: f.r + pad, b: f.b + pad }, page);
    const caption = captionOf(f);
    return { l: seen.l / W, t: seen.t / H, r: seen.r / W, b: seen.b / H, kind: f.kind !== "picture" && /^tab/i.test(caption) ? "table" : f.kind, caption, words: rowsOf(textIn(f)).rows.map((r) => r.map((l) => l.text).join("  ")).join("\n") };
  });

  // Words that were drawn, letter by letter: filled shapes next to each other, all about as high
  function written(list, box) {
    if (high(box) > 70 * u || list.some((s) => s.kind === "image" || !s.fill)) return false;
    const row = [...list].sort((a, b) => a.l - b.l);
    return row.filter((s) => high(s) > 0.3 * high(box)).length > 0.6 * row.length && row.slice(1).filter((s, i) => s.l > row[i].r - 0.35 * wide(row[i])).length > 0.6 * (row.length - 1);
  }
  // Rows of words: how many have several bits side by side (many), whether it reads like a table (good) or like text (read)
  function rowsOf(ls) {
    const rows = [];
    for (const l of [...ls].sort((a, b) => a.t + a.b - b.t - b.b)) {
      const last = rows[rows.length - 1];
      if (last && Math.abs(l.t + l.b - last[0].t - last[0].b) < Math.min(high(l), high(last[0]))) last.push(l);
      else rows.push([l]);
    }
    rows.forEach((r) => r.sort((a, b) => a.l - b.l));
    const many = rows.filter((r) => r.length > 1 && r.some((l) => !l.prose)).length;
    return { rows, many, good: many > 0 && many >= 0.5 * rows.length, read: rows.some((r) => r.length === 1 && r[0].prose) };
  }
  // A line that sticks out (an arrow from the text to a table) counts when it leads to a word or two, as in a
  // labelled picture, or when the lines are what it's about, as in a scheme.
  function trimmed(list, table, whole) {
    const core = list.filter((s) => !(s.ends || s.thin));
    const out = list.filter((s) => s.ends || s.thin);
    if (!core.length || !out.length) return whole;
    let box = around(core);
    const strong = table || core.length > 11 || core.some((s) => s.kind === "image" && area(s) > 3600 * u * u);
    out.sort((a, b) => gapOf(a, box) - gapOf(b, box));
    for (const s of out) {
      const more = join(box, s);
      const by = Math.max(wide(more) / wide(box), high(more) / high(box)) - 1;
      if (by < 0.12) {
        box = more;
        continue;
      }
      const [x0, y0, x1, y1] = s.ends || [s.l, s.t, s.r, s.b];
      const far = (x, y) => Math.max(box.l - x, x - box.r, box.t - y, y - box.b);
      const [x, y] = far(x0, y0) > far(x1, y1) ? [x0, y0] : [x1, y1];
      const end = { l: x - 12 * u, r: x + 12 * u, t: y - 9 * u, b: y + 9 * u };
      const at = lines.filter((l) => gapOf(l, end) < 0 && !inside(l, box));
      const label = at.length && at.every((l) => !l.prose && l.words < 5) ? around(at) : null;
      if (label) box = join(more, label);
      else if (!strong && !lines.some((l) => l.prose && shared(l, more) > 0.3 * area(l) && !inside(l, box))) box = more;
    }
    return box;
  }
  // What's written around it: the numbers along its axes, its title, its legend
  function grow(f) {
    const mids = (q) => [(q.l + q.r) / 2, (q.t + q.b) / 2];
    for (let round = 0; round < 4; round++) {
      let box = f;
      for (const l of lines) {
        if (l.prose || inside(l, f)) continue;
        const [lw, lh] = [wide(l), high(l)];
        const small = l.flat ? lh : lw; // (its letters' size)
        const near = gapOf(l, f);
        const short = l.text.length < 15;
        if (near > (!l.flat ? Math.min(30 * u, 1.6 * small) : short ? Math.min(16 * u, 1.5 * small + 3 * u) : Math.min(11 * u, small + 2 * u))) continue;
        const beside = Math.min(l.b, f.b) - Math.max(l.t, f.t) > 0.5 * lh;
        const above = Math.min(l.r, f.r) - Math.max(l.l, f.l) > 0.5 * lw;
        if (!(beside || above) || CAPTION.test(l.text)) continue;
        if (beside && !above && l.flat && !short) continue; // (the text next to a picture)
        if (above && !beside && !short && (l.text.length > 60 || Math.abs(mids(l)[0] - mids(f)[0]) > 0.2 * wide(f))) continue;
        box = join(box, l);
      }
      // a legend: little marks with a word next to each
      for (const c of crumbs) {
        if (c.used || gapOf(c, f) > 40 * u) continue;
        const [[cx, cy], big] = [mids(c), Math.max(wide(c), high(c)) > 24 * u];
        if (!(cx > f.l && cx < f.r) && !(cy > f.t && cy < f.b)) continue;
        const says = lines.filter((l) => !l.prose && l.words < 6 && gapOf(l, c) < 9 * u);
        if (!says.length && (big || gapOf(c, f) > 24 * u)) continue;
        if (figs.some((o) => o !== f && gapOf(c, o) < gapOf(c, f))) continue;
        c.used = true;
        box = join(box, around([c, ...says]));
      }
      if (area(box) <= area(f) + 1) break;
      Object.assign(f, { l: box.l, t: box.t, r: box.r, b: box.b });
    }
  }
  // "Figure 3: …" just above or below it
  function captionOf(f) {
    const l = lines.filter((x) => CAPTION.test(x.text) && gapOf(x, f) < 34 * u && Math.min(x.r, f.r) > Math.max(x.l, f.l)).sort((a, b) => gapOf(a, f) - gapOf(b, f))[0];
    if (!l) return "";
    let [text, last] = [l.text, l];
    for (const x of lines.slice(lines.indexOf(l) + 1, lines.indexOf(l) + 5)) {
      if (x.t < last.t || x.t - last.b > 0.8 * high(last) || Math.abs(high(x) - high(last)) > 0.2 * high(last) || x.l > last.l + 30 * u || inside(x, f)) break;
      text += ` ${x.text}`;
      last = x;
    }
    return text.slice(0, 300);
  }
}
const CAPTION = /^(fig(ure|\.)?|table|tab\.|tbl\.?|chart|graph|diagram|scheme|plate|photo|abb(ildung|\.)|tabelle|figuur|tabel|afbeelding|grafiek|figura|tabla|tabela|gr[áa]fico|tableau)\s*\.?\s*[\dIVXA-H]+([.\-–]\d+)*\s*[:.\-–—)]?(\s|$)/i;
// Boxes that lie against each other, or lines, in rows and columns: 1 = maybe a table, 2 = surely
function gridlike(list, whole, words, u) {
  const boxes = list.filter((s) => s.kind === "box" && !s.thin);
  const at = (v) => Math.round(v / (3 * u));
  // (at which heights, or places from the left, is there a line, and how long is it in all?)
  const lines = (list, where, long) => {
    const n = new Map();
    for (const s of list) n.set(at(s[where]), (n.get(at(s[where])) || 0) + long(s));
    return [...n.values()];
  };
  const across = lines(list.filter((s) => s.thin && high(s) < 2.5 * u && wide(s) > 3 * u), "t", wide);
  const down = lines(list.filter((s) => s.thin && wide(s) < 2.5 * u && high(s) > 3 * u), "l", high);
  const full = (all, size) => all.filter((n) => n > 0.5 * size).length;
  if (full(across, wide(whole)) > 2 && full(down, high(whole)) > 2 && words.length >= full(across, wide(whole)) - 1 && words.reduce((n, l) => n + area(l), 0) > 0.05 * area(whole)) return 2;
  const twice = (where) => lines(boxes, where, () => 1).filter((n) => n > 1).length > 1;
  if (boxes.length > 3 && boxes.length < 1500 && twice("t") && twice("l") && boxes.filter((s) => boxes.some((o) => o !== s && Math.abs(gapOf(o, s)) < 2 * u)).length > 0.6 * boxes.length) return 1;
  if (across.filter((n) => n > 20 * u).length > 2 && down.some((n) => n > 8 * u)) return 1;
  // (…or only the lines between its columns)
  const columns = list.filter((s) => s.thin && high(s) > 60 * u && wide(s) < 2.5 * u);
  return columns.some((s) => new Set(columns.filter((o) => Math.abs(o.t - s.t) < 4 * u && Math.abs(o.b - s.b) < 4 * u).map((o) => at(o.l))).size > 3) ? 1 : 0;
}
