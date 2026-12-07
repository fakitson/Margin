<div align="center">

<img src="icons/128.png" width="128" alt="Margin logo: pixel-art lines, the middle one leading into a little note">

# Margin

**Less prompting, more focus.**

### Stuck on one line? Double-click it.

Ask Claude, ChatGPT or Gemini about **just that line** and get a short answer in the margin, not another wall of text.
Now on **any website** too: highlight it, ask it, done.

<a href="https://github.com/fakitson/margin/releases/latest/download/margin.zip"><b>⬇ Download (free)</b></a> · <a href="#install">Install in 30 s</a> · <a href="https://fakitson.github.io/margin/">Website</a>

<img src="docs/demo.gif" alt="Margin demo: double-click a line of a Claude answer and ask about it, tap Why? on another line, select words and Ask Margin, mark notes red to green, open the notes list, do the same on ChatGPT, highlight text on a news site and ask, tap Summarise beside the headline, and turn on sync and a backup folder" width="900">

<a href="https://github.com/fakitson/margin/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/fakitson/margin?color=c8461b&label=version"></a>
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-6b665b"></a>
<a href="https://github.com/fakitson/margin/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/fakitson/margin?style=social"></a>

</div>

## Why

The AI gives you 40 lines and line 6 makes no sense. In a normal chat you'd paste it back, explain which bit you mean, and get *another* 40 lines. Margin lets you ask about line 6 right where it is.

## What you can do

- **Double-click any line** of an answer (an equation, a sentence, some code) and ask. The answer appears right beside that line, and your place in the chat stays put.
- **Select a few words** and click **✎ Ask Margin**.
- **Follow up** inside the note, or tap *Simpler* or *More detail*. Tap 📌 to keep a note on screen as you scroll.
- **Test me:** under an answer worth checking, tap *Test me* for one quick multiple-choice question about what you asked. Tap your answer; get it right and the note turns green. Each new question fits how you're doing: right answers make the next one harder, and "give me another one" gets you a fresh question.
- **It remembers what you find hard:** a new note knows which of your notes you struggled with, in this chat and your others on the same subject, and makes the link when your question connects to one.
- **Study sheet:** one tap in your notes list puts a chat's notes on one printable page. Margin works out by itself **where you got stuck** (you kept asking about it, said you didn't get it, got a test wrong) and puts that first, then the **★ key ideas**, judged from the whole conversation. Print it, or save it as a PDF. A study session or a folder has one too, on your notes page, with its notes from every chat.
- **Share my findings:** **Share** in a chat's notes list turns your notes into a short summary for your groupmates: for each, the line, your question and the key part of the answer. Untick what's private, then paste it in your group chat or a document, save it as Markdown, or print it. A study session or a folder can be shared the same way from your notes page.
- **All your notes, in folders:** *Your notes* in Margin's menu opens one page with every note from every chat on Claude, ChatGPT, Gemini and websites, in folders by subject, with search. Move a note or rename a folder whenever you like, or type your courses (**Sort my notes into…** *Thermodynamics, Microeconomics, Dynamics*) and the AI sorts them all in one go; you see the result before anything changes.
- **Study sessions:** name what you're working on (*Thermo Chapter 5*) and every note you make, in any chat on any AI, comes together. When it ends, **Make session notes** turns them into one page to revise from: key ideas, each topic in order, where you got stuck explained again, and questions to check yourself.
- **No clutter:** Margin asks in a few side chats, not a new chat each time. Settings → Claude tidies away leftovers from older versions in one tap.
- **Your notes stay:** still there tomorrow and on your other computers, and in a backup folder as plain text if you like.

Every note knows the whole conversation, so it answers in context.

### More, if you want it (Settings)

- **Study tools,** each one its own switch, all off until you turn it on: notes you colour from red to green; *Revise*, which brings your Test me questions back, spaced out over days; and flashcards in one tap for Anki, the free flashcard app, with the steps to open them.
- **Any website:** highlight text on any page, or double-click a word you don't know, and ask Margin. It reads the whole page, so it knows what it is (a news story, a job ad, a recipe) and which section you're in. One tap summarises what you're reading, and the button names it: *Summarise this article*, *…this email*, *…this recipe*. Formulas are typeset, as in the chats. Off until you turn it on.
- **Pictures too:** on a website, double-click any picture (a photo, a chart, a diagram) to ask about it. The AI sees the picture itself.

## Who it's for

- **Students** working through derivations, proofs and problem sets with an AI.
- **Anyone with a question** about one line of a long answer, in any subject, from code to contracts.

## Where it works

| ✅ Works | ❌ Doesn't |
| --- | --- |
| **claude.ai**, including Projects and Claude Code on the web | The Claude, ChatGPT and Gemini **desktop and phone apps** |
| **chatgpt.com** | Safari |
| **gemini.google.com** | |
| **Any website**, if you turn it on in Settings | Banking, payment and sign-in pages, on purpose |
| Chrome, Edge, Brave, Arc. Firefox is experimental. | |

It works in any chat, on any subject. You use your own login and subscription, with no API key, no account and no server.

## Install

1. [**Download margin.zip**](https://github.com/fakitson/margin/releases/latest/download/margin.zip) and unzip it.
2. Open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked** and pick the folder.
3. Open a chat and double-click any line of an answer. That's the whole setup.

Margin tells you when there's an update. To update, unzip the new version over the old folder and click ↻ on the extensions page. It isn't in the Chrome Web Store yet.

## Honest small print

- **It uses the sites' own pages, not an official API.** If a site changes its layout, Margin can break until it's fixed. [Tell us](../../issues/new/choose) and it usually gets fixed fast.
- **Questions count toward your normal usage**, the same as typing them yourself.
- **Side chats go to your history.** On Claude, all your notes share one side chat, "✎ Margin notes" (one per Project), each note its own branch; while it's busy answering, a spare ("✎ Margin notes 2") takes the next question. On Gemini, every note is saved. On ChatGPT side chats are temporary by default. On ChatGPT and Gemini, Margin works in a background tab next to yours. ChatGPT only takes real key presses, so Margin presses Enter there for real; Chrome shows "Margin started debugging this browser" for a second when it does (that's the "debugger" permission, used for nothing else).
- **On websites, Margin sends what you highlight**, the page's text around it (so the answer fits the page), and the page's title and address (minus anything after `?`), and only when you tap Ask. A picture itself is sent only when you ask about that picture (otherwise only its caption and description go along, as text). On banking, payment and sign-in pages it sends only the paragraph, never the rest of the page, and never a picture. It goes to your own assistant: Claude answers from a claude.ai tab (yours, or a background one Margin opens). Your browser will warn that Margin can "read and change data on websites"; that's what it takes to see a highlight, and it's off until you say yes.
- **Your notes stay yours.** They're saved in this browser and follow your browser login (Chrome or Edge sync) to your other computers, like bookmarks. Browsers give extensions only 100 KB for that, so your newest notes sync first. Turn it off in Settings. Want a copy you can hold? Pick a **backup folder** in Settings and Margin keeps it filled with plain `.md` files, sorted red, amber, green and by subject.
- Not affiliated with Anthropic, OpenAI or Google.

<details>
<summary><b>For developers</b></summary>

```
your chat tab
 ├─ the chat you're reading       (untouched)
 └─ Margin (content script)
     ├─ highlights the line under your mouse
     ├─ sends your question + the whole chat + that line
     │    Claude:  claude.ai's own web endpoints, with your session
     │    ChatGPT / Gemini: a background tab of the site, typed like you would
     └─ streams the answer into a note tied to that line

any other website
 └─ src/page.js (only if you allowed it, or after right-click → Ask Margin)
     ├─ "Ask Margin" when you highlight text
     ├─ sends the highlight + its paragraph + the page's text, headings and facts to background.js
     │    Claude:  a claude.ai tab asks claude.ai's web API (src/claude-proxy.js)
     │    ChatGPT / Gemini / fallback: a background tab, typed like you would
     └─ notes saved per page, re-found by their text when you come back
```

- `src/content.js` is the UI. `src/claude-api.js` handles Claude. `src/helper.js` and `src/background.js` run the background tab. `src/notes-bar.js` is the notes list. `src/page.js` and `src/claude-proxy.js` are Margin on other websites. `src/vault.js` keeps notes safe (sync and the backup folder).
- `npm test` runs end-to-end tests in real Chromium against offline copies of each site. `npm run build` makes the zips.
- `node test/demo.mjs && sh scripts/demo-video.sh` re-records the demo, and `npm run icons` redraws the logo.

PRs welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Thanks to [@Kopamed](https://github.com/Kopamed) for the ChatGPT fixes. What's new: [CHANGELOG.md](CHANGELOG.md).

</details>

---

<div align="center">

If Margin saves you in exam season, a ⭐ helps other students find it.<br>
[Share on X](https://twitter.com/intent/tweet?text=Double-click%20any%20line%20of%20a%20Claude%2C%20ChatGPT%20or%20Gemini%20answer%20to%20ask%20about%20just%20that%20line.%20Free%20extension%20for%20studying%3A&url=https%3A%2F%2Fgithub.com%2Ffakitson%2Fmargin) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Ffakitson%2Fmargin&title=Margin%3A%20double-click%20a%20line%20of%20a%20Claude%2FChatGPT%2FGemini%20answer%20to%20ask%20about%20just%20that%20line)

MIT license. Bundles [KaTeX](https://katex.org).

</div>
