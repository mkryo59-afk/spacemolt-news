/**
 * run_pipeline.mjs
 * SpaceMolt動画作成パイプラインを1コマンドで実行するオーケストレータ
 *
 * 使用方法:
 *   node spacemolt/scripts/run_pipeline.mjs [YYYY-MM-DD] [--skip-tts] [--skip-video] [--skip-notion]
 *
 * オプション:
 *   --skip-brief   ニュース分析をスキップ（既存のnews_brief.jsonを使用）
 *   --skip-prompt  ChatGPT向け編集済みプロンプト生成をスキップ
 *   --skip-script  台本生成をスキップ（既存のnews_script_tts.txtを使用）
 *   --openai-script OpenAI APIで台本生成する（デフォルトはローカル生成）
 *   --tts ENGINE   音声エンジン: voicepeak（既定・ローカル無料・小春六花）| elevenlabs
 *   --skip-tts     音声生成をスキップ（既存のnews_audio.mp3を使用）
 *   --skip-video   動画生成をスキップ
 *   --skip-notion  Notionアップロードをスキップ
 *   --youtube      末尾に SpaceMolt 専用チャンネルへの YouTube 非公開アップロードを実行（既定は無し）
 *   --live         --youtube の実送信を許可（youtube.config.json の enabled も true が必要。無ければドライラン）
 *   --synthetic true|false  containsSyntheticMedia を動画ごとに指定（youtube_upload.mjs に渡す）
 *   --made-for-kids true|false  selfDeclaredMadeForKids を動画ごとに指定（youtube_upload.mjs に渡す）
 *
 * 前提条件:
 *   spacemolt/output/YYYY-MM-DD/report.json  ← merge_data.mjs で生成
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const args = process.argv.slice(2);
const DATE = args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date().toISOString().slice(0, 10);
const skipBrief  = args.includes('--skip-brief');
const skipPrompt = args.includes('--skip-prompt');
const skipScript = args.includes('--skip-script');
const openaiScript = args.includes('--openai-script');
const skipTts    = args.includes('--skip-tts');
const ttsEngine  = (() => { const i = args.indexOf('--tts'); return i >= 0 && args[i + 1] ? args[i + 1] : 'voicepeak'; })();
const skipVideo  = args.includes('--skip-video');
const skipNotion = args.includes('--skip-notion');
const doYoutube  = args.includes('--youtube');
const ytLive     = args.includes('--live');
const ytOpt = (n) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : ''; };
const ytSynthetic = ytOpt('--synthetic');
const ytKids = ytOpt('--made-for-kids');

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPTS_DIR, '..');
const OUTPUT_DIR = path.join(REPO_ROOT, 'output', DATE);

function step(name, cmd) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`▶ ${name}`);
  console.log(`${'─'.repeat(60)}`);
  try {
    execSync(cmd, { stdio: 'inherit' });
    console.log(`✓ ${name} 完了`);
  } catch (err) {
    console.error(`✗ ${name} 失敗`);
    process.exit(1);
  }
}

function checkFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    console.error(`エラー: ${label} が見つかりません: ${filePath}`);
    process.exit(1);
  }
}

// ── 開始 ──────────────────────────────────────────────────
console.log('━'.repeat(60));
console.log(`SpaceMolt 動画作成パイプライン`);
console.log(`日付: ${DATE}`);
console.log(`出力先: ${OUTPUT_DIR}`);
console.log(`分析: ${skipBrief ? 'スキップ' : '実行'}`);
console.log(`プロンプト: ${skipPrompt ? 'スキップ' : '実行'}`);
console.log(`台本: ${skipScript ? 'スキップ' : (openaiScript ? 'OpenAI生成' : 'ローカル生成')}`);
console.log(`TTS: ${skipTts ? 'スキップ' : `実行（${ttsEngine}）`}`);
console.log(`動画: ${skipVideo ? 'スキップ' : '実行'}`);
console.log(`Notion: ${skipNotion ? 'スキップ' : '実行'}`);
console.log(`YouTube: ${doYoutube ? (ytLive ? '実行（--live、config.enabled が true なら実送信）' : 'ドライラン') : 'なし'}`);
console.log('━'.repeat(60));

// 前提ファイル確認
checkFile(path.join(OUTPUT_DIR, 'report.json'), 'report.json');

// ── Step 0: ニュース分析 ──────────────────────────────────
if (!skipBrief) {
  step('ニュース分析（news_brief.json生成）', `node "${path.join(SCRIPTS_DIR, 'analyze_report.mjs')}" ${DATE}`);
} else {
  checkFile(path.join(OUTPUT_DIR, 'news_brief.json'), 'news_brief.json（--skip-brief指定）');
  console.log('\n⏭ ニュース分析スキップ（既存ファイル使用）');
}

// ── Step 1: ChatGPT向け編集済みプロンプト生成 ─────────────
if (!skipPrompt) {
  step('ChatGPT向けプロンプト生成', `node "${path.join(SCRIPTS_DIR, 'make_prompt.mjs')}" ${DATE}`);
} else {
  console.log('\n⏭ ChatGPT向けプロンプト生成スキップ');
}

// ── Step 2: 台本生成 ──────────────────────────────────────
if (!skipScript) {
  const scriptGenerator = openaiScript ? 'generate_script.mjs' : 'generate_script_local.mjs';
  const label = openaiScript ? '台本生成（OpenAI）' : '台本生成（ローカル）';
  step(label, `node "${path.join(SCRIPTS_DIR, scriptGenerator)}" ${DATE}`);
} else {
  // 手動台本（## ■ 章見出し付き news_script.md）があれば、読み上げ用テキストを毎回そこから作り直す
  const mdPath = path.join(OUTPUT_DIR, 'news_script.md');
  if (fs.existsSync(mdPath) && /^##\s/m.test(fs.readFileSync(mdPath, 'utf8'))) {
    step('台本テキスト整形（news_script.md → tts/subtitles）', `node "${path.join(SCRIPTS_DIR, 'make_tts_text.mjs')}" ${DATE}`);
  }
  checkFile(path.join(OUTPUT_DIR, 'news_script_tts.txt'), 'news_script_tts.txt（--skip-script指定）');
  console.log('\n⏭ 台本生成スキップ（既存ファイル使用）');
}

// ── Step 3: 音声生成 ──────────────────────────────────────
if (!skipTts) {
  if (ttsEngine === 'elevenlabs') {
    step('音声生成（ElevenLabs TTS）', `node "${path.join(SCRIPTS_DIR, 'elevenlabs_tts.mjs')}" ${DATE}`);
  } else if (ttsEngine === 'voicepeak') {
    // VOICEPEAK CLI: 音声と一緒に実測タイミングの news_subtitles.srt も作る（generate_assets は Whisper をスキップする）
    step('音声生成（VOICEPEAK 小春六花）', `node "${path.join(SCRIPTS_DIR, 'voicepeak_tts.mjs')}" ${DATE}`);
  } else {
    console.error(`エラー: 未知の --tts エンジン: ${ttsEngine}（voicepeak | elevenlabs）`);
    process.exit(1);
  }
} else {
  checkFile(path.join(OUTPUT_DIR, 'news_audio.mp3'), 'news_audio.mp3（--skip-tts指定）');
  console.log('\n⏭ 音声生成スキップ（既存ファイル使用）');
}

// ── Step 3.5: 背景切替タイムライン（章見出し × 実測タイミング） ──
if (fs.existsSync(path.join(OUTPUT_DIR, 'voicepeak_manifest.json'))) {
  step('背景タイムライン生成', `node "${path.join(SCRIPTS_DIR, 'make_timeline.mjs')}" ${DATE}`);
}

// ── Step 4: 字幕・背景素材生成 ────────────────────────────
step('字幕・背景素材生成', `node "${path.join(SCRIPTS_DIR, 'generate_assets.mjs')}" ${DATE}`);

// ── Step 5: 動画ビルド ────────────────────────────────────
if (!skipVideo) {
  step('動画ビルド（FFmpeg）', `node "${path.join(SCRIPTS_DIR, 'build_video.mjs')}" ${DATE}`);
} else {
  console.log('\n⏭ 動画ビルドスキップ');
}

// ── Step 6: Notionアップロード ────────────────────────────
if (!skipNotion) {
  step('Notionアップロード', `node "${path.join(SCRIPTS_DIR, 'notion_upload.mjs')}" ${DATE}`);
} else {
  console.log('\n⏭ Notionアップロードスキップ');
}

// ── Step 7: YouTube 非公開アップロード（--youtube 指定時のみ。既定は無し） ──
if (doYoutube) {
  const ytArgs = [DATE, ytLive ? '--live' : '', ytSynthetic ? `--synthetic ${ytSynthetic}` : '', ytKids ? `--made-for-kids ${ytKids}` : ''].filter(Boolean).join(' ');
  step('YouTube アップロード（SpaceMolt専用・非公開）', `node "${path.join(SCRIPTS_DIR, 'youtube_upload.mjs')}" ${ytArgs}`);
}

// ── 完了サマリー ──────────────────────────────────────────
console.log('\n' + '━'.repeat(60));
console.log('✓ パイプライン完了');
console.log(`出力フォルダ: ${OUTPUT_DIR}`);
const mp4 = path.join(OUTPUT_DIR, 'spacemolt_news.mp4');
if (fs.existsSync(mp4)) {
  const size = fs.statSync(mp4).size;
  console.log(`動画: spacemolt_news.mp4 (${(size / 1024 / 1024).toFixed(1)} MB)`);
}
console.log('━'.repeat(60));
