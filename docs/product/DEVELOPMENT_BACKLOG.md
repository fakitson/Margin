# Development backlog

Approved, actionable work. Ideas that aren't approved yet are in [IDEAS.md](IDEAS.md).

| # | Task | Status | Notes |
| --- | --- | --- | --- |
| B1 | Check that asking about a picture works on real claude.ai: the upload, and the picture reaching the answer | Planned | Built and tested against mock sites only. The upload route (`/api/{org}/upload`, with two fallbacks) comes from unofficial clients. Needs a real logged-in browser. |
| B2 | Check that pasting a picture works in real ChatGPT and Gemini background tabs | Planned | Same as B1: only tested against mocks. |
| B3 | Check that "Summarise this email" appears in real Gmail and Outlook, and only on an open email | Planned | Detection is by the page address and the subject heading. |
| B4 | Check that notes come back beside their lines when a long, formula-heavy chat on real claude.ai is reopened | Planned | Fixed and tested on a mock long chat. |
| B5 | Release 1.1 | Planned | When the Product Owner is happy with the next-release list. |
| B6 | Make the flaky tests reliable: the background-tab error checks in `e2e-helper` (about 1 run in 3), the streaming speed check in `e2e-perf`, the revise count on the toolbar icon in `e2e` | Planned | Handed to agents: tasks T1 and T2 in [plans/2026-12-06-agent-tasks.md](plans/2026-12-06-agent-tasks.md). |
| B7 | Demo video v3 showing the newest features | Proposed | The current demo still shows Examples, which is gone. |
| B8 | Test me starts at your level for the subject | Planned | Task T3 in [plans/2026-12-06-agent-tasks.md](plans/2026-12-06-agent-tasks.md). |
