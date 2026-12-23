// Which page of a website a note belongs to. Its address without "?…" is where its notes are kept.
// Many sites tell their pages apart by the "?…" alone (a video, a course page, a forum thread), some
// by "#/…", so a note remembers that too: what's left of it without the parts that only count
// visitors, and without any that let you in (those are never kept).
globalThis.MarginPlace = (() => {
  const NOISE = /^(utm_|mtm_|pk_|hsa_|ga_|_ga|_gl$|_hs|mc_[ce]id$|fbclid$|gclid$|gclsrc$|dclid$|[gw]braid$|msclkid$|yclid$|twclid$|ttclid$|igsh|ref$|ref_|referrer$|si$|pp$|feature$|ab_channel$|share)/i;
  const SECRET = /token|secret|credential|sign|^sig$|auth|pass(w|c|phrase)|^pwd$|^otp$|session|sessid|^sid$|sesskey|^key$|api_?key|^code$|^state$|mail|ticket|nonce|expires|jwt|^x-(amz|goog)-/i;
  // where only these count: a video (whatever the time or the playlist), a search
  const ONLY = [
    [/(^|\.)youtube\.com\/watch$/, ["v"]],
    [/(^|\.)google\.[a-z.]+\/search$/, ["q", "tbm", "udm", "start"]],
  ];
  function clean(search, only) {
    let q = "";
    for (const [k, v] of [...new URLSearchParams(search)].sort((a, b) => (a.join() < b.join() ? -1 : 1))) {
      if (only ? !only.includes(k) : NOISE.test(k) || SECRET.test(k)) continue;
      const p = `${q ? "&" : "?"}${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
      if (q.length + p.length <= 300) q += p;
    }
    return q;
  }
  // "?v=abc", "?id=7#/lesson/3", "" …
  function at(href) {
    let u;
    try {
      u = new URL(href);
    } catch {
      return "";
    }
    const [, only] = ONLY.find(([where]) => where.test(u.hostname + u.pathname)) || [];
    const [route, ...rest] = /^#!?\/./.test(u.hash) ? u.hash.split("?") : [""];
    return clean(u.search, only) + (route.length < 300 ? route + clean(rest.join("?")) : "");
  }
  return { at };
})();
