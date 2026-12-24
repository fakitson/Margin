# Work on Margin on your computer

Cloud and computer, same Margin. GitHub keeps them in sync.

## Set up (once)

Need: [Node.js](https://nodejs.org) and [Git](https://git-scm.com).

```bash
curl -fsSL https://raw.githubusercontent.com/fakitson/Margin/main/scripts/setup-local.sh | bash
```

That clones Margin, installs the test browser and runs a quick check.

Then in Chrome: `chrome://extensions` → **Developer mode** → **Load unpacked** → pick the `Margin` folder.

## Every day

1. **Get the latest:** `git pull`
2. **Edit** a file. Click ↻ on Margin in `chrome://extensions`. Open chats update by themselves.
3. **Check:** `npm run test:fast` (all tests: `npm test`, Linux only for the last two).
4. **Save to GitHub:** on your own branch, never straight on `main`.

```bash
git checkout -b my-change
git add -A && git commit -m "What changed"
git push -u origin my-change
```

Then open a pull request on GitHub. Cloud sessions see it right away.

## Claude on your computer

```bash
npm install -g @anthropic-ai/claude-code
cd Margin && claude
```

Same rules as the cloud: it reads `CLAUDE.md` first.

## Picking up cloud work

A cloud session pushes to a branch like `claude/…`. To get it:

```bash
git fetch && git checkout claude/branch-name
```
