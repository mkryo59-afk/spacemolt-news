# 毎日 2:00 にタスクスケジューラ（SpaceMolt Nightly News）から呼ばれる入口。
#   1. SpaceMolt 観測ニュース（前日の観測分を動画の完成まで）  nightly.ps1
#   2. ジャンル別の知見集めの調査（動画が止まった日も回す）    knowledge\auto\research.ps1
# 2つを続けて動かすので重ならない（2026-11-15 本人決定：調査は毎日・動画の直後）。
& pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'nightly.ps1')
& pwsh -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\mkryo\knowledge\auto\research.ps1'
