# Architecture

Margin is a Chrome MV3 extension (Edge, Brave, Arc too; Firefox experimental). No server, no API key: it uses the user's own login on each AI site. The file-by-file map is in [CONTRIBUTING.md](../CONTRIBUTING.md#where-things-are); this page covers how the parts fit together.

## The parts

| Part | Runs in | Job |
| --- | --- | --- |
| `src/md.js` | Everywhere an answer is shown | Draws every answer, the same in chats, on websites and on Margin's own pages: Markdown and KaTeX to HTML (`md`), its look (`css`), and adding only what's new while it arrives (`show`). Also what you copy out of a note (`copying`, `copyNote`), with formulas as you'd type them (`plain`, `inWords`). The only place that knows Markdown, and how a formula reads. A line of code a note is about is kept as code (`asCode`; `codeIn` gives it back as it was). Two more things that look the same everywhere: a note made bigger (`bigNote`: the note itself flies to the middle, an empty one keeps its place), and what shows while you wait (`swirl`: the three dots; `waits`: a word or two, only for what's really being done). |
| `src/content.js` (+ `study.js`, `notes-bar.js`, `ui-css.js`, `claude-api.js`) | claude.ai, chatgpt.com, gemini.google.com tabs | Finds answer lines, double-click / selection, notes beside lines, Test me, Revise, the notes list. Builds each note's prompt from the chat. A code block is one element with many lines: `codeOf` reads them (and what the site puts around them) once, until something in the block changes; `rowAt` says which one the mouse is on. A note about part of an element keeps which part (`note.part`). |
| `src/page.js` | Any other website, only if allowed (or one page after right-click) | Double-click a line (`lineAt`: a short paragraph, a sentence, a table row, a line of code) or a picture, or highlight text, and ask; Summarise; website notes. The notes live in one layer at the page's top left, so they scroll with it natively; `layout` puts each beside its line, and a fine line joins them. |
| `src/background.js` | Service worker | Right-click menu, routes website questions, opens and reuses helper tabs, downloads pictures, update check. |
| `src/helper.js` | A background tab of ChatGPT, Gemini or claude.ai | Types the question (and pastes a picture) like a person, reads the answer as it streams. |
| `src/claude-proxy.js` | A claude.ai tab | Answers website questions through claude.ai's web API (`claude-api.js`). |
| `src/popup.*`, `src/welcome.js`, `src/sheet.*`, `src/notebook.*` | Extension pages | Settings; the first page, where you try a double-click for real (`popup.html#welcome`, nothing is sent); the printable study sheet (a chat's, or a session's or a folder's from every chat); your notes page (every note from every chat in folders by subject, search, and study sessions with their notes). |
| `src/vault.js` | Service worker | Sync across computers (browser sync) and the optional backup folder, whose subject files follow your folders (`folders.js`). |
| `src/usage.js` | Chats, popup, service worker | The usage counter on this device only (days, questions, screens of scrolling saved, words quoted): the 🔥 streak and the share card. Only `background.js` writes it. |
| `src/sessions.js` | Chats, popup, notes page, service worker | Study sessions: which one is on, and which notes (`{ key, id }`) each one lists. A new note joins the one that's on; it closes 2 hours after its last note (the `session-close` alarm). Only `background.js` writes it, one change at a time. |
| `src/folders.js` | Notes page, service worker | Folders: a note's folder is its subject (one without a subject takes its chat's most common one). Your renames and the notes you moved are kept apart in `folders` and laid over the notes, which are never rewritten for it; also each session's folder (the one you picked, else the one its name points to, else the one most of its notes are in). Only `background.js` writes `folders`, and only for Margin's own pages. |
| `src/session-notes.js` | Notes page, service worker | Session notes (step 10 part 2): the request that turns a session's notes into one page (key ideas, a part per topic, **Stuck:** parts, *Check yourself*), which AI writes it (the one used most in the session), and tidying the answer. `background.js` asks (`session-notes` message), reads the answer itself (`askForMe`: `relay` hands a progress message with its id to it instead of a tab), saves it as the session's `summary`, and sends the text so far to the notes page (`session-notes-text`). |
| `src/findings.js`, `src/share.*` | Share page (extension page) | *Share my findings* (step 11): a chat's notes, or a session's or a folder's, as a short summary for others, made from what's saved (no AI): for each note the line, the question and the key part of the answer (`keyAnswer`); out as plain text, rich text, Markdown or print. Opened by `background.js` (`open-share` message) from the notes list (*Share*) or the notes page (*Share findings*); the address names what's shared (`#<chat key>`, `#session=<id>`, `#folder=<name>`). Nothing is stored. |
| `src/sort.js` | Notes page, service worker | *Sort my notes into …* (step 10 part 4): the names you type, the notes as lines for the AI (one per chat, folder and topic, in requests of up to 20,000 characters), reading its answer, and what *Keep* writes: whole folders renamed, other notes moved one by one (`folders`). `background.js` asks (`sort-notes` message, `askForMe`) and writes what you keep (`folders-sort`); the notes page shows the result first, laid over your folders, with Keep and Undo. |

## How a question travels

- **Claude chats:** `content.js` → claude.ai's own web API with the user's session. All notes in a chat share one hidden side chat ("✎ Margin notes", one per Project); each note is its own branch, and follow-ups continue it.
- **ChatGPT / Gemini chats:** `content.js` → `background.js` → a helper tab typing into the site. Each note keeps its own chat there; if that chat is gone, the whole note is sent again. Helper tabs sit in a folded "Margin" tab group and hold a Web Lock, so Chrome never freezes them. On ChatGPT the question is sent with a real Enter key press (`chrome.debugger`), then a real click on Send; then (after closing any pop-up) a real Enter again; it counts as sent only once it shows in the chat. There is no `?q=` link fallback, and a helper tab never loads another page through a form (a submission the page itself doesn't stop is stopped).
- **Sort my notes into …:** the notes page → `background.js`, which asks the AI you use most like a website question (one request per 20,000 characters of note lines) and hands back where each note goes; nothing is written until you Keep it.
- **Session notes:** the notes page (or the chat where you ended the session) → `background.js`, which asks like a website question (`pageAsk`, with the AI picked for the session) and reads the answer itself; the notes page shows it arriving.
- **Websites:** `page.js` → `background.js` → a claude.ai tab (`claude-proxy.js`) or a helper tab. That tab gets ready while you type (`page-warm`: it says only that you're typing, nothing of the page or your question); a question box you only open gets a tab that's already there ready, and never opens one. The prompt carries the page's text with your part marked, the headings above it, facts the page gives about itself (JSON-LD, site, author, date), and pictures as `[Picture: alt — caption]`. Bank, login and payment pages send only the paragraph, and never pictures. Formulas in website notes are typeset with KaTeX, which `background.js` puts into the page's Margin space (and hands over its style and fonts as data) only once a note there has one: Margin's files stay closed to websites.

## Pages that are already open

- **Installing, updating, turning Margin on:** Chrome gives an extension's new version only to pages that load after it. So each time Margin starts anew, `background.js` puts its files into every open chat (and website, where allowed) itself. That's what the three chat sites are for in `host_permissions`; Chrome's question at install stays the same, because `content_scripts` already names them.
- **One copy at a time:** the copy that comes in calls `margin-new-copy` on the page. An older one whose extension is gone (`alive()`) hears that and steps aside without a trace (`retire()`): listeners, timers, highlights, notes on the screen. Everything a copy listens to goes through `hear`, so one `leaving.abort()` ends it.
- **An answer cut short** (the page reloaded or closed, Margin updated): the note is saved as `unfinished` (the time you asked) with its `reqId` the moment you ask. While it's being answered, that page holds a Web Lock `margin-note-<id>`, which the browser lets go of when the page is gone. A page that finds an unfinished note, up to ten minutes old, waits for the lock (`resume`). Did another tab finish it? Then it takes that answer. Else it asks again under the same `reqId`, and `background.js` hands over an answer it already has, or one still on its way, instead of asking twice (`haveIt`).
- **Websites that go on to another address without loading a page:** a note belongs to the address it was made on (`note.url`) and is saved there, wherever you are by then (`saveApart`). `moved()` notices the new address, from the Navigation API or within 1.2 s. Notes of the page before stay for as long as their line is on the screen (`leftBehind`); the new page's come up as its text fills in (`fillsIn`).
- **Websites that tell pages apart by "?…" or "#/…" alone:** all of them share one record (their address without it), and each note says which one it's from: `at`, made by `src/place.js` from the end of the address, without what only counts visitors and without anything secret. `page.js` shows a page its own notes (`ownPage`), and one from another page only when its line is there too (`alsoHere`). `MarginFolders.gather` makes each its own chat object with its own title and link, so every list and count goes by `it.chat`, not `it.key`.
- **The same page or chat in two tabs, or changed on your notes page:** `page.js` and `content.js` keep what's in storage (`filed`), follow each change to it note by note (`take`), and add only their own changes when they save. Each save is signed (`by`), so a tab knows its own. How a note looks (`LOOKS`: folded, moved, size) is up to each tab. A note being answered in another tab waits here (`resume`) and has the answer the moment it's saved.

## Which chat a note belongs to

- **By the id in the chat's address** (`site.convKey()`), the end of its storage key. A chat someone shared with you: `share_<id>`.
- **No id in the address** (a temporary chat, ChatGPT without a login, a new chat's first moments): the key is `here` (`HERE`), for as long as an answer is on the page. Those notes live on the page only: nothing under `here` is ever stored. When the address gets an id and the noted lines are still there, the same notes move to that id (`settleIn`) and are kept from then on; are other answers there instead, it's another chat (`moveOn`).
- **Margin's tab for ChatGPT, Gemini and Claude's fallback:** questions take turns per tab (`queues`), and getting a tab ready while you type (`warm`) is in the same line. `asking` holds the lanes with a question in their tab right now: that tab isn't handed to you, or closed, before the question is done (`laneDone`).

## The simple version and Study mode

As you download it, Margin is: double-click a line, get a brief note. Everything that's for studying comes with one switch, **Study mode** (`studyMode`), read in one place: `MarginStudy.mode()` in `src/study.js`, which the chats, the notes list, the pop-up, the notes page and the background all ask. Its parts (`studyPick`: colours, Revise, flashcards) can be turned off again one by one. In the chats the note's root element gets `nocolors`, `noquiz` and `nocards`; all three together are the simple version. Not set yet (someone updating)? It's on if one of its parts was on, or if they had study sessions or used Test me (`used()`, asked once by the update).

Notes get a subject either way, so folders work in the simple version too; topic and importance are asked for only in Study mode.

How long answers are is `length` (0 Brief, unless you pick another): `RULES_BY_LEN` for a first answer, `followRule` for a follow-up. Asking for more detail gets more, whatever the length.

## What a note knows

The chat (long chats trimmed with an outline, never silently cut), Claude's artifacts, pictures and PDFs you uploaded, your earlier notes in this chat, and what you found hard in other chats on the same subject.

## Storage (`chrome.storage.local`)

| Key | What |
| --- | --- |
| `margin:<site>:<chat>` | A chat's notes: `{ notes, chatTitle, url, updated }` |
| `margin-web:<origin + path>` | A web page's notes (`at` on a note: which one, where the pages differ only in "?…") |
| `sessions` | Study sessions: `{ active, list: [{ id, name, startedAt, lastNoteAt, endedAt, folder?, summary?, notes: [{ key, id, site, at }] }] }` (`folder`: one you picked; `summary`: its session notes `{ text, at, engine, count, subject?, cut? }`, or `making` / `error` while they're asked for). A note in one also carries `session: <id>`. Notes are never moved into a session: it only lists them. |
| `folders` | Your folders: `{ names: { "<subject, lower case>": "Folder name" }, moved: { "<note key>#<note id>": "Folder name" } }`, the folders you renamed and the notes you moved by hand, laid over the notes' own subjects. *Sort my notes into …* writes here too, the same two kinds of change (and each name you typed, mapped to itself). |
| `studyMode`, `studyPick`, `length`, `web`, `everywhereActive`, `pageOff`, `summaryChip`, … | Settings |

Notes also sync through the browser (newest first, within the 100 KB sync limit) and, if chosen, to a backup folder as Markdown. A copy that comes in from another computer is taken note by note (`merge` in `src/vault.js`): notes from both stay, of the same note everything said on either counts, and of its title and colour what was changed last. `syncState` is what this computer knows of each synced chat (by a code, not its address): its notes the last time, and what was deleted since, so that a note you deleted doesn't come back and one that's new elsewhere does. A question waiting for its answer isn't sent. A computer that still has v1.3.0 or older keeps to the old way: there, the newest copy of a chat counts.

## Tests

End-to-end tests in real Chromium (Playwright) against offline copies of each site (`test/mock-*.html`), plus unit tests. `npm test` runs everything; CI runs each suite as its own job. The list is in [CONTRIBUTING.md](../CONTRIBUTING.md#tests).

## Releases

Bump `version` in `manifest.json` and merge into `main`: `.github/workflows/release.yml` builds `margin.zip` and `margin-firefox.zip` and publishes a release whose notes start with that version's CHANGELOG section.
