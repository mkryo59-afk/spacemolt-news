# SpaceMolt 制作・非公開投稿の再開手順

2026-10-27。定期起動は親が1件だけ管理する。この文書や準備ツールはスケジュールを作らない。

## 現状と起動条件

既存 `.github/workflows/collect_spacemolt.yml` は毎日01:00 UTC / 10:00 JSTに収集・結合・Git pushのみを行う。リモートのリポジトリ名、有効状態、直近成功はこの担当では未確認（Git操作のアクセス拒否、迂回なし）。WindowsタスクもCIMアクセス失敗で未確認。取得済みローカルデータとGitHub成功を混同しない。

当日 `output/YYYY-MM-DD/report.json` の meta.date と meta.generated_at、および data_system/market/forum/factions.json の collected_at を確認する。ファイル更新時刻だけでは鮮度を判定しない。generated_at は結合日時なので、それ単独では収集鮮度の証明にならない。収集予定時刻以降の当日データであること、欠落・異常・前日比較データを確認。古いデータを今日のニュースとして投稿しない。ローカル更新に失敗したら待機し、無断の認証・設定変更はしない。

## 原本保全と準備

元 run_pipeline/build_video/voicepeak_tts/generate_assets は削除・上書き経路を含むため、本運用から直接起動しない。APIアップロード経路、Notion、ElevenLabs、Whisperも起動しない。

同期は既存start_day.mjsを使わず、`node scripts/sync_spacemolt_snapshot.mjs YYYY-MM-DD` を実行する。新規UUID領域でgit init/fetch/showだけを実行し、既存作業ツリー、workflow、スケジュールを変更しない。push/reset/stash/checkout/削除なし。既存認証のみ、対話認証は無効。取得失敗時はエラー終了し、制作・別経路取得へ進まない。リポジトリは https://github.com/mkryo59-afk/spacemolt-news.git に固定。

成功時に表示されたverifiedフォルダーを渡して `node scripts/prepare_spacemolt_safe_run.mjs YYYY-MM-DD --verified-input "VERIFIED_FOLDER" --check` を実行する。この検証は読取りのみ。対象日は日本の当日、5ファイル必須、収集日時は当日10:00 JST以降かつ未来5分以内、取得は6時間以内、コミットID・取得完了マーカー・全SHA256一致が必須。収集に遅延があればデータが揃うまで保留する。日付指定を省略しない。

同じ引数の末尾を `--prepare` に替えると制作領域を準備する。マーカーなしの元outputフォルダーでは準備できない。検証後に入力が変わった場合もハッシュ不一致で停止する。
`--prepare` は新規UUIDの `output/automation_runs/日付_UUID/` に必要な入力と6本のスクリプトをコピーし、安全版を作るだけ。制作は開始しない。既存資料や.envはコピーしない。削除を禁止し、ファイル書込みは新規作成のみ、FFmpegは-n、WAV失敗時の同名自動再試行なし。背景と一時動画も実行フォルダー内に保持する。これは既存コード向けの防護で、任意コードを隔離するセキュリティサンドボックスではない。

## 制作（定期実行時のみ）

準備で表示された新規rootを作業ディレクトリにする。元リポジトリのスクリプトと取り違えない。

1. コピーされた scripts/analyze_report.mjs に対象日を渡す。
2. 担当エージェントがreportと前日値からnews_script.mdを新規作成。約10分の観測者視点、現実ニュースと誤認させない。CLAUDE.mdを優先し、ローカル自動台本ジェネレーターを無断使用しない。数値・比率・固有名を元データと照合する（例1,527/283は約5.4倍）。
3. コピーされたmake_tts_text.mjs→voicepeak_tts.mjs→make_timeline.mjs→generate_assets.mjs→build_video.mjsを対象日付きで個別実行。VOICEPEAK小春六花、既存設定を維持。各段階の終了と成果物を確認してから次へ。
4. SHA256と長さ、音声全文とSRT/manifestの対応、字幕の正の時間・重複なし・動画尺以内、冒中末と長い英語の折返しを検証。試聴できない場合は未確認と明記。数値誤りや出力不整合があれば投稿しない。

再開は完了した成果物を検証して次の段階から。同じ生成段階を盲目的に再実行しない。部分失敗なら新しいUUID実行を準備して検証済み成果物だけ新規コピーし、旧実行は保持する。上書き拒否を解除しない。全工程の実制作検証はまだ未実施。

## 投稿・重複防止

親の単一定期実行が、MSI接続と他担当との非競合を確認してこの既存担当へ継続依頼する。公式Computer Useでログイン済みEdgeのYouTube Studioを使う。新規ログイン・CAPTCHA・権限・規約・永続アクセス変更は実行せず報告。API/OAuth/Cloudに切り替えない。

日付ごとの記録は追記専用のイベントJSONとして新規ファイルに保存する。date、runId、report/MP4/SRTのSHA256、channelId、title、state、videoId、URL、確認日時を含める。stateはprepared/qa_passed/upload_started/video_id_assigned/private_saved/captions_published/verified/blocked。秘密は保存しない。

Studioと記録を照合し、同日動画・同じ素材ハッシュ・アップロード進行中があれば新規アップロードしない。結果不明時は一覧で照合する。同日複数版も自動再投稿しない。
既知の投稿済み: 2026-10-27 fix3、MP4 SHA256 7a9ec15d148f771402fbbaa9a76acd018486fe4d03e2c4f63f7a63919108aa21、videoId PltgsW-UOR8、https://youtu.be/PltgsW-UOR8 。再投稿禁止。

直前にチャンネル名SpaceMoltニュースとID UCI9c3_9rpFKfxrdeigCMs7Aを完全一致で確認。MP4・承認範囲のタイトル説明・子ども向けではない・非公開を指定。説明にゲーム内の観測ニュース、観測日、VOICEPEAK小春六花、日本語字幕を明記。別作品画像は使わない。本人の2026-10-27承認に基づき、正式なAI/改変・合成コンテンツ開示を「あり」にする。ハッシュタグではない。

発行された動画ID/URLをすぐ記録。全文SRTをタイミング付き日本語手動字幕として投入。下書きなら字幕だけ公開し、動画本体は非公開維持。再読込で字幕公開済みと非公開を確認。SD/HD、申し立て・警告、タイトル説明・サムネを確認。通常プレーヤーで「日本語（自動生成）」と区別して手動日本語を選び、冒中末の表示を確認。親にURLと未確認事項を返す。公開・限定公開・予約公開、既存作品編集・削除は行わない。

## 定期タスクからの起動指示

2026-10-27同期ゲート検証: 正常入力、古い対象日、欠損、10時前の収集、未来日時、取得失敗、6時間超の取得、ハッシュ不一致をテスト済み。実Git取得は終了コード128で停止し、verifiedマーカーは生成されなかった。認証・ネットワーク原因の内訳とGitHub workflow有効状態/直近成功は未確認。実制作・投稿の通し試験は未実施。この失敗を解消し同期成功を確認するまで無人制作可能と扱わない。

「この既存SpaceMolt担当を継続。SPACEMOLT_AUTOMATION_RUNBOOK.mdと最新の本人指示を読み、対象日YYYY-MM-DDの当日データ鮮度・重複・PC接続・他担当競合を確認。親が管理する1件の実行として、原本保持の安全版経路で制作・QAし、正規Studioで指定IDへ非公開投稿と全文日本語字幕を完了。AI開示は本人承認済みの「あり」。認証/承認障害は保留報告。既存動画IDがあれば新規投稿せず状態を照合。削除なし、APIなし、スケジュール追加なし。URLと結果を親へ返す。」

## 2026-10-27 最終確認追記
通常sandboxの同期は getaddrinfo() thread failed to start で停止した。同じremoteへの正規require_escalated・今回限りの承認経路では取得成功。19:34:22 JST取得記録、コミット fd508fa0ec82641ff8240740a0019073312f07a6、github-actions[bot]による当日14:44:15 JSTの収集・結合データを確認し、必須5ファイルの鮮度とSHA256検証、準備ツール--checkに成功した。これは毎回無承認で実行できる保証ではない。定期実行時も必要な正規承認に従い、拒否・認証要求なら停止して報告する。恒久権限やネットワーク設定は変更しない。
定期タスクは親が1件だけ作成・管理し、子は作成しない。対象日取得成功と鮮度/ハッシュ検証後のみ制作へ進む。新規動画は指定チャンネルへ非公開、全文日本語手動字幕、正式AI開示あり。日付・ハッシュ・動画IDで重複防止し、処理・字幕・非公開を再確認して親へURLと完了通知を返す。承認待ち等は未完了として通知する。実制作の通し検証は未実施、今日の追加制作・投稿は行っていない。
# SpaceMolt 次回以降の公開方針（2026-10-29 本人指定）

2026-10-30 以降に新規制作する SpaceMolt ニュースは、当日データの鮮度・ハッシュ、内容、字幕、HD処理、著作権チェックなどを確認した後、指定チャンネル UCI9c3_9rpFKfxrdeigCMs7A に公開設定で投稿する。従来の非公開投稿指示より優先する。AI 使用は「はい」、子ども向けではない、全文日本語字幕、重複防止と原本保全を維持する。

2026-10-29 の FskfKShrFH8 とそれ以前の動画は、この方針変更の対象外であり、公開設定を変更しない。別チャンネルも対象外。既存の定期 automation の更新は親担当が別途実施し、この文書は更新完了を意味しない。



## 2026-11-10 手動CCの上側配置（SM04）
字幕配置の正本: C:/Users/mkryo/ai_anxiety_youtube_materials/00_templates/production_rules/series/spacemolt.md の SM04。今後の新規SpaceMoltは元SRTを保持し、本文・全cue時刻を変えず上側位置指定WebVTT/TTMLを別途生成してYouTube手動日本語CCに使う。上記のSRT投入の記載よりこの配置方針を優先する。焼込み字幕・題字の干渉と実表示を確認し、確認した端末/表示と未確認範囲を記録する。全端末固定を保証せず、視聴者個人のドラッグを全体設定とみなさない。11/9公開中 BTs8jZHqCGY は変更承認待ちの別件であり操作しない。他の最新本人指示と安全・公開条件は維持。上側表示の実証は未実施。


## CH-VP-NETWORK-HOLD-20261110 / 2026-11-10確認 / 遠隔操作の条件付き保留
VOICEPEAK小春六花・桜乃そらの公式EULA第14項(15)、実機v1.2.23同梱の汎用EULA第11項(15)に「本製品をネットワーク経由で操作する行為」の禁止を確認した。明示の利用許諾または公式な適用範囲の確認が得られるまで、AI/代理担当によるネットワーク越しのVOICEPEAK起動・新規合成・調整は、CLI・GUI・YMM連携を含め保留する。CLI機能の存在を例外とみなさず、ラッパー・担当・環境の変更で回避しない。UNKNOWN/結果不明の実行を盲目的に再試行しない。
本人が手元で自ら操作する場合は、この遠隔操作保留と区別する。VOICEPEAKを起動しない既存WAV/MP4の非合成編集・解析は対象外。過去成果を当然無効・削除必須とは扱わない。公開承認、素材の他条件、当日データ検証、既存の実聴免除・字幕配置方針は変更しない。
根拠: https://www.ah-soft.com/voice/rikka/eula.html / https://www.ah-soft.com/voice/sora/eula.html / C:/Program Files/VOICEPEAK/license-ja.txt
監査: C:/Users/mkryo/Documents/Codex/2026-11-10/source_audit_20261110_2videos/voicepeak_network_operation_addendum.md

この追記は上記「制作」手順3のVOICEPEAK合成段階と、定期起動文の制作指示に対する条件付き保留として優先する。台本・字幕・既存音声の非合成処理を一律停止しない。定期automation本体の更新は親担当が別途管理し、この文書追記は設定更新完了を意味しない。
