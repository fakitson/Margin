# Dec 25: tried on real pages and papers

**Done, released in v1.5.0.**

- **Offline while asking:** Margin waits for the internet, then asks by itself. ChatGPT and Gemini too.
- **The right line:** a heading's "#" is left out. "Z1, . . . , Zn" doesn't cut a sentence any more. Nor do hidden words for screen readers. Japanese reading aids stay out.
- **More websites:** tables and texts built in unusual ways work too.
- **Touch screens:** a tap can't delete a note by accident. Chats too.
- **High contrast (Windows):** notes, settings and the notes page have edges, and you see which switches are on. Chats too.
- **A site's pop-up windows, full screen, pages with their own zoom:** you can ask there too.
- **Sentences:** a double-click no longer takes two when the page forgot a space, or after "100 °C.".
- **Side notes and hover tips** inside a paragraph no longer cut the sentence.
- **Very big code blocks:** asking froze the page for up to 30 seconds. Now under one.
- **Opus and Sonnet are 5.6 now,** also if you picked them before. One list, in `src/models.js`. Not tried on the real claude.ai; if it says no, your usual model answers.
- **Line breaks in tables and paragraphs:** the words no longer stick together in a chat's quote.
- **Sources inside a sentence** ("Wikipedia +2"): no longer in a chat's quote.
- **Main points in a chat** (a point with points, a formula or code under it): a double-click asks about that one, not the first thing under it. The AI gets them too.
- **Selecting over more lines** in a chat lights up all of them.
- **Printing a website:** no pink marking on paper. Selecting words on websites: ten kinds tried, all right.
- **Formulas in notes stay in one piece.** Before, a line's end could cut one in two.
- **Chats at every browser zoom,** 50% to 200%: notes never over the text, over each other or off the screen.
- **A follow-up on a website no longer pushes down the answer above it.** Same as chats now.
- **Long reactions fit.** Chemistry was drawn right, but ran off the edge of a narrow note.
- **Long answers fade where they go on,** above and below. Before, a line was cut in half.
- **Split screen:** four notes and a follow-up at 720 and 900 px, in a chat and on a website. Calm, nothing overlaps another note.
- **Follow-ups are calm.** The note glides up once to make room. No more up and back.
- **Answers with formulas arrive calmly.** No `$` flashing by, no jumps.
- **Crossed-out formulas look crossed out.** Long paths break after a `/`, not in a word.
- **Long formulas go on in the next line,** so their result is in sight.
- **Too-wide formulas:** only their own line scrolls, not the note.
- **Websites at every browser zoom,** 50% to 200%: the question box opens at the right line and stays on screen.
- **Seen once, not again (4 more runs):** in `e2e-canvas` a note 2 px off while scrolling, with four suites running at once. Cause unknown.
- **Chinese keyboards:** switching language with Shift while you type no longer turns Margin off.
- **Keyboard only:** pressing a note's button keeps you in the note. Chats too.

**Done, in the PDF part. Not on GitHub yet.**

- **Older LaTeX:** no letters missing in what you ask about.
- **Slides:** points without a dot are a line each.
- **Tables:** long ones get an *Ask*. Title bars and menu logos don't.
- **Code:** each command is a line of its own.
- **Landscape pages** stored turned: every line answers now.
- **Handouts:** each slide on the page is looked at by itself.
- **Diagrams:** each box answers for itself.

**Checked:** the website and PDF suites, the main chat suites, and copies of real websites, papers and slides.

**Not checked:** the smaller chat suites after the last fixes, and the real claude.ai, chatgpt.com and gemini.google.com ([#35](https://github.com/fakitson/margin/issues/35)).

## After v1.5.0

- **A script that uses Margin like an impatient student:** hundreds of random double-clicks, questions, folds, scrolls, window sizes. No question lost. It found notes lying on each other (websites) and a pinned note out of the window (chats). Both fixed.
- **The same script then checked that every answer can be read, with its line.** Two misses, both fixed: several questions about one line in split screen, and an answer behind a pinned note.
- **A test that failed now and then was a real bug:** "ChatGPT stopped answering" for an answer that was there. Fixed.
- **A half-typed question could be hidden under the site's header** while you went on typing. Now it comes back into sight.
- **The same script in the PDF viewer** (a paper, slides, lots of zooming): 118 questions, nothing to fix. Not checked: answers cut off by a reload; whether you can read the answer was checked for some of them only.
- **And on our copies of ChatGPT's and Gemini's pages:** nothing to fix.
- **Websites that put every word in a box of its own:** a double-click gave you one word. Now the line. Left as it is: an ad in the middle of a sentence cuts it in two, and a line that is itself a button (some transcripts) stays a button.
- **Websites that block selecting text:** a double-click did nothing. Now it works. And a "Copy" button beside a line is no longer part of it.
- **Another test that failed now and then was a real bug:** with a website open in two windows, an answer could come 10 seconds late. Fixed.
- **Chats:** 24 ways to build an answer, on our copies of all three sites. Every normal line works. Text outside a paragraph doesn't light up; we don't expect it there.
- **A PDF zoom test that failed now and then:** the test's fault, not Margin's. It jumped in the middle of a zoom. Now it waits.
- **Websites in split screen:** a longer answer ran off the screen when the text fills the window. Now the page scrolls along and you see all of it, with your line.
- **PDFs:** a click on “Open with Margin” could get lost, very rarely. Now it asks again by itself.
- **Websites:** a note deleted right as its answer came in was back a moment later. Not any more.
- **Split screen, looked at once more:** PDFs in three small windows are fine. On websites that scroll in a box of their own, the end of a long answer could hide. Fixed.
- **Copies of 8 real web pages** (wikis, docs, package pages, a company site; their scripts left out): some 4,000 double-clicks on random words, half of them in a small window. Always the right line, whole. Then three questions on each, and a look at the notes. Two things fixed: an old note could hide the line you ask about (now it waits as a dot), and a note beside a tip box stood a little out of line.
- **253 unusual formulas** (maths, physics, chemistry, units): some 25 showed a command's name as a word, like "laplace" for ℒ. Fixed. Also a shorthand the AI makes up in one formula and uses in the next.
- **Maths websites:** lines were cut off at the formula on sites with MathJax 3, and the AI never saw it. Fixed, and tried with the real MathJax 2, 3 and 4. 463 formulas read back and compared: the meaning is kept. The tint on a formula is now one calm box. Left as it is: with MathJax 4 as SVG, a double-click on the formula itself goes to MathJax (the words beside it work), and where a site turned MathJax's hidden MathML off, the line is whole but without its formula.
- **Reload those 8 pages:** the notes are back within 0.2 seconds, on the right lines. Also after resizing the window.
- **Wide tables, long formulas, long code:** the tint stuck out of the chat, and on websites the arrow began in empty space. Fixed everywhere.
- **Printing a chat or website:** no notes on the paper, and all back after. In a narrow window a chat printed with big empty gaps. Fixed.
- **Text in columns** (like a long list of references): when a sentence ran on into the next column, other notes were pushed far away. Fixed.
- **Plain text pages** (`.txt`, RFCs, old pages): a double-click took half a sentence. Now the whole one.
- **Pages of short lines, as wide as the window:** notes came back as dots beside an empty half page. Now they stay open beside their lines.
- **Leave a website and press Back:** an answer that ended while you were away now shows at once. It hung for up to 12 seconds.
- **Chrome's page translation** (imitated): nothing to fix. Notes stay with their lines, on websites and in Claude.
- **v1.5.2 merged in** (many notes, still quick, from another session). All tests together: 67 of 67.
- **120 notes on a website or a PDF, folded:** smooth, and the question box is there at once. 40 long ones all open in a PDF: the same. 120 all open: the box takes 0.3 seconds, *Unfold all* about 1.5. Rare, so left as it is.
- **Many open notes on a PDF:** their arrows made a thick orange bar. Gone. (Found after that full run.)
- **28 odd website styles** (zoomed, shifted, flipped, hidden …): two broke Margin. Both fixed. All tests after these: 67 of 67.
- **Two versions of an answer in a chat (‹ 2/2 ›):** notes leave and come back with their version, also mid-answer. One thing was off: a note Margin had pinned itself stayed over the text. Now it goes home.
- **Websites that change under your notes** (closed sections, accordions, tabs, feeds, redraws): 15 ways tried, 11 went wrong. A note stood at hidden text, or never came back. All fixed. All tests after that: 69 of 69. Then the same in chats, and for "Show in page". Fixed too. All tests with that, long websites and private windows: 71 of 71.
- **Chats at 67 to 200 % browser zoom, printing a web page, copying a whole page:** fine.
- **Private windows:** notes on websites were saved with your normal ones. No more: they go with the page. *Study sheet*, *Copy a link* and PDFs broke there; fixed too.
- **Websites at 50 to 300 % browser zoom, busy pages (tickers, growing feeds), a chat at rest:** fine. Scrolling a chat with many notes takes Margin a fifth less work.
- **A fresh look at every main screen** (light, dark): calm and clean. Two things wrong. A note pinned low hid behind the message box. And with the mouse on a note, the wheel did nothing; nor did the keys after a press on it, or a finger. All fixed, in chats and on websites. All tests, before the keys and the finger: 72 of 72.
- **Long follow-ups:** you saw only the last few words of what you typed. Now the field grows, up to five lines, without a jump. And code you paste keeps its lines on the way to the AI; it was squeezed into one. On websites, Undo now brings back what you were writing too, and the send button is easy to see on dark pages. The hint in an empty field ("Follow up...") can be read now. A script that clicks around at random found one more: in chats, a half-written follow-up blocked the next double-click. Fixed. That changes an early rule ("while you write, a double-click only closes the note"); no one's wish on record, and websites never had it. And another: going for the pin of a pinned note could hit its ✕. The pin stays put now. On a touch screen, one tap on the empty corner did it too; now that only shows the buttons. On a small laptop screen you typed a follow-up without seeing it: the field hid behind the chat's message box. It slides clear at the first key.
- **Very long websites:** Margin worked every 1.2 seconds while you just read. Now it rests. A double-click at the end of a page with 13,000 headings: 75 ms, was 1 second.
- **Triple-click to copy a paragraph:** fine.
- **Plain text files:** dragging over sentences no longer sends them as code. Before that, a full run caught that this fix made a page with a huge block of code slow (2.5 seconds to open the question box). Repaired: 0.4, as before. An earlier full run caught that the page for shared notes still had the old formula code; updated.
- **Delete and Undo while an answer is coming:** right every time, on websites and in all three chats (on our copies).
- **Small windows:** Margin's button no longer covers the arrow that sends. It makes way while you type.
- **Notes under a site's bars, always.** Scroll at the wrong moment, and they lay on top until you reloaded. Found because a test failed now and then. In v1.5.3.
- **Press into a note while its answer is coming:** its end ran out of the window, in chats and on websites. Now the note grows upwards. Found by clicking and typing at random. In v1.5.3.
- **Half-typed follow-ups** survive a reload, or a tab that went to sleep. In v1.5.3.
- **Margin's own button lay on *Keep*** and the field, in PDFs in a small window. Now it waits beside the note. In v1.5.3.
- **Buttons that ran away:** an answer came in just as you went for a note's button, and you pressed something else. Now they hold still. In v1.5.3.

## After v1.5.3

- **Tests on the release:** ours 72 of 72. GitHub's had reds; it went out before they ended, on the Product Owner's word.
- **One led to a real bug:** a follow-up could vanish with two computers. In v1.5.4.
- **The others were the tests' own fault.** Fixed.
- **The welcome page** missed a very quick first double-click. In v1.5.4.
- **Nothing jumps when the answer comes in,** on a busy computer too. Fixed, not released yet.
- **A half-typed first question survives a reload** a tab that went to sleep, or an update of Margin. Not released yet.
- **GitHub stopped running our tests** on Dec 28: billing, says GitHub. Full runs happen here until that's sorted.
- **Undo waits for your mouse** on websites and in PDFs too. Not released yet.
- **Websites, small window:** a note beside a fact box leaves its paragraph free. Not released yet.
- **Dark mode:** a page turns dark, the notes turn with it, at once. Not released yet.
- **Big notes:** just start typing, and the cursor comes back when you close it. Not released yet.
- **Type on, always:** a button in a note no longer takes the cursor away. Not released yet.
- **Quick questions in the box:** what you'd begun to type stays, and so does the cursor. Not released yet.
- **Close the question box (Esc or ✕):** your words come back when you double-click that line again. Not released yet.
- **Small window on a website:** the note you're in stays on the screen. Printing, big text and snapping to half were fine already. Not released yet.
- **Formulas:** about 110 awkward ones tried, a handful looked wrong, now right: rows that lost a backslash, `&lt;`, `\pmatrix`, plain x^2 and H_2O. Not released yet.
- **Formulas, second look:** plain ones also in titles and quotes, and chemistry (CO_2, Ca^2+). Not released yet.
- **Formulas, third look:** a plain one no longer shows half (`10^-`) while the answer arrives, and very long nonsense text can't slow a page down. Not released yet.
- **Stray signs:** 52 kinds of answer text tried; keys, underlined, marked, tips and footnotes showed their signs, now drawn. Not released yet.
- **Your own questions:** a formula in one is drawn now, in the title as well. Not released yet.
- **Websites that get edited:** a note keeps its line when a word in it changes. Not released yet.
- **Checked, all fine:** copying, 200 % zoom, 24 shapes of text on websites, ten languages. Looking for a changed line no longer slows a huge page (0.27 s, never released; now as before). Not released yet.
- **Chats:** a footnote's little number no longer ends up in your line ("down1"). 26 shapes of text in an answer checked. Not released yet.
- **Websites:** double-click a line again and your half-typed question is back. Found by a script that uses Margin at random (16 short runs in a Claude and a Gemini chat, on a website and in the PDF viewer: no errors, no notes lost, no question without an answer). Not released yet.
- **Websites:** several half-typed questions all survive a reload, not just the last. ChatGPT chats used at random too: nothing broken. Not released yet.
- **PDFs:** answers you didn't *Keep* went on every reload, also when the browser had put the tab to sleep. Now only when you close the PDF, as Margin says. Checked with a tab the browser really put to sleep: the first try wrote too late for that. Not released yet.
- **Tabs put to sleep, for real:** chats and websites checked too. Your answers, what you were typing and an answer on its way are all there. Nothing to fix; new check in `e2e-next-question`.
- **The browser restarts and brings your tabs back:** answers and half-typed words are there, in chats, on websites and in PDFs. After a crash too, in the chat; in the other two runs the test browser didn't bring the tab back. Tried by hand, nothing to fix.
- **New, asked for by the Product Owner: double-click a line inside a note.** It sits above that note's field; Enter explains it; the answer comes in the same note, under that line. Chats, websites, PDFs. One shared file (`src/within.js`). Checks in `e2e-next-question`, `e2e-pdf-notes` and `unit-pure`. Not released yet.
- **Both halves of v1.5.5 are one now:** "never the wrong answer" (the other session, [pull request 77](https://github.com/fakitson/margin/pull/77)) is in this branch too. Tested together: 73 suites, 4,571 checks, all pass. No release yet: GitHub runs no jobs until billing is sorted.
- **Tidy under random use:** eleven random-use runs with the new double-click (chats and websites). No tint left behind, no question without its line, no note lost.
- **Websites: a follow-up in a short note no longer makes the answer hop** (30 px up, then back). Measured frame by frame: the line you double-click in a note doesn't move a pixel either.
- **The welcome page teaches the new double-click.** After your first answer it says: "Still stuck? Double-click a line in the answer too." And it works there, in the practice note.
- **The new double-click when things go wrong:** the answer breaks off, you reload half-way, delete and undo, fold: the line is always still with its question. Fixed: a triple-click selects the whole paragraph to copy (also with formulas), and Esc takes the line away wherever the cursor is.
- **Dark notes on every dark page.** Newer sites write their colours in a new way; Margin gave them white notes. Fixed. Also looked at, all fine: the new double-click in Arabic, in tables, code and lists, in dark, and several in a row on ChatGPT and Gemini.
- **Habits of modern websites, one by one** (zoomed, own scrolling, translated, right to left…): the box opens beside the line on 25 of 30. One gap, fixed: sites that block copying with a script. Left on purpose: a site that uses the double-click itself keeps it. Two weren't really tested (the line was out of sight), nor was a site that grabs the cursor back.
- **Pop-up windows that keep the cursor inside:** you couldn't type in Margin's box there. Now it stands in the window, as it already did in the browser's own kind. The note is right beside the window, also a tiny one. Tried on copies of how four common toolkits do it, not on real sites. Left: a page where one field grabs the cursor back all the time, without a window. Rare.
- **Sites with keyboard shortcuts:** six ways of listening tried. In five, letters or your Enter went missing. All fixed, as long as the site doesn't listen at the very top before Margin loads.
- **What a site does after you've asked:** nine things tried (page swapped, rewritten, redrawn every moment, own scrolling…). The note stayed beside its line in all nine. In two the tint went; fixed.
- **Sites that block copying, again:** you couldn't copy from Margin's own note on the stricter ones, nor paste into its box. Fixed.
- **Using a note on stubborn sites:** scroll, Simpler, pin, big, type, on six kinds of site. Four were fine. Fixed: sites that swallow every click, and sites that scroll by their own code.
- **PDF viewer, as the Product Owner asked:** the page in the middle at every window size, drag to move, full screen with a bar that hides. Touchpad zoom already worked in the tests (made-up fingers), and still does. Not tried on a real touchpad.
- **PDFs zoomed in:** a note lay over the text. Now the page makes room, and goes back after.
- **PDFs: no *Keep* any more.** Every note is saved, ✕ takes one off (the Product Owner's wish). A half-typed follow-up still survives a sleeping tab.
- **A pinned note's arrow** fades while you scroll. It trailed up to 340 px behind on a busy page, filmed frame by frame.
- **Notes to chat** (the Product Owner's yes): what you asked in Margin goes along with your next message in the main chat, where you see it (`src/tell.js`). Checked offline with the real editors of Claude, ChatGPT and Gemini; not on the real sites.
- **The whole slide:** a double-click on an empty spot did that already. Now the first-time line says so.
- **PDFs know your course** (the Product Owner's wish): asked inside the Claude or ChatGPT project you have open. Checked offline; not on the real sites.
- **PDFs have their file's name** (the Product Owner's bug: week 3 was called week 1). Notes from before get it too.
- **Tests: the "tab put to sleep" checks crashed Chrome 153 on GitHub.** The cause: `--disable-field-trial-config`, a switch only test browsers get. They run without it now.
- **v1.5.5 is out** (Dec 29, [#78](https://github.com/fakitson/Margin/pull/78)). Margin is public, so anyone can download it. The website went off while Margin was private: GitHub Pages has to be switched on again.
- **PDFs: close a note, scroll right away, and you stay there.** The other session saw a test fail once; it was a real bug, in v1.5.5 too.
