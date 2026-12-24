// The whole chat on ChatGPT, from ChatGPT itself. Its page holds only the messages near the screen
// (and starts with the last ones), so a note in a long chat would miss most of what was said. This
// reads the chat the way the page does: your own login, your own browser, nothing asked or changed.
// If ChatGPT answers in a way Margin doesn't know, what the page has shown is used instead (chat.js).
window.MarginChatGPT = (() => {
  // (Firefox: as the page, with your login. See claude-api.js.)
  // eslint-disable-next-line no-undef
  const ask = typeof content !== "undefined" && content && content.fetch ? content.fetch.bind(content) : (...a) => fetch(...a);
  const WAIT_MS = 10000;
  const PAGES = 6; // of 100 exchanges each: a longer chat goes without its beginning
  const odd = (why, status = 0) => Object.assign(new Error(`ChatGPT's copy of the chat: ${why}`), { status });

  async function get(path, headers) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), WAIT_MS);
    try {
      const res = await ask(path, { credentials: "include", headers, signal: stop.signal });
      const type = res.headers.get("content-type") || "";
      return { status: res.status, body: res.ok && /json/i.test(type) ? await res.json() : null };
    } finally {
      clearTimeout(timer);
    }
  }
  // The key the page itself uses. It stays in this page's memory: never saved, never sent anywhere else.
  let login = null; // { headers, until }
  async function key(fresh) {
    if (!fresh && login && Date.now() < login.until) return login.headers;
    const { status, body } = await get("/api/auth/session");
    if (!body || !body.accessToken) throw odd("no login", status);
    const account = body.account || {};
    login = { headers: { authorization: `Bearer ${body.accessToken}`, ...(account.id && account.structure && account.structure !== "personal" ? { "chatgpt-account-id": account.id } : {}) }, until: Date.now() + 5 * 60e3 };
    return login.headers;
  }
  async function read(path) {
    let r = await get(path, await key());
    if (r.status === 401) r = await get(path, await key(true)); // (the key had run out)
    return r;
  }

  // The messages of one page of the chat, oldest first. Newer: a plain list of the branch you see.
  // Older: a tree with every version of every message, read up from the last one.
  function listOf(body) {
    if (Array.isArray(body.messages)) return body.messages.map((m) => (m && m.message) || m).filter(Boolean);
    const tree = body.mapping;
    if (!tree || typeof tree !== "object") return null;
    const out = [];
    const seen = new Set();
    for (let n = tree[body.current_node]; n && !seen.has(n); n = tree[n.parent]) {
      seen.add(n);
      if (n.message) out.push(n.message);
    }
    return out.reverse();
  }
  async function all(id) {
    const list = [];
    const been = new Set(); // the messages it has
    const asked = new Set(); // …and the pages it asked for
    let before = "";
    for (let n = 0; n < PAGES; n++) {
      const q = `include_has_versions=true&num_turns=100${before ? `&before=${encodeURIComponent(before)}` : ""}`;
      let r = await read(`/backend-api/conversations/${id}?${q}`);
      if (!n && !r.body && r.status !== 429) r = await read(`/backend-api/conversation/${id}`);
      let page = r.body && listOf(r.body);
      // (older pages: some builds have them at an address of their own, and answer this one with the newest again)
      if (n && (!page || !page.length || (page.at(-1).id && been.has(page.at(-1).id)))) {
        r = await read(`/backend-api/conversations/${id}/messages?${q}`);
        page = r.body && listOf(r.body);
        if (page && page.length && been.has(page.at(-1).id)) page = null;
      }
      if (!page) {
        if (!n) throw odd("not readable", r.status);
        return { list, whole: false }; // what there is, without the beginning
      }
      for (const m of page) if (m.id) been.add(m.id);
      list.unshift(...page);
      const info = r.body.page_info || {};
      if (!info.has_previous_page) return { list, whole: true };
      if (!info.start_cursor || asked.has(info.start_cursor)) return { list, whole: false };
      asked.add((before = info.start_cursor));
    }
    return { list, whole: false };
  }

  // What stands in the text for ChatGPT's page: sources (nothing to read), names and links (their words)
  const plain = (t) =>
    t
      .replace(/\ue200([\s\S]*?)\ue201/g, (_, s) => {
        const [kind, ...rest] = s.split("\ue202");
        if (kind === "url") return rest[0] || "";
        if (kind !== "entity") return "";
        try {
          return String(JSON.parse(rest.join(""))[1] || "");
        } catch {
          return "";
        }
      })
      .replace(/【\d+[^】\n]{0,20}†[^】\n]{0,40}】/g, "");
  function wordsOf(m) {
    const c = m.content || {};
    let text = "";
    let pictures = 0;
    for (const p of Array.isArray(c.parts) ? c.parts : [c.text]) {
      if (typeof p === "string") text += (text ? "\n\n" : "") + p;
      else if (p && /image/.test(p.content_type || "")) pictures++;
      else if (p && typeof p.text === "string") text += (text ? "\n\n" : "") + p.text;
    }
    return { text: plain(text).trim(), pictures };
  }
  // As the page shows them: your messages and the answers. Not its thinking, its tools and its notes to itself.
  function turnsOf(list) {
    const out = [];
    for (const m of list) {
      const role = m.author && m.author.role;
      const meta = m.metadata || {};
      if ((role !== "user" && role !== "assistant") || meta.is_visually_hidden_from_conversation) continue;
      const kind = String((m.content && m.content.content_type) || "text");
      const last = out.at(-1);
      let said = null;
      if (role === "user") said = wordsOf(m);
      else if (/^canmore\.create/.test(m.recipient || "")) {
        // a document it wrote beside the chat
        try {
          const doc = JSON.parse(wordsOf(m).text);
          if (doc && typeof doc.content === "string") said = { text: `[Document: ${doc.name || "untitled"}]\n${doc.content}`, pictures: 0 };
        } catch {}
      } else if ((!m.recipient || m.recipient === "all") && (!m.channel || m.channel === "final") && !/^(thoughts|reasoning|model_editable|user_editable|system)/.test(kind)) said = wordsOf(m);
      if (!said || !(said.text || said.pictures || (meta.attachments || []).length)) continue;
      // (an answer in several pieces, with searches between them, is one answer)
      if (role === "assistant" && last && last.role === "assistant") {
        last.text += `\n\n${said.text}`;
        last.ids.push(m.id);
        continue;
      }
      const media = (Array.isArray(meta.attachments) ? meta.attachments : []).filter((a) => a && a.name).map((a) => ({ name: String(a.name), kind: /^image\//.test(a.mime_type || a.mimeType || "") ? "picture" : "file" }));
      out.push({ role, text: said.text, id: m.id, ids: [m.id], media, pictures: role === "user" && !media.some((f) => f.kind === "picture") ? said.pictures : 0 });
    }
    return out;
  }

  const cache = new Map(); // chat -> { at, promise, rest: not asked for again before then }
  // maxAgeMs: how old a copy may be. The list says whether it's the whole chat (whole).
  function transcript(id, maxAgeMs = 15000) {
    const c = cache.get(id);
    if (c && (Date.now() - c.at < maxAgeMs || Date.now() < c.rest)) return c.promise;
    const now = { at: Date.now(), rest: 0 };
    now.promise = all(id).then(({ list, whole }) => Object.assign(turnsOf(list), { whole }));
    // ChatGPT said no: it's left alone for five minutes (one, if it was only busy)
    now.promise.catch((e) => Object.assign(now, { at: 0, rest: Date.now() + (e.status && e.status !== 429 && e.status < 500 ? 5 : 1) * 60e3 }));
    if (cache.size > 4) cache.clear();
    cache.set(id, now);
    return now.promise;
  }
  return { transcript, turnsOf, listOf };
})();
