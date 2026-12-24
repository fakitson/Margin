// Fast checks of src/claude-api.js without a browser: the stream reader, timeouts,
// stream errors and cancelling. claude.ai's replies are faked with ReadableStreams.
// Run: node test/unit-api.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, "../src/claude-api.js"), "utf8");

const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${extra !== undefined && !cond ? ` (${extra})` : ""}`);
  if (!cond) process.exitCode = 1;
};

// A fake claude.ai: `reply(url, init)` returns a Response (or throws).
function load(reply, orgs = [{ uuid: "org-1", capabilities: ["chat"] }]) {
  const calls = [];
  const sandbox = {
    window: {},
    document: { cookie: "" },
    crypto: globalThis.crypto,
    Blob,
    TextDecoder,
    TextEncoder,
    AbortController,
    navigator: { language: "en-GB" },
    Intl,
    setTimeout,
    clearTimeout,
    console,
    Response,
    ReadableStream,
  };
  sandbox.window.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === "/api/organizations") return typeof orgs === "function" ? orgs(init) : Response.json(orgs);
    return reply(url, init);
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const api = sandbox.window.MarginClaude;
  return { api, calls, sandbox };
}

const enc = new TextEncoder();
// A streamed reply from pieces; a number in the list is a pause (ms); "HANG" never ends.
function stream(pieces, signal) {
  return new ReadableStream({
    async start(c) {
      const stop = new Promise((_, rej) => signal && signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")), { once: true }));
      stop.catch(() => {});
      try {
        for (const p of pieces) {
          if (typeof p === "number") await Promise.race([new Promise((r) => setTimeout(r, p)), stop]);
          else if (p === "HANG") await stop;
          else c.enqueue(enc.encode(p));
        }
        c.close();
      } catch (e) {
        c.error(e);
      }
    },
  });
}
const ev = (o, nl = "\n") => `event: x${nl}data: ${JSON.stringify(o)}${nl}${nl}`;
const start = (uuid = "a-1") => ev({ type: "message_start", message: { uuid, model: "claude-test" } });
const delta = (t, nl) => ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } }, nl);
const stopEv = ev({ type: "message_stop" });
const sse = (pieces) => (url, init) => new Response(stream(pieces, init.signal), { status: 200, headers: { "content-type": "text/event-stream" } });

// 1) a normal answer, split at awkward places
{
  const whole = start() + delta("Hello ") + delta("world") + stopEv;
  const cuts = [whole.slice(0, 7), whole.slice(7, 50), whole.slice(50, 51), whole.slice(51)];
  const { api } = load(sse(cuts));
  const seen = [];
  const res = await api.send({ convId: "c1", prompt: "hi", onText: (t) => seen.push(t) });
  ok(res.text === "Hello world" && res.assistantUuid === "a-1" && res.model === "claude-test", "streams text in pieces split anywhere", JSON.stringify(res));
  ok(res.complete === true, "knows the answer finished (message_stop)");
  ok(seen.at(-1) === "Hello world" && seen.length === 2, "onText gets the text so far", JSON.stringify(seen));
}

// 2) CRLF line endings, and a last event without a blank line after it
{
  const { api } = load(sse([start().replace(/\n/g, "\r\n"), delta("Hi", "\r\n"), `data: ${JSON.stringify({ type: "content_block_delta", delta: { text: "!" } })}`]));
  const res = await api.send({ convId: "c1", prompt: "hi" });
  ok(res.text === "Hi!", "reads \\r\\n streams and the last event without a trailing blank line", JSON.stringify(res.text));
}

// 3) older stream format
{
  const { api } = load(sse([ev({ completion: "Old " }), ev({ completion: "style", stop_reason: "stop_sequence" })]));
  const res = await api.send({ convId: "c1", prompt: "hi" });
  ok(res.text === "Old style" && res.complete, "reads the older {completion} format");
}

// 4) error events become errors with a useful status
for (const [type, status] of [["overloaded_error", 529], ["rate_limit_error", 429], ["api_error", 500]]) {
  const { api } = load(sse([start(), delta("Par"), ev({ type: "error", error: { type, message: "nope" } })]));
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e && e.message && e.status === status && e.partial === "Par", `stream error ${type} -> status ${status}, keeps the partial text`, `${e && e.status} ${e && e.partial}`);
}

// ...and a usage limit says when it ends, from wherever claude.ai's answer has it
{
  const soon = Math.floor(Date.now() / 1000) + 3 * 86400;
  const says = async (src) => (await load(src).api.send({ convId: "c1", prompt: "hi" }).catch((x) => x)).message;
  const inText = JSON.stringify({ type: "exceeded_limit", resetsAt: soon, remaining: null });
  const http = (body) => () => new Response(body, { status: 429, headers: { "content-type": "application/json" } });
  const day = new Date(soon * 1000).toLocaleDateString("en", { weekday: "long" });
  const want = new RegExp(`^You've hit your Claude usage limit for now\\. It resets on ${day} at \\d+:\\d\\d[^ ]*\\.$`);
  const all = [
    await says(http(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: inText } }))),
    await says(http(JSON.stringify({ error: { type: "rate_limit_error", resets_at: new Date(soon * 1000).toISOString() } }))),
    await says(sse([start(), ev({ type: "error", error: { type: "rate_limit_error", message: inText } })])),
  ];
  ok(all.every((t) => want.test(t)), "a usage limit says when it resets", JSON.stringify(all));
  const none = [await says(http("Too many requests")), await says(http(JSON.stringify({ error: { message: JSON.stringify({ resetsAt: 1700000000 }) } })))];
  ok(none.every((t) => t === "You've hit your Claude usage limit for now. Try again later."), "...or just that, when claude.ai doesn't say (or it's long past)", JSON.stringify(none));
}

// 5) HTTP errors carry the status
{
  const { api } = load(() => new Response("busy", { status: 503 }));
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e.status === 503, "HTTP 503 -> error with status 503");
}

// 6) a reply that goes silent mid-answer is cut off, with what arrived so far
{
  const { api } = load(sse([start(), delta("Half an "), "HANG"]));
  api.LIMITS.idleMs = 300;
  const t = Date.now();
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(/timeout/.test(e.message) && e.partial === "Half an " && Date.now() - t < 2000, "a silent stream times out quickly and keeps the partial answer", `${e.message} ${Date.now() - t}ms`);
}

// 7) a server that never answers at all
{
  const { api } = load((url, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))));
  api.LIMITS.firstMs = 300;
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(/timeout/.test(e.message) && !e.cancelled, "no first byte -> timeout error");
}

// 8) a slow but steady stream is NOT cut off (each piece resets the clock)
{
  const { api } = load(sse([start(), 200, delta("a"), 200, delta("b"), 200, delta("c"), 200, stopEv]));
  api.LIMITS.idleMs = 350;
  const res = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(res.text === "abc", "a slow, steady answer is never cut off", res.message || res.text);
}

// 9) cancelling (deleting the note) stops the answer and says it was cancelled
{
  const { api } = load(sse([start(), delta("Some"), "HANG"]));
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 100);
  const e = await api.send({ convId: "c1", prompt: "hi", signal: ctl.signal }).catch((x) => x);
  ok(e.cancelled === true && e.partial === "Some", "cancel -> error marked cancelled");
}

// 10) the organization is looked up once, and again after a 403 (logged out / other account)
{
  let n = 0;
  const { api, calls } = load(() => (n++ === 0 ? new Response("no", { status: 403 }) : new Response(stream([start(), delta("ok"), stopEv]), { status: 200 })));
  await api.send({ convId: "c1", prompt: "hi" }).catch(() => {});
  await api.send({ convId: "c1", prompt: "hi" });
  await api.send({ convId: "c1", prompt: "hi" });
  const orgs = calls.filter((c) => c.url === "/api/organizations").length;
  ok(orgs === 2, "organization re-read after a 403, then cached", orgs);
}

// 11) the request body claude.ai expects
{
  const { api, calls } = load(sse([start(), delta("x"), stopEv]));
  await api.send({ convId: "c9", prompt: "Q", parentUuid: "p-1", attachments: [{ name: "conversation.md", text: "ünï" }], model: "m-1" });
  const c = calls.find((x) => x.url.endsWith("/completion"));
  const b = JSON.parse(c.init.body);
  ok(c.url === "/api/organizations/org-1/chat_conversations/c9/completion" && b.parent_message_uuid === "p-1" && b.model === "m-1" && b.attachments[0].file_size === 5 && b.attachments[0].extracted_content === "ünï", "completion request: right address, parent, model and attachment size in bytes");
}

// 12) a web page instead of a stream: login page -> 401, "checking your browser" -> challenge, never "Unexpected token <"
{
  const html = (body, status = 200) => () => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
  let { api } = load(html("<!doctype html><html><body>Log in to Claude</body></html>"));
  let e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e.status === 401 && !/Unexpected token/.test(e.message), "login page instead of a stream -> logged-out error (401)", `${e.status} ${e.message}`);
  ({ api } = load(html("<html><head><title>Just a moment...</title></head><body>cf-chl</body></html>", 403)));
  e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e.challenge === true && e.status === 403, "Cloudflare check page -> marked as a browser check, not a login problem", `${e.status} ${e.challenge}`);
  ({ api } = load(() => new Response("<html>oops</html>", { status: 200, headers: { "content-type": "text/html" } })));
  e = await api.getConversation("c1").catch((x) => x);
  ok(e && e.message && e.status >= 400 && !/Unexpected token/.test(e.message), "an HTML page where JSON was expected -> a clear error", e && e.message);
}

// 13) a JSON error with status 200 where the stream should be
{
  const { api } = load(() => Response.json({ type: "error", error: { type: "invalid_request_error", message: "model: claude-x is not available" } }));
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e.status === 400 && /model/.test(e.detail), "JSON error instead of a stream -> 400 that says it's about the model", `${e.status} ${e.detail}`);
}

// 14) too long: the stream error says so -> 413 (so the conversation is shrunk, not retried as "busy")
{
  const { api } = load(sse([start(), ev({ type: "error", error: { type: "invalid_request_error", message: "prompt is too long: 250000 tokens > 200000 maximum" } })]));
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e.status === 413, "'prompt is too long' stream error -> 413", e.status);
}

// 15) only thinking, no answer text
{
  const think = ev({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Hmm, let me think" } });
  const { api } = load(sse([start(), think, stopEv]));
  const e = await api.send({ convId: "c1", prompt: "hi" }).catch((x) => x);
  ok(e.emptyAnswer === true && e.status === 502, "a reply with only thinking -> 'no answer written' error", `${e.status} ${e.message}`);
  const { api: api2 } = load(sse([start(), think, delta("Answer"), stopEv]));
  const res = await api2.send({ convId: "c1", prompt: "hi" });
  ok(res.text === "Answer", "thinking is never shown as the answer", res.text);
}

// 16) a stream that ends without message_stop is reported as cut off; message_delta with stop_reason counts as finished
{
  let { api } = load(sse([start(), delta("Half")]));
  let res = await api.send({ convId: "c1", prompt: "hi" });
  ok(res.cutOff === true && res.complete === false && res.text === "Half", "stream closed early -> cutOff", JSON.stringify(res));
  ({ api } = load(sse([start(), delta("Done"), ev({ type: "message_delta", delta: { stop_reason: "end_turn" } })])));
  res = await api.send({ convId: "c1", prompt: "hi" });
  ok(res.complete === true && !res.cutOff, "message_delta stop_reason -> finished");
}

// 17) switching organization (claude.ai's lastActiveOrg cookie) is noticed without a reload
{
  const two = [{ uuid: "org-1", capabilities: ["chat"] }, { uuid: "org-2", capabilities: ["chat"] }];
  const { api, calls, sandbox } = load(sse([start(), delta("x"), stopEv]), two);
  sandbox.document.cookie = "lastActiveOrg=org-1";
  ok((await api.getOrgId()) === "org-1", "uses the active organization");
  sandbox.document.cookie = "lastActiveOrg=org-2";
  ok((await api.getOrgId()) === "org-2", "follows a switch to another organization");
  const lookups = calls.filter((c) => c.url === "/api/organizations").length;
  ok(lookups === 1, "a known organization needs no new lookup", lookups);
  sandbox.document.cookie = "lastActiveOrg=org-3";
  await api.getOrgId();
  ok(calls.filter((c) => c.url === "/api/organizations").length === 2, "an unknown one is looked up again");
}

// 18) no message id in the stream: the answer with this text is found (not another note's newer one)
{
  const conv = { chat_messages: [
    { uuid: "mine", sender: "assistant", created_at: "2026-01-01T00:00:01Z", content: [{ type: "text", text: "My answer here" }] },
    { uuid: "other", sender: "assistant", created_at: "2026-01-01T00:00:02Z", content: [{ type: "text", text: "Another note" }] },
  ] };
  const { api } = load((url, init) => (url.includes("/completion") ? new Response(stream([delta("My answer here"), stopEv], init.signal), { status: 200 }) : Response.json(conv)));
  const res = await api.send({ convId: "c1", prompt: "hi" });
  ok(res.assistantUuid === "mine", "finds its own answer in a shared side chat", res.assistantUuid);
}

// 19) a request that never answers ends by itself, whichever it is: no note waits for ever
{
  const never = () => new Promise(() => {}); // (not even when it's told to stop)
  const how = (p) => Promise.race([p.then((v) => ({ v }), (e) => ({ e })), new Promise((r) => setTimeout(r, 1500, { stuck: true }))]);
  const quick = (o, more) => (Object.assign(o.api.LIMITS, { readMs: 200, extraMs: 100, copyMs: 200, firstMs: 300, idleMs: 300, ...more }), o.api);
  const gaveUp = (r) => !!r.e && r.e.timeout === true && !r.e.cancelled;
  const say = (r) => (r.stuck ? "stuck" : r.e ? r.e.message : JSON.stringify(r.v));
  const { api: fresh } = load(never);
  const L = fresh.LIMITS;
  ok(L.readMs === 10000 && L.extraMs <= 5000 && L.firstMs === 60000 && L.idleMs >= 120000, "a lookup gets 10 s, the first word a minute, the rest of an answer 2 minutes between two bits", JSON.stringify(L));

  let r = await how(quick(load(never, never)).send({ convId: "c1", prompt: "hi" }));
  ok(gaveUp(r), "the organization never comes -> the question ends", say(r));
  r = await how(quick(load(never)).createConversation("Side", { incognito: true }));
  ok(gaveUp(r), "a side chat is never made -> the question ends", say(r));
  r = await how(quick(load(never)).transcript("c1"));
  ok(gaveUp(r), "the copy of the chat never comes -> it ends", say(r));
  r = await how(quick(load(never)).projectOf("c1"));
  ok(!r.stuck && r.v === undefined, "...nor its Project: that isn't known then, which is not \"none\"", say(r));
  // what an answer can do without never keeps it
  const list = (url, init) => (init.method === "POST" ? Response.json({ uuid: "new-1" }) : never());
  r = await how(quick(load(list)).createConversation("Side", { projectUuid: "p-1", reuse: true }));
  ok(r.v === "new-1", "the list of your chats never comes -> a side chat is made without it", say(r));
  const noId = (url, init) => (url.includes("/completion") ? new Response(stream([delta("Here it is"), stopEv], init.signal), { status: 200 }) : never());
  r = await how(quick(load(noId)).send({ convId: "c1", prompt: "hi" }));
  ok(r.v && r.v.text === "Here it is", "an answer that's there doesn't wait for its id", say(r));

  // the answer itself: a start without a word gets the short limit, and signs of life alone don't count for ever
  r = await how(quick(load(sse([start(), "HANG"])), { idleMs: 5000 }).send({ convId: "c1", prompt: "hi" }));
  ok(gaveUp(r), "begun, but never a word -> ends like one that never begins", say(r));
  const ping = ev({ type: "ping" });
  const pings = Array(40).fill([ping, 50]).flat();
  r = await how(quick(load(sse([start(), ...pings, "HANG"])), { pingsMs: 400 }).send({ convId: "c1", prompt: "hi" }));
  ok(gaveUp(r), "nothing but signs of life -> ends too", say(r));
  r = await how(quick(load(sse([start(), ...Array(9).fill([ping, 50]).flat(), delta("At last"), stopEv])), { firstMs: 200, pingsMs: 5000 }).send({ convId: "c1", prompt: "hi" }));
  ok(r.v && r.v.text === "At last", "...but they keep a slow answer alive", say(r));
  const think = ev({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Hmm" } });
  r = await how(quick(load(sse([start(), think, 500, delta("Thought through"), stopEv])), { firstMs: 200, idleMs: 900 }).send({ convId: "c1", prompt: "hi" }));
  ok(r.v && r.v.text === "Thought through", "Claude thinks or searches for a while -> it's given the longer one", say(r));
}

console.log(process.exitCode ? "some checks FAILED" : "all checks passed");
