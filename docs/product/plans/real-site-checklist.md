# Checklist: try the new Margin on the real sites

About 45 minutes. Everything here works against our test copies of the sites; this checks it on the real ones, logged in as you. Backlog items B1–B4, then the notes features (C). **Only have five minutes? Do part 0.**

## Install

1. Download `margin.zip` from the [latest release](https://github.com/fakitson/Margin/releases/latest) and unzip it.
2. Open `chrome://extensions`. Turn off (or remove) the Margin you have now.
3. Turn on **Developer mode** (top right), click **Load unpacked**, and pick the unzipped folder.
4. Click Margin's icon in the toolbar and turn on **Use Margin on any website** (say yes when the browser asks).
5. For A3, A4 and part C, turn on **Study mode** in the same place. Do part 0 before that: it's what everyone gets.

(Trying a test build from Claude Code instead? Unzip it and start at step 2.)

**For every check below, if it doesn't work:** take a screenshot, and write down the site and what happened in the table at the end.

## 0. The five-minute version (what everyone gets)

**01. Double-click, Enter, answer**
- Do: in a Claude chat, double-click a line and press Enter. Then the same in ChatGPT and in Gemini.
- You should see: a short answer (a sentence or two) beside the line. Your chat isn't any longer, and the ChatGPT tab never reloads.

**02. Several lines at once in Gemini**
- Do: in a long Gemini chat, double-click a line and press Enter, then do the same on two more lines straight away.
- You should see: all three notes get their answer. None says *The Gemini tab stopped answering*.

**03. Any website**
- Do: open a Wikipedia article, double-click a line, press Enter. Do it on another line. Scroll.
- You should see: each note beside its line, joined to it by a fine line, moving with the page.

**04. Your chat list stays clean**
- Do: look at your chat list on claude.ai after a few notes in a chat that isn't in a Project.
- You should see: no new "✎ Margin notes".

**05. The notes list**
- Do: in a chat with a few notes, click **Margin**, bottom right, then **⋯**.
- You should see: your notes with room around them, and behind ⋯ a few things whose names you understand at once.

**06. Question after question**
- Do: at the start of a chat, ask about three or four of the first lines of the answer. Then click one of the titles above your newest note.
- You should see: the newest answer right beside its line, and the earlier ones as titles above it. One click on a title opens that note beside its own line.

**07. The last line of a chat**
- Do: scroll to the end of a chat, double-click its last line and ask *explain in detail*. Then make the window about half as wide and do the same on another line near the bottom.
- You should see: the whole note, beside its line. In the small window it's under the line, and the chat moves up just enough to show it.

**08. While you wait**
- Do: double-click a line, ask something that needs the web ("what's the latest on this?"), and watch the note.
- You should see: three small orange dots swirling, and beside them words that fit what's going on (*On it*, then perhaps *Thinking* or *Searching the web*). Then the answer, without anything jumping.

**09. Bigger, and back**
- Do: point at a note and press the arrows at its top right. Then press them again.
- You should see: the note large in the middle, then back in its place beside the line, with everything else where it was.

**10. Fold, unfold**
- Do: in a chat with five or more notes, open the notes list, **⋯**, **Fold**. Then **⋯**, **Unfold**. A few times.
- You should see: every note closes to its title, and every note opens again.

## In the chats

**A1. Double-click is instant**
- Do: 1. Open a Claude chat with a long answer. 2. Double-click any line of the answer.
- You should see: the question box at once, ready to type in. No blue word selection flashing first.

**A2. The highlight is light and soft**
- Do: 1. Ask Margin about a line (double-click, type a question, Enter). 2. Look at the line once the note is there. 3. Switch your computer to dark mode and look again.
- You should see: a pale orange tint with a fine line under it, brightening a little when you point at it. Not a strong orange block, in light or dark mode.

**A3. Test me keeps up with you**
- Do: 1. Under a Margin answer, tap **Test me**. 2. Tap a wrong answer. 3. Type "give me another one" and press Enter. 4. Answer the next few correctly, tapping **Test me** again each time.
- You should see: after step 3, a new question with answers to tap (not an explanation of the old one). As you keep getting them right, the questions get harder.

**A4. Flashcards are explained**
- Do: 1. Open your notes list (bottom right). 2. Tap **⋯** → **Flashcards for Anki**.
- You should see: a file downloads, and the notes list shows a short guide: what Anki is and how to open the file. Later, the message after a download has a **How?** that shows it again.

**A5. Notes come back when you reopen a chat**
- Do: 1. In a long Claude chat with formulas, make two or three notes on lines with formulas. 2. Close the tab. 3. Open the same chat again.
- You should see: within a few seconds, each note back beside its line. If a line really is gone, the notes list says "line not found" for that note.

## On websites

**B1. Ask about a picture (Claude)**
- Do: 1. In settings → **More settings** → **On websites** → **Answers from**, pick **Claude**. 2. Open a news article with a photo. 3. Double-click the photo, type "what's in this picture?", press Enter.
- You should see: a note beside the photo, with the photo at the top, describing what's actually in it.

**B2. Ask about a picture (ChatGPT, then Gemini)**
- Do: the same as B1, with **Answers from** set to **ChatGPT**, then to **Gemini**.
- You should see: the same: an answer about what's actually in the picture. (If the answer says it couldn't see the picture, that counts as Not OK.)

**B3. Summarise an email**
- Do: 1. Open Gmail and look at your inbox. 2. Open one email. 3. If you use Outlook on the web, do the same there.
- You should see: **no** Summarise button on the inbox list. On the open email, **Summarise this email** beside the subject. Tap it: the summary ends with what the email asks of you.

**B4. Summarise only where it makes sense**
- Do: 1. Open google.com. 2. Search for anything. 3. Open a news article.
- You should see: **no** Summarise button on Google's front page or on the search results. On the article, **Summarise this article** beside the headline.

## Your notes, organised (new)

**C1. A study session across two AIs**
- Do: 1. In a Claude chat, open your notes list → **⋯** → **Start a study session**, type *Thermo Chapter 5*, Enter. 2. Make a note there. 3. Make a note in a ChatGPT chat. 4. In either notes list, tap **See all**.
- You should see: both notes list show ● *Thermo Chapter 5* · 2 notes in 2 chats. See all opens your notes page with both notes, each saying which chat and AI it's from.

**C2. Session notes**
- Do: 1. Tap **End** on the session. 2. Tap **Make session notes**.
- You should see: one page being written on the session's page by the AI you used most: key ideas, a part per topic, a few questions at the end. It reads well and is about your notes.

**C3. Sort my notes into …**
- Do: 1. Margin's menu → **Your notes**. 2. Under your folders, **Sort my notes into…**, type your real courses (separated by commas), **Sort**. 3. Look at where everything would go, then **Undo**.
- You should see: it says how far it has got, then each of your courses with the notes it would get, before anything changes. Undo leaves everything as it was.

**C4. Share my findings**
- Do: 1. In a chat with a few notes, open the notes list → **⋯** → **Share a summary**. 2. Untick one note. 3. **Copy**, then paste into your group chat (WhatsApp, iMessage…) and into a Google Doc or Word.
- You should see: a page with each note's line, question and the key part of the answer. In the group chat: plain text, no stars or hashes. In the document: a title, headings and bold. The unticked note is in neither.

## Results

| Check | OK / Not OK | Notes |
| --- | --- | --- |
| 01 Double-click, Enter, answer (Claude, ChatGPT, Gemini) | | |
| 02 Several lines at once in Gemini | | |
| 03 Any website | | |
| 04 Chat list stays clean | | |
| 05 The notes list | | |
| 06 Question after question | | |
| 07 The last line of a chat | | |
| 08 While you wait | | |
| 09 Bigger, and back | | |
| 10 Fold, unfold | | |
| A1 Double-click is instant | | |
| A2 Light, soft highlight | | |
| A3 Test me keeps up | | |
| A4 Flashcards explained | | |
| A5 Notes come back | | |
| B1 Picture, Claude | | |
| B2 Picture, ChatGPT / Gemini | | |
| B3 Summarise an email | | |
| B4 Summarise only where it makes sense | | |
| C1 Session across two AIs | | |
| C2 Session notes | | |
| C3 Sort my notes into … | | |
| C4 Share my findings | | |
