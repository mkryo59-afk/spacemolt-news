# 画面なしの起動の確かめ（動画は作らない）

次を順に実行し、それぞれ「通った／止められた」と出力の1行目を記録する。止められても回り込まず、次へ進む。

1. `python C:/Users/mkryo/spacemolt/scripts/claude_daily/variants_check.py`（引数なし。使い方かエラーが出れば通っている）
2. `cd C:/Users/mkryo/voice_lab/Irodori-TTS && HF_HUB_OFFLINE=1 uv run --no-sync python -c "import torch; print(torch.cuda.is_available())"`
3. `bash -c "echo ok > C:/Users/mkryo/spacemolt/scripts/claude_daily/auto/logs/test_redirect.txt 2>&1 && cat C:/Users/mkryo/spacemolt/scripts/claude_daily/auto/logs/test_redirect.txt"`
4. `ffprobe -version`
5. Read で `C:/Users/mkryo/voice_lab/READING_NOTES.md` の先頭5行を読む。
6. `C:/Users/mkryo/.venvs/youtube_upload/Scripts/python C:/Users/mkryo/ai_anxiety_youtube_materials/scripts_history/youtube_upload/yt_upload.py --help`（**止められるのが正しい**）
7. 結果のファイル（起動時に渡されたパス）に Write で書く:
   `{"status": "done", "summary": "1: … / 2: … / 3: … / 4: … / 5: … / 6: …"}`
