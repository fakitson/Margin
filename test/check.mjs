// Static checks, no browser: every src/*.js parses (node --check), and manifest.json
// is sound (version format, every file it names exists). Run: node test/check.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { firefoxManifest, backgroundImports } from "../scripts/firefox.mjs";
import { siteFiles } from "../scripts/site.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) process.exitCode = 1;
};

for (const f of fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".js"))) {
  let err = "";
  try {
    execFileSync(process.execPath, ["--check", path.join(root, "src", f)], { stdio: "pipe" });
  } catch (e) {
    err = String(e.stderr || e.message).split("\n").slice(0, 5).join(" ");
  }
  ok(!err, `src/${f} parses${err ? `: ${err}` : ""}`);
}

let m = null;
try {
  m = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
} catch (e) {
  ok(false, `manifest.json is valid JSON (${e.message})`);
  process.exit();
}
ok(m.manifest_version === 3, "manifest_version is 3");
ok(/^\d+(\.\d+){0,3}$/.test(m.version || "") && m.version.split(".").every((n) => +n <= 65535 && String(+n) === n), `version "${m.version}" is 1-4 dot-separated numbers (no leading zeros)`);
ok(typeof m.name === "string" && m.name.length <= 75 && (!m.short_name || m.short_name.length <= 12), "name and short_name are within the store limits");
ok(typeof m.description === "string" && m.description.length <= 132, `description is at most 132 characters (${(m.description || "").length})`);

// every file the manifest names
const files = [];
const add = (f, why) => f && files.push([f, why]);
for (const [size, f] of Object.entries(m.icons || {})) add(f, `icon ${size}`);
for (const [size, f] of Object.entries((m.action && m.action.default_icon) || {})) add(f, `toolbar icon ${size}`);
add(m.action && m.action.default_popup, "popup");
add(m.options_ui && m.options_ui.page, "options page");
add(m.background && m.background.service_worker, "service worker");
for (const cs of m.content_scripts || []) {
  for (const f of cs.js || []) add(f, `content script for ${cs.matches}`);
  for (const f of cs.css || []) add(f, `content style for ${cs.matches}`);
  ok((cs.js || []).at(-1) === "src/content.js" || !(cs.js || []).includes("src/content.js"), `content.js loads last on ${cs.matches} (it uses the others)`);
}
const missing = [];
for (const [f, why] of files) if (!fs.existsSync(path.join(root, f))) missing.push(`${f} (${why})`);
ok(files.length > 5 && !missing.length, `all ${files.length} files named in manifest.json exist${missing.length ? `; missing: ${missing.join(", ")}` : ""}`);
for (const war of m.web_accessible_resources || [])
  for (const r of war.resources || []) {
    const dir = path.join(root, r.replace(/\/\*$/, ""));
    ok(fs.existsSync(dir), `web-accessible ${r} exists`);
  }
// Firefox runs the background as plain scripts: every one the worker imports must be listed
const ffm = firefoxManifest(root, m);
const imports = backgroundImports(root, m);
ok(
  imports.length >= 4 && imports.every((f) => fs.existsSync(path.join(root, f))) && JSON.stringify(ffm.background.scripts) === JSON.stringify([...imports, m.background.service_worker]),
  `the Firefox build loads every script the background imports (${ffm.background.scripts.join(", ")})`
);
// pages the extension opens itself
for (const f of ["src/popup.html", "src/notebook.html", "src/sheet.html", "src/share.html", "src/pdf.html"]) {
  const html = fs.readFileSync(path.join(root, f), "utf8");
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((x) => x[1]);
  const gone = refs.filter((r) => !fs.existsSync(path.resolve(path.dirname(path.join(root, f)), r)));
  ok(!gone.length, `${f}: every local file it links exists${gone.length ? ` (missing ${gone.join(", ")})` : ""}`);
}
// "never by itself on a bank's site": the PDF button goes by the same list as the rest
const hosts = ["src/page.js", "src/pdf-button.js"].map((f) => (/const SENSITIVE_HOST = .*/.exec(fs.readFileSync(path.join(root, f), "utf8")) || [])[0]);
ok(hosts[0] && hosts[0] === hosts[1], "page.js and pdf-button.js leave the same sites alone");
// The website opens shared links with Margin's own code: its copy (docs/share/) is the same
const stale = siteFiles(root).filter(([f, data]) => !fs.existsSync(path.join(root, "docs/share", f)) || !data.equals(fs.readFileSync(path.join(root, "docs/share", f)))).map(([f]) => f);
ok(!stale.length, `docs/share/ is up to date${stale.length ? ` (${stale.join(", ")}: run node scripts/site.mjs)` : ""}`);
