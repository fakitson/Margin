# Split `content.js` (Dec 24)

`content.js` had over 6,500 lines, and `page.js` did part of it again. Now: clear parts, and one place for what both need. Same behaviour, small steps, tests after each.

## Done

| File | What it does |
| --- | --- |
| `chat.js`, `context.js` | What the AI gets of a chat |
| `site.js` | What each site's page looks like |
| `lines.js` | What a line of an answer is |
| `marks.js` | The tint on a line, and the line to its note |
| `quiz.js`, `cards.js` | *Test me*, flashcards |
| `anchors.js` | Which line a note belongs to |
| `stored.js` | Notes as they're stored |
| `side-chats.js`, `trouble.js` | Asking Claude; what went wrong |
| `note.js`, `words.js` | What chats and websites share |

`content.js`: 6,728 lines → under 5,000. Written twice: about 150 lines are left.

## Stays in `content.js`

The question box, the notes and their layout. They change together, so apart they'd be harder to follow.

## How a part looks

`window.MarginX = { create(what it needs) { … return { what it gives } } }`, listed in `manifest.json` before `content.js`. For websites also in `background.js`.
