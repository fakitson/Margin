# Ideas

Worthwhile ideas that are **not approved work**. Each one says whether it is still exploratory or already decided in principle. Claude Code checks feasibility before anything moves to the [backlog](DEVELOPMENT_BACKLOG.md).

Recorded 2026-12-05 from the product conversations of Dec 1 to Dec 5. Margin is at v1.0.0 on `main`.

## Open ideas

| # | Idea | Status | Type | Since |
|---|---|---|---|---|
| I-1 | ["Make a note?" suggestions](#i-1-make-a-note-suggestions) | Proposed | Exploratory | Dec 2 |
| I-2 | [Course / problem-set spaces](#i-2-course-and-problem-set-spaces) | Inbox | Exploratory | Dec 1 |
| I-3 | [See the screen: PDFs, images, apps](#i-3-see-the-screen-pdfs-images-apps) | Deferred | Exploratory | Dec 3 |
| I-4 | [Flashcards from the most-asked concepts](#i-4-flashcards-from-the-most-asked-concepts) | Inbox | Exploratory | Dec 3 |
| I-5 | [Export to Notion](#i-5-export-to-notion) | Inbox | Exploratory | Dec 2 |
| I-6 | [Study skill "Domino"](#i-6-study-skill-domino) | Proposed | Exploratory | Dec 2 |
| I-7 | [Margin for older, non-technical AI users](#i-7-margin-for-older-non-technical-ai-users) | Inbox | Exploratory | Dec 3 |
| I-8 | [Margin cloud account](#i-8-margin-cloud-account) | Deferred | Decided: only after Margin is validated | Dec 3 |
| I-9 | [Chrome Web Store, then Firefox](#i-9-chrome-web-store-then-firefox) | Deferred | Decided: later | Dec 2 |
| I-10 | [Safari](#i-10-safari) | Deferred | Decided: the very last step | Dec 3 |
| I-11 | [Marketing angle](#i-11-marketing-angle) | Proposed | Exploratory | Dec 3 |

### I-1 "Make a note?" suggestions
Margin sees which parts of a chat you ask about. When the same topic keeps coming up, it could offer **"Make a note?"** at the bottom of the chat and save a proper study note under that topic (for example *Double integrals*), grouped per course.
- **Why:** the lines people ask about are a human signal of what is hard. Turning them into kept notes makes Margin sticky.
- **Already there:** notes get a subject (v0.21), *Where you got stuck* finds weak spots (v0.29), and notes remember what you found hard across chats (v1.0). The suggestion itself is not built.
- **Open question:** how to suggest without nagging. Study tools are off by default (see [DECISIONS.md](DECISIONS.md)), so this should probably sit behind them.

### I-2 Course and problem-set spaces
The original Margin idea (Dec 1): a course is a space, each problem set groups its chats, and memory is shared across them, so a question in problem 4 knows what you struggled with in problem 2.
- **Already there:** the subject on each note, and v1.0 reads what you found hard in other chats on the same subject.
- **Not there:** an explicit course or problem-set grouping you can see and pick.

### I-3 See the screen: PDFs, images, apps
Ask Margin about something that isn't web text: a lecture PDF, a picture, a desktop app, through screenshots or screen sharing.
- **Already there:** pictures and PDFs uploaded to claude.ai go along with a note (v1.0).
- **Status:** much later. Margin's strength today is "no own AI, no screen sharing, just your own login".

### I-4 Flashcards from the most-asked concepts
Make flashcards from what you ask about most, not only from the notes you kept.
- **Already there:** Anki flashcards from notes, ★ key ideas, Test me and Revise.
- **Not there:** cards built from "most-asked" counts.

### I-5 Export to Notion
Export notes straight into Notion (competitors Claudemot and LumiNote do this). Today Margin exports Markdown and Anki and keeps a backup folder, which Notion can already import.

### I-6 Study skill "Domino"
A small, funny, viral companion to Margin in the spirit of Caveman: one `SKILL.md` that works in claude.ai, Claude Code, and as ChatGPT custom instructions.
- **The thesis:** people study prompt after prompt "like dominoes" and lose the first domino.
- **Behaviour:** short numbered answers (made for double-click in Margin), a one-line "first domino" trail under each answer, and a `/notes` study sheet to save in the course's Project.
- **Status:** proposal written, waiting for a go-ahead. Working name only.

### I-7 Margin for older, non-technical AI users
A second audience: middle-aged and older people who use AI, hate slop and endless scrolling, and won't install anything technical. They want "install, allow, done".
- **History:** a Simple mode for them shipped in v0.20 and was removed in v0.29; its short, plain style is now the *Simpler* button under every answer.
- **Open question:** is this a marketing angle for the same product, or does it need its own setup?

### I-8 Margin cloud account
A Margin account for notes across browsers and devices. Decided Dec 3: **not until Margin is validated.** Browser sync and the backup folder (v0.21) cover it until then.

### I-9 Chrome Web Store, then Firefox
Publishing to the Chrome Web Store (which also serves Edge, Brave and Arc) is parked for later. Today users install from a zip. The Firefox add-on space is empty of competitors, and Margin's Firefox build is experimental.

### I-10 Safari
Only after Margin is finished and on the Chrome Web Store. Needs a Mac, Xcode and a paid Apple developer account; the Chrome store doesn't cover Safari.

### I-11 Marketing angle
Marketing should be funny and smart. Main message against the ChatGPT side chat (Fakitson saw it on a friend's account: one open at a time, unnamed, hard to find again, thinner context): **with Margin you get many notes at once, each with a title, organised, colour-tracked, pinned beside the line, on any chatbot.**
- Don't claim Margin is "the first": similar extensions exist.
- Native side chats otherwise exist only in Claude Code (tabs, not built for studying).

## Observations and risks

- **Main risk: ChatGPT ships this natively.** ChatGPT already has "Ask ChatGPT" on selected text and branching, and an OpenAI forum request (Dec 1 2026) asks for side chats and inline annotations for learning. Claude has nothing native yet.
- **Competitors (Dec 2 scan):** Offthread, Claudemot, LumiNote, Popup, Side Notes, Bubble. The mechanic is no longer unique, but none had more than about 50 users. Margin's edge: study focus, double-click, free and open source, works on Claude, ChatGPT and Gemini.
- **Answer quality is the biggest bottleneck** (Dec 3): smart, context-aware, not outdated. v0.19 and v1.0 worked on this; keep measuring it.

## Completed ideas (for reference)

These started here and have shipped. Details in [CHANGELOG.md](../../CHANGELOG.md).

| Idea | Shipped in |
|---|---|
| Ask Margin on any website, Summarise this page | v0.20, v0.22 |
| Notes as a learning loop: red / amber / green, Recently deleted, "What I'm stuck on" file | v0.18 |
| Generated note titles, search, Export .md | v0.17 |
| Sync through the browser login, backup folder, subject per note | v0.21 |
| Clean up the extra "✎ Margin notes" chats in Claude's history | v0.25 |
| Test me, Revise, Anki flashcards, ★ key ideas, study sheet | v0.26 to v1.0 |
| Remember what you find hard, across chats on the same subject | v1.0 |
