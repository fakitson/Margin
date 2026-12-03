// Ask Margin on any website, answered by claude.ai: this runs inside a claude.ai tab
// (one you have open, or Margin's own background tab) and asks claude.ai's web API
// from there, as you, exactly like a note on claude.ai does. The website you were
// reading never talks to claude.ai itself; Margin's background part passes the
// question here and the answer back.
(() => {
  if (window !== window.top || window.__marginProxy) return;
  window.__marginProxy = true;
  const API = window.MarginClaude;
  if (!API) return;

  // Every question goes into ONE side chat ("✎ Margin notes"), shared with the notes you
  // make on claude.ai outside a project, each question its own branch: no history clutter.
  const SHARED = "sideChats";
  let making = null;
  async function sideChat(fresh) {
    const r = await chrome.storage.local.get(SHARED).catch(() => ({}));
    const all = r[SHARED] || {};
    if (!fresh && all._) return all._;
    if (!making)
      making = (async () => {
        const id = await API.createConversation("✎ Margin notes");
        const now = (await chrome.storage.local.get(SHARED).catch(() => ({})))[SHARED] || {};
        await chrome.storage.local.set({ [SHARED]: { ...now, _: id } }).catch(() => {});
        return id;
      })().finally(() => (making = null));
    return making;
  }

  async function withModel(opts) {
    const { model } = await chrome.storage.local.get("model").catch(() => ({}));
    if (!model) return API.send(opts);
    try {
      return await API.send({ ...opts, model });
    } catch (e) {
      if (!(e.status >= 400 && e.status < 500) || [401, 403, 429].includes(e.status)) throw e;
      return API.send(opts); // claude.ai didn't take that model: your usual one
    }
  }

  async function run(m) {
    const post = (x) => chrome.runtime.sendMessage({ type: "proxy-progress", reqId: m.reqId, ...x }).catch(() => {});
    let last = 0;
    const onText = (t) => {
      // at most ~12 updates a second (the whole answer comes again at the end)
      const now = Date.now();
      if (now - last > 80) {
        last = now;
        post({ text: t });
      }
    };
    try {
      let res;
      const follow = m.convId && m.parentUuid;
      try {
        res = follow
          ? await withModel({ convId: m.convId, prompt: m.prompt, parentUuid: m.parentUuid, onText })
          : await withModel({ convId: await sideChat(false), prompt: m.fullPrompt, parentUuid: null, onText });
      } catch (e) {
        if (e.status !== 404) throw e;
        // the side chat was deleted on claude.ai: make a new one and ask with everything
        res = await withModel({ convId: await sideChat(true), prompt: m.fullPrompt, parentUuid: null, onText });
      }
      if (!res.text) throw Object.assign(new Error("empty answer"), { status: 502 });
      post({ done: true, text: res.text, convId: res.convId, uuid: res.assistantUuid, model: res.model || null });
    } catch (e) {
      post({ error: String((e && e.message) || e), status: (e && e.status) || 0 });
    }
  }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || m.type !== "proxy-ask") return;
    run(m);
    reply({ ok: true });
  });
})();
