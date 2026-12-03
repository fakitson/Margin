# Changelog

## v0.20.0

**Ask Margin on any website.** Highlight something on a news site, a recipe, a contract, a Wikipedia rabbit hole, and tap **Ask Margin**. A short answer from your own Claude appears right beside it, as a note. Follow up inside it, tap *Simpler* or *Example*. Come back tomorrow and the note is still there, its text softly highlighted.
- **No API key, no account, no screen sharing.** Claude answers from a claude.ai tab you're logged into (yours, or a background one Margin opens and closes by itself). If claude.ai's web API ever changes, Margin types the question into that tab instead. Prefer ChatGPT or Gemini? Pick it in Settings → Any website.
- **Only what you highlight leaves the page**: that text, the paragraph around it, and the page's title and address (without anything after `?` or `#`), and only when you tap Ask. Website notes go into your one "✎ Margin notes" chat on Claude, not a new chat each time.
- **Never offered on banking, payment, password-manager, sign-in or checkout pages.** The ✕ on the button turns it off for that site; the toolbar button turns it back on.
- **Summarise this page.** One tap on Margin's toolbar button (or right-click → *Summarise this page with Margin*) and a short summary note sits beside the headline: three plain bullets and why it matters in Simple mode, the key points and one thing worth knowing in Study mode. Ask follow-ups in it like any note.
- **Off until you say yes.** The browser has to ask before an extension can see highlights on every site. Say no and right-click → *Ask Margin* still works anywhere, one page at a time.

**Simple or Study.** Installing now asks one thing: how do you want Margin?
- **Simple:** short, plain answers (2 to 4 sentences, no jargon). No colours, no length slider, no progress bar. For anyone who uses AI like a search box and is tired of scrolling.
- **Study:** everything from v0.18, red to green.
Switch any time at the top of Settings.

## v0.18.1

**Select a few words, get a note on just those.** When you drag over part of a line, Margin now asks about exactly what you picked and marks only that, like a highlighter, instead of the whole sentence. Pick a symbol or two inside a formula and the note is about those symbols (with the formula around them for context). Double-click still takes the whole line.

## v0.18.0

**From red to green.** Margin now helps you work out what you actually understand, and clears up the rest.

- **Tick off what you get.** Under every answer: *How well do you get this?* One tap on **Focus** (red: important, focus on this), **Review** (amber: take another look) or **Got it** (green). Got it ticks the note and folds it away. The note's dot changes it too. These replace the 8 colours. Rename or recolour the three in Settings.
- **Your notes list, sorted by what's left.** Focus first, then Review, then notes you haven't sorted, then Got it, with a bar showing how close you are to all green. Tick a note off right from the list with ✓.
- **Ask the chat about everything you're stuck on, at once.** One tap on *Ask the chat* puts a single, ordered question about all your Focus notes into the chat box: each part, what you asked, what you were told, and a quick check question at the end. You read it, then send it. When the answer has cleared things up, *All got it ✓* ticks them all off (with Undo).
- **What I'm stuck on, as a file.** The `.md ↓` next to it downloads every Focus note in full, ending in a ready-made prompt. Drop it into this chat or any AI.
- **All green?** The list says so and offers Export.
- **Recently deleted.** ✕ no longer deletes for good: notes go to Recently deleted at the bottom of the list for 30 days, with Restore. Got it notes you're done with can be cleared together.
- **Titles for older notes.** On claude.ai, notes from before titles get one when you open the list (one small request for the whole chat). On ChatGPT and Gemini they get one with their next follow-up. New titles are asked to make sense on their own, never a bare "Explain".

## v0.17.0

**Notes you can find again.**
- **Every note gets a clean title.** You type fast ("wait what do you meeaan"), the note is titled with what it actually answers ("How to calculate variance"). The title comes with the answer itself, so there's no extra request and no extra wait, and it updates as you ask follow-ups so it always covers the whole note. Your exact question is still there inside the note.
- **Search your notes.** Once a chat has 5 or more notes, the notes list has a search field. It looks through titles, the lines they're on, your questions and the answers. Esc clears it, ↓ jumps to the first match.
- **A tidier notes list.** Titles wrap to two lines instead of being cut off mid-word, and a note with follow-ups says how many questions it holds.
- **Export.** One tap at the top of the notes list downloads every note from every chat (Claude, ChatGPT and Gemini) as one Markdown file: a contents list, then each chat with its notes under their titles. Save it next to your course files, or hand it to an AI to turn into revision notes or flashcards. Notes still stay in your browser; nothing is uploaded.

**Small**
- **Fold all rests while your notes are hidden.** It used to do nothing you could see; now it's greyed out until you show your notes again.
- Copy all uses the new titles too.

## v0.16.0

**Margin in Claude Code.** Margin already ran on Claude Code session pages; now it fits them.
- **Explain here, act in the session.** In a Claude Code session, notes answer like a sharp colleague beside the line, and never say they "can't pick up that chat's work". When you want something fixed, changed or run, tap **Send to session** under the note (or in the question box): the line and your question go into the session's own chat box, and you press Enter. The session has your repo, so it does the work.
- Side questions still go to the one "✎ Margin notes" chat, so your session history stays clean.

**Fixed**
- The Claude Code projects list (/code/projects/browse) was mistaken for a project called "browse".
- Margin finds Claude Code's chat box first, even when other editable spots are on the page.

## v0.15.1

**A new face.** Margin's icon is now pixel art: five lines, the middle one leading into a little note with scribbles, on a bevelled orange tile. Every square sits on a real screen pixel, so it's sharp in the toolbar, on the extensions page and in the store. At 16 px it keeps three lines and a plain note so it still reads at a glance.

- The settings popup and the website use the crisp sizes too.
- New social preview image for sharing the repo.

## v0.15.0

**Faster on ChatGPT and Gemini**
- **The side chat is ready before you press Enter.** As soon as the question box opens, Margin loads a fresh chat in its background tab, so your question doesn't wait for a page to load.
- **Answers appear as they're written** (Margin reads them the moment they change, not on a fixed beat) and finish sooner once the site says it's done.

**Fixed**
- **Margin now works in the background tab once you open it.** If you switched to the ChatGPT or Gemini tab Margin was asking in, Margin stayed off there, even after you moved to another chat in it. Now the tab becomes yours: Margin turns on in it, and the next question opens a new background tab.

**Small**
- The chip beside selected words now says **✎ Ask Margin**.
- The Gemini test runs under Gemini's strict security rules (Trusted Types and CSP), so Margin is checked the way Gemini really loads.

## v0.14.0

An engine build: smarter answers, and notes that keep working when claude.ai has a bad moment.

**Smarter answers**
- **Notes answer like a tutor about the line you picked.** A side chat can't see your main chat, so it used to say things like "I can't verify that". Now it takes the conversation as given and explains, focusing on the why. If the original answer is actually wrong, it says so in one sentence.
- **Notes know today's date**, and say so when a question depends on something newer than the model knows.

**Sturdier**
- **No more endless spinner.** If claude.ai goes silent (nothing for 60 s, or no reply within 45 s), Margin stops waiting and tries again.
- **Smarter retries.** When claude.ai is busy or overloaded, or the connection drops, Margin tries up to 3 times (about 1 s, then 3 s apart) before showing an error. Your usage limit and login errors are never retried.
- **Cut-off answers are kept.** If every try breaks off half-way, the note keeps what arrived and says it was cut off, with Try again.
- **Deleting a note stops its answer**, so it doesn't keep running in the background.
- **ChatGPT and Gemini:** questions to different sites no longer wait in one line behind each other, closing the helper tab mid-answer gives an error straight away (instead of after 5 minutes), and if Margin's background part is shut down you hear about it in 30 s.
- Reads claude.ai's stream more carefully (other line endings, the last event, error types), and looks your account up again after you log out or switch account.

**Less clutter in your claude.ai history**
- **One "✎ Margin notes" side chat** instead of one per chat you study: every note outside a Project shares it, and each Project gets its own inside it. Each note is still its own branch. Notes you made before keep their old side chat.

**Tests**
- New: `test/unit-api.mjs` (stream reading, timeouts, errors, cancel; no browser needed) and `test/e2e-reliability.mjs` (retries, cut-off answers, delete stops the answer, one shared side chat, deleted side chat recovered).
## v0.13.3

- **Fold all ↔ Unfold all.** Like *Hide all* / *Show all*, the notes list's *Fold all* becomes *Unfold all* once every note is folded, and opens them all again.
- The notes list is a touch wider, so its four buttons always sit on one line.

## v0.13.2

- **The line highlight is instant again.** Move onto a line at reading speed and it lights up straight away, then glides with you from line to line. Only a quick sweep across the page stays quiet.

## v0.13.1

- **Claude Projects:** ✎ now shows on a Project's own page (and on a new chat) too, so you can see Margin is on. Its notes list tells you to open or start a chat, and Margin switches on the moment you're in one. Chats inside a Project keep putting their notes' side chat in the same Project.
- **A lighter first run.** The welcome is one short line with *Got it*, placed beside the answer instead of over it, and the hover hint waits until you've dismissed it.
- **Small things:** a pinned note shows its pin at rest, the shortcut that turns Margin on or off works on any page of the site, and with no notes the pill simply says "Margin".

## v0.13.0

A polish build after real use: calmer, clearer, and working in more places.

**Calmer while you work**
- **Writing in a note quiets the page.** No highlight, no hints, no chip, and a double-click on the page won't start a new note while you're typing. Click away once, then ask about the next line. A half-written question is never thrown away: Margin points you back to it instead.
- **The highlight waits for you.** It shows when you rest on a line, not on every line the mouse passes, and never on a line that already has a note. It stays away while you select text or have the notes list open.
- **Highlights stop under the site's own UI**, like ChatGPT's floating chat box. By [@Kopamed](https://github.com/Kopamed) in [#2](https://github.com/fakitson/margin/pull/2). Thanks again!

**Clearer**
- **"✎ Ask in a note"** (was "Ask about this ✦") is now an orange Margin pill, lined up right next to Claude's own *Reply* or ChatGPT's *Ask ChatGPT*, so it's obvious which is which.
- **Notes are tidier.** Solid cards, everything on one left edge, small line icons that appear when you point at a note, no repeated line under the title (the line is already highlighted beside it), and *Simpler / More detail / Give an example* only on the note you're working with. The detail slider now sits next to the model name.
- **The question box is simpler.** Your line, the field, three quick questions that step aside once you type, and the detail slider. On Claude, "Ask in the main chat" is gone (Claude's own Reply does that).
- **Softer page marks.** Lines with notes get a faint wash with a thin colour bar, wires no longer cut through the text, and a note you click or ask sits right beside its line.
- **Short messages at the top** of the screen, never over ✎ or the chat box. Tips you've seen don't come back.
- **✎ and the notes list:** one tidy menu, a cleaner list header, panels that never open off-screen, and ✎ moves off the text if the window gets smaller.
- **Settings page** redone in Margin's own style, with the on/off shortcut first.

**Works in more places**
- **The newer Claude Projects.** Margin now turns on in project threads (`claude.ai/code/project/…?thread=…`). Each thread keeps its own notes. If it still doesn't find the answers on your page, open the notes list and use *Copy debug info* (page structure only, never your text) and send it to us.
- **Math on ChatGPT** comes out right: every formula once, no doubled text, prices stay prices, tables and numbered steps keep their shape, in the note, the notes list and Copy all.

## v0.12.1

- **Colours work the way you'd expect.** Click a note's dot and pick a colour. That's all: colour-coding switches itself on, no setting to find first. Coloured notes are now tinted like real sticky notes, and their line, wire and entry in the notes list take the same colour. Turn it off any time in ✎ → Settings.
- The dot is easier to hit.

## v0.12.0

- **Turning Margin off never hides your notes.** It's a notebook: notes stay until you close one with ✕. Off only stops the hover highlight and double-click, so you can read in peace. Turning it back on doesn't pop anything up.
- **Point at ✎** and two small buttons appear: *Turn off* (or *Turn on*) and *Settings*. Clicking ✎ shows them too, so one stray click no longer turns Margin off.
- **Double-tap Shift to turn Margin on or off** on the site you're on. Pick another key (Ctrl, Alt, Win/⌘) or none, first thing in quick settings and in Settings. Double-tap Ctrl still opens your notes.
- **Quick settings, right there:** pick the model (Auto, Haiku, Sonnet, Opus), how detailed answers are, and colour-coding, without leaving the chat. *All settings* opens the full page.
- **Switch the model on a note.** Click the model's name under an answer (for example *Haiku 5.5*) and pick another one for that note's next answers. The note shows *Haiku 5.5 → Opus* until the next answer arrives.
- **Put ✎ anywhere.** Drag it to any corner or edge; it stays there, and the notes list opens the right way.
- **✎ fades back** when you're not using it, and lights up orange when you point at it.

## v0.11.0

**A new look.** Every part of Margin was redrawn to feel calm and quick: frosted-glass panels, softer shadows, rounder shapes, a system font, and short springy motion when a note opens, settles, moves or answers.

- **The question box** is one rounded field with a send arrow ↑, the quick questions under it, and a ✕ to close (clicking anywhere else still closes it).
- **Notes** are cleaner: no coloured stripe, the quote as a quiet line with an accent bar, a shimmer while the answer is coming, and the answer rising in as it streams. The follow-up field is a rounded field with its own ↑.
- **The notes bar and the on/off button** match: a glass pill, a glass list that springs open, and a small green dot on ✎ while Margin is on.
- **Choose how much detail.** A small *Brief · Normal · Deep* slider in the question box and on every note sets how long the next answer is. Drag it, click the word, or use the arrow keys. Settings sets where new notes start.
- **See which model answered.** Each note shows the model and the detail level, for example *Haiku 5.5 · Brief*.
- **Pick the model for notes on Claude** in Settings: *Same as claude.ai* (default), Haiku (fastest), Sonnet or Opus (deepest). If claude.ai doesn't accept the choice, the note uses your usual model and Margin tells you once.
- Scrolling a chat full of notes stays at full speed with the new look.
- If your system asks for less motion, Margin keeps still.

## v0.10.1

- **Faster first answer on Claude.** Margin fetches what it needs while you type your question, and sets up the side chat at the same time. On long chats, the wait before your question is sent drops from about a second to a quarter of a second.
- **Calmer notes.** *Make bigger* and *Hide* only appear when you point at a note. A note right under its line no longer repeats that line.
- **Hidden notes** show as a small ring at their line, and their line is no longer tinted.
- **More room in the margin:** slightly narrower windows now get notes beside the answer instead of in between its lines.
- On a Mac, Settings shows ⌥ Option instead of Alt.

## v0.10.0

**New**
- **Gemini.** Margin now works on gemini.google.com too, the same way as on ChatGPT: double-click a line, ask, and the answer comes back as a note.
- **ChatGPT's new page.** ChatGPT rebuilt its web app and Margin couldn't find answers or send questions there anymore. Fixed by [@Kopamed](https://github.com/Kopamed) in [#1](https://github.com/fakitson/margin/pull/1), checked on the real chatgpt.com. Thank you!
- **The newer Claude Projects.** Their threads are Claude Code sessions (`claude.ai/code/session_…`). Margin works on those pages too, and it never types into a project's own chat page.
- **One-click on/off.** The round ✎ in the bottom-right corner turns Margin off on that site (no hover highlight, no double-click, notes hidden) and back on.
- **Colour-coding is optional** (Settings → Notes), off by default. New notes no longer get a different colour each.
- **A short welcome.** Installing Margin opens a one-screen "how to start", and the first chat you open shows a small card that says what to do.

**Fixed**
- Two quick questions in a row no longer create two side chats on Claude.
- One "Claude is busy" error no longer switches Margin to a background tab until you reload; it waits a moment and tries again.
- If your browser can't save your notes, Margin now tells you instead of losing them quietly. Margin can also use more storage space than before.
- A note whose line disappeared (for example after you regenerate an answer) no longer slows the page while Claude is typing.
- On smaller screens, a folded note stays as a one-line title under its line instead of turning into a number.
- The colour picker no longer closes by itself on pages that fire small scroll events.
- Lines with a note are clearly highlighted (the tint was too faint before).
- The "double-click to ask" hint and the "Ask about this" button sit beside the line instead of covering it.
- "Ask in the main chat" adds the quote after what you'd already typed instead of replacing it.

**Faster and cleaner**
- Much less work while an answer streams, with or without notes on the page.
- The first question in a long chat leaves sooner; streaming notes redraw only the new text.
- One word for everything: *notes*. *Minimize* is now *Hide*, and *Tidy up* is now *Put all back*.

## v0.9.0

Notes became a notebook: movable, pinnable, colour-coded notes, a notes list, full-conversation context, settings and a double-tap shortcut.
