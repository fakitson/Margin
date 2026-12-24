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
| `note.js`, `words.js` | What chats and websites share |

## Next

1. Claude's side chats → `side-chats.js`.
2. Finding a note's line again → `anchors.js`.
3. Reading and saving notes → `store.js`.

## Stays in `content.js`

The question box, the notes and their layout. They change together, so apart they'd be harder to follow.

## How a part looks

`window.MarginX = { create(what it needs) { … return { what it gives } } }`, listed in `manifest.json` before `content.js`. For websites also in `background.js`.
