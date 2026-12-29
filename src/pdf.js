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
// around it, the PDF's name, and a picture of that part of the page (a line of maths, or the
// graph, table or picture you asked about). The PDF itself is fetched from where it is, by your
// browser, with your login: it isn't uploaded.

// First of all, while the rest still loads: two fingers on the touchpad, or Ctrl and the wheel, zoom the
// PDF. Left to the browser, they magnify this whole page like a photo, its bar and Margin's notes too, and
// not even a reload undoes that. (Over a note as well: so it's heard here, before anything else gets it.)
let wheelZooms = null; // what to do with them, once there's a PDF…
let wheelScrolls = null; // …and with a wheel that only scrolls
const magnified = () => (window.visualViewport ? visualViewport.scale : 1);
addEventListener(
  "wheel",
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return void (wheelScrolls && wheelScrolls());
    if (magnified() > 1.01 && e.deltaY > 0) return; // (it is magnified, from a version that let it: this is the way out)
    e.preventDefault();
    if (wheelZooms) wheelZooms(e);
  },
  { capture: true, passive: false }
);

import { figuresOn } from "./figures.js"; // finds the pictures, graphs and tables on a page
import { glance, titlesOf, isSlides, lecture, partOf, spell } from "./pdf-text.js"; // what the AI gets to read
const VENDOR = chrome.runtime.getURL("vendor/pdfjs/");
const pdfjs = await import("../vendor/pdfjs/pdf.min.mjs").catch(() => null); // (null: a browser too old for it)
if (pdfjs) pdfjs.GlobalWorkerOptions.workerSrc = `${VENDOR}pdf.worker.min.mjs`;
// what PDF.js may need: decoders for pictures in scans, maps for Chinese, Japanese and Korean
// text, and the Symbol font (Greek letters in older PDFs). Nothing in a PDF ever runs as code.
const OPTIONS = { wasmUrl: `${VENDOR}wasm/`, cMapUrl: `${VENDOR}cmaps/`, cMapPacked: true, standardFontDataUrl: `${VENDOR}standard_fonts/`, isEvalSupported: false, enableXfa: false };

const $ = (id) => document.getElementById(id);
const mac = /Mac|iP(hone|ad)/.test(navigator.platform || "");
const PT = 96 / 72; // CSS pixels per PDF point, at 100%
const SIDE = 360; // the page is in the middle, with this much beside it: a note (320 wide) and its gaps…
const SIDE_MIN = 238; // …and in a smaller window: a note as narrow as page.js makes them (208)
const SIDE_GOOD = 300; // …and this much when the page moves aside for one, if there is
const GOOD_WIDTH = 820; // a page is this wide before notes get wider
const SMALL_WIDTH = 760; // narrower than this, it isn't made smaller to have room on both sides: it moves aside for a note
const MIN_BESIDE = 460; // narrower than this it's hard to read: then the page fills the window, and notes go just under their line
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]; // the steps of + and −
const [ZOOM_MIN, ZOOM_MAX] = [ZOOMS[0] * PT, ZOOMS.at(-1) * PT];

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
let slots = []; // one per page: { n, div, w, h (points), page, canvas, k, part, small, text, layer, figs }
let scale = PT; // CSS pixels per PDF point, as the pages are laid out (while you zoom they're stretched from there: view)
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
  return t.length > 2 && t.length < 140 && !/^(untitled|about:blank|microsoft (word|powerpoint|excel)\b|powerpoint presentation|presentation\d*|slide ?\d|document\d*|title|unknown|none|\d+)$/i.test(t) && !/\.(docx?|pptx?|tex|dvi|indd|pages|key)$/i.test(t) ? t : "";
};
// a name that says nothing about what's in it
const PLAIN = /^(the|and|for|file|files|download|downloads|view|viewer|attachment|document|doc|pdf|slides?|lectures?|lec|week|wk|chapter|part|handout|final|new|copy|version|ver|export|print|content|index|php|aspx?|html?|scan|untitled)$/i;
const dull = (n) => /^[\da-f-]{16,}$/i.test(n) || !(n.match(/\p{L}{3,}/gu) || []).some((w) => !PLAIN.test(w));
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
  // (a site that says no very fast: pdf.js drops a second copy of the error we catch and show here)
  const copy = (e) => e.reason && e.reason.name === "ResponseException" && e.preventDefault();
  addEventListener("unhandledrejection", copy);
  let got;
  try {
    got = await task.promise.finally(() => removeEventListener("unhandledrejection", copy));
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
  if (view) settle();
  stopDrawing();
  for (const s of slots) forget(s, true), s.div.remove();
  slots = [];
  sheet = null;
  textReady = false;
  contents = [];
  book = null;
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
    const s = { n, div, w: vp.width, h: vp.height, page: n === 1 ? first : null, canvas: null, k: 0, part: null, small: null, tries: 0, text: "", layer: null };
    size(s);
    slots.push(s);
  }
  pages.append(...slots.map((s) => s.div));
  fitting = true;
  lay(fitScale());
  // where it opens: where you were (after a reload, or Back), the page in the PDF's address (#page=5), or its start
  const [, asked] = (url.split("#")[1] || "").match(/(?:^|&)page=(\d+)/i) || [];
  const back = url && history.state && history.state.pdf === url.split("#")[0] ? history.state : null;
  if (back) goTo(back.page, back.down);
  else if (asked > 1) goTo(+asked);
  else scrollTo(0, 0);
  const here = slots[currentPage() - 1];
  await draw({ s: here, k: Math.min(dots(), mostDots(here)) });
  await words(here);
  progress(1);
  window.__marginPdfShown = performance.now(); // (for the tests: when the first page could be read)
  watch();
  // the name: the PDF's own title if it has a real one, else the file's name
  doc.getMetadata().then(({ info, contentDispositionFilename }) => setName(goodTitle(info && info.Title) || contentDispositionFilename || name), () => {});
  if (id !== loadId) return;
  startMargin();
  // then, quietly: every page's own size and words (to select, to find with Ctrl+F, and what Margin reads),
  // the ones around you first
  const at = currentPage();
  let read = 0;
  for (const s of [...slots].sort((a, b) => Math.abs(a.n - at) - Math.abs(b.n - at))) {
    if (id !== loadId) return;
    try {
      s.page = await doc.getPage(s.n);
      const v = s.page.getViewport({ scale: 1 });
      if (Math.abs(v.width - s.w) > 0.5 || Math.abs(v.height - s.h) > 0.5) Object.assign(s, { w: v.width, h: v.height }), size(s);
      await words(s);
    } catch {}
    if (++read % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  if (id !== loadId) return;
  textReady = true;
  book = null;
  // ("download.pdf", "8412.pdf": then what's on its first page is the better name.
  // Not for a file on your computer: that's how you find it again)
  if (!/^file:/.test(ident) && dull(name)) setName(goodTitle(bookNow().titles[0]) || name);
  contentsOf(got).then((list) => id === loadId && ((contents = list), (book = null)), () => {});
  // a scan: pictures of pages, with no words to highlight
  scan = slots.reduce((sum, s) => sum + s.text.length, 0) < 8 * slots.length;
  place();
  tell("text");
  drawNear();
}
let scan = false;
// A page's size follows the zoom by itself (one CSS variable), as does its text layer, in whole dots of
// your screen: that's what keeps a drawing sharp. (Half a dot more, and every letter would be smeared.)
function size(s) {
  s.div.style.width = `round(down, var(--total-scale-factor) * ${s.w}px, var(--dot))`;
  s.div.style.height = `round(down, var(--total-scale-factor) * ${s.h}px, var(--dot))`;
  sheet = null;
}

// ---------- drawing ----------
// What you see is drawn dot for dot: at your zoom, for your screen. While you zoom, the last drawing is
// stretched; the moment you stop, it's drawn anew. A page that gets very big (zoomed in far) has a lighter
// drawing, and over it a sharp one of the part you see. And every page has a small picture, made when
// there's nothing else to do, so you never scroll or zoom out to empty paper.
const SHARP = 9e6; // dots in the drawing of a whole page, at most…
const LIGHT = 2.5e6; // …of one that's bigger, about…
const PART = 10e6; // …and of its part that you see, at most
const SMALL = 6e4; // …of the small picture
const KEPT = 48e6; // …of all drawings together (some 200 MB). The pages farthest from you go first
const dots = () => scale * (devicePixelRatio || 1) * Math.min(3, magnified()); // dots of your screen per PDF point
const mostDots = (s) => Math.sqrt(SHARP / (s.w * s.h));
const alike = (a, b) => Math.abs(a - b) < 1e-4 * b;
const areaOf = (c) => (c ? c.width * c.height : 0);
// What to draw next, what you're looking at first: { s: the page, k: dots per point, box: the part of it (null: all of it) }
function todo() {
  const k = dots();
  const jobs = [];
  for (const s of nearSet) {
    if (s.tries > 2) continue; // (one that can't be drawn)
    const r = s.div.getBoundingClientRect();
    const off = Math.max(r.top - innerHeight, 48 - r.bottom, 0); // how far off the screen it is
    const from = Math.abs((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight) - innerHeight) / 2);
    const big = k > mostDots(s);
    const all = big ? Math.sqrt(LIGHT / (s.w * s.h)) : k;
    if (big ? s.k < 0.9 * all : !alike(s.k, k)) jobs.push({ s, k: all, box: null, after: (off ? 2e6 : big && s.canvas ? 1e6 : 0) + off + from });
    const box = big && !off && partToDraw(s, r, k);
    if (box) jobs.push({ s, k, box, after: (s.canvas ? 0 : 1e6) + from });
  }
  return jobs.sort((a, b) => a.after - b.after)[0] || null;
}
// The part of a big page that's on screen, and some more around it (null: it has been drawn)
function partToDraw(s, r, k) {
  const q = k / scale; // dots per CSS pixel
  const [W, H] = [Math.round(r.width * q), Math.round(r.height * q)];
  const [vw, vh] = [innerWidth, innerHeight];
  const seen = (more) => [Math.max(0, Math.floor((-r.left - more * vw) * q)), Math.max(0, Math.floor((-r.top - more * vh) * q)), Math.min(W, Math.ceil((vw * (1 + more) - r.left) * q)), Math.min(H, Math.ceil((vh * (1 + more) - r.top) * q))];
  const need = seen(0.04);
  const had = s.part;
  if (had && alike(had.k, k) && had.box[0] <= need[0] && had.box[1] <= need[1] && had.box[2] >= need[2] && had.box[3] >= need[3]) return null;
  return seen(Math.max(0.08, Math.min(0.3, (Math.sqrt(PART / (vw * vh * q * q)) - 1) / 2)));
}
let busy = null; // the drawing under way
let idle = 0;
// One at a time: several at once would make scrolling stutter.
function drawNear() {
  if (!doc || view) return;
  if (busy) {
    // (one you've already flown past isn't finished, nor a small picture when there's something to see)
    if (busy.task && (busy.small ? todo() : !near(busy.s))) busy.task.cancel();
    return;
  }
  const job = todo();
  if (job) return void start(job);
  if (textReady && !idle && slots.some(bare))
    idle = spareTime(() => {
      idle = 0;
      if (!doc || view || busy) return;
      const here = currentPage();
      const [s] = todo() ? [] : slots.filter(bare).sort((a, b) => Math.abs(a.n - here) - Math.abs(b.n - here));
      if (s) start({ s, k: Math.sqrt(SMALL / (s.w * s.h)), box: null, small: true });
      else drawNear();
    });
}
const bare = (s) => !s.small && !s.tries && Math.abs(s.n - (+$("pageIn").value || 1)) < 60;
const spareTime = window.requestIdleCallback || ((go) => setTimeout(go, 30));
function start(job) {
  busy = job;
  draw(job).finally(() => {
    if (busy === job) busy = null;
    drawNear();
  });
}
function stopDrawing() {
  if (busy && busy.task) busy.task.cancel();
}
async function draw(job) {
  const { s, k, box, small } = job;
  const mine = doc;
  let canvas = null;
  try {
    const page = s.page || (s.page = await doc.getPage(s.n));
    if (view || doc !== mine) return;
    const r = s.div.getBoundingClientRect();
    const [x, y, right, bottom] = box || [0, 0, Math.round((r.width * k) / scale), Math.round((r.height * k) / scale)];
    canvas = blank(Math.max(1, right - x), Math.max(1, bottom - y));
    job.task = page.render({ canvas, canvasContext: canvas.getContext("2d", { alpha: false }), viewport: page.getViewport({ scale: k }), transform: x || y ? [1, 0, 0, 1, -x, -y] : undefined });
    if (small) job.task.onContinue = (go) => spareTime(go);
    await job.task.promise;
    if (doc !== mine) return void drop(canvas);
    if (box) {
      const [w, h] = [(r.width * k) / scale, (r.height * k) / scale];
      canvas.style.cssText = `inset:auto;left:${(100 * x) / w}%;top:${(100 * y) / h}%;width:${(100 * canvas.width) / w}%;height:${(100 * canvas.height) / h}%`;
      if (s.part) drop(s.part.canvas);
      s.part = { canvas, k, box };
    } else if (small) s.small = canvas;
    else {
      if (s.canvas) drop(s.canvas);
      Object.assign(s, { canvas, k });
      if (s.part && k <= mostDots(s) && alike(k, dots())) drop(s.part.canvas), (s.part = null); // (all of it is sharp now)
    }
    // (over the small picture the page, over that its sharp part)
    const shown = [s.small, s.canvas, s.part && s.part.canvas].filter(Boolean);
    if (shown.some((c, i) => s.div.children[i] !== c)) s.div.prepend(...shown);
    s.tries = 0;
    if (!small) lookFor(s, (job.task._internalRenderTask || {}).operatorList);
    if (small && !near(s)) page.cleanup();
    makeRoom();
  } catch (e) {
    if (canvas) drop(canvas);
    if (e && e.name === "RenderingCancelledException") return;
    s.tries++; // (tried again a little later: it may have been short of memory)
    if (s.tries < 3) setTimeout(drawNear, 400 * s.tries);
  }
}
// The drawings of pages far away go when there are too many (a 300-page PDF stays light)
function makeRoom() {
  let sum = slots.reduce((n, s) => n + areaOf(s.canvas) + areaOf(s.part && s.part.canvas) + areaOf(s.small), 0);
  if (sum <= KEPT) return;
  const here = currentPage();
  for (const s of slots.filter((s) => s.canvas && !near(s)).sort((a, b) => Math.abs(b.n - here) - Math.abs(a.n - here))) {
    sum -= areaOf(s.canvas);
    forget(s);
    if (sum <= KEPT) return;
  }
}
function forget(s, all) {
  if (s.part) drop(s.part.canvas);
  if (s.canvas) drop(s.canvas);
  Object.assign(s, { part: null, canvas: null, k: 0 });
  if (all && s.small) drop(s.small), (s.small = null);
  if (s.page && !all) s.page.cleanup(); // (its pictures, and how it's drawn)
}
// The big picture of a page far away is used again for the next one: making and throwing them away
// costs the browser a pause each time.
const spare = [];
function blank(w, h) {
  const i = spare.findIndex((c) => c.width === w && c.height === h);
  const c = i < 0 ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : spare.splice(i, 1)[0];
  if (i >= 0) c.getContext("2d", { alpha: false }).reset();
  c.style.cssText = "";
  c.setAttribute("aria-hidden", "true");
  return c;
}
function drop(c) {
  c.remove();
  if (areaOf(c) < 4 * SMALL) return void (c.width = 0);
  spare.push(c);
  if (spare.length > 2) spare.shift().width = 0; // (frees its memory now)
}

const fonts = { text: new Set(), old: new Set() }; // (the file's own, see spell)
// The page's words, invisible, over the drawing: what you select, and what Margin reads.
function words(s) {
  if (!doc) return Promise.resolve();
  return s.wording || (s.wording = makeWords(s).catch(() => (s.wording = null)));
}
async function makeWords(s) {
  const page = s.page || (s.page = await doc.getPage(s.n));
  const content = await page.getTextContent();
  spell(content.items, fonts);
  if (near(s) || s.looking) s.items = content.items; // (lookFor needs them in a moment)
  s.text = content.items
    .map((i) => (i.str || "") + (i.hasEOL ? "\n" : ""))
    .join("")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
  const viewport = page.getViewport({ scale: 1 });
  s.seen = glance(content.items, viewport);
  const layer = document.createElement("div");
  layer.className = "textLayer";
  await new pdfjs.TextLayer({ textContentSource: content, container: layer, viewport }).render();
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
// where a link goes: [its page, the rest of what it says]
async function leadsTo(dest) {
  const d = typeof dest === "string" ? await doc.getDestination(dest) : dest;
  return Array.isArray(d) ? [Number.isInteger(d[0]) ? d[0] + 1 : (await doc.getPageIndex(d[0])) + 1, d] : [0];
}
async function follow(dest) {
  const [n, d] = await leadsTo(dest);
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

// pages are drawn as they come near
let io = null;
const nearSet = new Set();
const near = (s) => nearSet.has(s);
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
          if (!view) words(s); // (while you zoom, only what has to be done is)
        } else {
          nearSet.delete(s);
          if (s.part) drop(s.part.canvas), (s.part = null);
        }
      }
      drawNear();
    },
    { rootMargin: "100% 0px" }
  );
  for (const s of slots) io.observe(s.div);
}

// ---------- its pictures, graphs and tables ----------
// Once a page is drawn, figures.js looks at how: what's a graph, a table, a picture? Each gets a box over
// it, kept as parts of its page, so it holds at any zoom. You only see it as a soft frame, while you point
// at it or it has a note. (page.js has the small "Ask" in its corner.)
async function lookFor(s, ops) {
  if (s.figs || s.looking) return;
  s.looking = true;
  const mine = doc;
  let found = [];
  try {
    await words(s);
    // (a little at a time: a map can have a hundred thousand lines)
    let since = performance.now();
    const breathe = async () => {
      if (performance.now() - since < 8) return;
      await new Promise((r) => spareTime(r, { timeout: 500 }));
      since = performance.now();
    };
    const items = s.items || spell((await s.page.getTextContent()).items, fonts);
    found = await figuresOn(ops || (await s.page.getOperatorList()), pdfjs.OPS, s.page.getViewport({ scale: 1 }), items, breathe);
  } catch {}
  s.looking = false;
  s.items = null;
  if (doc !== mine) return;
  s.figs = found.map((f) => figure(s, [f.l, f.t, f.r, f.b], f));
  tell("figures");
}
// The box of one, { s, left, top, right, bottom, kind, caption, words } in its .fig (one that has a note
// from before is there already)
function figure(s, box, { kind, caption = "", words = "" } = {}) {
  if (!s.over) s.div.append((s.over = Object.assign(document.createElement("div"), { className: "figs" })));
  const [left, top, right, bottom] = box;
  let el = [...s.over.children].find((x) => box.every((v, i) => Math.abs(v - [x.fig.left, x.fig.top, x.fig.right, x.fig.bottom][i]) < 0.012));
  if (!el) {
    el = Object.assign(document.createElement("div"), { className: "fig", fig: { s, left, top, right, bottom, kind: "picture", caption: "", words: "" } });
    el.style.cssText = `left:${100 * left}%;top:${100 * top}%;width:${100 * (right - left)}%;height:${100 * (bottom - top)}%`;
    s.over.append(el);
  }
  if (kind) Object.assign(el.fig, { kind, caption, words });
  return el;
}
const figOf = (range) => (range.startContainer.className === "figs" && range.startContainer.childNodes[range.startOffset]) || null;
const sizeOf = ({ left, top, right, bottom }) => (right - left) * (bottom - top);
// The page at a spot of the window, and where on it, as parts of it
function spotOf(x, y) {
  for (const s of nearSet) {
    const r = s.div.getBoundingClientRect();
    if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return { s, x: (x - r.left) / r.width, y: (y - r.top) / r.height, tall: r.height };
  }
  return null;
}
// What you point at: the picture, graph or table there (null: none)
function figureAt(x, y) {
  const p = spotOf(x, y);
  const on = ((p && p.s.figs) || []).filter(({ fig: f }) => p.x >= f.left && p.x <= f.right && p.y >= f.top && p.y <= f.bottom);
  return on.sort((a, b) => sizeOf(a.fig) - sizeOf(b.fig))[0] || null;
}
// The whole page, for a spot with nothing on it (null: that's just beside some words)
function sheetAt(x, y) {
  const p = spotOf(x, y);
  if (!p || !p.s.layer) return null;
  const [dx, dy] = [14 / (p.s.w * scale), 9 / p.tall];
  if (bitsOf(p.s.layer).some(([left, right, top, bottom]) => p.x > left - dx && p.x < right + dx && p.y > top - dy && p.y < bottom + dy)) return null;
  return figure(p.s, [0, 0, 1, 1], { kind: "page", words: p.s.text });
}
// …and just beside some words: the nearest spot on them
function nearWords(x, y) {
  const p = spotOf(x, y);
  if (!p || !p.s.layer) return null;
  const r = p.s.div.getBoundingClientRect();
  let best = null;
  for (const [left, right, top, bottom] of bitsOf(p.s.layer)) {
    const [a, b, c, d] = [r.left + left * r.width, r.left + right * r.width, r.top + top * r.height, r.top + bottom * r.height];
    const far = Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - y, 0, y - d));
    if (!best || far < best.far) best = { far, x: Math.max(a + 2, Math.min(x, b - 2)), y: (c + d) / 2 };
  }
  return best;
}
// Is there room for a button there: no words, and no other figure than el? (a box in the window)
function roomAt(x1, y1, x2, y2, el) {
  const { s } = el.fig;
  const r = s.div.getBoundingClientRect();
  const [l, t, right, b] = [(x1 - r.left) / r.width, (y1 - r.top) / r.height, (x2 - r.left) / r.width, (y2 - r.top) / r.height];
  const there = [...bitsOf(s.layer), ...(s.figs || []).filter((x) => x !== el).map(({ fig: f }) => [f.left, f.right, f.top, f.bottom])];
  return !there.some(([a, c, d, e]) => a < right && c > l && d < b && e > t);
}
// One a note is about (it keeps its page and its box)
const figureOf = ({ page, box }) => (slots[page - 1] && box ? figure(slots[page - 1], box) : null);
// …drawn afresh, sharp, for the AI to look at. On a slide the whole slide goes along under it, with a frame
// around the one you mean: an arrow often comes from somewhere else on the slide. → { all, one: just the figure }
const LONGEST = 1568;
const shotOf = ({ fig: f }) => (f.s.w <= f.s.h ? "alone" : sizeOf(f) > 0.5 ? "slide" : "both"); // (a page in a book, a paper: alone)
const drawFigure = (el) => drawOn(el.fig, shotOf(el));
async function drawOn({ s, left, top, right, bottom }, how) {
  const page = s.page || (s.page = await doc.getPage(s.n));
  const [x, y, w, h] = [left * s.w, top * s.h, (right - left) * s.w, (bottom - top) * s.h];
  const gap = 28;
  // (a line on a page of a book: sharp on top, and the page gets all the room that's left)
  let one = how === "both" && s.h > s.w ? await drawPart(page, Math.min(3, 1200 / w, 420 / h), x, y, w, h) : null;
  const k = one ? (LONGEST - gap - one.height) / s.h : how === "both" ? Math.min(1400 / s.w, 840 / s.h) : LONGEST / Math.max(s.w, s.h);
  const slide = how === "alone" ? null : await drawPart(page, k, 0, 0, s.w, s.h);
  one = one || (await drawPart(page, how === "both" ? Math.min(4, LONGEST / w, (LONGEST - gap - slide.height) / h) : Math.min(4, LONGEST / Math.max(w, h)), x, y, w, h));
  if (!slide) return { all: one, one };
  if ((right - left) * (bottom - top) < 0.98) {
    const g = slide.getContext("2d");
    Object.assign(g, { strokeStyle: "#00b140", lineWidth: 5 });
    g.strokeRect(x * k - 4, y * k - 4, w * k + 8, h * k + 8);
  }
  if (how === "slide") return { all: slide, one };
  const all = document.createElement("canvas");
  all.width = Math.max(one.width, slide.width);
  all.height = one.height + gap + slide.height;
  const g = all.getContext("2d");
  g.fillStyle = "#8c8c8c";
  g.fillRect(0, 0, all.width, all.height);
  g.drawImage(one, (all.width - one.width) >> 1, 0);
  g.drawImage(slide, (all.width - slide.width) >> 1, one.height + gap);
  return { all, one };
}
// (k: dots per point; x, y, w, h: which part, in points)
async function drawPart(page, k, x, y, w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: g, viewport: page.getViewport({ scale: k }), transform: [1, 0, 0, 1, -x * k, -y * k], background: "#fff" }).promise;
  return c;
}
// …and as it's on your screen now, at once (null: it isn't drawn)
const seenFigure = ({ fig: f }) => cut(f.s, [f.left, f.top, f.right, f.bottom]);
function cut(s, box) {
  // (zoomed in far, the sharp drawing is only of the part you see)
  const { k, box: b = [0, 0] } = s.part || {};
  const part = s.part && box[0] * s.w * k >= b[0] && box[1] * s.h * k >= b[1] && box[2] * s.w * k <= b[2] && box[3] * s.h * k <= b[3];
  const canvas = part ? s.part.canvas : s.canvas;
  if (!canvas) return null;
  const q = part ? k : s.k;
  const [x, y] = part ? b : [0, 0];
  const c = document.createElement("canvas");
  c.width = (box[2] - box[0]) * s.w * q;
  c.height = (box[3] - box[1]) * s.h * q;
  c.getContext("2d").drawImage(canvas, x - box[0] * s.w * q, y - box[1] * s.h * q);
  return c;
}

// ---------- zoom ----------
// Fits the page in the middle of the window (never bigger than 125%), with room beside it for notes, so
// answers sit beside their line. In a narrower window notes get narrower first, then the page. Too narrow
// for both: the page fits the window, and notes go just under their line.
const EDGE = 16; // the grey left of a page that moved aside, at least
function fitScale() {
  const vw = document.documentElement.clientWidth;
  const w = Math.max(...slots.slice(0, 3).map((s) => s.w), 300);
  const aside = vw - EDGE - SIDE_MIN;
  // (full screen: as big as it gets with room for a note; of slides, a whole one at a time)
  const tall = Math.max(...slots.slice(0, 3).map((s) => s.h), 200);
  if (isFull && aside >= MIN_BESIDE) return Math.min(aside / w, w > tall ? (innerHeight - 2 * AIR) / tall : 1.25 * PT, ZOOM_MAX);
  const wide = Math.max(vw - 2 * clamp((vw - GOOD_WIDTH) / 2, SIDE_MIN, SIDE), Math.min(aside, SMALL_WIDTH));
  return Math.max(0.3 * PT, Math.min((aside >= MIN_BESIDE ? wide : vw - 48) / w, 1.25 * PT));
}
// The pages as one long sheet of paper: where each one starts, how long and how wide it all is, in points.
const GAP = 12; // points between two pages (the same in pdf.html): the sheet zooms as one
const AIR = 16; // …in full screen, where there's no bar
const [OVER, UNDER] = [72, 56]; // CSS pixels above the first page, and under the last (the same in pdf.html)
let sheet = null;
function paper() {
  if (sheet) return sheet;
  let y = 0;
  const at = slots.map((s) => ((y += s.h + GAP), y - s.h - GAP));
  return (sheet = { at, h: Math.max(0, y - GAP), w: Math.max(0, ...slots.map((s) => s.w)) });
}
// How far from the left the pages start, at a zoom: in the middle. Is there a note, and no room for it
// there? Then they make way for it, as little as they have to; and come back when it's gone.
let lean = 0; // 0: in the middle, 1: made way
let leanTo = 0;
let leaning = 0;
function leftAt(k, how = lean) {
  const vw = document.documentElement.clientWidth;
  const pw = paper().w * k;
  const middle = Math.max(24, (vw - pw) / 2);
  const aside = vw - pw - clamp(vw - pw - EDGE, SIDE_MIN, SIDE_GOOD); // (less than EDGE: no room for a note at all. Then it's in the middle, over the next bit of zoom, not in one hop)
  if (aside >= middle) return middle;
  const made = aside >= EDGE - 1 ? Math.max(EDGE, aside) : EDGE + (middle - EDGE) * Math.min(1, (EDGE - 1 - aside) / 60);
  return middle + (made - middle) * how;
}
// You've zoomed in, and a note would lie over the words? Then the page gets a little smaller, too, till both fit.
// The note gone: your own zoom is back. (Zoomed in far you're looking at one spot: that stays as it is.)
let shrunk = null; // { from: your zoom, to: the one that fits }
let pressY = 0; // how high on the screen you last pressed: that line stays where it is
addEventListener("pointerdown", (e) => (pressY = e.clientY), true);
const pressedAt = () => ({ x: middle().x, y: pressY || middle().y });
function shrink() {
  const vw = root.clientWidth;
  const [k, w] = [aim(), paper().w];
  const pw = Math.max(vw - EDGE - SIDE_GOOD, Math.min(vw - EDGE - SIDE_MIN, 0.72 * w * k));
  if (vw - w * k >= EDGE + SIDE_MIN - 1 || pw < MIN_BESIDE || pw < 0.72 * w * k - 1) return;
  shrunk = { from: shrunk && shrunk.to === k ? shrunk.from : k, to: pw / w };
  zoomTo(shrunk.to, pressedAt());
}
function giveWay(is) {
  clearTimeout(leaning);
  if (is === !!leanTo) return;
  const go = () => {
    leanTo = is ? 1 : 0;
    if (doc && slots.length) {
      if (is) shrink();
      else if (shrunk && Math.abs(aim() - shrunk.to) < 1e-6) zoomTo(shrunk.from, pressedAt());
      if (!is) shrunk = null;
    }
    if (!doc || !slots.length || calm.matches || document.hidden || Math.abs(leftAt(aim(), leanTo) - leftAt(aim())) < 1) {
      lean = leanTo;
      if (doc && !view) place(), tell("zoom");
    } else if (!view) zoomTo(aim(), middle());
    else view.raf = view.raf || requestAnimationFrame(frame);
  };
  if (is) go();
  else leaning = setTimeout(go, 500); // (you may be on your way to the next line)
}
function place() {
  const left = Math.round(leftAt(scale) * devicePixelRatio) / devicePixelRatio; // (whole dots, as the pages)
  pages.style.setProperty("--left", `${left}px`);
  hint(left, scale);
}
function lay(k) {
  scale = k;
  pages.style.setProperty("--dot", `${1 / devicePixelRatio}px`);
  pages.style.setProperty("--total-scale-factor", k);
  label(k);
  place();
}
function label(k) {
  $("zoomLevel").textContent = `${Math.round((k / PT) * 100)}%`;
  $("zoomLevel").title = fitting ? "Fits the window" : "Fit to the window";
  $("zoomIn").disabled = k > ZOOM_MAX * 0.999;
  $("zoomOut").disabled = k < ZOOM_MIN * 1.001;
}
// While you zoom, nothing is laid out or drawn: the sheet is only stretched, as one picture, which any
// computer does without a hitch. It's put where it will be afterwards, so nothing moves when you stop: then
// the pages are laid out at their new size, and drawn sharp.
let view = null; // { k: the zoom you see, to: where it's going, at: the point on screen that keeps its spot, s, fx, fy: that spot, … }
let settling = 0;
// (meanwhile the window keeps its length and width, else the browser scrolls you back to what's left of it)
const extent = Object.assign(document.createElement("div"), { className: "extent" });
const holdSize = (w, h) => ((extent.style.width = `${w}px`), (extent.style.height = `${h}px`), extent.isConnected || pages.before(extent));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const aim = () => (view ? view.to : scale);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const middle = () => ({ x: document.documentElement.clientWidth / 2, y: (48 + innerHeight) / 2 });
// The spot under a point of the screen: which page, and where on it
function hold(at) {
  const s = slots.find((x) => x.div.getBoundingClientRect().bottom + 4 >= at.y) || slots[slots.length - 1];
  const r = s.div.getBoundingClientRect();
  const { f, tx, ty } = view;
  Object.assign(view, { at, s, fx: (at.x - r.left) / r.width, fy: (at.y - r.top) / r.height, px: (at.x + scrollX - tx) / f, py: (at.y + scrollY - ty) / f });
}
// glides: in a few frames instead of one. carries: the point has moved with its spot (two fingers on a screen)
function zoomTo(k, at, { glides = true, carries = false, wait = 60 } = {}) {
  if (!doc || !slots.length) return;
  if (!view) {
    view = { k: scale, to: scale, f: 1, tx: 0, ty: 0, last: 0, raf: 0 };
    holdSize(document.documentElement.scrollWidth, document.documentElement.scrollHeight);
    pages.style.willChange = "transform";
    pages.style.overflowAnchor = "none";
    stopDrawing();
  }
  if (carries && view.at) view.at = at;
  else if (!view.at || Math.hypot(at.x - view.at.x, at.y - view.at.y) > 1) hold(at);
  Object.assign(view, { to: clamp(k, ZOOM_MIN, ZOOM_MAX), glides: glides && !calm.matches, wait });
  label(view.to);
  clearTimeout(settling);
  view.raf = view.raf || requestAnimationFrame(frame);
}
function frame(now) {
  if (!view) return;
  const since = view.last ? Math.min(50, now - view.last) : 16;
  view.last = now;
  const way = Math.log(view.to / view.k);
  view.k = view.glides && Math.abs(way) > 0.002 ? view.k * Math.exp(way * (1 - Math.exp(-since / 45))) : view.to;
  lean = Math.abs(leanTo - lean) > 0.004 ? lean + (leanTo - lean) * (1 - Math.exp(-since / 60)) : leanTo;
  stretch();
  view.raf = view.k === view.to && lean === leanTo ? 0 : requestAnimationFrame(frame);
  if (!view.raf) (view.last = 0), (settling = setTimeout(settle, view.wait));
}
function stretch() {
  const { k, s, fx, fy, at, px, py } = view;
  const { clientWidth: vw, clientHeight: vh } = document.documentElement;
  const all = paper();
  const [x, y] = [leftAt(k), over() + k * all.at[s.n - 1]];
  // (how far the window will have scrolled then)
  const sx = all.w * k + 48 <= vw ? 0 : clamp(x + fx * s.w * k - at.x, 0, Math.max(0, x + all.w * k + 24 - vw));
  const sy = clamp(y + fy * s.h * k - at.y, 0, Math.max(0, over() + all.h * k + UNDER - vh));
  const f = k / scale;
  Object.assign(view, { f, tx: scrollX + x + fx * s.w * k - sx - f * px, ty: scrollY + y + fy * s.h * k - sy - f * py }); // (the spot itself, not the page's corner: exact)
  pages.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${f})`;
  hint(x - sx + scrollX, k);
  tell("zoom");
}
function settle() {
  if (!view) return;
  const { to, s, fx, fy, at, raf } = view;
  view = null;
  lean = leanTo;
  clearTimeout(settling);
  cancelAnimationFrame(raf);
  pages.style.transform = "";
  lay(to);
  holdSize(leftAt(to) + paper().w * to + 24, pages.offsetHeight);
  const r = s.div.getBoundingClientRect();
  const fits = paper().w * to + 48 <= document.documentElement.clientWidth; // (nothing to scroll to sideways)
  scrollTo({ left: fits ? 0 : scrollX + r.left + fx * r.width - at.x, top: scrollY + r.top + fy * r.height - at.y, behavior: "instant" });
  hint(leftAt(to), to);
  tell("zoom");
  requestAnimationFrame(() => view || ((pages.style.willChange = pages.style.overflowAnchor = ""), extent.remove()));
  for (const p of nearSet) words(p);
  drawNear();
}
// (at once: the window has another size. The line at the top stays at the top)
function refit() {
  if (view) settle();
  zoomTo(fitScale(), { x: middle().x, y: topAt() }, { glides: false });
  settle();
}
const step = (dir) => {
  const now = aim() / PT;
  const next = dir > 0 ? ZOOMS.find((z) => z > now * 1.04) || ZOOMS.at(-1) : ZOOMS.findLast((z) => z < now / 1.04) || ZOOMS[0];
  fitting = false;
  zoomTo(next * PT, middle());
};
const fit = () => ((fitting = true), zoomTo(fitScale(), middle()));
$("zoomIn").onclick = () => step(1);
$("zoomOut").onclick = () => step(-1);
$("zoomLevel").onclick = fit;
// Two fingers on a touchpad arrive as a wheel with Ctrl, though nobody holds that key: the PDF follows
// them exactly. A real wheel comes in notches: from one to the next it glides.
let ctrl = false;
let felt = 0; // when two fingers last moved (a fast one is as big a step as a wheel's)
for (const t of ["keydown", "keyup"]) addEventListener(t, (e) => (ctrl = e.ctrlKey || e.metaKey), true);
addEventListener("blur", () => (ctrl = false));
wheelZooms = (e) => {
  if (!doc || e.composedPath().some((x) => x.classList && x.classList.contains("big-shade"))) return; // (a note that's big lies over it)
  const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode ? 400 : 1);
  if (!d) return;
  fitting = false;
  const fingers = !ctrl && !e.deltaMode && (Math.abs(d) < 50 || e.timeStamp - felt < 250);
  if (fingers) felt = e.timeStamp;
  zoomTo(aim() * Math.exp(fingers ? -clamp(d, -100, 100) / 100 : -clamp(d, -150, 150) * 0.0018), { x: e.clientX, y: e.clientY }, { glides: !fingers, wait: 120 });
};
// …and two on the screen itself
let two = null; // how far apart they were, and the zoom then
const fingersAt = ({ touches: [a, b] }) => ({ d: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), at: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } });
const spread = (e) => {
  if (!two || e.touches.length !== 2) return;
  e.preventDefault();
  const { d, at } = fingersAt(e);
  zoomTo((two.k * d) / two.d, at, { glides: false, carries: true, wait: 200 });
};
addEventListener(
  "touchstart",
  (e) => {
    removeEventListener("touchmove", spread, true);
    two = null;
    if (!doc || e.touches.length !== 2 || magnified() > 1.01) return;
    e.preventDefault();
    if (view) settle();
    two = { d: fingersAt(e).d, k: scale };
    fitting = false;
    addEventListener("touchmove", spread, { capture: true, passive: false });
  },
  { capture: true, passive: false }
);
// anything else you do while it still glides: it's there at once
wheelScrolls = () => view && settle();
addEventListener("pointerdown", (e) => view && !e.composedPath().includes($("zoomIn").parentElement) && settle(), true);
addEventListener("visibilitychange", () => view && settle());
// The window's size, the browser's own zoom, or another screen: laid out again, and drawn for it
let redrawing = 0;
function resized() {
  if (!doc || !slots.length) return;
  if (fitting) refit();
  else {
    if (view) settle();
    lay(scale);
    tell("zoom");
  }
  stopDrawing();
  clearTimeout(redrawing);
  redrawing = setTimeout(drawNear, 140);
}
addEventListener("resize", resized);
(function otherScreen() {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => (otherScreen(), resized()), { once: true });
})();
if (window.visualViewport) visualViewport.addEventListener("resize", () => ((document.documentElement.style.touchAction = magnified() > 1.01 ? "auto" : ""), clearTimeout(redrawing), (redrawing = setTimeout(drawNear, 140))));

// ---------- full screen: only the PDF ----------
// The bar goes away. With the mouse at the top it's there again, like a taskbar that hides itself. However you
// got there: this button, F11, or the green button of a Mac.
const root = document.documentElement;
const bar = $("bar");
let isFull = false;
let ours = null; // (with the button: how the window was before. Then Esc leads back, too)
let barTimer = 0;
const over = () => (isFull ? AIR : OVER);
const wholeScreen = matchMedia("(display-mode: fullscreen)");
const showBar = (on, wait = 0) => (clearTimeout(barTimer), wait ? (barTimer = setTimeout(showBar, wait, on)) : bar.classList.toggle("show", on));
function fullNow() {
  const is = wholeScreen.matches || !!document.fullscreenElement || (mac && outerHeight >= screen.height && outerWidth >= screen.width);
  if (is === isFull) return;
  if (view) settle();
  const at = doc && scrollY > 2 && spotNow();
  isFull = is;
  if (!is) ours = null;
  root.classList.toggle("full", is);
  $("full").title = $("full").ariaLabel = is ? "Leave full screen" : "Full screen";
  showBar(is); // (you see where it goes)
  if (is) showBar(false, 1400);
  if (!doc) return;
  lay(fitting ? fitScale() : scale);
  if (at) goTo(at.page, at.down);
  else scrollTo({ top: 0, behavior: "instant" });
  tell("zoom");
  drawNear();
}
wholeScreen.addEventListener("change", fullNow);
addEventListener("resize", fullNow);
addEventListener("fullscreenchange", fullNow);
async function toggleFull() {
  const win = await chrome.windows.getCurrent();
  if (isFull) return void chrome.windows.update(win.id, { state: ours && ours !== "fullscreen" ? ours : "normal" });
  ours = win.state;
  chrome.windows.update(win.id, { state: "fullscreen" });
}
$("full").onclick = (e) => (e.currentTarget.blur(), toggleFull());
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !isFull || !ours || e.defaultPrevented || document.activeElement !== document.body) return;
  const notes = document.querySelector("margin-page");
  if (!(notes && notes.shadowRoot.querySelector(".card.big"))) toggleFull(); // (else Esc is for that note)
});
addEventListener("pointermove", (e) => {
  if (!isFull || e.buttons) return;
  if (e.clientY < 20 || (bar.classList.contains("show") && e.clientY < 64)) showBar(true);
  else if (bar.classList.contains("show")) showBar(false, 350);
}, { passive: true });
addEventListener("pointerdown", (e) => isFull && e.pointerType === "touch" && showBar(e.clientY < (bar.classList.contains("show") ? 64 : 28)), { passive: true });
root.addEventListener("pointerleave", () => isFull && showBar(false, 1200));

// ---------- take the page and move it ----------
// With the mouse, wherever there are no words: hold and drag. (Two fingers on a touchpad scroll every way by themselves.)
const free = (x, y) => {
  const el = document.elementFromPoint(x, y);
  if (!el || !(el === root || el === document.body || pages.contains(el))) return false; // (a note, the bar)
  return ![[0, 0], [-22, 0], [22, 0], [0, -14], [0, 14]].some(([dx, dy]) => ((at) => at && at.closest(".textLayer span, .links a"))(document.elementFromPoint(x + dx, y + dy)));
};
let grip = null; // { x, y: where you took it, sx, sy: how far it was scrolled, on: it moves }
let handRaf = 0;
addEventListener("pointermove", (e) => {
  if (grip) {
    const [dx, dy] = [e.clientX - grip.x, e.clientY - grip.y];
    if (!grip.on && Math.hypot(dx, dy) < 4) return;
    if (!grip.on) {
      grip.on = true;
      root.classList.add("moving");
      root.setPointerCapture(e.pointerId);
    }
    return void scrollTo({ left: grip.sx - dx, top: grip.sy - dy, behavior: "instant" });
  }
  if (!doc || e.pointerType !== "mouse" || e.buttons || handRaf) return;
  handRaf = requestAnimationFrame(() => ((handRaf = 0), root.classList.toggle("hand", free(e.clientX, e.clientY))));
}, { passive: true });
addEventListener("pointerdown", (e) => {
  grip = null;
  if (!doc || e.pointerType !== "mouse" || e.button || e.shiftKey || e.clientX >= root.clientWidth || !free(e.clientX, e.clientY)) return;
  grip = { x: e.clientX, y: e.clientY, sx: scrollX, sy: scrollY, on: false };
});
addEventListener("selectstart", (e) => grip && e.preventDefault());
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => ((grip = null), root.classList.remove("moving")));

// ---------- where you are ----------
function currentPage() {
  if (scrollY > 2 && scrollY + innerHeight >= root.scrollHeight - 2) return slots.length; // (the end: the last page may be too short to come up any further)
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
      drawNear(); // (zoomed in far, the part you see is drawn)
      clearTimeout(rememberTimer);
      rememberTimer = setTimeout(remember, 300);
    })),
  { passive: true }
);
const topAt = () => (isFull ? AIR : 64); // (the bar, and a little air)
// to a page, and how far down it (0 to 1)
function goTo(n, down = 0) {
  if (view) settle();
  const s = slots[Math.max(1, Math.min(slots.length, n)) - 1];
  if (s) scrollTo({ top: s.div.offsetTop - topAt() + down * s.div.offsetHeight, behavior: "instant" });
}
// where you are in the PDF, kept with this tab's history: a reload or Back brings you back to it
let rememberTimer = 0;
const whose = () => from.split("#")[0] || ident;
const spotNow = () => {
  const s = slots.find((x) => x.div.offsetTop + x.div.offsetHeight > scrollY + topAt());
  return s && { page: s.n, down: Math.max(0, (scrollY + topAt() - s.div.offsetTop) / s.div.offsetHeight) };
};
function remember() {
  if (!doc || view) return;
  const at = spotNow();
  if (at) history.replaceState({ pdf: whose(), ...at }, "");
}
// "p. 7" in an answer: there, and how to get back (null: you're looking at it)
function jump(n, down = 0) {
  if (!slots[n - 1] || (!down && n === currentPage())) return null;
  const at = { ...spotNow(), here: currentPage() };
  remember();
  history.pushState(history.state, ""); // (the browser's Back button returns too)
  goTo(n, down);
  remember();
  return at;
}
addEventListener("popstate", (e) => e.state && doc && e.state.pdf === whose() && goTo(e.state.page, e.state.down));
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
    if (!doc || e.altKey || /^(Control|Meta|Shift)$/.test(e.key)) return;
    if (view && !/^[-+=0]$/.test(e.key)) settle();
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
    else if (k === "0") fit();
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
// (words in a drawing name its parts: the boxes of a scheme aren't cells. And the next cell is on the side you read to)
function inDrawing(l) {
  const s = slots[pageOf(l.bits[0]) - 1];
  if (!s || !s.figs) return false;
  const p = s.div.getBoundingClientRect();
  const [x, y] = [((l.left + l.right) / 2 - p.left) / p.width, (l.mid - p.top) / p.height];
  return s.figs.some(({ fig: f }) => f.kind !== "table" && f.kind !== "page" && x > f.left && x < f.right && y > f.top && y < f.bottom);
}
const after = (a, b) => (/[\u0590-\u08ff]/.test(a.text + b.text) ? b.right < a.left + a.size : b.left > a.right - a.size);
const cells = (a, b) => cell(a) && cell(b) && after(a, b) && !inDrawing(a) && !inDrawing(b) && Math.abs(a.mid - b.mid) < 0.3 * Math.min(a.size, b.size) && Math.abs(a.size - b.size) < 0.2 * a.size;
// "1 Mix it": slides number their points without a dot. Only the number stands apart from the words, and a
// line nearby has the one before or after it, in the same spot (so not the "2 apples" a line can start with).
function listNo(l) {
  if (l.listNo !== undefined) return l.listNo;
  const [n, next] = l.bits.filter((b) => /\S/.test(b.data));
  if (!next || !/^\s*\d{1,2}\s*$/.test(n.data) || !/^\s*\p{L}/u.test(next.data)) return (l.listNo = 0);
  const gap = next.parentElement.getBoundingClientRect().left - n.parentElement.getBoundingClientRect().right;
  return (l.listNo = gap > 0.3 * l.size ? +n.data : 0);
}
const startsItem = (all, i) => STARTS_ITEM.test(all[i].text) || (listNo(all[i]) > 0 && all.slice(Math.max(0, i - 8), i + 9).some((l) => listNo(l) > 0 && Math.abs(listNo(l) - listNo(all[i])) === 1 && Math.abs(l.left - all[i].left) < l.size));
// A line of code: every letter as wide as the next (its line number may be set differently), and not five
// plain words in a row: some papers are typed like that from start to end.
const coded = (l) => (l.coded ??= /[^\s\d]/.test(l.text) && !/^\W*(?:\p{L}[\p{L}'’-]*[,.]?\s+){4}\p{L}/u.test(l.text) && l.bits.every((n) => !/[^\s\d]/.test(n.data) || /mono/i.test(n.parentElement.style.fontFamily)));
// Each is a line of its own, unless a bracket is still open or it ends in a comma or a sign: lm(y ~ x,
const openAt = (all, i) => {
  const plain = all[i].text.replace(/"[^"]*"|'[^']*'/g, "");
  return Math.max(0, (plain.match(/[([]/g) || []).length - (plain.match(/[)\]]/g) || []).length + (i > 0 && codeOn(all, i - 1) ? openAt(all, i - 1) : 0));
};
function codeOn(all, i) {
  const [a, b] = [all[i], all[i + 1]];
  if (!coded(a) || !coded(b) || b.top < a.mid || b.mid - a.mid > 1.9 * Math.max(a.size, b.size) || /^\s*(?:R?>|>>>|\$|In ?\[)\s/.test(b.text)) return false;
  return (a.codeOn ??= openAt(all, i) > 0 || /(?:[,+*=|&~\\]|<-|%>%|<<)\s*$/.test(a.text));
}
// Does line i run on into the next one?
function runsOn(all, i) {
  const [a, b] = [all[i], all[i + 1]];
  if (coded(a) && coded(b)) return codeOn(all, i);
  if (coded(b) && /:\s*$/.test(a.text)) return false; // ("…type this:", and the code under it)
  if (formulaLine(a) || formulaLine(b) || cells(all[i - 1], a) || cells(b, all[i + 2])) return false;
  const size = Math.max(a.size, b.size);
  const alike = (x) => Math.abs(x.size - a.size) <= 0.14 * size;
  const down = b.mid - a.mid;
  if (down < 0 && b.left > a.right - size) return alike(b) && /^\s*\p{Ll}/u.test(b.text) && !/[.!?:]["”’)\]]*\s*$/.test(a.text); // the foot of a column: the sentence goes on at the top of the next one
  if (!alike(b) || down < 0.5 * size || down > 1.9 * size) return false;
  if (Math.min(a.right, b.right) - Math.max(a.left, b.left) < 0.4 * Math.min(a.right - a.left, b.right - b.left)) return false; // (another column)
  // ("…the value of" / "B.": the last word of a sentence, not the start of a list)
  if (/^\s*\p{L}\.\s*$/u.test(b.text) && !/[.!?:;]["”’)\]]*\s*$/.test(a.text)) return true;
  if (startsItem(all, i + 1)) return false;
  if (/^\s*\p{Ll}/u.test(b.text) || /[,;-]\s*$/.test(a.text)) return true; // in the middle of a sentence
  const near = all.slice(Math.max(0, i - 8), i + 9).filter(alike);
  const centre = (l) => (l.left + l.right) / 2;
  if (Math.abs(centre(a) - centre(b)) < 0.6 * size && Math.abs(a.left - b.left) > 0.9 * size) {
    // centred, like a title on two lines
    const widest = Math.max(...near.filter((l) => Math.abs(centre(l) - centre(a)) < 0.6 * size).map((l) => l.right - l.left));
    return a.right - a.left + b.first + 0.3 * size > widest;
  }
  if (b.left > a.left + 0.9 * size && !startsItem(all, i)) return false; // set in: a new paragraph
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
  const f = (figOf(range) || {}).fig;
  if (f) return [{ ...f, row: [f.left, f.right] }];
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
  for (const [range, els] of bands) if (!marks.has(range)) els.forEach((el) => (el.fig ? el.classList.remove("noted", "on") : el.remove())), bands.delete(range);
  const now = [...strong].map(figOf);
  for (const range of marks) {
    const fig = figOf(range);
    if (fig) {
      bands.set(range, [fig]);
      fig.classList.add("noted");
      fig.classList.toggle("on", now.includes(fig));
      continue;
    }
    if (!bands.has(range)) {
      const els = linesIn(range).map((l, i, all) => {
        const el = document.createElement("div");
        el.className = "band";
        const up = all[i - 1]; // (lines close together: one tint, no darker stripe where they meet)
        if (up && up.s === l.s && up.top < l.top && up.bottom > l.top - 3 / l.s.h && up.left < l.right && up.right > l.left) {
          l = { ...l, top: up.bottom };
          el.classList.add("joins");
        }
        const less = el.className === "band" ? 0 : 3; // (the edge of the line above)
        el.style.cssText = `left:${100 * l.left}%;top:${100 * l.top}%;width:${100 * (l.right - l.left)}%;height:calc(${100 * (l.bottom - l.top)}% - ${less}px)`;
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
  const { s } = ls[0];
  const at = (k, f) => f(...ls.map((l) => l[k]));
  const [padX, padY] = [3 / s.w, 3 / s.h]; // (3 points)
  const box = [at("left", Math.min) - padX, at("top", Math.min) - padY, at("right", Math.max) + padX, at("bottom", Math.max) + padY].map((v) => clamp(v, 0, 1));
  const c = cut(s, box);
  return c ? { src: c.toDataURL("image/png"), width: (box[2] - box[0]) * s.w } : false; // (false: its page isn't drawn yet)
}
// Typesetting for formulas in answers, loaded once there is one.
const load = (src) => new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src, onload: ok, onerror: no })));
const math = () => load("../vendor/katex/katex.min.js").then(() => load("../vendor/katex/contrib/mhchem.min.js"));
const spots = new WeakMap(); // a page's words -> where each bit is, as parts of the page: [left, right, top, bottom]
function bitsOf(layer) {
  if (!spots.has(layer)) {
    const p = layer.parentElement.getBoundingClientRect();
    spots.set(layer, [...layer.querySelectorAll("span")].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => [(r.left - p.left) / p.width, (r.right - p.left) / p.width, (r.top - p.top) / p.height, (r.bottom - p.top) / p.height])); // prettier-ignore
  }
  return spots.get(layer);
}
// What stands at a line's height on its page (a second column, a graph): the thin line to its note goes behind it.
function beside(range, y) {
  const s = slots[pageOf(range.startContainer) - 1];
  if (!s || !s.layer) return [];
  const p = s.div.getBoundingClientRect();
  const at = (y - p.top) / p.height;
  const there = [...bitsOf(s.layer), ...(s.figs || []).map(({ fig: f }) => [f.left, f.right, f.top, f.bottom])];
  return there.filter(([, , top, bottom]) => top <= at && bottom >= at).map(([left, right]) => ({ left: p.left + left * p.width, right: p.left + right * p.width }));
}

// ---------- Margin's notes on the PDF (page.js) ----------
// page.js runs here as on any website, told what this PDF is: notes are kept under the PDF's
// address (only the ones you Keep), and the AI reads the PDF's text, not this page's.
let textReady = false;
let contents = []; // the PDF's own table of contents, if it has one: [{ title, level, page }]
let book = null; // every page's words and title (kept once they're all in)
const UNREAD = { wide: false, sizes: [], font: "", letters: 0, may: [] };
function bookNow() {
  if (book) return book;
  const now = { texts: slots.map((s) => s.text), titles: titlesOf(slots.map((s) => s.seen || UNREAD), contents), slides: isSlides(slots.flatMap((s) => s.seen || [])) };
  if (textReady) book = now;
  return now;
}
// Its text for a question on a page (about: see lecture), and where that page is in the whole
const readFor = (about) => lecture({ ...bookNow(), outline: contents, ...about });
function whereIs(n) {
  const title = bookNow().titles[n - 1];
  const part = partOf(n, contents);
  return `p. ${n} of ${slots.length}${title ? `, “${title}”` : ""}${part && part !== title ? `, in the part “${part}”` : ""}`;
}
// (you ask before every page is read: a whole lecture is worth a moment; of a book, the pages around yours)
async function readAround(n) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const till = performance.now() + (slots.length < 300 ? 1000 : 0);
  if (!textReady) await Promise.race([Promise.all([n, 1, 2, n - 1, n + 1, n - 2, n - 3, n - 4, n + 2].map((i) => slots[i - 1] && words(slots[i - 1]))), wait(1500)]);
  while (!textReady && performance.now() < till) await wait(30);
}
async function contentsOf(d) {
  const out = [];
  const walk = async (list, level) => {
    for (const o of list || []) {
      if (out.length >= 400 || d !== doc) return;
      const [page] = await leadsTo(o.dest).catch(() => [0]);
      out.push({ title: o.title, level, page });
      await walk(o.items, level + 1);
    }
  };
  await walk(await d.getOutline(), 0);
  return out;
}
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
// And words on a slide may well be about the graph or the formula beside them.
// "must": your part itself is maths. "good": it's not, but there's something to see. "": words say it all.
const POINTS = /\b(?:fig(?:ures?|s?\.)?|tables?|graphs?|charts?|plots?|diagrams?|curves?|pictures?|images?|shown)\b/i;
function wantsPicture(range) {
  const s = slots[pageOf(range.startContainer) - 1];
  const q = range.toString();
  if (!s) return "";
  if (mathy(q)) return "must";
  const seen = (s.figs || []).filter(({ fig: f }) => f.kind !== "page");
  if (s.w > 1.15 * s.h) return seen.length || MATHY.test(s.text) ? "good" : "";
  // (a page of a book, a paper: it's in the table, or it names the figure)
  const [r, p] = [range.getBoundingClientRect(), s.div.getBoundingClientRect()];
  const [x, y] = [((r.left + r.right) / 2 - p.left) / p.width, ((r.top + r.bottom) / 2 - p.top) / p.height];
  return seen.length && (POINTS.test(q) || seen.some(({ fig: f }) => x > f.left && x < f.right && y > f.top && y < f.bottom)) ? "good" : "";
}
// The whole slide, your part in a green frame. On a page of a book your part is on top too, sharp.
async function drawLine(range) {
  const s = slots[pageOf(range.startContainer) - 1];
  if (!s) return null;
  const pr = s.div.getBoundingClientRect();
  const rs = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0 && r.bottom > pr.top && r.top < pr.bottom);
  if (!rs.length) return null;
  const how = s.w > 1.15 * s.h ? "slide" : "both";
  // (room above and below for fractions and exponents)
  const lh = Math.max(...rs.map((r) => r.height)) * (how === "slide" ? 0.35 : 1.2);
  const box = {
    left: Math.max(0, (Math.min(...rs.map((r) => r.left)) - pr.left - 12) / pr.width),
    top: Math.max(0, (Math.min(...rs.map((r) => r.top)) - pr.top - lh) / pr.height),
    right: Math.min(1, (Math.max(...rs.map((r) => r.right)) - pr.left + 12) / pr.width),
    bottom: Math.min(1, (Math.max(...rs.map((r) => r.bottom)) - pr.top + lh) / pr.height),
  };
  const { all } = await drawOn({ s, ...box }, how);
  return { all, how, name: `${tidy(name).replace(/[^\w .-]+/g, "").slice(0, 40) || "pdf"} page ${s.n}.png` };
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
    get slides() {
      return bookNow().slides;
    },
    read: readFor,
    whereIs,
    titleOf: (n) => bookNow().titles[n - 1] || "",
    readAround,
    jump,
    pageText: (n) => (slots[n - 1] && slots[n - 1].text) || "",
    pageEl: (n) => (slots[n - 1] && slots[n - 1].div) || null,
    giveWay, // (is there a note that wants to be beside its line?)
    noted: () => (hintOff(), leanTo && shrink()), // (a note opened: the first-time line isn't needed any more)
    pageOf,
    paragraph,
    rects,
    column,
    beside,
    tint,
    look,
    math,
    wantsPicture,
    drawLine,
    figureAt,
    sheetAt,
    nearWords,
    roomAt,
    figureOf,
    shotOf,
    drawFigure,
    seenFigure,
  };
  // (one after the other, as on a website)
  for (const src of ["md.js", "words.js", "within.js", "note.js", "layer.js", "place.js", "notes-bar.js", "page.js"]) document.body.append(Object.assign(document.createElement("script"), { src, async: false }));
}

// ---------- a quiet first-time line in the room for notes ----------
// What to do here, until you've asked once. On a scan each time: there are no lines to double-click.
let hintOn = false;
let hintGone = false; // (a note is open there)
chrome.storage.local.get("pdfAsked").then((r) => ((hintOn = !r.pdfAsked), place()), () => {});
function hint(left, k) {
  const h = $("hint");
  const right = left + paper().w * k;
  h.classList.toggle("scan", scan);
  h.style.left = `${Math.round(right + 28 - scrollX)}px`;
  h.style.width = `${Math.round(Math.min(300, document.documentElement.clientWidth - right - 28 - 12))}px`;
  h.classList.toggle("on", !!doc && document.documentElement.clientWidth - right >= SIDE_MIN - 1 && (scan || hintOn) && !hintGone);
}
function hintOff() {
  if (hintGone) return;
  hintGone = true;
  if (doc) place();
}

// ---------- start ----------
fullNow();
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
