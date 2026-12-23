// Sync and the backup folder (src/vault.js), in the real background worker.
// Two "computers" are simulated by wiping this one's notes and pulling them back from sync.
// The backup folder is the browser's private folder (OPFS): same file API as a folder you pick.
// Run: node test/e2e-vault.mjs   (Settings screenshot lands in test/out/)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ext = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(ext, "test", "out");
fs.mkdirSync(out, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "margin-vault-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
let fails = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) fails++;
};
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate(() => new Promise((r) => setTimeout(r, 500)));
const ev = (fn, arg) => sw.evaluate(fn, arg);

const note = (id, title, subject, level, a = "An answer about it.") => ({ id, title, subject, level, quote: `The line for ${title}`, turns: [{ q: `what is ${title}?`, a }], state: "open", mode: "dock" });
const now = Date.now();
await ev(async ({ now, chats }) => {
  await chrome.storage.local.set(chats);
}, {
  now,
  chats: {
    "margin:claude:aaaa-1": { chatTitle: "Variance and spread", url: "https://claude.ai/chat/aaaa-1", updated: now - 1000, sideConvId: "x", notes: [note("n1", "How to calculate variance", "Statistics", "focus"), note("n2", "Why divide by n minus 1", "statistics", "got"), note("n3", "An old note", undefined, undefined)] },
    "margin:chatgpt:bbbb": { chatTitle: "Eigen stuff", url: "https://chatgpt.com/c/bbbb", updated: now - 5000, notes: [note("n4", "What an eigenvector is", "Linear algebra", "review")] },
    "margin:gemini:cccc": { chatTitle: "Random chat", updated: now - 9000, notes: [note("n5", "Some old thing", undefined, undefined)] },
    "margin-web:https://news.example/a": { title: "A news article", url: "https://news.example/a", updated: now - 2000, notes: [note("n6", "What the bill changes", "Politics", "")] },
    levels: { focus: { name: "Stuck", color: "#d6443a" } },
  },
});

// ---- sync: push
await ev(() => self.__marginVault.push());
const sync = await ev(() => chrome.storage.sync.get(null));
const items = Object.keys(sync);
ok(items.length === 4 && items.every((k) => /^n[0-9a-z]+$/.test(k)), `4 chats synced as 4 packed items (${items.join(",")})`);
const bytes = await ev(() => chrome.storage.sync.getBytesInUse(null));
ok(bytes < 5000, `small: ${bytes} bytes in sync`);
let info = (await ev(() => chrome.storage.local.get("syncInfo"))).syncInfo;
ok(info && info.syncedNotes === 6 && info.totalNotes === 6 && !info.full && !info.error, `syncInfo says all 6 notes synced (${JSON.stringify(info)})`);
ok(!JSON.stringify(sync).includes("variance"), "notes are packed, not plain text");

// ---- you delete a page's last note here: sync doesn't bring it back
{
  const k = "margin-web:https://news.example/a";
  const [rec, before] = await ev(async (k) => [(await chrome.storage.local.get(k))[k], await chrome.storage.sync.get(null)], k);
  await ev(async (k) => {
    await chrome.storage.local.remove(k);
    await new Promise((r) => setTimeout(r, 150));
    await self.__marginVault.push();
  }, k);
  const here = () => ev(async (k) => !!(await chrome.storage.local.get(k))[k], k);
  const inSync = async () => Object.values(await ev(() => chrome.storage.sync.get(null))).some((v) => v && v.k === k);
  ok(!(await here()) && !(await inSync()), "delete a page's last note: it's gone here and from sync");
  // another computer still has it, and puts its copy in sync again
  await ev(async (all) => {
    await chrome.storage.sync.set(all);
    await self.__marginVault.pull();
  }, before);
  ok(!(await here()), "...and another computer's copy from before doesn't bring it back");
  // there, a note is added to that page later on
  await ev(async ([k, rec]) => {
    const all = await chrome.storage.sync.get(null);
    const id = Object.keys(all).find((x) => all[x].k === k);
    const next = { ...rec, updated: rec.updated + 60000 };
    await chrome.storage.sync.set({ [id]: { k, u: next.updated, c: 1, d: await self.__marginVault.pack(next) } });
    await self.__marginVault.pull();
  }, [k, rec]);
  ok(await here(), "...but notes added there since then do come");
  await ev(async ([k, rec, all]) => {
    await chrome.storage.local.set({ [k]: rec });
    await chrome.storage.sync.set(all);
  }, [k, rec, before]);
}

// ---- a second computer: its notes are empty, it pulls everything
await ev(async () => {
  await chrome.storage.local.remove(["margin:claude:aaaa-1", "margin:chatgpt:bbbb", "margin:gemini:cccc", "margin-web:https://news.example/a"]);
  await new Promise((r) => setTimeout(r, 150));
  await chrome.storage.local.remove("syncState"); // (what it knows of the synced copies: each computer's own)
});
await ev(() => self.__marginVault.pull());
let got = await ev(() => chrome.storage.local.get(null));
ok(got["margin:claude:aaaa-1"] && got["margin:claude:aaaa-1"].notes.length === 3 && got["margin:claude:aaaa-1"].chatTitle === "Variance and spread", "pulled the Claude chat back with all its notes");
ok(got["margin-web:https://news.example/a"] && got["margin-web:https://news.example/a"].notes[0].title === "What the bill changes", "pulled the web page's note back");

// ---- another computer deleted n3 later: here it moves to Recently deleted, never lost
await ev(async (now) => {
  const k = "margin:claude:aaaa-1";
  const cur = (await chrome.storage.local.get(k))[k];
  const other = { ...cur, notes: cur.notes.filter((n) => n.id !== "n3"), updated: now + 20 * 60000 };
  const { trash, ...body } = other;
  const d = await self.__marginVault.pack({ ...body });
  const all = await chrome.storage.sync.get(null);
  const id = Object.keys(all).find((x) => all[x].k === k);
  await chrome.storage.sync.set({ [id]: { k, u: other.updated, c: 1, d } });
}, now);
await ev(() => self.__marginVault.pull());
got = (await ev(() => chrome.storage.local.get("margin:claude:aaaa-1")))["margin:claude:aaaa-1"];
ok(got.notes.length === 2 && got.trash && got.trash.some((n) => n.id === "n3"), "a note deleted on another computer goes to Recently deleted here");
ok(got.sideConvId === "x", "keeps this computer's side chat");

// ---- older remote never overwrites newer local
await ev(async (now) => {
  const k = "margin:chatgpt:bbbb";
  const cur = (await chrome.storage.local.get(k))[k];
  await chrome.storage.local.set({ [k]: { ...cur, updated: now + 120000, notes: [...cur.notes, { id: "n7", title: "Local only", turns: [{ q: "q", a: "a" }] }] } });
}, now);
await ev(() => self.__marginVault.pull());
got = (await ev(() => chrome.storage.local.get("margin:chatgpt:bbbb")))["margin:chatgpt:bbbb"];
ok(got.notes.length === 2, "a newer chat here is kept over the older synced copy");

// ---- full: lots of big chats, newest first, honest count
await ev(async (now) => {
  const rnd = (n) => Array.from({ length: n }, () => Math.random().toString(36).slice(2)).join(" ");
  const many = {};
  for (let i = 0; i < 40; i++) many[`margin:claude:big-${i}`] = { chatTitle: `Big ${i}`, updated: now - 100000 - i * 1000, notes: [{ id: `b${i}`, title: `Big note ${i}`, turns: [{ q: "q", a: rnd(600) }] }] };
  await chrome.storage.local.set(many);
  await self.__marginVault.push();
}, now);
info = (await ev(() => chrome.storage.local.get("syncInfo"))).syncInfo;
const used = await ev(() => chrome.storage.sync.getBytesInUse(null));
ok(info.full && info.syncedNotes < info.totalNotes && info.syncedNotes > 6 && !info.error, `full sync: newest ${info.syncedNotes} of ${info.totalNotes} notes`);
ok(used <= 100 * 1024, `stays under the browser's quota (${used} bytes)`);
const remote = await ev(() => chrome.storage.sync.get(null));
const ks = Object.values(remote).filter((v) => v && v.k).map((v) => v.k);
ok(ks.includes("margin:claude:aaaa-1") && ks.includes("margin:claude:big-0") && !ks.includes("margin:claude:big-39"), "newest chats synced first, oldest left out");
await ev(async () => {
  const all = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("margin:claude:big-")));
});

// ---- backup folder
await ev(async () => {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle("Margin", { create: true });
  await dir.getFileHandle("my own file.txt", { create: true });
  await new Promise((res, rej) => {
    const open = indexedDB.open("margin-vault", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onsuccess = () => {
      const tx = open.result.transaction("kv", "readwrite");
      tx.objectStore("kv").put(dir, "folder");
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    };
  });
  await self.__marginVault.backup();
});
const list = () =>
  ev(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("Margin");
    const files = {};
    const walk = async (d, pre) => {
      for await (const [name, h] of d.entries()) {
        if (h.kind === "directory") await walk(h, `${pre}${name}/`);
        else files[`${pre}${name}`] = await (await h.getFile()).text();
      }
    };
    await walk(root, "");
    return files;
  });
let files = await list();
fs.writeFileSync(path.join(out, "vault-stuck.md"), files["1 Stuck.md"]);
fs.writeFileSync(path.join(out, "vault-statistics.md"), files["Subjects/Statistics.md"]);
const names = Object.keys(files).sort();
console.log("   folder:", names.join(" | "));
ok(names.includes("About this folder.md") && names.includes("1 Stuck.md") && names.includes("2 Review.md") && names.includes("3 Got it.md"), "level files, named by your own level names");
ok(names.includes("Subjects/Statistics.md") && names.includes("Subjects/Linear algebra.md") && names.includes("Subjects/Politics.md") && names.includes("Subjects/Other notes.md"), "one file per subject, plus Other notes");
ok(!names.some((n) => /statistics/.test(n) && n !== "Subjects/Statistics.md"), "'statistics' and 'Statistics' share one file");
ok(files["1 Stuck.md"].includes("How to calculate variance") && files["1 Stuck.md"].includes("For your AI"), "Stuck file has the red note and a ready prompt");
ok(files["Subjects/Statistics.md"].indexOf("How to calculate variance") < files["Subjects/Statistics.md"].indexOf("Why divide by n minus 1"), "subject file lists red before green");
ok(names.includes("my own file.txt"), "leaves your own files alone");
const st = (await ev(() => chrome.storage.local.get("backup"))).backup;
ok(st.on && !st.paused && st.wrote === names.length - 1 && !st.error, `backup state: ${JSON.stringify({ ...st, files: undefined })}`);
const subjects = (await ev(() => chrome.storage.local.get("subjects"))).subjects;
ok(Array.isArray(subjects) && subjects.includes("Statistics") && subjects.includes("Linear algebra") && subjects.length === 3, `subjects offered to the next answers: ${subjects}`);

// a note turns green: Stuck file goes, Got it grows, nothing else rewritten
await ev(async () => {
  const k = "margin:claude:aaaa-1";
  const cur = (await chrome.storage.local.get(k))[k];
  cur.notes.find((n) => n.id === "n1").level = "got";
  await chrome.storage.local.set({ [k]: cur });
  await self.__marginVault.backup();
});
files = await list();
ok(!("1 Stuck.md" in files) && files["3 Got it.md"].includes("How to calculate variance"), "a note that turns green moves from Stuck to Got it");
const st2 = (await ev(() => chrome.storage.local.get("backup"))).backup;
ok(st2.wrote === 2, `only the files that changed are rewritten: Got it and Statistics (${st2.wrote})`);

// ---- Settings page
const page = await ctx.newPage();
await page.setViewportSize({ width: 900, height: 1300 });
await page.goto(sw.url().replace("src/background.js", "src/popup.html#keep"));
await page.waitForTimeout(400);
ok((await page.locator("#backupState").textContent()).includes("Saving to “Margin”"), "Settings shows where it saves");
ok(!(await page.locator("#syncHint").textContent()).includes("paused"), `Settings sync line: ${await page.locator("#syncHint").textContent()}`);
await page.locator("#keep").screenshot({ path: path.join(out, "vault-settings.png") });
await ev(() => chrome.storage.local.set({ backup: { on: true, name: "Margin", paused: true } }));
await page.waitForTimeout(200);
ok(await page.locator("#resumeBackup").isVisible(), "paused: shows Resume backup");
await page.locator("#keep").screenshot({ path: path.join(out, "vault-settings-paused.png") });

await ctx.close();
console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
