# Batch 1: feed it back to the main chat (plan)

Steps 1-3 in `IDEAS.md`. Built by Claude Code, Dec 6.

## 2. Send to chat (the core)

- **Who's stuck.** A note counts as stuck when `MarginStudy.struggle(n).stuck` (src/study.js): it's red, or you said you didn't get it, kept asking your own questions, or got a Test me wrong. Notes you marked Got it are left out. Colours are not needed.
- **Where.** One button, **Send to chat**, in the top row of the notes list, next to *Revise*. It shows only when there's something stuck, with the count beside it ("Stuck on 3"). It replaces the Focus section's *Ask the chat*, so there's one place for it. The `.md ↓` file moves beside it and uses the same notes.
- **What lands in the chat box.** A ready prompt, not sent: "Here's what I got stuck on… Plan my revision around it", then one block per note in reading order: the title, the line it's on, what you asked, *why* it's hard for you (in your words), the test answers you got wrong with the right one, and the last thing you were told. You check it and press Send.
- **After.** The notes remember they were sent (the button becomes *Send again*); with Colours on, the Focus section still offers *All got it ✓*.

## 1. Topics in the notes list

- **Where topics come from.** Each first answer already carries "Subject:" (a broad field). It now also carries "Topic:" (1-4 words, e.g. *Double integrals*). The prompt offers the topics this chat already has, so the same thing keeps the same name. A note keeps its first topic.
- **How it looks.** Rows on the same topic sit together, in the order the topics first came up, under a small muted label. Labels show only once a chat has two or more topics; one topic or none, the list looks exactly as today. With Colours on, this happens inside each colour section. Notes without a topic (older ones) come last under *Other*.
- **Per topic.** A topic with stuck notes has a small *Send* on its label: Send to chat for that topic only.
- Search hides a topic's label when none of its notes match.

## 3. Use your data

- Send to chat carries every signal Margin has: why it's hard, what you got wrong, what you were already told (so the chat builds on it rather than repeating it).
- A skipped Test me isn't a signal of struggle (step 6).
- Later: tell the AI the note's topic in follow-ups, and use topics for "stuck in other chats on this topic".

## Checks

- e2e-bar: topic labels appear only with 2+ topics; per-topic and global Send fire the right action; search hides empty labels.
- e2e: with Colours off, a note where you said "I don't get it" twice gets Send to chat; the box holds the prompt with the why; nothing is sent; the "Topic:" line never shows in the note.
- unit: the Topic line is taken off the answer (and held back while streaming).
