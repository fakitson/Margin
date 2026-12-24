// Margin keeps working when ChatGPT or Gemini rename their markup. The stand-in page is
// served with every class, attribute and element name Margin knows replaced by unknown
// ones, so Margin has to find answers, lines and your own messages from the layout alone.
// Covers only the page you read (finding answers, hover, double-click), not asking.
// Also checks that detection heals itself when the site re-renders: a streaming answer
// that grows, nodes replaced or removed (virtualised lists), client-side navigation to
// another chat, and odd markup that must never break the script.
// Run: node test/e2e-markup.mjs [--site=chatgpt|gemini] [--markup=unknown|known]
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
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split("=")[1];
const markup = arg("markup", "unknown");
const sites = arg("site", "chatgpt,gemini").split(",");

// Names Margin (or helper.js) knows -> unknown names. Applied to the whole mock file, so
// its CSS and script keep working with the new names.
const RENAMES = {
  chatgpt: [
    ["data-chatgpt-assistant-response", "data-x-turn"],
    ["data-response-body", "data-x-body"],
    ["data-user-message-bubble", "data-x-bubble"],
    ["data-conversation-role", "data-x-role"],
    ["data-final-response", "data-x-final"],
    ["data-composer-markdown", "data-x-editor"],
    ["data-chatgpt-composer", "data-x-composer"],
    ["ProseMirror", "Ed-x"],
  ],
  gemini: [
    ["model-response-text", "x-resp-text"],
    ["model-response", "x-resp"],
    ["message-content", "x-msg"],
    ["user-query", "x-q"],
    ["query-text", "x-qt"],
    ["bard-sidenav", "x-side"],
    ["markdown-main-panel", "x-panel"],
    ["markdown", "md-x"],
    ["response-container", "x-rc"],
    ["message-actions", "x-actions"],
    ["rich-textarea", "x-rt"],
    ["ql-editor", "x-ed"],
    ["infinite-scroller", "x-scroller"],
    ["input-area-v2", "x-input"],
  ],
};
// what the test itself needs to find on each page (after renaming)
const SEL = {
  chatgpt: {
    host: "chatgpt.com",
    url: "/c/abcdef12-3456-7890-abcd-ef1234567890",
    other: "/c/99999999-3456-7890-abcd-ef1234567890",
    answer: { known: "div[data-chatgpt-assistant-response] div[data-response-body]", unknown: "div[data-x-turn] div[data-x-body]" },
    user: { known: "div[data-user-message-bubble]", unknown: "div[data-x-bubble]" },
    sidebar: ".sb p",
  },
  gemini: {
    host: "gemini.google.com",
    url: "/app/1a2b3c4d5e6f7a8b",
    other: "/app/9f9f9f9f9f9f9f9f",
    answer: { known: "model-response .markdown", unknown: "x-resp .md-x" },
    user: { known: "user-query .query-text-line", unknown: "x-q .x-qt-line" },
    sidebar: { known: "bard-sidenav p", unknown: "x-side p" },
  },
};
const rewrite = (name, html) => (markup === "known" ? html : RENAMES[name].reduce((s, [a, b]) => s.replaceAll(a, b), html));

const ok = (c, m) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}`);
  if (!c) process.exitCode = 1;
};

async function run(name) {
  const cfg = SEL[name];
  const pick = (v) => (typeof v === "string" ? v : v[markup]);
  const A = pick(cfg.answer);
  const U = pick(cfg.user);
  const SB = pick(cfg.sidebar);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `margin-mk-${name}-`));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", `/CN=${cfg.host}`], { stdio: "ignore" });
  const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
    const u = new URL(req.url, `https://${cfg.host}`);
    if ((req.headers.host || "").startsWith("api.github.com")) return res.writeHead(404, { "content-type": "application/json" }), res.end("{}");
    if (u.pathname.startsWith("/__mock/")) {
      const f = path.join(ext, "vendor/katex", path.basename(u.pathname));
      res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
      return res.end(fs.readFileSync(f));
    }
    const html = fs.readFileSync(path.join(here, `mock-${name}.html`), "utf8");
    const headers = { "content-type": "text/html" };
    if (name === "gemini") headers["content-security-policy"] = "require-trusted-types-for 'script'; trusted-types mock-gemini; style-src 'self' 'nonce-abc'; script-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'";
    res.writeHead(200, headers);
    // only the page you read is renamed; a background helper tab gets the page as it is
    const reading = /^\/(c|app)\/[0-9a-f-]{8,}/.test(u.pathname) && !u.search.includes("temporary-chat");
    res.end(reading ? rewrite(name, html) : html);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), `margin-mk-${name}-`)), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1600, height: 900 },
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", `--host-resolver-rules=MAP ${cfg.host}:443 127.0.0.1:${port},MAP api.github.com:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors"],
  });
  await new Promise((r) => setTimeout(r, 800));
  for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.bringToFront();
  // any exception thrown by Margin's content script (in its own world) is caught here
  const errors = [];
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Runtime.enable");
  cdp.on("Runtime.exceptionThrown", (e) => {
    const d = e.exceptionDetails;
    const where = `${d.url || ""} ${(d.exception && d.exception.description) || d.text}`;
    if (/chrome-extension:|content\.js|margin/i.test(where)) errors.push(where.slice(0, 300));
  });
  await page.goto(`https://${cfg.host}${cfg.url}`);
  await page.waitForSelector(`${A} .katex-display`);
  await page.waitForTimeout(1200);
  const tag = `[${name}, ${markup} markup]`;
  const S = (sel) => page.locator("margin-notes").locator(sel);
  const hoverOn = async (loc, dx = 60) => {
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    await page.mouse.move(b.x + dx, b.y + b.height / 2, { steps: 6 });
    await page.waitForTimeout(350);
    return b;
  };
  const lit = async () => (await S(".hover-mark.on").count()) === 1;
  const away = async () => {
    await page.mouse.move(5, 890, { steps: 2 });
    await page.waitForTimeout(250);
  };
  // the answers Margin found are marked on the page
  const found = () => page.evaluate(() => [...document.querySelectorAll("[data-margin-answer]")].filter((e) => e.isConnected).map((e) => e.textContent.replace(/\s+/g, " ").trim()));

  if (markup !== "known") ok((await page.locator("[data-chatgpt-assistant-response], model-response, [data-message-author-role], message-content").count()) === 0, `${tag} the stand-in page has none of the known markers`);
  let f = await found();
  ok(f.length === 1 && /cosine coefficient/.test(f[0]) && !/Fourier series of a square wave\?/.test(f[0]), `${tag} finds the one answer, without your question (${JSON.stringify(f)})`);

  const line = page.locator(`${A} p`, { hasText: "cosine coefficient" });
  await hoverOn(line, 100);
  ok(await lit(), `${tag} hovering an answer line highlights it`);
  const mark = await S(".hover-mark").boundingBox();
  const lb = await line.boundingBox();
  ok(mark && Math.abs(mark.y + mark.height / 2 - (lb.y + lb.height / 2)) < 6, `${tag} the highlight is on that line`);

  await hoverOn(page.locator(U).first(), 20);
  ok(!(await lit()), `${tag} your own question is not an answer line`);
  await hoverOn(page.locator(SB).first(), 20);
  ok(!(await lit()), `${tag} the sidebar is not an answer`);

  await hoverOn(line, 100);
  const lb2 = await line.boundingBox();
  await page.mouse.dblclick(lb2.x + 100, lb2.y + lb2.height / 2);
  await S(".compose textarea").waitFor({ timeout: 5000 }).catch(() => {});
  ok((await S(".composer .quote").count()) === 1 && /cosine coefficient/.test(await S(".composer .quote").innerText()), `${tag} double-click opens the question box on that line`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  ok((await S(".compose").count()) === 0, `${tag} Escape closes it`);

  // the question goes along with the conversation read from the page: your question
  // (found without its marker) and the answer, in order
  await page.mouse.dblclick(lb2.x + 100, lb2.y + lb2.height / 2);
  await S(".compose textarea").waitFor({ timeout: 5000 });
  await page.keyboard.type("Why do only odd n survive?");
  await page.keyboard.press("Enter");
  const answered = await S('.card .a:has-text("for even")').waitFor({ timeout: 60000 }).then(() => true, () => false);
  const helper = ctx.pages().find((p) => p !== page && p.url().startsWith(`https://${cfg.host}`));
  const sent = helper ? await helper.evaluate(() => window.__lastQ || "").catch(() => "") : "";
  const me = sent.indexOf("What is the Fourier series");
  const marked = sent.indexOf("THE ANSWER MY QUESTION IS ABOUT");
  ok(answered && me >= 0 && marked > me && /cosine coefficient/.test(sent.slice(marked)), `${tag} the conversation goes along: your question, then the marked answer`);
  await page.waitForFunction(() => document.querySelector("margin-notes").shadowRoot.querySelector(".card").matches(":not(.busy):has(.turns)"), null, { timeout: 60000 }).catch(() => {});
  await S('[data-act="del"]').click();
  await page.waitForTimeout(300);
  await page.bringToFront();

  // a new answer streams in: found while it grows, each new line can be hovered
  await page.evaluate(
    ({ name }) =>
      new Promise((done) => {
        const parts = ["<p>Streaming line one about the Gibbs phenomenon near each jump.</p>", "<p>Streaming line two: the overshoot stays near nine percent.</p>", "<p>Streaming line three: it never goes away, it only gets narrower.</p>"];
        let body;
        if (name === "chatgpt") {
          addUser("And what about the Gibbs phenomenon?");
          body = addTurn().body;
        } else {
          const c = turn("And what about the Gibbs phenomenon?");
          body = answer(c, "");
        }
        let i = 0;
        const set = (html) => (body.innerHTML = typeof tt !== "undefined" ? tt.createHTML(html) : html);
        const t = setInterval(() => {
          i++;
          const html = parts.slice(0, Math.ceil(i / 3)).join("");
          const cut = parts[Math.ceil(i / 3) - 1] || "";
          // the last block grows character by character, like a real stream
          set(html.slice(0, html.length - cut.length) + cut.slice(0, Math.round(cut.length * ((i % 3) + 1) / 3)));
          if (i >= 9) clearInterval(t), done();
        }, 60);
      }),
    { name }
  );
  await page.waitForTimeout(300);
  f = await found();
  ok(f.length === 2 && /Streaming line three/.test(f[1]), `${tag} a streamed answer is found once it is there (${f.length} answers)`);
  ok(f.every((t) => !/Gibbs phenomenon\?/.test(t)), `${tag} ...and the new question is not taken for an answer`);
  const sline = page.locator(`${A} p`, { hasText: "Streaming line two" });
  await hoverOn(sline);
  ok(await lit(), `${tag} a line of the streamed answer can be highlighted`);

  // the site re-renders the first answer (React swaps the nodes): hover finds the new ones
  await away();
  await page.evaluate((A) => {
    const b = document.querySelector(A);
    b.replaceWith(b.cloneNode(true));
  }, A);
  await page.waitForTimeout(200);
  await hoverOn(page.locator(`${A} p`, { hasText: "cosine coefficient" }), 100);
  ok(await lit(), `${tag} after the site re-renders an answer, its lines still light up`);

  // the line under the mouse is removed (a virtualised list drops it): the highlight goes too
  await page.evaluate((A) => document.querySelector(A).querySelector("p:nth-of-type(2)").remove(), A);
  await page.waitForTimeout(400);
  ok(!(await lit()), `${tag} a highlight on a removed line goes away`);

  // odd markup that must never break Margin
  await page.evaluate((A) => {
    // (Gemini enforces Trusted Types: HTML goes through the page's own policy)
    const H = (s) => (typeof tt !== "undefined" ? tt.createHTML(s) : s);
    const b = document.querySelector(A);
    const odd = document.createElement("div");
    let deep = odd;
    for (let i = 0; i < 400; i++) deep = deep.appendChild(document.createElement("div"));
    deep.innerHTML = H("<p>Very deep line.</p>");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML = H("<foreignObject width='10' height='10'><p>in svg</p></foreignObject>");
    const shadowHost = document.createElement("div");
    shadowHost.attachShadow({ mode: "open" }).innerHTML = H("<p>inside a shadow root</p>");
    const tpl = document.createElement("template");
    tpl.innerHTML = H("<p>in a template</p>");
    const contents = document.createElement("div");
    contents.style.display = "contents";
    contents.innerHTML = H("<p>A line in a display: contents box.</p><li>stray list item</li><tr><td>stray</td></tr>");
    const empty = document.createElement("p");
    b.append(odd, svg, shadowHost, tpl, contents, empty, document.createElement("table"));
    // and one detached immediately after a mutation fires
    const gone = document.createElement("p");
    gone.textContent = "here and gone";
    b.appendChild(gone);
    queueMicrotask(() => gone.remove());
  }, A);
  await page.waitForTimeout(400);
  await hoverOn(page.locator(`${A} p`, { hasText: "A line in a display: contents box" }));
  ok(await lit(), `${tag} lines still work next to odd markup`);
  await hoverOn(page.locator(`${A} p`, { hasText: "only odd" }), 80);
  ok(await lit(), `${tag} ...and so do the ordinary ones`);

  // client-side navigation to another chat: the old answers go, the new ones are found
  await away();
  await page.evaluate(
    ({ name, other }) => {
      history.pushState(null, "", other);
      if (name === "chatgpt") {
        document.getElementById("col").textContent = "";
        addUser("Explain eigenvalues.");
        addTurn().body.innerHTML = "<p>An eigenvector keeps its direction under the map.</p><p>Its eigenvalue says how much it is stretched.</p>";
      } else {
        const h = document.getElementById("chat-history");
        h.textContent = "";
        const c = turn("Explain eigenvalues.");
        answer(c, "<p>An eigenvector keeps its direction under the map.</p><p>Its eigenvalue says how much it is stretched.</p>");
      }
    },
    { name, other: cfg.other }
  );
  await page.waitForTimeout(1200);
  f = await found();
  ok(f.length === 1 && /eigenvalue says/.test(f[0]), `${tag} after moving to another chat, its answer is found (${JSON.stringify(f)})`);
  const nl = page.locator(`${A} p`, { hasText: "stretched" });
  const nb = await hoverOn(nl);
  ok(await lit(), `${tag} ...and its lines light up`);
  await page.mouse.dblclick(nb.x + 60, nb.y + nb.height / 2);
  await S(".compose textarea").waitFor({ timeout: 5000 }).catch(() => {});
  ok((await S(".composer .quote").count()) === 1 && /stretched/.test(await S(".composer .quote").innerText()), `${tag} ...and double-click asks about the new chat's line`);
  await page.keyboard.press("Escape");

  // a page with no answers at all (an empty new chat) is fine too
  await page.evaluate((name) => {
    history.pushState(null, "", name === "chatgpt" ? "/" : "/app");
    (document.getElementById("col") || document.getElementById("chat-history")).textContent = "";
  }, name);
  await page.waitForTimeout(1000);
  f = await found();
  ok(f.length === 0, `${tag} an empty chat has no answers (${JSON.stringify(f)})`);
  ok(await page.evaluate(() => !!document.querySelector("margin-notes")), `${tag} Margin is still on the page`);

  ok(errors.length === 0, `${tag} Margin threw no errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await ctx.close();
  server.close();
}

for (const s of sites) await run(s);
