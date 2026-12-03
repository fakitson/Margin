// Margin's background worker. When a site has to be asked "by hand" (always on
// ChatGPT and Gemini; on claude.ai only if its private API fails), it keeps a helper tab
// of that site (one per project) open next to your chat, with your own login, and passes
// questions to it and answers back. A real tab is used (not a hidden frame)
// because these sites only behave normally as top-level pages.

const URLS = {
  chatgpt: "https://chatgpt.com/?temporary-chat=true",
  claude: "https://claude.ai/new?incognito=true",
  gemini: "https://gemini.google.com/app", // no temporary-chat address that we know of: saved in your Gemini activity
};
const NAMES = { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini" };
const siteOf = (sender) => {
  const u = sender.url || sender.origin + "/";
  if (/^https:\/\/([a-z0-9-]+\.)*chatgpt\.com\//.test(u)) return "chatgpt";
  if (/^https:\/\/gemini\.google\.com\//.test(u)) return "gemini";
  return "claude";
};
const siteOfUrl = (url) => siteOf({ url });
// Only well-formed project ids get into a URL.
// (Gemini has no projects Margin asks in.)
const cleanProject = (site, p) => (site !== "gemini" && typeof p === "string" && (site === "chatgpt" ? /^g-p-[a-z0-9-]{1,120}$/i : /^[0-9a-f-]{8,64}$/i).test(p) ? p : null);
// One helper "slot" per site and project, so different projects never share a chat.
const slotKey = (site, project) => (project ? `${site}:${project}` : site);
const slotsOf = (site) => Object.entries(state).filter(([k]) => k === site || k.startsWith(site + ":") || k.startsWith(site + "#")).map(([, st]) => st);
// Several questions at once each get their own helper tab ("lane"), up to MAX_LANES per
// slot, so they're answered side by side instead of waiting in line. Lane 0 is the slot
// itself; extra lanes close after a couple of quiet minutes. All helper tabs sit together
// in one collapsed "Margin" tab group, so they don't clutter your tab bar.
const MAX_LANES = 3;
const laneKey = (slot, i) => (i ? `${slot}#${i}` : slot);
const EXTRA_IDLE_MINUTES = 2;
// Where the helper asks: inside the same project as your chat if there is one;
// otherwise a temporary chat, or (ChatGPT, if you chose so in the popup) a normal saved one.
// Gemini: always a new normal chat.
async function helperUrl(site, project) {
  if (site === "gemini") return URLS.gemini;
  if (site === "chatgpt") {
    if (project) return `https://chatgpt.com/g/${project}/project`;
    const { saveGptHistory } = await chrome.storage.local.get("saveGptHistory").catch(() => ({}));
    return saveGptHistory ? "https://chatgpt.com/" : URLS.chatgpt;
  }
  // Claude: always a fresh chat outside any project. In the newer Claude Projects the
  // project page is the project's own chat with Claude, and Margin must never type there.
  return URLS.claude;
}
const isTemporary = (url) => /temporary-chat=true|incognito=true/.test(url || "");
// per slot: which tab is the helper, which address it opened, and which bubble's chat it currently holds
let state = Object.fromEntries(Object.keys(URLS).map((site) => [site, { workerTabId: null, heldKey: null, url: null }]));
const IDLE_MINUTES = 10;
const ready = new Map(); // tabId -> { promise, resolve, hello }
// One line of questions per helper slot: a slow ChatGPT answer never holds up Gemini or Claude.
const queues = new Map(); // slot -> promise
// Questions being answered right now (reqId -> job), so a closed helper tab ends them at
// once. Also kept in session storage: if the browser shuts this background part down
// mid-answer (it does that to idle extensions), the next one picks the answer up and
// still delivers it to your page.
const active = new Map();
const pending = new Set(); // questions waiting in line
// How long the helper tab may not answer Margin's taps before the question counts as lost
// (the tab reloaded, went to another page, or crashed).
const LOST_MS = 4000;

const loadState = chrome.storage.session
  .get("helpers")
  .then((r) => r.helpers && (state = { ...state, ...r.helpers }))
  .catch(() => {});
const saveState = () => chrome.storage.session.set({ helpers: state }).catch(() => {});
const saveJobs = () => chrome.storage.session.set({ jobs: Object.fromEntries([...active].map(([id, j]) => [id, j.data])) }).catch(() => {});

function readyFor(tabId) {
  let r = ready.get(tabId);
  if (!r) {
    r = { hello: false };
    r.promise = new Promise((res) => (r.resolve = res));
    ready.set(tabId, r);
  }
  return r;
}

async function tabAlive(id) {
  if (id == null) return false;
  try {
    await chrome.tabs.get(id);
    return true;
  } catch {
    return false;
  }
}
// Ask a tab something; null if it doesn't answer within ms.
const askTab = (tabId, msg, ms = 1500) => Promise.race([chrome.tabs.sendMessage(tabId, msg).catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))]);

// A helper page that finished loading but never said hello isn't the site's chat at all
// (a login page on another site, the browser's "no internet" page, a crash).
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== "complete") return;
  const r = ready.get(tabId);
  if (!r || r.hello) return;
  setTimeout(() => ready.get(tabId) === r && !r.hello && r.resolve({ ok: false, away: true }), 4000);
});

// Load a fresh chat in the helper tab (creating the tab if needed). force: always load
// the address (it carries a question).
async function freshChat(st, url, originTab, force) {
  const alive = await tabAlive(st.workerTabId);
  // Already on a fresh, empty chat at that address (loaded ahead, or nothing was sent)? Keep it.
  if (alive && !force && (await askTab(st.workerTabId, { type: "gpt-fresh", url }, 1000))?.fresh) {
    st.heldKey = null;
    st.url = url;
    saveState();
    return;
  }
  ready.delete(st.workerTabId);
  if (alive) {
    readyFor(st.workerTabId);
    await chrome.tabs.update(st.workerTabId, { url });
  } else {
    const tab = await chrome.tabs.create({
      url,
      active: false,
      windowId: originTab.windowId,
      index: originTab.index + 1,
    });
    st.workerTabId = tab.id;
    readyFor(tab.id);
    tuck(tab.id);
  }
  st.heldKey = null;
  st.url = url;
  saveState();
  const r = readyFor(st.workerTabId);
  const ok = await Promise.race([r.promise, new Promise((res) => setTimeout(() => res({ ok: false, timeout: true }), 40000))]);
  const name = NAMES[siteOfUrl(url)];
  if (ok && ok.ok) return;
  if (ok && ok.login) throw new Error(`${name} wants you to log in. Open ${name} in this browser, log in, then try again.`);
  if (ok && ok.away) throw new Error(`${name} didn't open in the helper tab. Check that you're online and logged in to ${name} in this browser, then try again.`);
  throw new Error(ok && ok.timeout ? `${name} took too long to open in the helper tab.` : `${name} didn't load in the helper tab. Are you logged in?`);
}

// A question has to fit in a link for ?q=: keep the answer it's about (marked in the
// conversation) and drop the rest of the conversation.
function fitForUrl(prompt, limit = 7000) {
  let p = String(prompt || "");
  const fits = (x) => encodeURIComponent(x).length <= limit;
  const m = p.match(/<conversation>\n([\s\S]*?)\n<\/conversation>/);
  if (m && !fits(p)) {
    const marked = m[1].split(/\n(?=## )/).find((x) => x.includes("← THE ANSWER")) || m[1].slice(-4000);
    let keep = marked.length;
    const make = (n) => p.replace(m[1], `[… earlier messages left out …]\n\n${marked.slice(0, n)}${n < marked.length ? " […]" : ""}`);
    while (keep > 200 && !fits(make(keep))) keep = Math.floor(keep * 0.7);
    p = make(keep);
  }
  while (!fits(p) && p.length > 200) p = p.slice(0, Math.floor(p.length * 0.85));
  return p;
}

function relay(tabId, msg) {
  chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}

// Which helper tab a question goes to: the one holding this note's chat (a follow-up),
// else a free one (one already loaded and waiting first), else a new one, else the
// least busy. Async-free, so two questions at once never pick the same free lane.
const laneLoad = new Map(); // lane -> questions waiting or being answered there
function chooseLane(slot, key) {
  const lanes = [...Array(MAX_LANES).keys()].map((i) => laneKey(slot, i));
  const held = lanes.find((lk) => state[lk] && state[lk].heldKey === key && state[lk].workerTabId != null);
  if (held) return held;
  const free = lanes.filter((lk) => !laneLoad.get(lk));
  const rank = (lk) => (state[lk] && state[lk].workerTabId != null ? (state[lk].warm ? 0 : 1) : 2);
  if (free.length) return free.sort((a, b) => rank(a) - rank(b))[0];
  return lanes.sort((a, b) => (laneLoad.get(a) || 0) - (laneLoad.get(b) || 0))[0];
}
// Keep the helper tabs together in one small, collapsed "Margin" group (Chrome, Edge).
async function tuck(tabId) {
  if (!chrome.tabs.group || !chrome.tabGroups) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    const mates = [];
    for (const st of Object.values(state)) {
      if (st.workerTabId == null || st.workerTabId === tabId) continue;
      const t = await chrome.tabs.get(st.workerTabId).catch(() => null);
      if (t && t.windowId === tab.windowId && t.groupId !== -1 && t.groupId != null) mates.push(t.groupId);
    }
    const groupId = await chrome.tabs.group(mates.length ? { tabIds: tabId, groupId: mates[0] } : { tabIds: tabId });
    await chrome.tabGroups.update(groupId, { title: "Margin", color: "orange", collapsed: true });
  } catch {
    /* no groups here (or the tab went away): it just stays a normal tab */
  }
}

async function ask(msg, originTab, site, lane) {
  await loadState;
  chrome.alarms.create("helper-idle", { delayInMinutes: IDLE_MINUTES }); // pushed back on every question
  const project = cleanProject(site, msg.project);
  const slot = lane || slotKey(site, project);
  const st = (state[slot] = state[slot] || { workerTabId: null, heldKey: null, url: null });
  const url = await helperUrl(site, project);
  const reuse = st.heldKey === msg.key && st.url === url && (await tabAlive(st.workerTabId));
  // A fresh chat loaded ahead of time (while you typed your question) saves a whole page load.
  const warmed = !reuse && st.warm && st.heldKey == null && st.url === url && (await tabAlive(st.workerTabId));
  st.warm = false;
  if (!reuse && !warmed) await freshChat(st, url, originTab);
  st.heldKey = msg.key;
  saveState();
  await runJob({
    reqId: msg.reqId,
    slot,
    site,
    url,
    key: msg.key,
    prompt: reuse ? msg.prompt : msg.fullPrompt,
    fullPrompt: msg.fullPrompt || msg.prompt,
    workerTabId: st.workerTabId,
    origin: { id: originTab.id, windowId: originTab.windowId, index: originTab.index },
    gotText: false,
    retried: false,
  });
}

// One question in a helper tab: pass it in, pass the answer back to the page that asked,
// and keep an eye on the tab. A hiccup before any text arrived ("Something went wrong",
// the tab reloaded) gets one more try in a fresh chat; anything else ends with a clear error.
// pickedUp: picked up after this background part was restarted mid-answer.
function runJob(d, pickedUp) {
  const st = (state[d.slot] = state[d.slot] || { workerTabId: null, heldKey: null, url: null });
  const name = NAMES[d.site];
  return new Promise((resolve) => {
    let ended = false;
    let lastHeard = Date.now();
    let reloading = false;
    const stopBeat = pickedUp ? heartbeat(d.origin.id, d.reqId) : () => {};
    const finish = (error) => {
      if (ended) return;
      ended = true;
      clearInterval(tick);
      clearTimeout(limit);
      stopBeat();
      active.delete(d.reqId);
      saveJobs();
      if (d.slot.includes("#")) chrome.alarms.create("helper-extra", { delayInMinutes: EXTRA_IDLE_MINUTES });
      chrome.tabs.get(d.workerTabId).then((t) => t.active && release(d.workerTabId)).catch(() => {});
      if (error) {
        if (st.workerTabId === d.workerTabId) st.heldKey = null;
        saveState();
        relay(d.origin.id, { type: "gpt-progress", reqId: d.reqId, error });
      }
      resolve();
    };
    // the same question again, from the start, in a fresh chat (or as a ?q= link)
    const restart = async (url, why, force) => {
      reloading = true;
      try {
        await freshChat(st, url, d.origin, force);
        if (ended) return;
        st.url = d.url;
        st.heldKey = d.key;
        d.workerTabId = st.workerTabId;
        saveState();
        saveJobs();
        return true;
      } catch (e) {
        finish(`${why} (${e.message})`);
      } finally {
        reloading = false;
        lastHeard = Date.now();
      }
    };
    const retry = async (why) => {
      d.retried = true;
      saveJobs();
      if (await restart(d.url, why)) relay(d.workerTabId, { type: "gpt-do-ask", reqId: d.reqId, prompt: d.fullPrompt, wantUrl: !isTemporary(d.url) });
    };
    const job = {
      data: d,
      finish,
      onProgress(m) {
        lastHeard = Date.now();
        if (m.needUrl) {
          // ChatGPT's chat box wouldn't send: open the question as a link instead, which ChatGPT sends by itself.
          const sep = d.url.includes("?") ? "&" : "?";
          const q = fitForUrl(d.fullPrompt);
          restart(`${d.url}${sep}q=${encodeURIComponent(q)}`, `ChatGPT got stuck sending your question (${m.details})`, true).then(
            (ok) => ok && relay(d.workerTabId, { type: "gpt-do-wait", reqId: d.reqId, prompt: q, wantUrl: !isTemporary(d.url) })
          );
          return;
        }
        if (m.error) {
          if (m.transient && !d.gotText && !d.retried) return void retry(m.error);
          return finish(m.error);
        }
        if (m.sent && !d.sent) {
          d.sent = true;
          saveJobs();
        }
        if (m.text != null && !m.done && !d.gotText) {
          d.gotText = true;
          saveJobs();
        }
        relay(d.origin.id, m.done && isTemporary(d.url) ? { ...m, chatUrl: null } : m);
        if (m.done) finish();
      },
    };
    // Tap the helper tab a few times a second: it wakes it up (background tabs run their
    // timers slowly), and if it no longer has the question, it reloaded or crashed.
    const began = Date.now();
    const tick = setInterval(async () => {
      if (reloading) return void (lastHeard = Date.now());
      const r = await askTab(d.workerTabId, { type: "gpt-tick", reqId: d.reqId }, 1000);
      if (ended || reloading) return;
      if (r && r.has) lastHeard = Date.now();
      // (the tab now shows a chat of its own: the question went out before it could say so)
      // A full page load after the question went out is fine when it landed on the new chat's
      // own page (ChatGPT does this): the answer is being written there.
      const onChat = r && !r.has && Date.now() - began > 1500 && /\/(c|chat|app)\/[0-9a-z-]{8,}/i.test(((await chrome.tabs.get(d.workerTabId).catch(() => null)) || {}).url || "");
      if (ended || reloading || (r && r.has)) return;
      if (onChat && (d.resumes || 0) < 3) {
        // pick the answer up there
        d.resumes = (d.resumes || 0) + 1;
        lastHeard = Date.now();
        saveJobs();
        relay(d.workerTabId, { type: "gpt-do-wait", reqId: d.reqId, prompt: d.prompt, wantUrl: !isTemporary(d.url), resumed: true });
      } else if (Date.now() - lastHeard > (d.sent && !r ? LOST_MS * 3 : LOST_MS)) {
        if (!d.gotText && !d.retried) retry(`${name} lost your question`);
        else finish(`The ${name} tab stopped answering before the answer was done (it reloaded or crashed). Try again.`);
      }
    }, 250);
    const limit = setTimeout(() => finish(`${name} took too long.`), 300000);
    active.set(d.reqId, job);
    saveJobs();
    if (!pickedUp) relay(d.workerTabId, { type: "gpt-do-ask", reqId: d.reqId, prompt: d.prompt, wantUrl: !isTemporary(d.url) });
  });
}

// After a restart of this background part: pick up the answers that were on their way.
const adopted = new Map(); // slot -> answer picked up (new questions there wait for it)
const loadJobs = loadState.then(async () => {
  const { jobs } = await chrome.storage.session.get("jobs").catch(() => ({}));
  for (const d of Object.values(jobs || {})) {
    if (active.has(d.reqId)) continue;
    if (!(await tabAlive(d.workerTabId))) {
      relay(d.origin.id, { type: "gpt-progress", reqId: d.reqId, error: `The helper tab was closed before the answer came. Try again.` });
      continue;
    }
    const p = runJob(d, true);
    adopted.set(d.slot, p);
    if (!queues.has(d.slot)) {
      queues.set(d.slot, p);
      p.then(() => queues.get(d.slot) === p && queues.delete(d.slot));
    }
  }
  saveJobs();
});

// You opened a question box (or, soft, pointed at a line): load a fresh chat in the helper
// tab now, so it's ready when you press Enter (a chat page takes a few seconds to load;
// typing a question takes longer). Only when that helper is idle, so it never disturbs an
// answer that's arriving; a soft warm-up also leaves a note's chat alone, for its follow-ups.
async function warm(msg, originTab, site) {
  await loadJobs;
  const project = cleanProject(site, msg.project);
  const slot = chooseLane(slotKey(site, project), undefined);
  if (queues.has(slot) || laneLoad.get(slot)) return;
  if (slot.includes("#") && !(await tabAlive((state[slot] || {}).workerTabId))) return; // never opens an extra tab just to get ready
  const st = (state[slot] = state[slot] || { workerTabId: null, heldKey: null, url: null });
  const url = await helperUrl(site, project);
  const alive = await tabAlive(st.workerTabId);
  if (st.warm && st.url === url && alive) return; // already waiting for you
  if (msg.soft && st.heldKey != null && alive) return;
  const job = freshChat(st, url, originTab)
    .then(() => {
      st.warm = true;
      saveState();
      chrome.alarms.create("helper-idle", { delayInMinutes: IDLE_MINUTES });
    })
    .catch(() => {});
  queues.set(slot, job);
  job.then(() => queues.get(slot) === job && queues.delete(slot));
}

// You switched to the helper tab yourself (to read a side chat, or you kept using it):
// from now on it's your tab. Margin stops asking there (the next question opens a new
// helper) and turns on in it like in any other tab.
async function release(tabId) {
  await loadState;
  for (const st of Object.values(state)) {
    if (st.workerTabId !== tabId) continue;
    if ([...active.values()].some((a) => a.data.workerTabId === tabId)) return; // answering: let it finish first
    st.workerTabId = null;
    st.heldKey = null;
    st.warm = false;
    saveState();
    ready.delete(tabId);
    chrome.tabs.sendMessage(tabId, { type: "margin-released" }).catch(() => {});
  }
}
chrome.tabs.onActivated.addListener(({ tabId }) => release(tabId));

// While a question waits or is answered, tell the page every few seconds that Margin is
// still on it. The page gives up only when these stop (the background part was shut down),
// instead of waiting minutes. Calling an extension API also keeps this worker awake.
function heartbeat(originTabId, reqId) {
  const t = setInterval(() => relay(originTabId, { type: "gpt-progress", reqId, alive: true }), 5000);
  return () => clearInterval(t);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.type) return;
  if (msg.type === "gpt-role") {
    loadState.then(() => {
      const worker = !!sender.tab && Object.values(state).some((st) => st.workerTabId === sender.tab.id);
      if (worker) readyFor(sender.tab.id).hello = true; // the site's page loaded in the helper tab
      reply({ worker });
    });
    return true;
  }
  if (msg.type === "gpt-ready" && sender.tab) {
    readyFor(sender.tab.id).resolve({ ok: msg.ok, login: !!msg.login });
    return;
  }
  if (msg.type === "gpt-progress" && sender.tab) {
    // from a helper tab: hand it to its question (picked up again after a restart, if need be)
    loadJobs.then(() => {
      const job = active.get(msg.reqId);
      if (job && job.data.workerTabId === sender.tab.id) job.onProgress(msg);
    });
    return;
  }
  if (msg.type === "gpt-status") {
    // the page hasn't heard from us in a while: do we still have its question?
    loadJobs.then(() => reply({ known: active.has(msg.reqId) || pending.has(msg.reqId) }));
    return true;
  }
  if (msg.type === "gpt-ask" && sender.tab) {
    const origin = sender.tab;
    const site = siteOf(sender);
    if (active.has(msg.reqId) || pending.has(msg.reqId)) return void reply({ queued: true }); // sent again, but we have it
    const stopBeat = heartbeat(origin.id, msg.reqId);
    pending.add(msg.reqId);
    const slot = chooseLane(slotKey(site, cleanProject(site, msg.project)), msg.key);
    laneLoad.set(slot, (laneLoad.get(slot) || 0) + 1);
    const prev = queues.get(slot);
    const next = loadJobs
      .then(() => prev || adopted.get(slot)) // (or an answer picked up after a restart)
      .then(() => (pending.delete(msg.reqId), ask(msg, origin, site, slot)))
      .catch((e) => relay(origin.id, { type: "gpt-progress", reqId: msg.reqId, error: e.message || String(e) }))
      .finally(() => {
        pending.delete(msg.reqId);
        laneLoad.set(slot, Math.max(0, (laneLoad.get(slot) || 1) - 1));
        stopBeat();
      });
    queues.set(slot, next);
    next.then(() => queues.get(slot) === next && queues.delete(slot));
    reply({ queued: true });
    return;
  }
  if (msg.type === "gpt-warm" && sender.tab) {
    warm(msg, sender.tab, siteOf(sender));
    return;
  }
  if (msg.type === "gpt-show") {
    loadState.then(async () => {
      // this page's project's helper tab first, else any helper tab of the site
      const site = siteOf(sender);
      const mine = state[slotKey(site, cleanProject(site, msg.project))];
      for (const st of [mine, ...slotsOf(site)]) {
        if (st && (await tabAlive(st.workerTabId))) {
          await chrome.tabs.update(st.workerTabId, { active: true });
          return reply({ shown: true });
        }
      }
      reply({ shown: false });
    });
    return true;
  }
  if (msg.type === "gpt-forget") {
    for (const st of slotsOf(siteOf(sender))) {
      if (st.heldKey === msg.key) {
        st.heldKey = null;
        saveState();
      }
    }
  }
});

chrome.tabs.onRemoved.addListener((id) => {
  for (const a of [...active.values()]) {
    if (a.data.workerTabId === id) a.finish(`The helper tab was closed before the answer came. Try again.`);
    else if (a.data.origin.id === id) a.finish(); // the page that asked is gone: nobody to answer
  }
  for (const st of Object.values(state)) {
    if (st.workerTabId === id) {
      st.workerTabId = null;
      st.heldKey = null;
      saveState();
    }
  }
  ready.delete(id);
});

// Close the helper tabs after a while without questions, so they don't pile up.
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "helper-idle" && a.name !== "helper-extra") return;
  await loadState;
  for (const [k, st] of Object.entries(state)) {
    // the extra tabs go as soon as they're quiet; the first one waits the full idle time
    if (a.name === "helper-extra" && (!k.includes("#") || laneLoad.get(k) || queues.has(k))) continue;
    if (st.workerTabId != null && (await tabAlive(st.workerTabId))) {
      try {
        const tab = await chrome.tabs.get(st.workerTabId);
        if (!tab.active) await chrome.tabs.remove(st.workerTabId); // never close it while you're looking at it
      } catch {}
    }
  }
});

// ---------- update check ----------
// Margin is installed from a zip, so the browser can't update it. Once in a
// while it asks GitHub for the newest release and tells you if there is one.
const RELEASES = "https://api.github.com/repos/fakitson/margin/releases/latest";
const newer = (a, b) => {
  const pa = String(a).replace(/^v/, "").split(".").map(Number);
  const pb = String(b).replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
async function status(force) {
  const version = chrome.runtime.getManifest().version;
  let { upd } = await chrome.storage.local.get("upd").catch(() => ({}));
  if (force || !upd || Date.now() - upd.checkedAt > 12 * 3600 * 1000) {
    try {
      const r = await fetch(RELEASES, { headers: { accept: "application/vnd.github+json" } });
      if (r.ok) {
        const j = await r.json();
        upd = { latest: j.tag_name, url: j.html_url, checkedAt: Date.now() };
        chrome.storage.local.set({ upd });
      }
    } catch {
      /* offline or rate-limited: try again later */
    }
  }
  const latest = upd && upd.latest;
  return { version, latest, updateUrl: upd && upd.url, updateAvailable: !!latest && newer(latest, version) };
}
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === "margin-settings") {
    chrome.runtime.openOptionsPage();
    return;
  }
  if (msg && msg.type === "margin-status") {
    status(msg.force).then(reply);
    return true;
  }
});

// First install: open a one-screen welcome (the settings page with a short "how to start").
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("src/popup.html#welcome") }).catch(() => {});
});
