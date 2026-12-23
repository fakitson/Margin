# Smooth and quick, from the first click to the end of the answer (Dec 23)

After v1.3.0 the Product Owner asked to keep improving. The basics come first, so this looked at the one thing everyone does: double-click a line, ask, read the answer. Every painted frame of it was measured, in a chat, in a small window, on a website and on the first page after installing.

## What was rough in v1.3.0, and is fixed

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

## How it was checked

New suite `test/e2e-smooth.mjs`: it notes where everything is after each painted frame and fails on any jump, overlap, scrollbar or lost double-click. On the released v1.3.0, more than half of its 51 checks fail. Two new checks for the first page are in `e2e.mjs`, and one each for getting ready while you type in `e2e-web-lines.mjs` and `e2e-web.mjs`, and two for the tab that opened by itself in `e2e-helper.mjs`; they fail on v1.3.0 too.

## Not tried

The real Claude, ChatGPT, Gemini and Wikipedia: everything here ran against stand-in copies.

## Decision needed

Publish this as v1.3.1? Nothing new to learn in it, only smoother and quicker.
