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
      timer = timer || setInterval(look, 400); // (the box grows, moves, or is emptied without a word)
      const r = frameOf(box);
      if (r.top < 40 || !fits(box)) return void (shown && ((chip.style.display = "none"), (shown = false))); // (no room over it)
      go.lastChild.textContent = `${list.length} note${list.length === 1 ? " goes" : "s go"} along`;
      go.title = `Your chat then knows what you asked in ${list.length === 1 ? "this note" : "these notes"}. Press to see it in the box first.`;
      chip.style.left = `${Math.round(Math.max(8, r.left + 10))}px`;
      chip.style.top = `${Math.round(r.top - 34)}px`;
      if (!shown) (chip.style.display = ""), (shown = true);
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
    for (const what of ["paste", "drop"]) hear(window, what, (e) => inIt(e) && setTimeout(look), true); // (some editors put it in themselves, and nobody is told)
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
    // The buttons around the box, as far as you see them
    function buttons(box) {
      for (let e = box.parentElement, i = 0; e && i < 7 && e !== document.body; e = e.parentElement, i++) {
        const all = [...e.querySelectorAll("button")].filter((b) => b.getClientRects().length).map((b) => [b, `${b.getAttribute("aria-label") || ""} ${b.dataset.testid || ""}`]);
        if (all.some(([, says]) => /stop/i.test(says) || (SENDISH.test(says) && !NOT_SEND.test(says)))) return all;
      }
      return [];
    }
    const off = (b) => b.disabled || b.getAttribute("aria-disabled") === "true";
    // Can they go along now? Not while the AI is answering (the site doesn't take your message then), nor
    // behind a code block or a list (they'd be in it). Then they go with your next message.
    const fits = (box) => !buttons(box).some(([, says]) => /stop/i.test(says)) && !(box.tagName !== "TEXTAREA" && box.lastElementChild?.matches("pre, ul, ol, blockquote"));
    // ...nor while Send is off (a file is still on its way there)
    const sendOff = (box) => ((all) => all.length > 0 && all.every(([b]) => off(b)))(buttons(box).filter(([, says]) => SENDISH.test(says) && !NOT_SEND.test(says)));

    // Where you were in your text, or what you had selected, and back there (an editor may have made its
    // text anew: then so many letters in)
    const texts = (box) => ((w, all) => { for (let t; (t = w.nextNode()); ) all.push(t); return all; })(document.createTreeWalker(box, NodeFilter.SHOW_TEXT), []); // prettier-ignore
    function spot(box, node, at) {
      const upTo = document.createRange();
      upTo.setStart(box, 0);
      upTo.setEnd(node, at);
      const letters = upTo.toString().length;
      return () => {
        if (box.contains(node) && at <= (node.data ?? node.childNodes).length) return [node, at];
        let left = letters;
        for (const t of texts(box)) {
          if (left <= t.data.length) return [t, left];
          left -= t.data.length;
        }
        return [box, box.childNodes.length];
      };
    }
    const caret = (box) => {
      if (box.tagName === "TEXTAREA") return ((a, b) => () => box.setSelectionRange(a, b))(box.selectionStart, box.selectionEnd);
      const sel = getSelection();
      if (!sel.rangeCount || !box.contains(sel.anchorNode) || !box.contains(sel.focusNode)) return () => {};
      const [a, b] = [spot(box, sel.anchorNode, sel.anchorOffset), spot(box, sel.focusNode, sel.focusOffset)];
      return () => sel.setBaseAndExtent(...a(), ...b());
    };
    // It wasn't sent after all: out again
    const THING = "img, picture, video, canvas, svg, [contenteditable=false]"; // (a picture, a mention: no letters to go by)
    function takeOut(box, text) {
      if (!bare(words(box)).endsWith(bare(text))) return false; // (you changed something there: it's yours now)
      if (box.tagName === "TEXTAREA") {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, box.value.slice(0, box.value.lastIndexOf(INTRO)).trimEnd());
        box.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      const intro = texts(box).findLast((t) => t.data.includes(INTRO));
      if (!intro) return false;
      const r = document.createRange();
      r.setStart(intro, intro.data.lastIndexOf(INTRO));
      if (!intro.data.slice(0, r.startOffset).trim()) {
        // (from the end of the last thing that's yours)
        const mine = texts(box).findLast((t) => t.data.trim() && t !== intro && t.compareDocumentPosition(intro) & 4 && !t.parentElement.closest(THING));
        const thing = [...box.querySelectorAll(THING)].findLast((e) => e.compareDocumentPosition(intro) & 4 && !e.parentElement.closest(THING) && (!mine || mine.compareDocumentPosition(e) & 4));
        if (thing) r.setStartAfter(thing);
        else if (mine) r.setStart(mine, mine.data.trimEnd().length);
      }
      r.setEnd(box, box.childNodes.length);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      document.execCommand("delete");
      return true;
    }
    // On its way with your message: it's in the box, and the site hasn't taken it yet. (out: you did
    // something there first, so it's out again; the site may still take what it saw. has: what the box says
    // since you last touched it: if it's less by then, that was the site, and your message is sent)
    let going = null;
    let enterSends = true;
    const says = (box) => (box ? bare(words(box)) : "");
    const emptied = (it, box) => says(box).length < it.has.length;
    function back() {
      const { text, place } = going;
      const box = site.composer();
      const here = root.getRootNode().activeElement || document.activeElement;
      const sel = getSelection();
      const picked = box && sel.rangeCount && (box.tagName === "TEXTAREA" ? !sel.isCollapsed : !box.contains(sel.anchorNode)) && [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset];
      going.out = true;
      if (box && takeOut(box, text) && !picked) place();
      // (you're somewhere else by now: you selected something, or type there)
      if (picked) box.blur(), sel.setBaseAndExtent(...picked);
      if (box && here && here !== document.body && !box.contains(here)) here.focus({ preventScroll: true });
      going.has = says(box);
      return box;
    }
    function along(byEnter) {
      const box = on() && !going && site.composer();
      const there = box && words(box).includes(INTRO); // (Ctrl+Z put them back)
      if (!box || !(shown || there) || !words(box).trim() || !fits(box) || sendOff(box)) return;
      const list = due();
      if (!list.length) return;
      const text = textOf(list);
      const place = caret(box);
      if (there ? !bare(words(box)).endsWith(bare(text)) : !add(box, list)) return;
      const told = list.map((n) => [n, n.turns.length]);
      const long = words(box).length;
      hide();
      const it = (going = { text, place, out: false, has: "", touched: false });
      it.sent = () => {
        going = null;
        for (const [n, k] of told) n.told = k;
        sent();
      };
      const till = performance.now() + 5000;
      setTimeout(function gone() {
        if (going !== it) return;
        const now = site.composer();
        const has = now ? words(now) : "";
        if (it.out ? !it.touched && emptied(it, now) : !has.includes(INTRO)) return it.sent();
        if (!it.out && byEnter && has.length > long && bare(has).endsWith(bare(text))) {
          enterSends = false; // (a new line it is: yours, where you were)
          back().tagName === "TEXTAREA" ? newLine(now) : document.execCommand("insertParagraph");
          return (going = null);
        }
        if (performance.now() < till) return setTimeout(gone, 100);
        if (!it.out) back();
        going = null;
      });
    }
    const newLine = (t) => {
      const at = t.selectionStart;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(t, `${t.value.slice(0, at)}\n${t.value.slice(t.selectionEnd)}`);
      t.setSelectionRange(at + 1, at + 1);
      t.dispatchEvent(new Event("input", { bubbles: true }));
    };
    // (a list the site opened over its box, for @ or /: there Enter picks something)
    const picking = (box) =>
      box.getAttribute("aria-expanded") === "true" || !!box.getAttribute("aria-activedescendant") ||
      [...document.querySelectorAll('[role="listbox"], [role="menu"]')].some((e) => !e.closest("nav, aside") && e.getClientRects().length);
    const inIt = (e) => ((box) => box && e.target instanceof Node && box.contains(e.target) && box)(site.composer());
    // You type on, or click in the box, before the site took it: Margin's words are out first
    function yours(e) {
      const it = going;
      const box = it && e.isTrusted && inIt(e);
      if (!box) return;
      if (!it.out) back();
      else if (!it.touched && emptied(it, box)) return it.sent();
      it.touched = true;
      setTimeout(() => ((it.touched = false), (it.has = says(site.composer()))));
    }
    for (const what of ["pointerdown", "beforeinput", "paste", "cut", "drop"]) hear(window, what, yours, true);
    hear(window, "keydown", (e) => {
      if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
      yours(e);
      const cmd = e.ctrlKey || e.metaKey; // (sends too, for those whose Enter makes a new line)
      if (!e.isTrusted || e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.repeat || e.shiftKey || e.altKey) return;
      const box = inIt(e);
      if (!box) return;
      going = null; // (sent once more)
      const at = getSelection().focusNode;
      const inCode = at && box.contains(at) && (at.closest ? at : at.parentElement).closest("pre, li"); // (there Enter is a new line)
      if ((enterSends || cmd) && !inCode && !picking(box)) along(!cmd);
    }, true);
    hear(window, "click", (e) => {
      const b = e.isTrusted && e.target instanceof Element && e.target.closest('button, [role="button"]');
      if (!b || off(b)) return;
      const name = `${b.getAttribute("aria-label") || ""} ${b.dataset.testid || ""} ${b.id} ${b.className} ${b.type === "submit" ? "submit" : ""}`;
      if (!SENDISH.test(name) || NOT_SEND.test(b.getAttribute("aria-label") || "")) return;
      // (the one of the chat box, not of a message you're changing)
      const box = site.composer();
      for (let e = box, i = 0; e && i < 8; e = e.parentElement, i++) if (e.contains(b)) return (going && going.out && (going = null)), along(false);
    }, true);
    return { asks, look: () => shown && look(), hide };
  },
};
