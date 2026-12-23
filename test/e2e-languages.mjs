// Margin in languages that aren't written like English (mocked, offline), in a chat and on websites:
//  - Japanese, Chinese, Korean: while a word is still being put together, Enter and Esc are about
//    that word. They never send half a question, and never close the box
//  - Arabic, Hebrew: titles, questions and answers read from right to left, their numbers, quotes and
//    tables stand on the right, and formulas and Margin's own buttons still read from left to right
//  - languages that write no spaces: their titles are kept, a sentence isn't taken for a term, an
//    article is long enough to be offered a summary
//  - a double-click takes one sentence, wherever that language ends it
// Run: node test/e2e-languages.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "..");
// (a copy of Margin with "every website" already allowed: a test can't click the browser's own prompt)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-lang-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = manifest.optional_host_permissions;
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${c || extra === undefined ? "" : ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})`}`);
  if (!c) process.exitCode = 1;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; ; await pause(60)) {
    const v = await fn();
    if (v || Date.now() > end) return v;
  }
};

// ---------- what the AI says, and the pages ----------
const ANSWER = {
  ar: "لأن الحمل يثني الكمرة إلى الأسفل، فيُشدّ وجهها العلوي. حسب الاصطلاح يكون العزم **سالبًا** ($M < 0$).\n\n1. احسب ردود الأفعال أولًا.\n2. استخدم `a - b` كما هو.\n\n> TCP هو بروتوكول موثوق.\n\n| الحمل | الهبوط |\n| --- | --- |\n| ثقيل | كبير |\n\nSubject: هندسة إنشائية\nNote title: لماذا العزم سالب",
  ja: "荷重で梁が下にたわむため、上側が**引っ張られ**、下側が圧縮されます。\n\nSubject: 構造力学\nNote title: モーメントが負になる理由",
  zh: "荷载使梁向下弯曲，上侧**受拉**，下侧受压，所以力矩为负。\n\nSubject: 结构力学\nNote title: “力矩为负的原因”。",
  en: "The load bends the beam down, so its top is in **tension**.\n\nSubject: Structures\nNote title: Why it's negative",
};
let says = "en";
const CHAT = {
  ar: ["<p>لنحسب عزم الانحناء عند الركيزة A.</p>", "<h3>الخطوة 1: ردود الأفعال</h3>", "<p>عزم الانحناء عند الركيزة سالب لأن الكمرة تتقوس إلى الأعلى فوقها، ولذلك نضع حديد التسليح في الأعلى.</p>", "<ul><li>العزم الأقصى عند الركيزة.</li></ul>"],
  zh: ["<p>我们来计算支座A处的弯矩。</p>", "<h3>力矩</h3>", "<p>支座处的弯矩为负，因为梁在支座上方向上拱起，所以钢筋放在上侧。</p>", "<ul><li>最大弯矩出现在支座处。</li></ul>"],
};
const PAGE = (lang, dir, title, body, head = "") => `<!doctype html><html lang="${lang}"${dir ? ` dir="${dir}"` : ""}><head><meta charset="utf-8"><title>${title}</title>${head}<style>body{font:16px/1.7 sans-serif;margin:0;background:#fff;color:#202122}main{max-width:700px;margin:40px 330px 900px 330px}h1{font-weight:400}</style></head><body><main>${body}</main></body></html>`;
const PAGES = {
  "ar.wiki.example": PAGE("ar", "rtl", "المد والجزر", '<h1>المد والجزر</h1><p id="tide">المد والجزر هما ارتفاع وانخفاض مستوى سطح البحر الناتج عن قوى الجاذبية. هل يحدث المد مرتين في اليوم؟ نعم، في معظم السواحل يحدث المد العالي مرتين كل يوم تقريبًا. ويتأخر كل يوم نحو خمسين دقيقة عن اليوم السابق.</p><p>عندما تصطف الشمس والقمر والأرض يكون المد في أعلى مستوياته.</p>'),
  "ur.wiki.example": PAGE("ur", "rtl", "مدوجزر", '<h1>مدوجزر</h1><p id="tide">سمندر کی سطح کا باقاعدگی سے بڑھنا اور گھٹنا مدوجزر کہلاتا ہے۔ یہ چاند اور سورج کی کشش کی وجہ سے ہوتا ہے۔ زیادہ تر ساحلوں پر دن میں دو بار پانی چڑھتا ہے۔</p>'),
  "hi.wiki.example": PAGE("hi", "", "ज्वार-भाटा", '<h1>ज्वार-भाटा</h1><p id="tide">समुद्र के जल स्तर का नियमित रूप से ऊपर उठना और नीचे गिरना ज्वार-भाटा कहलाता है। यह चंद्रमा और सूर्य के गुरुत्वाकर्षण के कारण होता है। अधिकांश तटों पर दिन में दो बार ज्वार आता है।</p>'),
  "zh.news.example": PAGE("zh", "", "潮汐为什么每天推迟", `<article><h1>潮汐为什么每天推迟</h1><p id="tide">潮汐是海水在月球和太阳引力作用下产生的周期性涨落现象。大多数海岸每天会出现两次涨潮和两次落潮。因为月球绕地球运行，所以每天的涨潮时间会推迟大约五十分钟。</p>${"<p>渔民和航海者很早就学会了利用潮汐来安排出海和靠岸的时间，他们把每天的变化记在表格里，一代一代地传下来。</p>".repeat(4)}</article>`, '<meta property="og:type" content="article">'),
};

// ---------- a browser with Margin, and stand-ins for claude.ai and the pages ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-lang-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const asked = []; // what claude.ai was asked
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, "https://x").pathname;
  const json = (obj) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  const html = (t) => (res.writeHead(200, { "content-type": "text/html; charset=utf-8" }), res.end(t));
  if (PAGES[host]) return html(PAGES[host]);
  if (host !== "claude.ai") return res.writeHead(404), res.end("{}");
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    return res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" }), res.end(fs.readFileSync(f));
  }
  if (!p.startsWith("/api/")) return html(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8"));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    if (p === "/api/organizations") return json([{ uuid: "org-1", capabilities: ["chat"] }]);
    if (req.method === "POST" && p.endsWith("/chat_conversations")) return json({ uuid: JSON.parse(raw).uuid, name: JSON.parse(raw).name });
    if (!p.endsWith("/completion")) return json({});
    asked.push(JSON.parse(raw).prompt);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(event("message_start", { message: { uuid: `a-${asked.length}`, model: "claude-haiku-5-5" } }));
    for (const t of ANSWER[says].match(/[\s\S]{1,14}/gu)) {
      res.write(event("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } }));
      await pause(8);
    }
    res.end(event("message_stop", {}));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const to = `127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-lang-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=${["claude.ai", "api.github.com", ...Object.keys(PAGES)].map((h) => `MAP ${h}:443 ${to}`).join(",")},MAP * ~NOTFOUND`],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
await pause(1000);
await sw.evaluate(() => chrome.storage.local.set({ web: true, onboarded: true }));
await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length));

// ---------- helpers ----------
// a page of a chat (its answer in that language) or a website
let chats = 0;
async function openChat(lang) {
  const page = await ctx.newPage();
  await page.goto(`https://claude.ai/chat/${++chats}1111111-2222-4333-8444-555555555555`);
  await page.evaluate(([html, rtl]) => {
    const a = document.querySelector(".font-claude-response");
    a.innerHTML = html;
    if (rtl) a.dir = "rtl";
    document.querySelectorAll(".font-claude-response:not(#answer)").forEach((e) => e.remove());
  }, [CHAT[lang].join(""), lang === "ar"]);
  await page.waitForFunction(() => !!document.querySelector("margin-notes"));
  await pause(900);
  return page;
}
async function openSite(host) {
  const page = await ctx.newPage();
  await page.goto(`https://${host}/wiki/Tide`);
  await page.waitForFunction(() => !!document.querySelector("margin-page"), null, { timeout: 8000 });
  await pause(500);
  return page;
}
// double-click on a word of the page
async function dbl(page, sel, word) {
  const at = await page.evaluate(([sel, word]) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(word));
    const walk = document.createTreeWalker(el, 4);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.data.indexOf(word);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + word.length);
      const b = r.getClientRects()[0];
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }
  }, [sel, word]);
  await page.mouse.move(at.x, at.y);
  await page.mouse.dblclick(at.x, at.y);
  await pause(400);
}
const HOST = "margin-notes, margin-page";
const inMargin = (page, fn, arg) => page.evaluate(`(${fn})(document.querySelector(${JSON.stringify(HOST)}).shadowRoot, ${JSON.stringify(arg === undefined ? null : arg)})`);
const boxOpen = (page) => inMargin(page, (s) => !!s.querySelector(".card.composer textarea, .card.asking .field input"));
const boxText = (page) => inMargin(page, (s) => (s.querySelector(".card.composer textarea, .card.asking .field input") || {}).value);
const answered = (page, n = 1) => until(() => inMargin(page, (s, n) => [...s.querySelectorAll(".card:not(.busy) .turns .a")].filter((e) => e.textContent.length > 12).length >= n && !s.querySelector(".card.busy"), n));
const quote = (page) => inMargin(page, (s) => (s.querySelector(".card.asking .quote, .card.composer .quote") || {}).textContent);
const buttons = (page) => inMargin(page, (s) => [...s.querySelectorAll(".card.asking .more button")].map((b) => b.textContent.trim()));
// A word on its way (an input method's), and a key pressed meanwhile, as on a Mac: the key keeps its
// name, its code is 229, and the browser itself says "isComposing".
async function composingWith(page, text, key, run) {
  const cdp = await ctx.newCDPSession(page);
  await page.evaluate(() => {
    window.__keys = [];
    window.__heard = window.__heard || (addEventListener("keydown", (e) => window.__keys.push([e.key, e.isComposing]), true), true);
  });
  await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  const how = { key, code: key, windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 };
  await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...how });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...how });
  await pause(250);
  const keys = await page.evaluate(() => window.__keys);
  const out = await run();
  await cdp.detach();
  return { keys, out };
}
const commit = async (page, text) => {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Input.insertText", { text }); // (the word is chosen)
  await cdp.detach();
  await pause(80);
};

try {
  // ---------- 1. a word that's still being put together ----------
  says = "zh";
  const chat = await openChat("zh");
  await dbl(chat, ".font-claude-response p", "弯矩为负");
  let r = await composingWith(chat, "weishenme", "Enter", async () => ({ sent: asked.length, open: await boxOpen(chat) }));
  ok(r.keys.some(([k, c]) => k === "Enter" && c), "(the browser says a word is still being put together)", r.keys);
  ok(r.out.sent === 0 && r.out.open, "in a chat, the Enter that chooses a word doesn't send the question", r.out);
  r = await composingWith(chat, "weishenme", "Escape", () => boxOpen(chat));
  ok(r.out, "...and the Esc that gives a word up doesn't close the question box");
  await commit(chat, "为什么");
  ok((await boxText(chat)) === "为什么", "...the word is in the box", await boxText(chat));
  await chat.keyboard.press("Enter");
  await answered(chat);
  ok(asked.length === 1 && asked[0].includes("为什么") && !/weishenme/.test(asked[0]), "...and the next Enter sends the whole question", asked.length);
  // the follow-up
  await chat.locator("margin-notes .card .foot input").click();
  r = await composingWith(chat, "liru", "Enter", async () => ({ sent: asked.length, typed: await inMargin(chat, (s) => s.querySelector(".card .foot input").value) }));
  ok(r.out.sent === 1 && r.out.typed === "liru", "the same in a note's follow-up field", r.out);
  await commit(chat, "例如？");
  await chat.keyboard.press("Enter");
  await answered(chat, 2);
  ok(asked.length === 2 && asked[1].includes("例如？"), "...where the next Enter sends it", asked.length);
  // the search of the notes list
  await sw.evaluate(async () => {
    // (the list has a search once there are enough notes: a few more on the same line)
    const all = await chrome.storage.local.get(null);
    const [key, rec] = Object.entries(all).find(([, v]) => v && Array.isArray(v.notes) && v.notes.length);
    const n = rec.notes[0];
    await chrome.storage.local.set({ [key]: { ...rec, updated: Date.now(), notes: [n, ...Array.from({ length: 9 }, (_, i) => ({ ...n, id: `more${i}`, title: `笔记 ${i + 1}`, updated: Date.now() }))] } });
  });
  await pause(900);
  await chat.locator("margin-notes .mb-pill").click();
  await pause(500);
  const search = chat.locator("margin-notes .mb-search input");
  if (await search.isVisible().catch(() => false)) {
    await search.click();
    r = await composingWith(chat, "biji", "Escape", () => inMargin(chat, (s) => ({ open: !!s.querySelector(".mb-bar.mb-open"), still: s.activeElement === s.querySelector(".mb-search input") })));
    ok(r.out.open && r.out.still, "in the notes list's search, Esc gives up the word, not the search", r.out);
    r = await composingWith(chat, "biji", "Enter", () => inMargin(chat, (s) => ({ open: !!s.querySelector(".mb-bar.mb-open"), still: s.activeElement === s.querySelector(".mb-search input") })));
    ok(r.out.open && r.out.still, "...and Enter chooses it, instead of going to the first note", r.out);
  } else ok(false, "the notes list has a search field with 10 notes");
  await chat.close();

  // ---------- 2. titles and terms without spaces ----------
  const saved = () => sw.evaluate(async () => Object.values(await chrome.storage.local.get(null)).filter((v) => v && Array.isArray(v.notes)).flatMap((v) => v.notes.map((n) => ({ title: n.title, subject: n.subject, q: n.turns[0] && n.turns[0].q, quote: n.quote }))));
  ok((await saved()).some((n) => n.title === "力矩为负的原因" && n.subject === "结构力学"), "a Chinese title is kept (it has no spaces, but five words), without its quotes and full stop", (await saved()).map((n) => n.title).slice(0, 3));
  const zh = await openChat("zh");
  await dbl(zh, ".font-claude-response p", "弯矩为负");
  await zh.keyboard.press("Enter");
  await answered(zh);
  ok(/Explain this\./.test(asked[asked.length - 1]) && !/What does this mean here\?/.test(asked[asked.length - 1]), "just Enter on a Chinese sentence asks to explain it, as on an English one");
  await dbl(zh, ".font-claude-response h3", "力矩");
  await zh.keyboard.press("Enter");
  await answered(zh, 2);
  ok(/What does this mean here\?/.test(asked[asked.length - 1]), "...and on a single word, what it means");
  await zh.close();

  // ---------- 3. a chat in Arabic ----------
  says = "ar";
  const ar = await openChat("ar");
  await dbl(ar, ".font-claude-response p", "الركيزة سالب");
  await ar.keyboard.type("لماذا هو سالب؟");
  await pause(200);
  // where letters are on screen
  const box = await inMargin(ar, (s) => {
    const card = s.querySelector(".card.composer");
    const q = card.querySelector(".quote");
    const c = getComputedStyle(q);
    return { typed: getComputedStyle(card.querySelector("textarea")).direction, quote: c.direction, line: [c.borderLeftWidth, c.borderRightWidth].join(" ") };
  });
  ok(box.typed === "rtl" && box.quote === "rtl" && box.line === "0px 2px", "in the question box, your Arabic question and the line it's about start at the right", box);
  await ar.keyboard.press("Enter");
  await answered(ar);
  await ar.locator("margin-notes .card .turns .a").first().click(); // (its buttons show while you're in it)
  await pause(600);
  const reads = (page) => inMargin(page, (s) => {
    const card = [...s.querySelectorAll(".card")].find((c) => c.querySelector(".turns .a"));
    const span = (node, a, b) => {
      const r = document.createRange();
      r.setStart(node, a);
      r.setEnd(node, b);
      return r.getBoundingClientRect();
    };
    const texts = (el) => {
      const out = [];
      if (!el) return out;
      const walk = document.createTreeWalker(el, 4);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.trim()) out.push(n);
      return out;
    };
    const A = card.querySelector(".turns .a");
    const area = A.getBoundingClientRect();
    const title = texts(card.querySelector(".title"))[0];
    const first = texts(A)[0];
    const formula = texts(A.querySelector(".katex-html"));
    const m = formula.find((n) => n.data.includes("M"));
    const zero = formula.find((n) => n.data.includes("0"));
    const [h1, h2] = [...A.querySelectorAll("th")].map((e) => e.getBoundingClientRect());
    const more = [...card.querySelectorAll(".more button")]
      .filter((b) => b.offsetWidth) // (*Read big* shows only when it's of use)
      .map((b) => texts(b).find((n) => n.data.trim().length > 3))
      .filter(Boolean)
      .map((t) => span(t, 0, 1).left < span(t, t.data.trimEnd().length - 1, t.data.trimEnd().length).left);
    const [li] = texts(A.querySelector("li"));
    return {
      title: Math.round(area.right - span(title, 0, 1).right),
      first: Math.round(area.right - span(first, 0, 1).right),
      numbers: li ? Math.round(area.right - span(li, 0, 1).right) : -1,
      columns: !!h2 && h1.left > h2.left,
      formula: !!m && !!zero && span(m, 0, 1).left < span(zero, 0, 1).left,
      buttons: more.every(Boolean) && more.length > 1,
      card: getComputedStyle(card).direction,
    };
  });
  let at = await reads(ar);
  ok(at.title <= 2 && at.first <= 2, "the note's title and answer start at its right edge", at);
  ok(at.numbers >= 18 && at.columns, "...with the numbers of a list, and a table's first column, on the right", at);
  ok(at.formula && at.buttons && at.card === "ltr", "...while formulas and Margin's own buttons read from left to right", at);
  const covers = (page) => inMargin(page, (s) => {
    // pointing at the note: do its buttons come over the beginning of the title?
    const card = [...s.querySelectorAll(".card")].find((c) => c.querySelector(".turns .a"));
    const t = document.createRange();
    t.selectNodeContents(card.querySelector(".title"));
    const words = t.getBoundingClientRect();
    const hbs = card.querySelector(".hbs");
    const b = hbs.getBoundingClientRect();
    return { shown: getComputedStyle(hbs).opacity, over: Math.round(Math.max(0, Math.min(b.right, words.right) - Math.max(b.left, words.left))) };
  });
  await ar.locator("margin-notes .card .head").first().hover();
  await pause(400);
  let over = await covers(ar);
  ok(over.shown === "1" && over.over === 0, "pointing at it, the buttons come up at the end of the title, not over its beginning", over);
  await ar.locator("margin-notes .mb-pill").click();
  await pause(600);
  const row = await inMargin(ar, (s) => {
    const it = s.querySelector(".mb-item");
    const right = (el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().right;
    };
    const main = it.querySelector(".mb-main").getBoundingClientRect();
    return { title: Math.round(main.right - right(it.querySelector(".mb-q"))), under: Math.round(main.right - right(it.querySelector(".mb-quote"))), way: getComputedStyle(it.querySelector(".mb-q")).direction };
  });
  ok(row.way === "rtl" && row.title >= 8 && row.title <= 16 && Math.abs(row.title - row.under) <= 6, "in the notes list, the title and its line start at the right, one under the other", row);
  await ar.close();

  // ---------- 4. a website that reads from right to left ----------
  const web = await openSite("ar.wiki.example");
  await dbl(web, "#tide", "السواحل");
  ok((await quote(web)) === "نعم، في معظم السواحل يحدث المد العالي مرتين كل يوم تقريبًا.", "a double-click takes one Arabic sentence: it begins after the ؟ before it, and ends at its own full stop", await quote(web));
  const own = await inMargin(web, (s) => {
    const b = [...s.querySelectorAll(".card.asking .more button")].find((e) => /true/.test(e.textContent));
    const n = b.firstChild;
    const at = (i) => {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      return r.getBoundingClientRect().left;
    };
    return { text: n.data, order: at(0) < at(n.data.length - 1), box: getComputedStyle(s.querySelector(".card.asking")).direction };
  });
  ok(own.order && own.box === "ltr", "Margin's own buttons read from left to right there: “Is that true?”, not “?Is that true”", own);
  await web.keyboard.type("كم مرة؟");
  await web.keyboard.press("Enter");
  await answered(web);
  await pause(700); // (formulas come a moment later on a website)
  await web.mouse.move(700, 850);
  await pause(300);
  at = await reads(web);
  ok(at.title <= 2 && at.first <= 2 && at.numbers >= 18 && at.columns, "a note there reads as it does beside a chat, from right to left", at);
  ok(at.formula && at.buttons, "...with its formula and buttons the right way round", at);
  await web.locator("margin-page .card .head").first().hover();
  await pause(400);
  over = await covers(web);
  ok(over.shown === "1" && over.over === 0, "...and its buttons beside the title, not over it", over);
  await web.close();
  says = "en";
  for (const [host, word, want] of [
    ["ur.wiki.example", "سورج", "یہ چاند اور سورج کی کشش کی وجہ سے ہوتا ہے۔"],
    ["hi.wiki.example", "सूर्य", "यह चंद्रमा और सूर्य के गुरुत्वाकर्षण के कारण होता है।"],
    ["zh.news.example", "海岸", "大多数海岸每天会出现两次涨潮和两次落潮。"],
  ]) {
    const site = await openSite(host);
    await dbl(site, "#tide", word);
    ok((await quote(site)) === want, `one sentence in ${{ ur: "Urdu", hi: "Hindi", zh: "Chinese" }[host.slice(0, 2)]} too`, await quote(site));
    if (host === "zh.news.example") {
      // Esc in the middle of a word used to close the box, and what you had typed with it
      await commit(site, "为什么");
      r = await composingWith(site, "ne", "Escape", async () => ({ open: await boxOpen(site), typed: await boxText(site) }));
      ok(r.out.open && /为什么/.test(r.out.typed), "on a website, the Esc that gives a word up leaves the box and what you typed", r.out);
      const before = asked.length;
      r = await composingWith(site, "ne", "Enter", async () => ({ open: await boxOpen(site), sent: asked.length - before }));
      ok(r.out.open && !r.out.sent, "...and the Enter that chooses it doesn't send", r.out);
    }
    await site.close();
  }

  // ---------- 5. a Chinese article is an article ----------
  says = "zh";
  const news = await openSite("zh.news.example");
  const offered = await until(() => inMargin(news, (s) => (s.querySelector(".sumchip") || {}).textContent), 6000);
  ok(/Summarise this article/.test(offered || ""), "a Chinese article is offered a summary, though its paragraphs have fewer characters", offered || "nothing offered");
  await dbl(news, "#tide", "海岸");
  const chips = await buttons(news);
  ok(chips.includes("Is that true?") && !chips.includes("Example"), "the quick questions there are those for a sentence, not for a term", chips);
  await news.keyboard.press("Enter");
  await answered(news);
  const kept = await until(async () => (await saved()).some((n) => n.title === "力矩为负的原因" && /海岸/.test(n.quote)), 4000);
  ok(kept, "...and a note's Chinese title is kept", (await saved()).filter((n) => /海岸/.test(n.quote)).map((n) => n.title));
  await news.close();

  // ---------- 6. Margin's own pages ----------
  const ownPage = (page) => ctx.newPage().then(async (p) => (await p.goto(`chrome-extension://${new URL(sw.url()).host}/src/${page}`), await pause(600), p));
  // the first page, where you try it
  const first = await ownPage("popup.html#welcome");
  const inTry = (sel) => first.locator("margin-try").locator(sel);
  await first.locator(".ln").nth(1).dblclick({ position: { x: 60, y: 8 } });
  const tried = async () => ({ box: await inTry(".compose textarea").count(), notes: await inTry(".card .a").count() });
  r = await composingWith(first, "naze", "Escape", tried);
  const r2 = await composingWith(first, "naze", "Enter", tried);
  ok(r.out.box === 1 && r2.out.box === 1 && !r2.out.notes, "on Margin's first page, Enter and Esc are about the word too", [r.out, r2.out]);
  await commit(first, "なぜ？");
  await first.keyboard.press("Enter");
  ok(await until(async () => (await inTry(".card .a").count()) === 1, 4000), "...and the next Enter asks");
  await first.close();
  // the notes page: a session's name (sessions are part of Study mode), and notes that read from the right
  await sw.evaluate(() => chrome.storage.local.set({ studyMode: true }));
  const all = await ownPage("notebook.html");
  await all.locator("#q").fill("العزم سالب");
  await until(() => all.locator(".note").filter({ hasText: "لماذا العزم سالب" }).count(), 3000);
  const way = await all.evaluate(() => {
    const n = [...document.querySelectorAll(".note")].find((e) => /لماذا العزم سالب/.test(e.textContent));
    if (!n) return null;
    const right = (el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().right;
    };
    const box = n.querySelector(".a").getBoundingClientRect().right;
    return { title: Math.round(box - right(n.querySelector(".nt span:not(.star)"))), question: Math.round(box - right(n.querySelector(".ask"))), answer: Math.round(box - right(n.querySelector(".a p"))) };
  });
  ok(way && way.title <= 2 && way.question <= 2 && way.answer <= 2, "on the notes page an Arabic note starts at the right: title, question and answer", way);
  await all.locator("#q").fill("");
  await all.locator("#newName").fill("熱力学");
  await all.keyboard.press("Enter");
  await all.locator("#rename").click({ timeout: 5000 });
  const naming = () => all.evaluate(() => ({ open: !!document.querySelector("h1 .rename"), name: document.querySelector("h1").textContent }));
  r = await composingWith(all, "gosho", "Enter", naming);
  const r3 = await composingWith(all, "gosho", "Escape", naming);
  ok(r.out.open && r3.out.open, "...while you rename a session there, Enter and Esc are about the word", [r.out, r3.out]);
  await commit(all, "熱力学 第5章");
  await all.keyboard.press("Enter");
  ok(await until(async () => (await naming()).name === "熱力学 第5章", 4000), "...and the next Enter saves the name", await naming());
  await all.close();
  // what you share
  const key = await sw.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).find(([k, v]) => k.startsWith("margin:claude:") && v && Array.isArray(v.notes) && v.notes.some((n) => /سالب/.test(n.title || "")))[0]);
  const share = await ownPage(`share.html#${encodeURIComponent(key)}`);
  await share.locator("#title").click();
  r = await composingWith(share, "gosho", "Enter", () => share.evaluate(() => document.activeElement.id));
  ok(r.out === "title", "...the same for the title of what you share", r.out);
  const shown = await share.evaluate(() => {
    const t = [...document.querySelectorAll(".f .ft")].find((e) => /سالب/.test(e.textContent));
    return t && getComputedStyle(t).direction;
  });
  ok(shown === "rtl", "...where an Arabic title reads from right to left", shown);
  await share.close();
} catch (e) {
  ok(false, String((e && e.stack) || e));
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(ext, { recursive: true, force: true });
}
