# Random use, and your own message box (Dec 30)

A script used Margin like someone in a hurry: about 370 questions on Claude, ChatGPT, Gemini and a website. Double-clicks, half questions, deletes, Undo, reloads, two tabs, closed tabs, no internet.

**Better**
- Your message stays yours. Margin's notes only go into it when it's sent. AI still answering? They wait.
- Offline, you ask twice: both are answered. Two windows on the same chat: asked once, and the note no longer blinks.
- Delete, then Undo: your next question still goes out.

**Fine already:** no answer ever landed in the wrong note. Margin types letter for letter into the real editors (ProseMirror, Quill), long questions too.

**How it was checked:** every case failed first, then was fixed. Another agent read each change, and found eleven more things in the message box.

**Not checked:** the real sites ([checklist](../plans/real-site-checklist.md)).

**Still open**
- A site that takes your message but needs more than 5 seconds to empty its box gets your notes twice.
- PDFs, zoomed in: close a note, scroll, and the page can pull you back (also in v1.5.5). It fails one check in `e2e-pdf-zoom` on a busy computer. The PDF session has the fix: with it 9 of 9 pass, without it 1 of 9. Comes with v1.5.7.
