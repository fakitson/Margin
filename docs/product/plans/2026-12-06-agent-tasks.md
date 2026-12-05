# Tasks for executor agents (from 2026-12-06)

Written by Claude Code (lead) for other agents to pick up while it's away. Each task stands alone. Copy a task, plus **Rules for every task** below, into the agent's prompt.

## Rules for every task

- **Repository:** `github.com/fakitson/margin`. Start from the branch `claude/kind-bohr-brnvle` (it holds the next release; `main` is v1.0.0).
- **Your branch:** `agent/<task-id>-<short-name>`, e.g. `agent/t1-helper-flake`. Push only to your own branch. Never push to `main` or to `claude/kind-bohr-brnvle`, and never merge your own work. Open a pull request into `claude/kind-bohr-brnvle` if you can; otherwise just push the branch.
- **First read:** `CLAUDE.md`, `docs/product/README.md`, `docs/product/PRODUCT_PHILOSOPHY.md`, `docs/ARCHITECTURE.md`, `CONTRIBUTING.md`.
- **Motto:** *Less prompting, more focus.* UI/UX comes first: instant, smooth, calm, light Apple-like design, plain words.
- **Setup:** `npm install --no-save playwright && npx playwright install chromium`. Tests are Playwright e2e runs against offline mock sites in `test/`. Run a suite with `node test/<suite>.mjs`; it prints `PASS`/`FAIL` lines. `npm test` runs everything (about 25 minutes). `npm run -s test:unit` is quick.
- **Done means:** zero `FAIL` lines in every suite you touched, plus `npm run -s test:unit`. Add a test that fails before your change and passes after it.
- **Records:** add one plain-English line to `CHANGELOG.md` under `## Next release` for anything users will notice. Update `docs/product/BUG_REPORTS.md` or `DEVELOPMENT_BACKLOG.md` if your task is listed there.
- **Never:** commit screenshots (keep them outside the repo), secrets, or personal details. Don't put AI model names in code.
- **Report back** in the pull request or a final message: what changed, the test results (suite → PASS/FAIL counts), what you couldn't check, and any open questions.

---

## T1. Make the flaky background-tab tests reliable (highest priority)

**Why:** `npm test` stops at the first failure, so this blocks the next release.

**What happens:** in `test/e2e-helper.mjs`, one of three checks fails in about one run in three:
- "closing the helper tab while it loads is said in …"
- "a login wall says "log in" in …"
- "a helper page with no chat box is said in …"

Each failure shows about 13.7 s and an **empty** error. The `ask()` helper in that file got a normal answer instead of the expected error. It already fails on commit `328d5ed`, before the picture feature.

**Evidence (2026-12-06):** printing `c.text` and `c.first` in the failing runs showed a normal mock answer ("Because (−1)^n = 1 for even n …") whose first text arrived after about 2.8 s. In one run the tab-closing check had even closed a loading tab (`closed=1`) and the answer still came. So an already-open, working helper tab answered the question.

**Likely cause** (verify it): Margin reuses a background ("helper") tab that is already open and working, or preloads one on hover. The test's special page ("slow", "login" or "nobox", set through `helperPage`) then never loads, and a normal answer comes back. Look at:
- the helper-tab reuse and preload code in `src/background.js` and `src/helper.js`: the `helpers` record in `chrome.storage.session`, and preloading;
- hover warm-up in `src/content.js`: `softWarm`, `warmApi`, and the double-click path that now opens on the second mousedown.

**Do:** find the real cause. If it's test timing, make each error case start from a known state: for example, close every helper tab and wait until none is left before it, or make sure the next question really loads a new helper page. If it's a real bug, fix it in the product and add a test. Don't weaken the checks; keep their time limits.

**Done when:** `node test/e2e-helper.mjs` passes 10 times in a row (loop it and paste the counts), and `node test/e2e.mjs` and `node test/e2e-chatgpt.mjs` still pass.

## T2. Make the other two flaky checks reliable

1. `test/e2e-perf.mjs`, "[bare markup, 200 messages] …and while an answer streams in (p95 … < 25)": failed once at 86 ms, normally 0.6 ms. Probably the machine was busy (other tests in parallel). Make the measurement robust, for example by repeating the measurement and using the median of a few tries, or by warming up first. Don't hide real regressions: on purpose, make streaming slow (e.g. add a busy loop in the streaming render) and check the test still fails.
2. `test/e2e.mjs`, the toolbar-icon revise count (the count of due notes on Margin's icon): failed twice once, then passed three times. Find the race (probably the badge updating after the test reads it) and wait for the right state, not a fixed time.

**Done when:** each suite passes 5 times in a row.

## T3. Test me remembers your level per subject (approved direction)

**Why:** the Product Owner wants "all of this data kept to make Margin smarter and tailor studying more to the user's level".

**Now:** within one note, Test me climbs and drops in difficulty. `quizStep(note)` in `src/content.js` counts each right answer as a step harder, one wrong as the same level, and two wrong in a row as a step easier. Each new note starts at course level. Notes have a `subject` (e.g. "Statistics"), and `note.tests` = `[{at, ok}]`. Notes in other chats are cached in `otherNotes` (see `chatSubject`, `foundHard`).

**Do:** when a note has no tests yet, start its first question at the level you've reached on that **subject**: the level from your recent tests on that subject, across chats, within roughly the last 30 days, at most one step above course level. Example: if you keep getting Statistics questions right, a new Statistics note starts a step harder. Say nothing about this in the UI; the prompt is enough. Keep it cheap: reuse the `otherNotes` cache, no extra storage reads per question.

**Tests:** unit-test the subject level in `test/unit-pure.mjs` (use `cut("functionName")`, which only works for `function` declarations). Add an e2e check in `test/e2e.mjs` that seeds notes in another chat (look for `margin:chatgpt:other-chat` there, and remove the seeded notes afterwards as that test does) and checks the first Test me prompt says "a step harder".

## T4. Picture questions: make the ChatGPT/Gemini paste and the claude.ai upload as robust as possible offline

**Context:** double-clicking a picture on a website asks about it. The code is in `src/page.js`, the picture download in `src/background.js`, the claude.ai upload in `src/claude-api.js`, and the helper-tab paste in `src/helper.js`. It was only tested against mocks (`test/mock-pictures.html`, `test/mock-chatgpt.html`), and the real endpoints are unverified.

**Do:**
1. Check online how claude.ai's web app uploads an image today: endpoint, form fields, and how the message refers to it (`files` vs `attachments`). Also check how ChatGPT and Gemini accept a pasted or dropped image. Then compare with our fallback chain (`/api/{org}/upload` → `/api/organizations/{org}/upload` → `…/wiggle/upload-file`). Write down what you found, with sources, in `docs/product/reports/2026-12-pictures-research.md`.
2. Fix anything that's clearly wrong.
3. Make failure friendly: if the picture can't be sent, the note says so in one line and answers from the caption and alt text. Test this.

**Don't** add new permissions to `manifest.json`.

## T5. Demo video v3 and README screenshots

The demo (`docs/demo.gif`, `docs/demo.mp4`) still shows **Examples**, which is gone. Re-record it with `node test/demo.mjs && sh scripts/demo-video.sh`, after updating `test/demo.mjs` to show:
- double-click a line → instant box → answer;
- Test me with tap-to-answer, the note turning green;
- "give me another one";
- the lighter highlight;
- on a news site: highlight → ask; double-click a word; double-click a picture; "Summarise this article".

Keep it under about 40 s, smooth, and in light mode. Also update the README's "What you can do" bullets to mention pictures and the smarter Summarise (the facts are in `CHANGELOG.md` under Next release). Large binary files are fine here, since they're the demo itself.

## T6. Real-site check script (for the Product Owner, no code)

Write `docs/product/plans/real-site-checklist.md`: a short click-by-click checklist the Product Owner can follow in their own Chrome (logged in to claude.ai, ChatGPT and Gemini) to verify backlog items B1–B4 in `DEVELOPMENT_BACKLOG.md`:
- a picture question on claude.ai;
- a picture question via ChatGPT and Gemini;
- "Summarise this email" in Gmail and Outlook;
- notes coming back after reopening a long formula chat.

Also cover the new things worth eyeballing:
- double-click speed;
- the highlight in light and dark mode;
- the flashcards guide;
- Test me "another one" and difficulty.

For each item: what to do, what you should see, and what to note if it's wrong (a screenshot plus the site). Include how to load the unpacked extension from the branch zip: `https://github.com/fakitson/margin/archive/refs/heads/claude/kind-bohr-brnvle.zip`.

---

## Needs the Product Owner's go-ahead first (don't start without it)

- **Snip the screen** (drag a box around anything and ask, like Google Lens).
- **Project files as context** (use the files in a Claude or ChatGPT Project).
- **"Review my notes on X"** button.
- **Release 1.1** (bump `manifest.json`, merge into `main`). Claude Code does the release after reviewing T1–T4.
