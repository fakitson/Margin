# Contributing to Margin

Thanks for helping! Margin stays small on purpose: double-click a line, get a short answer beside it, using the user's own login. That's the version everyone gets; anything more is optional (most of it sits behind *Study mode*). Ideas that keep it that simple are the most welcome.

## Run it

1. Clone the repo and load the folder as an unpacked extension (`chrome://extensions` → Developer mode → Load unpacked).
2. Edit, then click ↻ on Margin. Chats and pages that are open get the new code by themselves.

## Where things are

| File | What it does |
| --- | --- |
| `src/content.js` | Everything on the page: finding answer lines, hover, double-click, notes, layout |
| `src/claude-api.js` | The only code that calls claude.ai's private web API |
| `src/helper.js` | The "helper tab" that asks ChatGPT and Gemini (always) or Claude (fallback) by typing like a person |
| `src/background.js` | Opens/reuses helper tabs, update check, Ask Margin on websites (permission, right-click menu, routing questions) |
| `src/page.js` | Margin on any other website: the line you double-click, notes beside the text, saved per page |
| `src/place.js` | Which page of a website a note belongs to, where pages differ only in the end of their address (`?v=…`) |
| `src/notes-bar.js` | The notes list in a chat, and what's behind its ⋯ |
| `src/study.js` | Study mode (one switch, off by default) and where you got stuck |
| `src/claude-proxy.js` | Runs in a claude.ai tab and answers website questions through `claude-api.js` |
| `src/popup.*`, `src/welcome.js` | Settings (Margin's toolbar button), and the first page, where you try a double-click for real |
| `src/sessions.js`, `src/notebook.*` | Study sessions (start, notes join, end) and your notes page: every note in folders by subject, search, and each session's notes from every chat |
| `src/folders.js` | Folders: which folder each note is in (its subject, with your renames and moves laid over), and each session's folder |
| `src/session-notes.js` | Session notes: the request for a session's one-page notes, which AI writes them, tidying the answer (asked by `background.js`, shown by `notebook.js`) |
| `src/findings.js`, `src/share.*` | *Share my findings*: a chat's, a session's or a folder's notes as a short summary for others (the key part of each answer, `keyAnswer`), copied as plain and rich text, saved as Markdown or printed; opened by `background.js` (`open-share`) |
| `src/sort.js` | *Sort my notes into …*: the names you type, the request (a line per chat and topic), reading the answer, and what Keep writes to `folders` (asked by `background.js`, previewed by `notebook.js`) |
| `src/md.js` | How every answer is drawn (Markdown and maths, links, the look): notes in chats and on websites, the study sheet, the notes page and the share page (`tex`: formulas as written, for pasting into a document). Try a change with `node test/unit-render.mjs` |
| `src/ui-css.js` | Styles (inside a shadow root) |

When claude.ai, ChatGPT or Gemini change their pages, the fix is almost always in the selectors at the top of `src/content.js` (`site`) or `src/helper.js` (`SITE`).

## Tests

```bash
npm install --no-save playwright && npx playwright install chromium
node test/e2e.mjs                 # Claude, with a stand-in claude.ai
node test/e2e.mjs --markup=unknown  # same, as if Claude renamed all its classes
node test/e2e-chatgpt.mjs         # ChatGPT, with a stand-in chatgpt.com
node test/e2e-gemini.mjs          # Gemini, with a stand-in gemini.google.com
node test/e2e-chatgpt.mjs --markup=unknown  # ChatGPT/Gemini as if they renamed everything Margin knows
node test/e2e-helper.mjs          # ChatGPT/Gemini helper tab: speed, answer text, recovery
node test/e2e-claude-fallback.mjs # Claude's API "breaks": answers must still arrive
node test/e2e-projects.mjs        # side chats go into the same Claude/ChatGPT project
node test/e2e-markup.mjs          # ChatGPT and Gemini with all their markup renamed (--markup=known for the real names)
node test/e2e-perf.mjs            # a 200-message chat: hover and streaming stay cheap
node test/e2e-web.mjs             # Margin on a stand-in news site, and Settings
node test/e2e-web-lines.mjs       # double-click a line on a stand-in Wikipedia: the right line, notes beside it, smooth, on a site that never loads a new page too
node test/e2e-open-tabs.mjs       # pages that are open when Margin is installed, updated or turned off; answers that a reload cut short
node test/e2e-no-address.mjs      # chats without an address of their own (temporary, no login, just begun) and shared chats
node test/e2e-two-tabs.mjs        # the same chat open in two tabs: every note in both, nothing undone
node test/e2e-smooth.mjs          # nothing jumps from the double-click to the end of the answer: chat, narrow chat, website
node test/e2e-bar.mjs             # the notes list: what shows, what's behind ⋯, small windows, the keyboard
node test/e2e-vault.mjs           # what goes to sync, and the backup folder
node test/e2e-two-computers.mjs   # the same chat on two computers: what you do on each is on both after a sync (two real browsers)
node test/unit-sync.mjs           # the same, as 1200 random days on two or three computers (another number: node test/unit-sync.mjs 5000)
node test/e2e-languages.mjs       # typing in Japanese or Chinese, text that reads from right to left, titles without spaces
node test/e2e-code-lines.mjs     # code in an answer: one line of it lights up, is asked about and keeps its note, in every markup
node test/e2e-open-notes.mjs     # reading your notes: Unfold all notes opens every one, also in a chat shorter than its notes, and the one you press is whole
node test/e2e-big.mjs            # making a note bigger, in chats and on websites: it opens in the middle, goes back into its place, and nothing behind it moves
node test/e2e-waiting.mjs         # while a note waits: the three dots, and words only for what's really being done
node test/e2e-sessions.mjs        # study sessions: notes from several chats together, See all, Show in chat, End, closing by itself
node test/e2e-folders.mjs         # your notes page: folders by subject from every AI, All notes, search, Move to…, Rename, a session's folder
xvfb-run -a node test/e2e-tabgroup.mjs  # a real window: the Margin tab group stays folded, closes with your last tab, and is tidied after a restart
npm run test:fast                 # syntax + manifest + unit tests + two quick browser suites (~1 min)
npm test                          # everything, one after another
```

They run automatically on every pull request, each suite in its own job. No accounts are needed: everything runs against local stand-in pages.

## The website

`docs/index.html`, with everything it shows beside it in `docs/`. GitHub Pages publishes it at https://fakitson.github.io/Margin/ from `main`, folder `/docs` (*Settings → Pages → Build and deployment*: *Deploy from a branch*, `main`, `/docs`; not `/ (root)`, which would show the README). Every push to `main` updates it after a few minutes (ten at most, says GitHub). Mind the capital M: with a small one the address is a 404.

## Releasing

Bump `version` in `manifest.json` on `main`. GitHub Actions builds `margin.zip` and `margin-firefox.zip` (`scripts/build.mjs`; the Firefox manifest comes from `scripts/firefox.mjs`, which lists every script the background imports) and publishes the release.
