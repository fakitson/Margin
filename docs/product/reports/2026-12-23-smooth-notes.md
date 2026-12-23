# Smooth, quick and easy to read, from the first click to the end of the answer (Dec 23)

After v1.3.0 the Product Owner asked to keep improving. The basics come first, so this looked at the one thing everyone does: double-click a line, ask, read the answer. Every painted frame of it was measured, in a chat, in a small window, on a website and on the first page after installing.

## Part 1: smooth and quick

What was rough in v1.3.0, and is fixed:

| You | v1.3.0 | Now |
| --- | --- | --- |
| type your first letter | the question box shrinks by 40 px at once | nothing moves; the quick questions fade back |
| press Enter | the note covers the one below it for a moment | the box becomes the note, same place and size |
| read while the answer comes in | each line pushes the rest down by 21 to 42 px at once; a scrollbar comes and goes, and words hop to the next line | the note grows smoothly, at most 11 px a frame in a chat; no scrollbar; words stay put |
| close a note | its text is gone at once, and an empty box shrinks | the note closes over its text |
| double-click in a small window | the text jumps by 134 px | it slides aside |
| double-click another line, an empty box still open (small window) | nothing happens | that line's box opens |
| double-click another line after a follow-up you typed (chats) | nothing happens | that line's box opens |
| press Enter on your first question on a website | the AI's page only starts to load then: 2.1 s until the question goes out (with a request taking 0.3 s, the page 1.2 s) | it loads while you type: 0.06 s |
| read on ChatGPT or Gemini, your mouse over an answer | Margin's tab and its tab group can show up | nothing opens until you ask |
| try Margin on the first page | a field without an outline, no sign that it's working, a blink, and the page jumps | the same look and movement as in a chat |

How it was checked: a new suite `test/e2e-smooth.mjs`: it notes where everything is after each painted frame and fails on any jump, overlap, scrollbar or lost double-click. On the released v1.3.0, more than half of its checks fail (37 of 60). Two new checks for the first page are in `e2e.mjs`, and one each for getting ready while you type in `e2e-web-lines.mjs` and `e2e-web.mjs`, and two for the tab that opened by itself in `e2e-helper.mjs`; they fail on v1.3.0 too.

## Part 2: every answer reads well

A note is only as good as the answer you can read in it. Every kind of answer was photographed in a chat, on a website, in dark mode and on Margin's own pages.

| You | v1.3.0 | Now |
| --- | --- | --- |
| get a table or a quote on a website | raw text with bars and arrows | a table, a quote |
| get steps with points under them | the points aren't set in (chats), or are numbered along with the steps (websites) | steps, with their points under them |
| get a link | `[words](address)`; from ChatGPT and Gemini only the words | a link that opens in a new tab |
| select words or scroll a table while the answer still comes in | every new word lets go of it | it stays |
| see a table, formula or code wider than the note | it just ends | it fades at the edge: there's more, scroll |
| open your notes page, the study sheet or shared findings | tables raw, "$5 and $10" a formula | the same as in the note |
| hit your Claude limit | "Try again later" | "It resets at 3:00 PM" |
| ask without internet | "Claude is busy" after 4 seconds | "You're offline. Margin asks as soon as you're back.", and it does |
| aren't logged in (websites) | a sentence that breaks off | a link to claude.ai beside *Try again* |

Behind it: there were three ways of drawing an answer; now there is one, `src/md.js`. The next fix to how answers look is one fix.

How it was checked: 45 kinds of text in `unit-render`; the released v1.3.0 gets 34 of them wrong in chats and 38 on websites. An answer with everything in it is drawn at each of its 424 stages: no raw mark flashes by, nothing already there is drawn again. Links, limits, no login and no internet are played through in `e2e-reliability` (chats), `e2e-web` and `e2e-web-lines` (websites). ChatGPT's and Gemini's links in `e2e-math`.

Also: the test browsers can now see only the stand-in sites. The oldest suites still opened an empty connection to the real claude.ai (no page, no question). A check keeps it that way.

## Part 3: it's there, and it stays

Smooth is worth little when Margin isn't there, or a note gets lost. So this looked at the moments around asking: just installed, just updated, a page reloaded, a site that never loads a new page.

| You | v1.3.0 | Now |
| --- | --- | --- |
| install Margin with a chat open, and double-click a line in it | nothing happens until you reload the chat | it works |
| update Margin | "Margin was updated. Reload this tab (F5)" in every chat | nothing to do |
| reload or close a page while an answer is on its way | half an answer, or (websites) no question either | the answer is there when you're back |
| type a question on a site that took you there without loading a page (YouTube, Reddit, GitHub, X) | the box closes within 1.2 s | it stays |
| go on to the next page there, and come back | notes missing, or replaced by the next question | each page has its own notes |
| open another YouTube video, course page or forum thread | the first one's notes pile up at the top right; *Summarise* opens the first one's summary | each its own notes and summary |
| have the same page open in two tabs | the tab that saves last wipes out what you asked in the other | both have all of it |
| reload a website after a question that failed (not logged in, at your limit) | your question is gone | it's there, with *Try again* |
| delete a page's only note | back after 4 seconds, from your browser's sync | gone |
| start your browser with several chats open, and ask on a website | any of the AIs may answer | the one you use |

The ones about moving on to another page matter most: they're in the released version, on some of the most visited sites. They were found by reading the code again, and played through on stand-in pages before and after.

Margin asks again by itself only when leaving the page cut an answer short, and only once you're looking at that page. A question that failed in front of you waits for your *Try again*.

How it was checked: a new suite `test/e2e-open-tabs.mjs` installs Margin with chats and websites open, updates it, turns it off and on, and reloads and closes pages in the middle of an answer (41 checks). 25 new checks in `e2e-web-lines` and 3 in `e2e-vault` play through a site that never loads a page, videos and threads that share an address, two tabs, and the note that came back. `unit-pure` has a list of addresses, and which of them are the same page.

Margin's manifest now names the three chat sites as places it may put its files into by itself. Tried in a real browser: the question at install stays word for word the same, and an update asks nothing.

## Part 4: every chat, every time

Then the places in a chat where a double-click did nothing, or an answer took far too long.

| You | v1.3.0 | Now |
| --- | --- | --- |
| double-click a line in a temporary chat, on ChatGPT without logging in, or in a chat someone shared | nothing happens | it works like anywhere else |
| double-click in a chat that has only just begun | nothing, until the chat gets its address | the box opens, and the note stays with the chat |
| ask your first question in a Claude chat | up to four things are looked up first: 0.24 s before the question goes out (with a request taking 0.25 s), 0.8 s on a slower line | 0.04 s, and 0.3 s |
| press Enter right after the double-click, on ChatGPT or Gemini | now and then, no answer for 40 s | answered like any other (300 out of 300 tries) |
| look at Margin's tab while it loads for your question | the question is lost for 40 s | it's answered |
| press *Show in page* on your notes page (websites) | the page opens at its top | it goes to the line, with the note open |
| have the same chat open in two tabs | a new note can be wiped out, a deleted one can come back, and what you're typing goes when the other tab saves | both tabs have the same notes at once, and your question stays |

The 40 seconds came from two steps that both loaded Margin's own tab at the same moment, a few hundredths of a second apart. The browser refused one of them. Now every step waits for its turn.

A temporary chat isn't kept by the AI, so its notes aren't either. The notes list says so, and *Copy* behind its ⋯ keeps a copy.

How it was checked: two new suites. `e2e-no-address` (24 checks) has temporary, brand-new, login-free and shared chats; nearly all of it fails on v1.3.0. `e2e-two-tabs` (16 checks) has one chat in two tabs, with the focus going back and forth like in a real browser; most of it failed before. New checks in `e2e-helper`, `e2e-smooth` and `e2e-web-lines` cover the rest.

## Part 5: beside the line, in your language

Then every state was photographed again, light and dark, on a big screen, a laptop and in a small window, and looked at as if for the first time.

| You | v1.3.0 | Now |
| --- | --- | --- |
| ask in a chat on a laptop (stand-in chat, a window of 1372 to 1467 px) | the note goes under the line and pushes the text apart | it's beside the line, a bit slimmer |
| look from a line to its note | the note's title sits a little lower | they're level |
| ask about a line with a tall formula | its underline runs through the words of the next row | each row has its own mark |
| tap *Why?* in a chat in another language | Margin asks for the answer in English | in the language of the chat |
| open a chat that takes a while to load | a "?" on Margin's button | nothing, until there's something to say |
| open your notes page | "5 notes from 2 chats", one of them a website | "5 notes from a chat and a web page" |

The first row matters most: beside the line is what Margin is for. Websites already had the better rule; now there's one for both.

How it was checked: seven new checks in `e2e-smooth`; five of them fail on v1.3.0, the other two watch what the change could have broken. The main chat suite runs three times, and one of those now has the note under its line, the others beside it. The rest is in `e2e`, `e2e-no-address`, `e2e-code-project`, `e2e-web` and `e2e-folders`.

## Part 6: two computers, one set of notes

Notes follow your browser login to your other computers. The browser keeps one copy of each chat for all of them, and Margin took the newest copy as it was. Use the same chat on a laptop and a desktop, and one of them could undo the other.

| You | v1.3.0 | Now |
| --- | --- | --- |
| ask something on each computer before they've heard of each other | one of the notes can be gone | both are on both |
| ask a follow-up on the same note on each | one of them is gone | the note has both |
| give a note a colour on one, add a note on the other | the colour can be gone | both count |
| delete a note on one | it stays on the other, or comes back from there | it's gone on both; *Undo* brings it back on both |
| delete a page's only note | it stays on the other | gone on both, and the page's address is no longer in sync |
| ask on one, and look at the other before the answer is there | the note says it was interrupted | the note comes along with its answer |

What's put together is the note, not the file: all that was said on either computer counts, and of a title or a colour, what you changed last.

How it was checked: `unit-sync` lives through random days on two or three computers (ask, follow up, colour, delete, undo, switch off, sync late, clocks that differ) and then looks whether every computer has the same notes, with nothing lost and nothing deleted back. More than 40,000 such days passed; the test runs 1,200 each time. `e2e-two-computers` does it with two real browsers and a stand-in for the browser's sync, also with the chat open on both. On v1.3.0, 27 of its first 40 checks fail before it has to stop, because a note it wants to press isn't there.

A computer that still has v1.3.0 takes the newest copy whole, as before. So the update is needed on each of them.

## Part 7: every language

The Product Owner's own words were "any website". Most of them aren't in English, and neither are many chats. So this played through asking and reading in Arabic, Hebrew, Urdu, Hindi, Chinese and Japanese.

| You | v1.3.0 | Now |
| --- | --- | --- |
| type a Japanese or Chinese question in a chat, and press Enter to choose a word | half a question goes out | the word is chosen; the next Enter asks |
| press Esc to give a word up | the box closes, with what you'd typed | the box stays |
| read an Arabic or Hebrew answer | it starts at the wrong side, with full stops in front and table columns swapped | it reads from right to left, like a book; formulas, code and English names stay the right way round |
| ask on a page that reads from right to left | Margin's buttons say "?Is that true", formulas are turned around | they read as they should |
| double-click a sentence that ends in ؟ or ۔ or । | the whole paragraph is taken | that sentence |
| get a note with a Chinese, Japanese or Thai title | no title | the title |
| open a Chinese article | no *Summarise* | *Summarise*, as on any article |

Which way a part of a note reads is decided by its words, not by the page: one Arabic word in an English answer changes nothing, nor one English word in an Arabic one. An English answer comes out exactly as before.

How it was checked: a new suite `test/e2e-languages.mjs` (38 checks) in a chat, on four websites and on Margin's own pages; it measures where the letters are on the screen. 31 of them fail on v1.3.0. 14 new checks in `unit-render` draw Arabic, Hebrew and mixed answers. Everything was also looked at in pictures.

**On the way: two tab groups.** The full run of the tests for part 6 ended with one failed check, about how fast the browser closes a window while three other suites run beside it. Repeating that suite showed something real: after a restart there were sometimes two *Margin* groups in the tab bar. Two questions that go out at the same moment each made their own. Now there's one.

## Part 8: take an answer with you

You ask to understand something, and then you want to use it: in an essay, a message, a spreadsheet. So this copied every kind of answer out of a note, with the mouse, with the keyboard and with the button.

| You | v1.3.0 | Now |
| --- | --- | --- |
| copy a line with δ = PL³/3EI in it | "δ= 3EI PL 3", every piece on a line of its own | "δ = PL³/(3EI)" |
| paste it into a document | the note's font, size and colours come along; from a dark page, a dark box | your document's own look; bold, lists, tables and links kept |
| copy a table | formulas in pieces | rows and cells, for a spreadsheet or a document |
| press *Copy this note* | Markdown marks and TeX (`$\frac{PL^3}{3EI}$`) | readable text, formatted where you paste it |
| press it on a site without https | nothing | *Copied* |
| *select all* on a page, and copy | the page, then the notes, "Follow up…", "Simpler", "✎" | the page |
| *select all* in a note | the page and every note | that note's answers |
| print a chat | strips of notes across the text | the chat |

A formula is read piece by piece, so what belongs together stays together: a fraction gets brackets exactly where its bar made them unnecessary, √ and exponents too. What can't be typed at all (a crossed-out term, say) stays TeX.

How it was checked: 197 formulas from calculus, statistics, physics, chemistry, finance and logic, each with the text it should give (`test/formulas.mjs`); 8,465 cut-off or nonsensical ones, none of which may fail or take long; 11 kinds of copied text with their formatting in `unit-render`; and real copying with a real mouse in a chat and on a website, read back from the clipboard (`e2e-math`, `e2e-web-lines`, `e2e-canvas`). The real ones fail on v1.3.0.

## Part 9: a line of code is a line

Plenty of answers are code, and that's where you want to ask about one line. On websites that worked. In chats, a whole script counted as one line.

| You | v1.3.0 | Now |
| --- | --- | --- |
| point at a line of code | the whole block lights up | that line |
| double-click it | the question box opens at the top of the block; far down a long script, that's out of sight | beside the line you pressed |
| read the note | it quotes the first lines run together, on ChatGPT starting with "pythonCopy code" | it quotes your line, as code |
| look for your place later | the mark is on the whole block | on your line, also after a reload |
| ask about two lines of one block | both notes hang on the block; a click on it opens either | each has its own |
| select five lines | they arrive in one run | as lines, with their indentation |
| ask about `$box = $("#total")` | dollar signs can turn into a formula | code stays code |

The AI is told which line it is ("It's line 8 of this code"), with up to a dozen lines before and after it, and gets the code of the chat with its line breaks. Before, it had to guess both.

It stays quick: in a script of 300 lines, finding the line under the mouse takes about 1 ms.

**On the way: the highlight in very long chats.** In a stand-in chat of 200 long messages full of formulas, a new line took 84 ms to light up, because Margin asked the browser six times what's at a point of the page. Now it's about 30 ms, half of which is one such question.

How it was checked: a new suite `test/e2e-code-lines.mjs` (66 checks) in the markup of Claude, ChatGPT, Gemini and a code editor, in a small window, in a script of 160 lines and on a website, also with code that changes while you read it. On the code just before this change, 49 of its first 63 fail. New checks in `e2e-perf`, `unit-render`, `unit-pure` and `e2e-math`.

## Part 10: your notes, handled easily

Three things the Product Owner asked for while trying v1.3.0.

**Clear out notes in one go.** ⋯ → *Delete…*, tick the ones that can go, or *Select all*. A few go at once; all of a chat's notes ask first. *Undo* brings them back either way.

**Unfold all opens every note.** Near the top of a chat with six notes, two to four of them stayed closed, because the last note you were in kept its place and there was no room above it. Now they all open and share the space, and the one you press is whole.

**Make any note bigger.** The button is on every note, at the top right.

| You | v1.3.0 | Now |
| --- | --- | --- |
| point at a note that fits whole | no button to make it bigger; only long notes had one | the button, on every note, next to pin, hide and delete |
| point at a note on a website | no button | the same button |
| press it | the note opens in the middle of the screen | the same, and its place beside the line stays free, so nothing behind it moves |
| close it | it's back beside its line | the same, and you see it go back into its place |

How it was checked: a new suite `test/e2e-big.mjs` (38 checks) with short, long, folded, pinned and moved notes, an answer still arriving, a note deleted in another tab meanwhile, the keyboard, half a screen, less movement asked for, and a website; `e2e-web` for a note about a picture. The movement was looked at frame by frame: the first and last frame are the note as it stands beside its line.

GitHub's own tests, which have a wider font, found one thing more: near the end of a chat, the notes slipped by 11 px when you closed a big one. In Study mode it happened with any font. Margin kept room for one row of suggestions under the note you're on, and in a slim note they can take two. Now it keeps what each note really needs, so nothing moves: not when you press a note, not when it's big, not when it's back.

## Part 11: a nicer wait, a shorter menu

Two more things the Product Owner asked for, with the calm look of v1.3.0 as the measure.

**Three dots instead of a circle.** They swirl around each other in Claude's orange, each shaded like a little ball. Beside them a word or two say what's really going on, and a soft light passes over the words.

| It says | When |
| --- | --- |
| *On it* | your question is on its way |
| *Thinking* | the AI is thinking before it writes |
| *Searching the web* | the AI is looking something up |
| *Next in line* | your question waits until an earlier one is answered |
| *Trying again* | the AI was busy, and Margin asks once more |
| *Still on it* | nothing has come for 12 seconds |

Each stays for at least a second and a half, so nothing flickers. With ChatGPT and Gemini, Margin can't tell for sure when they think or search, so there it doesn't say so.

**Less behind ⋯.**

| | v1.3.0 | Now |
| --- | --- | --- |
| the simple version | five lines | four tiles in one row (*Fold · Hide · Copy · Delete…*), two lines |
| Study mode | eight lines or more | the same tiles, four lines or more |
| *Save notes from all chats* | in the menu (Study mode) | on the notes page, as *Save all as a file*, for everyone |
| ⋯ when every note is hidden | *Fold all notes* looked as if it worked | it's greyed out |

What waiting costs the page (Claude chat, 1440×1000, the browser's own count of its main thread):

| | v1.3.0 | Now |
| --- | --- | --- |
| one note waiting | 131 ms of every second | 12 ms |
| five notes waiting | 202 ms of every second | 18 ms |

The old circle made the page work out its layout again for every frame. The dots and the light only move and fade, which the browser does by itself.

How it was checked: `e2e-waiting` is new inside (15 checks: which word, when and for how long, nothing below moves, less movement asked for); `e2e-helper` asks four things at once and sees *Next in line* on the fourth; `e2e-web-lines` for a website; `e2e-bar` for the menu (its words, the keyboard, a small window, a chat without notes). Pictures were looked at in light and dark, in a chat, a folded note, a big note, the notes list, on a website and on the first page.

## Not tried

The real Claude, ChatGPT, Gemini and Wikipedia: everything here ran against stand-in copies. That temporary chats and ChatGPT without a login have no address of their own is what we know about those sites; it wasn't checked on them. The same goes for how wide their text and lists are, so from which window size on a note fits beside its line there. And whether each AI really answers a tapped question in the chat's language: Margin asks for it, the stand-ins can't show it. And Chrome's own sync between two real computers: the stand-in keeps one copy per chat and lets one of two win, which is how we understand it to work. The languages were tried with the browser's own controls for half-written words, not with a real Japanese or Chinese input method, and nobody who reads Arabic or Hebrew has looked at them yet. Margin's own buttons are in English only. What's on the clipboard was read back and checked, but not pasted into Word, Google Docs or Excel itself.

## Decision

Publish this as v1.3.1? **Yes** (Product Owner, Dec 23): released with [#66](https://github.com/fakitson/Margin/pull/66). Nothing new to learn in it: smoother, quicker and easier to read.
