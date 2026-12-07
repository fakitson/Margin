// Builds dist/margin.zip (Chrome, Edge, Brave, Arc...) and dist/margin-firefox.zip.
// Usage: node scripts/build.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { firefoxManifest } from "./firefox.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const files = ["src", "vendor", "icons", "LICENSE", "README.md"];
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist);

function pack(name, manifest) {
  const stage = fs.mkdtempSync(path.join(dist, ".stage-"));
  for (const f of files) fs.cpSync(path.join(root, f), path.join(stage, f), { recursive: true });
  fs.writeFileSync(path.join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  execFileSync("zip", ["-qr", path.join(dist, name), "."], { cwd: stage });
  fs.rmSync(stage, { recursive: true, force: true });
  console.log("built", path.join("dist", name));
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
pack("margin.zip", manifest);

// Firefox: background scripts instead of a service worker (every one it imports), plus an add-on id.
pack("margin-firefox.zip", firefoxManifest(root, manifest));
