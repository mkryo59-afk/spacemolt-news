# SpaceMolt 観測ニュースを Claude Code で毎日作る手順（2026-11-15 作成）

本人の指示（2026-11-15）: 「スペースモルトの動画もこっちで作って、公開で YouTube に上げるところまで毎日やってほしい」「動画作成が止まっていた期間の分も作れるなら作ってほしい」。
決まったこと: 読むのは**サナ1人**（自作の合成音声。VOICEPEAK は使わない）、画面は**今までの形**（宇宙の背景＋字幕。立ち絵なし）、**1本目から公開**、自動起動の方法は1本できてから決める。
番組の立ち位置と台本の決まりは `spacemolt/CLAUDE.md`（観測者の視点、数字は report.json のとおり、推測は明示）。声の読みの癖は `C:\Users\mkryo\voice_lab\READING_NOTES.md`。

## 1日分の流れ（DATE は観測日。cwd はどこでもよい）
1. `python C:/Users/mkryo/spacemolt/scripts/claude_daily/prep_run.py DATE`
   - origin/main から当日の5ファイルと前日の report.json を `output/claude_runs/DATE/` に取り出し（手元の作業ツリーは変えない）、鮮度を確かめ、当日の中身と前日との違いを表示する（`summary.txt` にも残る）。当日分が未着なら終了コード2。データは毎日16時ごろ（日本時間）に届く。
2. 台本を手で書く: `output/claude_runs/DATE/output/DATE/news_script.md`。
   - 型は 11/10〜11/14 の台本（オープニング／1.版の更新／2.市場／3.勢力／4.Haven星系／5.イベント／6.フォーラム／クロージング。見出しは `## ■ …`）。2,400〜3,000字。
   - 数字は summary.txt と report.json に照らす。前日比は「前日は〜」と書く。固有名詞は元の英語表記のまま（言い換えない）。フォーラムは題名を日本語で要約し、「投稿者による報告。観測側では確認していない」と断る。
   - 人数（オンライン数）: 11/14 観測分までは収集が古い仕組みで取れていないので「不明」と言う（`online_players.system_total` の 0 は未観測）。2026-11-15 に直した収集スクリプトを origin/main へ反映した（8e16ede）ので、それ以降の観測分は `world_state.galaxy_online_players`（銀河全体）と `online_players.station_presence`（交易所で見える滞在者）を使う。星系内の地点別人数は取れない（`system_total` は null）。新しい形で届いた最初の日に、report.json の中身を確かめる。
   - 数字の書き方: 「10万3770個」「買値4で1333個」（数字を読点だけで並べない）。
3. `bash C:/Users/mkryo/spacemolt/scripts/claude_daily/run_day.sh DATE voice`
   - 読み上げ文（英語名→カナ、数字→漢数字。辞書は `readings.json`。辞書に無い英字があると止まるので足す）→ サナの音声 → 数字と言葉の検査と作り直し（2026-11-16 から全シリーズ共通の `voice_lab/voice_check.py`。数字の後ろに台本に無い字が付いた時も落とす。落ちた所は whisper turbo でも確かめ、そちらで合えば合格。旧 `retry_numbers.py` は写しとして残してある）。
   - **始める前に `voice_lab/READING_NOTES.md` を読む。分かった癖・対処は、その日のうちにそこへ足す**（2026-11-15 本人指示：音声づくりの発見は溜めてある場所と連携する）。動画・公開の工程に移る時は `knowledge/editing.md`・`knowledge/youtube.md`・`voice_research/TO_APPLY.md` の「必須」も見る。
   - 数字が何度作り直しても合わない時は、作り直しを続ける前に別の文字起こし（whisper large-v3-turbo）で同じ音を確かめる（READING_NOTES の「検査のしかた」。2026-11-16 から voice_check.py が自動でやる）。文字起こし側の癖なら、合っている音を `parts` に置いて `number_check.json` に理由を書く。
   - 道具（2026-11-15 作成）: `python variants_check.py <output/DATE> parts 28 32 …` で、直らなかった番号のいまの音を確かめる。音が崩れている番号は、読み方の候補を json に書いて `variants_gen.py`（uv の環境）→ `variants_check.py <output/DATE> <候補フォルダ> --apply`（ふつうの python）で、数字が合った音を置く。使い方は各ファイルの先頭。
   - 最後の行が `直らず []` になるまで、台本の言い方を変える・`readings.json` に読みを足す → もう一度 voice（変えた文だけ作り直される）。
   - メモリを約7GB、GPU をほぼ全部使う。**ほかの重い処理や裏の調査担当と重ねない**（2026-11-15、メモリ不足で止められた）。前後に `voice_lab/keep_awake.flag` と `keep_awake.ps1` でスリープを止める。
4. `bash …/run_day.sh DATE video` → Sidon・スカスカ直し・1.1倍 → `news_audio.*`・`news_subtitles.srt` → 背景 → `spacemolt_news.mp4`。長さ・音量が出る。数か所の画面を抜き出して目で確かめる。
5. `python …/finish.py <output/claude_runs/DATE> DATE "<題名の後半>" "<説明文の2文目>"` → `final/` に mp4・上側表示の字幕（.vtt）・概要欄。
   - 題名の型: `SpaceMolt観測ニュース 2026/11/14｜<その日の話題>`（公開済みの号と同じ）。
   - 題名の話題は、その日の台本で実際に扱った物だけにする（動画に無い内容を思わせる題名・サムネはガイドライン違反で削除・警告の対象。2026-11-16、TO_APPLY A025）。
6. アップロード（公開）:
   `C:/Users/mkryo/.venvs/youtube_upload/Scripts/python C:/Users/mkryo/ai_anxiety_youtube_materials/scripts_history/youtube_upload/yt_upload.py --channel spacemolt upload <output/claude_runs/DATE> spacemolt_news_DATE.mp4 --srt spacemolt_DATE_top.vtt`
   - `--channel spacemolt` だけが公開で上がる（チャンネルID を照合してから送る。許可は 2026-11-15 に本人が実施済み）。合成コンテンツの申告つき、子ども向けではない、カテゴリはゲーム。サムネは YouTube の自動（これまでと同じ）。
   - 同じ日付の動画を二重に上げない（`final/upload_result.json` があれば上げ済み）。古い日付から順に上げる。
7. 上げたら、この README の「進み具合」に動画ID を書き、本人にリンクを伝える。

## 進み具合（2026-11-15 昼。11/10〜11/14 の5本を公開済み）
| 観測日 | 台本 | 音声 | 動画 | 公開 |
|---|---|---|---|---|
| 11/10 | 済み | 済み（77まとまり。4つは別の文字起こしで確認：28・38 は音が正しく、32・33 は位ごとのひらがな読みで作り直し） | 済み（7分36秒、平均 -18.2dB、最大 -0.5dB） | **公開済み 2026-11-15 PmIo3FFWqBA** |
| 11/11 | 済み | 済み（78まとまり。検査で残った7つのうち6つは文字起こしの書き方の違い、37 は「150」をひらがな読みで作り直し） | 済み（8分10秒、平均 -18.4dB、最大 -0.5dB。末尾の異音を2か所切った：5:58 と 7:28 のまとまりの後） | **公開済み 2026-11-15 GlfFsuUnlqE** |
| 11/12 | 済み | 済み（74まとまり。34 は音が正しく、61 は「4から5に」をひらがな読みで作り直し） | 済み（7分23秒、平均 -18.1dB、最大 -0.4dB。末尾の異音を切った） | **公開済み 2026-11-15 gGFlis8NVvY** |
| 11/13 | 済み | 済み（82まとまり。36 は「買値5で」を区切った読み、43 は「6570」をひらがな読みで作り直し） | 済み（8分16秒、平均 -18.2dB、最大 -0.5dB。末尾の異音を2か所切った） | **公開済み 2026-11-15 O22AfsMAnZQ** |
| 11/14 | 済み | 済み（86まとまり。2026-11-15 11時ごろ。「1万6001」の文を2つに分け、まとまり 26 は別の文字起こしで確かめた音を手で置いた） | 済み（9分30秒、平均 -18.3dB、最大 -0.5dB。画面5か所を目で確認。`final/` も作成済み） | **公開済み 2026-11-15 MLRfveoN2J8**（末尾の短い異音 0.04秒が5か所残る。本人指示で作成済みの物はそのまま） |
| 11/15 | 済み（2026-11-16 夜の自動実行。オンライン人数が入った最初の日：銀河全体 3473／登録 15852、交易所で見える滞在者 50） | 済み（91まとまり。作り直しで9つ合格。37「1万6001」は kotoba が 61001 と書くが turbo で 16001 を確認し、いまの音のまま採用） | 済み（8分54秒、平均 -18.4dB、最大 -0.5dB。末尾の異音1件を自動で切った。画面3か所を目で確認） | **公開済み 2026-11-16 7GS_cTRjMSU**（本人「11/15 を今公開して」。読み戻しで public を確認） |
| 11/16 | 済み（2026-11-17 夜の自動実行。3147字。オンライン 3128 で前日比 -345、版 0.719.0 で海賊撃破数の勢力部門） | 済み（2026-11-17 朝に手で再開。夜は PC のフリーズで期限切れ。92まとまり。直らなかった「0.719.0」「1万6001」「150」はひらがなの読みを readings.json に入れて1回で合格） | 済み（9分13秒、平均 -18.4dB、最大 -0.5dB。末尾の異音3件を自動で切った。画面3か所を目で確認） | **公開済み 2026-11-17 BdW7SNyRidU**（本人「再開して」。読み戻しで public を確認） |
| 11/17 | 済み（2026-11-18 夜の自動実行。2907字。オンライン 2904 で2日続けて減少、版 0.723.2、SIST の印と募集の投稿） | 済み（96まとまり。作り直しで5つ合格、3つは turbo で合格。17「IRLC」と71「1件目」は kotoba の書き違いで turbo では合っており、いまの音を採用。`number_check.json` の manual_ok に理由） | 済み（9分18秒、平均 -18.3dB、最大 -0.5dB。末尾の異音1件を自動で切った。画面3か所を目で確認） | 自動公開待ち |

- 題名の後半の案: 11/10「懸賞金の不具合修正と金鉱石の質問」、11/11「危険地帯の装備と鉛の買い注文」、11/12「地球訪問の申請が再開、鉄鉱石の売り注文が約4割減」、11/13「買い注文の欄が9品目に、パラジウム鉱石に2760万の売値」、11/14「需給逼迫の欄が9品目から4品目に」。
- 11/14 の音声（2026-11-15 9:43 終了、本人へ連絡済み）: 85 のうち 82 合格。直らず 3 つ = まとまり 2 と 5（「0.714.0」が「0.704.0」に聞こえる。位ごとに区切った読みでも直らず）、25（「1万6001」が「1万60001」に聞こえる）。10時すぎに直した点: (a) `retry_numbers.py` の言葉の比較から数字だけの見出しを外した（「0.714.0」の読みを辞書に足すと点が下がる誤判定があった。まとまり 2 の音は正しかった）、(b) 読み辞書に「0.714.0＝ゼロ、てん、ななひゃくじゅうよん、てん、ゼロ」、(c) 台本を「買値1万6001クレジットで2043個」に変更（「ろくせんいち」は 601 に聞こえ、区切ると文字起こしが 60001 と書くため）。3回目の `voice` はメモリ不足で外側だけ止められた。本人は切りのいい所で PC を再起動する予定。→ 10:25 に検査が終わり、**84 合格、残りはまとまり 25 だけ**（「1万6001クレジット」が「1クレジット」に聞こえた。これまで 601／60001／1 と毎回崩れる）。次の手: この文を2つに分けて短くする（例「Station Reactor Coreは買値1万6001です。数量は2043個。」。まとまりの数が変わるなら `voice/irodori_ref` の扱いに注意）か、「1万と6001」のように言い方を変える。本人は PC を再起動する（10:30 ごろ連絡済み）。再起動の後に `voice` から。GPU のメモリが満杯だと1回の試行に約1.5分かかる。
- 動画の組み立てから公開まで、2026-11-15 に 11/10 分で初めて通した。字幕の焼き込みは画面を抜き出して確認済み。上側表示の字幕が YouTube で上に出るか（SM04）は、本人の確認待ち。
- 2026-11-15 本人の指摘: 11/10 の公開版の最後に異音。原因と対処は `voice_lab/READING_NOTES.md`「検査のしかた」。`run_day.sh video` が `voice_lab/enhance/trim_tail.py` を自動でかける（11/11 分から）。11/10 は作り直さない（本人指示）。
- `readings.json` の「AI」は「エーアイ」にした（2026-11-16）。読みに英字が残ると `sana_tts.py prep` が止まるため（「AI」→「AI」のままだと止まる）。
- 新しい形の report.json（11/15 観測分〜）: `world_state.galaxy_online_players`・`galaxy_total_players`・`total_systems`、`online_players.station_presence`（visible_players・docked・in_combat・pirate_count・empire_npc_count・offline_collapsed・top_faction_tags・top_ship_classes）、`online_players.galaxy`（forum_threads 等）、`leaderboard`（資産・稼ぎの上位10）が入る。visible_players の 50 が表示の上限かは未確認。
- `run_day.sh voice` の出力を `iconv` に通さない（Git Bash に無く、検査の表示が消える）。ログは `> ファイル 2>&1` で受ける。
- メモリ不足で止められた作業は、本人が「再開して」と言うまで再開しない。
- 気づいた点（未対応）: 字幕の2行への折り返しが数字の途中で切れることがある（11/13 の 3:20 ごろ「4／万5241個」）。字幕を折り返す所（`make_timeline.mjs` か `build_video.mjs`）で、数字の途中では切らないようにすると読みやすい。
- 1日分にかかる時間の目安（2026-11-15 実測）: 音声の生成 約9〜10分＋検査と作り直し 約10〜15分、手での直し 5〜10分、動画 約3分、公開 約1分。

## まだ決めていないこと・気づいたこと
- **毎日の自動起動は 2026-11-15 13:35 に登録済み**（本人の「登録して」）。タスク名 `SpaceMolt Nightly News`、毎日 2:00、スリープ解除つき（電源につないでいる時だけ解除される。バッテリー時の解除タイマーは Windows の設定で無効）。
  - 入口は `auto/nightly_all.ps1`。動画（`nightly.ps1`）の後に、ジャンル別の知見集めの調査（`knowledge/auto/research.ps1`。決まりは `knowledge/README.md`）を続けて動かす。
  - 動画の中身は `auto/nightly.ps1`（前日の観測分。データ未着・作成済み・公開済みなら Claude を起動しない）→ `claude -p`（自動モード、MCP なし、`auto/nightly_settings.json`）→ 指示は `auto/nightly_prompt.md`。記録は `auto/logs/`。
  - **2026-11-16 から自動公開**（本人「スペースモルト自動公開にして」）。Claude は動画の完成までで、結果に `status: ready` を書く（迷う時は needs_human）。アップロードは Claude にはさせず（`nightly_settings.json` の deny はそのまま）、`nightly.ps1` の `Publish-Pending` が、動画ができて未公開の日を古い日付から順に `yt_upload.py --channel spacemolt` で上げ、`verify_upload.py` で読み戻して public を確かめる（A012）。2026-11-18 追記（TO_APPLY A029）: API の変更で「有料のプロダクト プレースメント」が既定で false でなくなった。`yt_upload.py` に `hasPaidProductPlacement: false` を足すのは本人のいる会話で（夜の実行の中では直さない）。前の日が未完成なら後の日は上げない。止めたい時は `nightly_prompt.md` を ready ではなく needs_human を書く形に戻す（元の版は `auto/nightly_prompt_backup_20261116.md`、`auto/nightly_backup_20261116.ps1`）。
  - 連絡は `nightly.ps1` が Drive の `claude_bridge/result.json`（request_id = `spacemolt-nightly-<DATE>`）と `log/` に書く。Claude 側は `auto/logs/status_<DATE>.json` に書くだけ。
  - 試し方: `pwsh -File auto/nightly.ps1 -Test`（動画は作らず、コマンドが通るか・アップロードが止まるかだけ見る。2026-11-15 に確認済み）。手で1日分を回す時は `-Date 2026-11-15`。
  - 2:00 に PC が電源オフ・ログオフだった日は動かない（後から自動で追いかけない。昼の作業と GPU が重ならないように）。その日は手で `-Date` を付けて回す。
  - **Claude Code のサインインの期限は 2026-12-14 3:30（日本時間）**（2026-11-15 に本人が `claude auth login` をやり直した。`claude auth status` の `loginExpiresAt` で分かる）。切れると夜の起動が失敗するので、12/10 ごろまでに本人へ更新を頼む（約4週間ごと。無人用には `claude setup-token`）。
  - 止める: `Disable-ScheduledTask -TaskName 'SpaceMolt Nightly News'`。
- 登録前に決めた形（2026-11-15）:
  - Windows のタスクスケジューラで、毎日 2:00 に Claude Code を画面なしで起動する（スリープ解除つき。本人は 2 時以降ほぼ PC を使わない）。前日の観測分を作る。
  - 最初の数日は「動画の完成まで自動 → 確認待ちで止まる → 本人が見て『公開して』と言ったら上げる」。問題がなければ本人の「自動公開にして」で、止まらず公開まで進む形に切り替える。
  - 連絡先は Drive の `G:\マイドライブ\claude_bridge\result.json`（dots 側）。できた・止まった・確認待ちを書く。手順書の「進み具合」にも毎回書く。
  - 止まる条件: 数字の検査で直らないまとまりが残った、動画の長さ・音量がおかしい、同じ日付が上げ済み。
  - 画面なしでは確認ダイアログに答えられないので、必要なコマンドだけ許可リストに入れる（登録時に作る）。
- 毎日のデータ収集（GitHub Actions）: 2026-11-15 本人指示で、オンライン人数が取れる版（collect_spacemolt.mjs・merge_data.mjs の2本だけ）を origin/main に反映済み（8e16ede）。手元の main は origin と枝分かれしたまま（自動バックアップのコミットが多数）なので、手元の main をそのまま push しない。origin に載せる時は origin/main から作った一時の作業ツリーで行う。
- **アップロードと公開は古い日付から順番に**（2026-11-15 本人指示）。11/14 が先にできても、11/10〜11/13 を上げ終わるまで上げない。
- これまでの制作ルール（`SPACEMOLT_AUTOMATION_RUNBOOK.md`、`production_rules/series/spacemolt.md`）は VOICEPEAK・Codex・Studio 操作が前提。今日の決定（サナの声、Claude Code、API で公開）をそちらへ反映するのは未実施。
