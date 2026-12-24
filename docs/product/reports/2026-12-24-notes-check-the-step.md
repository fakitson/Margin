# Notes check the step, and Brief has room for one (Dec 24)

The Product Owner asked for two changes to the note prompts:

1. "Stand by that answer and build on it; don't hedge or second-guess it" could make a note defend a mistake. Now the note checks the step you ask about. If it's wrong, the note says so first and gives the correction. If it's right, it builds on it with no hedging and no invented problems. It still never says "I can't see that chat" or "I can't verify that".
2. Brief stays under 40 words for simple questions. A step in a derivation, proof or calculation gets up to about 80 words to show why it follows.

Where: `INTRO` (chat notes and Claude Code notes) and `RULES_BY_LEN` / `FOLLOW_BY_LEN` in `src/content.js`, plus the Brief rule and `FOLLOW_BY_LEN` in `src/page.js` (web-page notes already said "if something looks wrong, say so").

## How it was tested

The exact prompt Margin sends (claude.ai, Brief), built from the old and the new code, on 21 real questions:

- **8 with a planted mistake:** product-rule sign, (x−2)(x+3), "at least one six = 4 × 1/6", ln(x+1) = ln x, "−0.3 is elastic", 17 × 23 = 381, d/dx sin 3x = cos 3x, £1000 at 5% for 2 years = £1100. The question is often just "why?", not "is this right?".
- **13 correct**, several that look wrong or where you push back: Monty Hall ("that can't be right?"), the 50% Bayes test ("is this wrong?"), 0.999… = 1, ln|x| for negative x, a median of 2 when the mean is 3.5.

Each prompt went to a fresh model with no hint that it was a test, in Sonnet and Haiku: 70 answers in all.

| | Old prompt | New prompt |
| --- | --- | --- |
| Mistake caught | 16 / 16 | 16 / 16 |
| Correction said first | 13 / 16 | **16 / 16** |
| Right answer doubted | 0 / 16 | **0 / 22** |

What changed: with the old prompt, Haiku explained the slip first and corrected it last ("…One correction: it's 391"), or only in passing. With the new one, every note opened with the correction. Neither version doubted a right answer, even when the student pushed back.

Length: simple questions stayed at 20 to 35 words. Derivation steps took 30 to 75 words, two or three short lines, under the 80-word limit.

Honest limit: these models caught every mistake even with the old wording, so the gain is in *how* the mistake is said (first, plainly), not in *whether* it's caught. Weaker models, or a long chat, may show more.

## Checks

- `test/e2e.mjs`: the prompt asks to check the step, put a real mistake first, invent nothing, and no longer says "Stand by that answer".
- `test/e2e-web.mjs`: Brief has the derivation-step allowance.
- `npm run test:unit` passes.
