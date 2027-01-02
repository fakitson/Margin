// Keeps your notes safe: sync across computers and the backup folder (src/vault.js).
if (typeof importScripts === "function") importScripts("md.js", "folders.js", "sort.js", "study.js", "session-notes.js", "vault.js", "usage.js", "sessions.js");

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
// How long the helper tab may answer Margin's taps without having the question before it
// counts as lost (the tab reloaded or went to another page); how long there may be nobody
// there to answer (the page is loading, or crashed); and how long it may stay silent (busy, on
// a computer with a lot to do, or put to sleep by the browser). Silent for ASLEEP_MS: Margin
// opens the tab group, which wakes a tab that sleeps.
const LOST_MS = 4000;
const GONE_MS = 20000;
const BUSY_MS = 45000;
const ASLEEP_MS = 8000;
// You closed the helper tab (or its window) while it was asking. Try again opens a new one.
const CLOSED = (name) => `Margin's ${name} tab was closed. Try again.`;

const loadState = chrome.storage.session
  .get("helpers")
  .then((r) => r.helpers && (state = { ...state, ...r.helpers }))
  .catch(() => {});
const saveState = () => chrome.storage.session.set({ helpers: state }).catch(() => {});
// (a picture being asked about isn't kept: too big for this storage, and only needed to send)
// (a picture is too big to keep: a job picked up after a restart has lost it, and knows which
// line of its question to swap so the AI isn't told to look at a picture that isn't there)
const saveJobs = () =>
  chrome.storage.session
    .set({ jobs: Object.fromEntries([...active].map(([id, j]) => [id, j.data.image ? { ...j.data, image: null, picSwap: Array.isArray(j.data.image.swap) ? j.data.image.swap : null } : j.data])) })
    .catch(() => {});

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
// the address (it carries a question). soon: a new tab that's ready once this says so (tab id →
// promise of yes), also before its chat box is there.
async function freshChat(st, url, originTab, force, soon) {
  const alive = await tabAlive(st.workerTabId);
  // Already on a fresh, empty chat at that address (loaded ahead, or nothing was sent)? Keep it.
  if (alive && !force && (await askTab(st.workerTabId, { type: "gpt-fresh", url }, 1000))?.fresh) {
    st.heldKey = null;
    st.url = url;
    saveState();
    return;
  }
  ready.delete(st.workerTabId);
  let r = null;
  let stuck = null; // a tab that can't be used any more
  let up = null; // (soon)
  if (alive) {
    r = readyFor(st.workerTabId);
    const load = () => chrome.tabs.update(st.workerTabId, { url }).catch(() => null);
    let went = await load();
    // (the browser can refuse for a moment, while you drag a tab, say)
    for (let i = 0; !went && i < 5 && (await tabAlive(st.workerTabId)); i++) {
      await new Promise((res) => setTimeout(res, 200));
      went = await load();
    }
    if (!went) ready.delete(st.workerTabId), (r = null), (stuck = st.workerTabId); // (closed just now, or stuck: a new tab below)
  }
  if (!r) {
    const tab = await chrome.tabs.create({
      url,
      active: false,
      windowId: originTab.windowId,
      index: originTab.index + 1,
    }).catch(() => chrome.tabs.create({ url, active: false })); // (the window you asked from was closed)
    st.workerTabId = tab.id;
    r = readyFor(tab.id);
    if (soon) up = soon(tab.id).then((yes) => (yes && yes.ok ? { ok: true } : new Promise(() => {})));
    tuck(tab.id).then(() => stuck != null && putDown(stuck));
  }
  // Never let the browser unload a helper tab to save memory while Margin may ask in it.
  chrome.tabs.update(st.workerTabId, { autoDiscardable: false }).catch(() => {});
  st.heldKey = null;
  st.url = url;
  saveState();
  const ok = await Promise.race([r.promise, ...(up ? [up] : []), new Promise((res) => setTimeout(() => res({ ok: false, timeout: true }), 40000))]);
  const name = NAMES[siteOfUrl(url)];
  if (ok && ok.ok) return;
  if (ok && ok.closed) throw new Error(CLOSED(name));
  // (one short line each, the same words as in helper.js)
  if (ok && ok.login) throw new Error(`${name} wants you to log in. Log in there, then try again.`);
  if (ok && ok.limit) throw new Error(`${name} says you've hit a limit: "${String(ok.limit).slice(0, 110)}"`);
  if (ok && ok.nobox) throw new Error(`Margin couldn't find the chat box on ${name}. Open ${name} to see, then try again.`);
  if (ok && ok.timeout) throw new Error(`${name} took too long to open. Try again.`);
  if (ok && ok.away) {
    const at = await chrome.tabs.get(st.workerTabId).then((t) => siteOfUrl(t.url || t.pendingUrl || ""), () => null);
    // (unopened: still at the site's own address, so it didn't load. Elsewhere, it's a login page.)
    throw Object.assign(new Error(`${name} didn't open. Check that you're online and logged in, then try again.`), { unopened: at === siteOfUrl(url) });
  }
  throw new Error(`${name} didn't open. Check that you're online and logged in, then try again.`);
}

// A tab of Margin's that it can't use any more: closed, unless you're looking at it.
async function putDown(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab && !tab.active) await chrome.tabs.remove(tabId).catch(() => {});
}

// Answers Margin asks for itself (session notes, see askForMe) are read here, not passed to a tab.
const captures = new Map(); // reqId -> (progress) => void
function relay(tabId, msg) {
  const cap = msg && msg.type === "gpt-progress" && captures.get(msg.reqId);
  if (cap) return void cap(msg);
  if (msg && msg.type === "gpt-progress") {
    tabId = backIn.get(msg.reqId) || tabId;
    if (msg.done) lately.set(msg.reqId, msg), keepLately();
    if (msg.done || msg.error) setTimeout(() => (lately.delete(msg.reqId), backIn.delete(msg.reqId), keepLately()), 10 * 60e3);
  }
  chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}
// You reloaded a page while its answer was being written, or closed it and came back: it asks
// for the answer again, under the same name (reqId). That isn't asked twice: one on its way goes
// on, to the tab the page is in now, and one that's finished meanwhile is there.
const lately = new Map(); // reqId -> its finished answer
// (the browser stops this background part after half a minute with nothing to do: they're kept, the last 30)
const keepLately = () => loadLately.then(() => chrome.storage.session.set({ lately: [...lately].slice(-30) })).catch(() => {});
const loadLately = chrome.storage.session
  .get("lately")
  .then((r) => (r.lately || []).forEach(([id, m]) => lately.has(id) || lately.set(id, m)))
  .catch(() => {});
const backIn = new Map(); // reqId -> the tab its page came back in
// A note you delete is read to its end (you may Undo), but its question isn't asked a second time.
const want = (which, yes) => [...active.values()].forEach(({ data }) => which(data) && (data.unwanted = !yes));
const onItsWay = new Set(); // questions from websites being answered
const strays = new Map(); // reqId -> when Claude's tab last spoke of a question from before this part was stopped
const knows = (id) => active.has(id) || pending.has(id) || onItsWay.has(id) || Date.now() - (strays.get(id) || 0) < 15000;
function haveIt(msg, tabId) {
  const done = lately.get(msg.reqId);
  if (!done && !knows(msg.reqId)) return false;
  backIn.set(msg.reqId, tabId);
  if (done) relay(tabId, done);
  return true;
}

// Which helper tab a question goes to: the one holding this note's chat (a follow-up),
// else a free one (one already loaded and waiting first), else a new one, else the
// least busy. Async-free, so two questions at once never pick the same free lane.
const laneLoad = new Map(); // lane -> questions waiting or being answered there
const asking = new Set(); // lanes with a question in their tab right now (the tab loads for it, or answers)
function chooseLane(slot, key) {
  const lanes = [...Array(MAX_LANES).keys()].map((i) => laneKey(slot, i));
  const held = lanes.find((lk) => state[lk] && state[lk].heldKey === key && state[lk].workerTabId != null);
  if (held) return held;
  const free = lanes.filter((lk) => !laneLoad.get(lk));
  const rank = (lk) => (state[lk] && state[lk].workerTabId != null ? (state[lk].warm ? 0 : 1) : 2);
  if (free.length) return free.sort((a, b) => rank(a) - rank(b))[0];
  return lanes.sort((a, b) => (laneLoad.get(a) || 0) - (laneLoad.get(b) || 0))[0];
}
// Keep the helper tabs together in one small, folded "Margin" group (Chrome, Edge).
// Chrome freezes the tabs of a folded group (nothing runs: ChatGPT stopped part way through
// starting up or answering), so each helper tab holds a lock that keeps it awake (helper.js)
// and the group stays folded, even while it answers. A tab found frozen anyway opens the
// group until its answer is done.
const awake = new Set(); // helper tabs found frozen while answering
let foldTimer = 0;
function wakeGroups(open) {
  if (!chrome.tabGroups) return;
  clearTimeout(foldTimer);
  const apply = async () => {
    const seen = new Set();
    for (const st of Object.values(state)) {
      const t = st.workerTabId != null && (await chrome.tabs.get(st.workerTabId).catch(() => null));
      if (!t || t.groupId == null || t.groupId < 0 || seen.has(t.groupId)) continue;
      seen.add(t.groupId);
      await chrome.tabGroups.update(t.groupId, { collapsed: !awake.size }).catch(() => {});
    }
  };
  if (open) apply();
  else foldTimer = setTimeout(apply, 1500);
}
// One at a time: two questions at the same moment (both cut short by a restart, say) each open a
// tab, and as neither saw the other's group yet, there were two "Margin" groups in your tab bar.
let tucking = Promise.resolve();
const tuck = (tabId) => (tucking = tucking.then(() => putAway(tabId)));
async function putAway(tabId) {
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
    await chrome.tabGroups.update(groupId, { title: "Margin", color: "orange", collapsed: !awake.size });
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
  const failed = st.warmError;
  st.warmError = null;
  if (!reuse && !warmed && failed && failed.url === url && Date.now() - failed.at < 15000) throw new Error(failed.message);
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
    ...(msg.image ? { image: msg.image } : {}), // a picture to paste in with the question
  });
}

// One question in a helper tab: pass it in, pass the answer back to the page that asked,
// and keep an eye on the tab. A hiccup before any text arrived ("Something went wrong"), or a
// tab that's lost (it reloaded, crashed), also part way through an answer, gets one more try in a
// fresh chat; anything else ends with a clear error.
// pickedUp: picked up after this background part was restarted mid-answer.
function runJob(d, pickedUp) {
  const st = (state[d.slot] = state[d.slot] || { workerTabId: null, heldKey: null, url: null });
  const name = NAMES[d.site];
  return new Promise((resolve) => {
    let ended = false;
    let lastHeard = Date.now();
    let reloading = false;
    const stopBeat = pickedUp ? heartbeat(d.origin.id, d.reqId) : () => {};
    const finish = (error, tooLong) => {
      if (ended) return;
      ended = true;
      if (awake.delete(d.workerTabId)) wakeGroups(false);
      clearInterval(tick);
      clearTimeout(limit);
      stopBeat();
      active.delete(d.reqId);
      saveJobs();
      if (d.slot.includes("#")) chrome.alarms.create("helper-extra", { delayInMinutes: EXTRA_IDLE_MINUTES });
      if (error) {
        if (st.workerTabId === d.workerTabId) st.heldKey = null;
        saveState();
        relay(d.origin.id, { type: "gpt-progress", reqId: d.reqId, error, tooLong });
      }
      resolve();
    };
    // the same question again, from the start, in a fresh chat (or as a ?q= link)
    const restart = async (url, force) => {
      reloading = true;
      try {
        await backOnline(d.site); // (a short drop is waited out)
        if (ended) return;
        await freshChat(st, url, d.origin, force);
        if (ended) return;
        st.url = d.url;
        st.heldKey = d.key;
        d.workerTabId = st.workerTabId;
        saveState();
        saveJobs();
        return true;
      } catch (e) {
        finish(e.message);
      } finally {
        reloading = false;
        lastHeard = Date.now();
      }
    };
    // the picture didn't come through a restart: the question says so, and so does the note
    const pictureLost = () => {
      const pic = !d.image && Array.isArray(d.picSwap) ? d.picSwap : null;
      if (!pic) return;
      d.fullPrompt = d.fullPrompt.split(pic[0]).join(pic[1]);
      d.picSwap = null;
      relay(d.origin.id, { type: "gpt-progress", reqId: d.reqId, noPicture: true });
    };
    let shown = d.half || ""; // what the note has of the answer
    // (once; and not for a note you deleted)
    const mayRetry = () => !d.retried && !d.unwanted;
    const onSite = (t) => (t.url || "").startsWith(new URL(d.url).origin);
    const retry = async (yours) => {
      d.retried = true;
      d.half = shown; // (that stays, until the new answer is past it)
      // You're looking at Margin's tab, or it shows another page: it's yours now, the question
      // goes to a new one.
      d.home = d.last = null;
      const t = st.workerTabId === d.workerTabId && (await chrome.tabs.get(d.workerTabId).catch(() => null));
      if (t && (yours || (t.active && d.gotText) || (t.status === "complete" && !onSite(t)))) {
        st.workerTabId = null;
        ready.delete(t.id);
        chrome.tabs.sendMessage(t.id, { type: "margin-released" }).catch(() => {});
      }
      pictureLost();
      saveJobs();
      if (await restart(d.url)) relay(d.workerTabId, { type: "gpt-do-ask", reqId: d.reqId, prompt: d.fullPrompt, wantUrl: !isTemporary(d.url), image: d.image || null });
    };
    const job = {
      data: d,
      finish,
      onProgress(m) {
        lastHeard = Date.now();
        if (m.home) return void (Object.assign(d, { home: m.home, last: m.last || d.last }), saveJobs()); // (the chat your question is in, and the question before it)
        if (m.elsewhere || m.lost) return void (mayRetry() ? retry(!!m.elsewhere) : finish(`${name} stopped answering. Try again.`)); // (you opened another chat in Margin's tab, or the site didn't keep your question)
        if (m.error) {
          if (m.transient && !d.gotText && mayRetry()) return void retry();
          if (m.transient) return void answers(d.site).then((there) => (there ? finish(m.error, m.tooLong) : finish(NO_NET)));
          return finish(m.error, m.tooLong);
        }
        if (m.sent && !d.sent) {
          d.sent = true;
          saveJobs();
        }
        if (m.text != null && !m.done && !d.gotText) {
          d.gotText = true;
          saveJobs();
        }
        // (it broke off: what there is of it stays in the note meanwhile)
        if (m.done && m.cutOff && m.transient && mayRetry()) {
          if (m.text) relay(d.origin.id, { type: "gpt-progress", reqId: d.reqId, text: (shown = m.text) });
          d.gotText = true;
          return void retry();
        }
        if (m.text != null) {
          if (m.text.length < (d.half || "").length) {
            if (!m.done) return;
            if (m.cutOff) m = { ...m, text: d.half }; // (broken off again, sooner)
          }
          shown = m.text;
        }
        if (m.done && d.site === "chatgpt" && /\/g\/g-p-/.test(d.url)) {
          // (the Project is gone: ChatGPT went to a chat outside it)
          const last = m;
          chrome.tabs.get(d.workerTabId).then((t) => t.url, () => "").then((url) => {
            const out = url.startsWith("https://chatgpt.com/") && !url.includes(courseKey({ id: d.url.match(/g-p-[^/]+/)[0] }).split(":")[1]);
            relay(d.origin.id, out ? { ...last, outside: true } : last);
            finish();
          });
          return;
        }
        relay(d.origin.id, m.done && isTemporary(d.url) ? { ...m, chatUrl: null } : m);
        if (m.done) finish();
      },
    };
    // Tap the helper tab a few times a second: it wakes it up (background tabs run their
    // timers slowly), and if it no longer has the question, it reloaded or crashed.
    const began = Date.now();
    let tapping = false; // (one tap at a time: a busy tab gets to it when it can)
    const tick = setInterval(async () => {
      if (reloading) return void (lastHeard = Date.now());
      if (tapping) return;
      tapping = true;
      const tabId = d.workerTabId;
      // its answer; null: nobody there; undefined: no answer yet (one that comes late still counts)
      const tap = chrome.tabs.sendMessage(tabId, { type: "gpt-tick", reqId: d.reqId }).then(
        (a) => {
          if (a && a.has && tabId === d.workerTabId) lastHeard = Date.now();
          return a || null;
        },
        () => null
      );
      const r = await Promise.race([tap, new Promise((res) => setTimeout(res, 1000))]);
      tapping = false;
      if (ended || reloading || (r && r.has)) return;
      const t = await chrome.tabs.get(tabId).catch(() => null);
      if (ended || reloading) return;
      const quiet = Date.now() - lastHeard;
      // Asleep after all (the browser rests some background tabs; a helper tab holds a lock
      // against that, see helper.js): open the "Margin" group, which wakes it, until it's done.
      // (Some browsers rest a tab without saying so: then its silence tells.)
      if (t && (t.frozen || (r === undefined && quiet > ASLEEP_MS)) && !awake.has(tabId)) {
        awake.add(tabId);
        wakeGroups(true);
      }
      // (the tab now shows a chat of its own: the question went out before it could say so)
      // A full page load after the question went out is fine when it landed on the new chat's
      // own page (ChatGPT does this): the answer is being written there.
      const onChat = r && t && onSite(t) && Date.now() - began > 1500 && /\/(c|chat|app)\/[0-9a-z-]{8,}/i.test((t && t.url) || "");
      if (onChat && (d.resumes || 0) < 3) {
        // pick the answer up there
        d.resumes = (d.resumes || 0) + 1;
        lastHeard = Date.now();
        saveJobs();
        relay(tabId, { type: "gpt-do-wait", reqId: d.reqId, prompt: d.prompt, wantUrl: !isTemporary(d.url), resumed: true, home: d.home, last: d.last, seen: !!t.active });
      } else if (quiet > (r || (t && (t.discarded || t.status === "unloaded")) ? LOST_MS : r === null ? GONE_MS : BUSY_MS)) {
        // It answers but doesn't have the question (it reloaded or went to another page), or the
        // browser unloaded it, or it crashed: lost after a few seconds. Nobody there: longer (a page can take a
        // while to load). Silent: longer still (a busy page used to be reloaded, losing a question
        // that was going out).
        // (put to sleep, too busy, reloaded or crashed: what you can do is the same)
        if (mayRetry()) retry();
        else finish(`${name} stopped answering. Try again.`);
      }
    }, 250);
    // the helper tab sees whether the site still works on it, and gives up after 30 minutes; this
    // is the backstop
    const limit = setTimeout(() => finish(`${name} took too long. Try again.`), 35 * 60000);
    active.set(d.reqId, job);
    saveJobs();
    if (!pickedUp) relay(d.workerTabId, { type: "gpt-do-ask", reqId: d.reqId, prompt: d.prompt, wantUrl: !isTemporary(d.url), image: d.image || null });
  });
}

// After a restart of this background part: pick up the answers that were on their way.
const loadJobs = loadState.then(async () => {
  const { jobs } = await chrome.storage.session.get("jobs").catch(() => ({}));
  for (const d of Object.values(jobs || {})) {
    if (active.has(d.reqId)) continue;
    if (!(await tabAlive(d.workerTabId))) {
      relay(d.origin.id, { type: "gpt-progress", reqId: d.reqId, error: CLOSED(NAMES[d.site]) });
      continue;
    }
    // (new questions in this lane wait for it, or go to a free one)
    laneLoad.set(d.slot, (laneLoad.get(d.slot) || 0) + 1);
    asking.add(d.slot);
    const p = Promise.all([queues.get(d.slot), runJob(d, true).then(() => laneDone(d.slot))]);
    queues.set(d.slot, p);
    p.then(() => queues.get(d.slot) === p && queues.delete(d.slot));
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
  // In line from this moment on, so a question that comes right after it (Enter) waits its turn.
  // It used to load the same tab at the same time; the browser refuses that, and the question, or
  // the next one, waited 40 seconds for a tab that had been given up.
  const job = getReady(msg, originTab, site, project, slot).catch(() => {});
  queues.set(slot, job);
  job.then(() => queues.get(slot) === job && queues.delete(slot));
}
async function getReady(msg, originTab, site, project, slot) {
  if (slot.includes("#") && !(await tabAlive((state[slot] || {}).workerTabId))) return; // never opens an extra tab just to get ready
  const st = (state[slot] = state[slot] || { workerTabId: null, heldKey: null, url: null });
  const url = await helperUrl(site, project);
  const alive = await tabAlive(st.workerTabId);
  if (st.warm && st.url === url && alive) return; // already waiting for you
  // You're only pointing at a line: a tab that's there gets ready (not one that holds a note's
  // chat). None there? Then none opens, or a Margin tab shows up while you're just reading.
  if (msg.soft && (!alive || st.heldKey != null)) return;
  try {
    await freshChat(st, url, originTab);
    st.warm = true;
    st.warmError = null;
    saveState();
    chrome.alarms.create("helper-idle", { delayInMinutes: IDLE_MINUTES });
  } catch (e) {
    // Kept for a moment: a question asked right after gets the same answer (log in, no chat
    // box, …) at once, instead of loading the page again and waiting as long a second time.
    // (Not when you closed the tab, or it had no connection: then the question opens it anew.)
    if (!e.unopened && !/was closed/.test(e.message)) st.warmError = { at: Date.now(), url, message: e.message };
  }
}

// You switched to the helper tab yourself (to read a side chat, or you kept using it):
// from now on it's your tab. Margin stops asking there (the next question opens a new
// helper) and turns on in it like in any other tab.
async function release(tabId) {
  await loadState;
  if (await lastTabsClosed(tabId)) return;
  for (const [slot, st] of Object.entries(state)) {
    if (st.workerTabId !== tabId) continue;
    if (asking.has(slot)) return; // a question is in there: let it finish first (see laneDone)
    st.workerTabId = null;
    st.heldKey = null;
    st.warm = false;
    saveState();
    if (ready.has(tabId)) ready.get(tabId).resolve({ ok: false, closed: true }); // (getting ready: no need to wait for it any more)
    ready.delete(tabId);
    chrome.tabs.sendMessage(tabId, { type: "margin-released" }).catch(() => {});
  }
}
chrome.tabs.onActivated.addListener(({ tabId }) => release(tabId));
// A question in a lane is done. You've switched to its tab meanwhile? Then it's yours now.
async function laneDone(slot) {
  laneLoad.set(slot, Math.max(0, (laneLoad.get(slot) || 1) - 1));
  asking.delete(slot);
  const id = (state[slot] || {}).workerTabId;
  const tab = id != null && (await chrome.tabs.get(id).catch(() => null));
  if (tab && tab.active) await release(id);
}
// You closed the last of your own tabs in a window, so the browser had only Margin's tabs left to
// show: it unfolded the "Margin" group and put Margin's chat in front. Without Margin the window
// would have closed, so Margin's tabs go and the window closes as usual. (Not while one of them
// is answering a question from another window.)
async function lastTabsClosed(tabId) {
  const helpers = new Set(Object.values(state).map((st) => st.workerTabId).filter((id) => id != null));
  if (!helpers.has(tabId)) return false;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return false;
  const inWindow = await chrome.tabs.query({ windowId: tab.windowId }).catch(() => []);
  if (!inWindow.length || inWindow.some((t) => !helpers.has(t.id))) return false;
  if (Object.entries(state).some(([slot, st]) => asking.has(slot) && inWindow.some((t) => t.id === st.workerTabId))) return false;
  await chrome.tabs.remove(inWindow.map((t) => t.id)).catch(() => {});
  return true;
}
// Chrome brings back the tabs you had open when it last closed, Margin's tabs too, in their
// "Margin" group. Margin starts afresh and has forgotten them, so they'd stay in your tab bar for
// good (and the next question would make a second group): they're closed as the browser starts.
// Only a group of Margin's (its name and colour) that holds nothing but chat pages.
async function closeLeftoverHelpers() {
  if (!chrome.tabGroups) return;
  await loadState;
  const helpers = new Set(Object.values(state).map((st) => st.workerTabId).filter((id) => id != null));
  for (const g of await chrome.tabGroups.query({ title: "Margin", color: "orange" }).catch(() => [])) {
    const tabs = await chrome.tabs.query({ groupId: g.id }).catch(() => []);
    if (!tabs.length || tabs.some((t) => helpers.has(t.id))) continue; // (one Margin is using now)
    if (tabs.every((t) => !t.url || /^https:\/\/(chatgpt\.com|gemini\.google\.com|claude\.ai)\//.test(t.url))) await chrome.tabs.remove(tabs.map((t) => t.id)).catch(() => {});
  }
}

// While a question waits or is answered, tell the page every few seconds that Margin is
// still on it. The page gives up only when these stop (the background part was shut down),
// instead of waiting minutes. Calling an extension API also keeps this worker awake.
function heartbeat(originTabId, reqId) {
  const t = setInterval(() => relay(originTabId, { type: "gpt-progress", reqId, alive: true }), 5000);
  return () => clearInterval(t);
}

// Puts a question in line for a helper tab of the site: the lane holding its note's chat,
// else a free one (up to MAX_LANES side by side). Notes from chat sites and from other
// websites share these lanes, so two questions never type into the same tab at once.
async function inLane(msg, origin, site) {
  pending.add(msg.reqId);
  await loadJobs; // (which note's chat each tab holds, and the answers picked up after a restart)
  if (active.has(msg.reqId) && !captures.has(msg.reqId)) {
    // sent again, and picked up just now: it isn't asked twice (see haveIt)
    pending.delete(msg.reqId);
    backIn.set(msg.reqId, origin.id);
    return;
  }
  const slot = chooseLane(slotKey(site, cleanProject(site, msg.project)), msg.key);
  const first = !laneLoad.get(slot);
  if (first) asking.add(slot); // (a tab that's getting ready does so for it)
  laneLoad.set(slot, (laneLoad.get(slot) || 0) + 1);
  // (behind another question: its note says so, until it's its turn)
  const says = (step) => first || relay(origin.id, { type: "gpt-progress", reqId: msg.reqId, step });
  says("line");
  const next = Promise.resolve(queues.get(slot))
    .then(() => (asking.add(slot), pending.delete(msg.reqId), says("ask"), ask(msg, origin, site, slot)))
    .finally(() => (pending.delete(msg.reqId), laneDone(slot)));
  const settled = next.catch(() => {});
  queues.set(slot, settled);
  settled.then(() => queues.get(slot) === settled && queues.delete(slot));
  return next;
}

// Real key presses in a ChatGPT helper tab, through the browser's own input (the debugger
// API): ChatGPT ignores a Send that a script makes. A space at the end of the question (so
// the chat box sees real typing), then Enter, or a click at the Send button. Attached for
// about a second; the browser shows "Margin started debugging this browser" meanwhile.
let realKeysBusy = Promise.resolve();
function realKeys(tabId, click) {
  const run = async () => {
    if (!chrome.debugger) return { error: "this browser can't press keys for an extension" };
    const t = { tabId };
    const cmd = (method, params) => chrome.debugger.sendCommand(t, method, params);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await chrome.debugger.attach(t, "1.3");
    try {
      // a background tab isn't focused, and the browser drops key presses to it: let it act focused
      await cmd("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      if (click) {
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
          await cmd("Input.dispatchMouseEvent", { type, x: click.x, y: click.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
      } else {
        await cmd("Input.insertText", { text: " " });
        await sleep(200);
        const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
        await cmd("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
        await cmd("Input.dispatchKeyEvent", { type: "char", ...key, text: "\r", unmodifiedText: "\r" });
        await cmd("Input.dispatchKeyEvent", { type: "keyUp", ...key });
      }
      await sleep(150);
      return { ok: true };
    } finally {
      await chrome.debugger.detach(t).catch(() => {});
    }
  };
  // one at a time: a tab can only be attached once
  const next = realKeysBusy.then(run, run);
  realKeysBusy = next.catch(() => {});
  return next;
}

// Your usage (src/usage.js): written here only, one change at a time, so tabs never overwrite each other
let usageBusy = Promise.resolve();
function usageWrite(change) {
  const run = () => chrome.storage.local.get("usage").then((r) => chrome.storage.local.set({ usage: change(r.usage) }));
  usageBusy = usageBusy.then(run, run);
  return usageBusy.catch(() => {});
}

// Study sessions (src/sessions.js): written here only, one change at a time, like your usage.
// After every change the "session-close" alarm is set for when the session that's on would close
// by itself (2 hours after its last note), so every tab sees it end on time.
let sessionsBusy = Promise.resolve();
// JSON with sorted keys (chrome.storage hands objects back sorted), to tell a real change
const sortedJson = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
function sessionsWrite(change) {
  const S = globalThis.MarginSessions;
  let out;
  const run = async () => {
    const r = await chrome.storage.local.get("sessions");
    const res = change(S.settle(r.sessions)) || {};
    const v = res.v || res;
    // written only when something changed (never just for having looked, and nothing at all
    // for someone who has never started a session)
    const none = r.sessions === undefined && !v.active && !v.list.length;
    if (!none && sortedJson(v) !== sortedJson(r.sessions)) await chrome.storage.local.set({ sessions: v });
    const on = S.current(v);
    if (on) chrome.alarms.create("session-close", { when: S.closesAt(on) + 1000 });
    else chrome.alarms.clear("session-close").catch(() => {});
    out = { v, session: res.session };
  };
  sessionsBusy = sessionsBusy.then(run, run);
  return sessionsBusy.then(() => out, () => ({ v: null, session: null }));
}
if (globalThis.MarginSessions) {
  chrome.alarms.onAlarm.addListener((a) => a.name === "session-close" && sessionsWrite((v) => v));
  // (one that ran out of time while the browser was closed ends now; session notes that were
  // being written when this part last stopped were lost with it)
  sessionsWrite((v) => globalThis.MarginSessions.stopMaking(v, "Margin stopped before your session notes were done. Try again."));
}
const NOTE_KEY = /^margin:(claude|chatgpt|gemini):.|^margin-web:(https?|file):\/\/./;
const sessionReply = (r) => {
  const s = r && r.v && globalThis.MarginSessions.info(r.v);
  return { ok: true, session: s || null };
};
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const S = globalThis.MarginSessions;
  if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("session-") || !S) return;
  if (msg.type === "session-start") {
    sessionsWrite((v) => S.start(v, String(msg.name || ""))).then(sessionReply).then(reply);
    return true;
  }
  if (msg.type === "session-end") {
    sessionsWrite((v) => S.end(v)).then(sessionReply).then(reply);
    return true;
  }
  if (msg.type === "session-resume" && typeof msg.id === "string") {
    sessionsWrite((v) => S.resume(v, msg.id)).then(sessionReply).then(reply);
    return true;
  }
  if (msg.type === "session-rename" && typeof msg.id === "string") {
    sessionsWrite((v) => S.rename(v, msg.id, String(msg.name || ""))).then(sessionReply).then(reply);
    return true;
  }
  if (msg.type === "session-forget" && typeof msg.id === "string") {
    sessionsWrite((v) => S.forget(v, msg.id)).then(sessionReply).then(reply);
    return true;
  }
  // the folder a session belongs in, picked on your notes page ("" = let Margin guess it again)
  if (msg.type === "session-folder" && typeof msg.id === "string") {
    sessionsWrite((v) => S.setFolder(v, msg.id, String(msg.folder || ""))).then(sessionReply).then(reply);
    return true;
  }
  // a note into the session that's on (fresh), or back into its own one (brought back from Recently deleted)
  if (msg.type === "session-note" && NOTE_KEY.test(msg.key || "") && typeof msg.id === "string") {
    const note = { id: msg.id, key: msg.key, site: msg.site };
    sessionsWrite((v) => S.addNote(v, msg.sid, note, Date.now(), msg.fresh !== false)).then((r) =>
      reply(r && r.session ? { ok: true, id: r.session.id, name: r.session.name } : { ok: false })
    );
    return true;
  }
  if (msg.type === "session-unnote" && NOTE_KEY.test(msg.key || "") && typeof msg.id === "string") {
    sessionsWrite((v) => S.removeNote(v, msg.key, msg.id)).then(() => reply({ ok: true }));
    return true;
  }
  // "Make session notes" (your notes page, or the chat where you ended the session)
  if (msg.type === "session-notes" && typeof msg.id === "string") {
    makeSessionNotes(msg.id, sender.tab).then(reply, (e) => (writingNotes.delete(msg.id), reply({ ok: false, error: String((e && e.message) || e) })));
    return true;
  }
});

// ---------- session notes (src/session-notes.js) ----------
// One request to the AI you used most in the session, the same way as a question on a website
// (Claude through its web API, the others in a helper tab), the answer read here and saved with
// the session. Your notes page shows it arriving (runtime message "session-notes-text").
const writingNotes = new Map(); // session id -> its request
async function makeSessionNotes(id, originTab) {
  const S = globalThis.MarginSessions;
  const SN = globalThis.MarginSessionNotes;
  if (writingNotes.has(id)) return { ok: true }; // (asked twice: once is enough)
  const reqId = `notes-${id}-${Date.now().toString(36)}`;
  writingNotes.set(id, reqId);
  const no = (error) => (writingNotes.delete(id), { ok: false, error });
  const all = await chrome.storage.local.get(null);
  const s = S.clean(all.sessions).list.find((x) => x.id === id);
  if (!s) return no("That session isn't here any more.");
  const list = SN.notesOf(s, globalThis.MarginFolders.gather(all, all.folders));
  if (!list.length) return no("This session has no notes with an answer yet.");
  const engine = SN.engineFor(list) || (await pageEngine());
  await sessionsWrite((v) => S.setSummary(v, id, { making: Date.now(), engine, error: undefined }));
  const [front] = originTab ? [] : await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  const origin = originTab || front || { id: -1, windowId: undefined, index: 0 };
  let told = 0;
  const onText = (text) => {
    if (Date.now() - told < 250) return;
    told = Date.now();
    chrome.runtime.sendMessage({ type: "session-notes-text", id, text }).catch(() => {});
  };
  (async () => {
    try {
      const res = await askForMe(SN.prompt(s, list), engine, origin, reqId, onText);
      const { text, subject } = SN.parse(res.text);
      if (!text) throw new Error(`${NAMES[res.engine] || "The AI"} sent back nothing to keep. Try again.`);
      await sessionsWrite((v) => S.setSummary(v, id, { text, subject: subject || undefined, at: Date.now(), engine: res.engine, count: list.length, cut: res.cutOff || undefined, making: undefined, error: undefined }));
    } catch (e) {
      await sessionsWrite((v) => S.setSummary(v, id, { making: undefined, error: String((e && e.message) || e) }));
    } finally {
      writingNotes.delete(id);
    }
  })();
  return { ok: true, engine };
}
// Ask an AI something for Margin itself, with no page waiting for the answer: the same routes as
// a question on a website, the answer read here (relay hands it over). onText: the answer so far.
function askForMe(prompt, engine, origin, reqId, onText) {
  return new Promise((resolve, reject) => {
    let ended = false;
    let last = "";
    // (an extension call now and then keeps this background part awake while the AI thinks)
    const awake = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 15000);
    const end = (fn, v) => {
      if (ended) return;
      ended = true;
      clearInterval(awake);
      captures.delete(reqId);
      fn(v);
    };
    captures.set(reqId, (m) => {
      if (m.error) return end(reject, new Error(m.error));
      if (typeof m.text === "string" && m.text) last = m.text;
      if (m.done) return end(resolve, { text: m.text || last, engine: m.engine || engine, cutOff: !!m.cutOff });
      if (last) onText(last);
    });
    pageAsk({ reqId, key: `notes:${reqId}`, prompt, fullPrompt: prompt }, origin, engine, 300000).then(
      () => end(reject, new Error("No answer came back. Try again.")), // (the answer, or why not, came first)
      (e) => end(reject, e)
    );
  });
}

// Your folders (src/folders.js): the folders you renamed and the notes you moved, laid over your
// notes. Written here only, one change at a time, and only for Margin's own pages (your notes page).
let foldersBusy = Promise.resolve();
function foldersWrite(change) {
  const F = globalThis.MarginFolders;
  let out;
  const run = async () => {
    const r = await chrome.storage.local.get("folders");
    const before = F.clean(r.folders);
    const v = F.clean(change(F.clean(r.folders)));
    if (sortedJson(v) !== sortedJson(before)) await chrome.storage.local.set({ folders: v });
    out = { ok: true, before };
  };
  foldersBusy = foldersBusy.then(run, run);
  return foldersBusy.then(() => out, () => ({ ok: false }));
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const F = globalThis.MarginFolders;
  if (!msg || !["folder-rename", "folder-move", "folders-restore", "folders-sort"].includes(msg.type) || !F) return;
  if (!String(sender.url || "").startsWith(chrome.runtime.getURL("src/"))) return;
  const str = (x) => (typeof x === "string" ? x : "");
  const change =
    msg.type === "folder-rename"
      ? (f) => F.rename(f, str(msg.from), str(msg.to))
      : msg.type === "folder-move"
        ? (f) => F.move(f, str(msg.key), str(msg.id), str(msg.to))
        : msg.type === "folders-sort"
          ? (f) => globalThis.MarginSort.apply(f, msg.plan) // (Keep, after "Sort my notes into …")
          : () => F.clean(msg.value); // (Undo: as it was)
  foldersWrite(change).then(reply);
  return true;
});

// "Sort my notes into …" (src/sort.js) on your notes page: the AI you use most puts each note in
// one of the names you typed, a request at a time (a line per chat and topic), and the page shows
// where everything would go before anything changes. Nothing is written here until you Keep it.
let sorting = null; // { typed, run }: one at a time (asked again meanwhile with the same names: the same answer)
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "sort-notes" || !globalThis.MarginSort) return;
  if (!String(sender.url || "").startsWith(chrome.runtime.getURL("src/"))) return;
  const typed = typeof msg.names === "string" ? msg.names : "";
  if (sorting && sorting.typed !== typed) return void reply({ ok: false, error: "Margin is still sorting your notes into the folders you typed before. Try again in a moment." });
  if (!sorting) {
    const run = sortNotes(typed, sender.tab).finally(() => (sorting = null));
    sorting = { typed, run };
  }
  sorting.run.then(reply, (e) => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
async function sortNotes(typed, originTab) {
  const SO = globalThis.MarginSort;
  const F = globalThis.MarginFolders;
  const all = await chrome.storage.local.get(null);
  const items = F.gather(all, all.folders);
  const names = SO.courses(typed, F.list(items).map((x) => x.name));
  if (!names.length) return { ok: false, error: "Type the names of the folders you want, like Thermodynamics, Dynamics." };
  if (!items.length) return { ok: false, error: "There are no notes to sort yet." };
  const engine = globalThis.MarginSessionNotes.engineFor(items.map((it) => ({ it }))) || (await pageEngine());
  const parts = SO.chunks(SO.groups(items));
  const origin = originTab || { id: -1, windowId: undefined, index: 0 };
  const picks = {};
  let done = 0;
  let told = 0;
  const tell = (n, part) => chrome.runtime.sendMessage({ type: "sort-progress", done: n, total: items.length, part, parts: parts.length, engine }).catch(() => {});
  tell(0, 1);
  for (let i = 0; i < parts.length; i++) {
    const lines = parts[i];
    const onText = (text) => {
      if (Date.now() - told < 250) return;
      told = Date.now();
      tell(done + SO.covered(lines, SO.parse(text, names, lines.length)), i + 1);
    };
    const res = await askForMe(SO.prompt(names, lines), engine, origin, `sort-${Date.now().toString(36)}-${i}`, onText);
    const got = SO.parse(res.text, names, lines.length);
    if (!got.size) throw new Error(`${NAMES[res.engine] || "The AI"} didn't say where your notes go. Try again.`);
    got.forEach((name, n) => lines[n - 1].refs.forEach((ref) => (picks[ref] = name)));
    done += lines.reduce((a, l) => a + l.refs.length, 0);
    tell(done, i + 1);
  }
  return { ok: true, names, picks, engine };
}

// Your notes page (src/notebook.html): one tab, reused. "See all" in a chat or the menu opens it
// on a session; "All notes" in a chat opens it on that chat's folder. It opens beside the chat you
// were in.
async function openNotesPage(hash, sender) {
  const base = chrome.runtime.getURL("src/notebook.html");
  const url = hash ? `${base}#${hash}` : base;
  const open = chrome.runtime.getContexts ? await chrome.runtime.getContexts({ contextTypes: ["TAB"] }).catch(() => []) : [];
  const page = open.find((c) => String(c.documentUrl || "").startsWith(base) && c.tabId >= 0);
  if (page) {
    await chrome.tabs.update(page.tabId, { active: true, url });
    await chrome.windows.update(page.windowId, { focused: true }).catch(() => {});
    return;
  }
  const near = sender && sender.tab ? { index: sender.tab.index + 1, openerTabId: sender.tab.id, windowId: sender.tab.windowId } : {};
  await chrome.tabs.create({ url, ...near });
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "open-notes") return;
  const hash =
    typeof msg.session === "string" && /^[\w-]{1,40}$/.test(msg.session)
      ? `session=${msg.session}`
      : typeof msg.chat === "string" && NOTE_KEY.test(msg.chat) && msg.chat.length <= 1200
        ? `chat=${encodeURIComponent(msg.chat)}`
        : "";
  openNotesPage(hash, sender).then(() => reply(true), () => reply(false));
  return true;
});
// ---------- PDFs: Margin's own viewer (src/pdf.html) ----------
// "Open with Margin" in the corner of the browser's own PDF viewer (page.js), or right-click →
// Ask Margin on a line there: the PDF opens in Margin's viewer, in the same tab. It's opened from
// here, not by the website's page, so no website can open or detect it, and reloading works.
// (No page of Margin's own can be in a private window: the browser shows an error in its place. So the study
// sheet and the like open in a normal one…
async function beside(url, tab) {
  if (!tab.incognito) return chrome.tabs.create({ url, index: tab.index + 1, openerTabId: tab.id });
  const [w] = (await chrome.windows.getAll({ windowTypes: ["normal"] })).filter((w) => !w.incognito);
  if (!w) return chrome.windows.create({ url });
  await chrome.tabs.create({ url, windowId: w.id });
  return chrome.windows.update(w.id, { focused: true });
}
// …and a PDF you opened privately stays where it is, and says why.)
const pdfStays = (tabId) =>
  chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const el = document.createElement("margin-says");
      el.textContent = "Margin can't open PDFs in a private window.";
      el.setAttribute("role", "status");
      el.style.cssText = "all:initial;position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:2147483647;padding:10px 16px;border-radius:999px;background:rgba(32,33,36,.92);color:#f5f5f7;font:500 13px/1.4 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.26)";
      document.querySelectorAll("margin-says").forEach((x) => x.remove());
      (document.body || document.documentElement).append(el);
      setTimeout(() => el.remove(), 5000);
    },
  }).catch(() => {});
const pdfViewer = (params) => `${chrome.runtime.getURL("src/pdf.html")}?${new URLSearchParams(params)}`;
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "pdf-open" || !sender.tab || sender.frameId || !/^(https?|file):\/\//.test(sender.url || "")) return;
  if (sender.tab.incognito) return void pdfStays(sender.tab.id).then(() => reply(true)) || true;
  const ask = typeof msg.ask === "string" ? msg.ask.slice(0, 1500) : "";
  chrome.tabs.update(sender.tab.id, { url: pdfViewer({ file: sender.url, from: "viewer", ...(ask ? { ask } : {}), ...(msg.summary ? { summary: "1" } : {}) }) }).then(() => reply(true), () => reply(false));
  return true;
});

// From your notes page: open a note's chat (the tab it's in already, if it's open) and show the
// note beside its line. Margin can't read tab addresses, so it asks the tabs, like Revise does.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "open-note" || !String(sender.url || "").startsWith(chrome.runtime.getURL("src/"))) return;
  const chat = /^margin:(claude|chatgpt|gemini):./.test(msg.key || "") && /^https:\/\/(claude\.ai|chatgpt\.com|gemini\.google\.com)\//.test(msg.url || "");
  const web = /^margin-web:https?:\/\/./.test(msg.key || "") && /^https?:\/\//.test(msg.url || "");
  const file = /^margin-web:file:\/\/./.test(msg.key || "");
  if (!chat && !web && !file) return;
  (async () => {
    const id = String(msg.id || "");
    await chrome.storage.local.set({ jumpOnOpen: { key: msg.key, id, at: Date.now() } });
    // (a PDF's notes live in Margin's PDF viewer)
    const saved = (await chrome.storage.local.get(msg.key).catch(() => ({})))[msg.key] || {};
    const tabs = await chrome.tabs.query({}).catch(() => []);
    const asks = tabs.map((t) => chrome.tabs.sendMessage(t.id, { type: "margin-jump", key: msg.key, id, url: msg.url }).then((r) => (r && r.here ? t : null), () => null));
    const open = (await Promise.all(asks)).find(Boolean);
    if (open) {
      await chrome.tabs.update(open.id, { active: true });
      await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
    } else await chrome.tabs.create({ url: file ? pdfViewer({ name: saved.title || "your PDF" }) : saved.pdf ? pdfViewer({ file: msg.url }) : msg.url }); // (a file from your computer: you pick it again)
  })().then(() => reply(true), () => reply(false));
  return true;
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.type) return;
  if (msg.type === "usage-add" && globalThis.MarginUsage) {
    usageWrite((u) => MarginUsage.add(u, { screens: msg.screens, words: msg.words })).then(() => reply({ ok: true }));
    return true;
  }
  if (msg.type === "usage-seen" && globalThis.MarginUsage) {
    usageWrite((u) => MarginUsage.seen(u, msg.key)).then(() => reply({ ok: true }));
    return true;
  }
  if (msg.type === "gpt-role") {
    loadState.then(() => {
      const worker = !!sender.tab && Object.values(state).some((st) => st.workerTabId === sender.tab.id);
      if (worker) readyFor(sender.tab.id).hello = true; // the site's page loaded in the helper tab
      reply({ worker });
    });
    return true;
  }
  if (msg.type === "gpt-ready" && sender.tab) {
    readyFor(sender.tab.id).resolve({ ok: msg.ok, login: !!msg.login, nobox: !!msg.nobox, limit: msg.limit || "" });
    return;
  }
  if (msg.type === "gpt-real-keys" && sender.tab) {
    // only for Margin's own ChatGPT helper tabs
    loadState.then(() => {
      const worker = Object.values(state).some((st) => st.workerTabId === sender.tab.id);
      if (!worker || !/^https:\/\/chatgpt\.com\//.test(sender.tab.url || "")) return reply({ error: "not a helper tab" });
      realKeys(sender.tab.id, msg.click).then(reply, (e) => reply({ error: String((e && e.message) || e) }));
    });
    return true;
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
    loadJobs.then(() => reply({ known: knows(msg.reqId) }));
    return true;
  }
  if (msg.type === "gpt-ask" && sender.tab) {
    const origin = sender.tab;
    reply({ queued: true });
    return void loadLately.then(() => {
      if (haveIt(msg, origin.id)) return; // sent again
      const stopBeat = heartbeat(origin.id, msg.reqId);
      inLane(msg, origin, siteOf(sender))
        .catch((e) => relay(origin.id, { type: "gpt-progress", reqId: msg.reqId, error: e.message || String(e) }))
        .finally(stopBeat);
    });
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
  if (msg.type === "note-want") want((d) => d.key === msg.key || d.reqId === msg.reqId, msg.yes); // (its note is deleted, or back)
});

chrome.tabs.onRemoved.addListener((id) => {
  // a helper page still loading (a fresh chat for a question): say so now, not after 40 s
  const r = ready.get(id);
  if (r) r.resolve({ ok: false, closed: true });
  // (when it's the page that asked that is gone, its answer is still read to the end: you may be back for it)
  for (const a of [...active.values()]) if (a.data.workerTabId === id) a.finish(CLOSED(NAMES[a.data.site]));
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
  await loadJobs;
  for (const [k, st] of Object.entries(state)) {
    // the extra tabs go as soon as they're quiet; the first one waits the full idle time
    if (a.name === "helper-extra" && !k.includes("#")) continue;
    if (laneLoad.get(k) || queues.has(k)) {
      // (a model can think for longer than that)
      if (a.name === "helper-idle") chrome.alarms.create(a.name, { delayInMinutes: IDLE_MINUTES });
      continue;
    }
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
  const ago = (t) => Math.abs(Date.now() - (t || 0)) / 3600e3; // (hours; a clock that was ahead once doesn't stop it)
  if (force || !upd || (ago(upd.checkedAt) > 12 && ago(upd.triedAt) > 1)) {
    // (GitHub counts per address, and a whole campus can share one: turned away, Margin waits an hour)
    upd = { ...upd, triedAt: Date.now() };
    await chrome.storage.local.set({ upd });
    try {
      const r = await fetch(RELEASES, { headers: { accept: "application/vnd.github+json" } });
      if (r.ok) {
        const j = await r.json();
        upd = { latest: j.tag_name, url: j.html_url, checkedAt: Date.now() };
        chrome.storage.local.set({ upd });
      }
    } catch {
      /* offline: try again later */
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
  if (reason === "update") settingsFromModes().catch(() => {});
});
// Settings from older versions. Margin used to have two modes, Simple and Study, then Study tools,
// each with its own switch. Now the notes are the whole thing, and Study mode is one switch
// (src/study.js reads what you had). Gave Margin access to websites? It stays on there.
async function settingsFromModes() {
  const r = await chrome.storage.local.get(["mode", "studyTools", "studyMode", "studyPick", "length", "web"]);
  const set = {};
  // v0.29's Study tools switch: colours and flashcards stay on
  if (r.studyTools === true && r.studyPick === undefined) set.studyPick = { colors: true, quiz: false, cards: true };
  if (r.studyMode === undefined && globalThis.MarginStudy.used(await chrome.storage.local.get(null))) set.studyMode = true;
  if (r.mode === "simple" && r.length === undefined) set.length = 0;
  if (r.web === undefined && (await chrome.permissions.contains({ origins: EVERYWHERE }).catch(() => false))) set.web = true;
  await chrome.storage.local.set(set);
  if (r.mode !== undefined) await chrome.storage.local.remove("mode");
  if (r.studyTools !== undefined) await chrome.storage.local.remove("studyTools");
  if (set.web) syncEverywhere(false);
}

// ---------- Ask Margin on any website ----------
// Highlight text on any page (or right-click it) and ask Margin. The page sends only what
// you highlighted, the paragraph around it, and the page's title and address (no query
// string). Claude answers from a claude.ai tab: one you have open, else Margin's own
// background tab, asking claude.ai's web API from there, as you. If that fails, Margin
// types the question into that tab like a person. ChatGPT and Gemini are always asked
// by typing, in their own background tab, like on their sites.
const CHAT_RE = /^https:\/\/([a-z0-9-]+\.)*(claude\.ai|chatgpt\.com|gemini\.google\.com)\//;
const EVERYWHERE = ["https://*/*", "http://*/*"];
// Never runs by itself on these: banks, payments, password managers, sign-in and tax pages.
// (page.js checks a longer list too; right-click → Ask Margin still works if you choose to.)
const SENSITIVE_HOSTS = [
  "paypal.com", "stripe.com", "wise.com", "revolut.com", "n26.com", "klarna.com", "venmo.com", "cash.app",
  "coinbase.com", "binance.com", "kraken.com", "chase.com", "wellsfargo.com", "bankofamerica.com", "citi.com",
  "capitalone.com", "americanexpress.com", "schwab.com", "fidelity.com", "vanguard.com", "hsbc.com", "barclays.co.uk",
  "santander.com", "ing.de", "ing.com", "dkb.de", "comdirect.de", "consorsbank.de", "sparkasse.de", "commerzbank.de",
  "deutsche-bank.de", "postbank.de", "volksbank.de", "1password.com", "bitwarden.com", "lastpass.com", "dashlane.com",
  "accounts.google.com", "login.microsoftonline.com", "login.live.com", "appleid.apple.com", "elster.de", "irs.gov",
];
const PAGE_SCRIPT = {
  id: "margin-page",
  matches: EVERYWHERE,
  excludeMatches: [
    "https://claude.ai/*", "https://*.claude.ai/*", "https://chatgpt.com/*", "https://*.chatgpt.com/*", "https://gemini.google.com/*",
    ...SENSITIVE_HOSTS.flatMap((h) => [`https://${h}/*`, `https://*.${h}/*`]),
  ],
  js: ["src/md.js", "src/words.js", "src/within.js", "src/note.js", "src/layer.js", "src/place.js", "src/mathml.js", "src/page.js"],
  runAt: "document_idle",
  allFrames: false,
  persistAcrossSessions: true,
};

// "Open with Margin" on PDFs (pdf-button.js; it does nothing on anything else). PDFs from your
// computer have it from the start (manifest.json). On websites it's where Margin may look: all of
// them with "Ask Margin on every website", else the ones you said yes for in Margin's PDF viewer.
const PDF_SCRIPT = { id: "margin-pdf", js: ["src/pdf-button.js"], excludeMatches: PAGE_SCRIPT.excludeMatches, runAt: "document_idle", allFrames: false, persistAcrossSessions: true };
async function syncPdfButton(all) {
  const { origins = [] } = await chrome.permissions.getAll();
  const matches = all ? EVERYWHERE : origins.filter((o) => /^https?:/.test(o) && !EVERYWHERE.includes(o) && !CHAT_RE.test(o));
  await chrome.storage.local.set({ pdfOn: all ? "all" : matches }); // (for the PDFs open now)
  const [reg] = await chrome.scripting.getRegisteredContentScripts({ ids: [PDF_SCRIPT.id] });
  if (!matches.length) return void (reg && (await chrome.scripting.unregisterContentScripts({ ids: [PDF_SCRIPT.id] })));
  if (!reg) await chrome.scripting.registerContentScripts([{ ...PDF_SCRIPT, matches }]);
  else if (String(reg.matches) !== String(matches) || String(reg.js) !== String(PDF_SCRIPT.js)) await chrome.scripting.updateContentScripts([{ ...PDF_SCRIPT, matches }]);
}
// (PDFs you had open when you installed Margin get it too, without a reload)
async function pdfTabs() {
  for (const t of await chrome.tabs.query({ url: ["file:///*.pdf", "file:///*.PDF"] }).catch(() => [])) if (!t.discarded) chrome.scripting.executeScript({ target: { tabId: t.id }, files: PDF_SCRIPT.js }).catch(() => {});
}

// "On every website": needs the browser's permission (asked once, from the welcome page or
// Settings). Margin then shows a small "Ask Margin" button when you highlight text.
let syncing = Promise.resolve(); // (one at a time: two at once would both try to register it)
const syncEverywhere = (injectOpenTabs) => (syncing = syncing.then(() => syncNow(injectOpenTabs)));
async function syncNow(injectOpenTabs) {
  try {
    const has = await chrome.permissions.contains({ origins: EVERYWHERE });
    const { everywhere, web } = await chrome.storage.local.get(["everywhere", "web"]);
    const on = has && everywhere !== false && web === true;
    chrome.storage.local.set({ everywhereActive: on }).catch(() => {});
    const reg = await chrome.scripting.getRegisteredContentScripts({ ids: [PAGE_SCRIPT.id] });
    if (on && !reg.length) await chrome.scripting.registerContentScripts([PAGE_SCRIPT]);
    // registered by an older Margin with fewer files: bring the list up to date
    if (on && reg.length && String(reg[0].js) !== String(PAGE_SCRIPT.js)) await chrome.scripting.updateContentScripts([{ id: PAGE_SCRIPT.id, js: PAGE_SCRIPT.js }]);
    if (!on && reg.length) await chrome.scripting.unregisterContentScripts({ ids: [PAGE_SCRIPT.id] });
    await syncPdfButton(on);
    if (on && injectOpenTabs) {
      // tabs that were already open get it too, without a reload
      const sensitive = new RegExp(`(^|\\.)(${SENSITIVE_HOSTS.map((h) => h.replace(/\./g, "\\.")).join("|")})$`, "i");
      for (const t of await chrome.tabs.query({ url: EVERYWHERE })) {
        let host = "";
        try {
          host = new URL(t.url).hostname;
        } catch {}
        if (!t.url || CHAT_RE.test(t.url) || sensitive.test(host)) continue;
        putInto(t.id, [...PDF_SCRIPT.js, ...PAGE_SCRIPT.js], "__marginPage");
      }
    }
    return on;
  } catch {
    return false;
  }
}
chrome.permissions.onAdded.addListener(async (p) => {
  // you just said yes in the browser's prompt: that means on (even if the Settings popup closed meanwhile)
  if ((p.origins || []).some((o) => EVERYWHERE.includes(o))) await chrome.storage.local.set({ everywhere: true }).catch(() => {});
  syncEverywhere(true);
});
chrome.permissions.onRemoved.addListener(() => syncEverywhere(false));
chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch.everywhere && syncEverywhere(ch.everywhere.newValue !== false));
// "Margin on websites" (Settings): off means nothing at all on websites. No highlight button,
// no Summarise, no right-click items, no shortcut. Notes on claude.ai, ChatGPT and Gemini
// are not affected, and website notes stay saved for when it's on again.
const webOn = () => chrome.storage.local.get("web").then((r) => r.web === true, () => false);
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.web) return;
  makeMenu();
  syncEverywhere(ch.web.newValue !== false);
});

// Right-click highlighted text → Ask Margin. Works on any page with no extra permission:
// clicking it lets Margin into that one tab, that one time.
function makeMenu() {
  chrome.contextMenus.removeAll(async () => {
    // a PDF, or a link to one: open it with Margin (with "Margin on websites" off too: you ask for it)
    const pdfs = ["https://*/*.pdf", "https://*/*.pdf?*", "http://*/*.pdf", "http://*/*.pdf?*", "https://*/*.PDF", "https://arxiv.org/pdf/*", "https://openreview.net/pdf*"];
    const web = await webOn();
    chrome.contextMenus.create({ id: "open-pdf", title: "Open this PDF with Margin", contexts: ["page", "frame", ...(web ? [] : ["selection"])], documentUrlPatterns: ["file:///*.pdf", "file:///*.PDF", ...pdfs] }, () => void chrome.runtime.lastError);
    chrome.contextMenus.create({ id: "open-pdf-link", title: "Open this PDF with Margin", contexts: ["link"], targetUrlPatterns: pdfs }, () => void chrome.runtime.lastError);
    if (!web) return;
    const where = ["https://*/*", "http://*/*", "file:///*"];
    chrome.contextMenus.create({ id: "ask-margin", title: "Ask Margin about “%s”", contexts: ["selection"], documentUrlPatterns: where }, () => void chrome.runtime.lastError);
    chrome.contextMenus.create({ id: "ask-picture", title: "Ask Margin about this picture", contexts: ["image"], documentUrlPatterns: where }, () => void chrome.runtime.lastError);
    chrome.contextMenus.create({ id: "summarise", title: "Summarise this page with Margin", contexts: ["page"], documentUrlPatterns: where }, () => void chrome.runtime.lastError);
  });
}
// Right-click says what it would summarise ("Summarise this email with Margin"): the page
// tells us just before the menu opens. On a PDF it's only "Open this PDF with Margin" (one item
// stands in the menu itself; two would go into a "Margin" submenu, a step further away).
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "menu-word") return;
  const word = /^(article|post|email|recipe|job ad|paper|thread|product page)$/.test(msg.word) ? msg.word : "page";
  chrome.contextMenus.update("summarise", { title: `Summarise this ${word} with Margin`, visible: msg.word !== "pdf" }, () => void chrome.runtime.lastError);
});
chrome.runtime.onInstalled.addListener(() => {
  makeMenu();
  syncEverywhere(false);
  pdfTabs();
});
// (also after an update or a reinstall: Margin restarts then too, and forgets the tabs it had open)
chrome.runtime.onInstalled.addListener(() => closeLeftoverHelpers());
// What you half typed in a note is kept for a week (typing in note.js).
const dropOldTyping = async () => {
  const all = await chrome.storage.local.get(null).catch(() => ({}));
  const old = Object.keys(all).filter((k) => k.startsWith("typing:") && !(Date.now() - (all[k] || {}).at < 7 * 864e5));
  if (old.length) await chrome.storage.local.remove(old).catch(() => {});
};
chrome.runtime.onStartup.addListener(() => {
  dropOldTyping();
  closeLeftoverHelpers();
  makeMenu();
  syncEverywhere(false);
});
// ---------- pages that are open already ----------
// The browser puts Margin only into pages that load after it was installed, updated or turned on.
// You don't have to reload any: each time Margin starts anew (this storage is empty then, also
// when the browser opens), it puts itself into your open chats, and into open websites if it's on
// there. A copy from before an update steps aside for it (retire in content.js and page.js).
chrome.storage.session
  .get("started")
  .then(async ({ started }) => {
    if (started) return;
    await chrome.storage.session.set({ started: true });
    await closeLeftoverHelpers();
    for (const { matches, js, world } of chrome.runtime.getManifest().content_scripts)
      if (world !== "MAIN") for (const t of await chrome.tabs.query({ url: matches })) putInto(t.id, js, "__marginRole"); // (the other one is only for Margin's own background tab)
    syncEverywhere(true);
  })
  .catch(() => {});
// Puts Margin into a page, unless it's there (mark: what it leaves in the page's Margin space). A
// page still loading may get it from the browser, so that's looked at when it has loaded.
async function putInto(tabId, files, mark, tries = 40) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab.discarded) return; // asleep: it loads when you go there, with Margin
    if (tab.status === "loading" && tries) return void setTimeout(() => putInto(tabId, files, mark, tries - 1), 500);
    const target = { tabId };
    const [there] = await chrome.scripting.executeScript({ target, func: (m) => !!window[m], args: [mark] });
    if (!there.result) await chrome.scripting.executeScript({ target, files });
  } catch {
    /* closed meanwhile, or a page no extension may touch */
  }
}
// Puts Margin into one tab (if it isn't there yet) and tells it what to do.
async function intoTab(tabId, frameId, msg) {
  if (!(await webOn())) return false; // Margin on websites is off
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: PAGE_SCRIPT.js });
  } catch {
    return false; // a page no extension may touch (the browser's own pages, the web store)
  }
  await chrome.tabs.sendMessage(tabId, msg, { frameId }).catch(() => {});
  return true;
}
// The tab you right-clicked in. Inside its own PDF viewer Edge names none, and the viewer's page
// where the PDF's address should be: then it's the tab you're looking at.
const PDF_VIEWER = /^(chrome-)?extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai\//;
const bare = (url) => String(url || "").split("#")[0];
async function clickedTab(info, tab) {
  if (tab && tab.id >= 0) return { id: tab.id, index: tab.index, incognito: tab.incognito, url: tab.url || info.pageUrl || "" };
  if (!PDF_VIEWER.test(info.pageUrl || "") || !info.frameUrl) return null;
  const active = await chrome.tabs.query({ active: true }).catch(() => []);
  const [front] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  const t = front || active.find((x) => bare(x.url) === bare(info.frameUrl));
  return t && { id: t.id, index: t.index, incognito: t.incognito, url: t.url || info.frameUrl, inViewer: true };
}
chrome.contextMenus.onClicked.addListener(async (info, from) => {
  const tab = await clickedTab(info, from);
  if (!tab) return;
  const what = info.menuItemId;
  // in the same tab; a PDF shown inside a page (a course site) gets a tab of its own beside it
  const withMargin = (url, more = {}) => {
    if (!/^(https?|file):/.test(url || "")) return;
    if (tab.incognito) return void pdfStays(tab.id);
    const own = bare(tab.url) === bare(url);
    const to = pdfViewer({ file: url, ...(own ? { from: "viewer" } : {}), ...more });
    (own ? chrome.tabs.update(tab.id, { url: to }) : chrome.tabs.create({ url: to, index: tab.index + 1, openerTabId: tab.id })).catch(() => {});
  };
  const said = String(info.selectionText || "").slice(0, 1500);
  const ask = said ? { ask: said } : {};
  if (what === "open-pdf") return withMargin(info.frameUrl || tab.url, ask);
  if (what === "open-pdf-link") return withMargin(info.linkUrl);
  if (tab.inViewer) {
    if (what === "ask-margin") withMargin(info.frameUrl, ask);
    if (what === "summarise") withMargin(info.frameUrl, { summary: "1" });
    return;
  }
  if (what === "ask-margin") {
    if (info.frameId && /^[^?#]+\.pdf([?#]|$)/i.test(info.frameUrl || "") && bare(info.frameUrl) !== bare(tab.url)) return withMargin(info.frameUrl, ask);
    const open = { type: "page-open", text: info.selectionText || "" };
    // (the browser's own PDF viewer is a frame no extension may touch: the tab answers for it)
    if (!(await intoTab(tab.id, info.frameId || 0, open)) && info.frameId) intoTab(tab.id, 0, { ...open, inFrame: true });
  }
  if (what === "ask-picture") intoTab(tab.id, info.frameId || 0, { type: "page-picture-open", src: info.srcUrl || "" });
  if (what === "summarise") intoTab(tab.id, 0, { type: "page-summary" });
});
// The keyboard shortcut (Alt+Shift+S unless you changed it): summarise the page you're on.
// Pressing it lets Margin into that one tab, like clicking its button.
if (chrome.commands)
  chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command !== "summarise-page") return;
    const t = tab && tab.id != null ? tab : (await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []))[0];
    if (t && t.id != null) intoTab(t.id, 0, { type: "page-summary" });
  });
// "Summarise this page" in the toolbar popup (clicking Margin's button lets it into that tab)
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.type !== "summarise-tab" || msg.tabId == null) return;
  intoTab(msg.tabId, 0, { type: "page-summary" }).then((ok) => reply({ ok }));
  return true;
});

// Which assistant answers on websites: the one you picked in Settings; "auto" = the chat
// site you last used Margin on (Claude if none yet).
async function pageEngine() {
  const { pageEngine: pick, lastChatSite } = await chrome.storage.local.get(["pageEngine", "lastChatSite"]).catch(() => ({}));
  const e = pick && pick !== "auto" ? pick : lastChatSite;
  return URLS[e] ? e : "claude";
}
chrome.runtime.onMessage.addListener((msg, sender) => {
  // Which assistant you use: the one you last asked something, or whose chat you last opened.
  // (Not every chat that starts up: after an update all that are open do, at once.)
  if (msg && (msg.type === "usage-add" || msg.type === "margin-status") && sender.tab && CHAT_RE.test(sender.url || "")) {
    const site = siteOf(sender);
    const yours = msg.type === "usage-add" || sender.tab.active;
    chrome.storage.local.get("lastChatSite").then((r) => r.lastChatSite !== site && (yours || !r.lastChatSite) && chrome.storage.local.set({ lastChatSite: site })).catch(() => {});
  }
});

// A claude.ai tab to ask from: Margin's own background tab if it's open, else one of
// yours, else Margin opens its background tab (next to the page you're reading).
// A message for Margin's part inside a claude.ai tab. A tab opened before Margin was last
// updated still runs the old one, which can't hear the new Margin: it gets the current one.
async function toClaudeTab(tabId, msg) {
  const r = await chrome.tabs.sendMessage(tabId, msg).catch(() => null);
  if (r) return r;
  const ok = await chrome.scripting.executeScript({ target: { tabId }, files: ["src/models.js", "src/claude-api.js", "src/claude-proxy.js"] }).then(() => true, () => false);
  return ok ? chrome.tabs.sendMessage(tabId, msg).catch(() => null) : null;
}
let opening = null; // (two questions at once: one tab)
async function claudeTab(originTab, skip) {
  await loadState;
  const st = (state.claude = state.claude || { workerTabId: null, heldKey: null, url: null });
  if (opening) await opening.catch(() => {}); // (claude.ai may still be checking your browser)
  if (st.workerTabId !== skip && (await tabAlive(st.workerTabId))) return st.workerTabId;
  const yours = (await chrome.tabs.query({ url: "https://claude.ai/*" }).catch(() => [])).find((t) => t.id !== skip && !t.discarded && t.status === "complete");
  if (yours) return yours.id;
  // (Claude answers through its web API: a question needn't wait for the chat box)
  opening = opening || freshChat(st, URLS.claude, originTab, false, (tabId) => toClaudeTab(tabId, { type: "proxy-warm" })).finally(() => (opening = null));
  await opening;
  return st.workerTabId;
}

const passOn = (tabId, m) => relay(tabId, { type: "gpt-progress", reqId: m.reqId, text: m.text, ...(m.done ? { done: true, convId: m.convId, uuid: m.uuid, model: m.model, noPicture: !!m.noPicture, outside: !!m.outside, engine: "claude" } : {}) });
// The browser stopped this background part while Claude was answering: that tab goes on, and its
// answer still gets to your page. (If it fails, the page asks once more: see send in page.js.)
const viaProxy = new Set(); // questions askViaProxy is seeing to
chrome.runtime.onMessage.addListener((m, sender) => {
  if (!m || m.type !== "proxy-progress" || !m.to || !sender.tab || viaProxy.has(m.reqId) || onItsWay.has(m.reqId)) return;
  if (m.done || m.error) strays.delete(m.reqId);
  else strays.set(m.reqId, Date.now());
  if (typeof m.text === "string" && !m.error) passOn(m.to, m);
});

// (ms: how long that tab may stay silent. It gives a sign of life every 5 s; how long an answer may
// take is up to claude-api.js.)
function askViaProxy(msg, originTab, tabId, ms = 180000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const end = (fn, v) => {
      if (done) return;
      done = true;
      chrome.runtime.onMessage.removeListener(listener);
      chrome.tabs.onRemoved.removeListener(gone);
      chrome.tabs.onUpdated.removeListener(anew);
      clearTimeout(timer);
      viaProxy.delete(msg.reqId);
      fn(v);
    };
    viaProxy.add(msg.reqId);
    const listener = (m, sender) => {
      if (!m || m.type !== "proxy-progress" || m.reqId !== msg.reqId || !sender.tab || sender.tab.id !== tabId) return;
      wait();
      if (m.alive) return;
      if (m.error) return end(reject, Object.assign(new Error(m.error), { status: m.status || 0, noUpload: !!m.noUpload, partial: m.partial || "" }));
      if (m.step) return relay(originTab.id, { type: "gpt-progress", reqId: msg.reqId, step: m.step });
      passOn(originTab.id, m);
      if (m.done) end(resolve);
    };
    const gone = (id) => id === tabId && end(reject, Object.assign(new Error("tab closed"), { status: 0 }));
    // That tab was loaded anew (you reloaded it, say): the question went with the old page. (Not
    // when you only went to another chat there. A moment's wait: its answer may just be coming in.)
    const anew = async (id, info) => {
      if (id !== tabId || info.status !== "complete" || !sent) return;
      const r = await chrome.tabs.sendMessage(tabId, { type: "proxy-has", reqId: msg.reqId }).catch(() => null);
      if (!r || !r.has) setTimeout(() => end(reject, Object.assign(new Error("tab reloaded"), { status: 0 })), 1000);
    };
    let sent = false;
    let timer = 0;
    const wait = () => (clearTimeout(timer), (timer = setTimeout(() => end(reject, Object.assign(new Error("timeout"), { status: 0 })), ms)));
    wait();
    chrome.runtime.onMessage.addListener(listener);
    chrome.tabs.onRemoved.addListener(gone);
    chrome.tabs.onUpdated.addListener(anew);
    toClaudeTab(tabId, { type: "proxy-ask", reqId: msg.reqId, to: originTab.id, prompt: msg.prompt, fullPrompt: msg.fullPrompt, convId: msg.convId || null, parentUuid: msg.parentUuid || null, image: msg.image || null, course: msg.course || null }).then(
      (r) => (r ? (sent = true) : end(reject, Object.assign(new Error("no Margin in that claude.ai tab"), { status: 0, noProxy: true, tabId })))
    );
  });
}

// Settings → "Clean up Margin's chats on Claude" (first it only counts: dry). Runs in a
// claude.ai tab, as you, like everything else Margin asks claude.ai.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // (only from Margin's own Settings, which can be the toolbar popup or a tab)
  if (!msg || msg.type !== "tidy-claude" || !String(sender.url || "").startsWith(chrome.runtime.getURL("src/popup.html"))) return;
  (async () => {
    const [origin] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
    let skip = null;
    for (let i = 0; i < 2; i++) {
      const tabId = await claudeTab(origin || { windowId: undefined, index: 0 }, skip);
      const r = await toClaudeTab(tabId, { type: "proxy-tidy", dry: !!msg.dry });
      if (r) return r;
      skip = tabId; // a claude.ai tab opened before Margin was installed: another one
    }
    return { error: "Margin couldn't reach claude.ai. Reload your claude.ai tab (or open claude.ai and sign in), then try again." };
  })()
    .catch((e) => ({ error: e.message || String(e) }))
    .then(reply);
  return true;
});

// ---------- a PDF, asked about with your Project ----------
// Your course is a Project in Claude or ChatGPT: its files, what you told it. A PDF is asked about in
// there. Margin remembers the Projects you've had open ("courses": the last used first), so none of
// them has to be open while you read. (Gemini has none. Nothing is remembered from a private window.)
const projectFor = (engine, course) => (engine === "chatgpt" && course && course.engine === engine ? cleanProject(engine, course.id) : null); // (typed into a tab)
const MOST_COURSES = 8; // per site
const courseKey = (c) => `${c.engine}:${(c.id.match(/^g-p-[0-9a-z]+/i) || [c.id])[0]}`; // (ChatGPT adds its name to it, or not)
const knownCourses = () => chrome.storage.local.get("courses").then((r) => (Array.isArray(r.courses) ? r.courses : []), () => []);
// (the last used of each)
const uniqueCourses = (list) => list.filter((c, i) => list.findIndex((x) => courseKey(x) === courseKey(c)) === i);
let noting = Promise.resolve(); // (one change at a time)
const changeCourses = (fn) =>
  (noting = noting
    .then(async () => {
      const was = await knownCourses();
      const now = uniqueCourses(fn(was)).filter((c, i, all) => all.slice(0, i).filter((x) => x.engine === c.engine).length < MOST_COURSES);
      if (JSON.stringify(now) !== JSON.stringify(was)) await chrome.storage.local.set({ courses: now });
    })
    .catch(() => {}));
const remember = (found) => found.length && changeCourses((was) => [...found, ...was].map((c) => ({ ...(was.find((w) => courseKey(w) === courseKey(c)) || {}), ...Object.fromEntries(Object.entries(c).filter(([, v]) => v != null)) })));
const forget = (c) => c && changeCourses((was) => was.filter((x) => courseKey(x) !== courseKey(c)));
// The Project a tab shows → { engine, id, name, conv }, or null
async function courseIn(t, ms = 6000) {
  const url = t.url || "";
  const engine = url.startsWith("https://claude.ai/") ? "claude" : url.startsWith("https://chatgpt.com/") ? "chatgpt" : null;
  let c = null;
  if (engine === "claude" && /^https:\/\/claude\.ai\/(project|chat)\/[0-9a-f-]{36}/i.test(url)) c = ((await Promise.race([toClaudeTab(t.id, { type: "proxy-course" }), new Promise((r) => setTimeout(r, ms))])) || {}).course;
  if (engine === "chatgpt") {
    const [, id, slug] = url.match(/^https:\/\/chatgpt\.com\/g\/(g-p-[0-9a-z]+(?:-([^/?#]+))?)(?:[/?#]|$)/i) || [];
    c = id && { id, name: slug ? slug.replace(/-+/g, " ").replace(/^./, (x) => x.toUpperCase()) : null, conv: null };
  }
  return c && cleanProject(engine, c.id) ? { engine, id: c.id, name: c.name || null, conv: c.conv || null } : null;
}
const ownTabs = () => new Set(Object.values(state).map((st) => st.workerTabId));
// You opened a chat or a Project: if it's one of a Project, that's remembered. (Each address once.)
const lookedAt = new Map(); // tab -> address
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  const url = tab.url || "";
  if (tab.incognito || !(info.url || info.status === "complete") || !/^https:\/\/(claude\.ai\/(project|chat)\/|chatgpt\.com\/g\/g-p-)/.test(url) || lookedAt.get(tabId) === url) return;
  lookedAt.set(tabId, url);
  setTimeout(async () => {
    await loadState;
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t || t.url !== url || ownTabs().has(tabId)) return;
    const c = await courseIn(t).catch(() => null);
    if (c) await remember([c]);
  }, 2500); // (the page comes first)
});
chrome.tabs.onRemoved.addListener((id) => lookedAt.delete(id));
// → { engine: the assistant that answers, engines: the ones that may, list: your Projects (open: in a tab now) }
async function openCourses(priv) {
  const engine = await pageEngine();
  const { pageEngine: pick } = await chrome.storage.local.get("pageEngine").catch(() => ({}));
  const engines = ["claude", "chatgpt"].filter((e) => (pick && pick !== "auto" ? e === pick : true)); // (you chose one in Settings: only that one)
  if (!engines.length) return { engine, engines, list: [] };
  await loadState;
  const own = ownTabs();
  const tabs = (await chrome.tabs.query({ url: engines.map((e) => `${new URL(URLS[e]).origin}/*`) }).catch(() => []))
    .filter((t) => !own.has(t.id) && !t.discarded && !!t.incognito === !!priv)
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    .slice(0, 6);
  const open = uniqueCourses((await Promise.all(tabs.map((t) => courseIn(t, 2000).catch(() => null)))).filter(Boolean));
  if (!priv) await remember(open);
  const known = priv ? [] : (await knownCourses()).filter((c) => engines.includes(c.engine));
  const full = (c) => ({ ...c, name: c.name || (known.find((k) => courseKey(k) === courseKey(c)) || {}).name || null });
  return { engine, engines, list: uniqueCourses([...open.map((c) => ({ ...full(c), open: true })), ...known]) };
}
// Who answers about a PDF: the one its Project is in, unless you chose another in Settings.
async function engineFor(course) {
  const { pageEngine: pick } = await chrome.storage.local.get("pageEngine").catch(() => ({}));
  return course && /^(claude|chatgpt)$/.test(course.engine) && cleanProject(course.engine, course.id) && (!pick || pick === "auto" || pick === course.engine) ? course.engine : pageEngine();
}

let pageApiBrokenUntil = 0;
// On a website the question box is open (sure: you're typing, or about to tap a quick question):
// get what the answer needs ready meanwhile, so it doesn't start loading only when you press
// Enter. A double-click alone may just be a word you're selecting: it never opens a tab.
async function pageWarm(sure, originTab, course) {
  const engine = await engineFor(course);
  await loadState;
  if (engine !== "claude" || Date.now() < pageApiBrokenUntil) return warm({ soft: !sure, project: projectFor(engine, course) }, originTab, engine);
  const there = (await tabAlive((state.claude || {}).workerTabId)) || (await chrome.tabs.query({ url: "https://claude.ai/*" }).catch(() => [])).some((t) => !t.discarded && t.status === "complete");
  if (!sure && !there) return;
  chrome.alarms.create("helper-idle", { delayInMinutes: IDLE_MINUTES });
  await toClaudeTab(await claudeTab(originTab), { type: "proxy-warm" });
}
// The connection dropped while the AI was asked. A short drop is waited out, a longer one is said:
// a question typed into a background tab wouldn't get anywhere either.
const NO_NET = "You were offline."; // (the note asks again by itself: page.js)
const answers = (engine) => fetch(new URL("/favicon.ico", URLS[engine]), { method: "HEAD", cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(4000) }).then(() => true, () => false); // prettier-ignore
async function backOnline(engine) {
  for (const until = Date.now() + 20e3; ; await new Promise((r) => setTimeout(r, 1000))) {
    if (await answers(engine)) return;
    if (navigator.onLine === false || Date.now() > until) throw new Error(NO_NET);
  }
}
// pick: the assistant to ask (else the one for websites); ms: how long Claude's tab may stay silent
async function pageAsk(msg, originTab, pick, ms) {
  const engine = URLS[pick] ? pick : await engineFor(msg.course);
  if (msg.course && (msg.course.engine !== engine || !cleanProject(engine, msg.course.id))) msg = { ...msg, course: null, fullPrompt: msg.fullPrompt.split(msg.course.say).join("") };
  chrome.alarms.create("helper-idle", { delayInMinutes: IDLE_MINUTES });
  if (engine === "claude" && Date.now() >= pageApiBrokenUntil) {
    let skip = null;
    let best = ""; // the most any try got
    for (let i = 0; i < 2; i++) {
      try {
        const tabId = await claudeTab(originTab, skip);
        return await askViaProxy(msg, originTab, tabId, ms);
      } catch (e) {
        if (e.partial && e.partial.length > best.length) best = e.partial;
        if (e.status === 429) throw new Error(/usage limit/.test(e.message) ? e.message : "You've hit your Claude usage limit for now. Try again later."); // (with when it resets: claude-api.js)
        if (e.status === 409) throw e; // every side chat is busy answering: not a broken API
        if (e.status === 413) throw new Error(msg.image ? "That picture is too big for Claude. Try a smaller one." : "That's too much text to ask about at once. Highlight a shorter part.");
        // claude.ai wouldn't take the picture: ask in the claude.ai tab instead, pasting the
        // picture into its chat box like you would (its API itself still works)
        if (e.noUpload) break;
        if (e.noProxy) {
          skip = e.tabId; // a claude.ai tab opened before Margin was installed: try another
          continue;
        }
        if (e.status === 401) throw new Error("Log in to claude.ai in this browser, then try again.");
        if (e.status >= 500 || !e.status) {
          if (!e.status) await backOnline(engine);
          if (i === 0) {
            relay(originTab.id, { type: "gpt-progress", reqId: msg.reqId, step: "again" });
            continue; // busy or the network blinked: once more
          }
          // both broke off half-way: the note keeps the most it got, and says so
          if (best) return relay(originTab.id, { type: "gpt-progress", reqId: msg.reqId, done: true, cutOff: true, text: best, engine: "claude" });
          break;
        }
        pageApiBrokenUntil = Date.now() + 5 * 60e3; // claude.ai's API changed: type for a while
        break;
      }
    }
  }
  // Type the question into a background tab of the site, like a person would, in the same
  // lanes as notes on the chat sites. (The whole question every time: a website note doesn't
  // keep a chat in that tab.)
  const typeIt = () => inLane({ reqId: msg.reqId, key: `page:${msg.key}:${msg.reqId}`, prompt: msg.fullPrompt, fullPrompt: msg.fullPrompt, project: projectFor(engine, msg.course), image: msg.image || null }, originTab, engine);
  try {
    await typeIt();
  } catch (e) {
    if (!e.unopened && (await answers(engine))) throw e;
    await backOnline(engine);
    await typeIt();
  }
}

// ---------- a picture you asked about, ready to send ----------
// Fetched here, with Margin's access to websites, so a picture from another site (which the
// page may show but not read) still comes along. Scaled down to at most 1568 px on its long
// side and 5 MB; JPEG, PNG, GIF and WebP stay as they are when they already fit.
const PIC_SIDE = 1568;
const PIC_BYTES = 5 * 1024 * 1024;
const PIC_TYPES = /^image\/(jpeg|png|gif|webp)$/;
async function dataUrlOf(blob) {
  const u8 = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(s)}`;
}
async function fetchPicture(src) {
  if (!/^https?:\/\//i.test(src || "")) throw new Error("not a web address");
  const res = await fetch(src, { credentials: "include", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`the site answered ${res.status}`);
  const blob = await res.blob();
  if (!/^image\//.test(blob.type) || /svg/.test(blob.type)) throw new Error(`not a picture Margin can send (${blob.type})`);
  if (blob.size > 40 * 1024 * 1024) throw new Error("too big");
  const bmp = await createImageBitmap(blob);
  try {
    const small = (side, type, q) => {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
      const g = c.getContext("2d");
      if (type === "image/jpeg") {
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
      }
      g.drawImage(bmp, 0, 0, c.width, c.height);
      return c.convertToBlob({ type, quality: q }).then((b) => ({ b, w: c.width, h: c.height }));
    };
    let out;
    if (PIC_TYPES.test(blob.type) && blob.size <= PIC_BYTES && Math.max(bmp.width, bmp.height) <= PIC_SIDE) out = { b: blob, w: bmp.width, h: bmp.height };
    else {
      out = await small(PIC_SIDE, blob.type === "image/png" || blob.type === "image/gif" ? "image/png" : "image/jpeg", 0.9);
      for (let side = PIC_SIDE * 0.75; out.b.size > PIC_BYTES && side > 300; side *= 0.75) out = await small(side, "image/jpeg", 0.85);
    }
    const thumb = await small(220, "image/jpeg", 0.72);
    return { data: await dataUrlOf(out.b), type: out.b.type, w: out.w, h: out.h, thumb: await dataUrlOf(thumb.b) };
  } finally {
    bmp.close();
  }
}
// Formulas in website notes: KaTeX goes into a page only once a note there has a formula, into
// Margin's own space (the page can't see it). Its style and fonts go along as data, so the page
// itself never loads Margin's files (they aren't open to websites, which can't tell Margin is there).
let mathKit = null;
async function mathFiles() {
  if (mathKit) return mathKit;
  const file = (f) => fetch(chrome.runtime.getURL(`vendor/katex/${f}`));
  const css = await (await file("katex.min.css")).text();
  const fonts = [];
  for (const rule of css.match(/@font-face\{[^}]*\}/g) || []) {
    const family = /font-family:\s*([^;]+)/.exec(rule);
    const name = /fonts\/([\w-]+\.woff2)/.exec(rule);
    if (!family || !name) continue;
    const b = await (await file(`fonts/${name[1]}`)).blob();
    fonts.push({
      family: family[1].trim().replace(/["']/g, ""),
      style: (/font-style:\s*([^;]+)/.exec(rule) || [0, "normal"])[1].trim(),
      weight: (/font-weight:\s*([^;]+)/.exec(rule) || [0, "400"])[1].trim(),
      data: (await dataUrlOf(b)).split(",")[1],
    });
  }
  return (mathKit = { css: css.replace(/@font-face\{[^}]*\}/g, ""), fonts });
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "page-math" || !sender.tab) return;
  // (Margin's own PDF viewer loads KaTeX itself, and needs only its style and fonts)
  const own = String(sender.url).startsWith(chrome.runtime.getURL(""));
  (own ? Promise.resolve() : chrome.scripting.executeScript({ target: { tabId: sender.tab.id, frameIds: [sender.frameId || 0] }, files: ["vendor/katex/katex.min.js", "vendor/katex/contrib/mhchem.min.js"] }))
    .then(mathFiles)
    .then(reply, (e) => reply({ error: String((e && e.message) || e) }));
  return true;
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== "page-picture" || !sender.tab) return;
  fetchPicture(msg.src).then(reply, (e) => reply({ error: String((e && e.message) || e) }));
  return true;
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !sender.tab) return;
  if (msg.type === "page-ask") {
    const origin = sender.tab;
    reply({ queued: true, engine: null });
    return void loadLately.then(() => {
      if (haveIt(msg, origin.id)) return;
      if (globalThis.MarginUsage) usageWrite((u) => MarginUsage.add(u, {})); // a question on a website: a day you used Margin
      onItsWay.add(msg.reqId);
      const stopBeat = heartbeat(origin.id, msg.reqId);
      // (Claude answers through its web API in parallel; typed questions wait for a free lane.)
      pageAsk(msg, origin)
        .catch((e) => relay(origin.id, { type: "gpt-progress", reqId: msg.reqId, error: e.message || String(e) }))
        .finally(() => (onItsWay.delete(msg.reqId), stopBeat()));
    });
  }
  if (msg.type === "page-warm") return void pageWarm(!!msg.sure, sender.tab, msg.course).catch(() => {}); // (if it can't, the question itself will say why)
  if (msg.type === "course-gone") return void forget(msg.course); // (deleted, or of another login. Open it again and it's back)
  if (msg.type === "page-courses") {
    openCourses(!!sender.tab.incognito).then(reply, () => reply({ engines: [], list: [] }));
    return true;
  }
  if (msg.type === "page-engine") {
    pageEngine().then((engine) => reply({ engine, name: NAMES[engine] }));
    return true;
  }
});

// ---------- "to revise": how many notes are due, on Margin's icon ----------
// The same rule as Revise in the notes list (content.js isDue): red, amber and unsorted notes
// with an answer are due; a green one again after 1, 3, 7, 21, then 60 days of getting it right.
const SPACING = [1, 3, 7, 21, 60];
function noteDue(n, now) {
  if (!n || !Array.isArray(n.turns) || !n.turns.some((t) => t && t.a)) return false;
  if (n.level !== "got") return true;
  const tests = Array.isArray(n.tests) ? n.tests : [];
  let streak = 0;
  for (let i = tests.length - 1; i >= 0 && tests[i] && tests[i].ok; i--) streak++;
  const last = tests.length ? tests[tests.length - 1].at : n.gotAt || n.createdAt || 0;
  return now - last >= SPACING[Math.min(Math.max(streak, 1), SPACING.length) - 1] * 864e5;
}
const CHAT_NAMES = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };
async function dueChats() {
  const all = await chrome.storage.local.get(null).catch(() => ({}));
  const now = Date.now();
  const out = [];
  for (const [key, v] of Object.entries(all)) {
    const m = key.match(/^margin:(claude|chatgpt|gemini):(.+)$/);
    if (!m || !v || !Array.isArray(v.notes)) continue;
    const due = v.notes.filter((n) => noteDue(n, now)).length;
    if (due) out.push({ key, site: m[1], siteName: CHAT_NAMES[m[1]], title: v.chatTitle || "Untitled chat", url: v.url || null, updated: v.updated || 0, due });
  }
  return out.sort((a, b) => b.updated - a.updated);
}
async function updateBadge() {
  if (!chrome.action || !chrome.action.setBadgeText) return;
  const r = await chrome.storage.local.get(["dueBadge", "studyMode", "studyPick"]).catch(() => ({}));
  const total = r.dueBadge === false || !globalThis.MarginStudy.mode(r).quiz ? 0 : (await dueChats()).reduce((a, c) => a + c.due, 0);
  chrome.action.setBadgeText({ text: total ? (total > 99 ? "99+" : String(total)) : "" }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ color: "#c96442" }).catch(() => {});
  if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ color: "#ffffff" }).catch(() => {});
  chrome.action.setTitle({ title: total ? `Margin · ${total} note${total === 1 ? "" : "s"} to revise` : "Margin" }).catch(() => {});
}
let badgeTimer = 0;
const badgeSoon = () => {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(updateBadge, 1500);
};
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && Object.keys(ch).some((k) => k.startsWith("margin:") || k === "dueBadge" || k === "studyMode" || k === "studyPick")) badgeSoon();
});
chrome.alarms.create("due-check", { periodInMinutes: 60 }); // green notes fall due as time passes
chrome.alarms.onAlarm.addListener((a) => a.name === "due-check" && updateBadge());
updateBadge();
// The toolbar popup lists the chats with notes to revise; one tap opens that chat and starts Revise.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !String(sender.url || "").startsWith(chrome.runtime.getURL("src/popup.html"))) return;
  if (msg.type === "due-chats") {
    dueChats().then(reply, () => reply([]));
    return true;
  }
  if (msg.type === "revise-chat" && msg.key && /^https:\/\/(claude\.ai|chatgpt\.com|gemini\.google\.com)\//.test(msg.url || "")) {
    (async () => {
      await chrome.storage.local.set({ reviseOnOpen: { key: msg.key, at: Date.now() } });
      // that chat open already? (its tab answers: Margin can't read tab addresses itself)
      const tabs = await chrome.tabs.query({}).catch(() => []);
      const asks = tabs.map((t) => chrome.tabs.sendMessage(t.id, { type: "margin-revise", key: msg.key }).then((r) => (r && r.here ? t : null), () => null));
      const open = (await Promise.all(asks)).find(Boolean);
      if (open) {
        await chrome.tabs.update(open.id, { active: true });
        await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
      } else await chrome.tabs.create({ url: msg.url });
    })().then(() => reply(true), () => reply(false));
    return true;
  }
});

// Share findings (src/share.html): a chat's notes (notes list → Share), or a session's or a
// folder's (your notes page → Share findings), as a short summary for others, next to the tab you're in.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== "open-share" || !sender.tab) return;
  const ok = (s) => typeof s === "string" && s.length > 0 && s.length <= 1200;
  const what = ok(msg.session) ? `session=${msg.session}` : ok(msg.folder) ? `folder=${msg.folder}` : ok(msg.key) && /^margin(:(claude|chatgpt|gemini):|-web:)/.test(msg.key) ? msg.key : "";
  if (what) beside(chrome.runtime.getURL(`src/share.html#${encodeURIComponent(what)}`), sender.tab).catch(() => {});
});
// The study sheet (notes list → Study sheet): this chat's notes on one printable page, next to it.
// From your notes page: a session's or a folder's, from every chat.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== "open-sheet" || !sender.tab) return;
  const ok = (s) => typeof s === "string" && s.length > 0 && s.length <= 1200;
  const what = ok(msg.session) ? `session=${msg.session}` : ok(msg.folder) ? `folder=${msg.folder}` : /^margin:(claude|chatgpt|gemini):/.test(msg.key || "") ? msg.key : "";
  if (!what) return;
  beside(chrome.runtime.getURL(`src/sheet.html#${encodeURIComponent(what)}`), sender.tab).catch(() => {});
});
