import { Resvg } from '@resvg/resvg-js';
import fs from 'fs';
import { execFileSync, execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const defaultBinDir = 'C:\\Users\\mkryo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1-full_build\\bin';
const defaultFfmpeg = path.join(defaultBinDir, 'ffmpeg.exe');
const defaultFfprobe = path.join(defaultBinDir, 'ffprobe.exe');
const FFMPEG = process.env.FFMPEG_PATH || (fs.existsSync(defaultFfmpeg) ? defaultFfmpeg : 'ffmpeg');
const FFPROBE = process.env.FFPROBE_PATH || (fs.existsSync(defaultFfprobe) ? defaultFfprobe : 'ffprobe');

const DATE = process.argv[2] || new Date().toISOString().slice(0, 10);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(repoRoot, 'output', DATE);
const ASSETS_DIR = path.join(repoRoot, 'assets');
const BUILD_DIR  = path.join(repoRoot, '.video_build');

// ── TOTAL_SECONDS: ffprobeで音声長を実測 ──────────────────
const audioFile = path.join(OUTPUT_DIR, 'news_audio.mp3');
if (!fs.existsSync(audioFile)) {
  console.error(`エラー: ${audioFile} が見つかりません`);
  process.exit(1);
}
const audioSize = fs.statSync(audioFile).size;
let TOTAL_SECONDS = 0;
try {
  const duration = execFileSync(FFPROBE, [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    audioFile
  ], { encoding: 'utf8' }).trim();
  TOTAL_SECONDS = Math.ceil(Number(duration));
} catch (err) {
  console.warn(`警告: ffprobeで音声長を取得できませんでした。MP3サイズ推定にフォールバックします: ${err.message}`);
  TOTAL_SECONDS = Math.round(audioSize / 16000);
}
if (!Number.isFinite(TOTAL_SECONDS) || TOTAL_SECONDS <= 0) {
  console.error('エラー: 音声長を計算できません');
  process.exit(1);
}
console.log(`音声サイズ: ${audioSize} bytes → TOTAL_SECONDS: ${TOTAL_SECONDS}秒`);

// ── セクション別タイムライン（最終区間は自動計算）────────────
const FIXED_SEGMENTS = [
  { svg: 'bg_opening.svg', start: 0,   duration: 30  },  // オープニング
  { svg: 'bg_system.svg',  start: 30,  duration: 130 },  // 全体状況・戦況
  { svg: 'bg_faction.svg', start: 160, duration: 200 },  // 行動分析・フォーラム
  { svg: 'bg_market.svg',  start: 360, duration: 165 },  // 市場・注目ポイント
];
const CLOSING_START = 525;
// video_timeline.json（make_timeline.mjs が章見出し＋実測タイミングから生成）があればそれを優先。
// 無ければ従来の固定秒数（10分構成）にフォールバックする。
const timelinePath = path.join(OUTPUT_DIR, 'video_timeline.json');
let segments;
if (fs.existsSync(timelinePath)) {
  const tl = JSON.parse(fs.readFileSync(timelinePath, 'utf8'));
  segments = (tl.segments ?? []).map(s => ({ svg: s.svg, start: s.start, duration: s.duration }));
  if (segments.length) {
    const last = segments.at(-1);
    last.duration = Math.max(1, +(TOTAL_SECONDS - last.start).toFixed(3));  // 最終区間は音声長まで
    console.log(`タイムライン: video_timeline.json（${segments.length}区間）`);
  }
}
if (!segments || !segments.length) {
  segments = [
    ...FIXED_SEGMENTS,
    { svg: 'bg_opening.svg', start: CLOSING_START, duration: Math.max(10, TOTAL_SECONDS - CLOSING_START) },  // 締め
  ];
  console.log('タイムライン: 固定秒数（フォールバック）');
}

fs.mkdirSync(BUILD_DIR, { recursive: true });

// ── 1. SVG → PNG変換 ──────────────────────────────────────
console.log('\n1. SVG → PNG変換中...');
const seen = new Set();
for (const seg of segments) {
  if (seen.has(seg.svg)) continue;
  seen.add(seg.svg);
  const svgPath = path.join(ASSETS_DIR, seg.svg);
  const pngPath = path.join(BUILD_DIR, seg.svg.replace('.svg', '.png'));
  if (!fs.existsSync(svgPath)) {
    console.error(`エラー: ${svgPath} が見つかりません`);
    process.exit(1);
  }
  const svgData = fs.readFileSync(svgPath);
  const resvg = new Resvg(svgData, { fitTo: { mode: 'width', value: 1920 } });
  const rendered = resvg.render();
  fs.writeFileSync(pngPath, rendered.asPng());
  console.log(`  ✓ ${seg.svg} → ${path.basename(pngPath)}`);
}

// ── 2. セグメント別動画を生成 ──────────────────────────────
console.log('\n2. セグメント動画生成中...');
const segVideos = [];
for (let i = 0; i < segments.length; i++) {
  const seg = segments[i];
  const pngPath = path.join(BUILD_DIR, seg.svg.replace('.svg', '.png'));
  const outPath = path.join(BUILD_DIR, `seg_${i}.mp4`);

  const cmd = `"${FFMPEG}" -y -loop 1 -i "${pngPath}" -t ${seg.duration} -vf "scale=1920:1080,fps=24" -c:v libx264 -preset fast -pix_fmt yuv420p "${outPath}"`;
  execSync(cmd, { stdio: 'pipe' });
  segVideos.push(outPath);
  console.log(`  ✓ セグメント${i+1}: ${seg.svg.replace('.svg','')} (${seg.duration}秒)`);
}

// ── 3. セグメントを結合 ────────────────────────────────────
console.log('\n3. 映像セグメント結合中...');
const listFile = path.join(BUILD_DIR, 'segments.txt');
fs.writeFileSync(listFile, segVideos.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));

const videoOnly = path.join(BUILD_DIR, 'video_only.mp4');
execSync(`"${FFMPEG}" -y -f concat -safe 0 -i "${listFile}" -c copy "${videoOnly}"`, { stdio: 'pipe' });
console.log('  ✓ 映像結合完了');

// ── 4. 音声と合成（字幕焼き込み） ──────────────────────────
console.log('\n4. 音声合成 + 字幕焼き込み中...');
const srtFile = path.join(OUTPUT_DIR, 'news_subtitles.srt');
const finalVideo = path.join(OUTPUT_DIR, 'spacemolt_news.mp4');
if (!fs.existsSync(srtFile)) {
  console.error(`エラー: ${srtFile} が見つかりません`);
  process.exit(1);
}

// 2026-11-28 字幕の折り返しをこちらで決める（焼き込みの自動折り返しは英語名・数字の途中で切れた: 11/13「4／万5241個」、11/22「Sol Centra／l」）。
// 焼き込み用の写し news_subtitles_burn.srt だけに改行を入れ、WrapStyle=2（自動折り返しなし）で焼く。元の SRT（YouTube 用の字幕・vtt の元）はそのまま。
const LINE_EM = 21; // 1行の幅（全角1字=1）。11/22 の 9:20 で全角10字＋半角24字（約22）で折り返されたので少し短めに
const charW = c => (/[\x20-\x7e]/.test(c) ? (/[A-Z0-9MW]/.test(c) ? 0.65 : 0.55) : 1);
const NO_START = /[、。，．,.!?！？ー）」』〉》】ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ々…・:：%％]/;
const canBreak = (a, b) => {
  if (!a || !b || NO_START.test(b) || /[（「『〈《【]/.test(a)) return false;
  if (/[A-Za-z0-9.,'&+\-]/.test(a) && /[A-Za-z0-9.,'&+\-]/.test(b)) return false; // 英語名・数字の途中
  if (/[0-9]/.test(a)) return false;                                              // 数字の直後（「4／万」「8／です」）。数字の前は切ってよい
  if (/[万億兆]/.test(b) || (/[万億兆]/.test(a) && /[0-9０-９]/.test(b))) return false;
  if (b === 'さ' && /[A-Za-z]/.test(a)) return false;                             // 名前と「さん」の間
  if (a === ' ' && /[A-Za-z]/.test(b)) return true;
  if (b === ' ') return false;
  if (/[A-Za-z]/.test(a) && b !== ' ' && /[A-Za-z]/.test(b)) return false;
  return true;
};
function wrapLine(text) {
  const t = text.replace(/\s*\n\s*/g, ' ').trim();
  const chars = [...t]; const W = chars.reduce((s, c) => s + charW(c), 0);
  if (W <= LINE_EM) return t;
  const n = Math.ceil(W / (LINE_EM * 0.9)); const target = W / n; // 行数は少し余裕を見て決める（ぎりぎり2行だと語の途中で切るしかなくなる）
  const lines = []; let i = 0;
  while (i < chars.length) {
    let w = 0, best = -1, bestScore = Infinity, rest = 0;
    for (let k = i; k < chars.length; k++) rest += charW(chars[k]);
    if (rest <= LINE_EM) { lines.push(chars.slice(i).join('').trim()); break; }
    const left = n - lines.length - 1; // この行の後に残る行数
    for (let j = i; j < chars.length; j++) {
      w += charW(chars[j]);
      if (w > LINE_EM) break;
      if (!canBreak(chars[j], chars[j + 1])) continue;
      if (rest - w > Math.max(left, 1) * LINE_EM) continue; // 残りが入りきらない切り方はしない
      const a = chars[j], b = chars[j + 1];
      // 切りやすさ: 句読点の後 > 英語名の区切り > 助詞の後・英字と日本語の境目 > それ以外（語の途中になりやすい）
      const pen = /[、。，！？]/.test(a) ? 0 : a === ' ' ? 0.3
        : (/[はがをにでのもとへや]/.test(a) && !/[ぁ-ん]/.test(b)) || (/[A-Za-z]/.test(a) !== /[A-Za-z]/.test(b)) ? 0.6
        : /[はがをにでのもとへや]/.test(a) ? 1.2
        : /[ァ-ヶー]/.test(a) && /[ァ-ヶー]/.test(b) ? 5 : 3; // カタカナ語の途中（「ク／レジット」）は特に避ける
      const score = Math.abs(w - target) * 0.4 + pen;
      if (score < bestScore) { bestScore = score; best = j; }
    }
    if (best < 0) { // 切れる所がない時は幅いっぱいで切る
      w = 0; best = i; for (let j = i; j < chars.length && w + charW(chars[j]) <= LINE_EM; j++) { w += charW(chars[j]); best = j; }
    }
    lines.push(chars.slice(i, best + 1).join('').trim()); i = best + 1;
  }
  return lines.filter(Boolean).join('\n');
}
const burnSrt = path.join(OUTPUT_DIR, 'news_subtitles_burn.srt');
const srtBlocks = fs.readFileSync(srtFile, 'utf8').replace(/^﻿/, '').replace(/\r/g, '').trim().split(/\n\n+/);
fs.writeFileSync(burnSrt, srtBlocks.map(b => {
  const ls = b.split('\n'); return [ls[0], ls[1], wrapLine(ls.slice(2).join('\n'))].join('\n');
}).join('\n\n') + '\n', 'utf8');

const subtitleFilter = `subtitles='${burnSrt.replace(/\\/g, '/').replace(/:/g, '\\:')}':force_style='FontName=Arial,FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Shadow=1,Alignment=2,MarginV=40,WrapStyle=2'`;

const finalCmd = `"${FFMPEG}" -y -i "${videoOnly}" -i "${audioFile}" -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -vf "${subtitleFilter}" -movflags +faststart "${finalVideo}"`;
execSync(finalCmd, { stdio: 'pipe' });

// ── 5. 後片付け ────────────────────────────────────────────
segVideos.forEach(f => { try { fs.unlinkSync(f); } catch {} });
try { fs.unlinkSync(videoOnly); } catch {}
try { fs.unlinkSync(listFile); } catch {}

const stat = fs.statSync(finalVideo);
console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log(`✓ 完成: ${finalVideo}`);
console.log(`  サイズ: ${(stat.size / 1024 / 1024).toFixed(1)} MB`);
console.log('  解像度: 1920x1080 / H.264 / AAC 192kbps');
console.log('  YouTube推奨フォーマット: ✓');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
