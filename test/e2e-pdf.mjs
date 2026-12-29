// Ask Margin on PDFs (mocked, offline). A course site's lecture PDF opens in the browser's own
// viewer as always, with a small "Open with Margin" button in its corner; Margin's viewer opens it
// fast; double-click a line, press Enter, and the answer arrives beside it from a stand-in
// claude.ai. Also: which line you get (two columns, lists, tables, formulas), what the AI is sent,
// Keep (only kept notes are saved and come back), switching back to the browser's viewer, the
// button's ✕, Margin off, Your notes, a PDF from your computer, PDFs that can't be opened,
// right-click → Ask Margin in the browser's viewer, links, zoom, download, print, narrow windows.
// Run: node test/e2e-pdf.mjs   (--shots: screenshots into test/out)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.env.MARGIN_EXT || path.resolve(here, "..");
// "Ask Margin on every website" granted from the start (as if you'd said yes on the welcome page)
const ext = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdf-ext-"));
for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(ext, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
manifest.host_permissions = [...(manifest.host_permissions || []), ...manifest.optional_host_permissions];
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));

const shots = process.argv.includes("--shots") ? path.join(here, "out") : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const ok = (c, m, extra) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${!c && extra !== undefined ? `  ${JSON.stringify(extra)}` : ""}`);
  if (!c) process.exitCode = 1;
};
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
const near = (a, b, by) => Math.abs(a - b) <= by;

// ---------- the PDFs: made here by the browser, so there are no files to keep around ----------
const TOPICS = ["Thermodynamics of open systems", "The second law", "Entropy", "Ideal gases", "Steam tables"];
const section = (i) => {
  const extra =
    i === 1
      ? `<p>In steady flow the stored energy does not change. So the heat added minus the work done equals the change in enthalpy, which is all that the flow carries away. A turbine is the usual example, and a boiler is another.</p>`
      : i === 3
        ? `<p>For any process the entropy change obeys</p><p style="font-size:20px">ΔS = ∫ dQ/T ≥ 0</p>`
        : i === 30
          ? `<p>The Rankine cycle turns heat into work with a pump, a boiler, a turbine and a condenser.</p>`
          : "";
  return `<h2 id="s${i}">${i}. ${TOPICS[(i - 1) % TOPICS.length]}</h2>${extra}${i === 1 ? '<p><a href="#s30">The Rankine cycle is in section 30</a></p>' : ""}${Array.from({ length: 6 }, (_, j) => `<p>Lecture ${i}.${j + 1}. A control volume exchanges mass, heat and work with its surroundings. Section ${i} looks at case ${j + 1}, where the inlet and outlet states are known and the work output follows from them.</p>`).join("")}`;
};
const HANDOUT_HTML = `<html><head><title>Week 4 handout</title><style>body{font:14px/1.5 Georgia;margin:40px} .two{columns:2;column-gap:40px;text-align:justify;hyphens:manual} td,th{border:1px solid #999;padding:5px 12px;text-align:left} table{border-collapse:collapse;margin:14px 0} p.li{margin:4px 0 4px 20px}</style></head><body>
<h1>Cells and membranes</h1>
<div class="two"><p>The membrane keeps the inside of the cell apart from the outside. It is not a wall, because it decides what comes in and what goes out. Small molecules without a charge slip straight through it.</p>
<p>Ions need help from proteins that sit in the membrane. Each protein lets one kind of ion through and turns away the rest. Some of them spend energy to push ions against their slope, and these are called pumps.</p></div>
<p>Three ways across:</p>
<p class="li">•  Diffusion: a substance spreads from where there is a lot of it to where there is little.</p><p class="li">•  Active transport costs the cell energy.</p>
<table><tr><th>Way across</th><th>Needs energy?</th><th>Example</th></tr><tr><td>Diffusion</td><td>No</td><td>Oxygen</td></tr><tr><td>Active transport</td><td>Yes</td><td>The sodium pump</td></tr></table>
<p>The best an engine can do is</p>
<math display="block" style="font-size:20px"><mi>η</mi><mo>=</mo><mn>1</mn><mo>−</mo><mfrac><msub><mi>T</mi><mi>c</mi></msub><msub><mi>T</mi><mi>h</mi></msub></mfrac></math>
<p>where both temperatures are in kelvin.</p></body></html>`;
const maker = await chromium.launch();
const mk = await maker.newPage();
await mk.setContent(`<html><head><title>ME 201 Lecture Notes</title></head><body style="font:15px/1.6 Georgia;margin:48px"><h1>ME 201 Lecture Notes</h1>${Array.from({ length: 40 }, (_, i) => section(i + 1)).join('<div style="break-after:page"></div>')}</body></html>`);
const LECTURE = await mk.pdf({ format: "A4" });
await mk.setContent(`<html><head><title>Week 2 slides</title></head><body style="font:28px/1.4 system-ui;margin:60px"><h1>Week 2: Heat engines</h1><p>A heat engine turns part of the heat it takes in into work.</p><div style="break-after:page"></div><h1>Carnot efficiency</h1><p>No engine between two temperatures beats the Carnot efficiency.</p></body></html>`);
const SLIDES = await mk.pdf({ width: "1280px", height: "720px" });
await mk.setContent(HANDOUT_HTML);
const HANDOUT = await mk.pdf({ format: "A4" });
// (a paper in two columns: one sentence starts at the foot of the first and ends at the top of the second)
await mk.setContent(`<html><head><title>Oscillators</title></head><body style="font:14px/1.5 Georgia;margin:40px"><div style="columns:2;column-gap:40px;height:106px;column-fill:auto"><p style="margin:0">${"Close to a minimum every smooth curve looks like a parabola. ".repeat(3)}The energies of the oscillator are equally spaced, however far up the ladder you look, and the lowest of them, the ground state, sits half a step above zero. ${"It never rests completely. ".repeat(4)}</p></div></body></html>`);
const COLUMNS = await mk.pdf({ format: "A4" });
await mk.setContent(`<body style="margin:0"><canvas id="c" width="800" height="1100"></canvas><script>const g=c.getContext("2d");g.fillStyle="#eee";g.fillRect(0,0,800,1100);g.fillStyle="#333";g.font="28px serif";for(let i=0;i<20;i++)g.fillText("A page of a book, photographed",80,90+i*48)</script></body>`);
const SCAN = await mk.pdf({ width: "800px", height: "1100px", printBackground: true });
await maker.close();
// (a handful of bytes, so it's read at once)
const ONEPAGE = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 48>>stream
BT /F1 18 Tf 72 700 Td (Bring your notes) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`);
// (older LaTeX: letters are pictures with a number, "fi" is 28 = \034)
const OLDTEX = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 58>>stream
BT /F1 18 Tf 72 700 Td (The de\\034nition is short) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type3/FontBBox[0 0 500 700]/FontMatrix[.001 0 0 .001 0 0]/CharProcs<</g 6 0 R>>/Encoding<</Type/Encoding/Differences[0 ${"/g ".repeat(28)}/a28 ${"/g ".repeat(3)}]>>/FirstChar 0/LastChar 127/Widths[${"600 ".repeat(128)}]/Resources<<>>>>endobj
6 0 obj<</Length 33>>stream
600 0 0 0 500 700 d1 0 0 400 500 re f
endstream endobj
trailer<</Root 1 0 R>>
%%EOF`);
// (slides by LaTeX number their points without a dot; and a sentence whose second line starts with a number)
const POINTS_TEXT = `BT /F1 16 Tf 72 700 Td (1) Tj 24 0 Td (Cut the list of sites into blocks that overlap) Tj -24 -20 Td (2) Tj 24 0 Td (Work out one family tree for every block) Tj -24 -60 Td (For the whole group of forty people we bought) Tj 0 -20 Td (2 apples each, and they were gone by noon.) Tj 0 -60 Td (What we never get to see is the value of) Tj 0 -20 Td (B.) Tj ET BT /F1 12 Tf 72 400 Td (To fit the model to the data, type this:) Tj /F2 12 Tf 0 -16 Td (> first <- lm\\(sales ~ year,) Tj 0 -14 Td (            data = shops\\)) Tj 0 -14 Td (> second <- update\\(first, . ~ . + region\\)) Tj 0 -14 Td (> plot\\(second\\)) Tj ET`;
const POINTS = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>>>>>endobj
4 0 obj<</Length ${POINTS_TEXT.length}>>stream
${POINTS_TEXT}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
6 0 obj<</Type/Font/Subtype/Type1/BaseFont/Courier>>endobj
trailer<</Root 1 0 R>>
%%EOF`);
// (landscape pages, stored upright and turned: 90, 180 and 270 degrees)
const TURNS = [[90, "0 1 -1 0 72 72", "612 792"], [180, "-1 0 0 -1 720 72", "792 612"], [270, "0 -1 1 0 540 720", "612 792"]];
const TURNED = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[${TURNS.map((_, i) => `${4 + 2 * i} 0 R`).join(" ")}]/Count 3>>endobj
3 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
${TURNS.map(([deg, m, size], i) => {
  const text = `BT /F1 20 Tf ${m} Tm (This page is stored turned by ${deg} degrees.) Tj 0 -60 Td (The second line says something else.) Tj ET`;
  return `${4 + 2 * i} 0 obj<</Type/Page/Parent 2 0 R/Rotate ${deg}/MediaBox[0 0 ${size}]/Contents ${5 + 2 * i} 0 R/Resources<</Font<</F1 3 0 R>>>>>>endobj\n${5 + 2 * i} 0 obj<</Length ${text.length}>>stream\n${text}\nendstream endobj`;
}).join("\n")}
trailer<</Root 1 0 R>>
%%EOF`);
// (one page with a password on it, "open sesame")
const PROTECTED = Buffer.from("JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSCj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhIC9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nIC9OYW1lIC9GMSAvU3VidHlwZSAvVHlwZTEgL1R5cGUgL0ZvbnQKPj4KZW5kb2JqCjMgMCBvYmoKPDwKL0NvbnRlbnRzIDggMCBSIC9NZWRpYUJveCBbIDAgMCA2MTIgNzkyIF0gL1BhcmVudCA3IDAgUiAvUmVzb3VyY2VzIDw8Ci9Gb250IDEgMCBSIC9Qcm9jU2V0IFsgL1BERiAvVGV4dCAvSW1hZ2VCIC9JbWFnZUMgL0ltYWdlSSBdCj4+IC9Sb3RhdGUgMCAvVHJhbnMgPDwKCj4+IAogIC9UeXBlIC9QYWdlCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9QYWdlTW9kZSAvVXNlTm9uZSAvUGFnZXMgNyAwIFIgL1R5cGUgL0NhdGFsb2cKPj4KZW5kb2JqCjUgMCBvYmoKPDwKL0F1dGhvciAoXDI2MFwwMDBNXDMxMmRcMjIwXDMxNVwwMjRhKSAvQ3JlYXRpb25EYXRlIChcMjI1VFwwMjBcMjI0L1wzMTNcMjIzUyBcMDM0XDIyMFwyNzByXDMxNlwyNDB3IFwzMDJkN1wyNDNyXDI0NykgL0NyZWF0b3IgKFwyNjBcMDAwTVwzMTJkXDIyMFwzMTVcMDI0YSkgL0tleXdvcmRzICgpIC9Nb2REYXRlIChcMjI1VFwwMjBcMjI0L1wzMTNcMjIzUyBcMDM0XDIyMFwyNzByXDMxNlwyNDB3IFwzMDJkN1wyNDNyXDI0NykgL1Byb2R1Y2VyIChcMjAzXDAxM1JcMzEzb1wyMTFcMzU2XDAwMHBcMDE3XDM2MFwzMTRcMDA3XDMzMFwzMzZcKGlcMjAwNWJcMzUyYlwyNTVcMjI1XDAyNFFzXDAxN1wyMjZcMjAwUS1aXDI3M1wyNjVNKSAKICAvU3ViamVjdCAoXDI0NFwwMDBRXDMyNHhcMjM2XDMxM1wwMDd7SlwzMDQpIC9UaXRsZSAoXDIyNFwwMjZDXDMxMT1cMjM0XDMxNFwwMjJlSlwzMjJcMzczKSAvVHJhcHBlZCAvRmFsc2UKPj4KZW5kb2JqCjYgMCBvYmoKPDwKL0ZpbHRlciAvU3RhbmRhcmQgL0xlbmd0aCAxMjggL08gPDlGNTREQTc0QUI2RDlCN0M5MUU1QUNGQkZGRjJEQkNEMUQzM0E5NzkzMUU0MjE4REU2NzUyMkU0RDFGRTU3MTA+IC9QIC00IC9SIDMgL1UgPDQ1QTdDMEE2MjYzMTg1MUIzRkY0RjFEMEREQjdDMzFFMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA+IAogIC9WIDIKPj4KZW5kb2JqCjcgMCBvYmoKPDwKL0NvdW50IDEgL0tpZHMgWyAzIDAgUiBdIC9UeXBlIC9QYWdlcwo+PgplbmRvYmoKOCAwIG9iago8PAovRmlsdGVyIFsgL0FTQ0lJODVEZWNvZGUgL0ZsYXRlRGVjb2RlIF0gL0xlbmd0aCAxMTYKPj4Kc3RyZWFtChJ4ICnvJdnzBztOWUWPnVPPcSG2FOxO7qgBqJjsxRQ8IGlkxl77dxfqQdm9aM+evI/WpJgE0WkduNp0Sz/HLo9lGR7kLQxqe49IIT0I30kUx8iAnJwsFLf7kCdM2dQhr/x8Hq2V8DvAydOZY/JxyXjWGSdFZW5kc3RyZWFtCmVuZG9iagp4cmVmCjAgOQowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwNjEgMDAwMDAgbiAKMDAwMDAwMDA5MiAwMDAwMCBuIAowMDAwMDAwMTk5IDAwMDAwIG4gCjAwMDAwMDAzOTIgMDAwMDAgbiAKMDAwMDAwMDQ2MCAwMDAwMCBuIAowMDAwMDAwOTQ5IDAwMDAwIG4gCjAwMDAwMDExNTkgMDAwMDAgbiAKMDAwMDAwMTIxOCAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9FbmNyeXB0IDYgMCBSCi9JRCAKWzw5YTFkOGIyNjkxYTgxMTQxNTg4YzAxZjExMjAwY2E2ZT48OWExZDhiMjY5MWE4MTE0MTU4OGMwMWYxMTIwMGNhNmU+XQolIFJlcG9ydExhYiBnZW5lcmF0ZWQgUERGIGRvY3VtZW50IC0tIGRpZ2VzdCAob3BlbnNvdXJjZSkKCi9JbmZvIDUgMCBSCi9Sb290IDQgMCBSCi9TaXplIDkKPj4Kc3RhcnR4cmVmCjE0MjQKJSVFT0YK", "base64");

// ---------- a course site, and a stand-in claude.ai ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdf-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=claude.ai"], { stdio: "ignore" });
const sse = (text) => {
  let s = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { uuid: `a-${Math.random().toString(36).slice(2, 8)}`, model: "claude-haiku-5-5-20261001" } })}\n\n`;
  for (const p of text.match(/.{1,16}/gs)) s += `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`;
  return s + `event: message_stop\ndata: {"type":"message_stop"}\n\n`;
};
const bodies = []; // every question claude.ai got
const uploads = []; // pictures uploaded to claude.ai
const pdfGets = []; // the course site's PDFs, fetched: { path, cookie }
const FILES = { "/files/onepage.pdf": ONEPAGE, "/files/oldtex.pdf": OLDTEX, "/files/points.pdf": POINTS, "/files/turned.pdf": TURNED, "/files/lecture.pdf": LECTURE, "/files/42/download": LECTURE, "/files/slides.pdf": SLIDES, "/files/handout.pdf": HANDOUT, "/files/scan.pdf": SCAN, "/files/columns.pdf": COLUMNS, "/files/protected.pdf": PROTECTED };
const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
  const host = req.headers.host || "";
  const u = new URL(req.url, "https://x");
  const p = u.pathname;
  const json = (code, obj) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(obj)));
  const bytes = [];
  req.on("data", (c) => bytes.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(bytes);
    if (host.startsWith("claude.ai")) {
      if (/\/upload(-file)?$/.test(p) && req.method === "POST") {
        const type = (raw.toString("latin1").match(/Content-Type: (image\/[\w+.-]+)/i) || [])[1] || "";
        uploads.push({ type, size: raw.length });
        return json(200, { success: true, file_uuid: `f1e5a7e0-0000-4000-8000-${String(uploads.length).padStart(12, "0")}`, file_kind: "image", file_name: "picture" });
      }
      if (p.startsWith("/__mock/")) {
        const f = path.join(path.resolve(here, ".."), "vendor/katex", path.basename(p));
        res.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/javascript" });
        return res.end(fs.readFileSync(f));
      }
      if (p === "/api/organizations") return json(200, [{ uuid: "org-1", capabilities: ["chat"] }]);
      if (p.endsWith("/chat_conversations") && req.method === "GET") return json(200, []);
      if (p.endsWith("/chat_conversations") && req.method === "POST") {
        const b = JSON.parse(raw.toString());
        return json(200, { uuid: b.uuid, name: b.name, ...(b.is_temporary ? { is_temporary: true } : {}) });
      }
      if (p.endsWith("/completion")) {
        const b = JSON.parse(raw.toString());
        bodies.push(b);
        const line = (b.prompt.match(/⟦([\s\S]*?)⟧/) || [])[1] || "";
        const text = /ΔS/.test(line)
          ? "It says the **entropy** of a closed system never goes down: $\\Delta S \\ge 0$.\n\nSubject: Thermodynamics\nNote title: Entropy never decreases"
          : /My question about that part: Where else/.test(b.prompt)
            ? "Every power plant runs on it: see the Rankine cycle [p. 30]. It leans on two laws [p. 1, 2], not on [p. 99].\n\nSubject: Thermodynamics\nNote title: Where it comes back"
          : /My question about that part: As chemistry/.test(b.prompt)
            ? "Water turns to steam: $\\ce{H2O(l) -> H2O(g)}$.\n\nSubject: Thermodynamics\nNote title: Water turns to steam"
          : /My question about that part: Why is that/.test(b.prompt)
            ? "Because nothing piles up inside: what flows in each second flows out, so the energy stored stays the same.\n\nSubject: Thermodynamics\nNote title: Steady flow, explained"
            : "It's the first law for a steady flow: the heat in minus the work out is carried away as enthalpy.\n\nSubject: Thermodynamics\nNote title: The steady-flow energy equation";
        setTimeout(() => {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.end(sse(text));
        }, 300);
        return;
      }
      if (p.startsWith("/api/")) return json(200, {});
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(fs.readFileSync(path.join(here, "mock-claude.html")));
    }
    // the course site
    if (p.startsWith("/files/")) pdfGets.push({ path: p, cookie: req.headers.cookie || "" });
    if (FILES[p]) {
      res.writeHead(200, { "content-type": "application/pdf", "cache-control": "no-store", ...(p.endsWith("/download") ? { "content-disposition": 'inline; filename="ME201 Lecture 3.pdf"' } : {}) });
      return res.end(FILES[p]);
    }
    if (p === "/files/get") return res.writeHead(200, { "content-type": "application/pdf", "cache-control": "no-store" }), res.end(u.searchParams.get("id") === "1" ? LECTURE : SLIDES);
    if (p === "/files/private.pdf") return res.writeHead(401, { "content-type": "text/html" }), res.end("<h1>Please sign in</h1>");
    if (p === "/embedded") return res.writeHead(200, { "content-type": "text/html" }), res.end(`<!doctype html><title>Week 3</title><h1>Week 3</h1><iframe src="/files/slides.pdf" width="800" height="600"></iframe>`);
    if (p === "/login") return res.writeHead(200, { "set-cookie": "session=s3cret; Path=/; Secure; SameSite=Lax", "content-type": "text/html" }), res.end("<p>Signed in</p>");
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>ME 201</title><h1>ME 201: Week 3</h1><p><a id="lecture" href="/files/lecture.pdf">Lecture 3 notes (PDF)</a></p>`);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
// (another browser: MARGIN_BROWSER=/path/to/msedge node test/e2e-pdf.mjs)
const BROWSER = process.env.MARGIN_BROWSER ? { executablePath: process.env.MARGIN_BROWSER } : { channel: "chromium" };
const ours = (w) => /\/src\/background\.js$/.test(w.url());
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdf-")), {
  ...BROWSER,
  headless: true,
  viewport: { width: 1440, height: 900 },
  ...(shots ? { deviceScaleFactor: 2 } : {}),
  ignoreHTTPSErrors: true,
  acceptDownloads: true,
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    "--no-proxy-server",
    `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP school.example:443 127.0.0.1:${port},MAP mybank.example:443 127.0.0.1:${port},MAP * ~NOTFOUND`,
    "--ignore-certificate-errors",
    "--disable-features=DisableLoadExtensionCommandLineSwitch",
  ],
});
const sw = ctx.serviceWorkers().find(ours) || (await ctx.waitForEvent("serviceworker", { predicate: ours }));
const extId = sw.url().split("/")[2];
await new Promise((r) => setTimeout(r, 1200));
for (const p of ctx.pages()) if (p.url().includes("popup.html")) await p.close();
const registered = async () => {
  for (let i = 0; i < 40 && !(await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)); i++) await new Promise((r) => setTimeout(r, 100));
};
await sw.evaluate(() => chrome.storage.local.set({ web: true, onboarded: true }));
await registered();
const stored = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((r) => r[key]), k);
const shot = async (pg, name) => shots && (await pg.waitForTimeout(400), await pg.screenshot({ path: path.join(shots, `pdf-${name}.png`) }));

const page = ctx.pages()[0] || (await ctx.newPage());
page.on("pageerror", (e) => ok(false, "no errors on the page", e.message));
page.on("console", (m) => m.type() === "error" && !/favicon|ERR_|net::|status of 40/.test(m.text()) && console.log("CONSOLE", m.text()));
const LECTURE_URL = "https://school.example/files/lecture.pdf";
const viewer = (q) => `chrome-extension://${extId}/src/pdf.html?${new URLSearchParams(q)}`;
const btn = (pg) => pg.locator("margin-pdf-button");
const inViewer = (pg) => pg.url().startsWith(`chrome-extension://${extId}/src/pdf.html`);
const waitFor = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
};
// (its words are read, and Margin is up: 30 ms after the first page shows, more on a busy computer)
const ready = (pg) => pg.waitForFunction(() => window.__marginPdf && window.__marginPdf.textReady && document.querySelector("margin-page"), null, { timeout: 20000 });

// ---------- 1. the browser's own viewer stays the default; a small button opens Margin's ----------
await page.goto("https://school.example/login"); // (signed in to the course site: a cookie, like Canvas's)
await page.goto("https://school.example/course");
await page.click("#lecture");
await page.waitForURL(LECTURE_URL);
await btn(page).waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
ok(page.url() === LECTURE_URL, "a PDF opens in the browser's own viewer, as always (Margin doesn't take it over)");
ok((await btn(page).count()) === 1, "and Margin adds one small button in its corner");
await page.waitForTimeout(700);
const b0 = await btn(page).locator(".b").boundingBox();
ok(b0 && b0.x <= 20 && b0.y + b0.height >= 900 - 20 && b0.height < 37, "it sits small in the bottom left corner (over the page list or the grey, not the text)", b0);
ok(await btn(page).locator(".label").evaluate((e) => e.textContent === "Open with Margin" && e.getBoundingClientRect().width > 60), "at first it says what it does: Open with Margin");
await shot(page, "1-browser-viewer-button");
await page.waitForTimeout(5000);
ok((await btn(page).locator(".b").boundingBox()).width > 120 && (await btn(page).locator(".x").isVisible()), "its words stay, with a ✕ beside them: you don't have to know the pen, or go looking in a menu");
await sw.evaluate(() => chrome.storage.local.set({ pdfUsed: 3 }));
await page.reload();
await btn(page).waitFor({ state: "attached", timeout: 8000 });
await page.waitForTimeout(700);
const folded = await btn(page).locator(".b").boundingBox();
ok(folded && folded.width <= 40, "once you've used it a few times it's just a small pen, out of the way", folded);
await shot(page, "2-button-folded");
await btn(page).locator(".go").hover();
await page.waitForTimeout(500);
ok((await btn(page).locator(".b").boundingBox()).width > 120 && (await btn(page).locator(".x").isVisible()), "pointing at it shows its words again, and the ✕");
await page.mouse.move(700, 400);
await sw.evaluate(() => chrome.storage.local.remove("pdfUsed"));

// ---------- 2. Margin's viewer: fast, the PDF's name, selectable text ----------
const gets = pdfGets.length;
const t0 = Date.now();
await btn(page).locator(".go").click();
await waitFor(async () => inViewer(page));
await page.waitForSelector('.page[data-page="1"] .textLayer span', { timeout: 10000 });
const opened = Date.now() - t0;
ok(inViewer(page) && page.url().includes(`file=${encodeURIComponent(LECTURE_URL)}`), "the button opens the PDF in Margin's viewer, in the same tab");
const own = pdfGets.slice(gets);
ok(own.length > 0 && own.every((g) => /session=s3cret/.test(g.cookie)), "Margin's viewer fetches the PDF with your login to the site (its cookie goes along)", own);
ok(opened < 2500, `the first page is there, with text you can select, ${opened} ms after the click`, opened);
await waitFor(() => page.evaluate(() => document.getElementById("name").textContent === "ME 201 Lecture Notes"));
ok((await page.locator("#name").textContent()) === "ME 201 Lecture Notes" && (await page.title()) === "ME 201 Lecture Notes", "the bar and the tab show the PDF's own title");
ok((await page.locator("#pageCount").textContent()) === "40", "40 pages");
ok(/^Open in .+'s viewer$/.test((await page.locator("#usual").textContent()).trim()), "a quiet way back to the browser's viewer in the bar");
const pg1 = await page.locator('.page[data-page="1"]').boundingBox();
ok(pg1 && Math.abs(1440 - (pg1.x + pg1.width) - pg1.x) <= 1 && pg1.x >= 300, "the page is in the middle, with room beside it for Margin's notes", pg1);
await ready(page);
const hint = () => page.locator("#hint").evaluate((e) => ({ on: e.classList.contains("on"), text: e.innerText, left: e.getBoundingClientRect().left }));
ok((await hint()).on && /^Double-click a line/.test((await hint()).text) && (await hint()).left >= pg1.x + pg1.width, "the first time, a quiet line in that room says what to do: double-click a line", await hint());
// (the pages drawn at full size, and all drawings together, in millions of dots; how they look as you zoom: e2e-pdf-zoom.mjs)
const drawn = () =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll(".page canvas")].map((c) => ({ n: +c.closest(".page").dataset.page, full: c.width > 0.95 * c.closest(".page").offsetWidth * devicePixelRatio, dots: c.width * c.height }));
    return { full: all.filter((c) => c.full).map((c) => c.n), dots: all.reduce((sum, c) => sum + c.dots, 0) / 1e6 };
  });
ok((await drawn()).full.length <= 5, "only the pages near you are drawn", await drawn());
await shot(page, "3-margin-viewer");

// ---------- helpers ----------
const M = (sel) => page.locator("margin-page").locator(sel);
// where some words are on a page of the PDF (scrolled into view first)
const spot = (pg, n, words) =>
  pg.evaluate(
    async ([n, words]) => {
      const el = window.__marginPdf.pageEl(n);
      const find = () => {
        const w = document.createTreeWalker(el.querySelector(".textLayer") || el, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) if (t.data.includes(words)) return t;
        return null;
      };
      const t = find();
      if (!t) return null;
      const r = document.createRange();
      r.setStart(t, t.data.indexOf(words));
      r.setEnd(t, t.data.indexOf(words) + words.length);
      let b = r.getBoundingClientRect();
      if (b.top < 70 || b.bottom > innerHeight - 220) scrollBy(0, b.top - innerHeight * 0.35);
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      b = r.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, x: b.left + b.width / 2, y: b.top + b.height / 2 };
    },
    [n, words]
  );
// double-click words on a page; what Margin took, and where things are
const dbl = async (pg, n, words) => {
  const at = await spot(pg, n, words);
  if (!at) return { missing: words };
  await pg.mouse.dblclick(at.x, at.y);
  await pg.waitForTimeout(200);
  const got = await pg.evaluate(() => {
    const root = document.querySelector("margin-page").shadowRoot;
    const card = root.querySelector(".card.asking");
    if (!card) return null;
    const box = (e) => (({ left, right, top, bottom, width, height }) => ({ left, right, top, bottom, width, height }))(e.getBoundingClientRect());
    const q = card.querySelector(".quote");
    const wire = root.querySelector(".wires g.on path, .wires path");
    return {
      card: box(card),
      line: (q.querySelector("img") || {}).alt || q.textContent,
      picture: !!q.querySelector("img"),
      typing: root.activeElement === card.querySelector("textarea"),
      bands: [...document.querySelectorAll(".band.on")].map(box),
      wire: wire ? box(wire) : null,
    };
  });
  return { at, ...got };
};
const enter = async (pg, text = "") => {
  if (text) await pg.keyboard.type(text);
  await pg.keyboard.press("Enter");
};
const esc = async (pg) => {
  await pg.keyboard.press("Escape");
  await pg.waitForTimeout(120);
};

// ---------- 3. double-click a line, press Enter: the answer beside it ----------
const LINE = "In steady flow the stored energy does not change.";
const first = await dbl(page, 1, "steady flow the stored");
ok(first.line === LINE, "double-click a line: Margin takes the sentence you clicked", first.line);
ok(first.typing, "...and its question box is open, ready to type in");
ok(first.card.left >= pg1.x + pg1.width && near(first.card.top, first.at.top, 40), "...beside the page, level with the line", first);
ok(first.bands.length === 1 && near(first.bands[0].top, first.at.top, 6) && first.bands[0].right < pg1.x + pg1.width, "the line gets one calm band of colour", first.bands);
ok(first.wire && near(first.wire.right, first.card.left, 3) && first.wire.left > first.bands[0].left, "and a fine line joins the two", first.wire);
ok(!(await hint()).on, "the first-time line has gone");
await shot(page, "4-question-box");
await enter(page, "What does this mean?");
await M('.card .a:has-text("first law for a steady flow")').waitFor({ timeout: 30000 });
ok(true, "the answer arrives in a note");
const card = await M(".card").boundingBox();
ok(card && card.x >= pg1.x + pg1.width && near(card.y, first.at.top, 60), "beside its line", { card, line: first.at });
ok((await M(".card .title").innerText()) === "The steady-flow energy equation", "with a title of its own");
ok((await M(".card .keep").textContent()).trim() === "Keep", "and a Keep button");
await M(".toast").waitFor({ timeout: 4000 }).catch(() => {});
ok(/^Keep the notes you want/.test(await M(".toast").innerText().catch(() => "")), "once, a word on Keep: the rest go when you close the PDF");
await shot(page, "5-note-beside-line");

// ---------- 4. what the AI got ----------
const asked = bodies.at(-1) || { prompt: "" };
ok(/I'm reading a PDF/.test(asked.prompt) && /The PDF: "ME 201 Lecture Notes" \(https:\/\/school\.example\/files\/lecture\.pdf\), 40 pages\./.test(asked.prompt), "the AI is told it's a PDF, with its name, address and length");
ok(/<the_pdf>\n\[p\. 1: ME 201 Lecture Notes · 1\. Thermodynamics of open systems\]\n/.test(asked.prompt) && norm(asked.prompt).includes(`⟦${LINE}⟧`) && /It's on p\. 1 of 40, “ME 201 Lecture Notes/.test(asked.prompt), "it gets the PDF's text, page by page with each page's title, your line marked, and where that is", asked.prompt.slice(0, 900));
ok(/\n\[p\. 2: 2\. The second law\]\n/.test(asked.prompt) && (/\n\[p\. 40: /.test(asked.prompt) || /\[Left out here: [^\]]*p\. 40 40\. Steam tables\]/.test(asked.prompt)), "...all of it, or what fits, with the titles of the rest", asked.prompt.match(/\[Left out here:[^\]]*\]/));
ok(/Make the answer fit this text, not the subject in general/.test(asked.prompt) && !/my_earlier_notes/.test(asked.prompt), "and is asked to answer for this very text");
ok(!/chrome-extension|Open in|Double-click a line|Keep this note/.test(asked.prompt), "nothing of the viewer's own buttons or Margin's notes gets in");
ok(!(asked.files || []).length, "a line of words goes without a picture");

// ---------- 5. Keep: only kept notes are saved, and come back ----------
const KEY = "margin-web:https://school.example/files/lecture.pdf";
await page.waitForTimeout(500);
ok((await stored(KEY)) === undefined, "a note you don't keep isn't saved anywhere");
const halfTyped = () => sw.evaluate(() => chrome.storage.local.get(null).then((all) => Object.entries(all).filter(([k]) => k.startsWith("typing:")).map(([, v]) => v.text)));
await M(".card .foot textarea").fill("And half");
await page.waitForTimeout(600);
ok(!(await halfTyped()).length, "...nor what you half typed in it", await halfTyped());
await M(".card .keep").click();
await page.waitForTimeout(500);
ok((await halfTyped()).join() === "And half", "...only once you keep it", await halfTyped());
await M(".card .foot textarea").fill("");
const kept = await stored(KEY);
ok(kept && kept.pdf === true && kept.notes.length === 1 && kept.notes[0].keep === true && kept.notes[0].page === 1 && kept.title === "ME 201 Lecture Notes", "Keep saves it with the PDF, and its page", kept && { title: kept.title, n: kept.notes.length, page: (kept.notes[0] || {}).page });
ok((await M(".card .keep").textContent()).includes("Kept"), "and the button says Kept");
// a second note, not kept; asked by dragging over a few words, as on any website
{
  const a = await spot(page, 2, "A control volume exchanges");
  await page.mouse.move(a.left + 1, a.y);
  await page.mouse.down();
  await page.mouse.move(a.right - 1, a.y, { steps: 8 });
  await page.mouse.up();
  await M(".pill .ask").waitFor({ timeout: 4000 });
  ok(norm(await page.evaluate(() => getSelection().toString())) === "A control volume exchanges" && (await M(".pill .no").count()) === 0, "you can also drag over exactly the words you mean: Ask Margin shows by the mouse");
  await M(".pill .ask").click();
}
await M(".card.asking .field textarea").waitFor();
await enter(page, "Why is that?");
await M('.card .a:has-text("nothing piles up")').waitFor({ timeout: 30000 });
ok(/<my_earlier_notes>[^<]*- p\. 1, "In steady flow the stored energy does not change\."\. I asked: What does this mean\? You said: It's the first law for a steady flow[^<]*<\/my_earlier_notes>/.test(bodies.at(-1).prompt), "the next question goes with what you asked before, and what you were told", (bodies.at(-1).prompt.match(/<my_earlier_notes>[^<]*/) || [])[0]);
await page.waitForTimeout(500);
ok((await stored(KEY)).notes.length === 1, "a second note you don't keep stays out of storage");
await page.reload();
await ready(page);
ok(await waitFor(async () => (await M(".card").count()) === 2), "the tab loads again (or was asleep): both are there, also the one you didn't keep", await M(".card").count());
ok((await stored(KEY)).notes.length === 1, "...and it's still not stored");
{
  const at = page.url(); // (closed, and opened again)
  await page.goto("about:blank");
  await page.goto(at);
}
await ready(page);
await M(".card").first().waitFor({ timeout: 8000 }).catch(() => {});
await page.waitForTimeout(600);
ok((await M(".card").count()) === 1, "close the PDF and open it again: the kept note is back, the other is gone", await M(".card").count());
{
  const line = await spot(page, 1, "steady flow the stored");
  await page.waitForTimeout(300);
  const back = await M(".card").boundingBox();
  ok(back && line && near(back.y, line.top, 60) && back.x > pg1.x + pg1.width, "beside its line again", { back, line });
  ok((await page.locator(".page .band").count()) === 1, "with its line softly tinted");
  ok(await M(".wires path").count(), "and the fine line between them");
}

// ---------- 5b. the note as on any website: big, and back; under the bar as the page scrolls ----------
{
  const atTop = () => page.evaluate(() => { const el = document.elementFromPoint(720, 20); return el.closest("#bar") ? "bar" : el.localName; }); // prettier-ignore
  await M(".card .head").first().hover({ position: { x: 40, y: 14 } });
  await page.waitForTimeout(300);
  await M('.card [data-act="expand"]').first().click();
  await page.waitForTimeout(500);
  const big = await M(".card.big").boundingBox();
  ok(big && big.width > 700 && near(big.x + big.width / 2, 720, 12) && (await atTop()) === "margin-page", "make a note bigger: it opens in the middle, over the viewer's bar too", { big, top: await atTop() });
  await page.keyboard.press("Escape");
  await waitFor(async () => (await M(".card.big, .big-shade").count()) === 0, 2000);
  await waitFor(async () => (await atTop()) === "bar", 2000);
  ok((await M(".card.big").count()) === 0 && (await atTop()) === "bar", "...and Esc puts it back, under the bar", await atTop());
  const c = await M(".card").first().boundingBox();
  await page.mouse.move(300, 500);
  await page.mouse.wheel(0, Math.round(c.y - 20));
  await page.waitForTimeout(500);
  const [x, y] = await M(".card").first().boundingBox().then((b) => [b.x + b.width / 2, b.y]);
  const over = await page.evaluate((x) => !!document.elementFromPoint(x, 24).closest("#bar"), x);
  ok(over && y < 40, "scroll on: the note goes under the viewer's bar, like the page", { y, over });
  await page.mouse.wheel(0, -4000);
  await page.waitForTimeout(400);
}

// ---------- 5c. the same PDF in two tabs ----------
{
  const two = await ctx.newPage();
  await two.goto(viewer({ file: LECTURE_URL }));
  await ready(two);
  const cards = (pg) => pg.locator("margin-page").locator(".card");
  ok(await waitFor(async () => (await cards(two).count()) === 1), "the same PDF in a second tab: the kept note is there too");
  await dbl(two, 2, "exchanges mass");
  await enter(two, "As chemistry, please");
  await cards(two).filter({ hasText: "turns to steam" }).locator(".keep").click();
  await cards(two).locator(".katex").first().waitFor({ timeout: 6000 }).catch(() => {});
  const chem = await cards(two).filter({ hasText: "turns to steam" }).evaluate((e) => [!!e.querySelector(".a .katex"), !!e.querySelector(".katex-error"), e.querySelector(".a").textContent.includes("\\ce")]);
  ok(chem[0] && !chem[1] && !chem[2], "chemistry in an answer is drawn as chemistry", chem);
  ok(await waitFor(async () => (await stored(KEY)).notes.length === 2 && (await cards(page).count()) === 2), "keep one there: both are saved, and it comes up in the first tab", [(await stored(KEY)).notes.length, await cards(page).count()]);
  await cards(two).filter({ hasText: "turns to steam" }).locator(".keep").click();
  ok(await waitFor(async () => (await stored(KEY)).notes.length === 1 && (await cards(page).count()) === 1), "take it back there: it goes in both", [(await stored(KEY)).notes.length, await cards(page).count()]);
  await two.close();
}

// ---------- 6. a line of maths: as it looks on the page, and a picture of it goes along ----------
const maths = await dbl(page, 3, "ΔS");
maths.picture = maths.picture || (await waitFor(async () => (await M(".card.asking img").count()) > 0, 4000)); // (its page may still be being drawn)
ok(maths.picture && maths.card.left > maths.at.right, "double-click a formula: the question box shows it as it looks on the page", { ...maths, wire: undefined });
ok(maths.bands.length === 1, "...with one band over all of it", maths.bands);
{
  // the same on a page that's still being drawn (a busy computer)
  await page.keyboard.press("Escape");
  await page.evaluate(() => { const P = window.__marginPdf; const { look } = P; const from = performance.now(); P.look = (r) => (performance.now() - from < 1200 ? false : look(r)); }); // prettier-ignore
  const early = await dbl(page, 3, "ΔS");
  await page.keyboard.type("What");
  const came = await waitFor(async () => (await M(".card.asking img").count()) > 0, 4000);
  ok(!early.picture && came && (await M(".card.asking textarea").inputValue()) === "What", "its page isn't drawn yet? The picture comes a moment later, and what you're typing stays", [early.picture, came, await M(".card.asking textarea").inputValue()]);
  await M(".card.asking textarea").fill("");
}
await enter(page, "What does this formula say?");
await M('.card .a:has-text("never goes down")').waitFor({ timeout: 30000 });
const mathAsk = bodies.at(-1);
ok(uploads.length === 1 && uploads[0].type === "image/png" && (mathAsk.files || []).length === 1, "a picture of that part of the page goes along", { uploads, files: mathAsk.files });
ok(/A picture is attached to this message: my part on top, and below it the whole page, with a green frame \(mine\) around my part\. Read the formulas there/.test(mathAsk.prompt) && /It's on p\. 3 of 40, “3\. Entropy”/.test(mathAsk.prompt), "and the AI is told to read the formula from it");
await M(".card .katex").first().waitFor({ timeout: 6000 }).catch(() => {});
ok(await M(".card .katex").count(), "the answer's maths is typeset");
await shot(page, "6-formula");

// ---------- 7. Un-keep ----------
await M('.card:has-text("never goes down") .keep').click();
await page.waitForTimeout(500);
ok((await stored(KEY)).notes.length === 2, "two notes kept on this PDF");
await M('.card:has-text("never goes down") .keep.on').click();
await page.waitForTimeout(500);
ok((await stored(KEY)).notes.length === 1, "click Kept again: it's no longer saved");
await M('.card:has-text("never goes down") .keep').click();
await page.waitForTimeout(500);

// ---------- 8. moving around: page number, arrow keys, links, zoom ----------
const pageNow = () => page.locator("#pageIn").inputValue();
await page.locator("#pageIn").fill("30");
await page.locator("#pageIn").press("Enter");
await page.waitForTimeout(400);
const p30 = await page.locator('.page[data-page="30"]').boundingBox();
ok(p30 && p30.y < 140 && p30.y > 0, "type a page number: you're there", p30);
ok(await waitFor(async () => (await drawn()).full.includes(30), 5000), "and it's drawn as you get there");
ok((await drawn()).dots < 50, "pages far away aren't kept drawn: all drawings together stay light", await drawn());
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(250);
const right = await pageNow();
await page.keyboard.press("ArrowLeft");
await page.waitForTimeout(250);
ok(right === "31" && (await pageNow()) === "30", "→ and ← turn the page", { right, left: await pageNow() });
await page.reload();
await ready(page);
await page.waitForTimeout(300);
ok((await pageNow()) === "30", "a reload brings you back to the page you were on", await pageNow());
await page.locator("#pageIn").fill("1");
await page.locator("#pageIn").press("Enter");
await page.locator('.page[data-page="1"] .links a').first().click();
await page.waitForTimeout(500);
ok((await pageNow()) === "30", "a link in the PDF goes to its place", await pageNow());
await page.goBack();
await page.waitForTimeout(500);
ok(inViewer(page) && (await pageNow()) === "1", "and the browser's Back button returns to where you clicked it", await pageNow());
await page.locator("#pageIn").fill("30");
await page.locator("#pageIn").press("Enter");
await page.waitForTimeout(300);
const z0 = await page.locator("#zoomLevel").textContent();
await page.click("#zoomIn");
await page.waitForTimeout(300);
const z1 = await page.locator("#zoomLevel").textContent();
ok(parseInt(z1) > parseInt(z0), `zoom in: ${z0} → ${z1}`);
ok((await page.locator('.page[data-page="30"]').boundingBox()).y < 400, "you stay where you were");
await page.keyboard.press("Control+0");
await page.waitForTimeout(300);
ok((await page.locator("#zoomLevel").textContent()) === z0, "Ctrl+0 fits it to the window again");

// ---------- 8b. "p. 30" in an answer: one press goes there, one brings you back ----------
await page.locator("#pageIn").fill("5");
await page.locator("#pageIn").press("Enter");
await page.waitForTimeout(300);
{
  await dbl(page, 5, "exchanges mass");
  await enter(page, "Where else does this come up?");
  const its = M('.card:has-text("Every power plant")');
  await its.locator(".keep").waitFor({ timeout: 30000 });
  const links = await its.locator(".a a").evaluateAll((all) => all.map((a) => a.textContent));
  const text = norm(await its.locator(".a").innerText());
  ok(JSON.stringify(links) === '["p. 30","p. 1","2"]' && /laws p\. 1, 2, not on p\. 99\./.test(text), "a page the answer sends you to is a small link; one that isn't there is just words", { links, text });
  await shot(page, "8-page-link");
  await its.locator(".a a").first().hover();
  await page.waitForTimeout(300);
  const [from, tabs] = [await page.evaluate(() => scrollY), ctx.pages().length];
  await its.locator(".a a").first().click();
  await page.waitForTimeout(500);
  ok((await pageNow()) === "30" && inViewer(page) && ctx.pages().length === tabs, "press it: you're on that page, in the same tab", await pageNow());
  ok(norm(await M(".toast").innerText().catch(() => "")) === "Page 30 Back to page 5", "...and one press brings you back", await M(".toast").innerText().catch(() => ""));
  await shot(page, "9-went-there");
  await M(".toast button").click();
  await page.waitForTimeout(500);
  ok(near(await page.evaluate(() => scrollY), from, 3) && (await its.isVisible()), "...to exactly where you were reading", { from, now: await page.evaluate(() => scrollY) });
  await its.locator(".a a").first().click();
  await page.waitForTimeout(400);
  await page.goBack();
  await page.waitForTimeout(500);
  ok(inViewer(page) && near(await page.evaluate(() => scrollY), from, 3), "the browser's Back button does the same", { from, now: await page.evaluate(() => scrollY) });
  await its.locator('[data-act="copy"]').click();
  await M('.card:has-text("Every power plant") [data-act="del"]').click();
}
await page.locator("#pageIn").fill("30");
await page.locator("#pageIn").press("Enter");
await page.waitForTimeout(300);

// ---------- 9. download and print ----------
const dl = page.waitForEvent("download");
await page.click("#download");
const file = await dl;
const saved = await file.path();
ok(file.suggestedFilename() === "ME 201 Lecture Notes.pdf" && fs.statSync(saved).size === LECTURE.length, "Download saves the PDF itself", file.suggestedFilename());
// (Chrome's own PDF engine prints it, from a frame you don't see; here only the call is watched)
await page.evaluate(() => {
  const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
    configurable: true,
    get() {
      if (this.className !== "printer") return real.get.call(this);
      return { focus() {}, print: () => fetch(this.src).then((r) => r.blob()).then((b) => (window.__printed = { type: b.type, size: b.size })) };
    },
  });
});
await page.click("#printBtn");
const printed = await waitFor(() => page.evaluate(() => window.__printed));
ok(printed && printed.type === "application/pdf" && printed.size === LECTURE.length, "Print prints the PDF itself (sharp, with the browser's own print window)", printed);

// ---------- 10. back to the browser's viewer, and back again ----------
await page.locator("#pageIn").fill("5");
await page.locator("#pageIn").press("Enter");
await page.waitForTimeout(300);
await page.click("#usual");
await waitFor(async () => page.url().startsWith(LECTURE_URL));
ok(page.url() === `${LECTURE_URL}#page=5`, "the way back opens the browser's viewer at the page you were on", page.url());
await btn(page).waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
await page.waitForTimeout(700);
ok((await btn(page).locator(".n").textContent().catch(() => "")) === "2", "its button shows the 2 notes you kept on this PDF");
ok((await btn(page).locator(".b").boundingBox()).width <= 70, "and it's just the small pen now: you know it already", await btn(page).locator(".b").boundingBox());
await btn(page).locator(".go").click();
await waitFor(async () => inViewer(page));
await ready(page);
await page.waitForTimeout(500);
ok((await M(".card").count()) === 2, "one click brings you back, with your kept notes");
ok((await pageNow()) === "5", "at the page in the PDF's address", await pageNow());
await page.goBack();
await waitFor(async () => page.url().startsWith(LECTURE_URL));
ok(page.url().startsWith(LECTURE_URL), "the browser's Back button goes back to its viewer too");

// ---------- 11. the button's ✕: gone for that PDF ----------
await btn(page).waitFor({ state: "attached", timeout: 8000 });
await btn(page).locator(".go").hover();
await page.waitForTimeout(400);
await btn(page).locator(".x").click();
await page.waitForTimeout(600);
ok((await btn(page).count()) === 0, "✕ takes the button away");
await page.reload();
await page.waitForTimeout(2500);
ok((await btn(page).count()) === 0, "and it stays away for that PDF");
await page.goto("https://school.example/files/slides.pdf");
await btn(page).waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
ok((await btn(page).count()) === 1, "other PDFs still have it");
await sw.evaluate(() => chrome.storage.local.remove("pdfHidden"));

// ---------- 12. Margin off on websites: nothing on PDFs, at once ----------
await sw.evaluate(() => chrome.storage.local.set({ web: false }));
ok(await waitFor(async () => (await btn(page).count()) === 0, 4000), "switch Margin off on websites: the button goes at once");
await page.goto(LECTURE_URL);
await page.waitForTimeout(2000);
ok((await btn(page).count()) === 0 && page.url() === LECTURE_URL, "and PDFs are just PDFs");
await sw.evaluate(() => chrome.storage.local.set({ web: true }));
await registered();

// ---------- 13. right-click → Ask Margin on a line in the browser's viewer ----------
await page.goto(LECTURE_URL);
await btn(page).waitFor({ state: "attached", timeout: 8000 });
await sw.evaluate(async (u) => {
  const [t] = await chrome.tabs.query({ url: u });
  // (the click comes from a frame inside the browser's viewer that no extension may touch)
  chrome.contextMenus.onClicked.dispatch({ menuItemId: "ask-margin", frameId: 999999, selectionText: "The Rankine cycle turns heat into work" }, t);
}, LECTURE_URL);
await waitFor(async () => inViewer(page));
await M(".card .field textarea").first().waitFor({ timeout: 15000 }).catch(() => {});
await page.waitForTimeout(400);
{
  const rk = await page.locator('.page[data-page="30"] .textLayer span', { hasText: "Rankine" }).first().boundingBox();
  const box = await M(".card.asking").boundingBox().catch(() => null);
  ok(box && rk && near(box.y, rk.y, 60) && rk.y > 0 && rk.y < 900, "right-click → Ask Margin there opens Margin's viewer at that line, its question box open beside it", { box, rk });
}
await esc(page);
// a one-page PDF: its words are read before Margin's notes have started
await page.goto(viewer({ file: "https://school.example/files/onepage.pdf", from: "viewer", ask: "Bring your notes" }));
await M(".card.asking .field textarea").waitFor({ timeout: 6000 }).catch(() => {});
ok((await M(".card.asking .quote").textContent().catch(() => "")) === "Bring your notes", "...on a one-page PDF too", await M(".card").count());
await esc(page);
// one made with older LaTeX: "fi" is just a number in it
await page.goto(viewer({ file: "https://school.example/files/oldtex.pdf" }));
await ready(page);
const oldTex = await page.locator(".page .textLayer").textContent();
ok(oldTex.trim() === "The definition is short", "a PDF by older LaTeX: no letters missing in what you ask about", oldTex);
await page.goto(viewer({ file: "https://school.example/files/points.pdf" }));
await ready(page);
{
  const one = await dbl(page, 1, "blocks that");
  await esc(page);
  const two = await dbl(page, 1, "family tree");
  await esc(page);
  ok(one.line === "1 Cut the list of sites into blocks that overlap" && two.line === "2 Work out one family tree for every block", "points numbered without a dot: each is a line of its own", [one.line, two.line]);
  const run = await dbl(page, 1, "apples each");
  ok(run.line === "For the whole group of forty people we bought 2 apples each, and they were gone by noon.", "...a sentence whose next line starts with a number stays one", run.line);
  await esc(page);
  const last = await dbl(page, 1, "never get");
  ok(last.line === "What we never get to see is the value of B.", "...and one whose last line is a single letter", last.line);
  await esc(page);
  const code = await dbl(page, 1, "second <-");
  ok(code.line === "> second <- update(first, . ~ . + region)", "code: a command is a line of its own", code.line);
  await esc(page);
  const long = await dbl(page, 1, "shops");
  ok(/^> first <- lm\(sales ~ year,\s+data = shops\)$/.test(long.line), "...with all of its lines when it goes on, and not the sentence above it", long.line);
  await esc(page);
}

await page.goto(viewer({ file: "https://school.example/files/turned.pdf" }));
await ready(page);
for (const [i, [deg]] of TURNS.entries()) {
  await page.evaluate((n) => { const r = document.querySelector(`.page[data-page="${n}"]`).getBoundingClientRect(); scrollTo(0, scrollY + r.top - 100); }, i + 1); // prettier-ignore
  await page.waitForFunction((n) => document.querySelector(`.page[data-page="${n}"] .textLayer span`), i + 1);
  // (where the words are on the picture of the page: 72 in, and 72 down)
  const spot = await page.evaluate((n) => { const r = document.querySelector(`.page[data-page="${n}"]`).getBoundingClientRect(); return { x: r.left + (110 / 792) * r.width, y: r.top + (66 / 612) * r.height, wide: r.width > r.height }; }, i + 1); // prettier-ignore
  await page.mouse.dblclick(spot.x, spot.y);
  await page.waitForTimeout(400);
  const quote = await page.evaluate(() => document.querySelector("margin-page")?.shadowRoot.querySelector(".card.asking")?.innerText || "");
  ok(spot.wide && quote.includes(`This page is stored turned by ${deg} degrees.`) && !quote.includes("second"), `a page that's stored turned (${deg} degrees): double-click a line, and it's that line`, quote);
  await esc(page);
}

// ---------- 14. which line: columns, lists, tables, a formula with a fraction ----------
await page.goto(viewer({ file: "https://school.example/files/handout.pdf" }));
await ready(page);
{
  const left = await dbl(page, 1, "decides what");
  ok(left.line === "It is not a wall, because it decides what comes in and what goes out.", "two columns: the sentence stays in its column, over its line ends", left.line);
  ok(left.bands.length >= 2 && left.bands.every((b) => b.right < pg1.x + pg1.width / 2 + 10), "...tinted line by line", left.bands);
  await esc(page);
  const rightCol = await dbl(page, 1, "lets one kind");
  ok(rightCol.line === "Each protein lets one kind of ion through and turns away the rest.", "...and so in the second column", rightCol.line);
  await page.goto(viewer({ file: "https://school.example/files/columns.pdf" }));
  await ready(page);
  const whole = "The energies of the oscillator are equally spaced, however far up the ladder you look, and the lowest of them, the ground state, sits half a step above zero.";
  const foot = await dbl(page, 1, "equally spaced");
  await shot(page, "7-columns");
  await esc(page);
  const top = await dbl(page, 1, "above zero");
  ok(foot.line === whole && top.line === whole, "...a sentence that goes on in the next column is taken whole, from either end", [foot.line, top.line]);
  const halves = (d) => [d.bands.some((b) => b.right < d.card.left && b.left < 500), d.bands.some((b) => b.left > 500)];
  ok(halves(foot).every(Boolean) && halves(top).every(Boolean), "...and tinted in both", [foot.bands, top.bands]);
  const level = (d) => d.wire && near((d.wire.top + d.wire.bottom) / 2, d.bands.find((b) => b.left < d.at.x && b.right > d.at.x && Math.abs(b.top - d.at.top) < 60).top + 12, 8);
  ok(level(top) && top.wire.top < foot.wire.top - 40, "...and the box opens beside the part you double-clicked (columns can be a page high)", [top.wire, foot.wire, top.at]);
  await esc(page);
  await page.goto(viewer({ file: "https://school.example/files/handout.pdf" }));
  await ready(page);
  await esc(page);
  const item = await dbl(page, 1, "costs the cell");
  ok(item.line === "Active transport costs the cell energy.", "a list: the item, without its dot", item.line);
  await esc(page);
  const row = await dbl(page, 1, "sodium pump");
  ok(/^Active transport Yes The sodium pump$/.test(norm(row.line)), "a table: the row", row.line);
  ok(row.wire && row.wire.left >= row.at.right - 2, "...and its fine line starts after the last cell, not through the row", { wire: row.wire, at: row.at });
  await shot(page, "7-table-row");
  await esc(page);
  const frac = await dbl(page, 1, "𝜂");
  ok(frac.picture && frac.bands.length === 1 && frac.bands[0].height > 1.6 * (frac.at.bottom - frac.at.top) * 0.6, "a formula with a fraction is one formula, shown as it looks", { ...frac, wire: undefined });
  await esc(page);
  ok((await M(".card").count()) === 0 && (await page.locator(".band").count()) === 0, "Esc closes the question box, and its tint goes");
}

// ---------- 15. a scan: no words to double-click, and it says so ----------
await page.goto(viewer({ file: "https://school.example/files/scan.pdf" }));
await ready(page);
await page.waitForTimeout(300);
ok((await hint()).on && /^This PDF is a scan/.test((await hint()).text), "a scanned PDF: a quiet line says there are no words to double-click", await hint());

// ---------- 16. Your notes ----------
const notes = await ctx.newPage();
await notes.goto(`chrome-extension://${extId}/src/notebook.html`);
await notes.waitForTimeout(1200);
const fromLines = await notes.locator(".note .from").allInnerTexts();
ok(fromLines.some((t) => /PDF · school\.example/.test(norm(t)) && /page 1/.test(t)) || (await notes.locator('.ai.host:has-text("PDF · school.example")').count()), "Your notes says a note is from a PDF, and from where", fromLines);
const opening = ctx.waitForEvent("page");
await notes.locator('.note:has-text("steady") .go').first().click().catch(() => notes.locator(".note .go").first().click());
const opened2 = await opening;
await waitFor(async () => opened2.url().includes("pdf.html"));
ok(opened2.url().startsWith(`chrome-extension://${extId}/src/pdf.html?file=`), "Show in PDF opens it in Margin's viewer, where the note is", opened2.url());
await opened2.close();
await notes.close();

// ---------- 17. Margin's menu: on a PDF, and a PDF from your computer ----------
{
  await page.goto(LECTURE_URL);
  await btn(page).waitFor({ state: "attached", timeout: 8000 });
  const tab = await sw.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0], LECTURE_URL);
  const menu = await ctx.newPage();
  await menu.setViewportSize({ width: 380, height: 600 }); // (as the toolbar shows it)
  // (the menu asks which tab you're on: that's the PDF's)
  await menu.addInitScript((t) => (chrome.tabs.query = async () => [t]), { id: tab.id, url: tab.url, windowId: tab.windowId });
  await menu.goto(`chrome-extension://${extId}/src/popup.html`);
  await menu.locator("#withMargin").waitFor({ timeout: 5000 }).catch(() => {});
  ok((await menu.locator("#withMargin").isVisible()) && !(await menu.locator("#summ").isVisible()), "Margin's menu on a PDF offers Open this PDF with Margin (and no Summarise)");
  await menu.locator("#withMargin").click();
  ok(await waitFor(async () => inViewer(page)), "...and opens it");
  if (!menu.isClosed()) await menu.close();
}
const menu = await ctx.newPage();
await menu.goto(`chrome-extension://${extId}/src/popup.html`);
await menu.waitForTimeout(700);
await menu.evaluate(() => {
  // (Settings → More settings)
  for (const d of document.querySelectorAll("details")) d.open = true;
  for (let p = document.getElementById("openPdf"); p; p = p.parentElement) p.hidden = false;
});
const viewerOpens = ctx.waitForEvent("page");
await menu.locator("#openPdf").evaluate((b) => b.click());
const local = await viewerOpens;
await local.waitForLoadState();
ok(local.url() === `chrome-extension://${extId}/src/pdf.html`, "Settings → Open a PDF opens Margin's viewer");
await local.locator("#empty").waitFor({ timeout: 3000 }).catch(() => {}); // (its script runs just after the page has loaded)
ok((await local.locator("#empty").isVisible()) && (await local.locator("#choose").textContent()) === "Choose a PDF…", "which asks for a PDF (or a drop)");
{
  const c = await local.locator("#empty .card").boundingBox();
  const h = await local.evaluate(() => innerHeight);
  ok(c && near(c.y + c.height / 2, h / 2, 40), "...in the middle of the window", { c, h });
}
await shot(local, "8-open-a-pdf");
await local.setInputFiles("#file", { name: "Week 2 slides.pdf", mimeType: "application/pdf", buffer: SLIDES });
await local.waitForSelector('.page[data-page="2"]', { timeout: 10000 });
ok((await local.locator("#name").textContent()) === "Week 2 slides" && (await local.locator("#usual").isHidden()), "it opens, with its name (and no way back to a viewer it didn't come from)");
await ready(local);
const slide = await dbl(local, 2, "between two");
ok(slide.line === "No engine between two temperatures beats the Carnot efficiency.", "double-click a line on a slide", slide.line);
await enter(local);
await local.locator("margin-page").locator(".card .keep").waitFor({ timeout: 30000 });
await local.locator("margin-page").locator(".card .keep").click();
await local.waitForTimeout(500);
const fileKey = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).find((k) => k.startsWith("margin-web:file:")));
const lk = fileKey && (await stored(fileKey));
ok(lk && lk.notes.length === 1 && lk.pdf && /Week 2 slides/.test(decodeURIComponent(fileKey)), "a kept note on it is saved under the file's name", fileKey);
ok(/The PDF: "Week 2 slides", a file on my computer, 2 slides\./.test(bodies.at(-1).prompt) && /I'm studying the slides of a lecture/.test(bodies.at(-1).prompt), "the AI hears it's from your computer (no address to send), and that it's a lecture's slides", bodies.at(-1).prompt.slice(0, 700));
await local.close();
await menu.close();
{
  const reopen = ctx.waitForEvent("page");
  const nb = await ctx.newPage();
  await reopen;
  await nb.goto(`chrome-extension://${extId}/src/notebook.html`);
  await nb.waitForTimeout(1000);
  const next = ctx.waitForEvent("page");
  await nb.locator('.note:has-text("No engine") .go, .note:has-text("Carnot") .go').first().click();
  const again = await next;
  await waitFor(async () => again.url().includes("pdf.html"));
  await again.waitForLoadState();
  await waitFor(async () => /Open “Week 2 slides” again/.test(await again.locator("#empty h1").textContent()), 5000);
  ok(/Open “Week 2 slides” again/.test(await again.locator("#empty h1").textContent()), "from Your notes, it asks you to choose that file again (Margin keeps notes, not your files)", await again.locator("#empty h1").textContent());
  await again.setInputFiles("#file", { name: "Week 2 slides.pdf", mimeType: "application/pdf", buffer: SLIDES });
  await ready(again);
  await again.waitForTimeout(500);
  ok((await again.locator("margin-page").locator(".card").count()) === 1, "...and there's your note again");
  await again.close();
  await nb.close();
}

// ---------- 18. a PDF saved on your computer, opened in the browser ----------
// (a name with a space, an accent and a #, in a folder with your name in it)
const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdf-disk-")), "Jane Doe");
fs.mkdirSync(folder);
const onDisk = path.join(folder, "Vorlesung 5 Wärme #2.pdf");
fs.writeFileSync(onDisk, HANDOUT);
const DISK_URL = pathToFileURL(onDisk).href;
await sw.evaluate(() => Promise.all([chrome.storage.local.set({ web: false }), chrome.storage.local.remove("pdfUsed")])); // (websites are off, as when you've just installed Margin)
await page.goto(DISK_URL);
await btn(page).waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
await page.waitForTimeout(600);
ok(page.url() === DISK_URL && (await btn(page).count()) === 1 && (await btn(page).locator(".label").isVisible()), "a PDF on your computer opens in the browser's viewer, with Open with Margin on it (without turning anything on)");
await shot(page, "9-on-disk");
await btn(page).locator(".go").click();
await waitFor(async () => inViewer(page));
await page.waitForSelector('.page[data-page="1"] .textLayer span', { timeout: 10000 }).catch(() => {});
ok((await page.locator(".page").count()) >= 1 && !(await page.locator("#failed").isVisible()) && !(await page.locator("#empty").isVisible()), "it opens in Margin's viewer", await page.locator("#failWhy").textContent());
await ready(page);
{
  const got = await dbl(page, 1, "It is not a wall");
  ok(/The membrane keeps|It is not a wall/.test(got.line), "double-click a line of it", got.line);
  await enter(page);
  await M(".card .keep").first().waitFor({ timeout: 30000 }).catch(() => {});
  const [note] = await page.evaluate(() => [...document.querySelector("margin-page").shadowRoot.querySelectorAll(".card")].map((c) => ({ y: c.getBoundingClientRect().top, x: c.getBoundingClientRect().left, text: c.querySelector(".a") ? c.querySelector(".a").innerText : "" })));
  const line = await spot(page, 1, "It is not a wall");
  const pg = await page.locator('.page[data-page="1"]').boundingBox();
  ok(note && /first law/.test(note.text) && note.x >= pg.x + pg.width && near(note.y, line.top, 60), "...and the answer is beside it", { note, line });
  const said = bodies.at(-1).prompt;
  ok(/", a file on my computer, /.test(said) && !/Jane|file:|Vorlesung%20/.test(said), "the AI hears it's from your computer, never in which folder", (said.match(/.{0,40}(Jane|file:|%20).{0,40}/) || [])[0]);
  await M(".card .keep").first().click();
  await page.waitForTimeout(600);
  const keys = (await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))).filter((k) => /^margin-web:file:/.test(k) && /Vorlesung/.test(decodeURIComponent(k)));
  ok(keys.length === 1 && !/Jane/.test(decodeURIComponent(keys[0])) && !/Jane/.test(JSON.stringify(await stored(keys[0]))), "kept under the file's name (the folder isn't written down)", keys);
}
await page.reload();
await ready(page);
await page.waitForTimeout(500);
ok((await M(".card").count()) === 1, "reload: the PDF and your kept note are there again");
await page.click("#usual");
ok(await waitFor(async () => page.url().split("#")[0] === DISK_URL), "the way back leads to the file in the browser's viewer", page.url());
await btn(page).waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
ok((await btn(page).locator(".n").textContent().catch(() => "")) === "1", "whose button says you kept a note on it");
// right-click → Open this PDF with Margin: on the PDF, and on a link to one
const pick = (item, url) => sw.evaluate(async ([item, u]) => chrome.contextMenus.onClicked.dispatch(item, (await chrome.tabs.query({})).find((t) => t.url === u)), [item, url]);
await pick({ menuItemId: "open-pdf", pageUrl: DISK_URL }, page.url());
ok(await waitFor(async () => inViewer(page) && page.url().includes(encodeURIComponent(DISK_URL))), "right-click → Open this PDF with Margin opens it too");
// (Edge names no tab there, and its viewer's own page instead of the PDF's: seen in Edge 159)
const inEdge = (item, u) => sw.evaluate(async ([item, u]) => chrome.contextMenus.onClicked.dispatch({ ...item, frameId: 6, frameUrl: u, pageUrl: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/edge_pdf/index.html" }, { id: -1, index: -1, windowId: -1, active: true }), [item, u]);
await page.goto(DISK_URL);
await page.bringToFront();
await inEdge({ menuItemId: "open-pdf" }, DISK_URL);
ok(await waitFor(async () => inViewer(page) && page.url().includes(encodeURIComponent(DISK_URL))), "...in Edge too, whose PDF viewer doesn't say which tab you clicked in", page.url());
await page.goto(DISK_URL);
await inEdge({ menuItemId: "ask-margin", selectionText: "It is not a wall" }, DISK_URL);
await waitFor(async () => inViewer(page));
await M(".card .field textarea").first().waitFor({ timeout: 15000 }).catch(() => {});
ok(inViewer(page) && (await M(".card.asking").count()) === 1, "...and Ask Margin on some text there opens the question box at that text", page.url());
await page.goto("https://school.example/course");
{
  const next = ctx.waitForEvent("page");
  await pick({ menuItemId: "open-pdf-link", linkUrl: LECTURE_URL }, "https://school.example/course");
  const tab = await next;
  ok((await waitFor(async () => inViewer(tab) && (await tab.locator(".page").count()) === 40)) && page.url() === "https://school.example/course", "right-click a link to a PDF: it opens with Margin in a new tab");
  await tab.close();
}
{
  // a course page that shows the PDF inside itself: the page stays, the PDF opens beside it, at the text you selected
  await page.goto("https://school.example/embedded");
  const next = ctx.waitForEvent("page");
  const at = { frameId: 12, frameUrl: "https://school.example/files/slides.pdf", pageUrl: "https://school.example/embedded" };
  await pick({ menuItemId: "ask-margin", selectionText: "between two temperatures", ...at }, "https://school.example/embedded");
  const tab = await next;
  await waitFor(async () => inViewer(tab) && (await tab.locator("margin-page").locator(".card.asking").count()) === 1, 12000);
  ok(tab.url().includes(encodeURIComponent("https://school.example/files/slides.pdf")) && (await tab.locator("margin-page").locator(".card.asking").count()) === 1 && page.url() === "https://school.example/embedded", "a PDF inside a course page: right-click opens it in a tab beside the page, at the text you selected", tab.url());
  await tab.close();
  const again = ctx.waitForEvent("page");
  await pick({ menuItemId: "open-pdf", ...at }, "https://school.example/embedded");
  const t2 = await again;
  ok(await waitFor(async () => inViewer(t2) && t2.url().includes(encodeURIComponent("https://school.example/files/slides.pdf")) && (await t2.locator(".page").count()) === 2), "...and Open this PDF with Margin opens that PDF, not the page around it", t2.url());
  await t2.close();
}
{
  // the menu on a PDF has one item from Margin, so it stands in the menu itself (not in a submenu)
  await sw.evaluate(() => {
    const real = chrome.contextMenus.update.bind(chrome.contextMenus);
    self.__menu = [];
    chrome.contextMenus.update = (id, how, cb) => (self.__menu.push([id, how.visible]), real(id, how, cb));
  });
  await sw.evaluate(() => chrome.storage.local.set({ web: true }));
  await registered();
  const last = () => sw.evaluate(() => (self.__menu.filter(([id]) => id === "summarise").at(-1) || [])[1]);
  await page.goto(LECTURE_URL);
  await waitFor(async () => (await last()) === false);
  const onPdf = await last();
  await page.goto("https://school.example/course");
  await page.waitForTimeout(300);
  await page.locator("h1").click({ button: "right" });
  await waitFor(async () => (await last()) === true);
  ok(onPdf === false && (await last()) === true, "on a PDF, Margin has one item in the right-click menu (no Summarise page); on other pages Summarise is back", [onPdf, await last()]);
  // a bank's statement
  await page.goto("https://mybank.example/files/slides.pdf");
  await page.waitForTimeout(1500);
  ok((await btn(page).count()) === 0, "a PDF on a bank's site: no button by itself");
  await sw.evaluate(() => chrome.storage.local.set({ web: false }));
}
// Settings: no button on PDFs at all
await page.goto(DISK_URL);
await btn(page).waitFor({ state: "attached", timeout: 8000 });
await sw.evaluate(() => chrome.storage.local.set({ pdfButton: false }));
ok(await waitFor(async () => (await btn(page).count()) === 0), "Settings can turn the button off: it goes at once");
await sw.evaluate(() => chrome.storage.local.remove("pdfButton"));
ok(await waitFor(async () => (await btn(page).count()) === 1), "...and on again");
// a file the browser won't hand over (or that has moved): you can always choose it
await page.goto(viewer({ file: pathToFileURL(path.join(folder, "gone.pdf")).href, from: "viewer" }));
await page.locator("#empty").waitFor({ timeout: 8000 }).catch(() => {});
ok((await page.locator("#empty").isVisible()) && /Choose “gone” once more/.test(await page.locator("#empty h1").textContent()) && !(await page.locator("#failed").isVisible()), "a file that can't be read is never a dead end: choose it, or drop it there", await page.locator("#failTitle").textContent());
await page.setInputFiles("#file", { name: "gone.pdf", mimeType: "application/pdf", buffer: SLIDES });
await page.waitForSelector('.page[data-page="2"]', { timeout: 10000 }).catch(() => {});
ok((await page.locator(".page").count()) === 2, "...and it opens");
fs.writeFileSync(path.join(folder, "broken.pdf"), "this isn't a PDF at all");
await page.goto(viewer({ file: pathToFileURL(path.join(folder, "broken.pdf")).href, from: "viewer" }));
await page.locator("#failed").waitFor({ timeout: 8000 }).catch(() => {});
ok(/may be damaged/.test(await page.locator("#failWhy").textContent()), "a damaged file: Margin says that (not that you should sign in somewhere)", await page.locator("#failWhy").textContent());
await sw.evaluate(() => chrome.storage.local.set({ web: true }));
await registered();

// ---------- 18a. a click that gets lost (Margin's background falls asleep right then) ----------
await page.goto("https://school.example/files/slides.pdf");
await sw.evaluate(() => {
  const real = chrome.tabs.update;
  chrome.tabs.update = () => ((chrome.tabs.update = real), new Promise(() => {}));
});
await btn(page).locator(".go").click();
await page.waitForURL(/pdf\.html/, { timeout: 5000 }).catch(() => {});
ok(inViewer(page), "a click that got lost on its way: the PDF still opens, no second click", page.url());

// ---------- 18b. a PDF that can't be opened ----------
// (the worst case: the site says no before pdf.js's worker asks. A second copy of the error went astray.)
const late = await page.context().newCDPSession(page);
await late.send("Page.enable");
const { identifier } = await late.send("Page.addScriptToEvaluateOnNewDocument", {
  source: `{ const on = Worker.prototype.addEventListener; Worker.prototype.addEventListener = function (t, f, o) { return on.call(this, t, t !== "message" ? f : (e) => (e.data && (e.data.stream || e.data.action === "ReaderHeadersReady") ? (window.__late = true, setTimeout(() => f(e), 700)) : f(e)), o); }; }`,
});
await page.goto(viewer({ file: "https://school.example/files/private.pdf", from: "viewer" }));
await page.locator("#failed").waitFor({ timeout: 10000 });
ok(await page.evaluate(() => window.__late === true), "(the site's no came first)");
await late.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
ok(/couldn't open/.test(await page.locator("#failTitle").textContent()) && /sign in/i.test(await page.locator("#failWhy").textContent()), "a PDF behind a sign-in: Margin says so plainly");
ok(await page.locator("#failUsual").isVisible(), "with a way to the browser's viewer");
await shot(page, "9-failed");

await page.goto("https://school.example/files/protected.pdf").catch(() => {});
await btn(page).locator(".go").click();
await page.locator("#failed").waitFor({ timeout: 10000 });
ok(/has a password/.test(await page.locator("#failTitle").textContent()) && /viewer can/.test(await page.locator("#failWhy").textContent()), "a PDF with a password: Margin says so, and that the browser's viewer can open it", await page.locator("#failTitle").textContent());
await page.click("#failUsual");
await page.waitForURL(/protected\.pdf$/, { timeout: 8000 }).catch(() => {});
ok(page.url() === "https://school.example/files/protected.pdf", "...and takes you there", page.url());

// ---------- 19. a course site's download link (its name comes from the site) ----------
await page.goto(viewer({ file: "https://school.example/files/42/download?verifier=abc", from: "viewer" }));
await page.waitForSelector('.page[data-page="1"] .textLayer span', { timeout: 10000 });
await waitFor(() => page.evaluate(() => /Lecture/.test(document.getElementById("name").textContent)));
ok(["ME 201 Lecture Notes", "ME201 Lecture 3"].includes(await page.locator("#name").textContent()), "a download link: the PDF's own title, not \"download\"", await page.locator("#name").textContent());
await ready(page);
ok(await page.evaluate(() => window.__marginPdf.url === "https://school.example/files/42/download"), "its notes are kept under its address without the one-time ?verifier");

// ---------- 19b. a site with one address for all its PDFs (…/get?id=1, …/get?id=2) ----------
{
  const one = "https://school.example/files/get?id=1";
  await page.goto(viewer({ file: one }));
  await ready(page);
  await dbl(page, 2, "exchanges mass");
  await enter(page, "Why is that?");
  await M('.card:has-text("nothing piles up") .keep').click();
  await page.waitForTimeout(500);
  await page.goto(viewer({ file: "https://school.example/files/get?id=2" }));
  await ready(page);
  await page.waitForTimeout(700);
  ok((await page.locator(".page").count()) === 2 && (await M(".card").count()) === 0, "PDFs told apart by \"?id=\" alone: a note you kept on one doesn't show on the other", await M(".card").count());
  await page.goto(viewer({ file: one }));
  await ready(page);
  await page.waitForTimeout(700);
  ok((await M(".card").count()) === 1, "...and it's back on its own", await M(".card").count());
  const nb = await ctx.newPage();
  await nb.goto(`chrome-extension://${extId}/src/notebook.html`);
  await nb.waitForTimeout(900);
  await page.goto("about:blank");
  const next = ctx.waitForEvent("page");
  await nb.locator('.note:has-text("nothing piles up") .go').first().click();
  const tab = await next;
  await waitFor(async () => tab.url().includes("pdf.html"));
  ok(new URL(tab.url()).searchParams.get("file") === one, "...and Show in PDF opens that one", tab.url());
  await tab.close();
  await nb.close();
}

// ---------- 19c. another file dropped on a PDF that's open ----------
{
  await page.goto(viewer({ file: LECTURE_URL }));
  await ready(page);
  await waitFor(async () => (await M(".card").count()) > 0);
  const drop = async (name, type, buffer) => {
    const data = await page.evaluateHandle(([name, type, b64]) => {
      const d = new DataTransfer();
      d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
      return d;
    }, [name, type, buffer.toString("base64")]);
    for (const e of ["dragenter", "dragover", "drop"]) await page.dispatchEvent("body", e, { dataTransfer: data });
  };
  const mine = await M(".card").count();
  await drop("essay.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Buffer.from("PK"));
  await M(".toast").waitFor({ timeout: 4000 }).catch(() => {});
  ok(/^That isn't a PDF\.$/.test(await M(".toast").innerText().catch(() => "")) && (await page.locator(".page").count()) === 40 && (await page.locator("#mid").isVisible()) && (await page.locator("#name").textContent()) === "ME 201 Lecture Notes" && (await M(".card").count()) === mine, "drop something that isn't a PDF: Margin says so, and your PDF stays open");
  await drop("Handout.pdf", "application/pdf", HANDOUT);
  await waitFor(async () => (await page.locator(".page").count()) === 1);
  await ready(page);
  await page.waitForTimeout(500);
  ok((await page.locator("#name").textContent()) === "Week 4 handout" && (await M(".card").count()) === 0 && (await page.locator("#usual").isHidden()), "drop another PDF: it opens in its place, without the first one's notes", [await page.locator("#name").textContent(), await M(".card").count()]);
  const got = await dbl(page, 1, "decides what");
  await enter(page);
  await M(".card .keep").first().waitFor({ timeout: 30000 }).catch(() => {});
  ok(/It is not a wall/.test(got.line) && /", a file on my computer, /.test(bodies.at(-1).prompt) && !/school\.example/.test(bodies.at(-1).prompt), "...and you can ask about it right away (the AI hears it's from your computer)", got.line);
}

// ---------- 20. smaller windows: the answer stays beside its line ----------
for (const width of [1100, 960, 720]) {
  await page.setViewportSize({ width, height: 860 });
  await page.goto(viewer({ file: LECTURE_URL }));
  await ready(page);
  await page.waitForTimeout(600);
  const line = await spot(page, 1, "steady flow the stored");
  await page.waitForTimeout(300);
  const p = await page.locator('.page[data-page="1"]').boundingBox();
  const n = await M(".card").first().boundingBox();
  ok(p && n && n.x >= p.x + p.width && n.x + n.width <= width && near(n.y, line.top, 60), `${width} px wide: the note is still beside its line, not on the text`, { page: p, note: n, line: line.top });
}
await shot(page, "10-narrow");
await page.setViewportSize({ width: 560, height: 860 });
await page.waitForTimeout(700);
{
  const line = await spot(page, 1, "steady flow the stored");
  await page.waitForTimeout(300);
  const p = await page.locator('.page[data-page="1"]').boundingBox();
  ok(p && p.x >= 8 && p.x + p.width <= 560 - 8, "a very narrow window: the page fits it", p);
  await page.mouse.dblclick(line.x, line.y);
  await page.waitForTimeout(300);
  const n = await M(".card.on").boundingBox();
  ok(n && n.y >= line.bottom - 2 && n.x >= 0 && n.x + n.width <= 560, "...and a note opens just under its line", { n, line });
}
await page.setViewportSize({ width: 1440, height: 900 });
await ctx.close();

// ---------- 21. just installed, nothing allowed yet: a PDF on your course's site ----------
const fresh = async (allowed) => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdf-plain-"));
  for (const f of ["src", "vendor", "icons"]) fs.cpSync(path.join(src, f), path.join(copy, f), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
  if (allowed) m.host_permissions.push(allowed);
  fs.writeFileSync(path.join(copy, "manifest.json"), JSON.stringify(m));
  const c = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "margin-pdf-new-")), {
    ...BROWSER,
    headless: true,
    viewport: { width: 1280, height: 860 },
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${copy}`, `--load-extension=${copy}`, "--no-proxy-server", `--host-resolver-rules=MAP claude.ai:443 127.0.0.1:${port},MAP school.example:443 127.0.0.1:${port},MAP * ~NOTFOUND`, "--ignore-certificate-errors", "--disable-features=DisableLoadExtensionCommandLineSwitch"],
  });
  const w = c.serviceWorkers().find(ours) || (await c.waitForEvent("serviceworker", { predicate: ours }));
  await w.evaluate(() => chrome.storage.local.set({ onboarded: true, welcomed: true }));
  return { c, w, pg: await c.newPage(), id: w.url().split("/")[2] };
};
{
  const { c, pg, id } = await fresh();
  await pg.goto(LECTURE_URL);
  await pg.waitForTimeout(1200);
  ok((await btn(pg).count()) === 0, "a website you haven't let Margin on: no button (Margin can't look there)");
  await pg.goto(`chrome-extension://${id}/src/pdf.html?${new URLSearchParams({ file: LECTURE_URL, from: "viewer" })}`); // (right-click → Open this PDF with Margin, or Margin's menu)
  await pg.locator("#failed").waitFor({ timeout: 10000 }).catch(() => {});
  ok(/^Let Margin open PDFs from school\.example\?$/.test(await pg.locator("#failTitle").textContent()) && (await pg.locator("#failAct").textContent()) === "Allow…" && (await pg.locator("#failUsual").isVisible()), "opened with Margin anyway: it asks once, for that site only", await pg.locator("#failTitle").textContent());
  await c.close();
}
{
  // (after your yes in the browser's own prompt, which no test can press: Margin may look on that one site)
  const { c, w, pg, id } = await fresh("https://school.example/*");
  await waitFor(() => w.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length > 0));
  await pg.goto(`chrome-extension://${id}/src/pdf.html?${new URLSearchParams({ file: LECTURE_URL, from: "viewer" })}`);
  await pg.waitForSelector('.page[data-page="1"] .textLayer span', { timeout: 10000 }).catch(() => {});
  ok((await pg.locator(".page").count()) === 40, "you said yes: the PDF opens");
  await pg.goto("https://school.example/files/slides.pdf");
  await btn(pg).waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
  ok((await btn(pg).count()) === 1, "...and from then on every PDF on that site has the button");
  const st = await w.evaluate(async () => ({ ...(await chrome.storage.local.get(["everywhere", "everywhereActive", "web"])), scripts: (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id) }));
  ok(!st.everywhereActive && !st.web && !st.everywhere && String(st.scripts) === "margin-pdf", "...and only its PDFs: Margin stays off on websites", st);
  await c.close();
}
server.close();
console.log(process.exitCode ? "\nSOME CHECKS FAILED" : "\nALL PASS");
