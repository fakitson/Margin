# Margin product docs

This folder is Margin's product memory: ideas, decisions, plans and progress, in plain language. It lives next to the code so nothing important depends on a chat history.

| File | What's in it |
|---|---|
| [IDEAS.md](IDEAS.md) | Ideas worth keeping that are **not approved** yet, plus observations and risks |
| [DECISIONS.md](DECISIONS.md) | Product decisions already made, with the reason |
| [PRODUCT_ROADMAP.md](PRODUCT_ROADMAP.md) | The big steps and where each one stands |
| [DEVELOPMENT_BACKLOG.md](DEVELOPMENT_BACKLOG.md) | Approved, buildable tasks |
| [BUG_REPORTS.md](BUG_REPORTS.md) | Confirmed bugs |
| [plans/](plans/) | Approved development plans, one file each |
| [reports/](reports/) | Short reports after a build or release |

What shipped, version by version, is in [CHANGELOG.md](../../CHANGELOG.md). These files don't repeat it.

## Who writes what

- **Fakitson (Product Owner)** decides direction, priorities and trade-offs, and can edit any of these files directly on GitHub.
- **Claude Project (thinking partner)** records ideas and decisions here after talking them through. It never adds code and never marks something as built.
- **Claude Code (Chief Architect)** turns approved ideas into plans and backlog tasks, has them built on branches, reviews and merges, then updates these files.

## Statuses

**Inbox** (just captured) · **Proposed** (thought through, waiting for a yes) · **Planned** · **In progress** · **In review** · **Completed** · **Deferred** (good, but later) · **Blocked**

Every idea is also marked **Exploratory** (still thinking) or **Decided** (Fakitson said yes). An idea in IDEAS.md is never a task until it is moved to the backlog.
