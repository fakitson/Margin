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
# The short one for phones (after `node test/demo.mjs --tall`): no title card, straight to the point.
# Writes docs/demo-tall.mp4 and .gif, and the picture shown before it plays.
if [ "$1" = tall ]; then
  graph=$(node -e "
const { parts } = require('./$o/demo-tall-marks.json');
const speed = $speed, fade = $fade;
const f = [];
let len = 0;
parts.forEach(([[a, b]], i) => {
  f.push('[0]trim=start=' + a + ':end=' + b + ',crop=1080:1920:0:0,setpts=(PTS-STARTPTS)/' + speed + ',fps=30,format=gbrp,setsar=1,settb=1/30[s' + i + ']');
  if (i) f.push('[j' + (i - 1) + '][s' + i + ']xfade=transition=fade:duration=' + fade + ':offset=' + (len - fade).toFixed(3) + '[j' + i + ']');
  else f.push('[s0]null[j0]');
  len += (b - a) / speed - (i ? fade : 0);
});
f.push('[1]format=gbrp,setsar=1,fps=30,settb=1/30[end]', '[j' + (parts.length - 1) + '][end]xfade=transition=fade:duration=' + fade + ':offset=' + (len - fade).toFixed(3) + ',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[mp4]');
console.log(f.join(';'));
")
  ffmpeg -v error -y -f concat -i $o/demo-tall-frames/list.txt -loop 1 -t 2.4 -framerate 30 -i $o/demo-tall-outro.png -filter_complex "$graph" \
    -map "[mp4]" -c:v libx264 -preset slow -crf 21 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart docs/demo-tall.mp4
  # for the README on a phone, and the pictures shown until a video plays
  ffmpeg -v error -y -i docs/demo-tall.mp4 -vf "fps=10,scale=400:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" docs/demo-tall.gif
  ffmpeg -v error -y -ss 9.6 -i docs/demo-tall.mp4 -frames:v 1 -vf scale=720:-1 -q:v 4 docs/demo-tall-poster.jpg
  ls -lh docs/demo-tall.*
  exit
fi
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
ffmpeg -v error -y -ss 16.5 -i docs/demo.mp4 -frames:v 1 -q:v 4 docs/demo-poster.jpg
ls -lh docs/demo.mp4 docs/demo.gif
