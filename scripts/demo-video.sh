#!/bin/sh
# Turns test/out/demo-frames (from `node test/demo.mjs`) into the README demo:
# title card, then each stretch demo.mjs marked (the endless scroll, the same line with Margin,
# any website), then the end card, joined with short crossfades.
# Writes docs/demo.mp4 (sharp, for the website) and docs/demo.gif (for the README).
set -e
cd "$(dirname "$0")/.."
o=test/out
speed=1.12
intro=1.6; outro=3.0; fade=0.35
# The ffmpeg inputs and filter graph, worked out from the marks.
graph=$(node -e "
const { parts } = require('./$o/demo-marks.json');
const speed = $speed, fade = $fade, intro = $intro;
const f = ['[0]format=gbrp,setsar=1,fps=30,settb=1/30[s0]'];
const lens = [];
parts.forEach((stretches, i) => {
  const names = stretches.map(([a, b], j) => {
    f.push('[1]trim=start=' + a + ':end=' + b + ',crop=1600:900:0:0,setpts=(PTS-STARTPTS)/' + speed + ',fps=30,format=gbrp,setsar=1[p' + i + '_' + j + ']');
    return '[p' + i + '_' + j + ']';
  });
  f.push(names.length > 1 ? names.join('') + 'concat=n=' + names.length + ':v=1:a=0,fps=30,settb=1/30[s' + (i + 1) + ']' : names[0] + 'settb=1/30[s' + (i + 1) + ']');
  lens.push(stretches.reduce((t, [a, b]) => t + (b - a) / speed, 0));
});
const n = parts.length + 1;
f.push('[2]format=gbrp,setsar=1,fps=30,settb=1/30[s' + n + ']');
// each crossfade starts where the joined video so far ends, minus the fade
let len = intro, prev = 's0';
for (let i = 1; i <= n; i++) {
  const out = i === n ? 'v' : 'j' + i;
  f.push('[' + prev + '][s' + i + ']xfade=transition=fade:duration=' + fade + ':offset=' + (len - fade).toFixed(3) + '[' + out + ']');
  if (i < n) len += lens[i - 1] - fade;
  prev = out;
}
// the README GIF comes from the same pictures: smaller and lighter (GitHub shows it inline)
f.push('[v]split[sharp][small]', '[sharp]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[mp4]', '[small]fps=12,scale=900:-1:flags=lanczos,split[g0][g1]', '[g0]palettegen=max_colors=256:stats_mode=full[pal]', '[g1][pal]paletteuse=dither=none:diff_mode=rectangle[gif]');
console.log(f.join(';'));
")
ffmpeg -v error -y \
  -loop 1 -t $intro -framerate 30 -i $o/demo-intro.png \
  -f concat -i $o/demo-frames/list.txt \
  -loop 1 -t $outro -framerate 30 -i $o/demo-outro.png \
  -filter_complex "$graph" \
  -map "[mp4]" -c:v libx264 -preset slow -crf 21 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart docs/demo.mp4 \
  -map "[gif]" docs/demo.gif
ls -lh docs/demo.mp4 docs/demo.gif
