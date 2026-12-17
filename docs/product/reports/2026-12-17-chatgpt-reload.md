# 2026-12-17: ChatGPT's tab no longer reloads itself while sending

The Product Owner's priority one, back after v1.2.0: "ChatGPT question looked unsent, tab reloaded, notes failed." The Dec 7 fix removed the `?q=` reload and the frozen tab, but it was only proven against the stand-in sites.

## What was wrong (most likely)

After the Dec 7 fix, Margin itself never reloads the tab to send. One way remained for the tab to load a page anyway: **the browser's own form submission.**

- When ChatGPT doesn't take the question at once (its page still starting up, a pop-up over the box), Margin goes on to other ways of sending. These are a real click on Send, then a Send click, a form submit and an Enter made by a script.
- ChatGPT ignores sends made by a script. If it ignores them without stopping the browser's own form submission, the browser submits the form. A form with no address goes to the page's own address, so the tab loads the page again.
- The code assumed such a form couldn't leave the page.

That matches the report step by step:

1. The tab reloads, and the temporary chat is gone with it.
2. The question sits there unsent.
3. Margin has lost its question, so it reloads the tab to try again, the same thing happens, and the note fails.

This wasn't seen on the real chatgpt.com: the build machine can't reach it. It was reproduced on the stand-in with a page that behaves this way.

## What changed

- `src/helper.js`:
  - A helper tab never loads another page through a form. A submission the page itself doesn't stop is stopped after the page's own handlers have run, so a Send the site does take still works. Forms that only close a pop-up (`method="dialog"`) are left alone, and so is a tab you've taken over.
  - On ChatGPT, after a real Enter and a real click on Send, Margin now closes any pop-up and presses Enter for real once more, before the scripted ways. ChatGPT ignores the scripted ways, so when the first Enter came too early, only another real one can still send.
- `test/mock-chatgpt.html`: a mode (`localStorage.nativeForm`) where, for 7 s after the question is typed, the page takes nothing and leaves its form to the browser. Its Send is a real submit button.
- `test/e2e-helper.mjs`: a check for that mode, which also counts every page loaded at `chatgpt.com/`.

## How it was checked

| Check | Old code | New code |
| --- | --- | --- |
| ChatGPT still starting up, its form left to the browser (`e2e-helper`) | FAIL: 3 pages loaded; "The ChatGPT tab stopped answering before the answer was done (it reloaded or crashed)" after 20.3 s | PASS: sent once, answered in 10.7 s, no page loaded |
| The rest of `e2e-helper` (38 checks) | PASS | PASS |

Other suites on the new code, all passing:

- unit: 562 checks
- ChatGPT: 32 checks, and 32 with renamed markup
- Gemini: 29 checks, and 29 with renamed markup
- reliability: 32 checks
- Projects: 25 checks
- markup: 44 checks
- the real Chrome window (`e2e-background`): 13 checks

The Claude, website and notes-page suites don't touch this code and weren't rerun; CI runs them all.

## What's left

- **The real site.** Only a try on the real chatgpt.com, logged in, settles it: the [real-site checklist](../plans/real-site-checklist.md) (#35). If notes still fail there, the error now lists every way that was tried and when. A screenshot of the failed note is the fastest way to the next cause.
- If ChatGPT ignores real key presses too (not just scripted ones), this fix won't be enough. The note then says "got stuck sending your question" within about 23 s instead of reloading.

No decision needed.
