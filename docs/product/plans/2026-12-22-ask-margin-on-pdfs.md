# Ask Margin on PDFs (design plan)

IDEAS: *Ask Margin on PDFs*, planned as a task on Dec 22 by the Product Owner. This is the plan first: nothing is built until the Product Owner says go (or changes it). Built in three parts, each its own PR, each useful on its own.

**Highlight a line in a lecture PDF → a fast answer beside it.**

## What the Product Owner asked for (from IDEAS)

- The point is **getting answers fast**, about one line, without uploading the whole PDF to a chatbot.
- **No added friction.** Not a PDF editor, and not competing with PDF or note-taking apps.
- The answer sits at the side. **Each answer has its own *Keep*.** The rest disappear when you close the PDF, so silly questions leave no mess. **No settings and no pop-up when closing.** Don't overcomplicate it.

## What the first check found (Dec 22, [report](../reports/2026-12-22-pdf-check.md))

- Chrome's own PDF viewer is **closed to extensions**. Margin's script runs on the PDF's page, but can't read the text or what you select.
- The newer Chrome way the idea mentioned (from Chrome 151) **wasn't found** in Chrome 158. It isn't relied on here.
- **A viewer of Margin's own works:** PDF.js (Mozilla's PDF reader, also used by Firefox) showed a 40-page PDF with text you can select in about **0.2 s**, and selecting a line works like on any web page.

## The design

### Opening a PDF

- **PDFs on websites** (a Canvas file, a course page's slides): when *Any website* is on, Margin's website script already runs on the PDF's page; the first check showed that. It sees the page is a PDF and moves the tab to **Margin's PDF viewer**, at once. There's no new permission, and nothing to install or turn on.
- **PDFs on your computer** (downloaded lecture notes):
  - **Open a PDF…** in Margin's menu, or drop a PDF on the viewer. Margin reads the file you chose, so it needs no extra browser switch.
  - If you turn on Chrome's *Allow access to file URLs* for Margin, files you open from your computer go to the viewer by themselves too. This isn't required; Margin mentions it once, in the menu's PDF line.
- **The way back:** one quiet button in the viewer's corner, **Open in Chrome's viewer**. There's no setting. If people often press it, that's a sign to revisit.
- **When Margin is off** (or *Any website* is off, or the site is one where you said "not here"), PDFs open in Chrome's viewer as always.

### The viewer

- It looks and feels like a normal PDF viewer: pages on a soft grey, sharp text. It is **not** an editor: no annotations, no drawing, no page tools beyond the basics.
- **Basics only:** zoom (Ctrl + scroll, Ctrl +/−), page number, Ctrl+F (the browser's own find works on the text), Download and Print (handed to the browser), dark mode following yours.
- **Fast:** the first page shows with selectable text at once (goal: under 0.5 s on a normal laptop). Other pages are drawn as you come near them.
- The tab shows the PDF's title. The address bar shows Margin's viewer address; that's the price of the viewer.

### Asking

- **The same as on any website:** highlight words → **Ask Margin** → the note opens beside the line, and the answer arrives there. It uses the same notes, chips (*Explain simply*, *Test me*…), AI choice and routes as website notes today (`src/page.js`).
- **What the AI is sent:**
  - the line you highlighted,
  - the text of that page and the pages around it,
  - the PDF's title,
  - for a short PDF, the whole text with your line marked, like a web page today.

  Not the PDF file itself.
- **Formulas:** lecture PDFs often hold maths that doesn't copy as clean text. When the line you highlighted looks like maths, Margin also sends a picture of that part of the page (cut from what's on screen), as picture questions do today.
- **Scanned PDFs** (no text to select): not in this plan. That's *Snip the screen*.

### Keep

- Each answer has a small **Keep** (a pin-like toggle) in its corner.
- **Not kept:** the note is gone when you close the PDF. Nothing is written to storage, the backup folder or *Your notes*, and nothing asks you.
- **Kept:** saved like a website note (`margin-pdf:<the PDF's address, or its name and size for a file>`). It comes back beside its line the next time you open that PDF, and shows in *Your notes* under the PDF's title, with its subject, in its folder. It goes to the backup folder like other notes.
- Changing your mind: un-Keep a kept note, and it goes when you close the PDF.

## Parts (each its own PR)

1. **The viewer, and getting PDFs into it.** Margin's viewer (`src/pdf.html`, `src/pdf.js`, PDF.js in `vendor/pdfjs/`), opening from websites and *Open a PDF…*, the basics, *Open in Chrome's viewer*. No asking yet. Useful on its own only as a check, so it ships together with part 2 unless the Product Owner wants to try it first.
2. **Asking, and Keep.** `page.js` runs inside the viewer with the PDF's own identity (not the viewer's address). The AI gets the PDF context described above, and *Keep* decides what's saved. Formulas sent as a picture.
3. **Polish and the edges.** Files opening by themselves with *Allow access to file URLs*, dark mode, very long PDFs (hundreds of pages), password-protected PDFs (Chrome's viewer instead, with a line saying why), two-column slides.

## Risks

- **Size:** PDF.js adds about 1.7 MB to Margin (Margin is small today). Acceptable for the feature; the Web Store doesn't mind.
- **PDFs that need you to be logged in** (Canvas files): Margin fetches the PDF itself. Canvas usually hands out a signed link that works without cookies, but some sites may refuse. Then Chrome's viewer is used, with a line in the viewer saying Margin couldn't open it.
- **It replaces Chrome's viewer** when *Any website* is on. Some people may prefer Chrome's. The *Open in Chrome's viewer* button is there; if it's pressed a lot, a "never for PDFs" choice could follow (a setting, so only if needed).
- **Edge:** not checked yet (not on the build machine). The same approach is standard there (it's how the PDF.js extension works), but it needs a try.
- **Maths:** text from PDFs with formulas can be garbled; the picture of the line is the fallback.

## Acceptance criteria

- With *Any website* on, a PDF link opens in Margin's viewer, and its first page shows with selectable text in under 0.5 s (measured on the stand-in, and tried on a real course PDF).
- Highlighting a line offers *Ask Margin* as on a website; the answer arrives beside the line without covering text.
- Close the PDF and open it again: notes you didn't keep are gone, kept ones are back beside their lines and in *Your notes*.
- No pop-up when closing, and no new setting.
- *Open in Chrome's viewer* works, and with Margin off (or *Any website* off) PDFs open in Chrome's viewer.
- *Open a PDF…* works for a file on your computer without any browser switch.
- Every existing suite still passes.

## How it will be tested

- New suite `test/e2e-pdf.mjs`. It serves PDFs made for the test locally (a 40-page lecture, one with formulas, one scanned-like with no text, one password-protected), with the stand-in claude.ai. It checks:
  - opening and speed,
  - selecting a line, asking and the answer's placement,
  - what's sent,
  - Keep and closing,
  - *Your notes*,
  - *Open in Chrome's viewer*,
  - Margin off,
  - *Open a PDF…*.
- Each fix found while building gets a check that fails before it.
- **Real-site try by the Product Owner** before release: a real course PDF from Canvas in Chrome, and Edge if possible. The real-site checklist gets a PDF section.

## Decisions for the Product Owner

- **Go** on parts 1 and 2 together (recommended), then part 3.
- **PDFs open in Margin's viewer by themselves** when *Any website* is on (recommended: no added friction). The alternative is a small *Open with Margin* button over Chrome's viewer, one click per PDF.
