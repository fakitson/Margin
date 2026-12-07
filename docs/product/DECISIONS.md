# Decisions

Significant product and technical choices, newest first.

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-07 | **Step 10's four open questions, decided by Claude Code on the Product Owner's go ("do everything") from its own proposals; each is easy to change:** (1) a session closes by itself after **2 hours** without a new note, ending at its last note; (2) notes made **outside** a session still go into their subject's folder (part 3), just not into a session; (3) Margin **doesn't offer** to start a session by itself: you say what a session is; (4) session notes (part 2) are written by **the AI you used most** in the session. | The plan's proposals; nothing came back against them. Sessions are yours, and nothing nags. |
| 2026-12-07 | Sessions (step 10 part 1): a session only **lists** its notes (`{ key, id }`); notes stay in their chats. A session ended with **no notes** is simply dropped. An ended one can be picked up again (**Continue it**, 2 more hours). Removing a session never deletes a note. Sessions stay on this device for now (they don't sync yet). One notes page (`notebook.html`) shows sessions now and gets the folders in part 3. | Nothing moved means nothing breaks: older notes, Export, the backup folder and sync work as before. An empty session has nothing to keep. A long break shouldn't split one evening's work in two. |
| 2026-12-07 | No `chatgpt.com/?q=` link to send a question, ever. If ChatGPT won't take it after real key presses and a real click, the note says so. | ChatGPT only fills in the box from such a link now, and the reload made a sent-looking question sit there unsent. |
| 2026-12-07 | Margin's helper tabs keep themselves awake (they hold a Web Lock), and the Margin tab group stays folded at all times. | Chrome freezes tabs in a folded group. Opening the group only while answering still left the tab frozen between questions. |
| 2026-12-06 | A session ends with an **End session** button, and closes by itself after a while with no new notes. Its folder is guessed from the session name; you can change it. | Simple for the user, and no session is left open forever. |
| 2026-12-06 | **Margin bridges the AIs** and is the source of truth for study progress. Notes live in Margin, not in any one chatbot: Chat → Session (you start it with one button and a name; it can span many chats and AIs) → Session notes (the "final boss note") → Folder (subject); a Folders page shows all notes from every chat and AI. Big build: design plan first. | Students use several AIs at once; their notes shouldn't be split or mixed up between them. |
| 2026-12-06 | **"Chats are messy. Notes matter. Margin keeps the notes."** Margin organises your notes for you (folders by course and topic, across all chatbots); your highlight is what makes something worth keeping. Margin may guess where notes go; you can always move and rename them yourself, or name your courses and let AI sort existing notes into them. | Finding things again in chat history is a real pain; chats should stay free and messy. |
| 2026-12-06 | Next steps added: *Share my findings* (annotated summary for groupmates) and *Read a note big* (easy expand, Esc to shrink). Auto-expand while an answer arrives stays a maybe. | Group work wastes time reading whole chats; long derivations need room; Margin must never break your flow. |
| 2026-12-06 | **Margin makes Claude, ChatGPT and Gemini smarter; it doesn't replace them.** It collects what you highlight and feeds it back to the main chat (*Send to chat*). No study system built inside Margin. | What you choose to highlight is the most valuable input; the main chat is already good at planning and teaching. |
| 2026-12-06 | IDEAS.md is ordered: numbered next steps in batches, then Maybe, Parked, Dropped, Done. Claude Code keeps it current after every change. | One page everyone reads to stay on the same page; GitHub `main` is the source of truth. |
| 2026-12-06 | A 🔥 streak counter in the top right is a must-have. | No chatbot has one, and it makes people feel good. |
| 2026-12-06 | One shareable achievement card, only at proud moments: lead with scrolling saved / focus kept, words of prompting saved as backup. Honest numbers. Friends later. | People share how good they are, not their notes; inflated numbers get called out. |
| 2026-12-06 | No red-to-green or exam-ready stats. | Too subjective. |
| 2026-12-06 | Test me stays fully optional; skipping it never turns a note red or amber. The level can be picked in one tap. | Skipping to save time isn't struggling; no friction. |
| 2026-12-06 | No "tell Margin your course" setting. | Margin should know the course from the Project or the chat. |
| 2026-12-06 | Domino study skill parked. Chrome Web Store is the final step, once Margin is fully ready. | Not the focus now. |
| 2026-12-06 | Claude Code did tasks T1–T6 itself rather than wait for the executor agents. | The Product Owner's agents are out for about two days; the work was ready to do. |
| 2026-12-06 | A new note's first Test me question can start one step from course level, based on your Test me answers on the same subject in your other chats over the last 30 days. Never more than one step. | Start where you are, without guessing too much from other chats. |
| 2026-12-06 | Don't change the claude.ai picture upload order until it's been checked on the real site (B9 waits for B1). | The research points one way, but changing it blind could make things worse. |
| 2026-12-06 | Scrolling saved counts down and back (×2): how far below the line the chat ended when you asked, twice, at most 30 screens each way. | Asking in the main chat means scrolling down to the answer and usually all the way back up to where you were reading. |
| 2026-12-05 | Adopt the [development architecture](DEVELOPMENT_ARCHITECTURE.md): GitHub is the source of truth, Notion is optional, Claude Code leads and reviews, executor agents build on their own branches. | Keep the records durable and the Product Owner focused on the product. |
| 2026-12-05 | Motto: **Less prompting, more focus.** | Sums up what Margin is for. |
| 2026-12-05 | Test me difficulty: each right answer a step harder (up to exam-hard), one wrong the same level, two wrong in a row a step easier. Starts at course level. | Keep testing at the edge of what you know, without discouraging. |
| 2026-12-05 | Test me is a button under answers worth testing, never automatic, no setting needed; typing "test me" works too. | It's useful enough to always be one tap away, and annoying if it pushes itself. |
| 2026-12-05 | Pictures go to the AI only when you ask about one, and never from bank, login or payment pages. | Privacy: nothing is sent without asking. |
| 2026-12-05 | Website questions send the whole page's text with your part marked (except on bank, login and payment pages, which send only the paragraph). | So answers fit the page, like answers in a chat know the chat. |
| 2026-12-05 | Websites get their own buttons (*Explain simply*, *Why does it matter?*, *Is that true?*); no Test me or Examples there. | Reading a page isn't studying a chat. |
| 2026-12-05 | Examples removed everywhere. | It crowded the quick questions off the edge. |
| 2026-12-05 | No hover highlight bar on websites; double-clicking a word asks about it. | Don't interrupt browsing. |
| 2026-12-05 | Screenshots for reviews stay out of the repository. | Keep the repo light. |
| 2026-12-04 | Release by bumping `manifest.json` on `main`; the workflow publishes. Pull requests into `main` are squash-merged; Claude may merge without asking, in batches. | Simple, repeatable releases. |
| 2026-12-04 | Study tools (colours, Test me and Revise, flashcards) are off until you turn them on. Simple and Study modes removed; *Simpler* is a button under every answer. | Margin does one thing well; nothing quizzes you unless you asked. |
| 2026-12-03 | Margin is for studying **and** quick questions about one line, on any chatbot; not aimed at developers. | That is where long linear chats hurt most. |
| 2026-12-03 | Answers first: speed, reliability and answer quality before new design work. Hover highlight must feel instant. | Answer quality is the biggest bottleneck. |
| 2026-12-03 | Double-click takes the whole line; drag-select asks about exactly the selected text. | You get what you pointed at. |
| 2026-12-03 | Turning Margin off stops the hover highlight and new notes only. Saved notes never hide; they close only with ✕. | Notes are your work. |
| 2026-12-03 | Notes stay in the browser, sync with the browser login and can go to a backup folder. A Margin cloud account only after Margin is validated. | No account and no server for as long as possible. |
| 2026-12-03 | Safari is the very last step, after the Chrome Web Store. | It needs a Mac, Xcode and a paid Apple account. |
| 2026-12-03 | Orange pixel-art note logo; the ✎ pencil stays on the page; button text "Ask Margin". Marketing is funny and smart. | |
| 2026-12-03 | On ChatGPT and Gemini the chat goes along as text, not as a faked file upload. | Faking a file paste is too fragile. |
| 2026-12-02 | Goal: go viral, not sell. A free, open-source browser extension, one-click install. Never claim to be "first". | Zero inconvenience spreads fastest; similar extensions exist. |
| Earlier | Margin uses your own login on each site: no API key, no account, no server. | Free for users, nothing to set up, private. |
