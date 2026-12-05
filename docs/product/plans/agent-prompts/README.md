# Agent prompts: how to use them

Each file is one **complete prompt**: paste the whole file into one agent. It includes the rules, the steps, the files allowed, how to know it's done, and the report the agent must give back.

## Order

1. **P0 (pilot) first, with each new agent.** It changes no product code and takes about 15 minutes. It shows whether the agent can download the code, run the tests and push a branch. If it can't push, it makes a `.patch` file instead: keep that file.
2. Then hand out the tasks. One agent per task. They can run at the same time; Claude Code merges their branches afterwards.

| File | Task | Hard? | Changes code? |
| --- | --- | --- | --- |
| [P0.md](P0.md) | Pilot: can the agent work on the repo | Easy | No |
| [T1.md](T1.md) | Fix the flaky background-tab test (**most important**) | Medium | Test only |
| [T2.md](T2.md) | Fix two other occasional test failures | Medium | Tests only |
| [T3.md](T3.md) | Test me starts at your level for the subject | Medium–hard | Yes |
| [T4.md](T4.md) | Research how the real sites accept pictures | Easy–medium | No (writes a report) |
| [T5.md](T5.md) | New demo video + README bullets | Medium | Demo + README |
| [T6.md](T6.md) | A checklist for you to test in your own browser | Easy | No (writes a checklist) |

Give the strongest agent T1 or T3; the weakest P0, T4 or T6.

## When an agent finishes

- Keep its **report** (the block starting `TASK:`) and note its **branch name**, or keep the `.patch` file.
- An agent saying "done" isn't proof. Claude Code reviews each branch, reruns the tests and merges only what works.
- If an agent changed files its task didn't allow, or deleted or weakened a test, don't use that work: tell Claude Code.

## Not for agents yet

These need your go-ahead first: snipping part of the screen (Lens-style), Project files as context, a "Review my notes on X" button, and releasing 1.1. Claude Code does the release.
