# Product roadmap

_Last updated: 2026-12-06_

| Release / initiative | Status | What it is |
| --- | --- | --- |
| **v1.0.0** | Completed (released 2026-12-05) | Test me with tap-to-answer, memory of what you found hard, websites read the whole page, double-click a word, highlighter-style noted text. [Release](https://github.com/fakitson/Margin/releases/tag/v1.0.0) |
| **Next release (1.1)** | In review | Instant double-click, ask about any picture on a website, smarter Summarise, Test me that keeps up, adjusts its difficulty and starts at your level for the subject, one-symbol questions, lighter highlight, flashcards explained, notes come back after reopening a chat. List in [CHANGELOG.md](../../CHANGELOG.md#next-release). Release when the Product Owner is happy. |
| Check the new features on the real sites | Planned | The Product Owner's [checklist](plans/real-site-checklist.md) (backlog B10): picture upload on claude.ai, pictures in ChatGPT and Gemini, email Summarise in Gmail/Outlook, notes coming back in long real chats. |
| Project files as context | Proposed | Use the files you added to a Claude or ChatGPT Project when answering. |
| "Review my notes on X" | Proposed (was pencilled in for 1.2) | One button that goes through your notes on a subject. |
| Snip any part of the screen | Proposed | Drag a box around anything (Google Lens style) and ask about it. |
| Chrome Web Store | Proposed | So people can install and update without unzipping. |
| MCP / paid ideas | Deferred | Exposing notes to other tools, and making money. "Unimportant for now." |

How a release happens: bump the version in `manifest.json`, merge into `main`, and the release workflow builds the zips and publishes the release with that version's CHANGELOG section.
