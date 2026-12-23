# Architecture

Margin is a Chrome MV3 extension (Edge, Brave, Arc too; Firefox experimental). No server, no API key: it uses the user's own login on each AI site. The file-by-file map is in [CONTRIBUTING.md](../CONTRIBUTING.md#where-things-are); this page covers how the parts fit together.

## The parts

| Part | Runs in | Job |
| --- | --- | --- |
| `src/content.js` (+ `study.js`, `notes-bar.js`, `ui-css.js`, `claude-api.js`) | claude.ai, chatgpt.com, gemini.google.com tabs | Finds answer lines, double-click / selection, notes beside lines, Test me, Revise, the notes list. Builds each note's prompt from the chat. |
| `src/page.js` | Any other website, only if allowed (or one page after right-click) | Double-click a line (`lineAt`: a short paragraph, a sentence, a table row, a line of code) or a picture, or highlight text, and ask; Summarise; website notes. The notes live in one layer at the page's top left, so they scroll with it natively; `layout` puts each beside its line, and a fine line joins them. |
| `src/pdf.*` (+ `vendor/pdfjs`) | Extension page | Margin's PDF viewer: PDF.js draws the pages and lays their words over them; `pdf.js` works out lines, paragraphs, table rows and formulas from where the words sit, and `page.js` runs on top, told what the PDF is (`window.__marginPdf`). |
| `src/background.js` | Service worker | Right-click menu, routes website questions, opens and reuses helper tabs, downloads pictures, update check. |
| `src/helper.js` | A background tab of ChatGPT, Gemini or claude.ai | Types the question (and pastes a picture) like a person, reads the answer as it streams. |
| `src/claude-proxy.js` | A claude.ai tab | Answers website questions through claude.ai's web API (`claude-api.js`). |
| `src/popup.*`, `src/welcome.js`, `src/sheet.*`, `src/notebook.*` | Extension pages | Settings; the first page, where you try a double-click for real (`popup.html#welcome`, nothing is sent); the printable study sheet (a chat's, or a session's or a folder's from every chat); your notes page (every note from every chat in folders by subject, search, and study sessions with their notes). `md.js` renders answers (Markdown and KaTeX) for the sheet and the notes page. |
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
- **Websites:** `page.js` → `background.js` → a claude.ai tab (`claude-proxy.js`) or a helper tab. The prompt carries the page's text with your part marked, the headings above it, facts the page gives about itself (JSON-LD, site, author, date), and pictures as `[Picture: alt — caption]`. Bank, login and payment pages send only the paragraph, and never pictures. Formulas in website notes are typeset with KaTeX, which `background.js` puts into the page's Margin space (and hands over its style and fonts as data) only once a note there has one: Margin's files stay closed to websites.

- **PDFs:** they open in the browser's own viewer, which is closed to extensions: Margin can't see its text, what you highlight there or where you've scrolled to. So `page.js` puts one small button in its corner (*Open with Margin*, `pdf-open`) that opens `src/pdf.html?file=…` in the same tab; right-click → *Ask Margin* there opens it at that line. The viewer fetches the PDF from its own address with your login; a PDF on your computer you pick yourself. Notes go as on any website, with the PDF's text (page by page, the line marked, its page number) and, for a formula, a picture of it. Only notes you *Keep* are saved.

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
| `margin-web:<origin + path>` | A web page's notes. A PDF's kept notes are here too (`pdf: true`, each note with its `page`); a file from your computer is `margin-web:file:///<name>~<a bit of its fingerprint>`. |
| `pdfHidden`, `pdfSeen` | PDFs where you closed the *Open with Margin* button; how often its words have been shown |
| `sessions` | Study sessions: `{ active, list: [{ id, name, startedAt, lastNoteAt, endedAt, folder?, summary?, notes: [{ key, id, site, at }] }] }` (`folder`: one you picked; `summary`: its session notes `{ text, at, engine, count, subject?, cut? }`, or `making` / `error` while they're asked for). A note in one also carries `session: <id>`. Notes are never moved into a session: it only lists them. |
| `folders` | Your folders: `{ names: { "<subject, lower case>": "Folder name" }, moved: { "<note key>#<note id>": "Folder name" } }`, the folders you renamed and the notes you moved by hand, laid over the notes' own subjects. *Sort my notes into …* writes here too, the same two kinds of change (and each name you typed, mapped to itself). |
| `studyMode`, `studyPick`, `length`, `web`, `everywhereActive`, `pageOff`, `summaryChip`, … | Settings |

Notes also sync through the browser (newest first, within the 100 KB sync limit) and, if chosen, to a backup folder as Markdown.

## Tests

End-to-end tests in real Chromium (Playwright) against offline copies of each site (`test/mock-*.html`), plus unit tests. `npm test` runs everything; CI runs each suite as its own job. The list is in [CONTRIBUTING.md](../CONTRIBUTING.md#tests).

## Releases

Bump `version` in `manifest.json` and merge into `main`: `.github/workflows/release.yml` builds `margin.zip` and `margin-firefox.zip` and publishes a release whose notes start with that version's CHANGELOG section.
