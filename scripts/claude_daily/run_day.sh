#!/bin/bash
# SpaceMolt 観測ニュース: 台本（news_script.md）ができている日の、音声から動画までを続けて作る。
#   bash run_day.sh <DATE> voice     読み上げ文 → サナの音声（Irodori-TTS）→ 数字の検査と作り直し
#   bash run_day.sh <DATE> video     Sidon → スカスカ直し → 1.1倍 → 連結・字幕 → 背景 → 動画
# voice の最後に「直らず []」と出れば video に進める。直らないまとまりがあれば、台本の言い方を変えて voice をやり直す
# （変えた文のまとまりだけ作り直される。まとまりの数が変わった時は voice/irodori_ref を消してから）。
# 前提: python prep_run.py <DATE> 済みで、output/claude_runs/<DATE>/output/<DATE>/news_script.md がある。
set -e
D=$1; STAGE=$2
REPO=/c/Users/mkryo/spacemolt; CD=$REPO/scripts/claude_daily; RUN=$REPO/output/claude_runs/$D; O=$RUN/output/$D; LAB=/c/Users/mkryo/voice_lab
export PYTHONIOENCODING=utf-8 HF_HUB_OFFLINE=1
if [ "$STAGE" = voice ]; then
  cd "$RUN" && node scripts/make_tts_text.mjs $D
  python "$CD/sana_tts.py" prep "$O"
  # 文を変えたまとまりは作り直す（chunks.tsv の読みと違う番号の parts を消す）
  if [ -f "$O/voice/irodori_ref/chunks.tsv" ]; then
    python - "$O" <<'EOF'
import json, sys
from pathlib import Path
o = Path(sys.argv[1]); us = json.loads((o / "voice/units.json").read_text(encoding="utf-8"))
old = [l.rstrip("\n").split("\t") for l in open(o / "voice/irodori_ref/chunks.tsv", encoding="utf-8")]
assert len(old) == len(us), "まとまりの数が変わった。voice/irodori_ref を消してからやり直す"
for u, r in zip(us, old):
    if u["reading"] != r[5]:
        (o / "voice/irodori_ref/parts" / f"{u['id']:03d}.wav").unlink(missing_ok=True); print("作り直す", u["id"], u["display"])
EOF
  fi
  cd "$LAB/Irodori-TTS"
  uv run --no-sync python ../irodori_full.py "$O/voice/sana.tsv" "$O/voice/irodori_ref" > "$O/voice/gen.log" 2>&1 || { tail -5 "$O/voice/gen.log"; exit 1; }
  tail -1 "$O/voice/gen.log"
  # 2026-11-16 から全シリーズ共通の voice_lab/voice_check.py（言葉・数字・数字の後ろの余計な字を見て、落ちたら whisper turbo でも確認、だめなら作り直す）。
  # 結果は今までどおり voice/number_check.json（ok・fixed・failed）。前の retry_numbers.py は写しとして残してある
  uv run --no-sync python ../voice_check.py "$O/voice/irodori_ref" --display "$O/voice/units.json" --readings "$CD/readings.json" --retry 6 --result "$O/voice/number_check.json" 2>&1 | grep --line-buffered -E "^(NG|  FIXED|TURBO_OK|RESULT|Traceback|.*Error)" | cut -c1-260
elif [ "$STAGE" = video ]; then
  cd "$LAB/Irodori-TTS"
  rm -rf "$O/voice/sidon" "$O/voice/tone" "$O/voice/final"
  python "$LAB/enhance/trim_tail.py" "$O/voice/irodori_ref/parts" | tail -12   # 文の後、ファイルの終わりぎわに入る異音を切る（文字起こしの検査では拾えない）
  uv run --no-sync python ../enhance/sidon_run.py "$O/voice/irodori_ref/parts" "$O/voice/sidon" 2>&1 | tail -1
  uv run --no-sync python ../enhance/tone_fix.py "$O/voice/sidon" "$O/voice/tone" 2>&1 | tail -1
  uv run --no-sync python ../enhance/speed_fix.py "$O/voice/tone" "$O/voice/final" 2>&1 | tail -1
  uv run --no-sync python "$CD/sana_tts.py" assemble "$O" "$O/voice/final"
  cd "$RUN" && node scripts/make_timeline.mjs $D && node scripts/generate_assets.mjs $D | tail -3 && node scripts/build_video.mjs $D | tail -5
  ffprobe -v error -show_entries format=duration,size -of csv=p=0 "$O/spacemolt_news.mp4"
  ffmpeg -hide_banner -i "$O/spacemolt_news.mp4" -vn -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume"
else
  echo "stage は voice か video"; exit 1
fi
