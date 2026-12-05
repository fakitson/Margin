# Bug reports

Newest first. Fixed bugs stay here as a record.

| Bug | Status | What was wrong | Fix |
| --- | --- | --- | --- |
| Notes disappear from the chat after closing and reopening it (they're still in the notes list) | Completed | Margin couldn't find their lines again. A slow-loading chat made it look less and less often; formulas redrawn slightly differently, and table rows, never matched; a lost note vanished without a sign. | Looks every second for the first 25 s, uses the closest matching line, handles table rows, and marks lost notes "line not found" in the list. Tests in `e2e-math` part 3. |
| Lag when double-clicking a line | Completed | The box opened only after the second release, the browser selected a word first, layout ran twice, and the box faded in over 320 ms. About 160–200 ms in all. | Opens on the second press, no word selection, measured before layout, chat reading moved after the box shows, 100 ms settle. About 10 ms now. Checks in `e2e-perf`. |
| "Give me another one" after a Test me got an explanation, with the answer printed, instead of a new test | Completed | Follow-ups didn't know a test had just happened. | "Another one", "again", "a harder one" etc. ask a new test question. Any other follow-up tells the AI you were testing yourself, and a test question it writes shows with answers to tap. |
| "Summarise this page" offered on Google's front page and other pages with nothing to summarise | Completed | The article check was too loose. | Margin works out the kind of page (article, email, recipe, job ad, paper, thread, product page) and skips search pages, front pages and inboxes. |
| Selecting one symbol or character didn't offer Ask Margin | Completed | Selections needed 2+ characters. | One character is enough, in chats and on websites. |
| Highlight on noted text too strong an orange | Completed | Design. | Lighter tint, a hairline, softer corners. |
| Flashcards: unclear what Anki is or what to do with the download | Completed | Only a brief message after the download. | A short guide in the notes list after saving, plus a **?** button. |
| Background-tab error checks in `e2e-helper` sometimes get a normal answer instead of the error (about 1 run in 3) | Inbox | Present before the picture merge too. Probably a reused or preloaded helper tab. | Task T1. |
| A 200-message streaming speed check failed once (86 ms against 25 ms) | Inbox | Probably a busy test machine; 0.6 ms on reruns. | See backlog B6. |
| Revise count on the toolbar icon test failed once | Inbox | Passed on the next three runs. | See backlog B6. |
