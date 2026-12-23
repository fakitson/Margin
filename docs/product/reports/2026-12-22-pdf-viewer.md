# 2026-12-22 and 23: Margin's own PDF viewer, to look at

For *Ask Margin on PDFs* in IDEAS. Built because the Product Owner asked to see it, not to ship ("just build it for now and let's check it out"). It lives on a branch of its own (`claude/pdf-viewer-to-look-at`), not merged and in no release: v1.3.0 has none of it. How it works: [plan](../plans/2026-12-22-ask-margin-on-pdfs.md).

## What to look at

1. Is the *Open with Margin* button quiet enough in Chrome's viewer?
2. Is the viewer nice to read in?
3. Double-click a line: is the answer where you'd want it, and the right line picked?
4. Is *Keep* clear without explaining?
5. Is going back and forth easy?

## Measured (build machine, Chromium 158)

| | |
| --- | --- |
| Click on *Open with Margin* → first page | about 0.3 s (lecture notes), 0.9 s (308 pages) |
| Double-click → question box | 27 to 48 ms |
| All words of a PDF ready to ask about | 40 pages under 1 s, 308 pages 6 s, 1,008 pages 20 s |
| Memory | fine for lecture PDFs; 1,008 pages take about 880 MB |
| Size | Margin gets 3.9 MB bigger |

## Found and fixed while building

- **Printing** drew each page as a picture, soft and slow. It now uses the browser's own PDF engine, 308 pages at once.
- **Formulas:** Word's and PowerPoint's italic maths letters weren't seen as maths, so no picture went along.
- **A PDF with one page:** right-click → *Ask Margin* was lost, because its words were read before the notes were ready.
- **A kept note on a file from your computer** opened a page with a garbled name from *Your notes*.
- **Lost clicks and notes out of reach:** found in the pictures of this viewer, but they were in chats and on websites too, so they're fixed in [#62](https://github.com/fakitson/Margin/pull/62).

## Checks

A suite of its own, `e2e-pdf` (105 checks), with PDFs made for it: lecture notes, slides, two columns, a table, formulas, a scan, one page, one with a password. Every other suite passes on the branch too.

**Not tried:** a real Canvas course, real lecture PDFs from a course, and Edge.

## Decision needed

Look at the pictures and the test build, then: take it further, change something, or leave it until the basics are perfect.
