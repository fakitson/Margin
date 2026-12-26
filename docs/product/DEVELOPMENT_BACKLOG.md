# Development backlog

Approved, actionable work. Ideas that aren't approved yet are in [IDEAS.md](IDEAS.md).

| # | Task | Status | Notes |
| --- | --- | --- | --- |
| B1 | Check that asking about a picture works on real claude.ai: the upload, and the picture reaching the answer | Planned | Built and tested against mock sites only. The upload route (`/api/{org}/upload`, with two fallbacks) comes from unofficial clients. Needs a real logged-in browser. |
| B2 | Check that pasting a picture works in real ChatGPT and Gemini background tabs | Planned | Same as B1: only tested against mocks. |
| B3 | Check that "Summarise this email" appears in real Gmail and Outlook, and only on an open email | Planned | Detection is by the page address and the subject heading. |
| B4 | Check that notes come back beside their lines when a long, formula-heavy chat on real claude.ai is reopened | Planned | Fixed and tested on a mock long chat. |
| B5 | Release 1.1 | Completed | Released 2026-12-06 as [v1.1.0](https://github.com/fakitson/Margin/releases/tag/v1.1.0). |
| B6 | Make the flaky tests reliable: the background-tab error checks in `e2e-helper` (about 1 run in 3), the streaming speed check in `e2e-perf`, the revise count on the toolbar icon in `e2e` | Completed | T1 and T2, done by Claude Code. Causes and fixes in [BUG_REPORTS.md](BUG_REPORTS.md). |
| B7 | Demo video v3 showing the newest features | Completed | T5: double-click and ask, Test me with "give me another one", and on a website a word, a picture and Summarise. Ends on the motto. |
| B8 | Test me starts at your level for the subject | Completed | T3. Your Test me answers on the same subject in other chats, last 30 days, move a new note's first question at most one step. |
| B9 | Pictures: try claude.ai's per-chat upload first; consider bringing the helper tab forward if a background paste fails | Proposed | From the [pictures research](reports/2026-12-pictures-research.md). Decide after B1 and B2. |
| B10 | Real-site checks by the Product Owner | Planned | Ten minutes: [plans/real-site-checklist.md](plans/real-site-checklist.md). |
| B11 | Double-click text inside embedded frames and closed-off page parts ("shadow DOM") | Proposed | Nothing happens there today. Rare on pages people read. Checked Dec 25: copies of five real sites, full and half screen, all fine. |
| B12 | Chats in private windows: keep the notes, or not? | Proposed | Today they're kept, like in any window. Websites: not kept (found and fixed Dec 26). For the Product Owner: the chat itself stays in your account, so notes that vanish could surprise. |
