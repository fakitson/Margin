// Share findings as a link: Copy link on the share page puts the notes inside the link itself,
// and the website's page (docs/share.html) shows them in any browser, without Margin. Nothing you
// left out is in it, nothing is sent anywhere, and a link made by someone with bad ideas can't do
// anything but show text. Run: node test/e2e-share-link.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-link-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });
const ok = (c, m, detail) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c && detail !== undefined) console.log(`      ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700)}`);
  if (!c) process.exitCode = 1;
};

// The website: docs/ at fakitson.github.io/Margin/, as GitHub Pages serves it. Any other site: noted.
const asked = [];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2" };
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  if (!req.url.endsWith("/icon.png")) asked.push(`${req.headers.host}${req.url}`);
  const f = path.join(ext, "docs", decodeURIComponent(req.url.split("?")[0]).replace(/^\/Margin\//, ""));
  if (!/^fakitson\.github\.io/.test(req.headers.host) || !req.url.startsWith("/Margin/") || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404), res.end();
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const net = ["--no-proxy-server", `--host-resolver-rules=MAP fakitson.github.io:443 ${to},MAP *.example:443 ${to},MAP example.com:443 ${to},MAP * ~NOTFOUND`, "--ignore-certificate-errors"];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-link-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1100, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, ...net],
});
const other = await chromium.launch({ channel: "chromium", args: net }); // a groupmate's browser: no Margin in it
const mate = await other.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1100, height: 900 } });

const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
const CONV = "aaaaaaaa-2222-4222-8222-222222222222";
const KEY = `margin:claude:${CONV}`;
const turns = (q, a) => [{ q, a }];
const words = Array.from({ length: 1400 }, (_, i) => `w${((i * 7919) % 100003).toString(36)}`).join(" ");
await sw.evaluate((seed) => chrome.storage.local.set(seed), {
  syncOn: false,
  [KEY]: {
    chatTitle: "Beam bending",
    url: `https://claude.ai/chat/${CONV}`,
    updated: Date.now(),
    notes: [
      { id: "b1", title: "My secret worry", quote: "will I fail?", createdAt: 1e12, turns: turns("Will I fail this?", "No. A private answer.") },
      { id: "b2", title: "Why the deflection grows as L³", quote: "δ = PL³/3EI", importance: "key", createdAt: 2e12, turns: turns("Why the cube?", "It adds up along the beam: $\\delta = \\dfrac{PL^3}{3EI}$.\n\n- **twice** as long\n- eight times as far, see [the table](https://example.com/beams)") },
      { id: "b3", title: "الانحناء 梁 🙂", quote: "a < b & c", createdAt: 3e12, turns: turns("ما هو؟", "الانحناء هو `x<y>` 梁。") },
    ],
  },
  "margin:claude:cccccccc-2222-4222-8222-222222222222": { chatTitle: "Long line", updated: 1, notes: [{ id: "q1", title: "Long line", quote: `${"some words of a long line ".repeat(30)}and the very end.`, createdAt: 1, turns: turns("What?", "This.") }] },
  "margin:claude:bbbbbbbb-2222-4222-8222-222222222222": { chatTitle: "Long", updated: 1, notes: [{ id: "l1", title: "Long", quote: "", createdAt: 1, turns: turns("All?", words) }] },
});

const shareOf = async (key) => {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/src/share.html#${encodeURIComponent(key)}`);
  await p.waitForSelector(".f");
  await p.evaluate(() => {
    navigator.clipboard.write = async (items) => {
      window.__copied = { text: await (await items[0].getType("text/plain")).text(), html: await (await items[0].getType("text/html")).text() };
    };
  });
  return p;
};
const copy = async (p) => {
  await p.evaluate(() => (window.__copied = null));
  await p.locator("#link").click({ timeout: 4000 }).catch(() => {});
  await p.waitForFunction(() => window.__copied, null, { timeout: 4000 }).catch(() => {});
  return (await p.evaluate(() => window.__copied)) || { text: "", html: "" };
};

// 1) Copy link: the notes you left in, in the link itself
const sp = await shareOf(KEY);
await sp.locator(".f").nth(0).locator(".tick").click(); // the private one stays yours
await sp.locator("#title").fill('Beams <b> & "co"');
const link = await copy(sp);
ok(/^https:\/\/fakitson\.github\.io\/Margin\/share\.html#1[\w-]+z$/.test(link.text), "Copy link: a link to Margin's website, with nothing in it a chat app could trip over", link.text.slice(0, 200));
ok(link.html.startsWith(`<a href="${link.text}">`) && link.html.endsWith(">Beams &lt;b&gt; &amp; &quot;co&quot;</a>"), "...in a document: the title, as a link", link.html.slice(-120));
ok((await sp.locator("#said").innerText()) === "Link copied. Whoever has it can read these 2 notes.", "...saying who can read it", await sp.locator("#said").innerText());
await sp.screenshot({ path: path.join(out, "share-link-bar.png") });
const inside = await sp.evaluate(async (u) => JSON.stringify(await MarginShareLink.open(new URL(u).hash)), link.text);
ok(inside.includes("Why the cube?") && !/secret|private answer|fail/i.test(inside) && !inside.includes(CONV), "what you unticked isn't in it, nor your chat's address", inside);

// 2) A groupmate opens it, without Margin
const errors = [];
const mp = await mate.newPage();
mp.on("pageerror", (e) => errors.push(String(e)));
mp.on("console", (m) => m.type() === "error" && errors.push(m.text()));
asked.length = 0;
await mp.goto(link.text || "about:blank");
await mp.waitForSelector(".f", { timeout: 5000 }).catch(() => {});
const text = async (sel) => (await mp.locator(sel).allInnerTexts()).join(" | ");
ok((await text("h1")) === 'Beams <b> & "co"' && (await mp.title()) === 'Beams <b> & "co" · Margin', "a groupmate without Margin opens it: your title", await text("h1"));
ok((await text("h2")) === "1. Why the deflection grows as L³ ★ | 2. الانحناء 梁 🙂" && (await text(".q")) === "δ = PL³/3EI | a < b & c" && (await text(".ask")) === "Why the cube? | ما هو؟", "...each note: its title, the line, the question, in any language", [await text("h2"), await text(".q"), await text(".ask")]);
ok((await mp.locator(".a .katex").count()) === 1 && !/\$/.test(await text(".a")) && (await text(".a strong")) === "twice" && (await text(".a code")) === "x<y>", "...and the answer, its formula typeset", await text(".a"));
ok(await mp.evaluate(async () => (await document.fonts.ready, [...document.fonts].some((f) => f.status === "loaded" && /KaTeX/.test(f.family)))), "...in the right font");
ok(/^From a chat with Claude · /.test(await text("#sub")) && (await text("#by")) === "Shared by someone who uses Margin. Not written or checked by Margin.", "...where it's from, and who it isn't by", [await text("#sub"), await text("#by")]);
ok(asked.length > 3 && asked.every((u) => /^fakitson\.github\.io(:\d+)?\/Margin\/[\w./-]*$/.test(u)), "the page asks only Margin's website for its own files, and the notes aren't in what it asks", asked.filter((u) => !/^fakitson/.test(u) || u.length > 90));
ok(!errors.length, "...without an error", errors);
await mp.screenshot({ path: path.join(out, "share-link-page.png") });
await mp.setViewportSize({ width: 360, height: 700 });
ok(await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "it fits a phone");
await mp.screenshot({ path: path.join(out, "share-link-phone.png") });

// 3) A link cut short, an empty one, and another one opened in the same tab
const at = async (hash) => {
  await mp.evaluate((h) => (location.hash = h), hash);
  await mp.waitForTimeout(300);
  return { h: await text("h1"), n: await mp.locator(".f").count(), sub: await text("#sub") };
};
const make = (d, notes) => sp.evaluate(async ([d, notes]) => new URL(await MarginShareLink.pack(d, notes)).hash, [d, notes]);
const good = new URL(link.text || "https://x/#").hash;
for (const [name, h] of [["cut short", good.slice(0, -40)], ["cut in the middle, with a z", `${good.slice(0, 60)}z`], ["not ours", "#1abcz"], ["of another kind", `#2${good.slice(2)}`]]) {
  const r = await at(h);
  ok(r.h === "This link is cut off" && r.n === 0 && r.sub === "Ask for it again, and copy all of it." && !(await mp.locator("#by").isVisible()), `a link ${name}: it says so, and what to do`, r);
}
ok((await at("")).h === "No notes in this link", "no notes in it: it says so");
ok((await at(good)).n === 2, "the whole link in the same tab: the notes are there");
ok((await at(`${good}.`)).n === 2, "a full stop after it, taken along from the message, doesn't matter");

ok((await at(`${good}_`)).n === 2 && (await at(`${good}-`)).n === 2, "...nor an underscore, from a link in italics");
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const changed = await sp.evaluate(async ([h, abc]) => {
  let shown = 0;
  for (let i = 2; i < h.length - 1; i += 3) if (await MarginShareLink.open(h.slice(0, i) + abc[(abc.indexOf(h[i]) + 32) % 64] + h.slice(i + 1))) shown++;
  return shown;
}, [good, letters]);
ok(changed === 0, "a link damaged on its way never shows other words", `${changed} opened`);
const tall = await make({ title: "Tall", from: "", day: "" }, Array.from({ length: 40 }, () => ({ title: "a", q: "b", a: "c" })));
await at(tall);
await mp.evaluate(() => scrollTo(0, 2000));
await at(await make({ title: "Tall too", from: "", day: "" }, Array.from({ length: 40 }, () => ({ title: "c", q: "b", a: "a" }))));
ok((await text("h1")) === "Tall too" && (await mp.evaluate(() => scrollY)) === 0, "another link in the same tab starts at the top");

// 4) A link made by someone with bad ideas: it's shown as text, nothing runs, nothing is fetched
const bad = '<img src=x onerror="window.__bad=1"><script>window.__bad=1</script><svg onload="window.__bad=1">';
const evil = await make({ title: bad, from: bad, day: bad }, [
  { title: bad, quote: `\`${bad}\` ${bad}`, q: bad, a: `${bad}\n\n\`\`\`html\n${bad}\n\`\`\`\n\n[tap](javascript:window.__bad=1) ![p](https://evil.example/p.png) <javascript:window.__bad=1> $\\href{javascript:window.__bad=1}{x}$ $\\includegraphics{https://evil.example/q.png}$ $\\htmlStyle{background:url(https://evil.example/r.png)}{x}$ [q](https://a.example/"onclick="window.__bad=1)` },
  { title: 5, quote: { a: 1 }, q: null, a: ["x"] },
]);
asked.length = 0;
const e = await at(evil);
await mp.waitForTimeout(500);
const found = await mp.evaluate(() => ({
  ran: window.__bad,
  tags: [...document.querySelectorAll("#list img, #list script, #list iframe, #list object, #list form, #list svg[onload], h1 *, #sub *")].map((x) => x.outerHTML.slice(0, 80)),
  on: [...document.querySelectorAll("*")].flatMap((x) => [...x.attributes].filter((a) => /^on/i.test(a.name)).map((a) => a.name)),
  links: [...document.querySelectorAll("#list a")].map((a) => a.protocol).filter((p) => !/^https?:$/.test(p)),
}));
ok(e.n === 2 && !found.ran && !found.tags.length && !found.on.length && !found.links.length, "a link made with bad ideas: only text, nothing runs", { n: e.n, ...found });
ok(!asked.length, "...and nothing is fetched", asked);
// (the line that says it isn't Margin's stays in sight, whatever the link holds)
const inSight = () =>
  mp.evaluate(() => {
    const by = document.getElementById("by");
    const r = by.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && [0.1, 0.3, 0.5, 0.9].every((x) => [0.3, 0.7].every((y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) === by));
  });
await mp.setViewportSize({ width: 1100, height: 900 });
const cover = await make({ title: "x", from: "y", day: "z" }, ["1em", "3em", "5em", "7em"].map((h) => ({ title: "a", quote: `$\\smash{\\kern-0.8em\\textcolor{#fffefb}{\\rule[${h}]{60em}{9em}}}$`, q: "q", a: "a" })));
ok((await at(cover)).n === 4 && (await inSight()), "a formula drawn over “Not written by Margin” doesn't cover it");
await at(await make({ title: "long ".repeat(1500), from: "from ".repeat(900), day: "d".repeat(4000) }, [{ title: "a", a: "b" }]));
ok(await inSight(), "...nor does an endless title push it away");
const bomb = await make({ title: "x", from: "", day: "" }, [{ title: "a", a: "a".repeat(5e6) }]);
ok((await at(bomb)).n === 0, "a small link that unfolds to millions of letters isn't shown", bomb.length);

// What you see is what you share: a long line shows whole
const whole = await shareOf("margin:claude:cccccccc-2222-4222-8222-222222222222");
const wl = await copy(whole);
await at(new URL(wl.text || "https://x/#").hash);
ok(/the very end\.$/.test(await whole.locator(".q").innerText()) && /the very end\.$/.test(await text(".q")), "a long line you highlighted shows whole, here and there: you see what you share");

// 5) A very long one still works, and says some apps may cut it
const lp = await shareOf("margin:claude:bbbbbbbb-2222-4222-8222-222222222222");
await lp.locator(".whole").click();
const long = await copy(lp);
ok(long.text.length > 4000 && (await lp.locator("#said").innerText()) === "Link copied. It's long, some apps cut it. Fewer notes make it shorter.", "a long link says so", [long.text.length, await lp.locator("#said").innerText()]);
ok((await at(new URL(long.text || "https://x/#").hash)).n === 1 && (await text(".a")).trim() === words, "...and opens whole");
await lp.locator(".tick").click();
ok(await lp.locator("#link").isDisabled(), "nothing left in: no link to copy");

// 6) The website itself. A phone can't run Margin: it gets the tall video and a button that sends the link to your
// computer, a computer the download. Only the video that shows is loaded.
const homePage = "file://" + path.join(here, "../docs/index.html");
for (const [name, o, wants] of [
  ["a phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, ["demo-tall.mp4", "send"]],
  ["a computer", { viewport: { width: 1280, height: 800 } }, ["demo.mp4", "get"]],
  ["a small window on a computer", { viewport: { width: 560, height: 800 } }, ["demo-tall.mp4", "get"]],
]) {
  const c = await other.newContext(o);
  const p = await c.newPage();
  const wrong = [];
  p.on("pageerror", (e) => wrong.push(e.message));
  await p.goto(homePage);
  await p.waitForTimeout(600);
  const s = await p.evaluate(() => ({
    videos: [...document.querySelectorAll("video[src]")].map((v) => v.getAttribute("src")).join(),
    button: [...document.querySelectorAll(".btn.main")].filter((b) => b.offsetParent).map((b) => b.classList[2]).join(),
    fits: document.documentElement.scrollWidth <= innerWidth,
    dead: [...document.querySelectorAll("a[href^='#']")].filter((a) => !document.querySelector(a.getAttribute("href"))).length,
    files: [...document.querySelectorAll("img, video")].flatMap((e) => [e.getAttribute("src"), e.getAttribute("poster"), e.dataset.src]).filter(Boolean),
  }));
  const gone = s.files.filter((f) => !fs.existsSync(path.join(here, "../docs", f)));
  ok(s.videos === wants[0] && s.button === wants[1] && s.fits && !s.dead && !gone.length && !wrong.length, `the website on ${name}: ${wants.join(" and ")}, nothing missing`, { ...s, gone, wrong });
  await c.close();
}
await other.close();
await ctx.close();
server.close();
