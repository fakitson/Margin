<div align="center">

<img src="icons/128.png" width="128" alt="Margin logo: pixel-art lines, the middle one leading into a little note">

# Margin

## Less prompting. More focus.

**Double-click a line. Get a quick answer right beside it.**

For Claude, ChatGPT, Gemini and any website.

<a href="https://github.com/fakitson/margin/releases/latest/download/margin.zip"><b>⬇ Download (free)</b></a> · <a href="#install">Install in 30 s</a> · <a href="https://fakitson.github.io/Margin/">Website</a>

<picture><source media="(max-width: 600px)" srcset="docs/demo-tall.gif"><img src="docs/demo.gif" alt="Margin demo: asking about one line in the chat itself means endless scrolling; with Margin you double-click the line, press Enter, and a short answer appears right beside it. The same on another line, and on Wikipedia." width="900"></picture>

<a href="https://github.com/fakitson/margin/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/fakitson/margin?color=c8461b&label=version"></a>
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-6b665b"></a>
<a href="https://github.com/fakitson/margin/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/fakitson/margin?style=social"></a>

</div>

## The problem

AI chats are one endless scroll. You ask about line 6. The answer lands 40 lines down. A few questions later, you're lost.

## The fix

1. **Double-click** the line you're stuck on.
2. **Press Enter,** or type your question.
3. **Read the answer** right beside it.

That's it. Your chat doesn't get a single line longer.

## Install

1. [**Download margin.zip**](https://github.com/fakitson/margin/releases/latest/download/margin.zip) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the folder.
3. Open a chat. Double-click a line.

<img src="docs/install.png" width="620" alt="The extensions page: 1. the Developer mode switch, top right. 2. The Load unpacked button, top left.">

Keep the folder: your browser runs Margin from there.

No account, no API key. Margin uses your own Claude, ChatGPT or Gemini login.

**New version?** Margin tells you. Unzip it over the old folder and click ↻ on the extensions page.

**Is it safe?** Yes. Margin has no server, so we never see your chats or notes. Your questions only go to the AI you already use.

Don't trust us? The code is public. Ask your AI to check it.

## Where it works

| ✅ Yes | ❌ No |
| --- | --- |
| claude.ai, chatgpt.com, gemini.google.com | The AIs' desktop and phone apps |
| Any website (one switch in Settings) | Bank, payment and sign-in pages |
| PDFs: press *Open with Margin* in the corner | Scanned pages |
| Chrome, Edge, Brave, Arc. Firefox: experimental | Safari |

## More, if you want it

- **Follow up** in the note: *Simpler*, *More detail*, or your own words. Or double-click a line of the answer.
- **Only a few words?** Select them, click **✎ Ask Margin**.
- **A picture, a graph, a table?** Point at it, press **Ask**. In PDFs and on websites.
- **All your notes** on one page, in folders, with search.
- **Study mode:** colours from red to green, quick tests, flashcards, a study sheet.

## Good to know

- **Your notes stay yours.** There's no Margin server. [What Margin sees and sends](docs/PRIVACY.md).
- **Questions count** toward your normal AI usage.
- **Broken?** [Tell us](../../issues/new/choose). When a site changes its page, Margin may need a fix.
- Not affiliated with Anthropic, OpenAI or Google.

[What's new](CHANGELOG.md) · [Help build Margin](CONTRIBUTING.md)

---

<div align="center">

Saved you some scrolling? A ⭐ helps others find Margin.<br>
[Share on X](https://twitter.com/intent/tweet?text=Long%20AI%20chats%20are%20one%20endless%20scroll.%20This%20free%20extension%20puts%20a%20quick%20answer%20right%20beside%20the%20line%20you%27re%20stuck%20on%3A&url=https%3A%2F%2Fgithub.com%2Ffakitson%2Fmargin) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Ffakitson%2Fmargin&title=Margin%3A%20double-click%20a%20line%20of%20a%20Claude%2FChatGPT%2FGemini%20answer%20and%20get%20a%20quick%20answer%20right%20beside%20it)

MIT license. Bundles [KaTeX](https://katex.org), with mhchem for chemistry, and [PDF.js](https://mozilla.github.io/pdf.js/). Thanks to [@Kopamed](https://github.com/Kopamed) for the ChatGPT fixes.

</div>
