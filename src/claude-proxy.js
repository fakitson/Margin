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
  // claude.ai writes one answer at a time per chat (it says 409 while busy), so while that
  // chat is busy a question goes to a spare one ("✎ Margin notes 2", "3"), the same spares
  // notes on claude.ai use: storage "sideChats" { "_i": main, "_i~1", "_i~2": spares }. They're
  // incognito chats, which claude.ai keeps out of your chat list ("_" was the normal one before).
  const SHARED = "sideChats";
  const SPARES = 2;
  // (a PDF you ask about with your Project: that Project's own side chats, the ones its chats' notes use)
  const slotOf = (n, project) => `${project || "_i"}${n ? `~${n}` : ""}`;
  const shut = new Set(); // Projects claude.ai wouldn't make a side chat in
  const making = new Map(); // slot -> promise
  async function sideChat(n, fresh, project) {
    const slot = slotOf(n, project);
    const r = await chrome.storage.local.get(SHARED).catch(() => ({}));
    const all = r[SHARED] || {};
    if (!fresh && all[slot]) return all[slot];
    if (!making.has(slot))
      making.set(slot, (async () => {
        // (a fresh one when the old one is gone; else yours from before, if claude.ai has it)
        const { id } = await API.createConversation(n ? `✎ Margin notes ${n + 1}` : "✎ Margin notes", { reuse: !fresh, detail: true, ...(project ? { projectUuid: project, strict: true } : { incognito: true }) });
        if (!id) return shut.add(project), null;
        const now = (await chrome.storage.local.get(SHARED).catch(() => ({})))[SHARED] || {};
        await chrome.storage.local.set({ [SHARED]: { ...now, [slot]: id } }).catch(() => {});
        return id;
      })().finally(() => making.delete(slot)));
    return making.get(slot);
  }
  const sending = new Map(); // conv id -> answers arriving from this tab
  const busyUntil = new Map(); // conv id -> time claude.ai last said it was busy (+20 s)
  const isBusy = (id) => (sending.get(id) || 0) > 0 || (busyUntil.get(id) || 0) > Date.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Asks in one chat, keeping count of what's arriving there.
  async function askIn(convId, opts) {
    sending.set(convId, (sending.get(convId) || 0) + 1);
    try {
      // a question about a picture: the picture is uploaded first and the message points to it
      if (opts.picture) {
        const { picture, without, ...rest } = opts;
        const files = await (without ? Promise.race([picture(convId), sleep(8000)]).catch((e) => { if (e.status === 401) throw e; }) : picture(convId)); // prettier-ignore
        opts = files ? { ...rest, files } : { ...rest, prompt: without() };
      }
      return await withModel({ ...opts, convId });
    } catch (e) {
      if (e.status === 409) busyUntil.set(convId, Date.now() + 20000);
      throw e;
    } finally {
      sending.set(convId, sending.get(convId) - 1);
    }
  }
  // A new question: the first side chat that isn't busy; if all are, it waits for one.
  const PATIENCE = 3 * 60e3;
  async function askFresh(opts, project) {
    for (let round = 0, till = Date.now() + PATIENCE; Date.now() < till; round++) {
      for (let n = 0; n <= SPARES; n++) {
        let id = await sideChat(n, false, project);
        if (!id) return null;
        if (isBusy(id)) continue;
        try {
          return await askIn(id, opts);
        } catch (e) {
          if (e.status === 404 && !e.partial) {
            // that side chat was deleted on claude.ai: make a new one there and ask again
            id = await sideChat(n, true, project);
            if (!id) return null;
            return await askIn(id, opts);
          }
          if (e.status !== 409) throw e; // busy (from another tab, say): try the next one
        }
      }
      opts.onStep("line");
      await sleep(Math.min(1500 * (round + 1), 6000));
      opts.onStep("ask");
    }
    throw Object.assign(new Error("Claude is still answering other notes. Try again in a moment."), { status: 409 });
  }

  const refused = new Set(); // models claude.ai didn't take: not tried again in this tab
  async function withModel(opts) {
    const model = globalThis.MarginModels.newest((await chrome.storage.local.get("model").catch(() => ({}))).model);
    if (!model || refused.has(model)) return API.send(opts);
    try {
      return await API.send({ ...opts, model });
    } catch (e) {
      // (a 403 is about your login, unless claude.ai says it's the model: not on your plan)
      if (!(e.status >= 400 && e.status < 500) || [401, 429].includes(e.status) || (e.status === 403 && !/model/i.test(e.detail || e.body || ""))) throw e;
      const res = await API.send(opts); // claude.ai didn't take that model: your usual one
      if (e.status === 403) refused.add(model);
      return res;
    }
  }

  // ---------- the Project you have open here, for the PDFs you read ----------
  // → { id, name, conv: the chat you have open in it }, or null
  async function courseHere() {
    const uuid = "([0-9a-f]{8}-[0-9a-f-]{27})";
    const page = location.pathname.match(new RegExp(`^/project/${uuid}`, "i"));
    if (page) return { id: page[1], name: document.title.replace(/\s*[-–|\\/]\s*Claude\s*$/i, "").trim() || null, conv: null };
    const chat = location.pathname.match(new RegExp(`^/chat/${uuid}`, "i"));
    const mine = chat && Object.values((await chrome.storage.local.get(SHARED).catch(() => ({})))[SHARED] || {}).includes(chat[1]); // (Margin's own)
    const p = chat && !mine && (await API.projectOf(chat[1]));
    return p ? { id: p.uuid, name: p.name, conv: chat[1] } : null;
  }
  // What was said in that chat, the end of it: "not on the formula sheet" often stands only there.
  const CHAT = 12000;
  async function saidIn(conv) {
    const shared = (await chrome.storage.local.get(SHARED).catch(() => ({})))[SHARED] || {};
    if (Object.values(shared).includes(conv)) return ""; // (Margin's own)
    const msgs = await Promise.race([API.transcript(conv, 60000), sleep(4000)]).catch(() => null);
    let left = CHAT;
    const out = [];
    for (const m of (msgs || []).slice().reverse()) {
      const t = String(m.text || "").trim();
      if (!t) continue;
      const line = `${m.role === "assistant" ? "You" : "Me"}: ${t.length > 3000 ? `${t.slice(0, 3000)}…` : t}`;
      if (line.length > left) break;
      left -= line.length;
      out.unshift(line);
    }
    return out.length ? `<my_open_chat>\nMy latest chat in this project (its end). Use it only where it helps with my question:\n${out.join("\n\n")}\n</my_open_chat>\n\n` : "";
  }

  const going = new Set(); // the questions being answered here (sent again, one of them isn't asked twice)
  async function run(m) {
    if (going.has(m.reqId)) return;
    going.add(m.reqId);
    const post = (x) => chrome.runtime.sendMessage({ type: "proxy-progress", reqId: m.reqId, to: m.to, ...x }).catch(() => {});
    let last = 0;
    const onText = (t) => {
      // at most ~12 updates a second (the whole answer comes again at the end)
      const now = Date.now();
      if (now - last > 80) {
        last = now;
        post({ text: t });
      }
    };
    const alive = setInterval(() => post({ alive: true }), 5000);
    const onStep = (step) => post({ step }); // what's being done for it, before its first words
    // (uploaded once per side chat tried: the upload may belong to that chat, so another chat
    // can't point to it)
    const uploaded = new Map();
    const picture =
      m.image && m.image.data
        ? (convId) => {
            if (!uploaded.has(convId)) uploaded.set(convId, API.uploadFile(m.image, convId).then((id) => [id]));
            return uploaded.get(convId);
          }
        : null;
    // (the slide a line is on: good to have, never worth a wait. If claude.ai won't take it, the question goes without)
    let left = false;
    const without = picture && m.image.extra && Array.isArray(m.image.swap) ? () => ((left = true), m.fullPrompt.split(m.image.swap[0]).join(m.image.swap[1])) : null;
    try {
      let res;
      const course = m.course && !shut.has(m.course.id) ? m.course : null;
      const outside = m.course ? m.fullPrompt.split(m.course.say).join("") : m.fullPrompt;
      const fresh = async () => {
        const asked = (text) => ({ prompt: text, parentUuid: null, onText, onStep, ...(picture ? { picture, without: without && (() => (without(), text.split(m.image.swap[0]).join(m.image.swap[1]))) } : {}) });
        const got = course && (await askFresh(asked((course.conv ? await saidIn(course.conv) : "") + m.fullPrompt), course.id));
        return got || { ...(await askFresh(asked(outside))), outside: !!m.course };
      };
      if (m.convId && m.parentUuid) {
        // a follow-up continues the note's own branch; if that chat is busy, wait for it a little
        for (let i = 0; ; i++) {
          try {
            res = await askIn(m.convId, { prompt: m.prompt, parentUuid: m.parentUuid, onText, onStep });
            break;
          } catch (e) {
            if (e.partial) throw e;
            if (e.status === 409 && i < 4) {
              onStep("line");
              await sleep(2000 * (i + 1));
              onStep("ask");
              continue;
            }
            if (e.status === 404) {
              res = await fresh(); // that chat or answer is gone: ask again with everything
              break;
            }
            throw e;
          }
        }
      } else res = await fresh();
      if (!res.text) throw Object.assign(new Error("empty answer"), { status: 502 });
      // the stream closed without claude.ai saying the answer was done: it broke off (asked once more: pageAsk)
      if (res.cutOff) throw Object.assign(new Error("cut off"), { status: 0, partial: res.text });
      going.delete(m.reqId);
      post({ done: true, text: res.text, convId: res.convId, uuid: res.assistantUuid, model: res.model || null, noPicture: left, outside: !!res.outside });
    } catch (e) {
      going.delete(m.reqId);
      post({ error: String((e && e.message) || e), status: (e && e.status) || 0, ...(e && e.noUpload ? { noUpload: true } : {}), ...(e && e.partial ? { partial: e.partial } : {}) });
    } finally {
      clearInterval(alive);
    }
  }

  // Settings → "Clean up Margin's chats on Claude": every "✎ Margin notes…" chat Margin made
  // over time (older versions made one per chat, "✎ Margin notes · topic", and each new
  // install made its own), except the ones Margin still uses: those this browser remembers,
  // and the newest of each ("✎ Margin notes", "2", "3") in each Project, the ones Margin on
  // your other computers picks up. Your notes keep their answers; nothing else is touched.
  // Once Margin's side chat outside a Project is incognito (slot "_i"), the normal ones it
  // used outside a Project before aren't in use any more: they go too.
  const OURS = /^✎ Margin notes(\s|$)/;
  const IN_USE = /^✎ Margin notes( [23])?$/;
  const projectOfChat = (c) => c.project_uuid || (c.project && c.project.uuid) || "";
  async function tidy(dry) {
    const ours = (await API.listConversations())
      .filter((c) => OURS.test(String(c.name || "")))
      .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
    const r = await chrome.storage.local.get(SHARED).catch(() => ({}));
    const shared = r[SHARED] || {};
    const incognitoNow = !!shared._i;
    const keep = new Set(Object.entries(shared).filter(([slot]) => !(incognitoNow && /^_(~|$)/.test(slot))).map(([, id]) => id));
    const newest = new Set();
    for (const c of ours) {
      const k = `${c.name}|${projectOfChat(c)}`;
      if (IN_USE.test(c.name) && !newest.has(k) && !(incognitoNow && !projectOfChat(c))) {
        newest.add(k);
        keep.add(c.uuid);
      }
    }
    const extra = ours.filter((c) => !keep.has(c.uuid));
    if (dry) return { found: ours.length, extra: extra.length };
    let deleted = 0;
    for (let i = 0; i < extra.length; i += 4)
      deleted += (await Promise.all(extra.slice(i, i + 4).map((c) => API.deleteConversation(c.uuid).then(() => 1, () => 0)))).reduce((a, b) => a + b, 0);
    return { found: ours.length, extra: extra.length, deleted };
  }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m && m.type === "proxy-tidy") {
      tidy(!!m.dry).then(reply, (e) => reply({ error: String((e && e.message) || e), status: (e && e.status) || 0 }));
      return true;
    }
    // you're writing a question on a website: have its side chat ready by the time you press Enter
    if (m && m.type === "proxy-warm") {
      // (ok once claude.ai answers as you: not on its login page, or while it checks your browser)
      API.getOrgId().then(() => (reply({ ok: true }), sideChat(0, false)), () => reply({ ok: false })).catch(() => {});
      return true;
    }
    if (m && m.type === "proxy-has") return void reply({ has: going.has(m.reqId) });
    if (m && m.type === "proxy-course") {
      courseHere().catch(() => null).then((course) => reply({ course }));
      return true;
    }
    if (!m || m.type !== "proxy-ask") return;
    run(m);
    reply({ ok: true });
  });
})();
