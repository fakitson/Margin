// (node test/demo-cards.mjs --tall: only the end card of the short one for phones)
// The words around the demo: its title and end card, and docs/social.png (what people see when they
// share the link), made from the last recording in test/out. demo.mjs runs this at its end. To change
// only the words, no new recording is needed: node test/demo-cards.mjs && sh scripts/demo-video.sh
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..");
const out = path.join(here, "out");
const frames = path.join(out, "demo-frames");
const TALL = process.argv.includes("--tall");
const [W, H, SHARP] = TALL ? [576, 1024, 1.875] : [1280, 720, 1.25]; // (as demo.mjs records)

const logo = "data:image/png;base64," + fs.readFileSync(path.join(src, "icons/128.png")).toString("base64");
const card = (size, title, sub, foot) => `<html><body style="margin:0;width:${W}px;height:${H}px;background:#f8f6f0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Inter,-apple-system,system-ui,sans-serif">
<img src="${logo}" style="width:${size}px;height:${size}px;image-rendering:pixelated">
<div style="font:700 ${TALL ? 62 : 68}px/1.08 Georgia,'Times New Roman',serif;color:#1d1d1f;letter-spacing:-.02em;margin-top:32px;text-align:center">${title}</div>
<div style="font-size:27px;color:#6b665b;margin-top:18px;text-align:center">${sub}</div>
${foot ? `<div style="font-size:20px;color:#9a9488;margin-top:40px">${foot}</div>` : ""}</body></html>`;
const accent = (t) => `<i style="color:#C8461B">${t}</i>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SHARP });
if (TALL) {
  await p.setContent(card(112, `Less prompting.<br>${accent("More focus.")}`, "Free, for Claude, ChatGPT and Gemini.", "github.com/fakitson/margin"));
  await p.screenshot({ path: path.join(out, "demo-tall-outro.png") });
  await b.close();
  process.exit();
}
await p.setContent(card(128, "Margin", `Less prompting. ${accent("More focus.")}`));
await p.screenshot({ path: path.join(out, "demo-intro.png") });
await p.setContent(card(112, `Less prompting.<br>${accent("More focus.")}`, "Claude, ChatGPT, Gemini and any website, with your own login.", "Free &amp; open source · github.com/fakitson/margin"));
await p.screenshot({ path: path.join(out, "demo-outro.png") });

// the link's picture: the slogan, how it works in one line, and a line with its note from the recording
const { marks } = JSON.parse(fs.readFileSync(path.join(out, "demo-marks.json"), "utf8"));
const note = Object.fromEntries(marks).note;
let at = 0;
let shown = "";
for (const [, file, seconds] of fs.readFileSync(path.join(frames, "list.txt"), "utf8").matchAll(/file '([^']+)'\nduration ([\d.]+)/g)) {
  if (at <= note) shown = file;
  at += Number(seconds);
}
const shot = "data:image/png;base64," + fs.readFileSync(path.join(frames, shown)).toString("base64");
const s = await b.newPage({ viewport: { width: 1280, height: 640 } });
await s.setContent(`<html><body style="margin:0;width:1280px;height:640px;overflow:hidden;background:#f1ede3;font-family:Inter,-apple-system,system-ui,sans-serif">
<img src="${logo}" style="position:absolute;left:64px;top:52px;width:112px;height:112px;image-rendering:pixelated">
<div style="position:absolute;left:208px;top:40px;font:700 62px/1.1 Georgia,'Times New Roman',serif;color:#1d1d1f;letter-spacing:-.02em">Less prompting.<br>${accent("More focus.")}</div>
<div style="position:absolute;right:64px;top:60px;width:420px;text-align:right;font-size:25px;line-height:1.42;color:#6b665b"><b style="color:#1d1d1f;font-weight:600">Double-click a line, get a quick answer right beside it.</b><br>Claude, ChatGPT and Gemini.</div>
<div style="position:absolute;left:64px;right:64px;top:216px;height:460px;border-radius:22px;overflow:hidden;background:#fbf9f5;box-shadow:0 0 0 1px rgba(60,40,20,.08),0 24px 60px rgba(60,40,20,.16)"><img src="${shot}" style="position:absolute;left:-264px;top:-210px;width:1416px"></div></body></html>`);
await s.waitForTimeout(200);
await s.screenshot({ path: path.join(src, "docs/social.png") });
await b.close();
