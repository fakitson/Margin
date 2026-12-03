#!/bin/sh
# Turns test/out/demo-raw.webm (from `node test/demo.mjs`) into the README demo:
# title card, then each stretch demo.mjs marked (claude.ai, ChatGPT, any website, your
# notes), then the end card, each a little faster than real time, joined with short crossfades.
# Writes docs/demo.mp4 (sharp, for the website) and docs/demo.gif (for the README).
set -e
cd "$(dirname "$0")/.."
o=test/out
speed=1.3
intro=1.8; outro=3.0; fade=0.35
# The ffmpeg inputs and filter graph, worked out from the marks.
graph=$(node -e "
const { parts } = require('./$o/demo-marks.json');
const speed = $speed, fade = $fade, intro = $intro;
const f = ['[0]format=yuv420p,setsar=1,fps=30,settb=1/30[s0]'];
const lens = [];
parts.forEach((stretches, i) => {
  const names = stretches.map(([a, b], j) => {
    f.push('[1]trim=start=' + a + ':end=' + b + ',setpts=(PTS-STARTPTS)/' + speed + ',fps=30,format=yuv420p,setsar=1[p' + i + '_' + j + ']');
    return '[p' + i + '_' + j + ']';
  });
  f.push(names.length > 1 ? names.join('') + 'concat=n=' + names.length + ':v=1:a=0,fps=30,settb=1/30[s' + (i + 1) + ']' : names[0] + 'settb=1/30[s' + (i + 1) + ']');
  lens.push(stretches.reduce((t, [a, b]) => t + (b - a) / speed, 0));
});
const n = parts.length + 1;
f.push('[2]format=yuv420p,setsar=1,fps=30,settb=1/30[s' + n + ']');
// each crossfade starts where the joined video so far ends, minus the fade
let len = intro, prev = 's0';
for (let i = 1; i <= n; i++) {
  const out = i === n ? 'v' : 'j' + i;
  f.push('[' + prev + '][s' + i + ']xfade=transition=fade:duration=' + fade + ':offset=' + (len - fade).toFixed(3) + '[' + out + ']');
  if (i < n) len += lens[i - 1] - fade;
  prev = out;
}
console.log(f.join(';'));
")
ffmpeg -v error -y \
  -loop 1 -t $intro -framerate 30 -i $o/demo-intro.png \
  -i $o/demo-raw.webm \
  -loop 1 -t $outro -framerate 30 -i $o/demo-outro.png \
  -filter_complex "$graph" \
  -map "[v]" -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -movflags +faststart docs/demo.mp4
# README GIF: smaller and lighter (GitHub shows it inline; big GIFs load slowly)
ffmpeg -v error -y -i docs/demo.mp4 -vf "fps=12,scale=900:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=none:diff_mode=rectangle" docs/demo.gif
ls -lh docs/demo.mp4 docs/demo.gif
