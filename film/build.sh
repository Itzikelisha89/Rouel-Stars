#!/usr/bin/env bash
# בונה את הסרט "יד ימין, יד שמאל" מאפס:  bash film/build.sh [תיקיית-פלט]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$(realpath -m "${1:-$HERE/out}")"; mkdir -p "$OUT"
python3 "$HERE/make_audio.py" "$OUT"   # קריינות ודיאלוגים (edge-tts, עברית)
python3 "$HERE/timeline.py" "$OUT"     # ציר זמן משותף לתמונה ולסאונד
python3 "$HERE/mix.py" "$OUT"          # מוזיקה, אפקטים ומיקס
node "$HERE/render.js" "$OUT"          # צילום הסצנות פריים-אחר-פריים
ffmpeg -y -loglevel error -i "$OUT/video.mp4" -i "$OUT/audio.wav" -map 0:v -map 1:a -c:v copy \
  -af loudnorm=I=-14:TP=-1:LRA=11 -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$OUT/yad-yamin-yad-smol.mp4"
echo "ready: $OUT/yad-yamin-yad-smol.mp4"
