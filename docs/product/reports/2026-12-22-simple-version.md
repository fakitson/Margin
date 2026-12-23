# 2026-12-22: the simple version, any website like a chat, and room to breathe

From what the Product Owner said today: "margin has to be as easy to use as possible", "you double press a line and you literally get the margin node. That's it", "it all feels a bit cramped", "it has to be more intuitive", and double-click a line on any website, as smooth as in a chat. [PR #62](https://github.com/fakitson/Margin/pull/62), released as **v1.3.0** on Dec 23 on the Product Owner's word.

## What you get when you download Margin

- Double-click a line, press Enter, and a sentence or two appears beside it.
- Under the note: *Simpler*, *More detail*, and a field to keep asking. Copy and the link to the chat show when you point at it.
- The notes list: your notes, and **⋯** with five things (*Copy all notes*, *Fold all notes*, *Hide all notes*, *Notes from all chats*, *Settings*).
- Settings: answer length, *Use Margin on any website*, *Study mode*. The rest under *More settings*.

## What Study mode adds (one switch, off by default)

Colours from red to green, *Test me* and *Revise*, flashcards, key ideas and topics, study sheets, *Share a summary*, study sessions and their notes, the 🔥 streak with its card, and the length and model line under each note. Whoever already used colours, Revise, flashcards, Test me or sessions has it on after the update. Nothing is deleted either way.

**Worth knowing:** the streak was a must-have (Dec 6). In the simple version it isn't shown; it still counts, and it's there the moment Study mode goes on.

## What changed

| Asked for | What changed | Check |
| --- | --- | --- |
| The simple version by default, brief notes | `src/study.js` decides what's on, for the chats, the notes list, Settings, the notes page and the icon. Brief is the default length. *More detail*, or asking for more in your own words, gives a longer answer at any length (it used to be held to "one or two sentences"). | `e2e` ("as you download it"), `e2e-bar`, `e2e-web`, `e2e-folders`, `unit-pure` |
| Settings that explain themselves | One 600 px screen instead of 2,300 px of scrolling. The first page is a text to double-click, with a real question box and note; nothing is sent. | `e2e` (first page), `e2e-web` (Settings) |
| Double-click a line on any website, as smooth as in a chat | A new `lineAt` in `src/page.js` finds the line (paragraph, sentence, table row, line of code; formulas as TeX). Notes live in one layer that scrolls with the page, beside the text where there's room, with a fine line to it. One is open at a time where there isn't room for two. | New suite `e2e-web-lines` (stand-in Wikipedia), `e2e-web`, `unit-pure` (splitting sentences) |
| Roomier, more intuitive | The notes list went from 17 buttons above the first note to 2 (5 in Study mode). Plain names, search from 8 notes, no label for a topic with one note, formulas readable in titles. More space in notes and the question box. | `e2e-bar` rewritten |
| Nothing you have to do twice (Dec 23) | Two flaws found while looking closely at pictures of notes side by side. The first click on a button of a note you're not on could be lost, because the notes moved while you were still pressing; now nothing moves until you let go. And in a chat, the notes on its first lines could end up above the window, where you can't scroll; now the ones there's no room for show their title, like a small stack of cards, one click opens them, and the note you're on is always beside its line. | `e2e-parity` (all three chats), `e2e-web-lines` |
| Keep improving the basics (Dec 23) | Three more flaws, all in the most ordinary use. A longer answer about a chat's last line was cut off, with no way to scroll to the rest (318 px of it on Claude); now a note near the end starts high enough to be read whole, beside its line. In a small window the question box for a line near the bottom was half hidden; now the chat glides along just enough to show it and the answer. And the note you press no longer jumps (by up to 78 px) when suggestions open and close around it. | `e2e-parity` (all three chats), `e2e-web-lines`; every new check fails on the version before |
| Market the most important thing | "Less prompting. More focus." on top of the README, the website, the link picture and the demo's cards ("I like the original slogan"). Then, there and in the name and description stores show: the problem (endless scrolling), the solution (a quick answer beside the line), then one short "More, if you want it". The demo is new too: first a question asked in the chat and the scrolling back, then the same line with Margin. The picture in link previews comes from the same recording. | `check` (length limits); looked at on a wide screen and a phone |

**Checks:** all 34 suites pass (2,338 checks, Dec 23). The new website suite was also run on the code from before: it stops at its first double-click, because no question box opens there. Running all of them once more before the release was worth it: the fixes of Dec 23 had made a chat with 60 notes stutter while scrolling (15 frames a second) and let two notes overlap there. Both were found and fixed the same day, so nobody got them, and three new checks in `e2e-canvas` watch that chat now.

## Left out on purpose

- **A highlight that follows the mouse on websites.** In chats you see which line you're on; on websites that would interrupt your browsing (decided Dec 5).
- **Margin offering to switch itself off on a site.** The ✕ on *Ask Margin* and *On this site* in Settings do it.
- **PDFs.** Built separately, to look at; not in this branch.

## Not tried on the real sites

There's no account here, so everything ran against stand-in copies: several lines at once in Gemini, incognito side chats on claude.ai, ChatGPT sending, and Wikipedia itself. The five-minute version of the [checklist](../plans/real-site-checklist.md) (part 0) covers these.

## Decisions needed

1. **Released** as v1.3.0 before a try on the real sites, on the Product Owner's word (Dec 23). Part 0 of the checklist is still the quickest way to find what only the real sites show ([#35](https://github.com/fakitson/margin/issues/35)).
2. [#55](https://github.com/fakitson/margin/issues/55): *Share my findings* as a link.
3. The PDF viewer (not in this release): does it go any further?
