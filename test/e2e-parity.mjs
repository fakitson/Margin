// Margin should look and behave the same on claude.ai, chatgpt.com and
// gemini.google.com. This runs one identical interaction suite on all three stand-in
// pages and fails if any step behaves differently on any of them. Only "how the
// question is sent" differs between sites (claude.ai's API vs a background ChatGPT
// or Gemini tab), and that is invisible here.
// Run: node test/e2e-parity.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-parity-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=margin-test"], { stdio: "ignore" });

const sse = (text) => {
  let s = `data: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}` } })}\n\n`;
  for (const p of text.match(/.{1,18}/gs)) s += `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `data: {"type":"message_stop"}\n\n`;
};
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const p = new URL(req.url, `https://${host}`).pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }), res.end(JSON.stringify(obj)));
  if (host === "api.github.com") return json(404, {});
  if (p.startsWith("/__mock/")) {
    const f = path.join(ext, "vendor/katex", path.basename(p));
    res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
    return res.end(fs.readFileSync(f));
  }
  if (host === "claude.ai" && p.startsWith("/api/")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const data = body ? JSON.parse(body) : {};
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (req.method === "POST" && p.endsWith("/chat_conversations")) return json(200, { uuid: data.uuid, name: data.name });
      if (p.endsWith("/completion")) {
        const simple = /simpl/i.test(String(data.prompt).split("My question about that part:").pop());
        res.writeHead(200, { "content-type": "text/event-stream" });
        return setTimeout(() => res.end(sse(simple ? "Simply: the wall holds it still." : "Because $(-1)^n = 1$ for even $n$, those terms cancel.")), 300);
      }
      return json(200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  const mock = { "claude.ai": "mock-claude.html", "gemini.google.com": "mock-gemini.html" }[host] || "mock-chatgpt.html";
  res.end(fs.readFileSync(path.join(here, mock)));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-parity-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1680, height: 940 },
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP chatgpt.com:443 127.0.0.1:${port},MAP gemini.google.com:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
  ],
});
{ // these tests use the colours: Study tools on
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ studyPick: { colors: true } }));
}

const SITES = {
  claude: { url: "https://claude.ai/chat/11111111-2222-4333-8444-555555555555", answer: ".font-claude-response", line: "no deflection and no slope", line2: "Put the fixed support" },
  chatgpt: { url: "https://chatgpt.com/c/abcdef12-3456-7890-abcd-ef1234567890", answer: 'div[data-chatgpt-assistant-response] div[data-response-body]', line: "cosine coefficient", line2: "only odd" },
  gemini: { url: "https://gemini.google.com/app/1a2b3c4d5e6f7a8b", answer: "model-response", line: "cosine coefficient", line2: "only odd" },
};

async function suite(name) {
  const site = SITES[name];
  const results = [];
  const check = (cond, label) => results.push([label, !!cond]);
  // a fresh install opens a welcome tab: close it so the test page is the one in front
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
  const page = await ctx.newPage();
  await page.bringToFront();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(site.url);
  await page.waitForSelector(`${site.answer} .katex-display`);
  await page.waitForTimeout(1200);
  const S = (sel) => page.locator("margin-notes").locator(sel);
  const line = page.locator(`${site.answer} p`, { hasText: site.line }).first();
  const center = async (loc) => {
    await loc.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(250);
    const b = await loc.boundingBox();
    return [b.x + Math.min(120, b.width / 2), b.y + b.height / 2];
  };
  const step = async (label, fn) => {
    try {
      check(await fn(), label);
    } catch (e) {
      check(false, `${label} (${String(e.message).split("\n")[0].slice(0, 200)})`);
    }
  };
  const want = (cond, seen) => {
    if (!cond) throw new Error(JSON.stringify(seen));
    return true;
  };

  let [x, y] = await center(line);
  await page.mouse.move(x - 20, y, { steps: 4 });
  await page.mouse.move(x, y, { steps: 4 });
  await page.waitForTimeout(400);
  await step("hovering a line highlights it", async () => (await S(".hover-mark.on").count()) === 1);
  await step("double-click opens the question box", async () => {
    await page.mouse.dblclick(x, y);
    await S(".compose textarea").waitFor({ timeout: 3000 });
    return true;
  });
  await step("clicking outside an empty question box closes it", async () => {
    await page.mouse.click(5, 5);
    await page.waitForTimeout(300);
    return (await S(".compose").count()) === 0;
  });
  await step("Cancel closes the question box", async () => {
    await page.mouse.dblclick(x, y);
    await S(".compose textarea").waitFor({ timeout: 3000 });
    await S('[data-act="cancel"]').click();
    return (await S(".compose").count()) === 0;
  });
  await step("Ctrl+C right after a double-click copies the word you double-clicked, and closes the box", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(site.url).origin });
    // (a word of the line, and where it is; its last letter's far side counts as that word too)
    const at = await line.evaluate((p) => {
      const node = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
      const m = /[A-Za-z]{4,}/.exec(node.data);
      const r = document.createRange();
      r.setStart(node, m.index);
      r.setEnd(node, m.index + m[0].length);
      const b = r.getBoundingClientRect();
      return { word: m[0], y: b.top + b.height / 2, xs: [b.left + b.width / 2, b.right - 1] };
    });
    const got = [];
    for (const wx of at.xs) {
      await page.evaluate(() => navigator.clipboard.writeText("(nothing)"));
      await page.mouse.dblclick(wx, at.y);
      await S(".compose textarea").waitFor({ timeout: 3000 });
      await page.keyboard.press("Control+KeyC");
      await page.waitForTimeout(150);
      got.push(await page.evaluate(() => navigator.clipboard.readText()), await S(".compose").count());
    }
    return want(JSON.stringify(got) === JSON.stringify([at.word, 0, at.word, 0]), [at.word, got]);
  });
  await step("Alt+Q asks about the line under the mouse", async () => {
    await page.mouse.move(x + 2, y, { steps: 2 });
    await page.waitForTimeout(250);
    await page.keyboard.press("Alt+KeyQ");
    await S(".compose textarea").waitFor({ timeout: 3000 });
    await page.mouse.click(5, 5);
    return true;
  });
  await step("asking puts the answer in a note", async () => {
    await page.mouse.dblclick(x, y);
    await S(".compose textarea").waitFor({ timeout: 3000 });
    await page.keyboard.type("Why do only odd n survive?");
    await page.keyboard.press("Enter");
    await S('.card .a:has-text("for even")').waitFor({ timeout: 60000 });
    await page.waitForFunction(() => !document.querySelector("margin-notes").shadowRoot.querySelector(".card.busy"), null, { timeout: 60000 });
    return true;
  });
  await page.bringToFront();
  const card = S(".card").first();
  await step("note has the same header buttons", async () => {
    const acts = await card.locator(".head [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act).join(","));
    return acts === "color,fold,expand,pin,min,del"; // (the dot works even before colour-coding is on)
  });
  await step("note sits in the margin, right of the text, not over it", async () => {
    [x, y] = await center(line);
    const cb = await card.boundingBox();
    const tb = await line.boundingBox();
    return cb.x >= tb.x + tb.width;
  });
  await step("follow-up answers in the same note", async () => {
    await card.locator(".foot textarea").click();
    await page.keyboard.type("Explain more simply");
    await page.keyboard.press("Enter");
    await S('.card .a:has-text("Simply")').waitFor({ timeout: 60000 });
    await page.waitForFunction(() => !document.querySelector("margin-notes").shadowRoot.querySelector(".card.busy"), null, { timeout: 60000 });
    await page.bringToFront();
    return (await card.locator(".a").count()) === 2;
  });
  await step("how well you get it can be set from the note's dot (Review: amber)", async () => {
    await card.locator(".dot").click();
    await S('.palette.levels [data-lv="review"]').click();
    return (await card.evaluate((c) => c.style.getPropertyValue("--accent"))) === "#e09a14";
  });
  await step("dragging the title moves the note and it scrolls with its line", async () => {
    const hb = await card.locator(".title").boundingBox();
    await page.mouse.move(hb.x + 20, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + 20 - 60, hb.y + hb.height / 2 + 120, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const free = await card.evaluate((c) => c.classList.contains("free"));
    const gap1 = (await card.boundingBox()).y - (await line.boundingBox()).y;
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(500);
    const gap2 = (await card.boundingBox()).y - (await line.boundingBox()).y;
    return free && Math.abs(gap1 - gap2) <= 2;
  });
  await step("↺ puts it back next to its line", async () => {
    await card.locator('[data-act="dock"]').click();
    await page.waitForTimeout(300);
    return !(await card.evaluate((c) => c.classList.contains("free")));
  });
  await step("📌 keeps it on screen while the page scrolls", async () => {
    await card.locator('[data-act="pin"]').click();
    await page.waitForTimeout(300);
    const y1 = (await card.boundingBox()).y;
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 150);
    await page.waitForTimeout(500);
    const y2 = (await card.boundingBox()).y;
    await card.locator('[data-act="pin"]').click();
    await page.waitForTimeout(200);
    await card.locator('[data-act="dock"]').click().catch(() => {});
    return Math.abs(y1 - y2) <= 1;
  });
  await step("the line with a note is tinted in the note's colour; clicking it brings the note back", async () => {
    const tinted = await page.evaluate(() => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg.wires rect")].some((r) => +r.getAttribute("width") > 50 && r.getAttribute("fill") === "#e09a14"));
    await card.locator(".title").click(); // fold it
    await page.waitForTimeout(200);
    [x, y] = await center(line);
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
    return tinted && !(await card.evaluate((c) => c.classList.contains("folded")));
  });
  await step("selected text in an answer turns Margin's colour", async () =>
    page.evaluate((sel) => {
      const p = document.querySelector(sel + " p");
      return !!p.closest("[data-margin-answer]") && /201, 100, 66/.test(getComputedStyle(p, "::selection").backgroundColor);
    }, site.answer)
  );
  await step("clicking the title folds and unfolds", async () => {
    await card.locator(".title").click();
    await page.waitForTimeout(200);
    const folded = await card.evaluate((c) => c.classList.contains("folded"));
    await card.locator(".title").click();
    return folded && !(await card.evaluate((c) => c.classList.contains("folded")));
  });
  await step("the notes bar lists the note", async () => {
    await S(".mb-pill").click();
    await page.waitForTimeout(300);
    const n = await S(".mb-item").count();
    return n === 1 && /1 note/.test(await S(".mb-pill").textContent());
  });
  await step("double-tapping Ctrl opens and closes the notes (Ctrl+C doesn't)", async () => {
    await S(".mb-pill").click(); // close the tray first
    await page.waitForTimeout(200);
    await page.mouse.move(x, y);
    await page.keyboard.press("Control+KeyC");
    await page.keyboard.press("Control+KeyC");
    await page.waitForTimeout(200);
    const notByCopy = (await S(".mb-bar.mb-open").count()) === 0;
    await page.keyboard.press("Control");
    await page.keyboard.press("Control");
    await page.waitForTimeout(300);
    const opened = (await S(".mb-bar.mb-open").count()) === 1;
    await page.keyboard.press("Control");
    await page.keyboard.press("Control");
    await page.waitForTimeout(300);
    return notByCopy && opened && (await S(".mb-bar.mb-open").count()) === 0;
  });
  await step("minimize hides it; the bar brings it back", async () => {
    await S(".mb-pill").click(); // reopen, so the next line closes it like before
    await S(".mb-pill").click(); // close the tray
    await card.locator('[data-act="min"]').click();
    await page.waitForTimeout(300);
    const gone = !(await card.isVisible());
    await S(".mb-pill").click();
    await page.waitForTimeout(200);
    await S(".mb-item .mb-main").first().click();
    await page.waitForTimeout(700);
    if (await S(".mb-bar.mb-open").count()) await S(".mb-pill").click();
    return gone && (await card.isVisible());
  });
  await step("delete, then Undo, restores it", async () => {
    await card.locator('[data-act="del"]').click();
    await page.waitForTimeout(200);
    const gone = (await S(".card").count()) === 0;
    await S(".toast-act").click();
    await page.waitForTimeout(300);
    return gone && (await S(".card").count()) === 1;
  });
  await step("after a reload the note is back, same level", async () => {
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForSelector(`${site.answer} .katex-display`);
    await page.waitForTimeout(1500);
    const same = (await S(".card").count()) === 1 && (await S(".card").first().evaluate((c) => c.style.getPropertyValue("--accent"))) === "#e09a14";
    return same;
  });
  await step("closing a note you're not on takes one press", async () => {
    // a second note, on the line below: the two make room for each other
    const [x2, y2] = await center(line.locator("xpath=following::p[1]"));
    await page.mouse.move(x2, y2, { steps: 4 });
    await page.waitForTimeout(300);
    await page.mouse.dblclick(x2, y2);
    await S(".compose textarea").waitFor({ timeout: 3000 });
    await page.keyboard.type("And this one?");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => ((s) => s.querySelectorAll(".card").length === 2 && !s.querySelector(".card.busy"))(document.querySelector("margin-notes").shadowRoot), null, { timeout: 60000 });
    await page.bringToFront();
    const other = S(".card:not(.focus)");
    await page.waitForTimeout(500);
    const id = await other.getAttribute("data-id");
    for (let i = 0; i < 2; i++) {
      const b = await other.locator('[data-act="del"]').boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
      await page.waitForTimeout(250);
    }
    await page.mouse.down();
    await page.waitForTimeout(110); // (about as long as a person's: nothing may slide away under it)
    await page.mouse.up();
    await page.waitForTimeout(400);
    return (await S(".card").count()) === 1 && (await S(`.card[data-id="${id}"]`).count()) === 0;
  });
  // several questions on a chat's first lines: nothing goes above the top, where you can't scroll to it
  const ends = () =>
    page.evaluate((sel) => {
      const lines = [...document.querySelectorAll(sel + " p")].slice(0, 3).map((p) => p.getBoundingClientRect().top);
      const cards = [...document.querySelector("margin-notes").shadowRoot.querySelectorAll(".card")]
        .map((c) => ({ id: c.dataset.id, title: c.offsetHeight < 60, top: c.getBoundingClientRect().top, bottom: c.getBoundingClientRect().bottom }))
        .sort((a, b) => a.top - b.top);
      return { lines, cards, apart: cards.every((c, i) => !i || c.top >= cards[i - 1].bottom + 5) };
    }, site.answer);
  let loose = null;
  await step("three questions on a chat's first lines: every note's title stays in view", async () => {
    await page.evaluate(() => document.querySelector("margin-notes").shadowRoot.querySelectorAll('.card [data-act="del"]').forEach((b) => b.click()));
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -9000);
    await page.waitForTimeout(400);
    for (let i = 0; i < 3; i++) {
      const b = await page.locator(`${site.answer} p`).nth(i).boundingBox();
      const at = [b.x + Math.min(120, b.width / 2), b.y + Math.min(b.height, 26) / 2];
      await page.mouse.move(at[0] - 20, at[1], { steps: 4 });
      await page.waitForTimeout(300);
      await page.mouse.dblclick(...at);
      await S(".compose textarea").waitFor({ timeout: 3000 });
      await page.keyboard.type(`Explain more simply, line ${i + 1}`);
      await page.keyboard.press("Enter");
      await page.waitForFunction((n) => ((s) => s.querySelectorAll(".card").length === n && !s.querySelector(".card.busy"))(document.querySelector("margin-notes").shadowRoot), i + 1, { timeout: 60000 });
      await page.bringToFront();
    }
    await page.waitForTimeout(600);
    const { lines, cards, apart } = await ends();
    return cards.length === 3 && apart && cards[0].top >= 8 && cards[0].title && !cards[2].title && Math.abs(cards[2].top - lines[2]) < 20;
  });
  await step("...one click on a title opens that note beside its line, and the others make room", async () => {
    const { cards: [first] } = await ends();
    const b = await S(`.card[data-id="${first.id}"] .title`).boundingBox();
    await page.mouse.click(b.x + 40, b.y + b.height / 2);
    // while they glide, the line from the text ends on its note's side, from the title down
    loose = await page.evaluate(async () => {
      const s = document.querySelector("margin-notes").shadowRoot;
      let [worst, moved] = [0, 0];
      const was = new Map();
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        const cards = [...s.querySelectorAll(".card")].map((c) => [c.dataset.id, c.getBoundingClientRect()]);
        for (const [id, r] of cards) was.has(id) ? (moved = Math.max(moved, Math.abs(r.top - was.get(id)))) : was.set(id, r.top);
        for (const p of s.querySelectorAll("svg.wires path")) {
          const q = p.getPointAtLength(p.getTotalLength());
          if (!cards.some(([, r]) => Math.abs(q.x - r.left) < 3)) continue; // (the underline of a formula, not a line to a note)
          worst = Math.max(worst, Math.min(...cards.map(([, r]) => Math.max(r.top + 24 - q.y, q.y - Math.max(r.top + 24, r.bottom - 24)))));
        }
      }
      return { worst, moved };
    });
    await page.waitForTimeout(300);
    const { lines, cards, apart } = await ends();
    const mine = cards.find((c) => c.id === first.id);
    return apart && cards[0].top >= 8 && !mine.title && Math.abs(mine.top - lines[0]) < 20;
  });
  await step("...and while the notes glide, their lines stay attached", async () => loose.moved > 40 && loose.worst < 3);
  await step("seven more questions about one line: the last stays beside it, the titles above it like a small stack", async () => {
    const p = page.locator(`${site.answer} p`).nth(1);
    for (let i = 0; i < 7; i++) {
      const b = await p.boundingBox();
      const at = [b.x + Math.min(120, b.width / 2), b.y + Math.min(b.height, 26) / 2];
      await page.mouse.move(at[0] - 20, at[1], { steps: 3 });
      await page.waitForTimeout(250);
      await page.mouse.dblclick(...at);
      await S(".compose textarea").waitFor({ timeout: 3000 });
      await page.keyboard.type(`Explain more simply, time ${i + 1}`);
      await page.keyboard.press("Enter"); // (and on to the next, without waiting for its answer)
      await page.waitForTimeout(200);
    }
    await page.waitForFunction(() => ((s) => s.querySelectorAll(".card").length === 10 && !s.querySelector(".card.busy"))(document.querySelector("margin-notes").shadowRoot), null, { timeout: 60000 });
    await page.bringToFront();
    await page.waitForTimeout(600);
    const { lines, cards } = await ends();
    const top = await S(".card.focus").evaluate((c) => c.getBoundingClientRect().top);
    const above = cards.filter((c) => c.bottom > c.top && c.top < top); // (what the stack has no room for waits behind it)
    const words = above.every((c, i) => c.title && c.top >= 8 && (above[i + 1] ? above[i + 1].top : top) - c.top >= 33); // each title can be read
    const tints = await page.evaluate((y) => [...document.querySelector("margin-notes").shadowRoot.querySelectorAll("svg.wires .mk")].filter((g) => ((r) => r.top < y + 13 && r.bottom > y + 13)(g.getBoundingClientRect())).length, lines[1]);
    return Math.abs(top - lines[1]) < 20 && above.length >= 2 && words && tints === 1;
  });

  // ---------- where the note you're reading is ----------
  const clear = () => page.evaluate(() => document.querySelector("margin-notes").shadowRoot.querySelectorAll('.card [data-act="del"]').forEach((b) => b.click()));
  const settled = (n) => page.waitForFunction((n) => ((s) => s.querySelectorAll(".card").length === n && !s.querySelector(".card.busy"))(document.querySelector("margin-notes").shadowRoot), n, { timeout: 60000 });
  const askAt = async (at, words, n) => {
    await page.mouse.move(at[0] - 20, at[1], { steps: 4 });
    await page.waitForTimeout(300);
    await page.mouse.dblclick(...at);
    await S(".compose textarea").waitFor({ timeout: 3000 });
    await page.keyboard.type(words);
    await page.keyboard.press("Enter");
    await settled(n);
    await page.bringToFront();
    await page.waitForTimeout(600);
  };
  const lineAt = async (loc) => {
    const b = await loc.boundingBox();
    return [b.x + Math.min(120, b.width / 2), b.y + Math.min(b.height, 26) / 2];
  };
  // the chat's scrolling box: to its end, or so that a line is `up` px above its foot (with more chat below it)
  const scrollChat = (up) =>
    page.evaluate(([sel, up]) => {
      const ps = [...document.querySelectorAll(sel + " p")];
      let box = ps[0];
      while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      box = box || document.scrollingElement;
      const foot = () => (box === document.scrollingElement ? innerHeight : Math.min(innerHeight, box.getBoundingClientRect().bottom));
      if (up) for (const [i, p] of ps.entries()) {
        box.scrollTop = 0;
        box.scrollTop = p.getBoundingClientRect().top - (foot() - up);
        if (Math.abs(p.getBoundingClientRect().top - (foot() - up)) < 3 && box.scrollTop > 0) return { i, foot: foot() };
      }
      box.scrollTop = 1e6;
      return { i: ps.length - 1, foot: foot() };
    }, [site.answer, up || 0]);
  // press the note you're not on, as a person does, and follow it frame by frame
  const pressOther = async () => {
    const other = S(".card:not(.focus)");
    const id = await other.getAttribute("data-id");
    const b = await other.locator(".a").first().boundingBox();
    await page.mouse.move(b.x + 60, b.y + 10, { steps: 6 });
    await page.waitForTimeout(400);
    const tops = page.evaluate(async (id) => {
      const s = document.querySelector("margin-notes").shadowRoot;
      const all = [];
      for (const t0 = performance.now(); performance.now() - t0 < 1100; ) {
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        all.push([...s.querySelectorAll(".card")].map((c) => ({ mine: c.dataset.id === id, on: c.classList.contains("focus"), more: !!c.querySelector(".more") && c.querySelector(".more").offsetHeight > 20, r: c.getBoundingClientRect() })).sort((p, q) => q.mine - p.mine));
      }
      const was = all[0][0].r.top;
      const [me] = all.at(-1);
      const [first, second] = [...all.at(-1)].sort((p, q) => p.r.top - q.r.top);
      return { off: Math.max(...all.map(([c]) => Math.abs(c.r.top - was))), on: me.on, more: me.more, apart: second.r.top >= first.r.bottom + 5 };
    }, id);
    await page.waitForTimeout(150);
    await page.mouse.down();
    await page.waitForTimeout(110);
    await page.mouse.up();
    return tops;
  };
  await step("press a note you're not on: it stays exactly where it is under your mouse, and the others make room", async () => {
    await clear();
    const ps = page.locator(`${site.answer} p`);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -9000);
    await page.waitForTimeout(400);
    await askAt(await lineAt(ps.nth(2)), "Explain more simply", 1);
    await askAt(await lineAt(ps.nth(1)), "Explain more simply", 2);
    const seen = [];
    for (let k = 0; k < 3; k++) seen.push(await pressOther()); // the one below, back to the one above, and again
    return want(seen.every((t) => t.on && t.more && t.apart && t.off <= 1.5), seen);
  });
  await step("a long answer about the chat's last line: you can read it to its end, and it's still beside its line", async () => {
    await clear();
    await page.setViewportSize({ width: 1680, height: 560 });
    await page.waitForTimeout(400);
    const { i, foot } = await scrollChat();
    await page.waitForTimeout(400);
    const last = page.locator(`${site.answer} p`).nth(i);
    await askAt(await lineAt(last), "Explain more simply", 1);
    for (let k = 0; k < 3; k++) {
      await S(".card .foot textarea").click();
      await page.keyboard.type("Explain more simply");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(250);
      await settled(1);
      await page.bringToFront();
    }
    await page.waitForTimeout(600);
    await scrollChat();
    await page.waitForTimeout(300);
    const c = await S(".card").boundingBox();
    const l = (await lineAt(last))[1];
    return want(c.height > 240 && c.y >= 0 && c.y + c.height <= foot && l > c.y && l < c.y + c.height, { note: [c.y, c.y + c.height], line: l, end: foot });
  });
  await step("a small window, a line near its foot: the chat scrolls along, so the question box and the answer are in view", async () => {
    await clear();
    await page.setViewportSize({ width: 860, height: name === "gemini" ? 400 : 520 });
    await page.waitForTimeout(500);
    const { i } = await scrollChat(90);
    await page.waitForTimeout(400);
    const its = page.locator(`${site.answer} p`).nth(i);
    const at = await lineAt(its);
    const end = (await page.locator("main textarea, main [contenteditable], textarea, [contenteditable]").first().boundingBox()).y;
    await page.mouse.move(at[0] - 20, at[1], { steps: 4 });
    await page.waitForTimeout(300);
    await page.mouse.dblclick(...at);
    await S(".compose textarea").waitFor({ timeout: 3000 });
    await page.waitForTimeout(700);
    const seen = async () => {
      const c = await S(".card").boundingBox();
      const l = (await lineAt(its))[1];
      return { line: Math.round(l), top: Math.round(c.y), bottom: Math.round(c.y + c.height), end: Math.round(end), ok: l > 0 && c.y > l && c.y + c.height <= end };
    };
    const box = await seen();
    await page.keyboard.type("Explain more simply");
    await page.keyboard.press("Enter");
    await settled(1);
    await page.bringToFront();
    await page.waitForTimeout(900);
    const note = await seen();
    return want(box.ok && note.ok, { box, note });
  });
  check(errors.length === 0, `no page errors${errors.length ? ` (${errors[0].slice(0, 80)})` : ""}`);
  await page.screenshot({ path: path.join(out, `parity-${name}.png`) });
  await page.close();
  return results;
}

const res = {};
for (const name of Object.keys(SITES)) res[name] = await suite(name);
let failed = false;
const names = Object.keys(SITES);
const steps = Math.max(...names.map((n) => res[n].length));
for (let i = 0; i < steps; i++) {
  const row = names.map((n) => [n, res[n][i] || ["(missing)", false]]);
  const all = row.every(([, r]) => r[1]);
  if (!all) failed = true;
  const label = (row.find(([, r]) => r[0] !== "(missing)") || row[0])[1][0].replace(/ \(.*/, "");
  const marks = row.map(([n, r]) => `${n} ${r[1] ? "ok" : "FAILED"}`).join(" · ");
  const why = row.filter(([, r]) => !r[1]).map(([n, r]) => ` ${n}: ${r[0]}`).join("");
  console.log(`${all ? "PASS" : "FAIL"}  ${label}  [${marks}]${why}`);
}
if (failed) process.exitCode = 1;
await ctx.close();
server.close();
