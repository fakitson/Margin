// Zooming in Margin's PDF viewer (offline). Two fingers on the touchpad or on the screen, Ctrl + the wheel,
// the buttons: the PDF follows at once, the spot under your mouse stays, notes stay beside their lines, and
// the moment you stop everything is sharp, dot for dot, on any screen and at the browser's own zoom too.
// Run: node test/e2e-pdf-zoom.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { fileURLToPath } from "node:url";

const src = process.env.MARGIN_EXT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-zoom-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = [...(manifest.host_permissions || []), ...manifest.optional_host_permissions];
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && extra !== undefined ? `  ${JSON.stringify(extra)}` : ""}`);
  if (!c) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 6000) => {
  for (const end = Date.now() + ms; ; await wait(40)) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
  }
};

// ---------- a lecture of 40 slides, made here by the browser ----------
const maker = await chromium.launch();
const mk = await maker.newPage();
const slide = (i) => `<section><h1>${i}. The normal distribution</h1><p>Line ${i} says how far the values lie from their mean.</p><p>About two in three values are within one deviation of it.</p><svg width="420" height="190" viewBox="0 0 420 190"><path d="M0 180 C120 180 150 20 210 20 S300 180 420 180" fill="none" stroke="#c22" stroke-width="3"/><path d="M0 180H420" stroke="#333"/></svg></section>`;
await mk.setContent(`<html><head><title>Week 2</title><style>body{margin:0;font:30px/1.4 sans-serif}section{height:720px;padding:50px 70px;box-sizing:border-box;break-after:page}h1{font-size:44px;margin:0 0 20px}</style></head><body>${Array.from({ length: 40 }, (_, i) => slide(i + 1)).join("")}</body></html>`);
const PDF = await mk.pdf({ width: "1280px", height: "720px" });
await maker.close();
let slow = 0; // (how long the PDF takes to arrive)
const server = http.createServer((q, r) => setTimeout(() => (r.writeHead(200, { "content-type": "application/pdf", "content-length": PDF.length }), r.end(PDF)), slow));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL_ = `http://127.0.0.1:${server.address().port}/files/week2.pdf`;

// ---------- the viewer, on a screen like many laptops have: 1.25 dots per pixel ----------
// (a real window of such a screen, not Playwright's emulation: that rests between two dots, which a real one never does)
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-zoom-")), {
  ...(process.env.MARGIN_BROWSER ? { executablePath: process.env.MARGIN_BROWSER } : { channel: "chromium" }),
  headless: true,
  viewport: null,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--force-device-scale-factor=1.25", "--window-size=1500,830"],
});
const ours = (w) => /\/src\/background\.js$/.test(w.url());
const sw = ctx.serviceWorkers().find(ours) || (await ctx.waitForEvent("serviceworker", { predicate: ours }));
const viewer = `chrome-extension://${sw.url().split("/")[2]}/src/pdf.html?file=${encodeURIComponent(URL_)}`;
// (Margin's first page opens by itself: a tab behind it would be drawn once a second)
await waitFor(async () => ctx.pages().some((p) => /welcome/.test(p.url())), 4000);
const page = await ctx.newPage();
for (const p of ctx.pages()) if (p !== page) await p.close();
page.on("pageerror", (e) => ok(false, "no errors on the page", e.message));
const cdp = await ctx.newCDPSession(page);
const ready = () => page.waitForFunction(() => window.__marginPdf && window.__marginPdf.textReady && document.querySelector("margin-page"), null, { timeout: 20000 });
const M = (sel) => page.locator("margin-page").locator(sel);
const zoom = () => page.evaluate(() => parseInt(document.getElementById("zoomLevel").textContent));
const magnified = () => page.evaluate(() => +visualViewport.scale.toFixed(3));
const pinch = (x, y, by, kind = "mouse") => cdp.send("Input.synthesizePinchGesture", { x: Math.round(x), y: Math.round(y), scaleFactor: by, relativeSpeed: 900, gestureSourceType: kind });
// How sharp each page you see is: dots drawn for one dot of the screen (1: dot for dot; less: blurry)
const sharp = () =>
  page.evaluate(() =>
    [...document.querySelectorAll(".page")].flatMap((p) => {
      const r = p.getBoundingClientRect();
      if (r.bottom < 60 || r.top > innerHeight - 12) return [];
      const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2;
      const y = (Math.max(48, r.top) + Math.min(innerHeight, r.bottom)) / 2;
      const top = [...p.querySelectorAll("canvas")].map((c) => [c, c.getBoundingClientRect()]).filter(([, b]) => b.left <= x && b.right >= x && b.top <= y && b.bottom >= y).at(-1); // (the one on top)
      return [+(top ? top[0].width / (top[1].width * devicePixelRatio) : 0).toFixed(3)];
    })
  );
const isSharp = async (ms) => !!(await waitFor(async () => (await sharp()).every((k) => Math.abs(k - 1) < 0.004), ms));
const goTo = async (n) => (await page.evaluate((n) => scrollTo(0, document.querySelector(`.page[data-page="${n}"]`).offsetTop - 64), n), await wait(150));
const press = async (id, n = 1) => { for (let i = 0; i < n; i++) await page.evaluate((id) => (document.getElementById(id).click(), new Promise((r) => requestAnimationFrame(r))), id); }; // prettier-ignore

// ---------- 1. two fingers before the PDF has even arrived ----------
slow = 1500;
await page.goto(viewer);
await wait(300);
await pinch(600, 400, 1.6);
ok((await magnified()) === 1, "two fingers on the touchpad while the PDF still loads: the page isn't magnified like a photo", await magnified());
slow = 0;
await ready();
await goTo(4);
ok(await isSharp(4000), "a slide is drawn dot for dot (on a screen with 1.25 dots per pixel)", await sharp());

// ---------- 2. two fingers: the PDF zooms, as far as they do ----------
const z0 = await zoom();
await pinch(600, 400, 1.5);
await wait(350);
const z1 = await zoom();
ok((await magnified()) === 1 && Math.abs(z1 / z0 - 1.5) < 0.08, `two fingers on the touchpad × 1.5: the PDF goes from ${z0}% to ${z1}%`, await magnified());
ok(await isSharp(2500), "...and is sharp when you stop", await sharp());
await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await pinch(600, 400, 0.6, "touch");
await wait(400);
await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
ok((await magnified()) === 1 && (await zoom()) < 0.8 * z1, "two fingers on a touch screen zoom the PDF too", [await magnified(), await zoom()]);

// (a note beside slide 4, as one you kept)
await sw.evaluate(([url, now]) => chrome.storage.local.set({ [`margin-web:${url}`]: { title: "Week 2", url, pdf: true, updated: now, by: "test", notes: [{ id: "n1", url, quote: "Line 4 says how far the values lie from their mean.", before: "", page: 4, keep: true, title: "How far they lie", at: 0, created: now, updated: now, turns: [{ q: "What does this mean?", a: "The deviation tells how spread out the values are. A small one means they sit close to their mean." }] }] } }), [URL_, Date.now()]); // prettier-ignore
await page.reload();
await ready();
await goTo(4);
await M(".card").first().waitFor({ timeout: 8000 });
await wait(400);
await M(".card .head").first().click({ position: { x: 30, y: 12 } });
await wait(500);
const card = await M(".card").first().boundingBox();
const before = await zoom();
await pinch(card.x + 60, card.y + 40, 1.4);
await wait(400);
ok((await magnified()) === 1 && (await zoom()) > 1.25 * before, "two fingers with the mouse over a note: the PDF zooms, nothing is magnified", { magnified: await magnified(), before, zoom: await zoom() });
await page.reload();
await ready();
ok((await magnified()) === 1 && (await isSharp(4000)), "a refresh: as it was, and sharp", [await magnified(), await sharp()]);

// ---------- 3. spamming it: Ctrl + the wheel, in and out ----------
await page.click("#zoomLevel");
await goTo(4);
await isSharp(4000);
await wait(900);
// one turn of the wheel in every frame; the film: where the spot under the mouse is, the note and its line
const spam = (turns) =>
  page.evaluate(async (turns) => {
    const [x, y] = [520, 330];
    const p = document.elementFromPoint(x, y).closest(".page");
    const b = p.getBoundingClientRect();
    const [fx, fy] = [(x - b.left) / b.width, (y - b.top) / b.height];
    const card = document.querySelector("margin-page").shadowRoot.querySelector(".card");
    const words = [...document.querySelectorAll('.page[data-page="4"] .textLayer span')].find((s) => /^Line 4 says/.test(s.textContent));
    const film = [];
    let laid = -1; // how often the page was laid out at another size (the first call only says what it is)
    const ro = new ResizeObserver(() => laid++);
    ro.observe(p);
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const look = () => {
      const [r, c, w] = [p, card, words].map((e) => e.getBoundingClientRect());
      film.push({ off: Math.hypot(r.left + fx * r.width - x, r.top + fy * r.height - y), left: r.left, right: r.right, w: r.width, sx: scrollX, level: c.top + 21 - (w.top + w.bottom) / 2, beside: c.left - r.right, bare: [...document.querySelectorAll(".page")].filter((q) => { const s = q.getBoundingClientRect(); return s.bottom > 48 && s.top < innerHeight && !q.querySelector("canvas"); }).length }); // prettier-ignore
    };
    for (const dy of turns) {
      document.elementFromPoint(x, y).dispatchEvent(new WheelEvent("wheel", { deltaY: dy, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true }));
      await frame();
      look();
    }
    const during = laid;
    for (const end = performance.now() + 700; performance.now() < end; ) await frame(), look();
    ro.disconnect();
    return { film, during, laid };
  }, turns);
const flat = (n, dy) => Array(n).fill(dy);
const inOut = await spam([...flat(8, 100), ...flat(8, -100), ...flat(8, 100), ...flat(8, -100)]);
ok(inOut.during <= 0 && inOut.laid <= 2, "32 turns of the wheel, in and out: nothing is laid out or drawn until you stop (that's what made it lag)", { during: inOut.during, laid: inOut.laid });
ok(Math.max(...inOut.film.map((f) => f.bare)) === 0, "...and no empty page shows up while you zoom out");
const kept = inOut.film.filter((f) => f.beside > 0 && f.beside < 60);
ok(kept.length > 20 && kept.every((f) => Math.abs(f.level) < 24), "...the note stays beside its line in every picture", { seen: kept.length, worst: Math.max(...kept.map((f) => Math.abs(f.level))) });
ok(await isSharp(1500), "...sharp when you stop", await sharp());
const far = await spam(flat(14, -100));
const end = far.film.at(-1);
ok(Math.abs((await zoom()) - 500) < 2 && end.off < 2, "all the way in: 500%, and the spot under your mouse is where it was", { zoom: await zoom(), off: end.off });
const still = far.film.findIndex((f, i) => i > 13 && Math.abs(f.w - end.w) < 1);
ok(Math.max(...far.film.slice(still).map((f) => Math.abs(f.off - end.off))) < 1.5, "...nothing jumps when it settles", far.film.slice(still).map((f) => +f.off.toFixed(1)).slice(0, 12));
ok(await isSharp(1500), "...and it's as sharp at 500% as at 100%", await sharp());
await page.evaluate(() => scrollBy(300, 500));
ok(await isSharp(1500), "scroll there: the part you see is sharp again right away", await sharp());

// ---------- 4. the buttons: from 25% to 500%, and what fits stays put ----------
await press("zoomOut", 20);
await wait(400);
ok((await zoom()) === 25 && (await page.locator("#zoomOut").isDisabled()), "− goes down to 25%, and then it's grey", await zoom());
ok((await page.evaluate(() => scrollX)) === 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), "a page that fits doesn't scroll sideways");
ok(await isSharp(2500), "...and small pages are drawn small, dot for dot (small letters stay readable)", await sharp());
await press("zoomIn", 20);
await wait(400);
ok((await zoom()) === 500 && (await page.locator("#zoomIn").isDisabled()), "+ goes up to 500%", await zoom());
await page.click("#zoomLevel");
await wait(400);

// ---------- 5. other screens, and the browser's own zoom ----------
await press("zoomOut"); // (you've zoomed yourself: it no longer follows the window)
await wait(300);
for (const [z, what] of [[1.5, "the browser's own zoom at 150%"], [0.5, "at 50%"], [1.1, "at 110%"], [1, "and back at 100%"]]) {
  await sw.evaluate(async (z) => chrome.tabs.setZoom((await chrome.tabs.query({ active: true }))[0].id, z), z);
  await waitFor(() => page.evaluate((d) => Math.abs(devicePixelRatio - d) < 0.01, 1.25 * z));
  ok(await isSharp(3000), `${what}: sharp`, [await page.evaluate(() => devicePixelRatio), await sharp()]);
}
await page.click("#zoomLevel");
await waitFor(() => page.evaluate(() => !document.querySelector(".extent"))); // (the zoom is done: a jump by script in the middle of it doesn't count)
const readsAt = () => page.evaluate(() => { const s = [...document.querySelectorAll('.page[data-page="9"] .textLayer span')][0].getBoundingClientRect(); return s.top; }); // prettier-ignore
await goTo(9);
const wide = [await zoom(), await readsAt()];
await cdp.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 600, deviceScaleFactor: 2.25, mobile: false });
await wait(600);
ok((await zoom()) < wide[0] && Math.abs((await readsAt()) - wide[1]) < 30 && (await isSharp(3000)), "a smaller window on a sharper screen: it fits again, sharp, and what you read at the top is still there", { before: wide, after: [await zoom(), await readsAt()], sharp: await sharp() });
await cdp.send("Emulation.clearDeviceMetricsOverride");
await wait(600);

// ---------- 6. what you see is what was drawn, dot for dot ----------
await goTo(9);
await page.evaluate(() => document.querySelector("margin-page").style.setProperty("display", "none"));
for (const steps of [0, 3]) {
  await press("zoomIn", steps);
  await isSharp(3000);
  await wait(300);
  const at = { x: 400, y: 160, width: 480, height: 320 };
  const shot = (await page.screenshot({ clip: at })).toString("base64");
  const odd = await page.evaluate(
    async ([shot, at]) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
      const seen = new OffscreenCanvas(img.width, img.height).getContext("2d");
      seen.drawImage(img, 0, 0);
      const p = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2).closest(".page");
      const top = [...p.querySelectorAll("canvas")].at(-1);
      const b = top.getBoundingClientRect();
      const d = devicePixelRatio;
      const mine = new OffscreenCanvas(img.width, img.height).getContext("2d");
      mine.drawImage(top, Math.round((b.left - at.x) * d), Math.round((b.top - at.y) * d));
      const [a, c] = [seen, mine].map((g) => g.getImageData(0, 0, img.width, img.height).data);
      let other = 0;
      let ink = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (c[i] < 128) ink++;
        if (c[i + 3] && Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]) > 24) other++;
      }
      return { other, ink, of: a.length / 4, at: [(b.left * d) % 1, (b.top * d) % 1] };
    },
    [shot, at]
  );
  ok(odd.ink > 500 && odd.other < 0.0005 * odd.of, `at ${await zoom()}%: every dot on the screen is the one that was drawn (nothing in between makes it soft)`, odd);
}
await page.evaluate(() => document.querySelector("margin-page").style.removeProperty("display"));

// ---------- 7. a page that couldn't be drawn (short of memory, say) is tried again ----------
await page.evaluate(() => {
  const real = HTMLCanvasElement.prototype.getContext;
  let fails = 1;
  HTMLCanvasElement.prototype.getContext = function (...a) {
    if (this.width > 600 && fails-- > 0) throw new Error("out of memory");
    return real.apply(this, a);
  };
});
await goTo(25);
ok(await isSharp(4000), "a page that failed to draw is there a moment later", await sharp());

// ---------- 8. light: all drawings together ----------
for (let n = 1; n < 40; n += 3) await goTo(n);
await isSharp(3000);
const dots = await page.evaluate(() => [...document.querySelectorAll("canvas")].reduce((n, c) => n + c.width * c.height, 0) / 1e6);
ok(dots < 50, "after a walk through all 40 slides the drawings stay light (under 200 MB)", dots);

await ctx.close();
server.close();
process.exit(process.exitCode || 0);
