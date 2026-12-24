# Ask Margin on PDFs: how it works

**Double-click a line in a PDF. The answer is beside it.** What was found and measured: [report](../reports/2026-12-22-pdf-viewer.md).

## What the Product Owner asked for

- **The answer beside the line.** "It has to, okay? That's the whole point."
- **PDFs keep opening in the browser's viewer.** "Those are the default for a reason, and they work perfectly." Margin's is one click away, "like an Adobe viewer with Margin".
- **A button that isn't annoying:** small, pretty, and you can close it.
- **Keep** on each answer. The rest go when you close the PDF. No settings, no pop-up.
- **Every browser.** "It has to work on Chrome and Edge and whatever browser."

## Why a viewer of its own

Chrome's and Edge's viewers are closed to extensions. Margin can't see the words there.

## How it works

- **The button:** *Open with Margin*, bottom left, on the PDF itself. Used three times? It's just a pen. ✕ takes it away for that PDF. Right-click → *Open this PDF with Margin* works too.
- **The viewer:** your page, sharp, one slim bar: page, zoom, download, print, and back to the browser's viewer.
- **Asking:** the same code as on websites (`src/page.js`). A line is a sentence, a bullet, a table's row or a whole formula, also across lines and columns.
- **The AI gets** the PDF's text with your line marked, never the file. A formula goes along as a picture: PDFs garble maths.
- **Keep:** the note is there when you come back, and in *Your notes*.
- **From your computer:** the same button, or *Settings → Open a PDF*, or drop one on the viewer.

## What it doesn't do

Summarise. Scans (no words in them). PDFs with a password (one click takes you to the browser's viewer). Editing or drawing: on purpose. In Firefox: right-click only, no button.

## Before it ships

1. The Product Owner tries it on real course PDFs, in Chrome and Edge.
2. Their call: in or not. It makes Margin 3.9 MB bigger.
