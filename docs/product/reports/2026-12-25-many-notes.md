# Many notes, still quick (Dec 25)

A chat with 150 notes stuttered. Measured on stand-ins of Claude and ChatGPT:

| 150 notes | v1.5.1 | v1.5.2 |
| --- | --- | --- |
| Scrolling | about 10 frames a second | 60 |
| Typing 19 letters | about 1 s | 0.1 s |
| Double-click to question box | 0.13 to 0.27 s | under 0.05 s |

- **Why:** every formula had its own fade effect, and the cursor stayed behind in the closed question box. The browser went through all of it, every frame.
- **Now:** only what doesn't fit fades. The cursor is put away.
- **Checked by another agent:** it found five faults in the first version, all fixed, each with a check. The worst: Margin could move your cursor in the chat's own box.
- **Also fine with 150 notes:** the main answer arriving, writing in the chat's box. Websites were already quick.

**Left:** narrowing the window with very many notes still hitches for a moment. Not tried on the real sites ([#35](https://github.com/fakitson/margin/issues/35)).
