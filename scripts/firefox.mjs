// The Firefox manifest, from Chrome's: Firefox runs the background as plain scripts (no service
// worker, no importScripts), so every script the worker imports is listed before it, in order.
import fs from "node:fs";
import path from "node:path";

export function backgroundImports(root, manifest) {
  const worker = fs.readFileSync(path.join(root, manifest.background.service_worker), "utf8");
  const call = worker.match(/importScripts\(([^)]*)\)/);
  const dir = path.posix.dirname(manifest.background.service_worker);
  return call ? [...call[1].matchAll(/"([^"]+)"/g)].map((m) => path.posix.join(dir, m[1])) : [];
}

export function firefoxManifest(root, manifest) {
  const ff = structuredClone(manifest);
  ff.background = { scripts: [...backgroundImports(root, manifest), manifest.background.service_worker] };
  ff.permissions = ff.permissions.filter((p) => p !== "tabGroups" && p !== "debugger"); // Firefox has no tab groups or debugger API
  ff.browser_specific_settings = { gecko: { id: "margin@fakitson.github.io", strict_min_version: "128.0" } };
  return ff;
}
