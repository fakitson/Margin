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
function load(reply) {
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
    if (url === "/api/organizations") return Response.json([{ uuid: "org-1", capabilities: ["chat"] }]);
    return reply(url, init);
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const api = sandbox.window.MarginClaude;
  return { api, calls };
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
  api.LIMITS.firstByteMs = 300;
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

console.log(process.exitCode ? "some checks FAILED" : "all checks passed");
