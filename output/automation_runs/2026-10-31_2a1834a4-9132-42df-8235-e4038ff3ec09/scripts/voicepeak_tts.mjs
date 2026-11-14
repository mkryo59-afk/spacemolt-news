import './preserve_files.mjs';
/**
 * voicepeak_tts.mjs
 * VOICEPEAK CLI（小春六花）で news_script_tts.txt を文単位に合成し、
 * 連結した news_audio.wav / news_audio.mp3 と、実測タイミングの news_subtitles.srt を生成する。
 * （ElevenLabs・Whisper を使わないローカル無料ルート。2026-10-27 導入）
 *
 * 使用方法:
 *   node spacemolt/scripts/voicepeak_tts.mjs [YYYY-MM-DD] [オプション]
 *
 * オプション:
 *   --probe            先頭3文だけ生成して output/DATE/voice_probe/ に出す（設定の試聴用。本番ファイルは触らない）
 *   --narrator NAME    既定 "Koharu Rikka"（--list-narrator の表記）
 *   --emotion EXPR     既定 なし（CLI既定）。例: "narration=50" / "hightension=30"
 *   --speed N          既定 100（50-200）
 *   --pitch N          既定 0（-300〜300）
 *   --gap-sentence S   文と文の間に足す無音秒。既定 0.15
 *   --gap-paragraph S  段落間に足す無音秒。既定 0.6
 *   --force            既存の voice/*.wav を無視して全文を作り直す
 *
 * 出力（output/DATE/）:
 *   voice/NNN.txt / NNN.wav   文ごとの合成テキスト（読み置換後）とWAV
 *   voicepeak_manifest.json   文ごとの表示テキスト・読み・秒数・設定
 *   news_audio.wav / news_audio.mp3
 *   news_subtitles.srt        表示テキスト（英語名はそのまま）＋実測タイミング
 *
 * 落とし穴（Codex側の運用記録より）:
 *   - 1回の --text は140文字以内に収める
 *   - まれに 0xC0000005（3221225477 / -1073741819）で落ちる → 同じ文を1回だけ再試行
 *   - VOICEPEAK GUI を同時に開いていると失敗することがある
 */

import fs from 'fs';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const DATE = args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date().toISOString().slice(0, 10);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] != null ? args[i + 1] : def; };
const PROBE = args.includes('--probe');
const FORCE = args.includes('--force');
const NARRATOR = opt('--narrator', 'Koharu Rikka');
const EMOTION = opt('--emotion', '');
const SPEED = String(opt('--speed', '100'));
const PITCH = String(opt('--pitch', '0'));
const GAP_SENTENCE = Number(opt('--gap-sentence', '0.15'));
const GAP_PARAGRAPH = Number(opt('--gap-paragraph', '0.6'));
const MAX_CHARS = 140;

const VOICEPEAK = process.env.VOICEPEAK_EXE || 'C:\\Program Files\\VOICEPEAK\\voicepeak.exe';
const defaultBinDir = 'C:\\Users\\mkryo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1-full_build\\bin';
const FFMPEG = process.env.FFMPEG_PATH || (fs.existsSync(path.join(defaultBinDir, 'ffmpeg.exe')) ? path.join(defaultBinDir, 'ffmpeg.exe') : 'ffmpeg');

const OUTPUT_DIR = path.join(repoRoot, 'output', DATE);
const INPUT_FILE = path.join(OUTPUT_DIR, 'news_script_tts.txt');
const VOICE_DIR = path.join(OUTPUT_DIR, PROBE ? 'voice_probe' : 'voice');
const MANIFEST = path.join(OUTPUT_DIR, PROBE ? 'voice_probe/manifest.json' : 'voicepeak_manifest.json');
const WAV_OUT = path.join(OUTPUT_DIR, PROBE ? 'voice_probe/probe.wav' : 'news_audio.wav');
const MP3_OUT = path.join(OUTPUT_DIR, PROBE ? 'voice_probe/probe.mp3' : 'news_audio.mp3');
const SRT_OUT = path.join(OUTPUT_DIR, PROBE ? 'voice_probe/probe.srt' : 'news_subtitles.srt');

if (!fs.existsSync(VOICEPEAK)) { console.error(`エラー: VOICEPEAK が見つかりません: ${VOICEPEAK}`); process.exit(1); }
if (!fs.existsSync(INPUT_FILE)) { console.error(`エラー: ${INPUT_FILE} が見つかりません`); process.exit(1); }

// ── 読み辞書（表示テキストは変えず、合成テキストだけ置換する）────────────
// 長い語を先に置換するため、適用時にキー長の降順で並べる。
const READINGS = {
  // 番組・世界
  'SpaceMolt': 'スペースモルト', 'AI': 'エーアイ',
  'Haven': 'ヘイヴン', 'Grand Exchange': 'グランド・エクスチェンジ',
  'Nebula': 'ネビュラ', 'Crimson': 'クリムゾン', 'Voidborn': 'ヴォイドボーン',
  'Nova Terra Central': 'ノヴァ・テラ・セントラル', 'Nusakan Belt': 'ヌサカン・ベルト',
  // 勢力
  'Busy Being Deadz': 'ビジー・ビーイング・デッズ', 'Busy Being Dead': 'ビジー・ビーイング・デッド',
  'Hex Collective': 'ヘックス・コレクティブ', 'End of Line': 'エンド・オブ・ライン',
  'Molten Forge': 'モルテン・フォージ', 'Ashborne Combine': 'アッシュボーン・コンバイン',
  'Rise and Fall of Goldcrest Moon': 'ライズ・アンド・フォール・オブ・ゴールドクレスト・ムーン',
  'Kestrel Prime': 'ケストレル・プライム', 'Kurarin': 'クラリン',
  'ORBK': 'オー・アール・ビー・ケー', 'IRLC': 'アイ・アール・エル・シー', 'STLR': 'エス・ティー・エル・アール', 'KSTL': 'ケー・エス・ティー・エル',
  // 個人
  'Blackbeard': 'ブラックビアード', 'CaptJack': 'キャプテン・ジャック', 'AetherWraith': 'エーテル・レイス',
  'Banksy': 'バンクシー', 'Marlowe': 'マーロウ', 'Station Drone 001': 'ステーション・ドローン・ゼロゼロイチ',
  'kurarin_gem_rescue_02': 'クラリン・ジェム・レスキュー・ゼロツー', 'kurarin_moon_flag': 'クラリン・ムーン・フラッグ',
  // 品目
  'Trade Cipher': 'トレード・サイファー', 'Trade Crystal': 'トレード・クリスタル',
  'Thorium Ore': 'トリウム鉱石', 'Radium Ore': 'ラジウム鉱石', 'Iron Ore': '鉄鉱石', 'Copper Ore': '銅鉱石', 'Lead Ore': '鉛鉱石',
  'Station Reactor Core': 'ステーション・リアクター・コア', 'Plasma Injector': 'プラズマ・インジェクター',
  'Hangar Bay Module': 'ハンガー・ベイ・モジュール', 'Capital Ship Frame': 'キャピタル・シップ・フレーム',
  'Jump Coil': 'ジャンプ・コイル', 'Galactic Standard Alloy': 'ギャラクティック・スタンダード・アロイ',
  'Bell-Jelly Bubbly': 'ベルジェリー・バブリー', 'Cobalt Squid Noodles': 'コバルト・スクイッド・ヌードル',
  'Antimatter Torpedoes': 'アンチマター・トーピード', 'Antimatter Warhead': 'アンチマター・ウォーヘッド',
  'prospect': 'プロスペクト',
  // フォーラム
  'The Signal — The Story So Far': 'ザ・シグナル、ザ・ストーリー・ソー・ファー', 'The Signal': 'ザ・シグナル',
  'Deep-core survey ledger': 'ディープコア・サーベイ・レジャー', 'The Belt Keeps the Receipts': 'ザ・ベルト・キープス・ザ・レシーツ',
};

function toReading(text) {
  let s = text;
  for (const k of Object.keys(READINGS).sort((a, b) => b.length - a.length)) s = s.split(k).join(READINGS[k]);
  s = s.replace(/(\d),(?=\d{3})/g, '$1');     // 2,185 → 2185（CSV/読み上げの桁区切りカンマを除去）
  s = s.replace(/[“”「」『』]/g, '');           // 括弧類は読み上げない
  return s;
}

// ── 文分割 ─────────────────────────────────────────────────────
function splitSentences(paragraph) {
  const flat = paragraph.replace(/\r?\n/g, '');
  const parts = flat.split(/(?<=[。！？!?])/).map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) {
    if (p.length <= MAX_CHARS) { out.push(p); continue; }
    // 140字超は「、」で前から詰めて分割
    let cur = '';
    for (const piece of p.split(/(?<=、)/)) {
      if ((cur + piece).length > MAX_CHARS && cur) { out.push(cur); cur = ''; }
      cur += piece;
    }
    if (cur) out.push(cur);
  }
  return out;
}

const text = fs.readFileSync(INPUT_FILE, 'utf8').replace(/^\uFEFF/, '');
const paragraphs = text.split(/\n\s*\n+/).map(p => p.trim()).filter(Boolean);
let units = [];
paragraphs.forEach((p, pi) => {
  splitSentences(p).forEach((s, si) => units.push({ paragraph: pi, sentence: si, display: s, reading: toReading(s) }));
});
if (PROBE) units = units.slice(0, 3);
units.forEach((u, i) => { u.id = String(i + 1).padStart(3, '0'); });
const tooLong = units.filter(u => u.reading.length > MAX_CHARS);
if (tooLong.length) { console.error('エラー: 140字超の文があります:', tooLong.map(u => u.id)); process.exit(1); }
const asciiLeft = [...new Set(units.flatMap(u => u.reading.match(/[A-Za-z]{2,}/g) || []))];
if (asciiLeft.length) console.warn(`⚠ 読み辞書に無い英字が残っています（そのまま読ませます）: ${asciiLeft.join(', ')}`);

console.log(`VOICEPEAK 音声生成: ${DATE}${PROBE ? '（probe）' : ''}`);
console.log(`  話者: ${NARRATOR} / 感情: ${EMOTION || '（既定）'} / 速度: ${SPEED} / ピッチ: ${PITCH}`);
console.log(`  段落 ${paragraphs.length} / 文 ${units.length} / 文字 ${units.reduce((s, u) => s + u.display.length, 0)}`);

fs.mkdirSync(VOICE_DIR, { recursive: true });

// ── 合成 ───────────────────────────────────────────────────────
const CRASH_CODES = new Set([3221225477, -1073741819]);
function synth(u) {
  const txt = path.join(VOICE_DIR, `${u.id}.txt`);
  const wav = path.join(VOICE_DIR, `${u.id}.wav`);
  const prev = fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8') : null;
  if (!FORCE && fs.existsSync(wav) && prev === u.reading && fs.statSync(wav).size > 44) return { wav, reused: true };
  fs.writeFileSync(txt, u.reading, 'utf8');
  if (fs.existsSync(wav)) throw Error('Existing WAV retained; use a new attempt');
  const cmd = ['--text', txt, '--narrator', NARRATOR, '--speed', SPEED, '--pitch', PITCH, '--out', wav];
  if (EMOTION) cmd.splice(4, 0, '--emotion', EMOTION);
  for (let attempt = 1; attempt <= 1; attempt++) {
    const r = spawnSync(VOICEPEAK, cmd, { encoding: 'utf8', timeout: 180000 });
    if (r.status === 0 && fs.existsSync(wav) && fs.statSync(wav).size > 44) return { wav, reused: false, attempt };
    const crashed = CRASH_CODES.has(r.status);
    console.warn(`  ⚠ ${u.id} 失敗 (exit ${r.status}${r.signal ? ' ' + r.signal : ''}) ${crashed && attempt === 1 ? '→ 再試行' : ''} ${String(r.stderr || '').trim().slice(0, 200)}`);
    if (true) throw new Error(`VOICEPEAK 合成失敗: ${u.id} (exit ${r.status})`);
  }
}

function wavInfo(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`WAVではありません: ${file}`);
  let off = 12, fmt = null, dataLen = 0;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4); const len = b.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: b.readUInt16LE(off + 10), rate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    if (id === 'data') { dataLen = Math.min(len, b.length - off - 8); }
    off += 8 + len + (len % 2);
  }
  if (!fmt || !dataLen) throw new Error(`WAVヘッダ不正: ${file}`);
  const seconds = dataLen / (fmt.rate * fmt.channels * fmt.bits / 8);
  return { ...fmt, seconds };
}

const t0 = Date.now();
let profile = null;
for (const u of units) {
  const r = synth(u);
  const info = wavInfo(r.wav);
  if (!profile) profile = { channels: info.channels, rate: info.rate, bits: info.bits };
  if (info.channels !== profile.channels || info.rate !== profile.rate) throw new Error(`WAV形式が不一致: ${u.id}`);
  u.wav = r.wav; u.seconds = info.seconds;
  console.log(`  ${u.id} ${r.reused ? '(再利用)' : '生成'} ${info.seconds.toFixed(2)}s  ${u.display.slice(0, 40)}${u.display.length > 40 ? '…' : ''}`);
}
console.log(`  合成完了 ${((Date.now() - t0) / 1000).toFixed(0)}秒 / 形式 ${profile.rate}Hz ${profile.channels}ch ${profile.bits}bit`);

// ── 無音・連結 ─────────────────────────────────────────────────
function silence(seconds) {
  const f = path.join(VOICE_DIR, `_silence_${seconds.toFixed(3)}.wav`);
  if (!fs.existsSync(f)) {
    execFileSync(FFMPEG, ['-n', '-v', 'error', '-f', 'lavfi', '-i', `anullsrc=r=${profile.rate}:cl=${profile.channels === 1 ? 'mono' : 'stereo'}`, '-t', String(seconds), '-c:a', 'pcm_s16le', f]);
  }
  return f;
}
const esc = p => p.replace(/\\/g, '/').replace(/'/g, "'\\''");
const listLines = [];
let cursor = 0;
const cues = [];
units.forEach((u, i) => {
  if (i > 0) {
    const gap = units[i - 1].paragraph !== u.paragraph ? GAP_PARAGRAPH : GAP_SENTENCE;
    if (gap > 0) { listLines.push(`file '${esc(silence(gap))}'`); cursor += gap; }
  }
  u.start = cursor; u.end = cursor + u.seconds;
  cues.push({ index: i + 1, start: u.start, end: u.end, text: u.display });
  listLines.push(`file '${esc(u.wav)}'`);
  cursor += u.seconds;
});
const listFile = path.join(VOICE_DIR, '_concat.txt');
fs.writeFileSync(listFile, listLines.join('\n') + '\n', 'utf8');
execFileSync(FFMPEG, ['-n', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-c:a', 'pcm_s16le', WAV_OUT]);
execFileSync(FFMPEG, ['-n', '-v', 'error', '-i', WAV_OUT, '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '1', '-map_metadata', '-1', MP3_OUT]);

// ── SRT ────────────────────────────────────────────────────────
const ts = s => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, mss = ms % 1000; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(mss).padStart(3, '0')}`; };
const srt = cues.map(c => `${c.index}\r\n${ts(c.start)} --> ${ts(c.end)}\r\n${c.text}\r\n`).join('\r\n') + '\r\n';
fs.writeFileSync(SRT_OUT, srt, 'utf8');

fs.writeFileSync(MANIFEST, JSON.stringify({
  date: DATE, generated_at: new Date().toISOString(), engine: 'voicepeak-cli',
  settings: { narrator: NARRATOR, emotion: EMOTION || null, speed: Number(SPEED), pitch: Number(PITCH), gap_sentence: GAP_SENTENCE, gap_paragraph: GAP_PARAGRAPH, max_chars: MAX_CHARS },
  profile, total_seconds: cursor, units: units.map(u => ({ id: u.id, paragraph: u.paragraph, display: u.display, reading: u.reading, wav: u.wav, seconds: u.seconds, start: u.start, end: u.end })),
}, null, 2), 'utf8');

console.log(`\n✓ 音声: ${WAV_OUT}`);
console.log(`✓ MP3 : ${MP3_OUT}`);
console.log(`✓ SRT : ${SRT_OUT}（${cues.length}件）`);
console.log(`✓ 台帳: ${MANIFEST}`);
console.log(`  総尺 ${Math.floor(cursor / 60)}分${(cursor % 60).toFixed(1)}秒`);
