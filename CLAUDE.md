# Working on Margin

**Less prompting. More focus.**

Start every session by reading `docs/product/README.md`, then the roadmap, backlog, bug reports and latest report there. Then **triage open issues** (`gh api "repos/fakitson/margin/issues?state=open"`): put each new idea or bug into `IDEAS.md` or `BUG_REPORTS.md` in the Product Owner's words with a link to the issue, then close ideas with a comment saying where they went (bugs stay open until fixed). Mention anything labelled `needs-decision` in your first reply. The way we work (Product Owner, Claude Code as lead, executor agents, GitHub as the source of truth) is in `docs/product/DEVELOPMENT_ARCHITECTURE.md`.

- **Short and punchy, "kind of like caveman":** GitHub page, website, texts in Margin, version texts, pull requests, these records, and what you tell the Product Owner. The big things only, in plain words.
- **UI and UX come first:** instant, smooth, calm, refined (Apple-like), plain words. See `docs/product/PRODUCT_PHILOSOPHY.md`.
- **Records:** user-visible changes go in `CHANGELOG.md` under "## Next release". Bugs, backlog, decisions and a short session report go in `docs/product/`.
- **Keep `docs/product/IDEAS.md` current after every change, without waiting for anyone:** mark ideas *In progress* or *Completed* (with version or PR), and edit any idea the Product Owner refines while you build. The Claude Project (the idea side) reads it on `main` to stay on the same page.
- **Tests:** `npm test` (Playwright against offline mocks in `test/`). Add a check for every fix, ideally one that fails before it.
- **Releases:** bump `version` in `manifest.json`, merge into `main`; the workflow publishes.
- **Git:** executors work in their own branches or worktrees; nothing reaches `main` without review and passing tests. Don't commit screenshots made for reviews, or anything personal.
- **Agent tasks:** one prompt file per task in `docs/product/plans/agent-prompts/`, plus an `agent-task` issue linking it; the agent's PR closes the issue.
- Code map: `CONTRIBUTING.md`; how it fits together: `docs/ARCHITECTURE.md`.
