#!/usr/bin/env bash
# Sets up Margin on your own computer (Mac or Linux).
# Run it from anywhere: bash setup-local.sh
# It clones Margin if needed, then installs what the tests use.
set -e

say() { printf "\n\033[1m%s\033[0m\n" "$1"; }

for tool in git node npm; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Missing: $tool. Install Node.js (nodejs.org) and Git (git-scm.com), then run this again."
    exit 1
  fi
done

# Inside the Margin folder already? Use it. Otherwise clone next to where you are.
if [ -f manifest.json ] && grep -q '"Margin"' manifest.json 2>/dev/null; then
  dir="$(pwd)"
elif [ -f "$(dirname "$0")/../manifest.json" ]; then
  dir="$(cd "$(dirname "$0")/.." && pwd)"
else
  say "Getting Margin…"
  git clone https://github.com/fakitson/Margin.git
  dir="$(pwd)/Margin"
fi
cd "$dir"

say "Updating…"
git pull --ff-only || echo "(Couldn't pull: you have local changes or are on your own branch. That's fine.)"

say "Installing the test browser…"
npm install --no-save playwright
npx playwright install chromium

say "Quick check…"
npm run test:fast

say "Done. Margin is in: $dir"
cat <<EOF

Next:
  1. Chrome → chrome://extensions → Developer mode → Load unpacked → pick that folder.
  2. Edit a file, click ↻ on Margin. Done.
  3. Want Claude to help here too?  npm install -g @anthropic-ai/claude-code  then run  claude  in that folder.

More: docs/WORK_LOCALLY.md
EOF
