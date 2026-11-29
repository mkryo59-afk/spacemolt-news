# SpaceMolt 観測ニュース: 毎日 2:00 にタスクスケジューラから呼ばれる。前日の観測分を動画の完成まで作り（Claude Code）、このスクリプトが公開でアップロードする。
# 自動公開（2026-11-16 本人「スペースモルト自動公開にして」）: Claude はアップロードしない（許可設定で禁止のまま）。動画ができた日を、古い日付から順にここで上げ、読み戻して public を確かめる。
# 前の日が未完成（動画なし・未公開）なら、それより後の日は上げない（古い日付から順に、の本人指示）。
#   pwsh -File nightly.ps1                 前日の分
#   pwsh -File nightly.ps1 -Date 2026-11-15  日付を指定
#   pwsh -File nightly.ps1 -Test           画面なしの起動と許可の確かめだけ（動画は作らない）
#   pwsh -File nightly.ps1 -PublishOnly    作り済みで未公開の日を古い順に上げるだけ（動画は作らない）
#   pwsh -File nightly.ps1 -Date <日> -NoPublish  動画を作るだけで上げない（YouTube の許可が切れている時など。2026-11-29）
# 1回の実行で上げるのは最大 -MaxPublish 本（既定3。2026-11-28 本人「詰まりが解消されるまで1日3本」。API の枠は全チャンネル共通のため）
# 連絡: G:\マイドライブ\claude_bridge\result.json（request_id = spacemolt-nightly-<DATE>）と log\spacemolt-nightly-<DATE>.md
# 記録: このフォルダの logs\
param([string]$Date, [switch]$Test, [switch]$PublishOnly, [switch]$NoPublish, [int]$MaxPublish = 3)
$script:pubLeft = $MaxPublish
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

$py = 'C:\Users\mkryo\.venvs\youtube_upload\Scripts\python.exe'
$ytUpload = 'C:\Users\mkryo\ai_anxiety_youtube_materials\scripts_history\youtube_upload\yt_upload.py'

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

# 動画ができていて未公開の日を、古い日付から順に公開する。返り値は「日付 動画ID」の一覧。失敗したら throw。
function Publish-Pending {
    $done = @()
    if ($NoPublish) { Note '上げない指定（-NoPublish）'; return ,$done }
    $runs = Join-Path $repo 'output\claude_runs'
    $days = Get-ChildItem $runs -Directory | Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}$' -and $_.Name -le $Date } | Sort-Object Name
    foreach ($d in $days) {
        $fin = Join-Path $d.FullName 'final'
        if (Test-Path (Join-Path $fin 'upload_result.json')) { continue }
        if ($script:pubLeft -le 0) { Note "この実行で上げる本数（$MaxPublish）に達した。残りは次の実行で: $($d.Name) から"; break }
        $mp4 = "spacemolt_news_$($d.Name).mp4"
        if (-not (Test-Path (Join-Path $fin $mp4))) { Note "未完成の日があるので、それより後は上げない: $($d.Name)"; break }
        Note "公開のアップロード: $($d.Name)"
        $o = & $py $ytUpload --channel spacemolt upload $d.FullName $mp4 --srt "spacemolt_$($d.Name)_top.vtt" 2>&1 | Out-String
        (($o -split "`n") | Where-Object { $_ -notmatch '^送信 ' }) -join "`n" | Add-Content -Path $log -Encoding utf8
        $res = Join-Path $fin 'upload_result.json'
        if (-not (Test-Path $res)) { throw "$($d.Name) のアップロードに失敗（upload_result.json なし）。記録: $log" }
        $vid = (Get-Content $res -Raw -Encoding utf8 | ConvertFrom-Json).video_id
        $chk = & $py (Join-Path $cd 'verify_upload.py') $vid 2>&1 | Out-String
        $vcode = $LASTEXITCODE
        Note "読み戻し: $($chk.Trim())"
        if ($vcode -ne 0) { throw "$($d.Name)（$vid）は上がったが、読み戻しで公開になっていない: $($chk.Trim())" }
        $done += "$($d.Name) https://youtu.be/$vid"; $script:pubLeft--
    }
    return ,$done
}

Note "開始 対象=$tag"

# 二重起動を避ける（6時間以内の lock があれば何もしない）
$lock = Join-Path $logs 'nightly.lock'
if ((Test-Path $lock) -and ((Get-Date) - (Get-Item $lock).LastWriteTime).TotalHours -lt 6) { Note '別の実行が動いている（lock あり）。終了'; exit 0 }
Set-Content -Path $lock -Value $PID

$awakeStarted = $false
try {
    if ($PublishOnly) {
        try { $pub = Publish-Pending } catch { Send-Result 'error' "SpaceMolt 観測ニュース：公開のアップロードで止まりました。$_"; return }
        Send-Result 'done' ("SpaceMolt 観測ニュース：未公開分を公開しました（最大 $MaxPublish 本）。" + ($pub -join ' / '))
        return
    }
    if (-not $Test) {
        $out = Join-Path $repo "output\claude_runs\$Date"
        # 先に、作成済みで未公開の古い日を上げる
        try { $pub = Publish-Pending } catch { Send-Result 'error' "SpaceMolt 観測ニュース：公開のアップロードで止まりました。$_"; return }
        if (Test-Path (Join-Path $out 'final\upload_result.json')) {
            if ($pub.Count) { Send-Result 'done' ("SpaceMolt 観測ニュース：公開しました。" + ($pub -join ' / ')) }
            Note '公開済み。何もしない'; return
        }
        if (Test-Path (Join-Path $out "final\spacemolt_news_$Date.mp4")) {
            Send-Result 'needs_human' "SpaceMolt 観測ニュース $Date：動画はできているが、前の日が未完成のため公開を保留しています。記録: $log"; return
        }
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
        } catch { Send-Result 'error' "SpaceMolt 観測ニュース $Date：結果のファイルを読めませんでした。記録: $log"; return }
        if ($Test -or $s.status -ne 'ready') { Send-Result $s.status $s.summary; return }
        # 動画ができた → 古い日付から順に公開
        try { $pub = Publish-Pending } catch { Send-Result 'error' ("$($s.summary)`n`n公開のアップロードで止まりました: $_"); return }
        if ($pub | Where-Object { $_ -like "$Date *" }) {
            Send-Result 'done' ("$($s.summary)`n`n公開しました: " + ($pub -join ' / '))
        } else {
            $why = if ($script:pubLeft -le 0) { "1回に上げる本数（$MaxPublish）に達したので、残りは次の夜に上げます。" } else { "前の日が未完成のため、公開を保留しています。" }
            Send-Result 'needs_human' ("$($s.summary)`n`n" + ($(if ($pub.Count) { "公開しました: " + ($pub -join ' / ') + "`n" } else { "" })) + $why)
        }
    } else {
        Send-Result 'error' "SpaceMolt 観測ニュース $Date：途中で止まりました（結果のファイルがありません）。記録: $log"
    }
} finally {
    if ($awakeStarted) { Remove-Item (Join-Path $lab 'keep_awake.flag') -ErrorAction SilentlyContinue }
    Remove-Item $lock -ErrorAction SilentlyContinue
    Note '終了'
}
