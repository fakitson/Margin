# Batch 2: streak and achievement card (plan)

Steps 4-5 in `IDEAS.md`. One usage counter feeds both.

## The usage counter

Kept on this device only (`chrome.storage.local`, key `usage`), never sent anywhere:

- **days**: the dates you asked Margin something (local date, last 400 kept).
- **asked**: questions answered beside the line (notes and follow-ups).
- **screens**: how far below the line the main chat's bottom was when you asked, in screens. Asking in the main chat instead puts the answer down there, and you'd scroll back up to where you were reading, so it counts twice: down and back (at most 30 screens each way).
- **words**: the words of the line Margin quoted for you, which you'd otherwise have copied or retyped.

## 4. 🔥 Streak

- Days in a row with at least one question. Today counts once you ask; a streak survives until the end of the next day.
- Shown top right: in the notes list header and the popup header, as `🔥 3`, only from 2 days. The tooltip says what it counts.

## 5. Achievement card

- A small card with the lead stat, **screens of scrolling saved**, and the backup stat, **words you didn't have to retype**, plus the streak and the number of questions.
- **Shown only at proud moments**, never twice for the same one: a streak of 3, 7, 14, 30 or 100 days, or 50, 100, 250 or 500 questions. It appears once in the notes list as a quiet line ("🔥 7 days in a row. Share it?"), and is otherwise reachable from the popup.
- **Share**: Copy image, plus a plain-text line for anywhere. No account and no link to anything personal.
- Honest: every number comes from the counter above, rounded down.
