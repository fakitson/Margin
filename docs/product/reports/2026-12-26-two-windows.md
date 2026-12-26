# Two windows on one website (Dec 26)

One check failed about one time in six, also on v1.5.2. Not bad luck: a real fault.

- **The other window took the answer over**, and closing it held the answer up for 10 seconds. Fixed.
- **Margin opened Claude, then waited for its chat box**, which it doesn't need on websites. Now it asks right away.
- **A question that failed was asked twice.** Fixed.
- **You reload claude.ai while it answers:** the note hung for 3 minutes. Now it's asked again by itself.
- **Delete, then Undo, could lose a note** still waiting for its answer. Fixed.

Two rounds with other agents: they found the last three, and a fault in my own first fix (it asked while Claude was still checking your browser).

Each has a check in `e2e-web-kept`. **Left:** two windows, both offline: a waiting question may go out twice.

Not tried on the real Claude ([#35](https://github.com/fakitson/margin/issues/35)).
