// Your main chat hears what you asked in your notes. They go along with the next message you send
// there: a small line over the chat box says so while you type (its ✕ leaves them out), and what goes
// along stands in your message, for you to read. Nothing is sent by itself, and nothing in secret.
window.MarginTell = {
  create({ site, root, clip1, hear, notes, on, sent, h }) {
    const MOST = 8; // notes in one message (the rest goes with the one after)
    const DAY = 864e5;
    const INTRO = "✎ My Margin notes, just so you know (no need to answer them):";
    const SENDISH = /\b(send|submit)|senden|envoyer|enviar|invia|verzend|wyślij|отправ|送信|发送|傳送|전송/i;
    const NOT_SEND = /stop|voice|dictat|record|mic|attach|upload|file|image|tool|plus|search|model|menu|more/i;
    const words = (box) => String(box.tagName === "TEXTAREA" ? box.value : box.innerText || "");
    const bare = (s) => s.replace(/\s+/g, "");

    // ---------- which notes ----------
    const answered = (t) => t.a && !t.local && t.kind !== "quiz" && t.kind !== "check";
    // (notes from before are no news: only today's, and what you ask in an older one from now on)
    const from = (n) => n.told ?? (Date.now() - (n.createdAt || 0) < DAY ? 0 : n.turns.length);
    const news = (n) => (n.busy ? [] : n.turns.slice(from(n)).filter(answered));
    const due = () => notes().filter((n) => news(n).length).slice(-MOST);
    const asks = (n) => (n.told = from(n));

    // ---------- what the chat gets ----------
    // (never half a formula)
    const clip = (s, most) => {
      const t = clip1(s, most);
      return (t.match(/\$/g) || []).length % 2 ? `${t.slice(0, t.lastIndexOf("$")).trim()}…` : t;
    };
    const gist = (a) => clip((String(a).replace(/[*_`#>]+/g, "").trim().match(/^[^\n]+?[.!?](?=\s|$)|^[^\n]+/) || [""])[0], 160);
    const textOf = (list) =>
      [INTRO, ...list.map((n, i) => `${i + 1}. On "${clip(n.quote, 120)}": ${news(n).slice(-3).map((t) => `I asked "${clip(t.q, 120)}" and was told: ${gist(t.a)}`).join(" Then ")}`)].join("\n");

    // ---------- the line over the chat box ----------
    const chip = h("div", "tell");
    chip.innerHTML = `<button class="tell-go"><span class="ic">✎</span><span class="tell-n"></span></button><button class="tell-x" title="Leave them out" aria-label="Leave these notes out">✕</button>`;
    chip.style.display = "none";
    root.append(chip);
    const [go, out] = chip.children;
    let shown = false;
    let timer = 0;
    // The box as you see it: the rounded frame around the field you type in
    function frameOf(box) {
      let best = box;
      for (let e = box, i = 0; e && i < 7 && e !== document.body; e = e.parentElement, i++) {
        const r = e.getBoundingClientRect();
        if (r.height > innerHeight * 0.7) break;
        const c = getComputedStyle(e);
        if (parseFloat(c.borderTopLeftRadius) >= 8 && (parseFloat(c.borderTopWidth) || c.boxShadow !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(c.backgroundColor))) best = e;
      }
      return best.getBoundingClientRect();
    }
    function hide() {
      clearInterval(timer);
      timer = 0;
      if (shown) (chip.style.display = "none"), (shown = false);
    }
    function look() {
      const box = on() && site.composer();
      const typed = box && words(box);
      const list = typed && typed.trim() && !typed.includes(INTRO) ? due() : [];
      if (!list.length) return hide();
      const r = frameOf(box);
      if (r.top < 40) return hide(); // (no room over it)
      go.lastChild.textContent = `${list.length} note${list.length === 1 ? " goes" : "s go"} along`;
      go.title = `Your chat then knows what you asked in ${list.length === 1 ? "this note" : "these notes"}. Press to see it in the box first.`;
      chip.style.left = `${Math.round(Math.max(8, r.left + 10))}px`;
      chip.style.top = `${Math.round(r.top - 34)}px`;
      if (!shown) (chip.style.display = ""), (shown = true);
      timer = timer || setInterval(look, 400); // (the box grows, moves, or is emptied without a word)
    }
    const mark = (list) => {
      for (const n of list) n.told = n.turns.length;
      sent();
    };
    out.onclick = () => {
      mark(due());
      hide();
      site.composer()?.focus();
    };
    go.onclick = () => {
      const box = site.composer();
      const list = due();
      if (box && list.length && add(box, list)) mark(list);
      hide();
    };
    hear(window, "input", (e) => {
      const box = site.composer();
      if (box && e.target instanceof Node && (box === e.target || box.contains(e.target))) look();
    }, true);
    hear(window, "resize", () => shown && look());

    // ---------- with your message ----------
    function add(box, list) {
      const text = `\n\n${textOf(list)}`;
      box.focus();
      if (box.tagName === "TEXTAREA") {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, box.value + text);
        box.dispatchEvent(new Event("input", { bubbles: true }));
      } else {
        const r = document.createRange();
        r.selectNodeContents(box);
        r.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        document.execCommand("insertText", false, text);
      }
      return words(box).includes(INTRO);
    }
    // Where you were in your text, and back there (an editor may have made its text anew: then so many
    // letters in)
    const texts = (box) => ((w, all) => { for (let t; (t = w.nextNode()); ) all.push(t); return all; })(document.createTreeWalker(box, NodeFilter.SHOW_TEXT), []); // prettier-ignore
    const caret = (box) => {
      if (box.tagName === "TEXTAREA") return ((a, b) => () => box.setSelectionRange(a, b))(box.selectionStart, box.selectionEnd);
      const sel = getSelection();
      if (!sel.rangeCount || !box.contains(sel.focusNode)) return () => {};
      const [node, at] = [sel.focusNode, sel.focusOffset];
      const upTo = document.createRange();
      upTo.setStart(box, 0);
      upTo.setEnd(node, at);
      const letters = upTo.toString().length;
      return () => {
        if (box.contains(node) && at <= (node.data ?? node.childNodes).length) return sel.collapse(node, at);
        let left = letters;
        for (const t of texts(box)) {
          if (left <= t.data.length) return sel.collapse(t, left);
          left -= t.data.length;
        }
      };
    };
    // It wasn't sent after all: out again
    function takeOut(box, text) {
      if (!bare(words(box)).endsWith(bare(text))) return false; // (you changed something there: it's yours now)
      if (box.tagName === "TEXTAREA") {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, box.value.slice(0, box.value.lastIndexOf(INTRO)).trimEnd());
        box.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      let at = null;
      let before = null;
      for (const t of texts(box)) {
        if (t.data.includes(INTRO)) at = [t, t.data.lastIndexOf(INTRO)];
        else if (!at && t.data.trim()) before = [t, t.data.trimEnd().length];
      }
      if (!at) return false;
      if (!at[0].data.slice(0, at[1]).trim() && before) at = before;
      const r = document.createRange();
      r.setStart(...at);
      r.setEnd(box, box.childNodes.length);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      document.execCommand("delete");
      return true;
    }
    let going = null; // on its way with your message: it's in the box, and the site hasn't taken it yet
    let enterSends = true;
    // The site didn't take it (it's still answering, or Enter makes a new line for you)
    function back() {
      const { text, place } = going;
      const box = site.composer();
      going.out = true;
      if (box && takeOut(box, text)) place();
      return box;
    }
    function along(byEnter) {
      const box = on() && !(going && !going.out) && site.composer();
      if (!box || !words(box).trim() || words(box).includes(INTRO)) return;
      const list = due();
      if (!list.length) return;
      const own = bare(words(box));
      const text = textOf(list);
      const place = caret(box);
      if (!add(box, list)) return;
      const told = list.map((n) => [n, n.turns.length]);
      const it = (going = { text, place, out: false });
      hide();
      const long = words(box).length;
      const isSent = () => {
        going = null;
        for (const [n, k] of told) n.told = k;
        sent();
      };
      // (still answering: it won't take it, or at once)
      const till = performance.now() + (stopping(box) ? 700 : 2500);
      (function gone(first) {
        if (first) return setTimeout(gone, 0);
        if (going !== it) return;
        const now = site.composer();
        const has = now ? words(now) : "";
        // (you typed on before the site had emptied its box: what you wrote before is gone from it now)
        if (it.out ? !bare(has).startsWith(own.slice(0, 1)) : !has.includes(INTRO)) return isSent();
        if (!it.out && byEnter && has.length > long && bare(has).endsWith(bare(text))) {
          enterSends = false; // (a new line it is: yours, where you were)
          back().tagName === "TEXTAREA" ? newLine(now) : document.execCommand("insertParagraph");
          return (going = null);
        }
        if (performance.now() < till) return setTimeout(gone, 100);
        if (!it.out) back();
        going = null;
      })(true);
    }
    const newLine = (t) => {
      const at = t.selectionStart;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(t, `${t.value.slice(0, at)}\n${t.value.slice(t.selectionEnd)}`);
      t.setSelectionRange(at + 1, at + 1);
      t.dispatchEvent(new Event("input", { bubbles: true }));
    };
    // The chat box's own Stop button: the AI is answering
    function stopping(box) {
      for (let e = box.parentElement, i = 0; e && i < 7 && e !== document.body; e = e.parentElement, i++)
        if ([...e.querySelectorAll("button")].some((b) => /stop/i.test(`${b.getAttribute("aria-label") || ""} ${b.dataset.testid || ""}`) && b.getClientRects().length)) return true;
      return false;
    }
    // (a list the site opened over its box, for @ or /: there Enter picks something)
    const picking = (box) =>
      box.getAttribute("aria-expanded") === "true" || !!box.getAttribute("aria-activedescendant") ||
      [...document.querySelectorAll('[role="listbox"], [role="menu"]')].some((e) => !e.closest("nav, aside") && e.getClientRects().length);
    const inIt = (e) => ((box) => box && e.target instanceof Node && box.contains(e.target) && box)(site.composer());
    // You type on, or click in the box, before the site took it: Margin's words are out first
    const yours = (e) => e.isTrusted && going && !going.out && inIt(e) && back();
    hear(window, "pointerdown", yours, true);
    hear(window, "keydown", (e) => {
      if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
      yours(e);
      const cmd = e.ctrlKey || e.metaKey; // (sends too, for those whose Enter makes a new line)
      if (!e.isTrusted || !(enterSends || cmd) || e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.repeat || e.shiftKey || e.altKey) return;
      const box = inIt(e);
      if (box && !picking(box)) along(!cmd);
    }, true);
    hear(window, "click", (e) => {
      const b = e.isTrusted && e.target instanceof Element && e.target.closest('button, [role="button"]');
      if (!b || b.disabled || b.getAttribute("aria-disabled") === "true") return;
      const says = `${b.getAttribute("aria-label") || ""} ${b.dataset.testid || ""} ${b.id} ${b.className} ${b.type === "submit" ? "submit" : ""}`;
      if (!SENDISH.test(says) || NOT_SEND.test(b.getAttribute("aria-label") || "")) return;
      // (the one of the chat box, not of a message you're changing)
      const box = site.composer();
      for (let e = box, i = 0; e && i < 8; e = e.parentElement, i++) if (e.contains(b)) return along(false);
    }, true);
    return { asks, look: () => shown && look(), hide };
  },
};
