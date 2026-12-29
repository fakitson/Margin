// Margin: talks to claude.ai exactly like the claude.ai web app does, from inside
// your own logged-in tab. No API key, no server, nothing leaves your browser
// except requests to claude.ai itself.
//
// NOTE: these are claude.ai's private web endpoints, not a public API. They can
// change without notice. Everything that depends on them lives in this file so
// a fix is one small PR.

(() => {
  const ROOT_PARENT = "00000000-0000-4000-8000-000000000000";
  // Firefox runs content-script fetches as the extension; content.fetch runs them as the page (with your login).
  // eslint-disable-next-line no-undef
  const fetch = typeof content !== "undefined" && content && content.fetch ? content.fetch.bind(content) : window.fetch.bind(window);
  let orgPromise = null;

  // claude.ai sometimes answers with a web page instead of data: its login page after you
  // log out, or a "checking your browser" page. Those become clear errors, never "Unexpected token <".
  const looksHtml = (t) => /^\s*(<!doctype|<html|<head|<body|<)/i.test(t || "");
  const isChallenge = (t) => /cf-chl|challenge-platform|just a moment|checking your browser|cf_clearance/i.test(t || "");
  function pageError(res, body) {
    const login = (res && res.redirected && /\/(login|logout|auth)/i.test(res.url || "")) || /log ?in|sign ?in/i.test(String(body).slice(0, 4000));
    const challenge = isChallenge(body);
    const e = new Error(challenge ? "claude.ai is checking this browser" : login ? "claude.ai sent its login page" : "claude.ai sent a web page instead of an answer");
    e.status = challenge ? 403 : login ? 401 : 502;
    if (challenge) e.challenge = true;
    else if (!login) e.page = true;
    e.body = String(body || "").slice(0, 500);
    return e;
  }
  // "You've hit your limit" (429) is said in plain words, with when it ends: claude.ai's answer has it
  // ("resetsAt", in seconds). Always with the day when it isn't today: a note may be read later.
  function limitText(said) {
    const m = /resets_?at[^0-9]{0,6}(\d{4}-\d\d-\d\dT[\d:.]+Z?|\d{9,13})/i.exec(String(said || ""));
    const at = m ? (/T/.test(m[1]) ? Date.parse(m[1]) : Number(m[1]) * (m[1].length > 11 ? 1 : 1000)) : 0;
    const left = at - Date.now();
    if (!(left > 0 && left < 8 * 864e5)) return "You've hit your Claude usage limit for now. Try again later.";
    const d = new Date(at);
    const day = d.toDateString() === new Date().toDateString() ? "" : `on ${d.toLocaleDateString("en", { weekday: "long" })} `;
    return `You've hit your Claude usage limit for now. It resets ${day}at ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "\u00a0")}.`;
  }
  async function json(res) {
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const err = new Error(`claude.ai answered ${res.status}`);
      err.status = res.status;
      err.body = body.slice(0, 500);
      // the message claude.ai gave, so callers can tell "model not available" from "too long"
      try {
        const j = JSON.parse(body);
        const m = (j && j.error && (j.error.message || j.error.type)) || (j && j.detail) || "";
        if (m) err.detail = String(typeof m === "string" ? m : JSON.stringify(m)).slice(0, 300);
      } catch {
        if (isChallenge(body)) err.challenge = true;
      }
      if (res.status === 429) err.message = limitText(body);
      // logged out, or switched account: look the organization up again next time
      if (res.status === 401 || res.status === 403) orgPromise = null;
      throw err;
    }
    const body = await res.text();
    try {
      return JSON.parse(body);
    } catch {
      const e = looksHtml(body) ? pageError(res, body) : Object.assign(new Error("claude.ai sent something Margin can't read"), { status: 502 });
      if (e.status === 401 || e.status === 403) orgPromise = null;
      throw e;
    }
  }

  // How long claude.ai may take. Without an end, a request that never answers leaves a note on its
  // dots for ever.
  const LIMITS = {
    readMs: 10000, // what an answer needs: your organization, a side chat
    extraMs: 4000, // what it can do without: the list of your chats, the id of an answer that's there
    projectMs: 8000, // ...and your chat's Project, whose files do matter (it's looked up while you type)
    copyMs: 30000, // the whole chat, which can be long (no question waits for it: content.js)
    uploadMs: 60000, // a picture
    firstMs: 60000, // the first word of an answer
    idleMs: 120000, // the next bit of one that has begun: Claude may think or search in between
    pingsMs: 300000, // nothing but signs of life
  };
  const tooLate = () => Object.assign(new Error("timeout: claude.ai stopped answering"), { status: 0, timeout: true });
  // One request, read to its end within its time.
  async function call(url, init, ms = LIMITS.readMs, read = json) {
    const ctl = new AbortController();
    let timer = 0;
    const end = new Promise((_, no) => (timer = setTimeout(() => (no(tooLate()), ctl.abort()), ms)));
    try {
      return await Promise.race([fetch(url, { credentials: "include", ...init, signal: ctl.signal }).then(read), end]);
    } finally {
      clearTimeout(timer);
    }
  }

  // The organization claude.ai has you in. You can switch organization in another tab:
  // claude.ai's lastActiveOrg cookie then names another one, so it's checked every time.
  let orgList = null; // uuids of your organizations, from the last lookup
  let orgChosen = null;
  const cookieOrg = () => {
    const m = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  };
  function getOrgId() {
    const want = cookieOrg();
    if (orgPromise && orgChosen && want && want !== orgChosen) {
      if (orgList && orgList.includes(want)) {
        orgChosen = want;
        orgPromise = Promise.resolve(want);
      } else orgPromise = null; // an organization Margin hasn't seen: look them up again
    }
    if (!orgPromise) {
      orgPromise = call("/api/organizations")
        .then((list) => {
          // (should claude.ai wrap that list in something one day, it's still in there)
          const orgs = Array.isArray(list) ? list : Object.values(list || {}).find(Array.isArray) || [];
          if (!orgs.length && !Array.isArray(list)) throw Object.assign(new Error("claude.ai sent something Margin can't read"), { status: 422 });
          if (!orgs.length) throw Object.assign(new Error("No claude.ai organization found. Are you logged in?"), { status: 401 });
          orgList = orgs.map((o) => o.uuid);
          const cookie = cookieOrg();
          const active = cookie && orgs.find((o) => o.uuid === cookie);
          const chatOrg = orgs.find((o) => (o.capabilities || []).includes("chat"));
          return (orgChosen = (active || chatOrg || orgs[0]).uuid);
        })
        .catch((e) => {
          orgPromise = null;
          throw e;
        });
    }
    return orgPromise;
  }

  // projectUuid: put the new chat in that Claude Project. If claude.ai refuses
  // that (4xx), use one outside the project instead (the one of that name you already have,
  // with reuse): an answer matters more than tidiness.
  // reuse: if you already have a chat of that name there, that one (see findConversation).
  // strict: in that Project or not at all (id: null).
  // detail: answer { id, inProject, incognito } instead of just the id, so the caller can tell.
  // incognito (outside a Project): an incognito chat, which claude.ai keeps out of your chat
  // list, so Margin's side chats don't clutter it. (Not in a Project: there the side chat sits
  // with the course, and must, for the notes to use the Project's files.) If claude.ai won't
  // make one (4xx), a normal chat as before (with reuse, the one you already have).
  async function createConversation(name, { projectUuid, reuse, detail, incognito, strict } = {}) {
    const id = await createConversation0(name, { projectUuid, reuse, incognito, strict });
    return detail ? id : id.id;
  }
  async function createConversation0(name, { projectUuid, reuse, incognito, strict }) {
    if (incognito && !projectUuid) {
      try {
        const made = await makeChat(name, null, true);
        if (made.incognito) rememberIncognito(made.id);
        return { id: made.id, inProject: false, incognito: made.incognito };
      } catch (e) {
        if (!(e.status >= 400 && e.status < 500)) throw e;
      }
    }
    if (reuse) {
      const had = await findConversation(name, projectUuid);
      if (had) return { id: had, inProject: !!projectUuid };
    }
    const make = (project) => makeChat(name, project, false).then((m) => m.id);
    if (!projectUuid) return { id: await make(null), inProject: false };
    try {
      return { id: await make(projectUuid), inProject: true };
    } catch (e) {
      if (!(e.status >= 400 && e.status < 500)) throw e;
      if (strict) return { id: null, inProject: false };
      const had = reuse ? await findConversation(name, null) : null;
      return { id: had || (await make(null)), inProject: false };
    }
  }

  async function makeChat(name, project, incognito) {
    const org = await getOrgId();
    const uuid = crypto.randomUUID();
    const conv = await call(`/api/organizations/${org}/chat_conversations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uuid, name, ...(project ? { project_uuid: project } : {}), ...(incognito ? { is_temporary: true } : {}) }),
    });
    recent = null; // the list from before doesn't have this chat yet
    // (claude.ai says whether it made it incognito; if it doesn't say, it took the request)
    return { id: (conv && conv.uuid) || uuid, incognito: !!incognito && !(conv && conv.is_temporary === false) };
  }
  // Incognito side chats, remembered so a note answered in one doesn't offer ↗ (claude.ai keeps
  // them out of your chat list, and may not open them later). Kept on this device.
  const INCOGNITO = "sideIncognito";
  const incognitoIds = new Set();
  const chromeStore = globalThis.chrome && chrome.storage ? chrome.storage : null;
  if (chromeStore) chromeStore.local.get(INCOGNITO).then((r) => (r[INCOGNITO] || []).forEach((id) => incognitoIds.add(id))).catch(() => {});
  if (chromeStore) chromeStore.onChanged.addListener((ch, area) => area === "local" && ch[INCOGNITO] && (ch[INCOGNITO].newValue || []).forEach((id) => incognitoIds.add(id)));
  function rememberIncognito(id) {
    incognitoIds.add(id);
    if (chromeStore) chromeStore.local.get(INCOGNITO).then((r) => chromeStore.local.set({ [INCOGNITO]: [...new Set([...(r[INCOGNITO] || []), id])].slice(-50) })).catch(() => {});
  }
  const isIncognito = (id) => !!id && incognitoIds.has(id);

  // Your newest chat with exactly that name, in that Project (or in none); null if there isn't
  // one or the list can't be read. So Margin on your other computer, or Margin installed
  // again, reuses your "✎ Margin notes" instead of making another one.
  async function findConversation(name, projectUuid) {
    try {
      const all = await recentConversations();
      const hit = all
        .filter((c) => c && c.uuid && c.name === name && (c.project_uuid || (c.project && c.project.uuid) || null) === (projectUuid || null))
        .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")))[0];
      return hit ? hit.uuid : null;
    } catch {
      return null;
    }
  }
  // Your newest 100 chats, kept for a few seconds. Margin can ask for them early (while
  // it still looks up which Project the chat is in), so the first note doesn't wait for
  // one lookup after the other.
  let recent = null; // { at, promise }
  function recentConversations() {
    if (recent && Date.now() - recent.at < 5000) return recent.promise;
    const promise = getOrgId()
      .then((org) => call(`/api/organizations/${org}/chat_conversations?limit=100`, {}, LIMITS.extraMs))
      .then((list) => (Array.isArray(list) ? list : Array.isArray(list && list.data) ? list.data : []));
    const mine = { at: Date.now(), promise };
    promise.catch(() => recent === mine && (recent = null));
    recent = mine;
    return promise;
  }

  async function getConversation(uuid) {
    const org = await getOrgId();
    return call(`/api/organizations/${org}/chat_conversations/${uuid}`);
  }

  // The Claude Project a chat belongs to, as { uuid, name }, or null. Undefined: claude.ai didn't
  // say, or not in time. Never throws: organising side chats must not get in the way of answers.
  const projectOf = (uuid) => Promise.race([lookUpProject(uuid), new Promise((r) => setTimeout(r, LIMITS.projectMs))]);
  async function lookUpProject(uuid) {
    try {
      // the full chat (usually already fetched while you typed) carries its project too
      let conv = await fullConv(uuid).catch(() => null);
      if (!conv || !("project_uuid" in conv || "project" in conv)) conv = await getConversation(uuid);
      const p = conv && typeof conv.project === "object" && conv.project ? conv.project : null;
      const id = (conv && conv.project_uuid) || (p && p.uuid);
      return id ? { uuid: String(id), name: (p && p.name) || null } : null;
    } catch {
      return undefined;
    }
  }

  // The answer just written, when the stream didn't say its id. The side chat is shared by
  // many notes, so the newest answer may be another note's: the one with this text wins.
  async function lastAssistantUuid(convId, text) {
    const org = await getOrgId();
    const conv = await call(`/api/organizations/${org}/chat_conversations/${convId}?tree=True&rendering_mode=messages`, {}, LIMITS.extraMs);
    const msgs = (conv.chat_messages || []).filter((m) => m.sender === "assistant");
    msgs.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const head = String(text || "").slice(0, 200);
    const textOf = (m) => (Array.isArray(m.content) ? m.content.filter((c) => c && c.type === "text").map((c) => c.text || "").join("\n\n") : m.text || "");
    const same = head ? msgs.filter((m) => textOf(m).startsWith(head)) : [];
    const pick = same.length ? same : msgs;
    return pick.length ? pick[pick.length - 1].uuid : null;
  }

  // Streams one message into a conversation. onText(fullTextSoFar) is called as
  // tokens arrive. Resolves with { text, assistantUuid }.
  // attachments: text files sent along with the message, like a file you drop into claude.ai
  // ([{ name, text }]); Claude reads them as part of the message.
  // A stream error claude.ai sent as an event, as an Error with an HTTP-like status,
  // so callers can tell "busy, try again" from "you've hit your limit".
  function streamError(ev) {
    const er = (ev && ev.error) || {};
    const kind = String(er.type || "");
    const e = new Error(er.message || kind || "claude.ai stream error");
    const said = `${kind} ${er.message || ""}`;
    e.status = /overloaded/i.test(kind) ? 529
      : /rate_limit/i.test(kind) ? 429
      : /too long|too large|too many tokens|exceeds?.{0,40}(context|limit|maximum)|context (window|length)|maximum context/i.test(said) ? 413
      : /permission|auth/i.test(kind) ? 403
      : /not_found/i.test(kind) ? 404
      : /invalid_request/i.test(kind) ? 400
      : 500;
    e.detail = String(er.message || "").slice(0, 300);
    if (e.status === 429) e.message = limitText(JSON.stringify(ev));
    return e;
  }

  // Server-sent events, split the way the spec says (\n\n, \r\n\r\n or \r\r between events).
  function sseParser(onData) {
    let buf = "";
    const flushEvent = (chunk) => {
      const data = chunk
        .split(/\r\n|\r|\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      if (data) onData(data);
    };
    return {
      push(text) {
        buf += text;
        let m;
        while ((m = /\r\n\r\n|\n\n|\r\r/.exec(buf))) {
          const chunk = buf.slice(0, m.index);
          buf = buf.slice(m.index + m[0].length);
          flushEvent(chunk);
        }
      },
      end() {
        if (buf.trim()) flushEvent(buf);
        buf = "";
      },
    };
  }

  // Streams one message into a conversation. onText(fullTextSoFar) is called as
  // tokens arrive, onStep("think" | "search") when Claude does that first. Resolves with
  // { text, assistantUuid, complete }.
  // attachments: text files sent along with the message, like a file you drop into claude.ai
  // ([{ name, text }]); Claude reads them as part of the message.
  // A reply that goes silent (LIMITS: a minute for its first word, then two between two bits) is
  // cut off with a "timeout" error, so the note can try again instead of spinning forever.
  // If it is cut off after some text arrived, the error carries that text as e.partial.
  async function send({ convId, prompt, parentUuid, onText, onStep, signal, attachments, files, model }) {
    const org = await getOrgId();
    const ctl = new AbortController();
    let why = null;
    const stop = (reason) => {
      if (!why) why = reason;
      ctl.abort();
    };
    const onOuterAbort = () => stop("cancelled");
    if (signal) {
      if (signal.aborted) stop("cancelled");
      else signal.addEventListener("abort", onOuterAbort, { once: true });
    }
    let began = false; // its first word is here (or Claude thinks or searches)
    let latest = Date.now(); // when the last bit of it came, not counting mere signs of life
    let timer = 0;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stop("timeout"), Math.min(began ? LIMITS.idleMs : LIMITS.firstMs, latest + LIMITS.pingsMs - Date.now()));
    };
    alive();

    let text = "";
    let assistantUuid = null;
    let usedModel = model || null;
    let stopped = false; // claude.ai said the message is complete
    let started = false; // a message_start came (today's stream format), so a message_stop should too
    let thought = false; // Claude was thinking (extended thinking), which isn't shown
    let step = ""; // what it's doing before it answers: "think", "search" (the note says so)
    const doing = (what) => what !== step && !text && ((step = what), onStep && onStep(what));
    const fail = (e) => {
      if (why === "timeout") {
        e = tooLate();
      } else if (why === "cancelled") {
        e = new Error("cancelled");
        e.status = 0;
        e.cancelled = true;
      }
      if (text) e.partial = text;
      return e;
    };

    try {
      let res = await fetch(`/api/organizations/${org}/chat_conversations/${convId}/completion`, {
        method: "POST",
        credentials: "include",
        signal: ctl.signal,
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({
          prompt,
          parent_message_uuid: parentUuid || ROOT_PARENT,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          locale: navigator.language || "en-US",
          attachments: (attachments || []).map((a) => ({
            file_name: a.name,
            file_type: "text/plain",
            file_size: new Blob([a.text]).size,
            extracted_content: a.text,
          })),
          files: Array.isArray(files) ? files : [],
          sync_sources: [],
          rendering_mode: "messages",
          ...(model ? { model } : {}),
        }),
      });
      alive();
      if (!res.ok) await json(res); // throws with status
      // a web page (login, "checking your browser") or a JSON error where the stream should be
      const type = String((res.headers && res.headers.get && res.headers.get("content-type")) || "");
      if (/html|json/i.test(type)) {
        const body = await res.text().catch(() => "");
        if (/html/i.test(type) || looksHtml(body)) throw pageError(res, body);
        let j = null;
        try {
          j = JSON.parse(body);
        } catch {}
        if (j && (j.error || j.type === "error")) throw streamError(j);
        if (!/^\s*(data:|event:)/m.test(body)) throw Object.assign(new Error("claude.ai sent something Margin can't read"), { status: 502 });
        // otherwise it's a stream after all, just labelled oddly: read it below
        res = new Response(body);
      }
      if (!res.body) throw Object.assign(new Error("claude.ai sent an empty reply"), { status: 502 });

      const handle = (data) => {
        let ev;
        try {
          ev = JSON.parse(data);
        } catch {
          return;
        }
        if (!ev || typeof ev !== "object") return;
        if (ev.type !== "ping" && ev.type !== "message_start") (began = true), (latest = Date.now());
        if (ev.type === "message_start" && ev.message) {
          started = true;
          assistantUuid = ev.message.uuid || assistantUuid;
          if (ev.message.model) usedModel = ev.message.model;
          return;
        } else if (ev.type === "content_block_delta" && ev.delta && /thinking|signature/i.test(String(ev.delta.type || ""))) {
          thought = true;
          doing("think");
          return;
        } else if (ev.type === "content_block_start" && ev.content_block && typeof ev.content_block === "object") {
          const { type, name } = ev.content_block;
          if (/thinking/i.test(String(type || ""))) doing("think");
          else if (/tool_use/i.test(String(type || "")) && /^web_?(search|fetch)/i.test(String(name || ""))) doing("search");
          return;
        } else if (ev.type === "content_block_delta" && ev.delta && typeof ev.delta.text === "string") {
          text += ev.delta.text;
        } else if (typeof ev.completion === "string") {
          text += ev.completion; // older stream format
          if (ev.stop_reason) stopped = true;
        } else if (ev.type === "message_stop" || (ev.type === "message_delta" && ev.delta && ev.delta.stop_reason)) {
          stopped = true;
          return;
        } else if (ev.type === "error" || ev.error) {
          throw streamError(ev);
        } else {
          return;
        }
        onText && onText(text);
      };

      const parser = sseParser(handle);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        parser.push(dec.decode(value, { stream: true }));
        alive();
      }
      parser.push(dec.decode());
      parser.end();
    } catch (e) {
      throw fail(e);
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onOuterAbort);
    }
    if (!text && thought) {
      // only thinking, no answer written (it ran out of room, or stopped while thinking)
      throw Object.assign(new Error("Claude only thought and didn't write an answer"), { status: 502, emptyAnswer: true });
    }
    if (!assistantUuid) {
      try {
        assistantUuid = await lastAssistantUuid(convId, text);
      } catch {
        /* follow-ups will start a fresh branch instead */
      }
    }
    // cutOff: the stream ended without claude.ai saying the answer was finished (a dropped
    // connection that closed cleanly); the caller decides whether to try again.
    return { text, assistantUuid, convId, model: usedModel, complete: stopped, cutOff: started && !stopped && !!text };
  }

  // The whole conversation as claude.ai stores it (the branch you're looking at),
  // including the text of files you attached: [{ role, text, files: [{ name, text }] }].
  // The whole chat, fetched once and reused for a few seconds (the transcript and
  // the project both come from it, and warm() starts it while you type your question).
  // maxAgeMs: how old a copy may be (Margin asks for a fresh one when the page shows new messages).
  const convCache = new Map(); // uuid -> { at, promise }
  function fullConv(uuid, maxAgeMs = 15000) {
    const c = convCache.get(uuid);
    if (c && Date.now() - c.at < maxAgeMs) return c.promise;
    const promise = getOrgId()
      .then((org) => call(`/api/organizations/${org}/chat_conversations/${uuid}?tree=True&rendering_mode=messages&render_all_tools=true`, {}, LIMITS.copyMs));
    promise.catch(() => convCache.delete(uuid));
    convCache.set(uuid, { at: Date.now(), promise });
    return promise;
  }
  // Get ready for a question about this chat (called when the question box opens).
  function warm(uuid, maxAgeMs) {
    getOrgId().catch(() => {});
    if (uuid) fullConv(uuid, maxAgeMs).catch(() => {});
  }

  async function transcript(uuid, maxAgeMs) {
    const conv = await fullConv(uuid, maxAgeMs);
    const all = conv.chat_messages || [];
    const byId = new Map(all.map((m) => [m.uuid, m]));
    let branch = [];
    for (let m = byId.get(conv.current_leaf_message_uuid); m; m = byId.get(m.parent_message_uuid)) branch.push(m);
    branch.reverse();
    if (!branch.length) branch = [...all].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    // Artifacts (code or a document Claude wrote in the side panel) as they stood at that point
    // of the chat: each create, rewrite or edit is followed, so a note sees what you saw.
    const arts = new Map(); // artifact id -> { title, lang, content }
    const artId = (c) => {
      const i = c && c.type === "tool_use" && c.input && typeof c.input === "object" ? c.input : null;
      if (!i) return null;
      if (typeof i.file_text === "string") return String(i.path || i.description || "file");
      return c.name === "artifacts" || (i.id && (typeof i.content === "string" || typeof i.new_str === "string")) ? String(i.id || i.title || "artifact") : null;
    };
    const lastChange = new Map(); // artifact id -> its last block (that one shows the whole thing)
    for (const m of branch) for (const c of Array.isArray(m.content) ? m.content : []) if (artId(c)) lastChange.set(artId(c), c);
    const block = (c) => {
      if (!c) return "";
      if (c.type === "text") return c.text || "";
      if (c.type !== "tool_use" || !c.input || typeof c.input !== "object") return "";
      const i = c.input;
      if (/search/i.test(String(c.name || "")) && typeof i.query === "string") return `[You searched the web for: ${i.query}]`;
      const file = typeof i.file_text === "string" ? { title: i.path || i.description || "file", content: i.file_text } : null;
      if (!file && !(c.name === "artifacts" || (i.id && (typeof i.content === "string" || typeof i.new_str === "string")))) return "";
      const id = artId(c);
      const was = arts.get(id) || { title: "", lang: "", content: "" };
      let now = file || { ...was };
      if (!file) {
        if (typeof i.content === "string" && (i.command === "create" || i.command === "rewrite" || !i.command)) now = { ...now, content: i.content };
        else if (i.command === "update" && typeof i.old_str === "string" && typeof i.new_str === "string") now = { ...now, content: now.content.replace(i.old_str, () => i.new_str) };
        if (i.title) now.title = i.title;
        if (i.language || i.type) now.lang = String(i.language || (/react/.test(i.type) ? "jsx" : /html/.test(i.type) ? "html" : /svg/.test(i.type) ? "svg" : /mermaid/.test(i.type) ? "mermaid" : /code/.test(i.type) ? "" : "markdown"));
      }
      arts.set(id, now);
      if (!now.content) return "";
      const short = (t) => (t.length > 300 ? `${t.slice(0, 300)}…` : t);
      if (!file && i.command === "update" && lastChange.get(id) !== c) return `[Artifact "${now.title || "untitled"}" edited: "${short(i.old_str)}" → "${short(i.new_str)}"]`;
      const body = now.content.length > 30000 ? `${now.content.slice(0, 30000)}\n[…]` : now.content;
      return `[Artifact: ${now.title || "untitled"}]\n\`\`\`${now.lang || ""}\n${body}\n\`\`\``;
    };
    const textOf = (m) =>
      Array.isArray(m.content) && m.content.length ? m.content.map(block).filter(Boolean).join("\n\n") : m.text || "";
    // Pictures and PDFs you uploaded: claude.ai keeps them as files a new message can point to.
    const mediaOf = (m) => {
      const list = Array.isArray(m.files_v2) && m.files_v2.length ? m.files_v2 : Array.isArray(m.files) ? m.files : [];
      return list
        .filter((f) => f && (f.file_uuid || f.uuid))
        .map((f) => ({ uuid: f.file_uuid || f.uuid, name: f.file_name || "file", kind: f.file_kind === "image" || /^image\//.test(String(f.file_type || "")) ? "picture" : "file" }));
    };
    return branch.map((m) => ({
      role: m.sender === "assistant" ? "assistant" : "user",
      text: textOf(m),
      files: (m.attachments || []).filter((a) => a && a.extracted_content).map((a) => ({ name: a.file_name || "file", text: a.extracted_content })),
      media: mediaOf(m),
    }));
  }

  // Uploads a picture the way claude.ai's web app does when you paste one into its chat box,
  // and returns the file's id, which a message then points to (send({ files: [id] })).
  // image: { data: "data:image/…;base64,…", type, name }. claude.ai has moved this endpoint
  // before, so a few known places are tried in turn (the one that worked is tried first next
  // time): the long-standing /api/{org}/upload, the same under /api/organizations/, and the
  // newer per-chat upload (needs the chat's id). Each answers with the file's id (file_uuid).
  // Nothing worked: an error with noUpload, so the caller can paste the picture in by hand.
  let uploadFirst = 0;
  async function uploadFile(image, convId) {
    const org = await getOrgId();
    const [head, b64] = String((image && image.data) || "").split(",");
    const bin = atob(b64 || "");
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const type = (image && image.type) || (head.match(/data:([^;,]+)/) || [])[1] || "image/png";
    const blob = new Blob([u8], { type });
    const name = (image && image.name) || `picture.${type === "image/jpeg" ? "jpg" : type.split("/")[1] || "png"}`;
    const routes = [
      { url: `/api/${org}/upload`, org: true },
      { url: `/api/organizations/${org}/upload`, org: true },
      ...(convId ? [{ url: `/api/organizations/${org}/conversations/${convId}/wiggle/upload-file` }] : []),
    ];
    const order = [...routes.slice(uploadFirst), ...routes.slice(0, uploadFirst)];
    let last = null;
    for (const r of order) {
      try {
        const form = new FormData();
        form.append("file", blob, name);
        if (r.org) form.append("orgUuid", org);
        const j = await call(r.url, { method: "POST", body: form }, LIMITS.uploadMs);
        const f = (j && (j.file || j.data)) || {};
        const id = j && (j.file_uuid || j.uuid || j.file_id || f.file_uuid || f.uuid);
        if (id) {
          uploadFirst = Math.max(0, routes.indexOf(r));
          return String(id);
        }
        last = Object.assign(new Error("claude.ai didn't say which file it made"), { status: 502 });
      } catch (e) {
        if (e.status === 401 || e.status === 429) throw e; // logged out, or your limit: not the endpoint
        last = e;
        if (e.timeout) break; // (nor is it that)
      }
    }
    throw Object.assign(new Error(`claude.ai didn't take the picture${last ? ` (${last.message})` : ""}`), { status: 0, noUpload: true });
  }

  async function renameConversation(convId, name) {
    const org = await getOrgId();
    await fetch(`/api/organizations/${org}/chat_conversations/${convId}`, {
      method: "PUT",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => {});
  }

  // Every chat you have (newest first), page by page. Stops when a page brings nothing new
  // (in case claude.ai ignores "offset") or after 3,000.
  async function listConversations() {
    const org = await getOrgId();
    const seen = new Map();
    const LIMIT = 100;
    for (let offset = 0; offset < 3000; offset += LIMIT) {
      const list = await call(`/api/organizations/${org}/chat_conversations?limit=${LIMIT}&offset=${offset}`);
      const page = Array.isArray(list) ? list : Array.isArray(list && list.data) ? list.data : [];
      let fresh = 0;
      for (const c of page)
        if (c && c.uuid && !seen.has(c.uuid)) {
          seen.set(c.uuid, c);
          fresh++;
        }
      if (page.length < LIMIT || !fresh) break;
    }
    return [...seen.values()];
  }
  // Deletes one of your chats on claude.ai (gone already counts as done).
  async function deleteConversation(convId) {
    const org = await getOrgId();
    await call(`/api/organizations/${org}/chat_conversations/${convId}`, { method: "DELETE" }, LIMITS.readMs, (res) => res.ok || res.status === 404 || json(res));
    return true;
  }

  window.MarginClaude = { LIMITS, sseParser, getOrgId, createConversation, isIncognito, findConversation, recentConversations, listConversations, deleteConversation, getConversation, projectOf, transcript, warm, send, uploadFile, renameConversation, ROOT_PARENT };
})();
