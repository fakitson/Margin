# Contributing to Margin

Double-click a line, get a short answer beside it. Margin stays that small on purpose. Ideas that keep it that simple are the most welcome.

**Write short and punchy,** everywhere: in Margin, on the website, in these pages, in version texts. Say the big thing, skip the rest.

## Run it

1. Clone the repo. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the folder.
2. Change something, click ↻ on Margin. Open chats and pages get the new code by themselves.

## Where things are

| In `src/` | What it does |
| --- | --- |
| `content.js`, `ui-css.js` | Notes in chats: the double-click, asking, saving, the layout |
| `site.js` | What each site's page looks like: its answers, your messages, the chat box |
| `anchors.js` | Which line a note belongs to, and finding it again |
| `stored.js` | A chat's notes: as stored, as shown |
| `lines.js` | What a line of an answer is, and what it says |
| `marks.js` | The tint on a noted line, and the line to its note |
| `quiz.js`, `cards.js` | *Test me*: the questions and how they're read. Flashcards |
| `tell.js` | What you asked goes along with your next message in the main chat |
| `note.js`, `words.js` | What chats and websites share: how a note behaves, what an AI is told |
| `within.js` | Double-click a line inside a note: asked about in that same note |
| `models.js` | The Claude models you can pick: a new version goes here |
| `chat.js`, `context.js` | What the AI gets of a chat: reads it, and picks what matters from a long one |
| `page.js`, `place.js`, `mathml.js` | Notes on any other website (`mathml.js` reads its formulas) |
| `pdf.*`, `pdf-button.js` | Margin's PDF viewer (PDF.js draws, `page.js` runs on top), and the button that opens it |
| `figures.js` | Finds the pictures, graphs and tables on a PDF's page |
| `pdf-text.js` | What the AI gets to read of a PDF: page titles, the whole text, or what matters of a book |
| `md.js` | How every answer looks: text, tables, code, formulas |
| `layer.js` | What of the site lies over its text (header, menu, dialog): notes go under it |
| `notes-bar.js` | The notes list and its ⋯ (chats, PDFs) |
| `claude-api.js`, `claude-proxy.js` | Asks Claude, through claude.ai's own web API |
| `side-chats.js` | Which of Margin's chats on Claude a question goes to |
| `trouble.js` | When no answer came: why, and what the note says |
| `helper.js` | Asks ChatGPT and Gemini, by typing in a background tab |
| `chatgpt-api.js` | Reads a long chat from ChatGPT itself |
| `background.js` | Opens those tabs; right-click menu; update check |
| `popup.*`, `welcome.js` | Settings, and the first page |
| `notebook.*`, `folders.js`, `sessions.js`, `session-notes.js`, `sort.js` | The page with all your notes |
| `study.js`, `sheet.*`, `usage.js` | Study mode, the study sheet, the streak |
| `findings.js`, `share.*` | *Share my findings* |
| `share-link.js` | the same as a link; `docs/share.html` opens it (its copies: `node scripts/site.mjs`) |
| `vault.js` | Sync, and the backup folder |

How it fits together: [ARCHITECTURE.md](docs/ARCHITECTURE.md).

**A site changed its page?** The fix is almost always in the selectors in `site.js` or `helper.js` (`SITE`).

## Tests

```bash
npm install --no-save playwright && npx playwright install chromium
npm run test:fast   # a minute or two
npm test            # everything
```

- No accounts needed: the tests use stand-in pages.
- One file per topic. Its first lines say what it checks. Run one with `node test/e2e-gemini.mjs`.
- `--markup=unknown` (`e2e`, `e2e-chatgpt`, `e2e-gemini`): as if the site had renamed everything.
- `e2e-tabgroup` and `e2e-background` need a real window: `xvfb-run -a node test/e2e-tabgroup.mjs`.
- Every fix gets a check that fails without it. Every pull request runs them all.

## The website

`docs/index.html`, published from `main`, folder `/docs`, at [fakitson.github.io/Margin](https://fakitson.github.io/Margin/). Capital M, or it's a 404.

## Releasing

1. `CHANGELOG.md`: the big things under "## Next release".
2. `manifest.json`: a new `version`.
3. Merge into `main`. GitHub builds the zips and publishes them.
