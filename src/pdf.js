// Margin's PDF viewer. A PDF opens here when you tap "Open with Margin" in the corner of your
// browser's own PDF viewer, or choose one with "Open a PDF…" in Margin's menu. Your browser's
// viewer stays the default; this one is a click away, both ways.
//
// It shows the pages with PDF.js (Mozilla's PDF reader, the one in Firefox) with their words
// laid over them, so you can select a line like on any web page. Then Margin's website notes
// (page.js) run on it: double-click a line, press Enter, and the answer appears beside it. Only
// notes you Keep are saved; the rest go when you close the PDF.
//
// What leaves this page, and only when you ask: the line you picked, the text of the PDF
// around it, the PDF's name, and (for a line of maths) a picture of that part of the page. The
// PDF itself is fetched from where it is, by your browser, with your login: it isn't uploaded.
const VENDOR = chrome.runtime.getURL("vendor/pdfjs/");
const pdfjs = await import("../vendor/pdfjs/pdf.min.mjs").catch(() => null); // (null: a browser too old for it)
if (pdfjs) pdfjs.GlobalWorkerOptions.workerSrc = `${VENDOR}pdf.worker.min.mjs`;
// what PDF.js may need: decoders for pictures in scans, maps for Chinese, Japanese and Korean
// text, and the Symbol font (Greek letters in older PDFs). Nothing in a PDF ever runs as code.
const OPTIONS = { wasmUrl: `${VENDOR}wasm/`, cMapUrl: `${VENDOR}cmaps/`, cMapPacked: true, standardFontDataUrl: `${VENDOR}standard_fonts/`, isEvalSupported: false, enableXfa: false };

const $ = (id) => document.getElementById(id);
const mac = /Mac|iP(hone|ad)/.test(navigator.platform || "");
const PT = 96 / 72; // CSS pixels per PDF point, at 100%
const NOTE_ROOM = 344; // a note (320 wide) and its gap, kept free right of the pages…
const NOTE_ROOM_MIN = 222; // …and in a narrow window: a note as narrow as page.js makes them (208)
const GOOD_WIDTH = 640; // a page keeps this width as long as notes can give way
const MIN_BESIDE = 460; // narrower than this it's hard to read: then the page fills the window, and notes go just under their line
const MAX_CANVASES = 10; // pages drawn at once; the rest are drawn again when you come back to them
const MAX_PIXELS = 4096 * 4096;
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

const params = new URLSearchParams(location.search);
const fromViewer = params.get("from") === "viewer"; // opened with the button in the browser's viewer
const fileUrl = (() => {
  try {
    const u = new URL(params.get("file") || "");
    return /^(https?|file):$/.test(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
})();
// which browser's viewer the switch goes back to
const browser = (() => {
  const brands = ((navigator.userAgentData && navigator.userAgentData.brands) || []).map((b) => b.brand).join(" ");
  const ua = navigator.userAgent;
  if (/Edge/i.test(brands) || /Edg\//.test(ua)) return "Edge";
  if (/Opera|OPR/i.test(brands) || /OPR\//.test(ua)) return "Opera";
  if (/Brave/i.test(brands) || navigator.brave) return "Brave";
  if (/Firefox\//.test(ua)) return "Firefox";
  return "Chrome";
})();

let doc = null;
let slots = []; // one per page: { n, div, w, h (points), page, canvas, drawnAt, drawing, text, layer }
let scale = PT; // CSS pixels per PDF point
let fitting = true; // the zoom follows the window until you zoom yourself
let name = "";
let from = ""; // the address it came from ("": a file you picked)
let ident = ""; // what notes on this PDF are kept under: that address without "?…" and "#…" (a file: its name and a bit of its fingerprint)
let opening = 0; // counts the PDFs you've asked for
let loadId = 0; // ...and the ones you've seen
const pages = $("pages");

// ---------- the bar ----------
const tidy = (n) => String(n || "").replace(/\.pdf$/i, "").replace(/[_+]+/g, " ").replace(/\s+/g, " ").trim();
function setName(n) {
  name = tidy(n) || "PDF";
  $("name").textContent = name;
  $("name").title = name;
  document.title = name;
}
function nameFromUrl(u) {
  try {
    const seg = decodeURIComponent(new URL(u).pathname.split("/").filter(Boolean).pop() || "");
    return /[a-z]{2}/i.test(seg) && !/^(download|view|file|files|content|preview|raw|pdf|document|get|open|inline)$/i.test(seg.replace(/\.pdf$/i, "")) ? seg : "";
  } catch {
    return "";
  }
}
// a PDF's own title, when it's a real one (not "Microsoft Word - draft3.docx" or "PowerPoint Presentation")
const goodTitle = (t) => {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return t.length > 2 && t.length < 140 && !/^(untitled|microsoft (word|powerpoint|excel)\b|powerpoint presentation|presentation\d*|slide ?\d|document\d*|title|unknown|none|\d+)$/i.test(t) && !/\.(docx?|pptx?|tex|dvi|indd|pages|key)$/i.test(t) ? t : "";
};
$("usualLabel").textContent = `Open in ${browser}'s viewer`;
$("failUsual").textContent = `Open in ${browser}'s viewer`;
$("usual").title = `Open this PDF in ${browser}'s own viewer, at this page`;
for (const [id, key] of [["zoomIn", "+"], ["zoomOut", "−"], ["download", "S"], ["printBtn", "P"]]) $(id).title += mac ? ` (⌘${key})` : ` (Ctrl+${key})`;
let progressTimer = 0;
function progress(f) {
  const bar = $("progress");
  clearTimeout(progressTimer);
  if (f == null) return;
  bar.style.opacity = "1";
  bar.style.width = `${Math.round(Math.max(0.04, Math.min(1, f)) * 100)}%`;
  if (f >= 1) progressTimer = setTimeout(() => ((bar.style.opacity = "0"), setTimeout(() => (bar.style.width = "0"), 400)), 250);
}

// ---------- opening ----------
async function openUrl(url) {
  if (!pdfjs) return tooOld();
  const id = ++opening;
  setName(nameFromUrl(url));
  ident = (() => {
    const u = new URL(url);
    return u.protocol === "file:" ? `file:///${decodeURIComponent(u.pathname.split("/").pop())}` : u.origin + u.pathname;
  })();
  progress(0.05);
  // (still the address it came from: the PDF itself is fetched again by the browser, with your login)
  const task = pdfjs.getDocument({ url, withCredentials: true, ...OPTIONS });
  task.onProgress = ({ loaded, total }) => id === opening && total && progress(loaded / total);
  let got;
  try {
    got = await task.promise;
  } catch (e) {
    if (id !== opening) return;
    if (onDisk(url) && !(e && /^(InvalidPDF|Password)Exception$/.test(e.name))) return askFile(); // (whatever the reason: choosing it always works)
    return (await mayFetch(url)) ? fail(e) : askSite(url);
  }
  if (id !== opening) return;
  await show(got, url);
}
const onDisk = (url) => /^file:/.test(url);
// A PDF on your computer that the browser keeps to itself: you pick it yourself.
async function askFile() {
  const allowed = await Promise.resolve(chrome.extension && chrome.extension.isAllowedFileSchemeAccess && chrome.extension.isAllowedFileSchemeAccess()).catch(() => false);
  progress(null);
  $("progress").style.opacity = "0";
  const card = $("empty");
  card.querySelector("h1").textContent = `Choose “${name}” once more`;
  card.querySelector("p").textContent = "Your browser only lets Margin open files you pick.";
  card.querySelector("small").textContent = allowed || browser === "Firefox" ? "" : `To skip this: ${browser}'s extensions page, Margin's details, “Allow access to file URLs”.`;
  card.hidden = false;
}
// Without "Ask Margin on every website", the browser lets Margin fetch a site's PDF only once you
// say yes for that site (opened from Margin's toolbar button, or right-click → Ask Margin).
const siteOf = (url) => ({ origins: [`${new URL(url).origin}/*`] });
async function mayFetch(url) {
  return !/^https?:/.test(url) || chrome.permissions.contains(siteOf(url)).catch(() => true);
}
function askSite(url) {
  const host = new URL(url).hostname.replace(/^www\./, "");
  failWith(`Let Margin open PDFs from ${host}?`, "Your browser asks once. Margin only reads PDFs you open with it.", "Allow…", async () => {
    if (await chrome.permissions.request(siteOf(url)).catch(() => false)) location.reload();
  });
}
const tooOld = () => failWith("This browser is too old for PDFs in Margin", `Update it, then try again. ${browser}'s own viewer still works.`);
async function openFile(file) {
  if (!file) return;
  if (!pdfjs) return tooOld();
  const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name);
  if (!isPdf) return failWith("That isn't a PDF", "Choose a file that ends in .pdf.");
  const id = ++opening;
  progress(0.3);
  let got;
  try {
    got = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), ...OPTIONS }).promise;
  } catch (e) {
    if (id === opening) fail(e);
    return;
  }
  if (id !== opening) return;
  setName(file.name);
  ident = `file:///${file.name}`;
  await show(got, "");
}
function fail(e) {
  const status = e && (e.status || (e.cause && e.cause.status));
  if (e && e.name === "PasswordException") return failWith("This PDF has a password", `Margin can't open those yet. ${browser}'s viewer can.`);
  if (status === 401 || status === 403) return failWith("Margin couldn't open this PDF", "Sign in to the site again, then try again.");
  if (status === 404) return failWith("This PDF isn't there any more", "The site moved or removed it.");
  if (e && e.name === "InvalidPDFException") return failWith("Margin couldn't open this PDF", onDisk(fileUrl) ? "The file may be damaged." : "The site sent a page, not the PDF. Signed out, maybe?");
  if (!navigator.onLine) return failWith("You're offline", "Try again once you're back online.");
  return failWith("Margin couldn't open this PDF", fileUrl ? `${browser}'s viewer may be able to.` : "The file may be damaged.");
}
function failWith(title, why, act, onAct) {
  progress(null);
  $("progress").style.opacity = "0";
  if (doc) return tell("sorry", `${title}.`); // (a file you dropped on a PDF: that one stays open)
  $("failTitle").textContent = title;
  $("failWhy").textContent = why;
  // the main button is the way on; the other one always leads back to the browser's viewer
  $("failAct").hidden = !act;
  $("failAct").textContent = act || "";
  $("failAct").onclick = onAct || null;
  $("failUsual").hidden = !fileUrl;
  $("failUsual").classList.toggle("soft", !!act);
  $("retry").hidden = !fileUrl || !!act;
  $("empty").hidden = true;
  $("failed").hidden = false;
  $("mid").hidden = true;
  $("right").hidden = true;
}

// ---------- the pages ----------
async function show(got, url) {
  if (doc) doc.loadingTask.destroy().catch(() => {});
  const id = ++loadId;
  doc = got;
  from = url;
  for (const s of slots) s.div.remove();
  slots = [];
  textReady = false;
  scan = false;
  if (/^file:/.test(ident)) ident = `file:///${encodeURIComponent(ident.split("/").pop())}~${String((doc.fingerprints || [])[0] || "").slice(0, 8)}`;
  $("empty").hidden = true;
  $("failed").hidden = true;
  $("mid").hidden = false;
  $("right").hidden = false;
  $("usual").hidden = !url;
  $("pageCount").textContent = doc.numPages;
  $("pageIn").value = "1";
  const first = await doc.getPage(1);
  const vp = first.getViewport({ scale: 1 });
  for (let n = 1; n <= doc.numPages; n++) {
    const div = document.createElement("div");
    div.className = "page";
    div.dataset.page = n;
    div.setAttribute("role", "region");
    div.setAttribute("aria-label", `Page ${n}`);
    const s = { n, div, w: vp.width, h: vp.height, page: n === 1 ? first : null, canvas: null, drawnAt: 0, task: null, text: "", layer: null };
    size(s);
    slots.push(s);
  }
  pages.append(...slots.map((s) => s.div));
  fitting = true;
  setScale(fitScale(), false);
  // where it opens: where you were (after a reload, or Back), the page in the PDF's address (#page=5), or its start
  const [, asked] = (url.split("#")[1] || "").match(/(?:^|&)page=(\d+)/i) || [];
  const back = url && history.state && history.state.pdf === url.split("#")[0] ? history.state : null;
  if (back) goTo(back.page, back.down);
  else if (asked > 1) goTo(+asked);
  else scrollTo(0, 0);
  const here = slots[currentPage() - 1];
  await draw(here);
  await words(here);
  progress(1);
  window.__marginPdfShown = performance.now(); // (for the tests: when the first page could be read)
  watch();
  // the name: the PDF's own title if it has a real one, else the file's name
  doc.getMetadata().then(({ info, contentDispositionFilename }) => setName(goodTitle(info && info.Title) || contentDispositionFilename || name), () => {});
  if (id !== loadId) return;
  startMargin();
  // then, quietly: every page's own size and words (to select, to find with Ctrl+F, and what Margin reads)
  for (const s of slots) {
    if (id !== loadId) return;
    try {
      s.page = await doc.getPage(s.n);
      const v = s.page.getViewport({ scale: 1 });
      if (Math.abs(v.width - s.w) > 0.5 || Math.abs(v.height - s.h) > 0.5) Object.assign(s, { w: v.width, h: v.height }), size(s);
      await words(s);
    } catch {}
    if (s.n % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  if (id !== loadId) return;
  textReady = true;
  // a scan: pictures of pages, with no words to highlight
  scan = slots.reduce((sum, s) => sum + s.text.length, 0) < 8 * slots.length;
  place();
  tell("text");
}
let scan = false;
// a page's size follows the zoom by itself (one CSS variable), as does its text layer
function size(s) {
  s.div.style.width = `round(down, var(--total-scale-factor) * ${s.w}px, var(--scale-round-x))`;
  s.div.style.height = `round(down, var(--total-scale-factor) * ${s.h}px, var(--scale-round-y))`;
}
async function draw(s) {
  if (!doc || s.task || s.drawnAt === scale) return;
  const at = scale;
  let canvas = null;
  try {
    const page = s.page || (s.page = await doc.getPage(s.n));
    const vp = page.getViewport({ scale: at });
    const ratio = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (vp.width * vp.height)));
    forget();
    canvas = blank(Math.max(1, Math.floor(vp.width * ratio)), Math.max(1, Math.floor(vp.height * ratio)));
    s.task = page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
    await s.task.promise;
    const old = s.canvas;
    if (old) old.replaceWith(canvas), drop(old);
    else s.div.prepend(canvas);
    s.canvas = canvas;
    s.drawnAt = at;
  } catch (e) {
    if (canvas) drop(canvas);
    if (!e || e.name !== "RenderingCancelledException") s.drawnAt = at; // (a page that can't be drawn isn't tried over and over)
  }
  s.task = null;
}
// One page at a time, the one you're looking at first: several at once would make scrolling
// stutter. A page you've already flown past isn't finished.
let busy = null;
function drawNear() {
  if (busy) return void (!near(busy) && busy.task && busy.task.cancel());
  const mid = innerHeight / 2;
  const far = (s) => {
    const r = s.div.getBoundingClientRect();
    return Math.max(r.top - mid, mid - r.bottom, 0);
  };
  const [next] = [...nearSet].filter((s) => s.drawnAt !== scale).sort((a, b) => far(a) - far(b));
  if (!next) return;
  busy = next;
  draw(next).finally(() => {
    busy = null;
    drawNear();
  });
}
// The big picture of a page far away is used again for the next one: making and throwing them away
// costs the browser a pause each time.
const spare = [];
function blank(w, h) {
  const i = spare.findIndex((c) => c.width === w && c.height === h);
  const c = i < 0 ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : spare.splice(i, 1)[0];
  if (i >= 0) c.getContext("2d").reset();
  c.setAttribute("aria-hidden", "true");
  return c;
}
function drop(c) {
  c.remove();
  spare.push(c);
  if (spare.length > 2) spare.shift().width = 0; // (frees its memory now)
}
// The page's words, invisible, over the drawing: what you select, and what Margin reads.
function words(s) {
  if (!doc) return Promise.resolve();
  return s.wording || (s.wording = makeWords(s).catch(() => (s.wording = null)));
}
async function makeWords(s) {
  const page = s.page || (s.page = await doc.getPage(s.n));
  const content = await page.getTextContent();
  s.text = content.items
    .map((i) => (i.str || "") + (i.hasEOL ? "\n" : ""))
    .join("")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
  const layer = document.createElement("div");
  layer.className = "textLayer";
  await new pdfjs.TextLayer({ textContentSource: content, container: layer, viewport: page.getViewport({ scale: 1 }) }).render();
  // a space at the end of each line, so words on two lines don't run together in what you highlight
  for (const br of layer.querySelectorAll("br")) {
    const prev = br.previousElementSibling;
    if (prev && prev.tagName === "SPAN" && prev.textContent && !/\s$/.test(prev.textContent)) prev.textContent += " ";
  }
  const end = document.createElement("div");
  end.className = "endOfContent";
  layer.append(end);
  s.layer = layer;
  s.div.append(layer);
  await links(s).catch(() => {});
}
// Links in the PDF work: a contents page or a reference goes to its place, a website opens in a new tab.
async function links(s) {
  const list = (await s.page.getAnnotations({ intent: "display" })).filter((a) => a.subtype === "Link" && a.rect && (a.url || a.dest));
  if (!list.length) return;
  const vp = s.page.getViewport({ scale: 1 });
  const layer = document.createElement("div");
  layer.className = "links";
  for (const a of list) {
    const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
    const [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
    const el = document.createElement("a");
    el.style.cssText = `left:${(100 * Math.min(x1, x2)) / vp.width}%;top:${(100 * Math.min(y1, y2)) / vp.height}%;width:${(100 * Math.abs(x2 - x1)) / vp.width}%;height:${(100 * Math.abs(y2 - y1)) / vp.height}%`;
    if (a.url) Object.assign(el, { href: a.url, target: "_blank", rel: "noopener noreferrer", title: a.url });
    else {
      el.href = "#";
      el.onclick = (e) => {
        e.preventDefault();
        follow(a.dest).catch(() => {});
      };
    }
    layer.append(el);
  }
  s.div.append(layer);
}
async function follow(dest) {
  const d = typeof dest === "string" ? await doc.getDestination(dest) : dest;
  if (!Array.isArray(d)) return;
  const n = Number.isInteger(d[0]) ? d[0] + 1 : (await doc.getPageIndex(d[0])) + 1;
  const s = slots[n - 1];
  if (!s) return;
  const page = s.page || (s.page = await doc.getPage(n));
  const vp = page.getViewport({ scale: 1 });
  const how = (d[1] && d[1].name) || "";
  const y = how === "XYZ" ? d[3] : /^FitB?H$/.test(how) ? d[2] : how === "FitR" ? d[5] : null;
  remember();
  history.pushState(history.state, ""); // (the browser's Back button returns to the link)
  goTo(n, typeof y === "number" ? Math.max(0, vp.convertToViewportPoint(0, y)[1] / vp.height) : 0);
  remember();
}
// selecting: while you drag, the end of the page's words stretches over the page, so the
// selection doesn't jump to the top when the mouse is between lines (as in Firefox's viewer)
pages.addEventListener("mousedown", (e) => {
  const layer = e.target.closest && e.target.closest(".textLayer");
  if (layer) layer.classList.add("selecting");
});
addEventListener("mouseup", () => document.querySelectorAll(".textLayer.selecting").forEach((l) => l.classList.remove("selecting")));

// pages are drawn as they come near, and forgotten when far away (a 300-page PDF stays light)
let io = null;
const nearSet = new Set();
function watch() {
  if (io) io.disconnect();
  nearSet.clear();
  io = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        const s = slots[+e.target.dataset.page - 1];
        if (!s) continue;
        if (e.isIntersecting) {
          nearSet.add(s);
          words(s);
        } else nearSet.delete(s);
      }
      drawNear();
    },
    { rootMargin: "100% 0px" }
  );
  for (const s of slots) io.observe(s.div);
}
const near = (s) => nearSet.has(s);
function forget() {
  const drawn = slots.filter((s) => s.canvas);
  if (drawn.length < MAX_CANVASES) return;
  const here = currentPage();
  drawn
    .filter((s) => !near(s))
    .sort((a, b) => Math.abs(b.n - here) - Math.abs(a.n - here))
    .slice(0, drawn.length - MAX_CANVASES + 1)
    .forEach((s) => {
      drop(s.canvas);
      s.canvas = null;
      s.drawnAt = 0;
    });
}

// ---------- zoom ----------
// Fits the page beside the room for notes (never bigger than 125%), so answers sit beside their
// line. In a narrower window notes get narrower first, then the page. Too narrow for both: the
// page fits the window, and notes go just under their line.
const SIDES = 32; // the grey left of the page and right of the notes, at least
function fitScale() {
  const vw = document.documentElement.clientWidth;
  const w = Math.max(...slots.slice(0, 3).map((s) => s.w), 300);
  const beside = vw - SIDES - Math.max(NOTE_ROOM_MIN, Math.min(NOTE_ROOM, vw - SIDES - GOOD_WIDTH));
  return Math.max(0.3 * PT, Math.min((beside >= MIN_BESIDE ? beside : vw - 48) / w, 1.25 * PT));
}
let roomForNotes = true;
function place() {
  const vw = document.documentElement.clientWidth;
  const pw = Math.max(...slots.map((s) => s.w), 0) * scale;
  const free = vw - pw - SIDES;
  roomForNotes = free >= NOTE_ROOM_MIN - 1;
  const left = Math.max(roomForNotes ? SIDES / 2 : 24, Math.floor((vw - (roomForNotes ? Math.min(free, NOTE_ROOM) : 0) - pw) / 2));
  pages.style.setProperty("--left", `${left}px`);
  hint(left + pw, vw);
}
function setScale(k, keep = true, at) {
  k = Math.max(0.25 * PT, Math.min(5 * PT, k));
  // the spot under the mouse (or the middle of the screen) stays where it is
  const pt = at || { x: innerWidth / 2, y: innerHeight / 2 };
  let anchor = null;
  if (keep) {
    const s = slots.find((x) => {
      const r = x.div.getBoundingClientRect();
      return pt.y >= r.top && pt.y <= r.bottom + 16;
    });
    if (s) {
      const r = s.div.getBoundingClientRect();
      anchor = { s, fx: (pt.x - r.left) / r.width, fy: (pt.y - r.top) / r.height };
    }
  }
  scale = k;
  pages.style.setProperty("--total-scale-factor", k);
  $("zoomLevel").textContent = `${Math.round((k / PT) * 100)}%`;
  $("zoomLevel").title = fitting ? "Fits the window" : "Fit to the window";
  place();
  if (anchor) {
    const r = anchor.s.div.getBoundingClientRect();
    scrollBy(r.left + anchor.fx * r.width - pt.x, r.top + anchor.fy * r.height - pt.y);
  }
  if (anchor && anchor.s.div.offsetWidth <= document.documentElement.clientWidth) scrollTo(0, scrollY); // (nothing to scroll to sideways)
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => {
    spare.splice(0).forEach((c) => (c.width = 0)); // (another size now)
    if (busy && busy.task) busy.task.cancel();
    drawNear();
  }, 140); // (meanwhile the old drawing is stretched)
  tell("zoom");
}
let redrawTimer = 0;
const step = (dir) => {
  const now = scale / PT;
  const next = dir > 0 ? ZOOMS.find((z) => z > now + 0.01) : [...ZOOMS].reverse().find((z) => z < now - 0.01);
  fitting = false;
  if (next) setScale(next * PT);
};
$("zoomIn").onclick = () => step(1);
$("zoomOut").onclick = () => step(-1);
$("zoomLevel").onclick = () => {
  fitting = true;
  setScale(fitScale());
};
addEventListener(
  "wheel",
  (e) => {
    if (!doc || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); // (pinching a trackpad, or Ctrl + scroll: the PDF zooms, not the whole page)
    fitting = false;
    setScale(scale * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.006), true, { x: e.clientX, y: e.clientY });
  },
  { passive: false }
);
let dpr = devicePixelRatio;
addEventListener("resize", () => {
  if (!doc) return;
  if (devicePixelRatio !== dpr) {
    // (the browser's own zoom, or another screen: drawn again, sharp)
    dpr = devicePixelRatio;
    slots.forEach((s) => (s.drawnAt = 0));
  }
  if (fitting) setScale(fitScale());
  else place();
});

// ---------- where you are ----------
function currentPage() {
  const y = innerHeight * 0.35;
  let best = 1;
  for (const s of slots) {
    const r = s.div.getBoundingClientRect();
    if (r.top <= y) best = s.n;
    else break;
  }
  return best;
}
let scrollRaf = 0;
addEventListener(
  "scroll",
  () =>
    scrollRaf ||
    (scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      if (document.activeElement !== $("pageIn")) $("pageIn").value = currentPage();
      clearTimeout(rememberTimer);
      rememberTimer = setTimeout(remember, 300);
    })),
  { passive: true }
);
const TOP = 64; // (the bar, and a little air)
// to a page, and how far down it (0 to 1)
function goTo(n, down = 0) {
  const s = slots[Math.max(1, Math.min(slots.length, n)) - 1];
  if (s) scrollTo({ top: s.div.offsetTop - TOP + down * s.div.offsetHeight, behavior: "instant" });
}
// where you are in the PDF, kept with this tab's history: a reload or Back brings you back to it
let rememberTimer = 0;
function remember() {
  if (!doc || !from) return;
  const s = slots.find((x) => x.div.offsetTop + x.div.offsetHeight > scrollY + TOP);
  if (s) history.replaceState({ pdf: from.split("#")[0], page: s.n, down: Math.max(0, (scrollY + TOP - s.div.offsetTop) / s.div.offsetHeight) }, "");
}
addEventListener("popstate", (e) => e.state && e.state.pdf && doc && goTo(e.state.page, e.state.down));
$("pageIn").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    goTo(parseInt(e.target.value, 10) || 1);
    e.target.blur();
  }
  if (e.key === "Escape") e.target.blur();
});
$("pageIn").addEventListener("focus", (e) => e.target.select());
$("pageIn").addEventListener("blur", (e) => (e.target.value = currentPage()));

// ---------- download, print, and back to the browser's viewer ----------
async function bytes() {
  return doc ? doc.getData() : null;
}
$("download").onclick = async () => {
  const data = await bytes().catch(() => null);
  if (!data) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
  a.download = `${name || "document"}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
// printing: the browser's own PDF viewer does it (sharp, on the right paper), in a frame you don't see
let printer = null;
function unprint() {
  if (!printer) return;
  URL.revokeObjectURL(printer.src);
  printer.remove();
  printer = null;
}
async function print() {
  const data = await bytes().catch(() => null);
  if (!data) return;
  unprint();
  const f = (printer = document.createElement("iframe"));
  f.className = "printer";
  f.src = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
  f.onload = () =>
    setTimeout(() => {
      try {
        f.contentWindow.focus();
        f.contentWindow.print();
      } catch {
        toBrowserViewer(); // (a browser that won't: print it there)
      }
      // (the print window covers this page: once the mouse moves here again, it's closed)
      setTimeout(() => addEventListener("pointermove", () => printer === f && unprint(), { once: true }), 10000);
    }, 250);
  document.body.append(f);
}
$("printBtn").onclick = print;
function toBrowserViewer() {
  if (!fileUrl) return;
  const n = currentPage();
  const base = fileUrl.split("#")[0];
  // the same PDF at the page you're on (page 1: just back to where you came from; Firefox lets
  // no extension open a file, so there it's always back)
  if (fromViewer && (n <= 1 || (browser === "Firefox" && onDisk(base))) && history.length > 1 && !params.get("ask")) return history.back();
  location.replace(n > 1 ? `${base}#page=${n}` : base);
}
$("usual").onclick = toBrowserViewer;
$("failUsual").onclick = toBrowserViewer;
$("retry").onclick = () => location.reload();
addEventListener(
  "keydown",
  (e) => {
    if (!doc || e.altKey) return;
    if (!(e.ctrlKey || e.metaKey)) {
      // ← and →: the page before and after (slides), unless you're typing or the page is wider than the window
      const dir = e.shiftKey ? 0 : e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const typing = e.composedPath().some((x) => x.matches && x.matches("input, textarea, select, [contenteditable]"));
      if (!dir || typing || document.documentElement.scrollWidth > innerWidth + 1) return;
      e.preventDefault();
      return goTo(currentPage() + dir);
    }
    const k = e.key.toLowerCase();
    if (k === "=" || k === "+") step(1);
    else if (k === "-") step(-1);
    else if (k === "0") (fitting = true), setScale(fitScale());
    else if (k === "p") print();
    else if (k === "s") $("download").click();
    else return;
    e.preventDefault();
  },
  true
);

// ---------- no PDF yet: choose one, or drop it ----------
$("choose").onclick = () => $("file").click();
$("file").onchange = (e) => openFile(e.target.files && e.target.files[0]);
let dragDepth = 0;
const hasFile = (e) => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes("Files");
addEventListener("dragenter", (e) => hasFile(e) && (dragDepth++, ($("drop").hidden = false)));
addEventListener("dragleave", (e) => hasFile(e) && --dragDepth <= 0 && ((dragDepth = 0), ($("drop").hidden = true)));
addEventListener("dragover", (e) => hasFile(e) && e.preventDefault());
addEventListener("drop", (e) => {
  if (!hasFile(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $("drop").hidden = true;
  const f = [...e.dataTransfer.files].find((x) => /pdf/i.test(x.type) || /\.pdf$/i.test(x.name)) || e.dataTransfer.files[0];
  if (f) openFile(f);
});

// ---------- the line you double-click ----------
// A PDF only says where each bit of text sits on its page. So: bits at the same height, close
// together, are one line; lines that run on (one under the other, same size and spacing) are one
// paragraph. page.js takes the paragraph if it's short, else the sentence, as on a website.
const BULLET = /^(\s*)[•▪■◦‣●○◆➢➤✓·*–—\ue000-\uf8ff-](?=\s|$)/;
const STARTS_ITEM = /^\s*(?:[•▪■◦‣●○◆➢➤✓·*–—\ue000-\uf8ff-]|\(?\d{1,3}[.):]|\[\d{1,3}\]|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,4}[.)])(?=\s|$)/;
function linesOf(layer) {
  const out = [];
  let line = null;
  const texts = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let n = texts.nextNode(); n; n = texts.nextNode()) {
    if (!/\S/.test(n.data)) {
      if (line) line.bits.push(n), line.tall.push(0), (line.text += n.data);
      continue;
    }
    const r = n.parentElement.getBoundingClientRect();
    const mid = (r.top + r.bottom) / 2;
    const slack = line ? 0.25 * Math.min(r.height, line.size) : 0; // (fractions, exponents)
    if (line && r.left < line.right + 2.5 * Math.max(r.height, line.size) && r.right > line.left - r.height && mid > line.top - slack && mid < line.bottom + slack) {
      line.bits.push(n);
      line.tall.push(r.height);
      line.text += n.data;
      Object.assign(line, { left: Math.min(line.left, r.left), right: Math.max(line.right, r.right), top: Math.min(line.top, r.top), bottom: Math.max(line.bottom, r.bottom) });
      if (n.data.length > line.longest) Object.assign(line, { longest: n.data.length, size: r.height, mid });
    } else {
      const first = (n.data.trimStart().match(/^\S+/) || [""])[0].length / n.data.length;
      out.push((line = { bits: [n], tall: [r.height], text: n.data, left: r.left, right: r.right, top: r.top, bottom: r.bottom, size: r.height, mid, longest: n.data.length, first: first * r.width }));
    }
  }
  return whole(out);
}
// A line that is only a formula: a line of its own, whatever stands above and below it.
// (words in it say it's a sentence; one set smaller than the letter before it is only an index: η Carnot)
const NOT_WORDS = /\b(?:where|with|when|else|then|even|otherwise|sinh|cosh|tanh|sign|const)\b/g;
function wordsIn(l) {
  let size = 0;
  return l.bits
    .map((n, i) => {
      if (l.tall[i] < 0.85 * size) return " ";
      if (/[\p{L}\p{N}]/u.test(n.data)) size = l.tall[i];
      return n.data;
    })
    .join("");
}
const MATH_LETTERS = /[\u{1D400}-\u{1D7FF}]/gu; // (Word writes its equations with these: 𝑣 = 𝑠/𝑡)
const formulaLine = (l) => (l.formula ??= mathy(l.text) && !/\p{L}{4,}/u.test(wordsIn(l).replace(MATH_LETTERS, " ").replace(NOT_WORDS, "")));
// A formula that starts with a fraction or a big sign comes in pieces above and below each other: one again.
const piece = (l) => l.text.trim().length <= 4 && !/=/.test(l.text);
function whole(all) {
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const run = [all[i]];
    const box = { ...all[i] };
    for (let l = all[i + 1]; l && (piece(l) || formulaLine(l)); l = all[i + run.length]) {
      const last = run[run.length - 1];
      const size = Math.max(box.size, l.size);
      const near = l.left < box.right + 1.2 * size && l.right > box.left - 1.2 * size && l.top < box.bottom + 0.9 * size && l.bottom > box.top - 0.9 * size;
      const [top, bottom] = [Math.min(box.top, l.top), Math.max(box.bottom, l.bottom)];
      if (!near || !(piece(last) || piece(l)) || !(piece(last) || formulaLine(last)) || bottom - top > 4 * size) break;
      run.push(l);
      Object.assign(box, { top, bottom, left: Math.min(box.left, l.left), right: Math.max(box.right, l.right), size });
    }
    const text = run.map((l) => l.text).join(" ");
    if (run.length > 1 && MATHY.test(text)) {
      const main = run.reduce((a, b) => (b.longest > a.longest ? b : a));
      out.push({ ...main, ...box, text, bits: run.flatMap((l) => l.bits), tall: run.flatMap((l) => l.tall), mid: main.mid, formula: true });
      i += run.length - 1;
    } else out.push(all[i]);
  }
  return out;
}
// Two cells of a table's row: short bits of text beside each other, one after the other.
const cell = (l) => l && l.text.trim().length <= 40 && !formulaLine(l) && !STARTS_ITEM.test(l.text);
const cells = (a, b) => cell(a) && cell(b) && Math.abs(a.mid - b.mid) < 0.3 * Math.min(a.size, b.size) && Math.abs(a.size - b.size) < 0.2 * a.size;
// Does line i run on into the next one?
function runsOn(all, i) {
  const [a, b] = [all[i], all[i + 1]];
  if (formulaLine(a) || formulaLine(b) || cells(all[i - 1], a) || cells(b, all[i + 2])) return false;
  const size = Math.max(a.size, b.size);
  const alike = (x) => Math.abs(x.size - a.size) <= 0.14 * size;
  const down = b.mid - a.mid;
  if (down < 0 && b.left > a.right - size) return alike(b) && /^\s*\p{Ll}/u.test(b.text) && !/[.!?:]["”’)\]]*\s*$/.test(a.text); // the foot of a column: the sentence goes on at the top of the next one
  if (!alike(b) || down < 0.5 * size || down > 1.9 * size) return false;
  if (Math.min(a.right, b.right) - Math.max(a.left, b.left) < 0.4 * Math.min(a.right - a.left, b.right - b.left)) return false; // (another column)
  if (STARTS_ITEM.test(b.text)) return false;
  if (/^\s*\p{Ll}/u.test(b.text) || /[,;-]\s*$/.test(a.text)) return true; // in the middle of a sentence
  const near = all.slice(Math.max(0, i - 8), i + 9).filter(alike);
  const centre = (l) => (l.left + l.right) / 2;
  if (Math.abs(centre(a) - centre(b)) < 0.6 * size && Math.abs(a.left - b.left) > 0.9 * size) {
    // centred, like a title on two lines
    const widest = Math.max(...near.filter((l) => Math.abs(centre(l) - centre(a)) < 0.6 * size).map((l) => l.right - l.left));
    return a.right - a.left + b.first + 0.3 * size > widest;
  }
  if (b.left > a.left + 0.9 * size && !STARTS_ITEM.test(a.text)) return false; // set in: a new paragraph
  // it stopped early, though the next word would still have fitted: that was meant as an end
  const edge = Math.max(...near.filter((l) => Math.abs(l.left - a.left) < 2.5 * size).map((l) => l.right));
  return a.right + b.first + 0.3 * size > edge;
}
// The paragraph a word is in, as page.js reads one on a website: [{ n: its text node (null: a space
// between two lines), s: its characters, at: where they start }]
let pressed = null; // (the words you last double-clicked)
function paragraph(node) {
  pressed = node;
  const layer = node.parentElement && node.parentElement.closest(".textLayer");
  const all = layer ? linesOf(layer) : [];
  let from = all.findIndex((l) => l.bits.includes(node));
  if (from < 0) return [];
  let to = from;
  while (from > 0 && cells(all[from - 1], all[from])) from--; // (a table: the whole row)
  while (cells(all[to], all[to + 1])) to++;
  if (from === to) {
    while (from > 0 && runsOn(all, from - 1)) from--;
    while (to < all.length - 1 && runsOn(all, to)) to++;
  }
  const bits = [];
  let at = 0;
  const put = (n, s) => (bits.push({ n, s, at }), (at += s.length));
  for (const l of all.slice(from, to + 1)) {
    // (the bullet it starts with isn't part of it)
    for (const n of l.bits) put(n, (bits.some((b) => /\S/.test(b.s)) ? n.data : n.data.replace(BULLET, "$1 ")).replace(/\s/g, " "));
    if (!/\s$/.test(bits[bits.length - 1].s)) put(null, " ");
  }
  return bits;
}
// The lines a note is about, one box each (a formula's letters, exponents and fractions together), kept
// as parts of their page, so they hold at any zoom. row: the whole line, a sentence can end halfway along it.
const boxes = new WeakMap(); // range -> [{ s, left, top, right, bottom, row, formula }]
function linesIn(range) {
  if (boxes.has(range)) return boxes.get(range);
  const out = [];
  for (let n = pageOf(range.startContainer); n <= pageOf(range.endContainer); n++) {
    const s = slots[n - 1];
    if (!s || !s.layer) continue;
    const page = s.div.getBoundingClientRect();
    for (const l of linesOf(s.layer)) {
      const inked = l.bits.filter((b) => range.intersectsNode(b)).map((b) => {
        let from = b === range.startContainer ? range.startOffset : 0;
        let to = b === range.endContainer ? range.endOffset : b.data.length;
        while (from < to && /\s/.test(b.data[from])) from++;
        while (from < to && /\s/.test(b.data[to - 1])) to--;
        if (from >= to) return null;
        const r = document.createRange();
        r.setStart(b, from);
        r.setEnd(b, to);
        return r.getBoundingClientRect();
      }).filter((r) => r && r.width > 0);
      if (!inked.length) continue;
      const formula = formulaLine(l);
      const tall = Math.max(...inked.map((r) => r.height));
      const main = formula ? inked : inked.filter((r) => r.height > 0.85 * tall); // (an exponent doesn't make the line taller)
      const x = (v) => (v - page.left) / page.width;
      const y = (v) => (v - page.top) / page.height;
      const box = { s, formula, left: x(Math.min(...inked.map((r) => r.left))), right: x(Math.max(...inked.map((r) => r.right))), top: y(Math.min(...main.map((r) => r.top))), bottom: y(Math.max(...main.map((r) => r.bottom))), row: [x(l.left), x(l.right)] };
      const last = out[out.length - 1];
      const same = last && last.s === s && Math.abs(last.top + last.bottom - box.top - box.bottom) < 0.5 * (box.bottom - box.top);
      if (!same) out.push(box);
      else {
        // (the next cell of a table's row)
        for (const [k, f] of [["left", Math.min], ["top", Math.min], ["right", Math.max], ["bottom", Math.max]]) last[k] = f(last[k], box[k]);
        last.row = [Math.min(last.row[0], box.row[0]), Math.max(last.row[1], box.row[1])];
      }
    }
  }
  if (out.length) boxes.set(range, out);
  return out;
}
const onScreen = (l) => {
  const p = l.s.div.getBoundingClientRect();
  const [left, right, top, bottom] = [p.left + l.left * p.width, p.left + l.right * p.width, p.top + l.top * p.height, p.top + l.bottom * p.height];
  return { left, right, top, bottom, width: right - left, height: bottom - top };
};
// A sentence that goes on in the next column has a part in each: its note goes beside the one you double-clicked.
const parts = new WeakMap(); // range -> the lines of that part
function part(range) {
  if (parts.has(range)) return parts.get(range);
  const all = [];
  for (const l of linesIn(range)) {
    const last = (all[all.length - 1] || []).at(-1);
    if (last && last.s === l.s && l.top >= last.top) all[all.length - 1].push(l);
    else all.push([l]);
  }
  const r = all.length > 1 && pressed && pressed.isConnected && range.intersectsNode(pressed) && pressed.parentElement.getBoundingClientRect();
  const got = (r && all.find((p) => p.map(onScreen).some((q) => q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top))) || all[0] || [];
  if (got.length) parts.set(range, got);
  return got;
}
const rects = (range) => part(range).map(onScreen);
// the page a line is on (its note goes beside that), and where the line starts and ends
function column(range) {
  const [l] = part(range);
  const p = l.s.div.getBoundingClientRect();
  return { left: p.left, right: p.right, from: p.left + l.row[0] * p.width, to: p.left + l.row[1] * p.width };
}
// The chats' soft tint behind the lines you asked about, a little stronger for the note you're on.
const bands = new Map(); // range -> its bands
function tint(marks, strong) {
  for (const [range, els] of bands) if (!marks.has(range)) els.forEach((el) => el.remove()), bands.delete(range);
  for (const range of marks) {
    if (!bands.has(range)) {
      const els = linesIn(range).map((l) => {
        const el = document.createElement("div");
        el.className = "band";
        el.style.cssText = `left:${100 * l.left}%;top:${100 * l.top}%;width:${100 * (l.right - l.left)}%;height:${100 * (l.bottom - l.top)}%`;
        l.s.div.append(el);
        return el;
      });
      if (els.length) bands.set(range, els);
    }
    for (const el of bands.get(range) || []) el.classList.toggle("on", strong.has(range));
  }
}
// A formula as it looks on the page, for the question box (as text it comes out jumbled).
function look(range) {
  const ls = linesIn(range);
  if (!ls.length || !ls.every((l) => l.formula && l.s === ls[0].s)) return null;
  const { canvas } = ls[0].s;
  if (!canvas) return null;
  const at = (k, f) => f(...ls.map((l) => l[k]));
  const pad = (3 * canvas.width) / ls[0].s.w; // (3 points)
  const [x, y] = [Math.max(0, at("left", Math.min) * canvas.width - pad), Math.max(0, at("top", Math.min) * canvas.height - pad)];
  const c = document.createElement("canvas");
  c.width = Math.min(canvas.width, at("right", Math.max) * canvas.width + pad) - x;
  c.height = Math.min(canvas.height, at("bottom", Math.max) * canvas.height + pad) - y;
  c.getContext("2d").drawImage(canvas, -x, -y);
  return { src: c.toDataURL("image/png"), width: (c.width / canvas.width) * ls[0].s.w };
}
// Typesetting for formulas in answers, loaded once there is one.
const load = (src) => new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src, onload: ok, onerror: no })));
const math = () => load("../vendor/katex/katex.min.js").then(() => load("../vendor/katex/contrib/mhchem.min.js"));
// What stands at a line's height on its page (a second column, say): the thin line to its note goes behind it.
function beside(range, y) {
  const el = range.startContainer.parentElement;
  const layer = el && el.closest(".textLayer");
  return layer ? [...layer.querySelectorAll("span")].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.top <= y && r.bottom >= y) : [];
}

// ---------- Margin's notes on the PDF (page.js) ----------
// page.js runs here as on any website, told what this PDF is: notes are kept under the PDF's
// address (only the ones you Keep), and the AI reads the PDF's text, not this page's.
let textReady = false;
const fullText = () =>
  slots
    .map((s) => (s.text ? `[Page ${s.n}]\n${s.text}` : ""))
    .filter(Boolean)
    .join("\n\n");
const pageOf = (node) => {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  const p = el && el.closest(".page");
  return p ? +p.dataset.page : 0;
};
// A line of maths copies badly as text: a picture of that part of the page goes along too.
const MATHY = /[=<>≤≥≈≠∫∑∏√∂∇∆∞±×÷→⇒⇔∈∉⊂⊆∪∩∀∃]|[α-ωΑ-Ω]|\uD835|\^|_\{|\b[a-zA-Z]\s*\/\s*[a-zA-Z]\b|\b(lim|sin|cos|tan|log|ln|exp|det)\b/;
const mathy = (q) => {
  q = String(q || "");
  if (q.length > 400) return false;
  if (MATHY.test(q)) return true;
  const t = q.split(/\s+/).filter(Boolean);
  return t.length >= 3 && t.filter((w) => w.length <= 2).length / t.length > 0.55;
};
async function snap(range) {
  try {
    const n = pageOf(range.startContainer);
    const s = slots[n - 1];
    if (!s) return null;
    const page = s.page || (s.page = await doc.getPage(s.n));
    const pr = s.div.getBoundingClientRect();
    const rs = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0 && r.bottom > pr.top && r.top < pr.bottom);
    if (!rs.length) return null;
    const lh = Math.max(...rs.map((r) => r.height));
    // the lines you picked, with room above and below for fractions and exponents
    const box = {
      left: Math.max(0, Math.min(...rs.map((r) => r.left)) - pr.left - 16),
      top: Math.max(0, Math.min(...rs.map((r) => r.top)) - pr.top - lh * 1.2),
      right: Math.min(pr.width, Math.max(...rs.map((r) => r.right)) - pr.left + 16),
      bottom: Math.min(pr.height, Math.max(...rs.map((r) => r.bottom)) - pr.top + lh * 1.2),
    };
    // drawn afresh, sharp (200%), whatever the zoom on screen
    const k = (2 * PT) / scale;
    const w = Math.round((box.right - box.left) * k);
    const h = Math.round((box.bottom - box.top) * k);
    if (w < 8 || h < 8) return null;
    const shrink = Math.min(1, 1568 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * shrink);
    c.height = Math.round(h * shrink);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    const vp = page.getViewport({ scale: 2 * PT * shrink });
    await page.render({ canvas: c, canvasContext: g, viewport: vp, transform: [1, 0, 0, 1, -box.left * k * shrink, -box.top * k * shrink], background: "#fff" }).promise;
    return { data: c.toDataURL("image/png"), type: "image/png", name: `${tidy(name).replace(/[^\w .-]+/g, "").slice(0, 40) || "pdf"} page ${n}.png` };
  } catch {
    return null;
  }
}
const tell = (what, words) => dispatchEvent(new CustomEvent("margin-pdf", { detail: { what, words } }));
function startMargin() {
  if (window.__marginPdf) return tell("switch"); // another PDF dropped on this one
  window.__marginPdf = {
    get url() {
      return ident;
    },
    get title() {
      return name;
    },
    get pages() {
      return slots.length;
    },
    get from() {
      return from;
    },
    get site() {
      return from ? new URL(from).hostname.replace(/^www\./, "") : "";
    },
    get textReady() {
      return textReady;
    },
    ask: params.get("ask") || "", // (right-click → Ask Margin on a line in the browser's viewer)
    summary: !!params.get("summary"), // (right-click → Summarise there)
    bar: $("bar"), // (lies over the pages, and over their notes)
    text: fullText,
    pageText: (n) => (slots[n - 1] && slots[n - 1].text) || "",
    pageEl: (n) => (slots[n - 1] && slots[n - 1].div) || null,
    noted: () => hintOff(), // (a note opened: the first-time line isn't needed any more)
    pageOf,
    paragraph,
    rects,
    column,
    beside,
    tint,
    look,
    math,
    mathy,
    snap,
  };
  // (one after the other, as on a website)
  for (const src of ["md.js", "layer.js", "place.js", "page.js"]) document.body.append(Object.assign(document.createElement("script"), { src, async: false }));
}

// ---------- a quiet first-time line in the room for notes ----------
// What to do here, until you've asked once. On a scan it says why there's nothing to highlight.
let hintOn = false;
let hintGone = false; // (a note is open there)
chrome.storage.local.get("pdfAsked").then((r) => ((hintOn = !r.pdfAsked), place()), () => {});
function hint(right, vw) {
  const h = $("hint");
  h.classList.toggle("scan", scan);
  h.style.left = `${Math.round(right + 28 - scrollX)}px`;
  h.style.width = `${Math.round(Math.min(300, vw - right - 28 - 12))}px`;
  h.classList.toggle("on", !!doc && roomForNotes && (scan || (hintOn && !hintGone)));
}
function hintOff() {
  if (hintGone) return;
  hintGone = true;
  if (doc) place();
}

// ---------- start ----------
if (fileUrl) openUrl(fileUrl);
else {
  $("empty").hidden = false;
  document.title = "Open a PDF · Margin";
  // from Your notes, for a PDF from your computer: Margin keeps your notes, not a copy of the file
  const again = tidy(params.get("name") || "");
  if (again) {
    $("empty").querySelector("h1").textContent = `Open “${again}” again`;
    $("empty").querySelector("p").textContent = "Your notes on it are waiting. (Margin keeps notes, not files.)";
  }
}
