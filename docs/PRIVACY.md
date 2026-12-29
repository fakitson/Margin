# What Margin sees and sends

**Nothing until you ask. Then only to your own AI.** There's no Margin server.

| You… | Margin sends | To |
| --- | --- | --- |
| ask in a chat | your question, the line, the chat so far | the same AI, in a side chat |
| ask on a website | your question, the line or picture, the page's text, title and address (nothing after `?`) | the AI you picked |
| ask on a bank, payment or sign-in page (only by right-click) | your question, that paragraph, the page's title and address. Never its text, never a picture | the AI you picked |
| ask on a PDF | your question, the line, the PDF's text (a long one: the pages that matter for your line), its title and address (nothing after `?`), a picture of the slide or page you're asking on, what you asked on this PDF before. Never the file | the AI you picked |
| copy a link to your notes | nothing. The notes are inside the link: whoever has the link can read them | nobody |
| do nothing | "Is there a new version?", twice a day | GitHub |

## Where the side chats go

- **Claude:** an incognito chat, so it stays out of your list. In a Project: one chat there, "✎ Margin notes".
- **ChatGPT:** a temporary chat. In a project, or if you switch it on: a saved one.
- **Gemini:** a new chat, saved in your Gemini activity.

ChatGPT and Gemini answer in a background tab next to yours.

**PDFs:** with a Claude or ChatGPT project open in a tab, your question is asked in there (Claude: with the end of the chat you have open). The question box says so, ✕ leaves it out.

**Your main chat:** your new notes go along with your next message there. You see it before you send, ✕ leaves them out, and Settings can switch it off.

**Long chats:** the page holds only a part of them. So on Claude and ChatGPT, Margin reads the chat from the site itself, the way the page does, with your own login. That login is never saved and never sent anywhere else.

## Where your notes go

They're saved in your browser. With sync on, they follow your browser login (Chrome or Edge) to your other computers, newest first: browsers give extensions only 100 KB for that. Settings can also keep a copy in a folder, as plain text files.

**Private windows:** Margin is off there unless you allow it. If you do, notes on websites live in the open page only. Nothing is saved.

## What the browser asks

- **"Read and change data on websites":** to see which line you double-click. Only if you switch on *Any website*.
- **"Allow access to file URLs":** only for PDFs on your computer. Without it, you pick the file yourself.
- **"Debugger":** ChatGPT only takes real key presses, so Margin presses Enter for real, in its own tab. Chrome shows *"Margin started debugging this browser"* for a second. It's used for nothing else.
