# MARGIN --- Development Architecture v1.0

**Less prompting. More focus.**


## 1. Purpose

This document defines how Margin's product thinking, product records,
technical leadership, executor agents, and GitHub repository work
together.

The goal is to let the Product Owner focus on thinking about and
improving Margin, while AI handles the work of structuring ideas,
planning development, coordinating implementation, and maintaining an
accurate record.

The architecture has one permanent source of truth: **the GitHub
repository**.

Notion is optional. It is a personal visual workspace and an additional
way to capture or browse information. It must never become a required
dependency for Margin's development history or continuity.

## 2. The roles

### Product Owner --- direction and decisions

The Product Owner: - Thinks aloud, brainstorms, asks questions, records
voice notes, writes ideas, and shares screenshots or examples. - Can be
uncertain, explore alternatives, change their mind, or simply think
through a problem. - Sets product direction and makes final decisions on
priorities, scope, and meaningful product trade-offs. - Reviews plans
and progress in a way that does not require managing the technical
workflow.

There is no required format for sharing thoughts. The system should
adapt to the Product Owner, not the other way around.

### Claude Project --- primary thinking partner

Claude Project is the main conversational space for product thinking. It
is not the coding environment and does not build the application.

Its responsibilities are to: 1. Listen to the Product Owner's ideas,
questions, observations, voice input, and rough thoughts. 2. Help
clarify, challenge, develop, and organise those thoughts. 3. Distinguish
between brainstorming, tentative ideas, genuine bugs, feature proposals,
and confirmed decisions. 4. Avoid treating every passing thought as an
approved feature or development task. 5. When something is worth
retaining, create or update a structured product record in the GitHub
repository's product documentation. 6. Optionally create or update a
corresponding Notion record when useful or requested. 7. Preserve the
Product Owner's original intent and make uncertainty or assumptions
explicit. 8. Explain what it has recorded and where.

Claude Project may propose a product direction, but its output is not
automatically the final technical build specification. Claude Code must
review proposals for technical feasibility, architecture, dependencies,
security, performance, and implementation implications.

Claude Project should not claim that code has been implemented, tested,
merged, or released.

### Notion --- optional personal workspace

Notion is useful because the Product Owner may enjoy capturing thoughts,
writing directly, recording notes, adding screenshots, and visually
browsing ideas.

Notion can contain: - Personal notes and rough ideas. - Captured bugs
and observations. - Screenshots and reference material. - Visual views
of ideas, tasks, and progress. - Links to the canonical GitHub records.

Notion is **not** the permanent source of truth and does not need to be
updated for every conversation. It is acceptable for an idea to exist
only in GitHub. It is also acceptable for a fresh personal note to exist
in Notion until it is reviewed and promoted into the repository.

When Claude Code starts a planning cycle, it should check relevant
Notion material if access is available, identify anything new or
changed, and reconcile useful information into GitHub. It must not
blindly overwrite notes or treat every raw note as an approved task.

If Notion is unavailable, disconnected, or no longer used, development
must continue from GitHub without losing the product record.

### GitHub --- permanent source of truth

GitHub is the durable memory of Margin.

It stores: - Product ideas worth retaining. - Confirmed bugs and feature
requests. - Product philosophy and decisions. - The approved development
backlog. - Product roadmap and status. - Development plans and execution
reports where useful. - Technical documentation. - Application code,
tests, branches, pull requests, commits, and releases.

Important product knowledge must not live only in a Claude conversation,
an agent's temporary context, or Notion. Once information becomes
important to the ongoing project, it should be recorded in the
repository.

The repository should remain readable by the Product Owner. Use
plain-language Markdown, clear headings, short summaries, links, and
status tables. The Product Owner should be able to browse and edit the
product records directly on GitHub.

### Claude Code --- Chief Architect and technical orchestrator

Claude Code is the technical lead. It owns the quality and coherence of
the implementation.

At the beginning of a new development session or planning cycle, it
should: 1. Inspect the repository, current branch, working tree, and
latest committed product documentation. 2. Read the relevant ideas,
bugs, decisions, roadmap, backlog, and previous execution reports. 3.
Check Notion for relevant new or edited material if the integration is
configured. 4. Reconcile useful new input into GitHub, preserving
original notes and recording provenance where useful. 5. Check what is
already implemented, in progress, blocked, or awaiting review. 6. Assess
technical feasibility, dependencies, risks, and architectural fit. 7.
Challenge or adjust proposed designs when necessary, explaining why. 8.
Prepare a coherent development plan based on the complete picture, not
just the latest conversation. 9. Ask the Product Owner to approve
significant product, scope, priority, or architectural trade-offs. 10.
Delegate bounded implementation tasks to suitable executor agents.

During and after implementation, Claude Code: - Reviews agent work and
diffs. - Runs relevant automated tests and performs manual checks for
important user-facing changes. - Resolves integration conflicts
deliberately. - Integrates only verified changes. - Updates the relevant
GitHub product records and technical documentation. - Updates Notion
when useful and permitted, without making it the only place where
progress is recorded. - Reports what changed, what was tested, what
remains, and what decision is needed next.

Claude Code can recommend technical changes to a product proposal. It
should not silently change the Product Owner's intended outcome. If a
technical constraint requires a meaningful product compromise, it should
explain the options and seek a decision.

### Specialist AI agents --- Executors

Specialist agents, including the available Chinese coding agents, are
implementation executors.

They: - Receive bounded tasks from Claude Code. - Receive relevant
context, constraints, files or areas in scope, and acceptance
criteria. - Work in separate branches or worktrees where practical. -
Implement the assigned change and add or update tests as appropriate. -
Return a report of files changed, decisions made, tests run, results,
and remaining risks.

Where their tools and permissions allow, agents may push commits to
their own GitHub branches and open pull requests. They must not push
directly to `main`, bypass review, or merge their own work unless the
Product Owner has explicitly authorised a different workflow.

Claude Code remains accountable for review, testing, integration, and
the final engineering record. Agent completion claims are not proof of
completion.

## 3. Information flow

``` text
                         PRODUCT OWNER
             voice • conversation • writing • screenshots
                               |
                               v
                       CLAUDE PROJECT
                     Primary thinking partner
                listens • challenges • clarifies
                 structures worthwhile ideas
                         /           \
                        v             v
                  NOTION             GITHUB
                 Optional           Permanent
                 personal           source of truth
                 workspace          product + code
                        \             /
                         \           /
                          v         v
                         CLAUDE CODE
                    Chief Architect / Lead
                reads context • investigates • plans
                  delegates • reviews • verifies
                               |
                               v
                       AI EXECUTOR AGENTS
                    implement in isolated branches
                               |
                               v
                         GITHUB BRANCHES
                      commits • pull requests
                               |
                               v
                         CLAUDE CODE
                   review • tests • integration
                               |
                               v
                         GITHUB MAIN
                  verified code + updated records
```

The arrows describe the intended workflow, not an assumption that
integrations already exist. Access, permissions, and synchronisation
must be configured and tested.

## 4. The operating cycle

### A. Think and capture

The Product Owner talks to Claude Project, writes in Notion, or captures
information another convenient way.

Claude Project helps turn rough thinking into a clear record. It should
not force premature certainty or convert every brainstorm into a task.

### B. Record worthwhile information

When something is worth retaining: - GitHub product documentation is
updated as the permanent record. - Notion may also be updated as a
convenient visual record. - If the thought is exploratory, label it as
such. - If the Product Owner has made a decision, record that decision
and its rationale. - Preserve source notes or links where useful.

Not every conversation needs to be recorded. Notion does not need to
mirror every GitHub change.

### C. Reconcile context

At the start of a new Claude Code session or development cycle: - Read
GitHub first. - Check Notion for additional user-created input when
connected. - Identify new notes, edits, conflicts, duplicates, and
already-completed work. - Preserve the Product Owner's original wording
and intent. - Promote only relevant, understood material into the
canonical GitHub records. - Ask about genuine conflicts rather than
silently choosing one version.

### D. Plan the build

Claude Code considers the full product picture: - Existing bugs and
their severity. - Approved but unfinished tasks. - Promising ideas and
feature requests. - Deferred work. - Dependencies and technical
constraints. - Product philosophy and strategic direction. - Completed
work that may need refinement.

It then creates a coherent plan with: - Goal and user problem. - Scope
and non-goals. - Technical approach and affected areas. - Dependencies
and risks. - Small executor assignments. - Acceptance criteria. - Test
and verification strategy. - Documentation updates required.

Significant changes to scope, priorities, product behaviour, or
architecture require Product Owner approval.

### E. Execute in parallel

Claude Code assigns independent, clearly scoped tasks to suitable
agents.

Preferred GitHub workflow: 1. Claude Code creates or identifies a task
branch. 2. Each executor works on its own branch or worktree. 3.
Executors push commits to their assigned branches where supported. 4.
Executors open pull requests or return changes for review. 5. Claude
Code checks diffs, acceptance criteria, tests, and conflicts. 6. Claude
Code integrates verified work into `main` using the repository's
established workflow.

Do not assume every Chinese agent supports GitHub authentication or pull
requests. Test one agent with a non-production branch before granting
broader permissions.

### F. Verify and update

After integration: - Run relevant tests again. - Verify important
user-facing behaviour. - Update the canonical GitHub bug, backlog,
roadmap, decision, or execution record. - Update Notion if useful and
permitted. - Link the relevant pull request, commit, or release. -
Report results in plain language.

A task is complete only after the relevant review and verification, not
merely when an executor says it is done.

## 5. Suggested GitHub product documentation

Preserve the existing repository structure. Add or adapt a small product
documentation area rather than moving working application code
unnecessarily.

A possible structure:

``` text
margin/
├── README.md
├── docs/
│   ├── product/
│   │   ├── README.md
│   │   ├── PRODUCT_PHILOSOPHY.md
│   │   ├── PRODUCT_ROADMAP.md
│   │   ├── IDEAS.md
│   │   ├── BUG_REPORTS.md
│   │   ├── DEVELOPMENT_BACKLOG.md
│   │   ├── DECISIONS.md
│   │   ├── plans/
│   │   └── reports/
│   ├── ARCHITECTURE.md
│   └── DEVELOPMENT_SETUP.md
├── .github/
│   └── pull_request_template.md
└── [existing application source, tests, and configuration]
```

This is a proposal, not a command to reorganise the repository blindly.
Reuse existing files where possible and avoid duplicate records.

### Document responsibilities

  -----------------------------------------------------------------------
  Document                            What it contains
  ----------------------------------- -----------------------------------
  `PRODUCT_PHILOSOPHY.md`             Vision, users, product principles,
                                      design standards

  `PRODUCT_ROADMAP.md`                Major initiatives and their status

  `IDEAS.md`                          Worthwhile but unapproved ideas and
                                      observations

  `BUG_REPORTS.md`                    Confirmed bugs, impact, evidence,
                                      reproduction and resolution

  `DEVELOPMENT_BACKLOG.md`            Approved, actionable tasks

  `DECISIONS.md`                      Significant product and technical
                                      decisions with rationale

  `plans/`                            Approved development plans

  `reports/`                          Concise execution and release
                                      reports

  `ARCHITECTURE.md`                   Current technical architecture and
                                      boundaries
  -----------------------------------------------------------------------

Use simple statuses such as **Inbox**, **Proposed**, **Planned**, **In
progress**, **In review**, **Completed**, **Deferred**, and **Blocked**.
Distinguish suggestions from approved work.

## 6. Git and safety rules

-   Inspect the existing repository and working tree before making
    changes.
-   Preserve uncommitted user work.
-   Keep `main` stable and protect it where possible.
-   Use short-lived task branches and isolated worktrees for parallel
    work.
-   Give agents narrowly scoped tasks and avoid overlapping file
    ownership.
-   Review every diff before integration.
-   Run relevant tests before and after integration.
-   Never allow an executor to bypass review or directly modify `main`
    under the default workflow.
-   Never force-push shared branches or rewrite history without explicit
    approval.
-   Never discard or overwrite user changes.
-   Keep commits focused and descriptive.
-   Do not commit credentials, secrets, private data, or temporary
    artefacts.
-   Never claim a push, merge, test, or release succeeded unless it
    actually did.

## 7. Integration requirements

The architecture depends on reliable access between the tools. Before
relying on it, verify:

### Claude Project

-   Can access the Margin product context and relevant repository
    information.
-   Can connect to Notion if the Product Owner wants to use it.
-   Can create or update the intended product records.
-   Does not treat brainstorms as automatically approved tasks.

### Claude Code

-   Can read the current GitHub repository and product documentation.
-   Can read relevant Notion pages if the integration is configured.
-   Can write and commit product documentation updates.
-   Can create branches and review executor contributions.
-   Can run the project's tests.

### Executor agents

-   Can access the intended repository and branch.
-   Have only the permissions needed for their assignments.
-   Can push to their own branches if supported.
-   Cannot bypass the review and integration process.

Do not assume Claude Project and Claude Code share live context
automatically. Test the actual integrations, permissions, and update
behaviour. If an integration is unavailable, use a transparent manual
handoff rather than pretending information is synchronised.

## 8. Product philosophy

# Less prompting. More focus.

Margin should reduce the effort required to work with AI. It should
understand context, anticipate useful actions, and help users stay
focused instead of making them repeatedly explain what they want.

This means: - Context-aware assistance rather than generic prompts. -
Actions that appear when genuinely relevant. - Minimal friction and
clear interfaces. - Helpful defaults without taking control away from
the user. - Consistent behaviour across supported websites and
workflows. - User trust, privacy, reliability, and transparency.

The same principle applies to Margin's development process: do not make
the Product Owner manage unnecessary tools, templates, or
administration.

## 9. Initial implementation checklist

-   [ ] Inspect the current Margin repository and preserve existing
    conventions.
-   [ ] Review and consolidate existing product documentation.
-   [ ] Establish GitHub as the permanent home for product records and
    engineering history.
-   [ ] Make the product documentation easy for the Product Owner to
    read and edit.
-   [ ] Configure and test Claude Project's intended GitHub and Notion
    access.
-   [ ] Configure and test Claude Code's GitHub access and, if
    available, Notion read access.
-   [ ] Test one complete idea-capture-to-GitHub-record workflow.
-   [ ] Test Claude Code reading the latest records and producing a
    technical plan.
-   [ ] Test one executor pushing to a non-production branch.
-   [ ] Test Claude Code reviewing, testing, and integrating that
    branch.
-   [ ] Confirm the roadmap and records are updated accurately after
    completion.
-   [ ] Document any integration limitations and the agreed fallback.

## 10. Final operating agreement

The Product Owner owns product direction and can think out loud in any
format.

Claude Project is the primary thinking partner. It helps develop ideas
and records worthwhile product knowledge, but it does not build the
application or make every brainstorm a final specification.

Notion is optional: a personal visual workspace and an additional input,
never a dependency.

GitHub is the permanent source of truth for product knowledge,
decisions, code, and engineering history.

Claude Code is the Chief Architect and technical lead. It checks the
full context, challenges proposals when necessary, plans development,
coordinates executors, reviews and verifies their work, and maintains
the repository.

Executor agents build assigned tasks in controlled branches. They
contribute code; Claude Code takes responsibility for what is
integrated.

**Keep the system lean. Keep the records durable. Keep the Product Owner
focused on building an excellent product.**

**MARGIN --- Less prompting. More focus.**
