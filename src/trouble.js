// An answer that didn't come: what went wrong, whether another try helps, and what the note says.
// e: { status, message, body, detail, … } as claude-api.js and background.js give it.
window.MarginTrouble = {
  create({ site, offline, CUT_OFF }) {
    // Worth another try: claude.ai busy (5xx, 529 overloaded), the chat busy with another
    // answer (409), an answer that stopped part way, or the network blinked or went silent.
    // Never a cancel, a login or a limit.
    const transient = (e) => !!e && !e.cancelled && !e.challenge && (e.retry || e.status >= 500 || e.status === 409 || (!e.status && /failed to fetch|network|timeout|aborted|overloaded|load failed/i.test(String(e.message))));
    const saidOf = (e) => `${(e && e.detail) || ""} ${(e && e.body) || ""} ${(e && e.message) || ""}`;
    // The message (with the conversation) is more than claude.ai takes.
    // (Never a usage or rate limit that happens to say "exceeded … limit".)
    const tooBig = (e) =>
      !!e &&
      (e.status === 413 ||
        (e.status >= 400 && e.status < 500 && e.status !== 429 && !/usage|rate.?limit|message limit|quota/i.test(saidOf(e)) && /too long|too large|too many tokens|exceeds?.{0,40}(context|maximum|token)|context (window|length)/i.test(saidOf(e))));
    // The answer a follow-up continues from isn't there any more.
    const parentGone = (e) => !!e && e.status >= 400 && e.status < 500 && /parent/i.test(saidOf(e));
    // Any other 4xx: something in the request claude.ai didn't take.
    const refused = (e) => !!e && e.status >= 400 && e.status < 500 && ![401, 403, 404, 409, 413, 429].includes(e.status) && !e.challenge;
    // You're logged out. (Any other 403: claude.ai won't let Margin do something its own page may do.)
    const loggedOut = (e) => !!e && (e.status === 401 || (e.status === 403 && /session|invalid auth|not logged|log ?in|sign ?in|authenticat/i.test(saidOf(e))));
    // Would claude.ai's own page answer, asked in Margin's tab? Not when it's busy writing, or you're offline,
    // logged out or at your limit; yes when only Margin's way of asking doesn't work.
    const pageCould = (e) => !(loggedOut(e) || e.status === 429 || e.challenge || e.tooBig || tooBig(e) || e.emptyAnswer || isDeadContext(e)) && (!transient(e) || (e.status >= 500 && (e.page || !e.sent)));
    // Waits between tries: about 1 s, then 3 s (a little random, so two notes don't retry in step).
    const RETRY_WAITS = [1000, 3000];
    const backoff = (i) => RETRY_WAITS[i] * (0.8 + Math.random() * 0.4);

    const isDeadContext = (e) => /context invalidated|Extension context|Receiving end does not exist|background part isn't running/i.test(String(e && e.message));

    const lostNetwork = (e) => !e.status && /failed to fetch|networkerror|network error|load failed/i.test(String(e.message));
    // The main chat would run into the same trouble: a limit, no login, no connection
    const sameThere = (e) => !!(e.offline || e.challenge || loggedOut(e) || e.status === 429 || lostNetwork(e) || (site.usesHelper && /log in|hit a limit|you're online/i.test(String(e.message))));

    function explain(e) {
      if (e.offline || (lostNetwork(e) && offline())) return "You were offline.";
      if (isDeadContext(e)) return "Margin was just updated or reloaded. Reload this tab (F5) and ask again.";
      if (e.cutOff) return CUT_OFF;
      if (site.usesHelper) return e.message || `${site.label} didn't answer.`;
      if (e.challenge) return "claude.ai wants to check this browser. Reload the page, then try again.";
      if (e.tooBig || tooBig(e)) return "That's too long for Claude. Ask it in the main chat.";
      if (e.emptyAnswer) return "Claude didn't write an answer. Try again.";
      if (loggedOut(e)) return "You're logged out of Claude. Reload this page, log in, then try again.";
      if (e.status === 429) return e.message;
      if (e.status === 409) return "Claude is still answering another note. Try again in a moment.";
      if (/timeout/i.test(String(e.message))) return "Claude stopped answering. Try again in a moment.";
      if (lostNetwork(e)) return "Couldn't reach Claude. Check your internet connection, then try again.";
      if (transient(e)) return "Claude is busy right now. Try again in a moment.";
      if (!e.status && e.message) return e.message;
      return "Claude didn't answer. Try again.";
    }

    return {
      isDeadContext, transient, saidOf, tooBig, parentGone, refused, pageCould, RETRY_WAITS, backoff,
      sameThere, explain,
    };
  },
};
