# 毎日 2:00 にタスクスケジューラ（SpaceMolt Nightly News）から呼ばれる入口。
#   1. SpaceMolt 観測ニュース（前日の観測分を動画の完成まで）  nightly.ps1
#   1.5 ママトーク・週刊就活ニュースのコメント確認（読むだけ） youtube_upload\comments_check.ps1（2026-11-22 本人決定）
#   1.55 AI ママパークの掲載先の見回り（読むだけ・ログインなし） game_ai\ai_village\patrol\patrol.py（2026-12-06 本人依頼）
#   1.57 Codex の新しいモデル・版の見張り（読むだけ） claude_bridge\model_watch.py → NEW_MODELS.md（2026-12-12 本人依頼）
#   1.6 ミオ・サナが動画で言ったことの自動プール（変わった台本だけ） mio_live\tools\update_pool.py（2026-11-22 本人依頼）
#   2. ジャンル別の知見集めの調査（動画が止まった日も回す）    knowledge\auto\research.ps1
#   3. Git に変更を記録し GitHub（非公開）へ送る               knowledge\auto\git_record_all.ps1（2026-11-19・11-20 本人決定）
# 続けて動かすので重ならない（2026-11-15 本人決定：調査は毎日・動画の直後）。
# 2026-12-02 本人決定: SpaceMolt 観測ニュースの毎日の作成・公開はやめた（夜の資源を圧迫する・試しのチャンネルで視聴数も伸びていない）。
# 再開する時は下の行の先頭の # を外す。コメント確認・プール・調査・Git の記録はこのまま毎晩動く。
# & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'nightly.ps1')
& pwsh -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\mkryo\ai_anxiety_youtube_materials\scripts_history\youtube_upload\comments_check.ps1'
$env:PYTHONIOENCODING = 'utf-8'
& python 'C:\Users\mkryo\game_ai\ai_village\patrol\patrol.py' *>> 'C:\Users\mkryo\game_ai\ai_village\patrol\patrol_nightly.log'
& python 'C:\Users\mkryo\mio_live\tools\update_pool.py' *>> 'C:\Users\mkryo\mio_live\logs\update_pool_nightly.log'
& python 'C:\Users\mkryo\claude_bridge\model_watch.py' *>> 'C:\Users\mkryo\claude_bridge\model_watch_nightly.log'
& pwsh -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\mkryo\knowledge\auto\research.ps1'
& pwsh -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\mkryo\knowledge\auto\git_record_all.ps1'
