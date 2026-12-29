// Settings (the toolbar popup, and the same page opened as a tab). In front, what you'd actually
// change: how long answers are, Margin on any website, and Study mode. Everything else is under
// More settings. Each one says in plain words what it does.
const $ = (id) => document.getElementById(id);
const DEFAULTS = { claude: true, chatgpt: true, gemini: true };
const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
const KEY_NAMES = { Control: "Ctrl", Alt: IS_MAC ? "⌥ Option" : "Alt", Shift: "Shift", Meta: IS_MAC ? "⌘" : "Win", off: "Off" };
const KEY_SHORT = { ...KEY_NAMES, Alt: IS_MAC ? "⌥" : "Alt" };
const KEYS = ["Control", "Alt", "Shift", "Meta", "off"];

// opened as its own tab (Settings): show it as a centred column
if (window.innerWidth > 500) document.body.classList.add("page");
// opened right after installing: say what Margin does and where to start
if (location.hash === "#welcome") document.body.classList.add("welcome");
// (a double-click on its lines before welcome.js is ready: it opens the question box then)
let early = null;
const tooEarly = (e) => (early = (e.target.closest && e.target.closest(".ln")) || early);
document.addEventListener("dblclick", tooEarly);
document.body.classList.add("nocolors", "noquiz"); // until the setting is read: no flash of Study mode

// A segmented control (same look as quick settings on the page). set(value) moves the thumb.
function seg(box, items, onPick) {
  const thumb = document.createElement("span");
  thumb.className = "thumb";
  box.append(thumb);
  box.style.setProperty("--n", items.length);
  const btns = items.map((it) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.textContent = it.name;
    if (it.hint) b.title = it.hint;
    b.addEventListener("click", () => {
      set(it.id);
      onPick(it.id);
    });
    box.append(b);
    return b;
  });
  const set = (v) => {
    const i = Math.max(0, items.findIndex((it) => it.id === v));
    box.style.setProperty("--i", i);
    btns.forEach((b, j) => {
      b.setAttribute("aria-checked", String(j === i));
      b.tabIndex = j === i ? 0 : -1;
    });
  };
  // arrow keys move along, like any radio group
  box.addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const cur = btns.indexOf(document.activeElement);
    const next = btns[(cur + d + btns.length) % btns.length];
    next.focus();
    next.click();
  });
  return set;
}

// Two double-tap shortcuts: on/off (Shift by default) and your notes (Ctrl). One key can't do both,
// so picking the other one's key swaps them.
for (const k of KEYS) {
  const o = document.createElement("option");
  o.value = k;
  o.textContent = KEY_NAMES[k];
  $("hotkey").append(o);
}
chrome.storage.local.get(["hotkey", "toggleKey"]).then(({ hotkey, toggleKey }) => {
  const k = { hotkey: hotkey || "Control", toggleKey: toggleKey || "Shift" };
  const pick = (id, other, v) => {
    if (v !== "off" && v === k[other]) k[other] = k[id] === "off" ? "off" : k[id];
    k[id] = v;
    show();
    chrome.storage.local.set({ hotkey: k.hotkey, toggleKey: k.toggleKey });
  };
  const setToggle = seg(
    $("toggleKey"),
    KEYS.map((id) => ({ id, name: KEY_SHORT[id], hint: id === "off" ? "No shortcut" : `Double-tap ${KEY_NAMES[id]}` })),
    (v) => pick("toggleKey", "hotkey", v)
  );
  const show = () => {
    setToggle(k.toggleKey);
    $("hotkey").value = k.hotkey;
  };
  show();
  $("hotkey").onchange = () => pick("hotkey", "toggleKey", $("hotkey").value);
});

// How long answers are (Brief unless you choose otherwise), and which Claude writes them
const LENGTHS = [
  { id: 0, name: "Brief", says: "One or two sentences. Tap More detail for more." },
  { id: 1, name: "Normal", says: "A few sentences, more if the question needs it." },
  { id: 2, name: "Detailed", says: "Step by step, with an example when it helps." },
];
chrome.storage.local.get(["length", "model"]).then(({ length, model }) => {
  const setModel = seg(
    $("model"),
    globalThis.MarginModels.list,
    (v) => chrome.storage.local.set({ model: v })
  );
  setModel(globalThis.MarginModels.newest(model));
  const says = (v) => ($("lengthSays").textContent = LENGTHS[v].says);
  const setSeg = seg(
    $("length"),
    LENGTHS.map(({ id, name, says }) => ({ id, name, hint: says })),
    (v) => {
      says(v);
      chrome.storage.local.set({ length: v });
    }
  );
  const setLen = (v) => {
    setSeg(v);
    says(v);
  };
  setLen(LENGTHS[length] ? length : 0);
  // keep in step when quick settings on a page changes them
  chrome.storage.onChanged &&
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.model) setModel(globalThis.MarginModels.newest(ch.model.newValue));
      if (ch.length && LENGTHS[ch.length.newValue]) setLen(ch.length.newValue);
    });
});

// On/off per site
chrome.storage.local.get("enabled").then(({ enabled }) => {
  const on = { ...DEFAULTS, ...(enabled || {}) };
  for (const site of Object.keys(DEFAULTS)) {
    $(site).checked = on[site];
    $(site).onchange = () => {
      on[site] = $(site).checked;
      chrome.storage.local.set({ enabled: on });
    };
  }
});

// The understanding scale: red / amber / green by default; rename or recolour them here.
const LEVELS = [
  { id: "focus", name: "Focus", hint: "Important. Focus on this", color: "#d6443a" },
  { id: "review", name: "Review", hint: "Take another look", color: "#e09a14" },
  { id: "got", name: "Got it", hint: "Understood", color: "#2e9c5a" },
];
function renderLevels(saved) {
  const box = $("levels");
  box.textContent = "";
  const cur = saved && typeof saved === "object" ? saved : {};
  const save = () => {
    const out = {};
    for (const row of box.children) out[row.dataset.id] = { name: row.querySelector("[type=text]").value.trim(), color: row.querySelector("[type=color]").value };
    chrome.storage.local.set({ levels: out });
  };
  for (const L of LEVELS) {
    const row = document.createElement("div");
    row.className = "lvl";
    row.dataset.id = L.id;
    const c = document.createElement("input");
    c.type = "color";
    c.value = /^#[0-9a-f]{6}$/i.test((cur[L.id] || {}).color) ? cur[L.id].color : L.color;
    c.setAttribute("aria-label", `${L.name} colour`);
    const t = document.createElement("input");
    t.type = "text";
    t.maxLength = 24;
    t.value = (cur[L.id] || {}).name || L.name;
    t.setAttribute("aria-label", `Name for "${L.hint}"`);
    const h = document.createElement("small");
    h.textContent = L.hint;
    c.onchange = save;
    t.onchange = save;
    row.append(c, t, h);
    box.append(row);
  }
}
chrome.storage.local.get("levels").then(({ levels }) => renderLevels(levels));
$("levelsReset").onclick = (e) => {
  e.preventDefault();
  chrome.storage.local.remove("levels");
  renderLevels(null);
};

// ChatGPT side chats: temporary (default) or saved in your history
chrome.storage.local.get("saveGptHistory").then(({ saveGptHistory }) => {
  $("saveGptHistory").checked = !!saveGptHistory;
  $("saveGptHistory").onchange = () => chrome.storage.local.set({ saveGptHistory: $("saveGptHistory").checked });
});

// What you asked in your notes goes along with your next message in the chat
chrome.storage.local.get("tellChat").then(({ tellChat }) => {
  $("tellChat").checked = tellChat !== false;
  $("tellChat").onchange = () => chrome.storage.local.set({ tellChat: $("tellChat").checked });
});

// ---------- Keep your notes: sync and the backup folder ----------
const hasPicker = typeof window.showDirectoryPicker === "function"; // not in Firefox
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString();
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function showSync(on, info) {
  $("syncOn").checked = on;
  const h = $("syncHint");
  if (!on) h.textContent = "Off: your notes stay on this computer only.";
  else if (!info || !info.totalNotes) h.textContent = "Like your bookmarks. Turn on your browser's sync (with Extensions).";
  else if (info.error) h.textContent = "Your browser paused sync. Your notes are safe here.";
  else if (info.syncedNotes < info.totalNotes)
    h.textContent = `Your newest ${info.syncedNotes} of ${info.totalNotes} notes are synced (browsers give little room). The rest stays here${hasPicker ? " and in your backup folder" : ""}.`;
  else h.textContent = `All ${plural(info.totalNotes, "note")} synced. Your browser's sync must be on (with Extensions).`;
}
chrome.storage.local.get(["syncOn", "syncInfo"]).then(({ syncOn, syncInfo }) => {
  showSync(syncOn !== false, syncInfo);
  $("syncOn").onchange = () => chrome.storage.local.set({ syncOn: $("syncOn").checked });
});

// The folder handle is kept in this extension's own database, where the background worker finds it.
const isPage = document.body.classList.contains("page");
function vaultDb(mode, fn) {
  return new Promise((res, rej) => {
    const open = indexedDB.open("margin-vault", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    };
  });
}
const backupNow = () => chrome.runtime.sendMessage({ type: "margin-backup-now" }).catch(() => {});
function showBackup(b) {
  b = b || {};
  const st = $("backupState");
  const on = !!b.on;
  $("backupTag").textContent = !hasPicker ? "Chrome, Edge, Brave" : on ? (b.paused ? "paused" : "on") : "off";
  st.hidden = !on && hasPicker;
  st.classList.toggle("warn", !!(b.paused || b.error));
  if (!hasPicker) {
    st.hidden = false;
    st.textContent = "This browser can't keep a folder up to date. On your notes page, Save all as a file keeps a copy.";
  } else if (b.paused) st.textContent = `Your browser wants one click to let Margin keep saving to “${b.name}”.`;
  else if (b.error) st.textContent = `Couldn't save to “${b.name}” just now. Try Change folder.`;
  else if (on) st.textContent = `Saving to “${b.name}”${b.at ? ` · ${plural(b.notes || 0, "note")} · updated ${ago(b.at)}` : ""}`;
  $("backupBtns").hidden = !hasPicker;
  $("pickFolder").hidden = on;
  $("resumeBackup").hidden = !(on && b.paused);
  $("changeFolder").hidden = !on || !!b.paused;
  $("stopBackup").hidden = !on;
}
chrome.storage.local.get("backup").then(({ backup }) => showBackup(backup));
// The small toolbar popup closes when a folder picker opens, so these open Settings in a tab.
const inTab = () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("src/popup.html#keep") });
  window.close();
};
async function pickFolder() {
  if (!isPage) return inTab();
  let dir;
  try {
    dir = await showDirectoryPicker({ id: "margin", mode: "readwrite", startIn: "documents" });
  } catch {
    return; // cancelled
  }
  // Picked Documents (or anything not called Margin)? Then a "Margin" folder inside it.
  try {
    if (dir.name.toLowerCase() !== "margin") dir = await dir.getDirectoryHandle("Margin", { create: true });
    await vaultDb("readwrite", (s) => s.put(dir, "folder"));
  } catch {
    return showBackup({ on: true, name: dir.name, error: true });
  }
  await chrome.storage.local.set({ backup: { on: true, name: dir.name, files: {} } });
  backupNow();
}
$("pickFolder").onclick = pickFolder;
$("changeFolder").onclick = pickFolder;
$("resumeBackup").onclick = async () => {
  if (!isPage) return inTab();
  const dir = await vaultDb("readonly", (s) => s.get("folder")).catch(() => null);
  if (!dir) return pickFolder();
  try {
    if ((await dir.requestPermission({ mode: "readwrite" })) === "granted") backupNow();
  } catch {}
};
$("stopBackup").onclick = async () => {
  await vaultDb("readwrite", (s) => s.delete("folder")).catch(() => {});
  await chrome.storage.local.set({ backup: { on: false } });
  chrome.runtime.sendMessage({ type: "margin-backup-now" }).catch(() => {}); // clears the badge
};
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.backup) showBackup(ch.backup.newValue);
  if (ch.syncOn || ch.syncInfo) chrome.storage.local.get(["syncOn", "syncInfo"]).then(({ syncOn, syncInfo }) => showSync(syncOn !== false, syncInfo));
});
if (location.hash === "#keep") {
  const k = $("keep");
  $("more").open = true;
  k.scrollIntoView({ block: "center" });
  k.classList.add("flash");
  setTimeout(() => k.classList.remove("flash"), 1600);
}

// "Report a problem": GitHub's bug form, with the version and browser already filled in
function issueLink(version, ua) {
  const m = [/(Edg)\/(\d+)/, /(OPR)\/(\d+)/, /(Firefox)\/(\d+)/, /(Chrome)\/(\d+)/].map((r) => r.exec(ua || "")).find(Boolean);
  const browser = m ? `${{ Edg: "Edge", OPR: "Opera" }[m[1]] || m[1]} ${m[2]}` : "";
  const q = new URLSearchParams({ template: "bug.yml", version: `v${version}` });
  if (browser) q.set("browser", browser);
  return `https://github.com/fakitson/margin/issues/new?${q}`;
}

chrome.runtime.sendMessage({ type: "margin-status" }).then((s) => {
  if (!s) return;
  $("ver").textContent = `v${s.version}`;
  $("issue").href = issueLink(s.version, navigator.userAgent);
  if (s.updateAvailable) {
    const u = $("upd");
    u.style.display = "block";
    const a = document.createElement("a");
    a.href = /^https:\/\/github\.com\//.test(s.updateUrl || "") ? s.updateUrl : "https://github.com/fakitson/margin/releases";
    a.target = "_blank";
    a.textContent = `${s.latest} is out. Get it →`;
    const small = document.createElement("small");
    small.textContent = "Unzip over your Margin folder, then click ↻ on Margin in the extensions page.";
    u.replaceChildren(a, small);
  }
});

// Mac keyboards call Alt "Option" (⌥)
if (IS_MAC) for (const k of document.querySelectorAll("kbd")) if (k.textContent === "Alt") k.textContent = "⌥ Option";

// ---------- Study mode: one switch, and its parts, which can each be turned off (src/study.js) ----------
{
  const STUDY = globalThis.MarginStudy;
  const parts = { colors: $("pickColors"), quiz: $("pickQuiz"), cards: $("pickCards") };
  const read = () => chrome.storage.local.get(["studyMode", "studyPick"]);
  const show = (r) => {
    const m = STUDY.mode(r);
    $("studyMode").checked = m.on;
    for (const [k, box] of Object.entries(parts)) box.checked = m[k];
    document.body.classList.toggle("study", m.on);
    document.body.classList.toggle("nocolors", !m.colors);
    document.body.classList.toggle("noquiz", !m.quiz);
  };
  read().then(show);
  $("studyMode").onchange = () => read().then((r) => chrome.storage.local.set(STUDY.flip(r, $("studyMode").checked)));
  for (const [k, box] of Object.entries(parts))
    box.onchange = () => read().then(({ studyPick }) => chrome.storage.local.set({ studyMode: true, studyPick: { ...(studyPick || {}), [k]: box.checked } }));
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && (ch.studyMode || ch.studyPick) && read().then(show));
}

// ---------- Any website ----------
const EVERYWHERE = ["https://*/*", "http://*/*"];
const hasEverywhere = () => chrome.permissions.contains({ origins: EVERYWHERE }).catch(() => false);
// The Summarise shortcut, as the browser has it now (you can change it on its shortcuts page).
if (chrome.commands)
  chrome.commands.getAll().then((all) => {
    const key = (all.find((c) => c.name === "summarise-page") || {}).shortcut;
    $("sumKey").textContent = key || "a shortcut you set";
    if (key) $("summ").title = `Summarise this page (${key})`;
  }).catch(() => {});
// One switch turns it on; the browser then asks once whether Margin may work on websites. Say no,
// or turn "Double-click on every page" off, and right-click → Ask Margin is still there.
document.body.classList.add("weboff"); // (until the setting is read)
{
  let has = false; // the browser lets Margin onto websites
  let quiet = false; // it does, but you want Margin there only by right-click
  const read = () => chrome.storage.local.get(["everywhere", "pageEngine", "summaryChip", "pictureAsk", "web"]);
  const show = ({ everywhere, pageEngine, summaryChip, pictureAsk, web }) => {
    quiet = has && everywhere === false;
    $("web").checked = web === true;
    $("webSays").textContent = web && quiet ? "Right-click some text on any page and choose Ask Margin." : "Double-click a line on any page and ask about it, like in your chats.";
    document.body.classList.toggle("weboff", web !== true);
    $("everywhere").checked = has && !quiet;
    $("allowRow").classList.toggle("hide", has);
    $("sumChip").checked = summaryChip !== false;
    $("picAsk").checked = pictureAsk !== false;
    $("engine").value = pageEngine || "auto";
  };
  const again = async () => {
    has = await hasEverywhere();
    show(await read());
  };
  // The browser shows its own question the first time ("read and change data on websites"). It has to
  // be asked right in the click, before anything is waited for.
  const allow = async () => {
    const asked = has ? Promise.resolve(true) : chrome.permissions.request({ origins: EVERYWHERE }).catch(() => false);
    chrome.storage.local.set({ web: true });
    await chrome.storage.local.set({ everywhere: !!(await asked) });
    again();
  };
  again();
  $("web").onchange = () => ($("web").checked && !quiet ? allow() : chrome.storage.local.set({ web: $("web").checked }));
  $("allow").onclick = allow;
  $("everywhere").onchange = () => ($("everywhere").checked ? allow() : chrome.storage.local.set({ everywhere: false }));
  $("sumChip").onchange = () => chrome.storage.local.set({ summaryChip: $("sumChip").checked });
  $("picAsk").onchange = () => chrome.storage.local.set({ pictureAsk: $("picAsk").checked });
  $("engine").onchange = () => chrome.storage.local.set({ pageEngine: $("engine").value });
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && (ch.web || ch.everywhere || ch.summaryChip || ch.pictureAsk || ch.pageEngine) && again());
}
// In the toolbar popup on a website: a switch just for this site.
if (!document.body.classList.contains("page") && chrome.tabs)
  chrome.tabs.query({ active: true, currentWindow: true }).then(async ([tab]) => {
    // A PDF in the browser's own viewer: open it with Margin (also the way back to it after the ✕
    // on its corner button).
    const withMargin = () => {
      if (tab.incognito) return; // (its viewer can't be in a private window)
      $("withMargin").classList.remove("hide");
      $("withMargin").onclick = () => chrome.tabs.update(tab.id, { url: `${chrome.runtime.getURL("src/pdf.html")}?${new URLSearchParams({ file: tab.url, from: "viewer" })}` }).then(() => window.close()).catch(() => {});
    };
    let host = "";
    try {
      const u = new URL(tab.url);
      if (u.protocol === "file:" && /\.pdf$/i.test(u.pathname)) return withMargin();
      if (/^https?:$/.test(u.protocol) && !/(^|\.)(claude\.ai|chatgpt\.com|gemini\.google\.com)$/.test(u.hostname)) host = u.hostname;
    } catch {}
    if (!host) return;
    // (clicking Margin's button lets Margin see what kind of page this is)
    if (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => document.contentType }).then(([r]) => !!r && r.result === "application/pdf", () => false)) return withMargin();
    $("summ").classList.remove("hide");
    $("summ").onclick = () => chrome.runtime.sendMessage({ type: "summarise-tab", tabId: tab.id }).then(() => window.close()).catch(() => {});
    // Notes made on this page? Put them on one printable study sheet.
    const pageKey = `margin-web:${new URL(tab.url).origin}${new URL(tab.url).pathname}`;
    const at = globalThis.MarginPlace.at(tab.url);
    const saved = ((await chrome.storage.local.get(pageKey))[pageKey] || {}).notes || [];
    const n = saved.filter((x) => x && (x.at === undefined || x.at === at) && Array.isArray(x.turns) && x.turns.some((t) => t && t.a && !t.kind)).length;
    if (n && !tab.incognito) {
      $("sheetHere").textContent = `Study sheet for this page · ${n} note${n === 1 ? "" : "s"}`;
      $("sheetHere").classList.remove("hide");
      $("sheetHere").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL(`src/sheet.html#${encodeURIComponent(pageKey + (at || "?"))}`), index: tab.index + 1 }).then(() => window.close()).catch(() => {});
    }
    const { pageOff } = await chrome.storage.local.get("pageOff");
    $("hereRow").classList.remove("hide");
    $("hereName").textContent = `On ${host.replace(/^www\./, "")}`;
    $("here").checked = !(pageOff || {})[host];
    $("here").onchange = async () => {
      const { pageOff: now } = await chrome.storage.local.get("pageOff");
      const off = { ...(now || {}) };
      if ($("here").checked) delete off[host];
      else off[host] = true;
      chrome.storage.local.set({ pageOff: off });
    };
  }).catch(() => {});

// ---------- To revise: chats with notes due, newest first; one tap opens it and starts Revise ----------
if ($("dueBadge")) {
  chrome.storage.local.get("dueBadge").then(({ dueBadge }) => ($("dueBadge").checked = dueBadge !== false));
  $("dueBadge").onchange = () => chrome.storage.local.set({ dueBadge: $("dueBadge").checked });
}
if ($("revise") && !document.body.classList.contains("welcome"))
  chrome.runtime.sendMessage({ type: "due-chats" }).then((chats) => {
    chats = (Array.isArray(chats) ? chats : []).filter((c) => c.url);
    if (!chats.length) return;
    const total = chats.reduce((a, c) => a + c.due, 0);
    $("reviseHead").textContent = `To revise · ${total} note${total === 1 ? "" : "s"}`;
    const list = $("reviseList");
    for (const c of chats.slice(0, 6)) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "row";
      const t = document.createElement("span");
      const name = document.createElement("b");
      name.className = "rv-t";
      name.textContent = c.title;
      const where = document.createElement("small");
      where.className = "hint";
      where.textContent = `${c.siteName} · tap to revise`;
      t.append(name, where);
      const n = document.createElement("span");
      n.className = "rv-n";
      n.textContent = String(c.due);
      b.append(t, n);
      b.title = `Open this chat and test yourself on its ${c.due} note${c.due === 1 ? "" : "s"}`;
      b.onclick = () => chrome.runtime.sendMessage({ type: "revise-chat", key: c.key, url: c.url }).then(() => !isPage && window.close());
      list.append(b);
    }
    $("revise").classList.remove("hide");
  }).catch(() => {});

// ---------- Claude: delete the extra "✎ Margin notes" chats (it counts first, you confirm) ----------
if ($("tidyCheck")) {
  const hint = $("tidyHint");
  const first = hint.textContent;
  const buttons = (check, go) => {
    $("tidyCheck").hidden = !check;
    $("tidyGo").hidden = $("tidyNo").hidden = !go;
  };
  const tidy = (dry) => chrome.runtime.sendMessage({ type: "tidy-claude", dry }).catch((e) => ({ error: e.message || String(e) }));
  $("tidyCheck").onclick = async () => {
    $("tidyCheck").disabled = true;
    hint.textContent = "Looking through your chats on claude.ai…";
    const r = (await tidy(true)) || { error: "No answer from Margin." };
    $("tidyCheck").disabled = false;
    if (r.error) return (hint.textContent = r.error);
    if (!r.extra) return (hint.textContent = `All tidy: ${r.found ? `just the ${r.found} Margin uses` : "no Margin chats"} on claude.ai.`);
    hint.textContent = `${r.extra} extra Margin chat${r.extra === 1 ? "" : "s"} on claude.ai (of ${r.found}). Delete ${r.extra === 1 ? "it" : "them"}? Your notes keep their answers.`;
    buttons(false, true);
  };
  $("tidyNo").onclick = () => {
    hint.textContent = first;
    buttons(true, false);
  };
  $("tidyGo").onclick = async () => {
    $("tidyGo").disabled = true;
    hint.textContent = "Deleting…";
    const r = (await tidy(false)) || { error: "No answer from Margin." };
    $("tidyGo").disabled = false;
    buttons(true, false);
    if (r.error) return (hint.textContent = r.error);
    const did = r.deleted === r.extra ? `Done: deleted ${r.deleted} chat${r.deleted === 1 ? "" : "s"}.` : `Deleted ${r.deleted} of ${r.extra}.`;
    hint.textContent = did;
    // (claude.ai may list only your newest chats at a time: look again for older ones)
    const more = await tidy(true);
    if (more && more.extra) {
      hint.textContent = `${did} ${more.extra} more found. Delete ${more.extra === 1 ? "it" : "them"} too?`;
      buttons(false, true);
    }
  };
}

// ---------- The first page (right after installing, or "How to use"): Margin itself, to try (src/welcome.js) ----------
if (document.body.classList.contains("welcome")) {
  globalThis.MarginEarly = () => (document.removeEventListener("dblclick", tooEarly), early);
  document.body.append(Object.assign(document.createElement("script"), { src: "welcome.js" }));
  $("showSettings").onclick = (e) => {
    e.preventDefault();
    document.body.classList.add("ready");
    $("first").style.display = "none";
    scrollTo(0, 0);
  };
}
$("howTo").onclick = (e) => {
  e.preventDefault();
  if (!isPage) return chrome.tabs.create({ url: chrome.runtime.getURL("src/popup.html#welcome") }).then(() => window.close());
  location.hash = "#welcome";
  location.reload();
};

// 🔥 days in a row you've used Margin, top right; tap it for a card to share (src/usage.js)
chrome.storage.local.get("usage").then(({ usage }) => {
  const U = globalThis.MarginUsage;
  const n = U ? U.streak(usage) : 0;
  if (!U || n < 2) return;
  const b = $("streak");
  b.textContent = `🔥 ${n}`;
  b.title = `${n} days in a row with Margin. Tap to see how you're doing`;
  b.classList.remove("hide");
  const said = (t) => ($("shareSaid").textContent = t);
  b.onclick = () => {
    const open = $("share").classList.toggle("hide") === false;
    b.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const pic = U.cardCanvas(usage, null);
    pic.setAttribute("role", "img");
    pic.setAttribute("aria-label", U.cardText(usage, null));
    $("sharePic").replaceChildren(pic);
    said("");
  };
  $("shareImg").onclick = () => navigator.clipboard.write([new ClipboardItem({ "image/png": U.cardBlob(usage, null) })]).then(() => said("Copied. Paste it anywhere."), () => said("Couldn't copy."));
  $("shareText").onclick = () => navigator.clipboard.writeText(U.cardText(usage, null)).then(() => said("Copied."), () => said("Couldn't copy."));
}).catch(() => {});

// ---------- Your notes (IDEAS step 10): your notes page, and a study session (src/sessions.js): start one, or see / end the one that's on ----------
if ($("sess") && globalThis.MarginSessions && !document.body.classList.contains("welcome")) {
  const S = globalThis.MarginSessions;
  let on = null;
  const show = (v) => {
    on = S.current(v);
    $("sessOff").classList.toggle("hide", !!on);
    $("sessOn").classList.toggle("hide", !on);
    $("sess").classList.remove("hide");
    $("allNotes").classList.remove("hide");
    if (!on) return;
    $("sessTitle").textContent = on.name;
    const n = on.notes.length;
    const chats = new Set(on.notes.map((x) => x.key)).size;
    $("sessMeta").textContent = `${n} note${n === 1 ? "" : "s"}${chats > 1 ? ` in ${chats} chats` : ""} · started ${S.when(on.startedAt).replace(/^Today, /, "at ")}`;
  };
  chrome.storage.local.get("sessions").then(({ sessions }) => show(sessions)).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.sessions && show(ch.sessions.newValue));
  $("sessOff").onsubmit = (e) => {
    e.preventDefault();
    chrome.runtime.sendMessage({ type: "session-start", name: $("sessName").value.trim() || "Study session" }).catch(() => {});
    $("sessName").value = "";
  };
  $("sessEnd").onclick = () => chrome.runtime.sendMessage({ type: "session-end" }).catch(() => {});
  const openNotes = (id) => chrome.runtime.sendMessage({ type: "open-notes", session: id }).then(() => !isPage && window.close(), () => {});
  $("sessSee").onclick = () => openNotes(on && on.id);
  $("allNotes").onclick = () => openNotes(); // (your notes page: the session that's on, else your newest note's folder)
  // Margin's PDF viewer, to choose a PDF from your computer
  chrome.storage.local.get("pdfButton").then(({ pdfButton }) => ($("pdfBtn").checked = pdfButton !== false));
  $("pdfBtn").onchange = () => chrome.storage.local.set({ pdfButton: $("pdfBtn").checked });
  $("openPdf").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("src/pdf.html") }).then(() => window.close()).catch(() => {});
}
