<div align="center">

<img src="icons/128.png" width="128" alt="Margin logo: pixel-art lines, the middle one leading into a little note">

# Margin

## Less prompting. More focus.

**Double-click a line. Get a quick answer right beside it.**

Chats with Claude, ChatGPT and Gemini are one endless scroll.<br>
Margin puts a short answer next to the line you're stuck on, so you never lose your place.

<a href="https://github.com/fakitson/margin/releases/latest/download/margin.zip"><b>⬇ Download (free)</b></a> · <a href="#install">Install in 30 s</a> · <a href="https://fakitson.github.io/Margin/">Website</a>

<img src="docs/demo.gif" alt="Margin demo: asking about one line in the chat itself means endless scrolling; with Margin you double-click the line, press Enter, and a short answer appears right beside it. The same on another line, and on Wikipedia." width="900">

<a href="https://github.com/fakitson/margin/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/fakitson/margin?color=c8461b&label=version"></a>
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-6b665b"></a>
<a href="https://github.com/fakitson/margin/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/fakitson/margin?style=social"></a>

</div>

## The problem

You're reading a long answer and line 6 makes no sense. So you ask, and 40 new lines land at the bottom of the chat. You scroll down to read them, then back up to line 6. A few questions later the chat is a mile long, the answer you want is somewhere in it, and you've forgotten what you were reading.

## The fix

1. **Double-click the line.** A sentence, an equation, a bit of code.
2. **Press Enter,** or type your question first.
3. **Read the answer right beside it,** in a sentence or two. It stays next to its line, so you always find it again.

That's it. Margin knows the rest of the chat, so you never have to explain which bit you mean. And your chat doesn't get a single line longer.

### More, if you want it

You never have to touch any of this.

- **Keep asking** in the note: tap *Simpler* or *More detail*, or type whatever you like. For only a few words, select them and click **✎ Ask Margin**.
- **On any website:** the same double-click on Wikipedia, the news or a job ad, on a line or on a picture. One switch in Settings.
- **All your notes in one place:** a list in every chat, and one page with every note from every AI, in folders by subject, with search.
- **Study mode:** one switch for exam season. Mark notes red to green, get tested on them, turn them into flashcards or session notes, and print a study sheet that starts with where you got stuck.
- **Longer answers:** notes are brief. Settings has *Normal* and *Detailed* if you'd rather read more.
- **A backup:** your notes follow you to your other computers and, if you like, into a folder of plain text files.

## Who it's for

- **Anyone who asks an AI more than one question,** about anything from code to contracts.
- **Students** above all: derivations, proofs and problem sets are where line 6 makes no sense most often.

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

**Is it safe?** Yes. Margin has no server, so we never see your chats or notes. Your questions only go to the AI you already use.

Don't trust us? The code is public. Ask your AI to check it.

## Honest small print

- **It uses the sites' own pages, not an official API.** If a site changes its layout, Margin can break until it's fixed. [Tell us](../../issues/new/choose) and it usually gets fixed fast.
- **Questions count toward your normal usage**, the same as typing them yourself.
- **Margin asks in side chats, out of your way.** On Claude they're incognito, which keeps them out of your chat list; inside a Project they share one chat there, "✎ Margin notes", so they can use the Project's files. On ChatGPT they're temporary, unless you'd rather keep them. On Gemini every note is saved in your history. On ChatGPT and Gemini, Margin works in a background tab next to yours. ChatGPT only takes real key presses, so Margin presses Enter there for real; Chrome shows "Margin started debugging this browser" for a second when it does (that's the "debugger" permission, used for nothing else).
- **On websites, Margin sends the line you double-click or the text you highlight**, the page's text around it (so the answer fits the page), and the page's title and address (minus anything after `?`), and only when you ask. A picture itself is sent only when you ask about that picture (otherwise only its caption and description go along, as text). On banking, payment and sign-in pages it sends only the paragraph, never the rest of the page, and never a picture. It goes to your own assistant: Claude answers from a claude.ai tab (yours, or a background one Margin opens). Your browser will warn that Margin can "read and change data on websites"; that's what it takes to see which line you double-click, and it's off until you say yes.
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
     ├─ a question box when you double-click a line, "Ask Margin" when you highlight text
     ├─ sends that text + its paragraph + the page's text, headings and facts to background.js
     │    Claude:  a claude.ai tab asks claude.ai's web API (src/claude-proxy.js)
     │    ChatGPT / Gemini / fallback: a background tab, typed like you would
     └─ notes saved per page, re-found by their text when you come back
```

- `src/content.js` is the UI, `src/md.js` draws the answers. `src/claude-api.js` handles Claude. `src/helper.js` and `src/background.js` run the background tab. `src/notes-bar.js` is the notes list. `src/page.js` and `src/claude-proxy.js` are Margin on other websites. `src/vault.js` keeps notes safe (sync and the backup folder).
- `npm test` runs end-to-end tests in real Chromium against offline copies of each site. `npm run build` makes the zips.
- `node test/demo.mjs && sh scripts/demo-video.sh` re-records the demo (`node test/demo-cards.mjs` instead changes only the words around it), and `npm run icons` redraws the logo.

PRs welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Thanks to [@Kopamed](https://github.com/Kopamed) for the ChatGPT fixes. What's new: [CHANGELOG.md](CHANGELOG.md).

</details>

---

<div align="center">

If Margin saves you some scrolling, a ⭐ helps other people find it.<br>
[Share on X](https://twitter.com/intent/tweet?text=Long%20AI%20chats%20are%20one%20endless%20scroll.%20This%20free%20extension%20puts%20a%20quick%20answer%20right%20beside%20the%20line%20you%27re%20stuck%20on%3A&url=https%3A%2F%2Fgithub.com%2Ffakitson%2Fmargin) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Ffakitson%2Fmargin&title=Margin%3A%20double-click%20a%20line%20of%20a%20Claude%2FChatGPT%2FGemini%20answer%20and%20get%20a%20quick%20answer%20right%20beside%20it)

MIT license. Bundles [KaTeX](https://katex.org).

</div>
