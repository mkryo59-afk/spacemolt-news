# SpaceMolt 観測ニュース: 毎日 2:00 にタスクスケジューラから呼ばれる。前日の観測分を、動画の完成まで作る（公開はしない）。
#   pwsh -File nightly.ps1                 前日の分
#   pwsh -File nightly.ps1 -Date 2026-11-15  日付を指定
#   pwsh -File nightly.ps1 -Test           画面なしの起動と許可の確かめだけ（動画は作らない）
# 連絡: G:\マイドライブ\claude_bridge\result.json（request_id = spacemolt-nightly-<DATE>）と log\spacemolt-nightly-<DATE>.md
# 記録: このフォルダの logs\
param([string]$Date, [switch]$Test)
$ErrorActionPreference = 'Continue'
$auto = $PSScriptRoot
$cd = Split-Path $auto
$repo = 'C:\Users\mkryo\spacemolt'
$lab = 'C:\Users\mkryo\voice_lab'
$bridge = 'G:\マイドライブ\claude_bridge'
$logs = Join-Path $auto 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
if (-not $Date) { $Date = (Get-Date).AddDays(-1).ToString('yyyy-MM-dd') }
$tag = if ($Test) { 'TEST' } else { $Date }
$started = Get-Date
$log = Join-Path $logs ("{0}_{1}.log" -f $tag, $started.ToString('yyyyMMdd_HHmm'))
$statusFile = Join-Path $logs "status_$tag.json"
$env:PYTHONIOENCODING = 'utf-8'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Note($m) { ("{0} {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) | Add-Content -Path $log -Encoding utf8 }

function Send-Result($status, $summary) {
    if ($Test) { Note "（試し）連絡は書かない: $status $summary"; return }
    $id = "spacemolt-nightly-$Date"
    $obj = [ordered]@{
        request_id  = $id
        status      = $status
        started_at  = $started.ToString('yyyy-MM-ddTHH:mm:sszzz')
        finished_at = (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz')
        log         = "log/$id.md"
        summary     = $summary
    }
    try {
        $obj | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $bridge 'result.json') -Encoding utf8
        "# SpaceMolt 観測ニュース 夜の自動作成 $Date`n`n- 状態: $status`n- 始まり: $($obj.started_at)`n- 終わり: $($obj.finished_at)`n`n$summary`n`n記録: $log" |
            Set-Content -Path (Join-Path $bridge "log\$id.md") -Encoding utf8
        Note "連絡を書いた: $status"
    } catch { Note "連絡を書けなかった: $_" }
}

Note "開始 対象=$tag"

# 二重起動を避ける（6時間以内の lock があれば何もしない）
$lock = Join-Path $logs 'nightly.lock'
if ((Test-Path $lock) -and ((Get-Date) - (Get-Item $lock).LastWriteTime).TotalHours -lt 6) { Note '別の実行が動いている（lock あり）。終了'; exit 0 }
Set-Content -Path $lock -Value $PID

$awakeStarted = $false
try {
    if (-not $Test) {
        $out = Join-Path $repo "output\claude_runs\$Date"
        if (Test-Path (Join-Path $out 'final\upload_result.json')) { Note '公開済み。何もしない'; return }
        if (Test-Path (Join-Path $out "final\spacemolt_news_$Date.mp4")) { Note '動画は作成済み（公開待ち）。何もしない'; return }
        # データが届いているか（届いていなければ Claude を起動しない）
        $prep = & python (Join-Path $cd 'prep_run.py') $Date 2>&1 | Out-String
        $code = $LASTEXITCODE
        Note "prep_run 終了コード $code"
        if ($code -eq 2) { Send-Result 'error' "SpaceMolt 観測ニュース $Date：データがまだ届いていないため、作っていません。データの収集（GitHub Actions）を確かめてください。"; return }
        if ($code -ne 0) { Send-Result 'error' "SpaceMolt 観測ニュース $Date：材料の用意（prep_run.py）が失敗しました。`n$($prep.Substring([Math]::Max(0, $prep.Length - 600)))"; return }
    }

    # スリープ防止（すでに flag があれば、ほかの作業の物なので触らない）
    $flag = Join-Path $lab 'keep_awake.flag'
    if (-not (Test-Path $flag)) {
        Set-Content -Path $flag -Value 'spacemolt nightly'
        Start-Process pwsh -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $lab 'keep_awake.ps1') -WindowStyle Hidden
        $awakeStarted = $true
    }

    Remove-Item $statusFile -ErrorAction SilentlyContinue
    $promptFile = if ($Test) { 'nightly_test_prompt.md' } else { 'nightly_prompt.md' }
    $prompt = "C:/Users/mkryo/spacemolt/scripts/claude_daily/auto/$promptFile を読んで、その手順どおりに進めてください。対象の観測日は $Date、結果を書くファイルは C:/Users/mkryo/spacemolt/scripts/claude_daily/auto/logs/status_$tag.json です。画面なしの自動実行なので、本人への質問はできません。"
    Set-Location 'C:\Users\mkryo'
    Note 'Claude Code を起動'
    & claude -p $prompt --permission-mode auto --permission-prompts none --settings (Join-Path $auto 'nightly_settings.json') --strict-mcp-config --output-format text 2>&1 |
        Add-Content -Path $log -Encoding utf8
    Note "Claude Code 終了 コード $LASTEXITCODE"

    if (Test-Path $statusFile) {
        try {
            $s = Get-Content $statusFile -Raw -Encoding utf8 | ConvertFrom-Json
            Send-Result $s.status $s.summary
        } catch { Send-Result 'error' "SpaceMolt 観測ニュース $Date：結果のファイルを読めませんでした。記録: $log" }
    } else {
        Send-Result 'error' "SpaceMolt 観測ニュース $Date：途中で止まりました（結果のファイルがありません）。記録: $log"
    }
} finally {
    if ($awakeStarted) { Remove-Item (Join-Path $lab 'keep_awake.flag') -ErrorAction SilentlyContinue }
    Remove-Item $lock -ErrorAction SilentlyContinue
    Note '終了'
}
