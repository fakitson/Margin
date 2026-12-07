// How you've used Margin, kept on this device only (chrome.storage.local "usage"), never sent
// anywhere. One counter feeds the 🔥 streak and the achievement card, so the numbers agree.
// Shared by the background worker (the only writer), the chats (content.js) and the popup.
(() => {
  if (globalThis.MarginUsage) return;
  const STREAKS = [3, 7, 14, 30, 50, 100, 200, 365];
  const QUESTIONS = [25, 50, 100, 250, 500, 1000, 2500];
  const pad = (n) => String(n).padStart(2, "0");
  // your local date, so a streak follows your days, not UTC's
  const dayKey = (t = Date.now()) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const prevDay = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return dayKey(new Date(y, m - 1, d - 1, 12).getTime());
  };
  const clean = (u) => {
    const x = u && typeof u === "object" ? u : {};
    return {
      days: Array.isArray(x.days) ? x.days.filter((d) => typeof d === "string").slice(-400) : [],
      asked: Number.isFinite(x.asked) ? x.asked : 0,
      screens: Number.isFinite(x.screens) ? x.screens : 0,
      words: Number.isFinite(x.words) ? x.words : 0,
      reached: x.reached && typeof x.reached === "object" ? { ...x.reached } : {},
      seen: Array.isArray(x.seen) ? x.seen.slice(-50) : [],
    };
  };
  // Days in a row with at least one question, up to today. Today without one yet doesn't break it:
  // a streak lasts until the end of the next day.
  function streak(u, now = Date.now()) {
    const days = new Set(clean(u).days);
    let d = dayKey(now);
    if (!days.has(d)) d = prevDay(d);
    let n = 0;
    while (days.has(d)) [n, d] = [n + 1, prevDay(d)];
    return n;
  }
  // One question answered beside the line. screens: how far below the line the end of the chat
  // was, twice (asking in the main chat puts the answer down there: you scroll down to it and back
  // up to where you were reading; at most 30 screens each way); words: the words of the line Margin quoted for you (first question of a note only).
  function add(u0, ev = {}, now = Date.now()) {
    const u = clean(u0);
    const today = dayKey(now);
    if (u.days[u.days.length - 1] !== today) u.days.push(today);
    u.asked += 1;
    u.screens += 2 * Math.min(Math.max(Number(ev.screens) || 0, 0), 30);
    u.words += Math.min(Math.max(Math.round(Number(ev.words) || 0), 0), 400);
    const s = streak(u, now);
    for (const m of STREAKS) if (s >= m && !u.reached[`streak-${m}`]) u.reached[`streak-${m}`] = today;
    for (const m of QUESTIONS) if (u.asked >= m && !u.reached[`asked-${m}`]) u.reached[`asked-${m}`] = today;
    return u;
  }
  // A proud moment to offer sharing: the biggest one reached today or yesterday that you haven't
  // seen yet. Older ones are never brought up (no nagging).
  function proud(u0, now = Date.now()) {
    const u = clean(u0);
    const fresh = new Set([dayKey(now), prevDay(dayKey(now))]);
    const pick = (list, kind) =>
      list
        .filter((m) => fresh.has(u.reached[`${kind}-${m}`]) && !u.seen.includes(`${kind}-${m}`))
        .map((m) => ({ key: `${kind}-${m}`, kind, n: m }))
        .pop();
    return pick(STREAKS, "streak") || pick(QUESTIONS, "asked") || null;
  }
  // Seen: this one and every smaller one, so they never come up after it
  function seen(u0, key) {
    const u = clean(u0);
    const [kind, n] = String(key).split("-");
    for (const m of kind === "streak" ? STREAKS : QUESTIONS) if (m <= Number(n) && !u.seen.includes(`${kind}-${m}`)) u.seen.push(`${kind}-${m}`);
    return u;
  }
  const num = (n) => Math.floor(n).toLocaleString("en");
  const plural = (n, one, many) => `${num(n)} ${Math.floor(n) === 1 ? one : many}`;
  // What the card says, in plain words. Honest: every number is from the counter, rounded down.
  function cardLines(u0, moment, now = Date.now()) {
    const u = clean(u0);
    const s = streak(u, now);
    const head = moment && moment.kind === "asked" ? `${num(moment.n)} questions, asked right beside the line` : s >= 2 ? `🔥 ${num(s)} days in a row` : `${plural(u.asked, "question", "questions")} with Margin`;
    const lead = `${plural(u.screens, "screen", "screens")} of scrolling saved`;
    const back = `${plural(u.words, "word", "words")} I didn't have to retype`;
    const foot = s >= 2 && !(moment && moment.kind === "streak") ? `🔥 ${num(s)} days in a row` : `${plural(u.asked, "question", "questions")} asked`;
    return { head, lead, back, foot };
  }
  const cardText = (u, moment, now) => {
    const l = cardLines(u, moment, now);
    return `${l.head} with Margin: ${l.lead}, ${l.back}. Less prompting, more focus.`;
  };
  // The card as a picture (1200×630, the size link previews use), drawn on a canvas
  function cardCanvas(u, moment, now) {
    const l = cardLines(u, moment, now);
    const c = document.createElement("canvas");
    [c.width, c.height] = [1200, 630];
    const g = c.getContext("2d");
    const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
    g.fillStyle = "#faf9f5";
    g.fillRect(0, 0, 1200, 630);
    g.fillStyle = "#c96442";
    g.fillRect(0, 0, 14, 630);
    g.textBaseline = "alphabetic";
    g.fillStyle = "#c96442";
    g.font = `600 30px ${sans}`;
    g.fillText("✎ Margin", 90, 110);
    g.fillStyle = "#1f1e1d";
    g.font = `700 64px ${sans}`;
    g.fillText(l.head, 90, 230, 1020);
    g.fillStyle = "#c96442";
    g.font = `700 52px ${sans}`;
    g.fillText(l.lead, 90, 360, 1020);
    g.fillStyle = "#5e5d59";
    g.font = `500 36px ${sans}`;
    g.fillText(l.back, 90, 430, 1020);
    g.fillText(l.foot, 90, 485, 1020);
    g.fillStyle = "#8a8985";
    g.font = `500 28px ${sans}`;
    g.fillText("Less prompting. More focus.", 90, 565);
    return c;
  }
  const cardBlob = (u, moment, now) => new Promise((ok) => cardCanvas(u, moment, now).toBlob(ok, "image/png"));
  globalThis.MarginUsage = { STREAKS, QUESTIONS, dayKey, prevDay, clean, streak, add, proud, seen, cardLines, cardText, cardCanvas, cardBlob };
})();
