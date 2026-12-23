# Ideas and next steps

**One core idea (Dec 22): less prompting, more focus. Get your questions answered fast.** The problem: chats are endless scrolling, and once you ask more and more questions it's super hard to find the answer you want, and you lose track. The solution: fast, quick Margin answers, right beside the line. That's the version everyone downloads; everything else is optional. The Product Owner: "Sometimes if you try and do everything, you won't do anything well." New ideas wait until the basics are perfect.

**Margin doesn't replace Claude, ChatGPT or Gemini. It makes them smarter.** The lines you highlight are the most valuable thing in a chat, because you chose them. Margin makes collecting them effortless, then hands them back to the main chat ("Send to chat"), which is already good at planning and teaching. Margin does not build its own study system. **Margin bridges the AIs:** it doesn't belong to any one of them. Students study with Claude *and* ChatGPT *and* Gemini; Margin brings it all together and is the source of truth for your study progress, whichever AI the notes came from.

**Chats are messy. Notes matter. Margin keeps the notes.** Chats come and go and are naturally unorganised, which is fine: random questions are normal. Margin keeps the page visually neat, keeps what you marked as worth keeping, and makes it easy to find again.

**The moment Margin is for (Dec 6):** you're working through a past paper or problem set (often a PDF) with worked solutions from the chatbot. Problem 3 has 10 steps and you're stuck on step 4. Asking in the main chat drags it into pages about step 4, and you drift away from problem 3. Asking in Margin keeps the main chat on problem 3, and it never stops your flow: like raising your hand in a tutorial and carrying on working while you wait.

**This file is the shared page between the Product Owner, the Claude Project (ideas) and Claude Code (building). `main` is the source of truth.** Claude Code keeps it up to date after every change, without waiting for anyone:

- Set the **Status** when work starts (*In progress*) and when it ships (*Completed*, with the version or PR). Built items stay in the list so everyone can see they're done.
- When the Product Owner refines or changes an idea while building, edit its row to match, so the file says what was really decided.
- Commit those edits to `main` along with the work.

New ideas can come in as [issues](README.md#add-an-idea-or-a-bug-in-ten-seconds). Statuses: Inbox · Proposed · Planned · In progress · In review · Completed · Deferred · Blocked.

## A. Next steps (decided)

> **🔴 Before every step below: fix the ChatGPT bug** (questions look unsent, the tab reloads, notes fail). It's back after v1.2.0 and the Product Owner's number one priority (Dec 7). See [BUG_REPORTS](BUG_REPORTS.md). **Dec 23:** a fix is out in v1.3.0; it needs a try on the real chatgpt.com before this banner comes down.

Numbered and grouped into batches. Batches 1, 2 and 3 don't depend on each other and can be built at the same time; batch 1 matters most. Batch 4 is new (Dec 6, late): step 10 goes with step 1, steps 11 and 12 can run alongside anything. Claude Code can re-batch them where the code says otherwise, and says why here.

### Batch 1: Feed it back to the main chat

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 1 | **Group notes lightly by topic.** Notes on the same thing (e.g. *Double integrals*) sit together in the notes list, without you sorting anything. | Completed ([#44](https://github.com/fakitson/margin/pull/44), v1.2.0; [plan](plans/2026-12-06-batch-1-send-to-chat.md)) | Dec 6. Takes over "Make a note?" suggestions and "Review my notes on X" (the Product Owner: "super smart and important", but think the execution through). Subjects per note already exist. Light: no folders to manage, no new screens. |
| 2 | **Send to chat.** One tap puts the notes you got stuck on (for one topic or all) into the main chat box as a ready prompt, e.g. "Here's what I got stuck on: … Plan my revision around it." You check it and press Send; the main chat takes it from there. | Completed ([#44](https://github.com/fakitson/margin/pull/44), v1.2.0; [plan](plans/2026-12-06-batch-1-send-to-chat.md)) | Dec 6, the core of Margin: the main chat is good at planning, Margin gives it what you highlighted. Builds on what exists: *Ask about* Focus notes already fills the chat box, and *What I'm stuck on* downloads a .md, but both need Colours on. This should work for everyone, without colours, using *Where you got stuck* signals. Careful implementation. |
| 3 | **Use your data as well as possible.** What you highlight, ask again, get wrong or skip should shape every answer and what Send to chat sends. | Completed ([#44](https://github.com/fakitson/margin/pull/44), v1.2.0; [plan](plans/2026-12-06-batch-1-send-to-chat.md)) | Dec 6, the Product Owner: "data in general has to be used as effectively as possible." Was *Smarter struggle data* (a friend's suggestion). Margin already uses your "found hard" notes. |

### Batch 2: Make people feel good (and share it)

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 4 | **🔥 Streak counter, top right.** Days in a row you studied with Margin. | Completed ([#46](https://github.com/fakitson/margin/pull/46), v1.2.0; [plan](plans/2026-12-06-batch-2-streak-and-card.md)) | Dec 6, a must-have ("a HUNDRED percent"). No chatbot has one, and it makes people feel good. |
| 5 | **One shareable achievement card,** shown only at proud moments, never nagging. Lead stat: **scrolling saved / focus kept**; backup: **words of prompting saved**. | Completed ([#46](https://github.com/fakitson/margin/pull/46), v1.2.0; [plan](plans/2026-12-06-batch-2-streak-and-card.md)) | Dec 6. Replaces "share a note as a picture" (people share how good they are, not their notes). Numbers must be honest, worked out from real use. Comparing with friends comes later. Streak and stats can share one usage counter, so build 4 and 5 together. |

### Batch 3: Test me, no pressure

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 6 | **Test me stays fully optional.** Skipping it never turns a note red or amber. | Completed ([#42](https://github.com/fakitson/margin/pull/42), v1.2.0) | Dec 6. People skip to save time; that isn't struggling. |
| 7 | **Pick the Test me level in one tap** (easy / course / exam), no friction. | Completed ([#42](https://github.com/fakitson/margin/pull/42), v1.2.0) | Dec 6, "very useful and a no-brainer". Was *Choose a Test me level up front*. The automatic ladder keeps working from the level you pick. |

### Batch 4: Notes matter

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 10 | **Notes organised for you (BIG BUILD: needs a proper design plan before any code).** Margin keeps your notes in one place across Claude, ChatGPT and Gemini, sorted into folders by subject, still there long after the chat is gone. How it fits together: **Chat** = one chat on any AI; its floating notes stay beside their lines there. → **Session** = what *you* say it is, and it can span many chats and AIs (smart users open new chats mid-session). One button, **Start new session**, with a short name like *Studying Thermo Chapter 5*; every note you make, in any chat on any AI, goes into it until it ends, and one tap shows them all. → **Session notes** (the "final boss note") = when the session ends, its notes condensed into proper structured notes, never forced. → saved into the subject's **Folder**. **Folders page** = all notes from all chats and all AIs, organised by subject so nothing mixes. Decided (Dec 6): a session ends with an **End session** button, and also closes by itself after a while with no new notes; its folder is guessed from the session name, and you can change it. | Completed, all four parts (v1.2.0; [plan](plans/2026-12-06-step-10-sessions-and-folders.md)). **Part 1, sessions: built** ([#51](https://github.com/fakitson/margin/pull/51), v1.2.0): *Start a session* in the notes list and Margin's menu, notes from every chat and AI (and websites) join it, *See all* opens your notes page grouped by chat with *Show in chat*, *End* or 2 hours without a new note closes it. The four open questions were decided on the Product Owner's go (Dec 7) with the plan's proposals: see [DECISIONS](DECISIONS.md). **Part 3, Folders: built** ([#52](https://github.com/fakitson/margin/pull/52), v1.2.0): *Your notes* in Margin's menu, or *All notes* in any chat's notes list (on that chat's folder), opens one page with every note from every AI in folders by subject, A to Z, notes on the same topic together, search as you type, *Move to…* and *Rename* (onto another folder's name: one folder), each with Undo; notes are never rewritten for it. A session is filed in the folder its name points to (*Thermo* → *Thermodynamics*), and you can change it. The backup folder and the subjects offered to the AI follow your folder names. **Part 2, session notes: built** ([#53](https://github.com/fakitson/margin/pull/53), v1.2.0): ending a session in a chat offers *Make session notes*, and any session's page has it too; the AI used most in the session writes one page from its notes (key ideas, a part per topic in learning order, *Stuck:* parts explained again, *Check yourself* questions), shown arriving, kept with the session, copyable as Markdown, written to the backup folder (*Session notes/*), and made again with one tap (*Update them* once there are newer notes). **Part 4, sorting: built** ([#54](https://github.com/fakitson/margin/pull/54), v1.2.0): *Sort my notes into…* under your folders; type *Thermodynamics, Microeconomics, Dynamics* and the AI you use most puts every note in one of them (or none) in one go; you see where everything would go before anything changes (each folder, how many notes, from where, which ones; your folders on the left show it too), then *Keep* or *Undo* (Undo again after Keep). A folder whose notes all went to one of your names becomes it, so new notes on that subject go there by themselves. The study sheet for a session or a folder followed ([#57](https://github.com/fakitson/margin/pull/57)). Not yet: *Send to chat* with a whole session's stuck parts, folders and sessions on your other computers. | Dec 6 (late), the Product Owner: "This is a big build"; think properly about how to organise it first. Dec 6. The pain: in ChatGPT and Claude it's hard to find individual chats, notes and the things you want to memorise; even a Project's files are hard to see. Your highlight *is* the signal that something is worth keeping. Margin may guess where a note goes, but you always have the final say: rename and move notes and folders yourself, or tell it "sort my notes into Thermodynamics, Microeconomics and Dynamics" and AI sorts the existing notes into those courses in one go. Builds on step 1 (topic grouping) and the subject Margin already gives each note, so build them together. |
| 11 | **Share my findings.** One tap turns a chat's notes into a short annotated summary (the line, your question, the key answer), as a link or .md, for groupmates. | Completed ([#56](https://github.com/fakitson/margin/pull/56), v1.2.0): **Share** in a chat's notes list, **Share findings** for a session or a folder on your notes page. Made at once, no AI: each note's line, question and the key part of its answer (*Whole answer* for all of it). Untick what's private, retitle, then Copy (plain text for a group chat, formatted for a document), Save .md or Print. **As a link** waits on a decision: [#55](https://github.com/fakitson/margin/issues/55). | Dec 6, from a friend's group project: everyone shared 2-hour Claude chats, and the others had to scroll through all of them instead of reading the main findings. Read a page, not a book. Also spreads Margin: every summary shows it to a whole group. Can run in parallel with batch 1. |
| 12 | **Read a note big.** A clear, easy expand for long answers like derivations, and **Esc** shrinks it back. | Completed ([#50](https://github.com/fakitson/margin/pull/50), v1.2.0): *Read big* opens the note in the middle of the screen (up to 860 px wide, 16.5 px text) over a soft shade; a long note offers it in its caption; Esc, a click outside or the button shrinks it. Follow-ups and Test me still work inside. | Dec 6, a friend's devil's advocate: most people prefer reading explanations across the whole screen, and a small note is hard for a long derivation. A *Make it bigger* button already exists (560 px wide), but the Product Owner zoomed the browser instead, so it may be too hidden or not big enough. Make it obvious and properly readable; opening and closing must be effortless. Small and independent. |

### Batch 5: Simple, and perfect (Dec 22; before anything new)

| # | Next step | Status | Notes |
| --- | --- | --- | --- |
| 13 | **The simple version is what you download.** Double-press a line and you literally get the Margin note. That's it. Notes are **Brief** by default; everything else is optional. | Completed ([#62](https://github.com/fakitson/Margin/pull/62), v1.3.0) | Dec 22, the Product Owner: "margin has to be as easy to use as possible … I download margin is going to be the simple version. You know, you double press a line and you literally get the margin node. That's it. Even the node should be set to brief by default, because again, we want to save time, not make people's life more complicated." Built: **Study mode**, one switch in Settings, off by default, holds everything for studying (colours, Test me and Revise, flashcards, key ideas, study sheets, sessions, *Share my findings*, the streak). Whoever already used any of it keeps it. *More detail* gives a longer answer when you want one. |
| 14 | **Settings anyone understands.** | Completed ([#62](https://github.com/fakitson/Margin/pull/62), v1.3.0) | Dec 22: "even settings, it should be easy to understand what the functions are … even the settings options should be very intuitive." One screen: answer length, *Use Margin on any website*, Study mode, each with a line saying what it does; the rest under *More settings*. The first page after installing is now a text you can double-click for real. |
| 15 | **Double-click a line on any website, as smooth as in a chat.** | Completed ([#62](https://github.com/fakitson/Margin/pull/62), v1.3.0) | Dec 22: "margin on any website should also have the double click a line function - like on wikepedia you should be able to double click a line … Also it is not as smooth as it is in normal margin (like chat) … Like there is no connecting arrow yk?" Built: double-click a line (or a picture), a fine line from the note to its text, notes beside the text where there's room, scrolling with the page. |
| 16 | **Roomier and more intuitive.** | Completed ([#62](https://github.com/fakitson/Margin/pull/62), v1.3.0) | Dec 22: "One small thing - I feel like this is all cool and all but it all feels a bit cramped aesthetically. Fix it." and "it has to be more intuitive". Built: the notes list shows your notes, everything else is behind ⋯ under names that say what they do; more space in notes, the question box, Settings and the notes page. |
| 17 | **Market the most important thing.** The original slogan on top, "Less prompting. More focus.", then the problem (endless scrolling) and the solution (quick answers beside the line); the rest after that, briefly. | Completed ([#62](https://github.com/fakitson/Margin/pull/62), v1.3.0) | Dec 22: "we have to make sure that we market the most important thing, which is what margin did originally and what margin was built to do. Everything else should be optional." And later that day: "I like the original slogan, by the way." It's the headline of the website, the README, the link picture and the demo's cards; the store name and description say what Margin does, and the demo shows only that. |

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
| **Ask Margin on PDFs:** highlight a line in a lecture PDF open in the browser and get a fast answer beside it | In progress, **to look at, not to ship** | Dec 22, a friend's idea. **Decided Dec 22:** "The PDF viewer is cool, but we shouldn't really do it if the rest is not yet perfect. But just build it for now and let's check it out." **Built (Dec 23), not in a release:** PDFs keep opening in the browser's own viewer. A small, quiet button you can close (*Open with Margin*) opens Margin's own viewer, "like an Adobe viewer with Margin", where you double-click a line and the answer is beside it ("It has to, okay?"). One click takes you back. Each answer has its own *Keep*; the rest go when you close the PDF, with no settings and no pop-up. How it works: [plan](plans/2026-12-22-ask-margin-on-pdfs.md). What to look at, and what was found: [report](reports/2026-12-22-pdf-viewer.md). **Why a viewer of its own:** Chrome's and Edge's are closed to extensions, so an answer can't sit beside a line there ([first check](reports/2026-12-22-pdf-check.md)). **What the Product Owner said it's for:** you only have a small question about one line and don't want to upload the whole PDF to a chatbot. Getting answers fast is the main thing; no added friction; not a PDF editor, and not competing with PDF or note-taking apps. **Next:** the Product Owner looks at it, then says whether it goes further. |
| **Snip the screen:** drag a box around any part of the screen and ask about it, like Google Lens | Proposed | Only worth it if it works on lecture PDFs open in the browser; check that first. For asking about a line of text in a PDF, see *Ask Margin on PDFs*; this would cover diagrams and scanned pages. |
| **Ask both:** one note answered by Claude and ChatGPT side by side, with disagreements flagged | Inbox | Dec 6. The Product Owner: interesting, but not sure how useful it is. Costs two message limits. |
| **Flashcards from your most-asked concepts,** not only from saved notes | Inbox | Dec 3. Anki flashcards from notes and ★ key ideas already exist. |
| **Course and problem-set spaces** | Inbox | Dec 1, the original Margin idea. Mostly covered by Claude/ChatGPT Projects (step 8) and topic grouping (step 1). |
| **Group folder:** everyone in a group project drops their findings into one shared folder (e.g. *Insulating the room*) and Margin merges them into one overview; a spider diagram could be one view of it | Inbox | Dec 6. Start from *Share my findings* (step 11); a clean list first, the diagram only if people want it. |
| **Auto-expand a note when the answer starts arriving** (not while it's thinking); a setting, off by default | Inbox | Dec 6, a friend's idea. The Product Owner worries it breaks your flow: the point of Margin is that you keep reading while the answer comes. Leave it until *Read a note big* (step 12) has been tried. |

## C. Parked

| Idea | Status | Notes |
| --- | --- | --- |
| **Study skill "Domino":** a funny, shareable `SKILL.md` with short numbered answers and a "first domino" trail | Deferred | Dec 6: "cool, but I don't see it right now. Park it." |
| **Marketing campaign:** many notes at once, titled, organised, pinned beside the line, on any chatbot; funny and smart; aimed at ChatGPT's one-at-a-time side chat | Deferred | Important, not the focus now. What it leads with was decided on Dec 22 (step 17): the endless scrolling, then the quick answers. Tagline candidate (Dec 6): "Margin knows what you'll ask and the answer you want, so you just study." Don't claim "first". |
| **Margin for older, non-technical AI users** ("install, allow, done") | Deferred | Dec 3. A marketing angle more than a feature; the *Simpler* button covers the product side. |
| **Export to Notion** | Deferred | Markdown export and the backup folder work for importing by hand. |
| **MCP that exposes your notes;** ways to make money | Deferred | "Unimportant for now." |
| **Margin cloud account** | Deferred | Only after Margin is validated. Browser sync and the backup folder cover it. |
| **See PDFs and desktop apps** through screenshots or screen sharing | Deferred | "Much later." See *Snip the screen*. PDFs open in the browser are now their own idea: *Ask Margin on PDFs*. |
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
| **Waiting words:** "when you send a prompt on margin, you know how some ai's (chatbots) say 'thinking, building..' etc. Can we please implement the same so that the user knows how long more or less there is left? But it does not have to sound 'complex', it can be chill and cool words. Can be funny even." | Completed ([#58](https://github.com/fakitson/margin/pull/58), v1.2.0) | Dec 7, the Product Owner. A note waiting for its answer says a few easy words above the shimmer lines that move on as it goes: what it's doing first (*Reading your line…*, *Doing the maths…*, *Writing you a question…*), then *Thinking it through…*, *Almost there…*, and if it's slow, *Taking its time…* or *Worth the wait, hopefully…*. Timed by how long each AI usually takes to start answering, learnt on your computer. The notes list says the same, then *Writing…*. Chats and websites. **Dec 8, the Product Owner changed their mind:** the words are distracting; replace them with a small, pretty, satisfying loading circle like Claude Code's (see BUG_REPORTS). **Done (in review, Dec 22):** the words are gone; a small turning circle instead. |
| **Level across notes:** remember how you do in Test me per subject, and start new questions at that level | Completed ([v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0)) | Built as B8: a new note's first question starts up to one step from course level. |
| **Right-click menu that always names the page** ("Summarise this email") | Completed ([v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0)) | |

## Risks and observations

- **Small notes vs long explanations (Dec 6, a friend):** most people would rather read an explanation across the whole screen; a long derivation in a small note is hard to read. Answered by *Read a note big* (step 12) and by keeping notes short.
- **ChatGPT resists automatic sending (Dec 7).** It ignores a Send click or an Enter that a script makes, and since 2025 a `chatgpt.com/?q=` link only fills in the box. Margin sends with a real key press through Chrome's debugger (the "started debugging" bar for a second). If ChatGPT ever blocks that too, ChatGPT notes stop working until there's another way. Claude and Gemini don't do this.
- **ChatGPT could build this in.** It already has "Ask ChatGPT" on selected text and branching, and an OpenAI forum request (Dec 1 2026) asks for side chats and notes for learning. Claude has nothing like it yet.
- **Competitors (Dec 2 scan):** Offthread, Claudemot, LumiNote, Popup, Side Notes, Bubble. The idea isn't unique any more, but none had more than about 50 users. Margin's edge: studying, double-click, free and open source, Claude + ChatGPT + Gemini.
