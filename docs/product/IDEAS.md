# Ideas and next steps

**Margin doesn't replace Claude, ChatGPT or Gemini. It makes them smarter.** The lines you highlight are the most valuable thing in a chat, because you chose them. Margin makes collecting them effortless, then hands them back to the main chat ("Send to chat"), which is already good at planning and teaching. Margin does not build its own study system.

**This file is the shared page between the Product Owner, the Claude Project (ideas) and Claude Code (building). `main` is the source of truth.** Claude Code keeps it up to date after every change, without waiting for anyone:

- Set the **Status** when work starts (*In progress*) and when it ships (*Completed*, with the version or PR). Built items stay in the list so everyone can see they're done.
- When the Product Owner refines or changes an idea while building, edit its row to match, so the file says what was really decided.
- Commit those edits to `main` along with the work.

New ideas can come in as [issues](README.md#add-an-idea-or-a-bug-in-ten-seconds). Statuses: Inbox · Proposed · Planned · In progress · In review · Completed · Deferred · Blocked.

## A. Next steps (decided)

Numbered and grouped into batches. Batches 1, 2 and 3 don't depend on each other and can be built at the same time; batch 1 matters most. Claude Code can re-batch them where the code says otherwise, and says why here.

### Batch 1: Feed it back to the main chat

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 1 | **Group notes lightly by topic.** Notes on the same thing (e.g. *Double integrals*) sit together in the notes list, without you sorting anything. | In review (PR next, see [plan](plans/2026-12-06-batch-1-send-to-chat.md)) | Dec 6. Takes over "Make a note?" suggestions and "Review my notes on X" (the Product Owner: "super smart and important", but think the execution through). Subjects per note already exist. Light: no folders to manage, no new screens. |
| 2 | **Send to chat.** One tap puts the notes you got stuck on (for one topic or all) into the main chat box as a ready prompt, e.g. "Here's what I got stuck on: … Plan my revision around it." You check it and press Send; the main chat takes it from there. | In review (PR next, see [plan](plans/2026-12-06-batch-1-send-to-chat.md)) | Dec 6, the core of Margin: the main chat is good at planning, Margin gives it what you highlighted. Builds on what exists: *Ask about* Focus notes already fills the chat box, and *What I'm stuck on* downloads a .md, but both need Colours on. This should work for everyone, without colours, using *Where you got stuck* signals. Careful implementation. |
| 3 | **Use your data as well as possible.** What you highlight, ask again, get wrong or skip should shape every answer and what Send to chat sends. | In review (PR next, see [plan](plans/2026-12-06-batch-1-send-to-chat.md)) | Dec 6, the Product Owner: "data in general has to be used as effectively as possible." Was *Smarter struggle data* (a friend's suggestion). Margin already uses your "found hard" notes. |

### Batch 2: Make people feel good (and share it)

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 4 | **🔥 Streak counter, top right.** Days in a row you studied with Margin. | Planned | Dec 6, a must-have ("a HUNDRED percent"). No chatbot has one, and it makes people feel good. |
| 5 | **One shareable achievement card,** shown only at proud moments, never nagging. Lead stat: **scrolling saved / focus kept**; backup: **words of prompting saved**. | Planned | Dec 6. Replaces "share a note as a picture" (people share how good they are, not their notes). Numbers must be honest, worked out from real use. Comparing with friends comes later. Streak and stats can share one usage counter, so build 4 and 5 together. |

### Batch 3: Test me, no pressure

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 6 | **Test me stays fully optional.** Skipping it never turns a note red or amber. | Completed ([#42](https://github.com/fakitson/margin/pull/42), next release) | Dec 6. People skip to save time; that isn't struggling. |
| 7 | **Pick the Test me level in one tap** (easy / course / exam), no friction. | Completed ([#42](https://github.com/fakitson/margin/pull/42), next release) | Dec 6, "very useful and a no-brainer". Was *Choose a Test me level up front*. The automatic ladder keeps working from the level you pick. |

### Checks

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 8 | **Check on the real site that notes in a Claude Project answer from the Project's files.** | Planned | Check only. The Product Owner keeps one Project per course with the whole course in it, so notes must answer from inside it. Code check (Dec 6): the side chat is made inside the chat's Project; [#40](https://github.com/fakitson/Margin/pull/40) makes a refused Project visible and retries it. Remaining gaps: if the Project can't be read at all, the note goes outside quietly; Claude's background-tab fallback always asks outside any Project; Gemini and website notes never use one. ChatGPT asks inside its project. |

### Final step

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 9 | **Chrome Web Store** (and Edge Add-ons, which is free) | Planned, last | Only once the product is fully ready. Not an idea, the final step. |

## B. Maybe

| Idea | Status | Notes |
| --- | --- | --- |
| **Snip the screen:** drag a box around any part of the screen and ask about it, like Google Lens | Proposed | Only worth it if it works on lecture PDFs open in the browser; check that first. |
| **Ask both:** one note answered by Claude and ChatGPT side by side, with disagreements flagged | Inbox | Dec 6. The Product Owner: interesting, but not sure how useful it is. Costs two message limits. |
| **Flashcards from your most-asked concepts,** not only from saved notes | Inbox | Dec 3. Anki flashcards from notes and ★ key ideas already exist. |
| **Course and problem-set spaces** | Inbox | Dec 1, the original Margin idea. Mostly covered by Claude/ChatGPT Projects (step 8) and topic grouping (step 1). |

## C. Parked

| Idea | Status | Notes |
| --- | --- | --- |
| **Study skill "Domino":** a funny, shareable `SKILL.md` with short numbered answers and a "first domino" trail | Deferred | Dec 6: "cool, but I don't see it right now. Park it." |
| **Marketing:** many notes at once, titled, organised, pinned beside the line, on any chatbot; funny and smart; aimed at ChatGPT's one-at-a-time side chat | Deferred | Important, not the focus now. Must be study-specific. Tagline candidate (Dec 6): "Margin knows what you'll ask and the answer you want, so you just study." Don't claim "first". |
| **Margin for older, non-technical AI users** ("install, allow, done") | Deferred | Dec 3. A marketing angle more than a feature; the *Simpler* button covers the product side. |
| **Export to Notion** | Deferred | Markdown export and the backup folder work for importing by hand. |
| **MCP that exposes your notes;** ways to make money | Deferred | "Unimportant for now." |
| **Margin cloud account** | Deferred | Only after Margin is validated. Browser sync and the backup folder cover it. |
| **See PDFs and desktop apps** through screenshots or screen sharing | Deferred | "Much later." See *Snip the screen*. |
| **Firefox add-on listing** | Deferred | The Firefox build is experimental. |
| **Safari** | Deferred | After the Chrome Web Store. Needs a Mac, Xcode and a paid Apple account. |

## Dropped

| Idea | Why |
| --- | --- |
| **Tell Margin your course once** | Dec 6: Margin should already know the course from the Project or the chat. |
| **Red-to-green and exam-ready stats** | Dec 6: too subjective. |
| **Share a note as a picture** | Dec 6: replaced by the achievement card (step 5). |

## Done

| Idea | Status | Notes |
| --- | --- | --- |
| **Level across notes:** remember how you do in Test me per subject, and start new questions at that level | Completed ([v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0)) | Built as B8: a new note's first question starts up to one step from course level. |
| **Right-click menu that always names the page** ("Summarise this email") | Completed ([v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0)) | |

## Risks and observations

- **ChatGPT could build this in.** It already has "Ask ChatGPT" on selected text and branching, and an OpenAI forum request (Dec 1 2026) asks for side chats and notes for learning. Claude has nothing like it yet.
- **Competitors (Dec 2 scan):** Offthread, Claudemot, LumiNote, Popup, Side Notes, Bubble. The idea isn't unique any more, but none had more than about 50 users. Margin's edge: studying, double-click, free and open source, Claude + ChatGPT + Gemini.
