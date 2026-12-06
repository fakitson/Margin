# Ideas

Ideas for Margin and where each one stands. Moving one into the [backlog](DEVELOPMENT_BACKLOG.md) is the Product Owner's decision. New ideas can come in as [issues](README.md#add-an-idea-or-a-bug-in-ten-seconds).

**This file is the shared page between the Product Owner, the Claude Project (ideas) and Claude Code (building). `main` is the source of truth.** Claude Code keeps it up to date after every change, without waiting for anyone:

- Set the **Status** when work starts (*In progress*) and when it ships (*Completed*, with the version or PR). Built ideas stay in the list so everyone can see they're done.
- When the Product Owner refines or changes an idea while building, edit its row to match, so the file says what was really decided.
- Commit those edits to `main` along with the work.

| Idea | Status | Notes |
| --- | --- | --- |
| **Project files as context:** when you're in a Claude or ChatGPT Project, notes also use the Project's files | Proposed | From the 1.0 vision ("project accessibility files"). Dec 6 code check (read only): on Claude the "✎ Margin notes" side chat is made inside the chat's Project, and on ChatGPT the background tab asks inside the project, so notes should already see the files. Gaps: ~~if claude.ai refuses, the side chat is made outside it without saying so~~ fixed in [#40](https://github.com/fakitson/Margin/pull/40): the note says so and the Project is tried again next time (if the Project can't be read at all, the note still goes outside it quietly); Claude's background-tab fallback always asks outside any Project; Gemini and website notes never use one. Not checked on the real site yet. The Product Owner keeps a Project per course with the whole course in it: notes must answer from inside it. |
| **Tell Margin your course once:** course, level, notation, textbook, exam date; every note uses it | Proposed | Dec 6. The Product Owner: "very important", part of the main goal of Margin knowing you and being tailored to you. Could come from the course Project above instead of being typed. |
| **Ask both:** one note answered by Claude and ChatGPT side by side, with disagreements flagged | Inbox | Dec 6. Only possible because Margin uses all your logins. The Product Owner: interesting, but not sure how useful it is. Costs two message limits. |
| **Share a note as a picture:** the line, your question and the answer as a clean, branded card for group chats and social media | Proposed | Dec 6. Every share shows Margin, built for going viral. Nothing like it in Margin yet. |
| **"Review my notes on X":** one button that goes through all your notes on a subject | Proposed | Was pencilled in for 1.2. |
| **Snip the screen:** drag a box around any part of the screen and ask about it, like Google Lens | Proposed | The natural next step after double-clicking a picture. |
| **Level across notes:** remember how you do in Test me per subject, and start new questions at that level | Completed ([v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0)) | Built as B8: a new note's first question starts up to one step from course level. |
| **Right-click menu that always names the page** ("Summarise this email") | Completed ([v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0)) | |
| **Choose a Test me level** up front (easy / course / exam) | Proposed | The automatic ladder may make this unnecessary. |
| **Smarter struggle data:** learn from what people find hard to tailor answers and prompts | Proposed | A friend's suggestion. Margin already uses your own "found hard" notes. |
| **MCP that exposes your notes** to other AI tools; ways to make money | Deferred | "Unimportant for now." |
| **Chrome Web Store listing** | Proposed | Easier install and automatic updates. Dec 6, the Product Owner: only once the product is fully ready. Edge Add-ons is free. |
| **"Make a note?" suggestions:** when the same topic keeps coming up in your questions, offer to save a study note under that topic (e.g. *Double integrals*), grouped per course | Proposed | Dec 2. The lines people ask about show what's hard. Subjects per note, *Where you got stuck* and "remembers what you found hard" already exist; the suggestion itself doesn't. Probably behind Study tools so it never nags. |
| **Course and problem-set spaces:** a course you can see and pick, problem sets grouping their chats, memory shared across them | Inbox | Dec 1, the original Margin idea. Partly there through subjects and memory across chats on the same subject. |
| **See PDFs and desktop apps,** not just web pages, through screenshots or screen sharing | Deferred | Dec 3, "much later". Overlaps with *Snip the screen*. Margin's strength today is no own AI and no screen sharing. |
| **Flashcards from your most-asked concepts,** not only from saved notes | Inbox | Dec 3. Anki flashcards from notes and ★ key ideas already exist. |
| **Export to Notion** | Inbox | Dec 2. Claudemot and LumiNote do it. Markdown export and the backup folder already work for importing by hand. |
| **Study skill "Domino":** one funny, shareable `SKILL.md` (claude.ai, Claude Code, ChatGPT custom instructions) with short numbered answers, a one-line "first domino" trail under each answer, and a `/notes` study sheet | Proposed | Dec 2, inspired by Caveman. People study prompt after prompt "like dominoes" and lose the first one. Proposal written, waiting for a go-ahead. Working name. |
| **Margin for older, non-technical AI users** ("install, allow, done"; hate slop and scrolling) | Inbox | Dec 3. A Simple mode for them shipped in v0.20 and was removed in v0.29 (now the *Simpler* button). Open: a marketing angle, or its own setup? |
| **Margin cloud account** | Deferred | Only after Margin is validated (Dec 3). Browser sync and the backup folder cover it until then. |
| **Firefox add-on listing** | Deferred | The Firefox build is experimental; no competitors there yet (Dec 2 scan). |
| **Safari** | Deferred | The very last step, after Margin is finished and on the Chrome Web Store. Needs a Mac, Xcode and a paid Apple developer account. |
| **Marketing angle:** many notes at once, each titled, organised, colour-tracked, pinned beside the line, on any chatbot; funny and smart | Proposed | Dec 3. Aimed at ChatGPT's side chat (one at a time, unnamed, hard to find again). Don't claim "first". |

## Risks and observations

- **ChatGPT could build this in.** It already has "Ask ChatGPT" on selected text and branching, and an OpenAI forum request (Dec 1 2026) asks for side chats and notes for learning. Claude has nothing like it yet.
- **Competitors (Dec 2 scan):** Offthread, Claudemot, LumiNote, Popup, Side Notes, Bubble. The idea isn't unique any more, but none had more than about 50 users. Margin's edge: studying, double-click, free and open source, Claude + ChatGPT + Gemini.
