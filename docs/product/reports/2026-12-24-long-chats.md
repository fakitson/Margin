# Long chats: does a note get what it needs? (Dec 24)

The goal: a note is as good as asking in the main chat. In long chats it wasn't.

## What was wrong

- **The sites changed.** Claude, ChatGPT and Gemini now keep only the messages near the screen in the page. ChatGPT opens a long chat with just the last ten or so.
- **The wrong answer was marked.** Margin counted from the end of the page. Scrolled up in a long chat, "the answer I'm asking about" was another one.
- **ChatGPT got only what was on the screen.** Everything else you had said was missing.
- **A chat too long to send was cut:** the messages next to your line went along, what you had said long before didn't.

## What it does now

Reads the whole chat (Claude and ChatGPT: from the site itself; Gemini: all that the page has shown so far). Finds your answer by its id or its words. Too long? It picks the passages about your question, from anywhere in the chat.

## Before and after

**Was what the answer needs in there?** Five chats (beams, statistics, a booking app, a sales report, a machine-learning model), three of them in two lengths: 116 to 344 messages. 47 questions like "what was Φ again?" or "wasn't it 3 for guests?".

| | Before | Now |
| --- | --- | --- |
| ChatGPT, Gemini | 14 of 47 | **47 of 47** |
| Claude | 31 of 47 | **47 of 47** |

Two of the chats were written after the picking was done: 10 of their 11 questions were right at the first try. The last one led to one more change (keep more of how a chat began).

**Real answers.** Six of those questions went to a fresh Claude, exactly as Margin types them into ChatGPT, old and new. It didn't know which was which.

| Asked | Before | Now |
| --- | --- | --- |
| "Why plus? I'd have written minus" (you had set another sign rule for your class) | "You're right, it should be −21.6" ✗ | "Your class counts hogging as positive, and you asked me to stick to that" ✓ |
| "Why not? 0.021 is below 0.05" (six tests share the 5 %) | "With three clinics you'd need p < 0.017" ✗ | "You're running six tests, the bar is 0.0083" ✓ |
| "Three strikes within what time?" (you had said 60 days) | "I'd suggest 90 days" ✗ | "Within 60 days" ✓ |
| "How can that be?" (fewer items sold, same takings) | A guess about shop 9 ✗ | "Refunds still count in takings, not as items sold" ✓ |
| "Why 30, we measure 31?" | Right, half the reason | Right, with the reason ✓ |
| "How do I get the 61?" | ✓ | ✓ |

Before, four of six were wrong, and they sounded sure.

## Honest limits

- That's a stand-in for the real sites. ChatGPT's own copy couldn't be tried on the real chatgpt.com. If it can't be read, Margin uses what the page has shown, so scrolling up helps.
- **Gemini has no copy** Margin can read. It knows what you've seen of the chat since you opened it.
- The picking goes by words. A question that shares no word with what it needs can still miss.

## Checks

`unit-context` (with 16,000 made-up scrolls and jumps through a chat), `unit-chatgpt-api`, `e2e-context` (all three sites; 9 of its 18 checks fail on the old code).
