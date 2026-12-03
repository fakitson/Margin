// Settings (the toolbar popup, and the same page opened as a tab): the on/off shortcut first,
// then the model and detail for new notes, colours, which sites, ChatGPT history.
// Version and update notice, links.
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

// Model and detail for new notes
chrome.storage.local.get(["length", "model"]).then(({ length, model }) => {
  const setModel = seg(
    $("model"),
    [
      { id: "", name: "Auto", hint: "Same as claude.ai" },
      { id: "claude-haiku-5-5", name: "Haiku", hint: "Fastest" },
      { id: "claude-sonnet-5-5", name: "Sonnet", hint: "Balanced" },
      { id: "claude-opus-5-5", name: "Opus", hint: "Deepest" },
    ],
    (v) => chrome.storage.local.set({ model: v })
  );
  setModel(model || "");
  const setLen = seg(
    $("length"),
    ["Brief", "Normal", "Deep"].map((name, id) => ({ id, name })),
    (v) => chrome.storage.local.set({ length: v })
  );
  setLen(Number.isInteger(length) ? length : 1);
  // keep in step when quick settings on a page changes them
  chrome.storage.onChanged &&
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.model) setModel(ch.model.newValue || "");
      if (ch.length && Number.isInteger(ch.length.newValue)) setLen(ch.length.newValue);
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

chrome.runtime.sendMessage({ type: "margin-status" }).then((s) => {
  if (!s) return;
  $("ver").textContent = `v${s.version}`;
  const body = `Margin v${s.version}\nBrowser: ${navigator.userAgent}\n\nWhat happened:\n`;
  $("issue").href = `https://github.com/fakitson/margin/issues/new?body=${encodeURIComponent(body)}`;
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

// ---------- Mode: Simple (short, plain answers, nothing extra) or Study (red → green) ----------
const MODE_HINTS = {
  simple: "Short, plain answers. No colours, no extras, no scrolling.",
  study: "Notes you colour from red to green, a detail slider, and Export.",
};
chrome.storage.local.get("mode").then(({ mode }) => {
  const cur = mode === "simple" ? "simple" : "study";
  const show = (v) => {
    document.body.classList.toggle("simple", v === "simple");
    $("modeHint").textContent = MODE_HINTS[v];
  };
  const setMode = seg(
    $("mode"),
    [
      { id: "simple", name: "Simple", hint: MODE_HINTS.simple },
      { id: "study", name: "Study", hint: MODE_HINTS.study },
    ],
    (v) => {
      show(v);
      chrome.storage.local.set({ mode: v });
    }
  );
  setMode(cur);
  show(cur);
});

// ---------- Any website ----------
const EVERYWHERE = ["https://*/*", "http://*/*"];
const hasEverywhere = () => chrome.permissions.contains({ origins: EVERYWHERE }).catch(() => false);
// Asks the browser once (it shows its own "read and change data on websites" prompt).
async function turnOnEverywhere() {
  let ok = await hasEverywhere();
  if (!ok) ok = await chrome.permissions.request({ origins: EVERYWHERE }).catch(() => false);
  await chrome.storage.local.set({ everywhere: !!ok });
  return ok;
}
Promise.all([hasEverywhere(), chrome.storage.local.get(["everywhere", "pageEngine"])]).then(([has, { everywhere, pageEngine }]) => {
  $("everywhere").checked = has && everywhere !== false;
  $("everywhere").onchange = async () => {
    if ($("everywhere").checked) $("everywhere").checked = await turnOnEverywhere();
    else chrome.storage.local.set({ everywhere: false });
  };
  $("engine").value = pageEngine || "auto";
  $("engine").onchange = () => chrome.storage.local.set({ pageEngine: $("engine").value });
});
// In the toolbar popup on a website: a switch just for this site.
if (!document.body.classList.contains("page") && chrome.tabs)
  chrome.tabs.query({ active: true, currentWindow: true }).then(async ([tab]) => {
    let host = "";
    try {
      const u = new URL(tab.url);
      if (/^https?:$/.test(u.protocol) && !/(^|\.)(claude\.ai|chatgpt\.com|gemini\.google\.com)$/.test(u.hostname)) host = u.hostname;
    } catch {}
    if (!host) return;
    $("summ").classList.remove("hide");
    $("summ").onclick = () => chrome.runtime.sendMessage({ type: "summarise-tab", tabId: tab.id }).then(() => window.close()).catch(() => {});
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

// ---------- First run: pick a mode, say yes or no to websites, done ----------
if (document.body.classList.contains("welcome")) {
  const step = (n) => document.querySelectorAll(".step").forEach((s) => s.classList.toggle("on", s.id === `step${n}`));
  for (const b of document.querySelectorAll(".choice"))
    b.onclick = () => {
      chrome.storage.local.set({ mode: b.dataset.mode });
      step(2);
    };
  $("allow").onclick = async () => {
    const ok = await turnOnEverywhere();
    if (!ok) $("doneWeb").textContent = "or right-click text on any website → Ask Margin";
    step(3);
  };
  $("skip").onclick = () => {
    chrome.storage.local.set({ everywhere: false });
    $("doneWeb").textContent = "or right-click text on any website → Ask Margin";
    step(3);
  };
  $("showSettings").onclick = (e) => {
    e.preventDefault();
    document.body.classList.add("ready");
    $("first").style.display = "none";
  };
}
