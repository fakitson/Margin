# Ask Margin on PDFs

IDEAS: *Ask Margin on PDFs*. **Built to look at, not to ship** (decided Dec 22): "The PDF viewer is cool, but we shouldn't really do it if the rest is not yet perfect. But just build it for now and let's check it out." This page says how it works as built, and what it would still need. What was found and measured: [report](../reports/2026-12-22-pdf-viewer.md).

**Double-click a line in a lecture PDF → a quick answer beside it.**

## What the Product Owner asked for

- **Getting answers fast**, about one line, without uploading the whole PDF to a chatbot.
- **The answer beside the line:** "It has to, okay? That's the whole point."
- **PDFs keep opening in the browser's own viewer.** Chrome's and Edge's "are the default for a reason, and they work perfectly". Margin's own viewer is one click away, "like an Adobe viewer with Margin": attractive, easy to use, easy to switch.
- **The *Open with Margin* button isn't annoying:** it takes no space, looks good, and you can close it. "Again, no friction."
- **Each answer has its own *Keep*.** The rest go when you close the PDF. No settings and no pop-up when closing.

## Why a viewer of Margin's own

Chrome's and Edge's PDF viewers are closed to extensions: Margin can't see the words, so it can't put an answer beside a line there. A viewer of its own is the only way to have the answer beside the line. The first plan opened PDFs in it by themselves; that was dropped.

## How it works

**In the browser's viewer.** A small *Open with Margin* sits in the corner of the PDF. After a few seconds it folds to just the pen; point at it and the words come back. Its ✕ takes it away for that PDF, and the message says how to turn it off everywhere. It only shows with *Use Margin on any website* on, like the rest of Margin on websites. Right-click → *Ask Margin* or *Summarise* on a PDF opens it with Margin too, and so does *Open with Margin* in the toolbar menu.

**In Margin's viewer.** The page you were on, sharp pages on a soft grey, and one slim bar: name, page number, zoom, download, print, and *Open in Chrome's viewer*, which takes you back to the same page. The browser's Back button does the same. Print uses the browser's own print window. Links in the PDF work. The browser's Find works.

**Asking.** As in chats and on websites (the same code, `src/page.js`): double-click a line, or select words, and the question box opens beside it. The line is a sentence, a bullet, a table's row or a whole formula, also over a line break and in two columns. The AI gets the line, its page and the pages around it (a short PDF whole), never the file itself. A formula goes along as a picture too, because PDFs garble maths.

**Keep.** A small word on each note. Not kept: gone when you close the PDF, and nothing is saved anywhere. Kept: beside its line the next time you open that PDF with Margin, and in *Your notes* under the PDF's name.

**A PDF on your computer.** *Your notes* and Margin's menu have *Open a PDF…*; or drop one on the viewer.

## What it doesn't do

- **Summarise a whole PDF.** Right-click → *Summarise* opens the viewer and says so.
- **Scanned PDFs.** There are no words in them to double-click; a quiet line says so. (*Snip the screen* in IDEAS would cover these.)
- **PDFs with a password.** They go back to the browser's viewer.
- **Edit, draw or annotate.** On purpose.
- **Firefox's own viewer** is closed to Margin's button as well; there it opens from the menu only.

## If it goes further

1. **Try it on real course PDFs,** in Chrome and Edge, on Canvas: does the file open without signing in again, does double-click pick the right line, do the formulas come out right.
2. **Then decide** whether it ships, and when. It makes Margin 3.9 MB bigger (Mozilla's PDF reader, PDF.js).
3. Only then: Summarise, passwords, very long PDFs (over a thousand pages take about 20 s until every page can be asked about, and a lot of memory).
