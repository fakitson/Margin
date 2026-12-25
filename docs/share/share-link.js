// Share findings as a link: the summary travels inside the link itself, after the #, so it's on no
// server (a browser never sends that part). The website's page (docs/share.html) opens it.
// A link: …/share.html#1<title, where from, day, notes: JSON, deflated, base64url>z
// 1: the way it's packed. z: its end, so a link an app cut short is noticed, and never ends in a
// mark (- or _) that chat apps leave out of a link. Used by share.js and by that page.
(() => {
  if (globalThis.MarginShareLink) return;
  const PAGE = "https://fakitson.github.io/Margin/share.html";
  const LONG = 4000; // characters: from here on, some apps may cut it
  const MOST = 2e6; // characters a link may unfold to
  const NOTE = ["title", "quote", "q", "a"];

  async function through(stream, bytes, most = Infinity) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const out = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > most) {
        reader.cancel().catch(() => {});
        throw new Error("too much");
      }
      out.push(value);
    }
    return new Uint8Array(await new Blob(out).arrayBuffer());
  }

  // Only what's shown: no chat's address, no whole answers you didn't pick, no notes you unticked
  async function pack(doc, notes) {
    const json = JSON.stringify([doc.title, doc.from, doc.day, notes.map((f) => [...NOTE.map((k) => f[k] || ""), f.key ? 1 : 0])]);
    const bytes = await through(new CompressionStream("deflate-raw"), new TextEncoder().encode(json));
    let bin = "";
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return `${PAGE}#1${btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}z`;
  }

  // What a link holds: { title, from, day, notes }, or null when it's cut short or not one of ours.
  // Anyone can make a link, so nothing in it is trusted: only text comes out.
  async function open(hash) {
    const m = /^#?1([\w-]+)z(?![\w-])/.exec(String(hash || ""));
    if (!m) return null;
    try {
      const bin = atob(m[1].replace(/-/g, "+").replace(/_/g, "/"));
      const bytes = await through(new DecompressionStream("deflate-raw"), Uint8Array.from(bin, (c) => c.charCodeAt(0)), MOST);
      const [title, from, day, notes] = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      const text = (s) => (typeof s === "string" ? s : "");
      const list = notes.filter(Array.isArray).map((n) => ({ ...Object.fromEntries(NOTE.map((k, i) => [k, text(n[i])])), key: n[4] === 1 }));
      return list.length ? { title: text(title), from: text(from), day: text(day), notes: list } : null;
    } catch {
      return null;
    }
  }

  globalThis.MarginShareLink = { PAGE, LONG, pack, open };
})();
