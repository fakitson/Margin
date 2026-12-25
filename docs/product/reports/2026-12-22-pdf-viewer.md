# PDFs: built, for you to try

On a branch, in no release. How it works: [plan](../plans/2026-12-22-ask-margin-on-pdfs.md).

## Where it stands (Dec 24)

- **On top of the newest Margin.** One Margin to test, with everything since 1.3.1.
- **Your line, whole:** also when it goes on in the next column. "Theorem 3.2." comes with its sentence.
- **Drop another PDF** on an open one: it opens. It never did before.
- **The same PDF in two tabs:** your kept notes are in both.
- **Chemistry and formulas** in answers are drawn, as everywhere.

## The builds

| | |
| --- | --- |
| Dec 22, first | Didn't open a single PDF from a computer. Margin had never asked for the right to read files, and every check used PDFs on websites. |
| Dec 23, second | Files open. The button is on the PDF itself. Right-click works in Edge. |
| Dec 24, third | On the newest Margin. |

## Measured

| | |
| --- | --- |
| *Open with Margin* → first page | 0.3 s (lecture notes), 0.9 s (308 pages) |
| Double-click → question box | under 0.05 s |
| All words ready to ask about | 40 pages: under 1 s. 308: 6 s. 1,008: 20 s |
| Size | Margin gets 3.9 MB bigger |

## Checked

All 47 test suites pass, `e2e-pdf` (149 checks) in Chrome's engine and in the real Edge. 180 double-clicks on 9 real PDFs (papers, lecture notes, Word, PowerPoint): the right line. Firefox 162: right-click, then pick the file.

**Not checked:** a real Canvas course, Windows, macOS, a version from the store (there you allow files once).

## Your call

Does it go into the next version?
