# Decisions

Significant product and technical choices, newest first.

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-06 | Claude Code did tasks T1–T6 itself rather than wait for the executor agents. | The Product Owner's agents are out for about two days; the work was ready to do. |
| 2026-12-06 | A new note's first Test me question can start one step from course level, based on your Test me answers on the same subject in your other chats over the last 30 days. Never more than one step. | Start where you are, without guessing too much from other chats. |
| 2026-12-06 | Don't change the claude.ai picture upload order until it's been checked on the real site (B9 waits for B1). | The research points one way, but changing it blind could make things worse. |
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
| Earlier | Margin uses your own login on each site: no API key, no account, no server. | Free for users, nothing to set up, private. |
