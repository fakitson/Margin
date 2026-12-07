# 2026-12-07: Your notes, organised, and Share my findings

Batch 4 from [IDEAS](../IDEAS.md#batch-4-notes-matter) is built: step 10 (notes organised for you, in four parts) and step 11 (Share my findings). Step 12 (*Read big*) went out with the ChatGPT fix in [#50](https://github.com/fakitson/margin/pull/50). Everything is merged into `main` and goes out with the next release.

## What's new

| Step | What you get | PR |
| --- | --- | --- |
| 10, part 1 | **Study sessions.** Name what you're working on; every note you make after that, in any chat on Claude, ChatGPT or Gemini and on websites, goes into it. One quiet line in every notes list, *See all*, *End*. It ends by itself after 2 hours without a note. | [#51](https://github.com/fakitson/margin/pull/51) |
| 10, part 3 | **Your notes, in folders.** One page with every note from every chat, in folders by subject, with search, *Move to…* and *Rename*. A session goes in the folder its name points to. | [#52](https://github.com/fakitson/margin/pull/52) |
| 10, part 2 | **Session notes.** When a session ends, one page made from it by the AI you used most: key ideas, a part per topic, what you got stuck on explained again, questions to check yourself. | [#53](https://github.com/fakitson/margin/pull/53) |
| 10, part 4 | **Sort my notes into …** Type your courses; the AI puts every note in one of them; you see where everything would go before anything changes, then *Keep* or *Undo*. | [#54](https://github.com/fakitson/margin/pull/54) |
| 10, plan | **Study sheet for a session or a folder.** The printable study sheet (stuck first, key ideas, the rest) for a session's or a folder's notes from every chat, each saying which chat it's from. | [#57](https://github.com/fakitson/margin/pull/57) |
| 11 | **Share my findings.** *Share* in a chat's notes list (or *Share findings* for a session or a folder) makes a short summary for your groupmates: each note's line, question and the key part of the answer. Untick what's private, then Copy, Save .md or Print. | [#56](https://github.com/fakitson/margin/pull/56) |

How each part works, and why, is in [DECISIONS.md](../DECISIONS.md); the plan for step 10 is in [plans/2026-12-06-step-10-sessions-and-folders.md](../plans/2026-12-06-step-10-sessions-and-folders.md).

## How it was checked

- **A browser suite for each part**, against our stand-ins for claude.ai and chatgpt.com: `e2e-sessions` (40 checks), `e2e-folders` (37), `e2e-session-notes` (32), `e2e-sort` (34) and `e2e-share` (38, with the session and folder study sheet). They click through each feature as a person would. That includes a ChatGPT background tab doing the sorting, Claude's limit, Undo after Keep, and a copy pasted as plain text and as rich text.
- **Unit checks** for the logic with no page: which folder a note is in, the session-notes request, reading the AI's sorting answer, and how the key part of an answer is picked.
- **The whole suite in CI** before every merge: 29 jobs, then 30 with `e2e-share`, all green on each PR.

## What's left

- **Share as a link.** Your idea said *as a link or .md*. A link needs somewhere for the summary to live, and that's your call: [#55](https://github.com/fakitson/margin/issues/55). My pick is a link that carries the summary inside it, opened by a page on Margin's website, with no server.
- **Not built yet for step 10:**
  - *Send to chat* with a whole session's stuck parts;
  - folders and sessions on your other computers. They stay on this device; the notes themselves sync as before.
- **The real sites.** Session notes and sorting ask the AI the same way website questions do, and Share's copy has to be pasted into real apps. These are now C1–C4 in the [real-site checklist](../plans/real-site-checklist.md) ([#35](https://github.com/fakitson/margin/issues/35)), which now takes about 45 minutes.

## Decisions needed

1. [#55](https://github.com/fakitson/margin/issues/55): share as a link too, and how.
2. [#35](https://github.com/fakitson/margin/issues/35): the real-site checks. The next release waits on them. It now holds batches 1–4 (Send to chat, the streak, Test me changes, sessions, folders, session notes, sorting, sharing, Read big), so I'd call it **1.2.0** rather than 1.1.1.
