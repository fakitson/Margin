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
const slide = (i) => `<section><h1>${i}. The normal distribution</h1><p>Line ${i} says how far the values lie from their mean.</p><p>About two in three values are within one deviation of it.</p>${i === 40 ? `<p style="width:700px;line-height:1.05">Close lines meet here, one right under the other, as they often do on a slide.</p>` : ""}<svg width="420" height="190" viewBox="0 0 420 190"><path d="M0 180 C120 180 150 20 210 20 S300 180 420 180" fill="none" stroke="#c22" stroke-width="3"/><path d="M0 180H420" stroke="#333"/></svg></section>`;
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

const line = (n = 1) => page.evaluate((n) => { const r = [...document.querySelectorAll(`.page[data-page="${n}"] .textLayer span`)].find((s) => /^Line/.test(s.textContent)).getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; }, n); // prettier-ignore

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
  const at = await page.evaluate(() => { const r = [...document.querySelectorAll('.page[data-page="9"] .textLayer span')].find((s) => /^Line/.test(s.textContent)).getBoundingClientRect(); const whole = (v) => 4 * Math.round(v / 4); return { x: Math.max(40, whole(r.left - 20)), y: Math.max(60, whole(r.top - 60)), width: 480, height: 320 }; }); // prettier-ignore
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

// ---------- 7. in the middle of the window ----------
{
await page.goto(viewer.replace("week2.pdf", "week3.pdf")); // (no notes on this one)
await ready();
const spot = () => page.evaluate(() => {
  const r = document.querySelector(".page").getBoundingClientRect();
  const c = document.querySelector("margin-page").shadowRoot.querySelector(".card");
  const vw = document.documentElement.clientWidth;
  return { left: Math.round(r.left), right: Math.round(vw - r.right), w: Math.round(r.width), note: c ? Math.round(c.getBoundingClientRect().left - r.right) : null };
});
for (const w of [1900, 1440, 1100, 900]) {
  await page.setViewportSize({ width: w, height: 800 });
  await wait(400);
  const rest = await spot();
  await page.mouse.dblclick(...(await line()));
  await wait(700);
  const asked = await spot();
  ok(Math.abs(rest.left - rest.right) <= 1 && asked.w === rest.w && asked.note > 12 && asked.note < 40 && (w < 1200 || asked.left === rest.left), `${w} wide: the page is in the middle, and a note fits beside it${w < 1200 ? " (the page makes way a little)" : ", without moving it"}`, { rest, asked });
  await page.keyboard.press("Escape");
  await wait(1100);
  const after = await spot();
  ok(after.note === null && after.left === rest.left, "...and the note gone, it's in the middle again", after);
}
await page.setViewportSize({ width: 1440, height: 800 });
await wait(400);

// ---------- 8. moving the page around ----------
await pinch(720, 400, 2.6);
await wait(500);
const seenAt = () => page.evaluate(() => [Math.round(scrollX), Math.round(scrollY)]);
const [a0, wide] = [await seenAt(), await spot()];
ok(wide.w > 1440 && a0[0] > 100, "two fingers in the middle: bigger than the window, and still about the middle", { a0, wide });
await page.mouse.move(700, 400);
await page.mouse.wheel(120, 90);
await wait(300);
const a1 = await seenAt();
ok(Math.abs(a1[0] - a0[0] - 120) < 2 && Math.abs(a1[1] - a0[1] - 90) < 2, "two fingers that slide move the page every way", { a0, a1 });
const blank = await page.evaluate(() => { for (let y = 120; y < innerHeight - 160; y += 20) for (let x = 300; x < innerWidth - 300; x += 40) if (document.elementFromPoint(x, y).closest(".page") && ![-60, 0, 60].some((d) => [-40, 0, 40].some((e) => document.elementFromPoint(x + d, y + e).closest(".textLayer span")))) return [x, y]; }); // prettier-ignore
await page.mouse.move(...blank);
await wait(80);
const hand = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, blank);
await page.mouse.down();
await page.mouse.move(blank[0] + 70, blank[1] + 50, { steps: 5 });
const grabbed = await page.evaluate(() => document.documentElement.classList.contains("moving"));
await page.mouse.up();
const a2 = await seenAt();
ok(hand === "grab" && grabbed && Math.abs(a1[0] - a2[0] - 70) < 2 && Math.abs(a1[1] - a2[1] - 50) < 2, "with the mouse: take the page where there are no words, and move it", { hand, grabbed, a1, a2 });
ok((await page.evaluate(() => String(getSelection()))) === "", "...nothing gets selected by that");
await page.click("#zoomLevel");
await wait(500);
const [lx, ly] = await line();
await page.mouse.move(lx, ly);
await page.mouse.down();
await page.mouse.move(lx + 150, ly, { steps: 5 });
await page.mouse.up();
ok((await page.evaluate(() => String(getSelection()))).length > 4, "...and on words you still select them");
await page.mouse.click(20, 500);

// ---------- 9. full screen: only the PDF ----------
const barAt = () => page.evaluate(() => Math.round(document.getElementById("bar").getBoundingClientRect().bottom));
const state = () => sw.evaluate(async () => (await chrome.windows.getLastFocused()).state);
await page.keyboard.press("ArrowRight");
await wait(200);
await page.click("#full");
await waitFor(() => page.evaluate(() => document.documentElement.classList.contains("full")));
await page.mouse.move(700, 500);
await waitFor(async () => (await barAt()) <= 0, 4000);
const f = await page.evaluate(() => { const r = document.querySelector('.page[data-page="2"]').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(innerHeight - r.bottom), left: Math.round(r.left), right: Math.round(document.documentElement.clientWidth - r.right), w: Math.round(r.width) }; }); // prettier-ignore
ok((await state()) === "fullscreen" && (await barAt()) <= 0, "full screen: the bar is gone", [await state(), await barAt()]);
ok(f.w > 1050 && f.top >= 0 && f.bottom >= 0 && Math.abs(f.left - f.right) <= 1, "...the slide you were at fills it, whole, in the middle", f);
await page.mouse.move(700, 100);
await wait(400);
const near = await barAt();
await page.mouse.move(700, 4);
await wait(400);
const shown = await barAt();
await page.click("#zoomIn");
await wait(300);
ok(near <= 0 && shown === 48 && (await barAt()) === 48, "the mouse at the top: the bar is there, and stays while you use it", { near, shown });
await page.click("#zoomLevel");
await page.mouse.move(700, 400);
await wait(900);
ok((await barAt()) <= 0, "...and goes when you leave it", await barAt());
await page.mouse.dblclick(...(await line(2)));
await wait(700);
const inFull = await spot();
ok(inFull.note > 12 && inFull.note < 40, "...a note is beside its line there too", inFull);
await page.keyboard.press("Escape");
await wait(300);
ok((await state()) === "fullscreen", "Esc closes the note first");
await page.keyboard.press("Escape");
await waitFor(async () => (await state()) !== "fullscreen");
await wait(500);
ok((await state()) !== "fullscreen" && (await barAt()) === 48, "...then it leads out of full screen, and the bar is back", [await state(), await barAt()]);
}

// ---------- 10. your system is dark: so is the viewer ----------
{
  const light = (c) => c.match(/[\d.]+/g).slice(0, 3).reduce((a, b) => a + +b, 0) / 3;
  const look = async () => (await page.evaluate(() => [document.documentElement, document.getElementById("bar"), document.querySelector("margin-page").shadowRoot.querySelector(".card")].map((e) => getComputedStyle(e).backgroundColor))).map(light); // prettier-ignore
  const words = await page.evaluate(() => { const r = [...document.querySelectorAll(".textLayer span")].map((s) => [s, s.getBoundingClientRect()]).find(([s, r]) => /^Line/.test(s.textContent) && r.top > 60 && r.bottom < innerHeight - 40)[1]; return [r.left + 60, r.top + r.height / 2]; }); // prettier-ignore
  await page.mouse.dblclick(...words);
  await M(".card").first().waitFor();
  const day = await look();
  await page.emulateMedia({ colorScheme: "dark" });
  await wait(600);
  const night = await look();
  ok(day.every((v) => v > 200) && night.every((v) => v < 60), "the system turns dark: around the page, the bar and the note turn with it, at once", { day, night });
  await page.reload();
  await ready();
  ok(light(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)) < 60, "...and it opens dark");
  await page.emulateMedia({ colorScheme: null });
}

// ---------- 11. zoomed in, and a note needs room ----------
{
  await page.setViewportSize({ width: 1890, height: 960 });
  await wait(400);
  const at = () => page.evaluate(() => {
    const r = document.querySelector('.page[data-page="2"]').getBoundingClientRect();
    const c = document.querySelector("margin-page").shadowRoot.querySelector(".card");
    const l = [...document.querySelectorAll('.page[data-page="2"] .textLayer span')].find((s) => /^Line/.test(s.textContent)).getBoundingClientRect();
    const n = c && c.getBoundingClientRect();
    return { w: Math.round(r.width), left: Math.round(r.left), line: Math.round(l.top + l.height / 2), note: n && [Math.round(n.left - r.right), Math.round(n.width)], sx: scrollX };
  }); // prettier-ignore
  const zoomTo = async (wide) => {
    await page.click("#zoomLevel");
    await wait(400);
    const w = (await at()).w;
    await page.mouse.move(900, 400);
    for (let left = Math.log(wide / w); Math.abs(left) > 1e-6; left -= Math.sign(left) * Math.min(Math.abs(left), 0.3)) await page.evaluate((d) => document.body.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 * d, ctrlKey: true, clientX: 900, clientY: 400, bubbles: true, cancelable: true })), Math.sign(left) * Math.min(Math.abs(left), 0.3)); // prettier-ignore
    await wait(600);
    await goTo(2);
  };
  await zoomTo(1820);
  const before = await at();
  await page.mouse.dblclick(...(await line(2)));
  await wait(900);
  const open = await at();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/room.png` });
  ok(before.w > 1800 && open.note && open.note[0] > 8 && open.note[1] > 240 && open.left >= 0 && open.w > 1400, "zoomed in, page as wide as the window: it gets a little smaller, and the note is beside it, not over the words", { before, open });
  ok(Math.abs(open.line - before.line) < 6, "...the line you asked about stays where it was", { before, open });
  await page.keyboard.press("Escape");
  await wait(1300);
  const after = await at();
  ok(!after.note && Math.abs(after.w - before.w) <= 1, "...the note gone: your own zoom is back", { before, after });
  await zoomTo(4000);
  const far = await at();
  const [x, y] = await line(2);
  await page.mouse.dblclick(Math.max(60, x), y);
  await wait(900);
  ok((await at()).w === far.w, "zoomed in far: your zoom is left alone", { far, now: await at() });
  await page.keyboard.press("Escape");
}

// ---------- 12. you scroll (the bar at the side, a flick) while the page gets its own zoom back ----------
{
  const spot = () => page.evaluate(() => { for (const p of document.querySelectorAll(".page")) { const r = p.getBoundingClientRect(); if (r.bottom >= innerHeight / 2) return +(+p.dataset.page + Math.max(0, (innerHeight / 2 - r.top) / r.height)).toFixed(2); } }); // prettier-ignore
  await page.click("#zoomLevel");
  await wait(600);
  await page.mouse.move(900, 400);
  // (till the page is about as wide as the window, whatever its size: then it makes room for a note)
  const wide = await page.evaluate(() => (innerWidth * 0.95) / document.querySelector('.page[data-page="2"]').getBoundingClientRect().width);
  for (let left = Math.log(wide); left > 1e-6; left -= Math.min(left, 0.3)) await page.evaluate((d) => document.body.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 * d, ctrlKey: true, clientX: 900, clientY: 400, bubbles: true, cancelable: true })), Math.min(left, 0.3)); // prettier-ignore
  await wait(600);
  await goTo(2);
  await page.mouse.dblclick(...(await line(2)));
  await wait(900);
  const small = await zoom();
  const was = await spot();
  // (from the first moment of the glide: a flick over a few pages)
  const flick = page.evaluate(() => new Promise((done) => {
    const pages = document.querySelector(".page").parentElement;
    let n = 0;
    (function each() { if (n || pages.style.transform) { if (n++ === 12) return done(true); scrollBy({ top: 200, behavior: "instant" }); } requestAnimationFrame(each); })();
  })); // prettier-ignore
  await page.keyboard.press("Escape");
  await Promise.race([flick, wait(5000)]);
  const there = await spot();
  await wait(900);
  const [after, own] = [await spot(), await zoom()];
  ok(own > small && there > was + 1 && Math.abs(after - there) < 0.35, "a note closes, and you scroll while the page gets its own zoom back: you stay where you went", { was, there, after, small, own });
}

// ---------- 13. two lines close together: one even tint ----------
{
  await page.click("#zoomLevel");
  await wait(400);
  await goTo(40);
  await wait(300);
  await page.mouse.dblclick(...(await page.evaluate(() => { const r = [...document.querySelectorAll('.page[data-page="40"] .textLayer span')].find((s) => /^Close lines/.test(s.textContent)).getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; }))); // prettier-ignore
  await wait(700);
  const b = await page.evaluate(() => [...document.querySelectorAll(".band.on")].map((x) => x.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  ok(b.length === 2 && b[0][1] - b[1][0] < 0.6 && b[1][0] - b[0][1] < 3, "two lines close together have one even tint: no darker stripe where they meet", b);
}

await ctx.close();
server.close();
process.exit(process.exitCode || 0);
