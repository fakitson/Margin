// Fast checks of src/chatgpt-api.js without a browser: the whole chat, read from ChatGPT's own copy,
// in the shapes ChatGPT has answered with so far. Its replies are faked.
// Run: node test/unit-chatgpt-api.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, "../src/chatgpt-api.js"), "utf8");
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${extra !== undefined && !cond ? ` (${JSON.stringify(extra)})` : ""}`);
  if (!cond) process.exitCode = 1;
};

// A fake chatgpt.com: reply(path, init, n) returns { status, body } or a Response. now: its clock.
function load(reply, session = { accessToken: "key-1", account: { id: "acc-1", structure: "personal" } }) {
  const calls = [];
  const clock = { now: 1e12 };
  let keys = 0;
  const box = vm.createContext({
    window: {},
    AbortController,
    setTimeout,
    clearTimeout,
    console,
    Date: { now: () => clock.now },
    fetch: async (url, init = {}) => {
      if (url === "/api/auth/session") {
        keys++;
        calls.push({ url, init });
        return Response.json({ ...session, accessToken: session.accessToken && `key-${keys}` });
      }
      calls.push({ url, init });
      const r = await reply(url, init, calls.filter((c) => /backend-api/.test(c.url)).length);
      return r instanceof Response ? r : new Response(r.body ? JSON.stringify(r.body) : "", { status: r.status || 200, headers: { "content-type": r.type || "application/json" } });
    },
  });
  vm.runInContext(src, box);
  return { api: box.window.MarginChatGPT, calls, clock, chats: () => calls.filter((c) => /backend-api/.test(c.url)) };
}
let ids = 0;
const msg = (role, text, more = {}) => ({ id: more.id || `m${++ids}`, author: { role }, content: { content_type: "text", parts: [text] }, recipient: "all", ...more });
const says = (list) => list.map((m) => `${m.role === "user" ? "Me" : "You"}: ${m.text}`);
const ID = "11111111-2222-4333-8444-555555555555";

// ---------- what of a chat is said out loud ----------
{
  const { api } = load(() => ({ status: 404 }));
  const list = [
    msg("system", "You are ChatGPT."),
    msg("user", "secret note", { metadata: { is_visually_hidden_from_conversation: true } }),
    msg("user", "What's the moment here?", { metadata: { attachments: [{ name: "beam.png", mime_type: "image/png" }, { name: "hw.pdf", mime_type: "application/pdf" }] } }),
    msg("assistant", "", { content: { content_type: "thoughts", thoughts: [{ content: "Let me think" }] } }),
    msg("assistant", 'search("beam moment")', { recipient: "web.run", channel: "commentary" }),
    msg("tool", "result of the search"),
    msg("assistant", "I'll look that up first.", { channel: "commentary" }),
    msg("assistant", "It's $PL$ at the wall.\ue200cite\ue202turn0search1\ue201", { channel: "final" }),
    msg("assistant", 'The \ue200entity\ue202["book","Roark\'s Formulas",""]\ue201 table has it too【4†source】.', { channel: "final" }),
    msg("user", "Thanks"),
    msg("assistant", "", { recipient: "canmore.create_textdoc", content: { content_type: "code", text: JSON.stringify({ name: "Beam notes", type: "document", content: "# Beam\n\nThe moment is PL." }) } }),
    msg("user", ["[picture]"], { content: { content_type: "multimodal_text", parts: [{ content_type: "image_asset_pointer" }, "And this one?"] } }),
  ];
  const t = api.turnsOf(list);
  ok(says(t).join("|") === "Me: What's the moment here?|You: It's $PL$ at the wall.\n\nThe Roark's Formulas table has it too.|Me: Thanks|You: [Document: Beam notes]\n# Beam\n\nThe moment is PL.|Me: And this one?", "what you and ChatGPT said, and nothing else: not its thinking, its searches or its notes to itself", says(t));
  ok(/【3月の売上】120万円/.test(says(api.turnsOf([msg("user", "【3月の売上】120万円")])).join()), "...your own words between 【 】 stay");
  ok(t[0].media.map((f) => `${f.kind} ${f.name}`).join() === "picture beam.png,file hw.pdf" && t[4].pictures === 1, "...with what you attached", [t[0].media, t[4].pictures]);
  ok(t[1].ids.length === 2, "an answer in two pieces is one answer, known by both ids", t[1].ids);
}

// ---------- a long chat comes in pages ----------
const talk = Array.from({ length: 240 }, (_, i) => msg(i % 2 ? "assistant" : "user", `text ${i}`, { id: `t${i}` }));
const paged = (size, more = {}) => (url) => {
  const before = new URL(url, "https://chatgpt.com").searchParams.get("before");
  const end = before ? talk.findIndex((m) => m.id === before) : talk.length;
  const from = Math.max(0, end - size);
  return { body: { conversation_id: ID, messages: talk.slice(from, end), page_info: { has_previous_page: from > 0, start_cursor: talk[from].id }, ...more } };
};
{
  const { api, calls, chats } = load(paged(100));
  const t = await api.transcript(ID);
  ok(t.length === 240 && t.whole && t.every((m, i) => m.text === `text ${i}`), "a chat of 240 messages: all of it, in order", [t.length, t.whole]);
  ok(chats().length === 3, "...in three goes", chats().map((c) => c.url));
  await Promise.all([api.transcript(ID), api.transcript(ID)]);
  ok(chats().length === 3, "asked for again right after: the same copy");
  ok(calls.every((c) => c.url.startsWith("/")), "it only ever talks to ChatGPT itself", calls.map((c) => c.url));
  ok(chats().every((c) => c.init.headers.authorization === "Bearer key-1" && !c.init.headers["chatgpt-account-id"] && !c.init.method), "...with your own login, and only to read");
}
{
  const { api } = load(paged(20));
  const t = await api.transcript(ID);
  ok(t.length === 120 && !t.whole && t.at(-1).text === "text 239", "a chat that never ends: the last of it, and that its beginning is missing is known", [t.length, t.whole]);
}
{
  const { api } = load((url) => (/before=/.test(url) ? { status: 500 } : paged(100)(url)));
  const t = await api.transcript(ID);
  ok(t.length === 100 && !t.whole && t.at(-1).text === "text 239", "the older part can't be read: the rest goes along", [t.length, t.whole]);
}
{
  // (some builds answer an older page with the newest one again, and have the older ones elsewhere)
  const { api, chats } = load((url) => (/before=/.test(url) && !/\/messages\?/.test(url) ? paged(100)("/?") : paged(100)(url)));
  const t = await api.transcript(ID);
  ok(t.length === 240 && t.whole && t[0].text === "text 0", "older pages at another address: found there", [t.length, t.whole, chats().length]);
}

// ---------- the older shape: a tree with every version of every message ----------
{
  const mapping = { root: { id: "root", parent: null, children: ["a"] } };
  const put = (id, parent, m) => (mapping[id] = { id, parent, message: m });
  put("a", "root", msg("user", "first"));
  put("b1", "a", msg("assistant", "an answer you had written again"));
  put("b2", "a", msg("assistant", "the one you see"));
  put("c", "b2", msg("user", "second"));
  const { api, chats } = load((url) => (/\/conversations\//.test(url) ? { status: 404 } : { body: { mapping, current_node: "c" } }));
  const t = await api.transcript(ID);
  ok(says(t).join("|") === "Me: first|You: the one you see|Me: second" && t.whole, "the older shape: the version you see, not the ones before it", says(t));
  ok(chats().length === 2, "...after trying the new address once");
}

// ---------- when it doesn't work ----------
{
  const { api, chats, clock } = load(() => ({ status: 403 }));
  const fails = async () => api.transcript(ID, 0).then(() => false, (e) => e.status);
  ok((await fails()) === 403, "ChatGPT says no: it fails, and what the page has shown is used");
  const n = chats().length;
  await fails(), await fails();
  ok(chats().length === n, "...and ChatGPT is left alone for a while", [n, chats().length]);
  clock.now += 6 * 60e3;
  await fails();
  ok(chats().length === n * 2, "...then it's tried again");
}
{
  const { api, chats, clock } = load(() => ({ status: 429 }));
  const fails = async () => api.transcript(ID, 0).then(() => false, (e) => e.status);
  ok((await fails()) === 429 && chats().length === 1, "ChatGPT is busy: asked once, not at every address", chats().map((c) => c.url));
  clock.now += 30e3;
  await fails();
  ok(chats().length === 1, "...left alone for a minute");
  clock.now += 40e3;
  await fails();
  ok(chats().length === 2, "...then asked again");
}
{
  const { api, chats } = load((url, init) => (init.headers.authorization === "Bearer key-1" ? { status: 401 } : paged(100)(url)));
  const t = await api.transcript(ID);
  ok(t.length === 240 && chats()[1].init.headers.authorization === "Bearer key-2", "a key that has run out: a new one, once", [t.length, chats().length]);
}
{
  const { api, chats } = load(paged(100), { accessToken: "" });
  const e = await api.transcript(ID).catch((x) => x);
  ok(e instanceof Error === false ? /no login/.test(e.message) : /no login/.test(e.message), "not logged in: nothing is asked", e.message);
  ok(chats().length === 0, "...at all");
}
for (const [what, reply] of [["a page instead of data", { body: null, type: "text/html" }], ["a shape Margin doesn't know", { body: { hello: 1 } }], ["nothing in it", { body: { messages: [] } }]]) {
  const { api } = load(() => reply);
  const r = await api.transcript(ID).then((t) => t.length, () => "no");
  ok(r === "no" || r === 0, `${what}: no copy, and no crash`, r);
}
{
  const { api, chats } = load(paged(100), { accessToken: "x", account: { id: "team-7", structure: "workspace" } });
  await api.transcript(ID);
  ok(chats().every((c) => c.init.headers["chatgpt-account-id"] === "team-7"), "in a work account: the chat is looked for there");
}
