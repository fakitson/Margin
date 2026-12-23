// End-to-end test + demo recorder for Margin.
// Loads the real extension into Chromium, serves a stand-in chat page at
// https://claude.ai (intercepted, nothing goes to the internet) and fakes the
// claude.ai endpoints the extension calls. Run: node test/e2e.mjs [--record]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "..");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const record = process.argv.includes("--record");
// --markup=unknown: no known class names (like a claude.ai redesign); --markup=bare: user messages unmarked too
const markup = (process.argv.find((a) => a.startsWith("--markup=")) || "=known").split("=")[1];
const rewrite = (html) => {
  if (markup === "known") return html;
  html = html.replaceAll("font-claude-response", "prose-x").replace('<div data-is-streaming="false">', "<div>");
  return markup === "bare" ? html.replaceAll("data-margin-user", "data-bubble") : html.replaceAll("data-margin-user", 'data-testid="user-message"');
};
const CONV = "11111111-2222-4333-8444-555555555555";

const ANSWERS = [
  [/come from|minus|negative|sign/i, "It's the **sign convention**: sagging-positive moment. The piece right of the cut is pulled down by $P$, which bends the beam so its top is in tension (hogging), so the moment is negative.\n\nThe lever arm is $(L - x)$ because that's how far the cut is from the load."],
  [/why.*zero|C_?1|constants|why\?/i, "Because the wall clamps the beam. At $x = 0$ it can't move ($v(0)=0$) and can't rotate ($v'(0)=0$).\n\nPlug $x=0$ into the slope equation: every term with $x$ vanishes, leaving $C_1 = 0$. Same trick on $v$ gives $C_2 = 0$."],
  [/simpl|intuit/i, "Think of it as: **bending stiffness resists curvature**. $EI$ large → the beam barely curves. The moment $M(x)$ is how hard the load is trying to bend the beam at each point, biggest at the wall."],
  [/8|eight|double/i, "Since $\\delta \\propto L^3$: $(2L)^3 = 8L^3$. Length enters three times: once in the lever arm, twice through integrating curvature into deflection."],
];
const answerFor = (prompt) => {
  const q = (prompt.match(/My question about that part: (.*)/) || [null, prompt])[1];
  for (const [re, a] of ANSWERS) if (re.test(q)) return a;
  return "Short version: this line follows from the one above it by integrating once with respect to $x$.";
};

const sse = (text, model) => {
  const parts = text.match(/.{1,18}/gs) || [];
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Date.now()}`, model: `${model || "claude-sonnet-5-5"}-20261001` } })}\n\n`;
  for (const p of parts) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};

const calls = [];
const bodies = []; // every completion request, to check what context was sent
const t0 = Date.now();
let demoEnd = 0;
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-e2e-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  viewport: record ? { width: 1680, height: 940 } : { width: 1440, height: 860 },
  deviceScaleFactor: record ? 1 : 2,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  ...(record ? { recordVideo: { dir: out, size: { width: 1680, height: 940 } } } : {}),
});

await ctx.route("https://claude.ai/**", async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const p = url.pathname;
  if (p.startsWith("/__mock/")) {
    return route.fulfill({ path: path.join(ext, "vendor/katex", path.basename(p)) });
  }
  if (p === "/api/organizations") {
    calls.push("orgs");
    return route.fulfill({ json: [{ uuid: "org-1", capabilities: ["chat"] }] });
  }
  if (/\/chat_conversations$/.test(p) && req.method() === "POST") {
    const body = req.postDataJSON();
    calls.push(`create:${body.name}`);
    return route.fulfill({ json: { uuid: body.uuid, name: body.name } });
  }
  if (p.endsWith(`/chat_conversations/${CONV}`) && req.method() === "GET") {
    // claude.ai's own copy of the main chat, including the text of an attached file
    return route.fulfill({
      json: {
        uuid: CONV,
        current_leaf_message_uuid: "m2",
        chat_messages: [
          { uuid: "m1", parent_message_uuid: "00000000-0000-4000-8000-000000000000", sender: "human", content: [{ type: "text", text: "Derive the tip deflection of a cantilever beam (length L, stiffness EI) with a point load P at the free end." }], attachments: [{ file_name: "hw4.pdf", extracted_content: "Problem 3: cantilever with tip load" }] },
          { uuid: "m2", parent_message_uuid: "m1", sender: "assistant", content: [{ type: "text", text: "Setup: put the fixed support at x = 0 ... v(L) = -PL^3/(3EI)" }] },
        ],
      },
    });
  }
  if (/\/completion$/.test(p)) {
    const body = req.postDataJSON();
    bodies.push(body);
    calls.push(`completion parent=${body.parent_message_uuid.slice(0, 8)}`);
    await new Promise((r) => setTimeout(r, 900));
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(answerFor(body.prompt), body.model) });
  }
  if (p.startsWith("/api/")) return route.fulfill({ json: {} });
  return route.fulfill({ contentType: "text/html", body: rewrite(fs.readFileSync(path.join(here, "mock-claude.html"), "utf8")) });
});

const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) process.exitCode = 1;
};
// a fresh install opens a welcome tab; check it, then close it so the test page is in front
{
  const sw0 = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await sw0.evaluate(() => chrome.storage.local.set({ studyPick: { colors: true } })); // this review is about the colours
  await new Promise((r) => setTimeout(r, 800));
}
const welcomeTab = ctx.pages().find((p) => p.url().includes("popup.html#welcome"));
ok(!!welcomeTab && (await welcomeTab.locator("#try").isVisible()), "installing opens the first page: a text to double-click");
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const page = ctx.pages()[0] || (await ctx.newPage());
await page.bringToFront();
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });

// fake cursor so the recording shows where the mouse is
const cursor = () =>
  page.evaluate(() => {
    if (document.getElementById("fake-cursor")) return;
    const c = document.createElement("div");
    c.id = "fake-cursor";
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: 2147483647, pointerEvents: "none", transform: "translate(-3px,-2px)" });
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
  });

await page.goto(`https://claude.ai/chat/${CONV}`);
await page.waitForSelector((markup === "known" ? ".font-claude-response" : ".prose-x") + " .katex-display");
await cursor();
await page.mouse.move(700, 120);
await page.waitForTimeout(1200);
const hostOk = await page.evaluate(() => !!document.querySelector("margin-notes"));
ok(hostOk, "extension injected its UI on claude.ai");
ok(await page.locator("margin-notes").locator(".welcome").isVisible(), "a first-time explanation says what to do");

const S = (sel) => page.locator("margin-notes").locator(sel);
const glide = async (loc, opts = {}) => {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + (opts.dx ?? b.width / 2), b.y + b.height / 2, { steps: 25 });
};

const dbl = async () => {
  const p = await page.evaluate(() => [window.__mx || 0, window.__my || 0]);
  await page.mouse.dblclick(p[0], p[1]);
};
await page.evaluate(() => addEventListener("mousemove", (e) => ((window.__mx = e.clientX), (window.__my = e.clientY)), true));

// ---- colours, the way a new user meets them ----
const momentEq = page.locator(".font-claude-response .katex-display").first();
const bcP = page.locator(".font-claude-response p", { hasText: "At the fixed support" });
async function askOn(loc, q, dx = 120) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + dx, b.y + b.height / 2, { steps: 10 });
  await page.waitForTimeout(400);
  await page.mouse.dblclick(b.x + dx, b.y + b.height / 2);
  await page.waitForTimeout(400);
  await S(".compose textarea").fill(q);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2600);
}
await askOn(momentEq, "Where does the minus sign come from?");
await askOn(bcP, "Why?", 60);
const cards = S(".card");
const info = async (label) => {
  const r = await page.evaluate(() => {
    const sh = document.querySelector("margin-notes").shadowRoot;
    return {
      cards: [...sh.querySelectorAll(".card")].map((c) => c.style.getPropertyValue("--accent")),
      dots: [...sh.querySelectorAll(".card .dot")].map((d) => d.tagName + (d.className.includes("plain") ? " plain" : "")),
      tints: [...sh.querySelectorAll("svg.wires rect")].map((r) => r.getAttribute("fill")).filter((v, i, a) => a.indexOf(v) === i),
      wires: [...sh.querySelectorAll("svg.wires path")].map((r) => r.getAttribute("stroke")).filter((v, i, a) => a.indexOf(v) === i),
      bar: [...sh.querySelectorAll(".mb-item")].map((r) => r.style.getPropertyValue("--mb-c")),
    };
  });
  console.log(label, JSON.stringify(r));
};
await info("default (colours off):");
// click the dot while colours are off
await momentEq.evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.waitForTimeout(400);
await cards.first().locator(".dot").click({ timeout: 3000 }).catch((e) => console.log("dot click failed", e.message.split("\n")[0]));
await page.waitForTimeout(300);
console.log("palette visible after clicking dot with colours off:", await S(".palette").isVisible().catch(() => false));
// turn colours on from quick settings
await S(".mb-power").hover();
await page.waitForTimeout(400);
await S(".mb-mi-set").click();
await page.waitForTimeout(400);
await S(".mb-qswitch").click();
await page.waitForTimeout(500);
await page.mouse.click(5, 300);
await page.waitForTimeout(500);
await info("colours on:");
await momentEq.evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.waitForTimeout(400);
await cards.first().locator(".dot").click();
await page.waitForTimeout(300);
console.log("palette visible:", await S(".palette").isVisible());
await S('.palette [data-c="#2f7d6d"]').click();
await page.waitForTimeout(600);
await info("after picking green on note 1:");
await page.screenshot({ path: path.join(out, "colors-1.png") });
await page.reload();
await page.waitForTimeout(2500);
await info("after reload:");
await ctx.close();
