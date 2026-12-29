// Study mode's files: flashcards for Anki, and your open questions for class.
window.MarginCards = {
  create({ STUDY, site, convKey, notes, fromStore, noteTitle, firstPerson, stuckNotes, levelOf, levels, signed, codeIn, esc, clip1, toast, toastSeen, bar, isDeadContext }) {
    // The same, as a file: every stuck note in full (the line, your questions, what you were told so
    // far), ending in a ready-made prompt. Drop it into this chat or any AI to get it all answered.
    function stuckFile(topic) {
      const list = stuckNotes(topic);
      if (!list.length) return toast("Nothing you got stuck on yet."), 0;
      const md = [
        `# What I'm stuck on · ${site.title()}`,
        "",
        `_${list.length} part${list.length === 1 ? "" : "s"} I got stuck on${topic ? ` in ${topic}` : ""}, from Margin · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}_`,
        "",
      ];
      list.forEach((n, i) => {
        const why = STUDY ? firstPerson(STUDY.struggle(n).why) : "";
        md.push(`## ${i + 1}. ${noteTitle(n)}`, "", `> ${String(n.quote || "").replace(/\n/g, "\n> ")}`, "", ...(why ? [`_Why it's hard for me: ${why}._`, ""] : []));
        n.turns.forEach((t) => md.push(...window.MarginMd.aboutMd(t.on), `**I asked:** ${t.q}`, "", t.a ? `**I was told:** ${signed(t.a)}` : "_(no answer yet)_", ""));
      });
      md.push(
        "---",
        "",
        "## Please help me with these",
        "",
        `I'm studying and the ${list.length === 1 ? "part above is" : `${list.length} parts above are`} where I'm stuck. Go through ${list.length === 1 ? "it" : "them one at a time, in order"}:`,
        "",
        "- Explain each one simply and clearly, building on what I was already told rather than repeating it.",
        "- Point out any misunderstanding you can spot in my questions.",
        "- Show how each connects to the rest of the problem" + (list.length > 1 ? ", and how they connect to each other." : "."),
        "- Finish with one short question per point so I can check I've really got it.",
        ""
      );
      download(md.join("\n"), `What I'm stuck on ${new Date().toISOString().slice(0, 10)}.md`);
      return list.length;
    }
    function download(text, name) {
      const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.documentElement.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }

    // Every note from every chat (Claude, ChatGPT and Gemini), for the flashcards. Newest chats
    // first; this chat's notes as they are right now.
    async function allChats() {
      let all = {};
      try {
        all = await chrome.storage.local.get(null);
      } catch (e) {
        toast(isDeadContext(e) ? "Margin was updated. Reload this page to export." : "Couldn't read your notes. Try again.");
        return null;
      }
      const chats = [];
      for (const [k, v] of Object.entries(all)) {
        const m = k.match(/^margin:(claude|chatgpt|gemini):(.+)$/);
        if (!m || !v || !Array.isArray(v.notes) || !v.notes.length) continue;
        const here = m[1] === site.name && m[2] === convKey();
        chats.push({
          site: m[1],
          title: here ? site.title() : v.chatTitle || "Untitled chat",
          url: here ? location.href.split("#")[0] : v.url || "",
          updated: here ? Date.now() : v.updated || 0,
          notes: here ? notes() : fromStore(v).notes,
        });
      }
      chats.sort((a, b) => b.updated - a.updated);
      return chats;
    }
    // "Flashcards": every note from every chat as a deck for Anki (File → Import), one card per
    // note: the front is what it's about, the back what you were told. Formulas stay formulas
    // (Anki's MathJax), and each card is tagged with its subject and how well you know it.
    // The file's header lines set everything Anki's import asks (cards, deck, tags), so it's
    // File → Import → Import: cards land in a "Margin" deck, one sub-deck per subject. Anki knows
    // a card again by its front, so importing a newer file updates the cards you have, nothing doubles.
    const cardHtml = (t) =>
      signed(t)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => `\\[${m}\\]`)
        .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, a, m) => `${a}\\(${m}\\)`)
        .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
        .replace(/\t/g, " ")
        .replace(/\r?\n/g, "<br>");
    const tagOf = (x) => String(x || "").trim().replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_-]/gu, "");
    async function exportCards() {
      const chats = await allChats();
      if (!chats) return 0;
      const rows = [];
      for (const c of chats)
        for (const n of c.notes) {
          const said = n.turns.filter((t) => t.a && t.kind !== "quiz" && t.kind !== "check");
          if (!said.length) continue;
          const code = codeIn(n.quote);
          const line = code == null ? `<i>${cardHtml(clip1(n.quote, 300))}</i>` : `<code style="white-space:pre-wrap">${esc(code.slice(0, 300)).replace(/\t/g, "  ").replace(/\r?\n/g, "<br>")}</code>`;
          const front = `<b>${cardHtml(noteTitle(n))}</b>${n.quote ? `<br><br>${line}` : ""}`;
          const back = said.map((t, i) => (i ? `${t.on ? `<i>${cardHtml(clip1(t.on, 300))}</i><br>` : ""}<b>${cardHtml(t.q)}</b><br>` : "") + cardHtml(t.a)).join("<hr>");
          const tags = ["Margin", tagOf(n.subject), levelOf(n) ? tagOf(levels()[n.level].name) : "", tagOf(c.title).slice(0, 40)].filter(Boolean).join(" ");
          const sub = String(n.subject || "").replace(/[\t\r\n]|::/g, " ").replace(/\s+/g, " ").trim();
          rows.push(`${front}\t${back}\t${tags}\t${sub ? `Margin::${sub}` : "Margin"}`);
        }
      if (!rows.length) return toast("No notes to make flashcards from yet."), 0;
      const head = ["#separator:tab", "#html:true", "#notetype:Basic", "#deck:Margin", "#tags column:3", "#deck column:4"];
      const file = new Blob([[...head, ...rows].join("\n")], { type: "text/plain;charset=utf-8" });
      const name = `Margin flashcards ${new Date().toISOString().slice(0, 10)}.txt`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = name;
      document.documentElement.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      const count = rows.length;
      const info = { count, file: name };
      // the first times, the notes list shows what to do with the file, step by step (until you say Got it)
      if (!toastSeen().cardsHelp && bar) return { ...info, help: true };
      toast(`${count} flashcard${count === 1 ? "" : "s"} saved to Downloads. Open them in Anki: File → Import.`, 6000, bar && { label: "How?", run: () => bar.showCardsHelp(info) });
      return info;
    }

    return { exportCards, stuckFile };
  },
};
