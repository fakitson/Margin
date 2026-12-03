#!/bin/sh
# Turns test/out/demo-raw.webm (from `node test/demo.mjs`) into the README demo:
# title card, the demo a little faster than real time, end card.
# Writes docs/demo.mp4 (sharp, for the website) and docs/demo.gif (for the README).
set -e
cd "$(dirname "$0")/.."
o=test/out
start=$(node -e 'const m=require("./test/out/demo-marks.json");console.log(m.find(x=>x[0]=="start")[1])')
end=$(node -e 'const m=require("./test/out/demo-marks.json");console.log(m.find(x=>x[0]=="end")[1])')
speed=1.2
ffmpeg -v error -y \
  -loop 1 -t 2.4 -framerate 30 -i $o/demo-intro.png \
  -ss "$start" -to "$end" -i $o/demo-raw.webm \
  -loop 1 -t 3.6 -framerate 30 -i $o/demo-outro.png \
  -filter_complex "
    [0]format=yuv420p,setsar=1,fps=30[a];
    [1]setpts=(PTS-STARTPTS)/$speed,fps=30,format=yuv420p,setsar=1[b];
    [2]format=yuv420p,setsar=1,fps=30[c];
    [a][b]xfade=transition=fade:duration=0.5:offset=1.9[ab];
    [ab][c]xfade=transition=fade:duration=0.6:offset=$(node -e "console.log((1.9 + ($end - $start) / $speed - 0.6).toFixed(2))")[v]" \
  -map "[v]" -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -movflags +faststart docs/demo.mp4
ffmpeg -v error -y -i docs/demo.mp4 -vf "fps=20,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=96:stats_mode=diff[p];[s1][p]paletteuse=dither=none:diff_mode=rectangle" docs/demo.gif
ls -lh docs/demo.mp4 docs/demo.gif
