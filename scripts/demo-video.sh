#!/bin/sh
# Turns test/out/demo-raw.webm (from `node test/demo.mjs`) into the README demo:
# title card, part A (claude.ai), part B (any website), end card, each a little faster
# than real time, joined with short crossfades.
# Writes docs/demo.mp4 (sharp, for the website) and docs/demo.gif (for the README).
set -e
cd "$(dirname "$0")/.."
o=test/out
m() { node -e "const m=require('./$o/demo-marks.json');console.log(m.find(x=>x[0]=='$1')[1])"; }
a0=$(m a-start); a1=$(m a-end); b0=$(m b-start); b1=$(m b-end)
speed=1.3
intro=1.8; outro=3.0; fade=0.35
# where each crossfade starts, on the joined timeline
calc() { node -e "console.log(($1).toFixed(3))"; }
la=$(calc "($a1 - $a0) / $speed"); lb=$(calc "($b1 - $b0) / $speed")
o1=$(calc "$intro - $fade")
o2=$(calc "$o1 + $la - $fade")
o3=$(calc "$o2 + $lb - $fade")
ffmpeg -v error -y \
  -loop 1 -t $intro -framerate 30 -i $o/demo-intro.png \
  -i $o/demo-raw.webm \
  -loop 1 -t $outro -framerate 30 -i $o/demo-outro.png \
  -filter_complex "
    [0]format=yuv420p,setsar=1,fps=30[i];
    [1]trim=start=$a0:end=$a1,setpts=(PTS-STARTPTS)/$speed,fps=30,format=yuv420p,setsar=1[a];
    [1]trim=start=$b0:end=$b1,setpts=(PTS-STARTPTS)/$speed,fps=30,format=yuv420p,setsar=1[b];
    [2]format=yuv420p,setsar=1,fps=30[e];
    [i][a]xfade=transition=fade:duration=$fade:offset=$o1[ia];
    [ia][b]xfade=transition=fade:duration=$fade:offset=$o2[iab];
    [iab][e]xfade=transition=fade:duration=$fade:offset=$o3[v]" \
  -map "[v]" -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -movflags +faststart docs/demo.mp4
# README GIF: smaller and lighter (GitHub shows it inline; big GIFs load slowly)
ffmpeg -v error -y -i docs/demo.mp4 -vf "fps=15,scale=900:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=none:diff_mode=rectangle" docs/demo.gif
ls -lh docs/demo.mp4 docs/demo.gif
