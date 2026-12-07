# Product roadmap

_Last updated: 2026-12-07 (v1.2.0 released)_

| Release / initiative | Status | What it is |
| --- | --- | --- |
| **v1.0.0** | Completed (released 2026-12-05) | Test me with tap-to-answer, memory of what you found hard, websites read the whole page, double-click a word, highlighter-style noted text. [Release](https://github.com/fakitson/Margin/releases/tag/v1.0.0) |
| **v1.1.0** | Completed (released 2026-12-06) | Instant double-click, ask about any picture on a website, smarter Summarise, Test me that keeps up, adjusts its difficulty and starts at your level for the subject, one-symbol questions, lighter highlight, flashcards explained, notes come back after reopening a chat. [Release](https://github.com/fakitson/Margin/releases/tag/v1.1.0) |
| Check the new features on the real sites | Planned | The Product Owner's [checklist](plans/real-site-checklist.md) (backlog B10): picture upload on claude.ai, pictures in ChatGPT and Gemini, email Summarise in Gmail/Outlook, notes coming back in long real chats. |
| **v1.2.0** | Completed (released 2026-12-07) | Study sessions across chats and AIs, your notes in folders by subject, session notes, *Sort my notes into …*, *Share my findings*, study sheets for a session or folder, waiting words, *Read big*, topics in the notes list, *Send to chat*, 🔥 streak and achievement card, Test me without pressure, ChatGPT that sends at once, plus the 1.1.1 fixes (notes stay in your Project, formulas on websites, whole pinned titles, quicker bug reports). Released on the Product Owner's go before the real-site checks ([#35](https://github.com/fakitson/Margin/issues/35)); their fixes follow in a patch. [Release](https://github.com/fakitson/Margin/releases/tag/v1.2.0) |
| Batch 1: Feed it back to the main chat | Done ([#44](https://github.com/fakitson/margin/pull/44)), in v1.2.0 | Group notes lightly by topic, *Send to chat*, use your data as well as possible ([IDEAS](IDEAS.md#batch-1-feed-it-back-to-the-main-chat) steps 1–3). Matters most. |
| Batch 2: Make people feel good | Done ([#46](https://github.com/fakitson/margin/pull/46)), in v1.2.0 | 🔥 streak counter and one shareable achievement card ([IDEAS](IDEAS.md#batch-2-make-people-feel-good-and-share-it) steps 4–5). |
| Batch 3: Test me, no pressure | Done ([#42](https://github.com/fakitson/margin/pull/42)), in v1.2.0 | Skipping never colours a note; pick the level in one tap ([IDEAS](IDEAS.md#batch-3-test-me-no-pressure) steps 6–7). |
| Batch 4: Notes matter | Done ([#50](https://github.com/fakitson/margin/pull/50)–[#54](https://github.com/fakitson/margin/pull/54), [#56](https://github.com/fakitson/margin/pull/56)), in v1.2.0 | Study sessions across chats and AIs, your notes in folders by subject, session notes, *Sort my notes into …*, *Share my findings*, *Read big* ([IDEAS](IDEAS.md#batch-4-notes-matter) steps 10–12). Sharing as a link waits on a decision ([#55](https://github.com/fakitson/margin/issues/55)). |
| Chrome Web Store and Edge Add-ons | Planned, last | Once Margin is fully ready ([IDEAS](IDEAS.md#final-step) step 9). |
| Maybe, parked and dropped ideas | — | In [IDEAS.md](IDEAS.md) sections B, C and Dropped. |

How a release happens: bump the version in `manifest.json`, merge into `main`, and the release workflow builds the zips and publishes the release with that version's CHANGELOG section.
