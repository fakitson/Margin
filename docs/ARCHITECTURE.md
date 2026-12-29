# How Margin fits together

A Chrome extension (MV3). Edge, Brave and Arc too; Firefox is experimental. No server, no API key. Which file does what: [CONTRIBUTING.md](../CONTRIBUTING.md#where-things-are).

## How a question travels

- **Claude:** `content.js` → claude.ai's own web API, with your session. It asks in a side chat: incognito, or one per Project ("✎ Margin notes"). Each note is its own branch there (`side-chats.js`). Only Margin's way fails? It asks in a background tab, as below.
- **PDFs with your project:** `page.js` (`course`) asks `background.js` (`openCourses`) which project is open; `claude-proxy.js` asks in there, ChatGPT in a background tab of it.
- **ChatGPT, Gemini:** `content.js` → `background.js` → a background tab, where `helper.js` types the question and reads the answer as it comes. The tabs sit in a folded "Margin" group and hold a Web Lock, so Chrome doesn't freeze them. Questions take turns per tab (`queues`).
- **ChatGPT only takes real key presses.** So Margin presses Enter through `chrome.debugger`, then clicks Send. A question counts as sent once it shows in the chat. No `?q=` links, and no form may load another page.
- **Websites:** `page.js` → `background.js` → a claude.ai tab (`claude-proxy.js`), or a background tab as above.
- **Session notes, sorting:** `background.js` asks the AI you use most, the same way, and reads the answer itself (`askForMe`).

A tab gets ready while you type. Pointing at a line, or a double-click alone, never opens one.

## What the AI gets

- **In a chat:** the chat so far, the line, your files on Claude, your earlier notes here, what you found hard before.
- **Where the chat comes from** (`chat.js`): the page holds only the messages near the screen. So Margin reads the site's own copy (Claude: `claude-api.js`, ChatGPT: `chatgpt-api.js`). No copy (Gemini, or it can't be read)? All that the page has shown so far. The answer you asked about is found by its id or its words, never by counting.
- **A chat too long to send** (`context.js`; 60,000 characters on ChatGPT and Gemini, 120,000 on Claude): the answer you asked about, how the chat began, the messages around it and, from anywhere else, the passages about your line and your question. The rest gets a line each. Nothing is left out silently.
- **On a website:** the page's text with your part marked, the headings above it, what the page says about itself, the picture you asked about. On bank, payment and sign-in pages only the paragraph.

## How an answer is drawn

Only `md.js` knows Markdown and formulas. It draws every answer: in chats, on websites, on your notes page, the study sheet and the share page.

- `md` makes the HTML, `show` adds only what's new while it arrives, `css` is the look.
- **Formulas:** AIs, and their pages, often lose the signs around one. `eachMath` finds them all, signs or not, and leaves prices, code and file paths alone. `tex` mends and draws one. `plain` and `inWords` say it as you'd type it. `signed` puts it between `$` signs, for a file.
- **The same everywhere:** a note made bigger (`bigNote`), the three dots (`swirl`) and the word beside them (`waits`).

## Where a note sits

- **In a chat:** beside its line while it can be 208 px wide, else under it. In code, a line is a line of code (`codeOf`, `rowAt`).
- **On a website:** in one layer at the page's top left, so it scrolls along by itself. `lineAt` says what a line is; `layout` puts the notes.
- **Its own line** (`anchors.js`): found by its words and what's around it, never by counting. Scrolled away? The note waits. Several lines say the same? Margin asks which.
- **Under the site's own things:** notes belong to the text, so whatever lies over the text lies over them: a header, the message box, a menu, a dialog. `layer.js` finds it and says how high Margin's layer may be. No room in between? They're away until it's closed.
- **A sidebar closes, a panel opens:** notes move in the same frame (`reshape`), and stay beside the chat's text, never on the panel.

## PDFs

The browser's own viewer is closed to extensions: no text, no idea where you've scrolled to. So `pdf-button.js` puts one small button on it (*Open with Margin*), and that opens `pdf.html` in the same tab.

- PDF.js (`vendor/pdfjs`) draws the pages, `pdf.js` works out lines, paragraphs, table rows and formulas, and `page.js` runs on top as on any website. `window.__marginPdf` tells it what the PDF is.
- **What the AI gets** (`pdf-text.js`): the whole text, page by page with titles, your line marked; what you asked before; the slide as a picture, your line framed. A book is too long for that: how it begins, the pages around yours, the pages where the same things come up. Of the rest, the titles.
- **That picture** goes along by itself only with Claude. ChatGPT and Gemini count your pictures: there, only for a formula.
- **"See p. 7"** in an answer is a link. It goes there, and one press brings you back.
- A PDF doesn't say where its graphs and tables are, only what to draw where. `figures.js` works it out from that: what's drawn together belongs together. Ask about one, and the AI sees it sharp, with the whole slide under it.
- Every note is saved, as on websites. In a private window none is.
- **Your notes:** the chats' list (`notes-bar.js`), fed by `page.js`. *Create your notes* hands all of them to `sheet.html` in the browser's memory (`storage.session`), and is gone when the browser closes.
- **Files on your computer:** need *Allow access to file URLs*. Without it, and in Firefox, you pick the file yourself.

## Which chat or page it belongs to

- **Chat:** the id in the address. None yet (temporary, no login, just begun)? Its notes live on the page only (`here`) and move to the id once there is one.
- **Page:** its address. Where pages differ only after `?` or `#`, each note says which one it's from (`at`, made by `place.js`).

## Pages that are already open

- **Installed or updated:** `background.js` puts Margin into every open chat and page. The older copy steps aside (`retire`).
- **An answer cut short:** a note is saved as `unfinished` the moment you ask, and its page holds a Web Lock. Lock gone? Another page takes over (`resume`), and `background.js` hands over the answer it already has instead of asking twice.
- **Two tabs:** each follows what's in storage and writes only its own changes.

## Study mode

One switch, read in one place: `MarginStudy.mode()` in `study.js`. Off, there's a double-click and a brief note, and nothing else.

## What's stored (`chrome.storage.local`)

| Key | What |
| --- | --- |
| `margin:<site>:<chat>` | A chat's notes: `{ notes, chatTitle, url, updated }` |
| `margin-web:<origin + path>` | A page's notes. A PDF's kept ones too (`pdf: true`); a file's are under `file:///<name>~<a bit of its fingerprint>` |
| `sessions` | Study sessions. They only list notes (`{ key, id }`), they never hold them |
| `folders` | Folders you renamed and notes you moved. The notes themselves aren't touched |
| `pdfHidden`, `pdfUsed`, `pdfOn` | PDFs where you closed the button, how often you've used it, the websites it's on |
| `length`, `web`, `studyMode`, `pdfButton`, … | Settings |

**Sync** (`vault.js`): newest notes first, within the browser's 100 KB. Two computers' copies are put together note by note (`merge`). `syncState` remembers what was deleted, so it stays deleted.
