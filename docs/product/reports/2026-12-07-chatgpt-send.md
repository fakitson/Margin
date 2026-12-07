# 2026-12-07: ChatGPT takes the question at once, and never reloads

The Product Owner's priority one: "chat gpt is STILLLLL STRUGGLING BAAAADDLYYYY - same issues as before". The symptoms, from Dec 4: the question takes a while to appear in Margin's ChatGPT tab, then the tab reloads, then the question looks unsent; sometimes the note fails, sometimes not.

v0.23.0 and v0.23.1 fixed part of this. They added real key presses, and they opened the Margin tab group while answering so Chrome wouldn't freeze the tab. Both left the cause of the reload in place. Details in [BUG_REPORTS.md](../BUG_REPORTS.md).

## What was wrong

1. **The `?q=` reload.** When no way of sending seemed to work, Margin reloaded its ChatGPT tab at `chatgpt.com/?q=<your question>`. It was kept as a last resort after v0.23.1. ChatGPT now only fills in the box from such a link and leaves it unsent. OpenAI stopped these links from sending by themselves in 2025, after [a security report](https://www.tenable.com/security/research/tra-2025-22). That's "it reloads, and it looks like it hasn't been sent".
2. **A frozen tab.** Chrome freezes the tabs of a folded tab group. Margin opened its group only while answering, so its ChatGPT tab was frozen between questions, including while it was getting ready for the next one. In a real Chrome window the old code had the tab frozen in 18 of 87 samples, and the group open in every sample taken while answering.
3. **"Sent" was judged too soon, both ways.** An emptied chat box counted as sent. But ChatGPT swaps its chat box while it finishes loading, so the question went out with the old box and nothing was sent. After 2.5 s with no proof, Margin tried the next way, so a slow ChatGPT could get the question twice. A ChatGPT page busy for more than 4 s counted as lost and was reloaded.
4. **The real click on Send missed** when the button was below the tab's visible area. A real click lands only inside the window.

## What changed

- `src/helper.js`:
  - The tab holds a Web Lock for as long as it lives, so Chrome doesn't freeze it, even in a folded group.
  - A question counts as sent when it shows in the chat, when an answer starts, or when the Stop button appears.
  - Each way of sending waits for that proof: 5 s for the first way, 3 s for each one after. It moves on only while the question is still in the box.
  - If ChatGPT replaced its chat box and nothing shows, the question is typed again, once. If the same box just emptied, the question counts as sent, so it is never typed twice.
  - Send is scrolled into view before the real click. The chat box has to stay put for 0.7 s before typing.
- `src/background.js`:
  - The `?q=` fallback is removed.
  - The group is never opened to answer. It opens only if a tab is found frozen anyway, as a safety net.
  - A tab that doesn't answer Margin's taps (a busy page) gets 20 s, not 4 s.
- If ChatGPT really won't take a question, the note says so within about 20 s, and lists what was tried.

## How it was checked

The new checks were run against the old code first.

| Check | Old code | New code |
| --- | --- | --- |
| Real Chrome window, two questions: the tab is never frozen and the group stays folded (`e2e-background`) | FAIL: group open in 59 of 59 samples taken while answering; tab frozen in 18 of 87 | PASS: answers in 2.8 s and 2.0 s |
| ChatGPT slow to take the question (3 s) | PASS (4.3 s) | PASS (4.3 s), sent once, no reload |
| The chat box swapped while ChatGPT finishes loading | FAIL: nothing sent; "never started writing" after 30 s | PASS (5.7 s), typed again, sent once, no reload |
| The same box empties, but the question shows only 10 s later | PASS (11.3 s) | PASS (11.3 s), sent once. A first version of this fix sent it twice; this check caught it. |
| ChatGPT's page busy for 6 s | FAIL: tab reloaded; "stopped answering" | PASS (7.4 s), no reload |
| Send that takes only a real click | FAIL: the click missed the off-screen button; the tab was reloaded with a `?q=` link (18.3 s) | PASS, sent once |
| No `?q=` link, ever | FAIL | PASS |

All the other suites pass on the new code too. That's unit; ChatGPT and Gemini, each with both page markups; helper tabs; reliability; Claude fallback; Projects; websites; and the real window.

## What's left

- **The real site.** The mocks copy ChatGPT's behaviour, but only the real chatgpt.com, logged in, settles it. This is part of the [real-site checklist](../plans/real-site-checklist.md) (#35).
- **Long pauses.** A hidden tab that has been idle for 5 minutes is slowed down by Chrome even more. Our test machine couldn't make Chrome do that, so a question after a long break is untested. If it is slow, the next step is to wake the tab first.
- Chrome still shows "Margin started debugging this browser" for about a second when Margin presses Enter for real. That's the only way ChatGPT accepts a question from a background tab.

No decision needed.
