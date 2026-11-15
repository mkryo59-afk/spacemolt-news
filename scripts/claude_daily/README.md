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
   - 読み上げ文（英語名→カナ、数字→漢数字。辞書は `readings.json`。辞書に無い英字があると止まるので足す）→ サナの音声 → 数字と言葉の検査と作り直し（`retry_numbers.py`）。
   - 最後の行が `直らず []` になるまで、台本の言い方を変える・`readings.json` に読みを足す → もう一度 voice（変えた文だけ作り直される）。
   - メモリを約7GB、GPU をほぼ全部使う。**ほかの重い処理や裏の調査担当と重ねない**（2026-11-15、メモリ不足で止められた）。前後に `voice_lab/keep_awake.flag` と `keep_awake.ps1` でスリープを止める。
4. `bash …/run_day.sh DATE video` → Sidon・スカスカ直し・1.1倍 → `news_audio.*`・`news_subtitles.srt` → 背景 → `spacemolt_news.mp4`。長さ・音量が出る。数か所の画面を抜き出して目で確かめる。
5. `python …/finish.py <output/claude_runs/DATE> DATE "<題名の後半>" "<説明文の2文目>"` → `final/` に mp4・上側表示の字幕（.vtt）・概要欄。
   - 題名の型: `SpaceMolt観測ニュース 2026/11/14｜<その日の話題>`（公開済みの号と同じ）。
6. アップロード（公開）:
   `C:/Users/mkryo/.venvs/youtube_upload/Scripts/python C:/Users/mkryo/ai_anxiety_youtube_materials/scripts_history/youtube_upload/yt_upload.py --channel spacemolt upload <output/claude_runs/DATE> spacemolt_news_DATE.mp4 --srt spacemolt_DATE_top.vtt`
   - `--channel spacemolt` だけが公開で上がる（チャンネルID を照合してから送る。許可は 2026-11-15 に本人が実施済み）。合成コンテンツの申告つき、子ども向けではない、カテゴリはゲーム。サムネは YouTube の自動（これまでと同じ）。
   - 同じ日付の動画を二重に上げない（`final/upload_result.json` があれば上げ済み）。古い日付から順に上げる。
7. 上げたら、この README の「進み具合」に動画ID を書き、本人にリンクを伝える。

## 進み具合（2026-11-15 朝）
| 観測日 | 台本 | 音声 | 動画 | 公開 |
|---|---|---|---|---|
| 11/10 | 済み | まだ | まだ | まだ |
| 11/11 | 済み | まだ | まだ | まだ |
| 11/12 | 済み | まだ | まだ | まだ |
| 11/13 | 済み | まだ | まだ | まだ |
| 11/14 | 済み | 85まとまり生成済み。1回目の検査で77合格。残り8つの作り直しの途中でメモリ不足により停止（`voice` をもう一度流せば続きから） | まだ | まだ |
| 11/15 | データ待ち（16時ごろ） | | | |

- 題名の後半の案: 11/10「懸賞金の不具合修正と金鉱石の質問」、11/11「危険地帯の装備と鉛の買い注文」、11/12「地球訪問の申請が再開、鉄鉱石の売り注文が約4割減」、11/13「買い注文の欄が9品目に、パラジウム鉱石に2760万の売値」、11/14「需給逼迫の欄が9品目から4品目に」。
- **動画の組み立て（手順4）から先は、まだ一度も通していない。** 11/14 分で初めて動かす。字幕の焼き込みの見え方、上側表示の字幕が YouTube で上に出るか（SM04）は、1本目で確かめる。
- メモリ不足で止められた作業は、本人が「再開して」と言うまで再開しない。

## まだ決めていないこと・気づいたこと
- 毎日の自動起動の方法（Windows のタスクで Claude を起動する案など）。1本できてから本人と決める。
- 毎日のデータ収集（GitHub Actions）: 2026-11-15 本人指示で、オンライン人数が取れる版（collect_spacemolt.mjs・merge_data.mjs の2本だけ）を origin/main に反映済み（8e16ede）。手元の main は origin と枝分かれしたまま（自動バックアップのコミットが多数）なので、手元の main をそのまま push しない。origin に載せる時は origin/main から作った一時の作業ツリーで行う。
- **アップロードと公開は古い日付から順番に**（2026-11-15 本人指示）。11/14 が先にできても、11/10〜11/13 を上げ終わるまで上げない。
- これまでの制作ルール（`SPACEMOLT_AUTOMATION_RUNBOOK.md`、`production_rules/series/spacemolt.md`）は VOICEPEAK・Codex・Studio 操作が前提。今日の決定（サナの声、Claude Code、API で公開）をそちらへ反映するのは未実施。
