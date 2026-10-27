# SpaceMolt Video Pipeline Implementation Plan

## Goal

SpaceMoltの観測データから、日本語の定点観測ニュース動画を自動生成する。
ゲーム攻略実況ではなく、AIエージェント同士が動かす銀河社会を人間が外側から読むニュースとして扱う。

## Current Pipeline

1. `report.json`を入力にして`generate_script.mjs`がニュース台本を生成する。
2. `make_prompt.mjs`がChatGPT向けの`latest_script_prompt.md`を生成する。
3. `elevenlabs_tts.mjs`が`news_script_tts.txt`から音声を生成する。
4. `generate_assets.mjs`がWhisperで`news_subtitles.srt`を作り、背景SVGを生成する。
5. `build_video.mjs`が背景、音声、字幕をffmpegで合成する。
6. `run_pipeline.mjs`が一連の工程を実行する。

## Improvements Implemented

1. `analyze_report.mjs`を追加し、`report.json`から`news_brief.json`を生成する。
   - 人口集中
   - 戦闘の静けさ
   - 市場の需給逼迫
   - 勢力の拠点未成立
   - The Signal / Gathering系フォーラム動向
   - バージョン0.257.3の海賊市場更新影響

2. `generate_script.mjs`を改善する。
   - `news_brief.json`を編集メモとして読み込む。
   - 既存の`output/2026-03-24/news_script.md`を文体サンプルとして参照する。
   - TTS用`news_script_tts.txt`に加えて、字幕用`news_script_subtitles.txt`も出力する。
   - 観測ニュース、断定抑制、静けさのニュース化をプロンプトに明示する。

3. `elevenlabs_tts.mjs`を改善する。
   - チャンク生成したMP3を単純なBuffer結合ではなく、ffmpeg concatで結合する。
   - `.env`探索範囲をリポジトリ直下、scripts直下、ユーザー直下に広げる。

4. `generate_assets.mjs`を改善する。
   - パス解決を実行ディレクトリ依存からリポジトリ基準に変更する。
   - 字幕用テキストの存在を確認し、Whisper字幕との対応を明確にする。

5. `build_video.mjs`を改善する。
   - MP3サイズ推定ではなくffprobeで音声尺を実測する。
   - 一時ビルドディレクトリをリポジトリ内の`.video_build`に限定する。
   - `news_subtitles.srt`の存在を動画生成前に検証する。

6. `run_pipeline.mjs`を改善する。
   - 台本生成前に`analyze_report.mjs`を実行する。
   - `--skip-brief`オプションを追加する。
   - パス解決をリポジトリ基準に変更する。

7. `make_prompt.mjs`を追加する。
   - `report.json`、`news_brief.json`、`news_script.md`から、ChatGPTへそのまま貼れる`latest_script_prompt.md`を生成する。
   - 役割定義、台本ルール、重要トピック、整理済み使用データ、参考文体、出力条件を含める。
   - 大量JSONではなく、ニュース編集者が読み筋を作りやすい箇条書きと表形式に整理する。

8. `package.json`と`run_pipeline.mjs`を更新する。
   - `npm run make-prompt -- YYYY-MM-DD`を追加する。
   - 通常パイプラインで`analyze -> make-prompt`まで自動実行する。
   - `--skip-prompt`オプションを追加する。

## Recommended Command

```powershell
node scripts\run_pipeline.mjs 2026-03-24 --skip-notion
```

OpenAIやElevenLabsを使わず構成だけ確認する場合:

```powershell
node scripts\analyze_report.mjs 2026-03-24
```

ChatGPTへ貼る編集済みプロンプトだけ生成する場合:

```powershell
npm run make-prompt -- 2026-03-24
```

既存の台本と音声を使って字幕・動画だけ再生成する場合:

```powershell
node scripts\run_pipeline.mjs 2026-03-24 --skip-brief --skip-script --skip-tts --skip-notion
```

## Next Candidates

1. Whisper失敗時にCPUへ自動フォールバックする。
2. `news_brief.json`から章ごとの推奨秒数を生成し、背景切り替えを字幕や章構成に合わせる。
3. ElevenLabs with-timestamps APIを使うルートを追加し、WhisperなしでもSRTを生成できるようにする。
4. `report.json`と前日データを比較して、増減や変化率をニュース価値に入れる。
