# Step 10: sessions and folders (design plan)

IDEAS step 10, "Notes organised for you". A big build, so this is the plan first; nothing is coded until the Product Owner says go (or changes it). Built in four parts, each its own PR, each useful on its own.

**Chat → Session → Session notes → Folder → Folders page**

## What exists today (and stays)

- Notes are kept per chat in `chrome.storage.local` (`margin:<site>:<chat>`, and `margin-web:<page>` for websites). Each note already has a **subject** (*Mechanics*) and a **topic** (*Bending moment*, step 1).
- The **notes list** (bottom right) shows the notes of the chat you're in, grouped by topic, with *Send to chat*.
- The **backup folder** (optional) already writes `.md` files sorted by subject.
- The **study sheet** and **Revise** already read notes from storage, across chats.

Nothing is moved or rewritten: sessions and folders are a layer on top, so older notes keep working.

## Part 1: sessions (start, span chats, end)

- **Start.** A *Start a session* button at the top of the notes list and in Margin's menu (the toolbar icon). One short field for the name, like *Studying Thermo Chapter 5*, then Enter. There's no setup screen.
- **During.** Every new note, in any chat on Claude, ChatGPT or Gemini (and on websites), is tagged with the session (`note.session = id`).
  - Every notes list shows one quiet line at the top: **● Studying Thermo Chapter 5 · 6 notes · See all · End**.
  - *See all* opens the **session page**: all its notes in order, grouped by chat, with the AI's name. Each note links back to its line.
- **End.** Either:
  - **End session** (in that line, on the session page or in the menu), or
  - it closes by itself after **2 hours without a new note**, ending at the time of its last note.
  - Ending never deletes or changes anything.
- **Stored:** `sessions` (a list: `{ id, name, folder, startedAt, lastNoteAt, endedAt, summary }`) and `activeSession` (an id). The background worker is the only writer, like the usage counter, so tabs agree.

## Part 2: session notes (the "final boss note")

- When a session ends, one quiet offer: **Make session notes**. It's never forced, and you can do it later from the session page.
- One request to the AI turns the session's notes into proper structured notes, built from:
  - the lines you highlighted,
  - your questions,
  - the answers,
  - where you got stuck (step 3's signals).

  The structured notes have headings by topic, key ideas first, and what you got stuck on clearly marked. They are not one long summary.
- It goes through the same route as *Summarise* on websites (the AI you use, in the background).
- The result is saved with the session (`summary`), shown on the session page, copyable, and written to the backup folder if you have one.

**Built Dec 7** (as planned; see [DECISIONS](../DECISIONS.md)): *Make session notes* in the toast when you end a session in a chat, and on every session's page. The AI you used most in the session writes them; you watch them arrive. They're shown above the session's notes, with *Copy* and *Make them again* (*Update them* once there are newer notes); the old ones stay until the new ones arrive. A failure says why. The backup folder gets `Session notes/<name> (<date>).md`. The AI also names a subject, which files the session when nothing else can. Not yet: session notes in a folder's own view (its sessions are listed there, marked when they have notes), and *Send to chat* for a whole session.

## Part 3: folders and the Folders page

- **A folder is a subject.** Notes already carry one. A session's folder is **guessed from its name**: *Thermo Chapter 5* matches the folder *Thermodynamics* when one exists, otherwise the AI picks it along with the session notes. You can change it on the session page.
- **Folders page** (an extension page, like the study sheet), opened from the menu:
  - **Left:** your folders, with note counts.
  - **Right:** that folder's sessions (with their session notes), then its other notes, newest first, from every chat and every AI.
  - **Also:** search, the topic labels from step 1, and a link back to each line.
- **You have the final say:** rename a folder, move a note or a session to another folder (`note.folder` / `session.folder` override the guess).

**Built Dec 7** (as planned, with these details; see [DECISIONS](../DECISIONS.md)): one notes page, folders and sessions in one sidebar, plus search; opened from *Your notes* in the menu and *All notes* in a chat's notes list (on that chat's folder). A note's folder stays its subject inside a session too; the session is filed in a folder. Renames and moves are stored apart (`folders`), not on the note, so open chat tabs never overwrite them. Not yet: the study sheet for a folder or session, folders following you to other computers, and session notes (part 2) shown in a folder.

## Part 4: "Sort my notes into …"

- On the Folders page, type your courses: *Thermodynamics, Microeconomics, Dynamics*.
- The AI sorts your existing notes into them in one go. You see the result before anything changes (a preview with *Keep* / *Undo*).

**Built Dec 7** (as planned, with these details; see [DECISIONS](../DECISIONS.md)): *Sort my notes into…* under the folders on your notes page. The names show as you type (split at commas). The AI you use most gets one line per chat, folder and topic, and answers a folder (or none) for each; the page shows how far it has got. The result shows before anything is written, on the page (each of your folders: how many notes, from where, which ones; what stays) and in the sidebar, with *Keep* and *Undo* at the bottom; Undo again after Keep. Kept: a folder whose notes all go to one name is renamed to it (new notes on its subject follow), the rest move one by one; no note is rewritten.

## What changes in what we built

- **Notes list:** gains the session line; otherwise unchanged (it's still "this chat's notes").
- **Send to chat:** can also send what you got stuck on in the whole session (it may span several chats).
- **Study sheet:** also opens for a session or a folder, not only a chat. *Built Dec 7 ([#57](https://github.com/fakitson/margin/pull/57)): Study sheet on a session's or a folder's page; each note says which chat it's from.*
- **Backup folder:** follows the same folder names, including your renames.
- **Unchanged:** streak, share card, Test me and Revise.

## Order and size

1. **Part 1, sessions.** Medium. It's the backbone, and useful alone ("see all my notes from tonight, across chats").
2. **Part 3, Folders page.** Medium-large. Without session notes at first.
3. **Part 2, session notes.** Medium. One AI request, plus where it's shown.
4. **Part 4, AI sorting.** Small-medium, on top of part 3.

## Questions for the Product Owner (proposals in bold)

Decided Dec 7 with these proposals (the Product Owner's go: "do everything"); see [DECISIONS](../DECISIONS.md). Part 1 as built also: a session only lists its notes; one ended with no notes is dropped; an ended one can be picked up again (*Continue it*); sessions stay on this device for now.

1. Auto-close after **2 hours** with no new note?
2. Notes made **outside** a session: they still go into their subject's folder, just not into a session. **Yes.**
3. Should *Start a session* also be offered by Margin itself, e.g. after your third note in 10 minutes ("Studying something? Start a session")? **No**, to start with: you say what a session is.
4. Session notes: which AI writes them? **The one you used most in the session.**
