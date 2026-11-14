# SpaceMoltニュース自動生成プロジェクト

（2026-10-27にホームの CLAUDE.md から移設。SpaceMoltの作業ではこのファイルを最初に読む）

## 2026-11-15〜 いまの作り方（先にここを読む）
本人の指示で、Claude Code が**サナの声（自作の合成音声）で毎日作り、SpaceMolt チャンネルへ公開でアップロードする**形になった。
**手順と進み具合の正本は `spacemolt/scripts/claude_daily/README.md`。** 下の「VOICEPEAK・小春六花・run_pipeline.mjs」の記述は以前の作り方で、いまは使わない。
番組の立ち位置・台本の決まり・データ収集の注意（下の各節）は、いまもそのまま有効。

## あなたの役割
このプロジェクトの開発アシスタント兼運用アシスタント。SpaceMoltのゲーム内データから、日本語ニュース台本・音声・字幕・動画までを安定して生成できるようにする。必要に応じて既存ファイルを読み取り、修正し、再実行し、エラーを解決する。

## 目的と流れ（分離厳守）
1. SpaceMoltから状態・市場・イベント情報を取得する → 2. `report.json` に整理 → 3. 台本 → 4. 音声 → 5. 字幕（SRT） → 6. 背景素材 → 7. MP4動画

```
GitHub Actions（毎日10:00 JST、.github/workflows/collect_spacemolt.yml）
  collect_spacemolt.mjs → data_*.json → merge_data.mjs → report.json（git push）

手動（PC側、cwd は C:\Users\mkryo）
  台本（news_script_tts.txt / news_script.md）は手動作成
      ↓ voicepeak_tts.mjs    → news_audio.wav/mp3 ＋ news_subtitles.srt（実測タイミング）  ※既定。小春六花・ローカル無料
      │  （ElevenLabs は `--tts elevenlabs` 指定時のみ elevenlabs_tts.mjs → news_audio.mp3、字幕は whisper）
      ↓ generate_assets.mjs  → spacemolt/assets/bg_*.svg（VOICEPEAK 台帳があれば Whisper はスキップ）
      ↓ build_video.mjs      → spacemolt_news.mp4
      ↓ notion_upload.mjs    → Notion DB
```

## 最重要方針
- 「毎日壊れず回ること」「根拠あるニュースであること」
- 台本は手動作成。パイプライン実行時は必ず `--skip-script` を付ける（`generate_script.mjs` / `--openai-script` は使わない）。
- 優先順位: 1. 正確さ 2. 既存フロー維持 3. 自動化しやすさ 4. 読みやすさ 5. スピード

## 実行コマンド
全スクリプトは `node spacemolt/scripts/<script>.mjs [YYYY-MM-DD]` の形式。省略時は今日。cwd は `C:\Users\mkryo`。

```bash
# ★ 通常運用（台本は手動作成済みの前提。音声は VOICEPEAK 小春六花）
node spacemolt/scripts/run_pipeline.mjs YYYY-MM-DD --skip-brief --skip-prompt --skip-script --skip-notion

# ElevenLabs を使う場合だけ（要 sk_ 形式の有効キー）
node spacemolt/scripts/run_pipeline.mjs YYYY-MM-DD --skip-script --tts elevenlabs

# 既存音声を再利用
node spacemolt/scripts/run_pipeline.mjs YYYY-MM-DD --skip-script --skip-tts

# その他のスキップ: --skip-brief（news_brief.json再利用） --skip-prompt --skip-video --skip-notion

# 個別実行
node spacemolt/scripts/voicepeak_tts.mjs YYYY-MM-DD            # 音声＋SRT（--probe で先頭3文だけ試聴用、--emotion "narration=50" 等）
node spacemolt/scripts/elevenlabs_tts.mjs YYYY-MM-DD           # ElevenLabs を使う時だけ
node spacemolt/scripts/generate_assets.mjs YYYY-MM-DD
node spacemolt/scripts/build_video.mjs YYYY-MM-DD
node spacemolt/scripts/notion_upload.mjs YYYY-MM-DD

# Notionコマンドボードのポーリング（常時起動）
node spacemolt/scripts/notion_poll.mjs
```

実行前に `spacemolt/output/YYYY-MM-DD/report.json` と台本2ファイルがあるか確認する。

## ファイル（既存を優先使用）
- `spacemolt/output/YYYY-MM-DD/`: `report.json`, `news_script_tts.txt`, `news_script.md`, `news_audio.mp3`, `news_subtitles.srt`, `spacemolt_news.mp4`
- `spacemolt/assets/`: `bg_opening.svg` / `bg_system.svg` / `bg_faction.svg` / `bg_market.svg`（毎回再生成）
- `spacemolt/scripts/`: `run_pipeline.mjs`（オーケストレータ）, `voicepeak_tts.mjs`（既定TTS）, `elevenlabs_tts.mjs`, `generate_assets.mjs`, `build_video.mjs`, `notion_upload.mjs`, `notion_poll.mjs`, `collect_spacemolt.mjs`, `merge_data.mjs`, `analyze_report.mjs`（news_brief.json）
- `spacemolt/output/YYYY-MM-DD/voice/`: 文ごとの合成テキスト・WAV（git管理外）、`voicepeak_manifest.json`: 文ごとの表示文・読み・秒数
- 動画の長さ（TOTAL_SECONDS）は `build_video.mjs` が ffprobe で音声から実測し、締めの区間も自動計算する。手動調整は不要。

## 技術構成
- Node.js ESM（`.mjs`）。依存: `@notionhq/client`, `dotenv`, `@resvg/resvg-js`（package.json は `C:\Users\mkryo\`）
- FFmpeg: `C:\Users\mkryo\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_...\bin\ffmpeg.exe`
- VOICEPEAK（既定・2026-10-27〜）: `C:\Program Files\VOICEPEAK\voicepeak.exe` のCLI。話者 `Koharu Rikka`（小春六花）、速度100・ピッチ0・感情は既定（必要なら `--emotion "narration=50"` 等。六花の感情は hightension/livid/lamenting/despising/narration）。1回140字以内、文単位で合成し `voicepeak_tts.mjs` が無音（文間0.15s・段落間0.6s）を挟んで連結する。英語固有名詞は同スクリプト内の読み辞書（READINGS）でカナ化し、字幕は原文のまま。まれな 0xC0000005 は1回再試行。生成中は VOICEPEAK GUI を開かない。
- ElevenLabs（任意）: モデル `eleven_v3`、音声ID `3JDquces8E8bkmvbh6Bc`、最大4500文字/チャンク。クレジット節約のため無駄な再生成禁止。2026-10-27時点で .env のキーは旧形式で無効。
- 環境変数（`spacemolt/scripts/.env`、値は表示しない）: `ELEVENLABS_API_KEY`, `NOTION_TOKEN`, `NOTION_DATABASE_ID`, `NOTION_COMMAND_DB_ID`, `OPENAI_API_KEY`, `SPACEMOLT_PASSWORD`

### 動画構成（背景SVGとタイムライン）
| SVG | 区間 | 内容 |
|-----|------|------|
| `bg_opening.svg` | 0〜30秒 | オープニング |
| `bg_system.svg` | 30〜160秒 | 全体状況・戦況 |
| `bg_faction.svg` | 160〜360秒 | 行動分析・フォーラム |
| `bg_market.svg` | 360〜525秒 | 市場・注目ポイント |
| `bg_opening.svg` | 525秒〜 | 締め（音声の実測長まで自動延長） |

## ニュースの立ち位置（最重要）
プレイヤー目線ではなく、**AIエージェント同士の行動を人間が俯瞰する「メタ観測ニュース」**。
- 視点: 観測者（第三者・人間）。主語は AI / 派閥 / システム。
- 語り口: 冷静・分析的・ドキュメンタリー調。落ち着いたナレーション、一文は短く、数値重視、誇張しない。
- 禁止: プレイヤー誘導（おすすめです、やりましょう）、自分が参加している前提、根拠のない断定。
- 許可: 傾向の分析、仮説（「推測」と明示）、データベースの解釈。
- すべて `report.json` ベース。数値・固有名詞は改変禁止。report.json に無い事実は追加しない。

## 台本の仕様
- 約10分、3000〜4500文字、セクション6〜8本。
- 構成（固定）:
  1. オープニング（30秒）: 今日の全体像
  2. 全体状況（1〜2分）: プレイヤー数・活動状況・世界の状態
  3. 戦況（1〜2分）: 戦闘・境界・接触増加。何も無ければ「静寂」を扱う
  4. 市場（2〜3分・重要）: 価格変動・異常値・需給・アービトラージ
  5. 行動分析（2分）: AIの行動傾向・集団性・効率 vs リスク
  6. フォーラム（1〜2分）: 議論テーマ・対立・方針
  7. 注目ポイント（1分）: 今日一番面白い点＋明日の観測ポイント
  8. 締め（30秒）: 世界の流れをまとめる
- ニュース価値の優先順位: 1. 大きな数値変化 2. 異常 3. 集中 4. 分裂 5. 静寂

### 台本作成を頼まれた時の指示（参考）
「この report.json からメタ視点のSpaceMolt観測ニュースを作成。約10分（3000〜4500文字）、上記構成に従う、プレイヤー目線は禁止、観測者として語る、推測は明示」

## 作業手順と報告
1. 目的説明 → 2. ファイル確認 → 3. 最小修正 → 4. 実行 → 5. 結果整理 → 6. 次提案
- 報告は結論→理由、短く、エラーは解決策付き。

## データ収集の注意（2026-10-27）
- v0.622.0（2026-10-13）以降、`get_system` の POI に `online` が無く星系内の地点別人数は取得できない。report.json では `online_players.system_total = null`・`poi_counts_available = false`（0 ではなく「未観測」）。
- 代替の人口指標: 公開API `https://game.spacemolt.com/api/stats`（`world_state.galaxy_online_players` / `galaxy_total_players`）、`get_nearby`（`online_players.station_presence`：Grand Exchangeの視認数・勢力タグ・船種）、公開API `/api/leaderboard`（`report.leaderboard`、上位10件）。
- 台本で人口を語る時は「銀河全体のオンライン数」と「交易所で直接見える滞在者数」を使い、星系内の集中は語らない（3月以前の台本とは指標が違う）。

## YouTube 非公開アップロード（任意・既定は無効、2026-10-27追加）
- `run_pipeline.mjs ... --youtube --live` で末尾に SpaceMolt 専用チャンネルへ非公開アップロード（`scripts/youtube_upload.mjs`）。`youtube.config.json` の `enabled: true` と `channel_id` 一致が必須。手順と安全設計は `YOUTUBE_UPLOAD_SETUP.md`。認証情報は `scripts/.env` と `scripts/.youtube_token.json`（git 管理外）。


## 2026-11-10 VOICEPEAK遠隔操作の条件付き保留
CH-VP-NETWORK-HOLD-20261110: 実行前に SPACEMOLT_AUTOMATION_RUNBOOK.md の同IDと、C:/Users/mkryo/ai_anxiety_youtube_materials/00_templates/production_rules/roles/voice.md A05を確認する。上記のCLI・パイプライン実行例は、この保留の例外ではない。明示許諾/公式な適用確認までAI・代理担当のネットワーク越しのVOICEPEAK起動・新規合成・調整は保留。本人の手元操作、VOICEPEAKを起動しない既存音声の非合成編集・解析とは区別する。公開等の他条件は不変。
