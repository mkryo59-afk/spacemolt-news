/**
 * fix_rebuild_20261027.mjs
 * 完成済み動画の「1文だけの文言修正」版を、原本を一切触らずに新規フォルダへ作る専用スクリプト（2026-10-27）。
 *
 * 方針:
 *   - 削除処理なし（unlink/rm なし）。既存ファイルの上書きなし（コピーは COPYFILE_EXCL、ffmpeg は -n、書き込み前に存在チェック）。
 *   - 出力先 --dst は「存在しないフォルダ」でなければ中止。
 *   - 対象1文（--unit）だけ VOICEPEAK CLI で再合成し、他の文の WAV は原本からコピーして再利用。
 *   - 連結・SRT・manifest・タイムライン・動画は voicepeak_tts.mjs / make_timeline.mjs / build_video.mjs と同じ規則で再生成。
 *   - 字幕は英語名の途中で割れないよう、長い文に明示改行を入れる（libass の自動折返しに頼らない）。
 *   - 中間ファイル（video_build/）は残す。
 *
 * 使用方法:
 *   node spacemolt/scripts/fix_rebuild_20261027.mjs --src output/2026-10-27 --dst output/2026-10-27_fix1 \
 *        --unit 030 --old "10倍近い差があります。" --new "5倍以上の差があります。"
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { Resvg } from '@resvg/resvg-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] != null ? args[i + 1] : d; };
const SRC = path.resolve(repoRoot, opt('--src', ''));
const DST = path.resolve(repoRoot, opt('--dst', ''));
const UNIT = opt('--unit', '');
const OLD = opt('--old', '');
const NEW = opt('--new', '');
const NARRATOR = opt('--narrator', 'Koharu Rikka');
const SPEED = String(opt('--speed', '100'));
const PITCH = String(opt('--pitch', '0'));
const EMOTION = opt('--emotion', '');
const MAX_LINE = Number(opt('--max-line', '29')); // 全角換算の1行上限（実測: 29 単位は1行に収まり、30 で libass の自動折返しが起きた）
const ASCII_W = Number(opt('--ascii-weight', '0.6')); // ASCII 1文字の幅（全角比。Arial の大文字が広いため 0.5 では不足）

const binDir = 'C:\\Users\\mkryo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1-full_build\\bin';
const FFMPEG = process.env.FFMPEG_PATH || path.join(binDir, 'ffmpeg.exe');
const FFPROBE = process.env.FFPROBE_PATH || path.join(binDir, 'ffprobe.exe');
const VOICEPEAK = process.env.VOICEPEAK_EXE || 'C:\\Program Files\\VOICEPEAK\\voicepeak.exe';

const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };
if (!opt('--src') || !opt('--dst') || !UNIT || !OLD || !NEW) die('--src --dst --unit --old --new は必須');
if (!fs.existsSync(SRC)) die(`src が無い: ${SRC}`);
if (fs.existsSync(DST)) die(`dst が既に存在するため中止（上書きしない）: ${DST}`);
for (const f of [FFMPEG, FFPROBE, VOICEPEAK]) if (!fs.existsSync(f)) die(`見つかりません: ${f}`);

// ── 安全な書き込みヘルパ（既存があれば中止） ────────────────────
function assertNew(p) { if (fs.existsSync(p)) die(`既存ファイルを上書きしません: ${p}`); return p; }
function writeNew(p, data, enc = 'utf8') { assertNew(p); fs.writeFileSync(p, data, enc); return p; }
function copyNew(src, dst) { assertNew(dst); fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL); return dst; }
function ff(argsArr, label) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-n', ...argsArr], { encoding: 'utf8' });
  if (r.status !== 0) die(`ffmpeg 失敗（${label}）: ${String(r.stderr || '').slice(0, 300)}`);
}
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const t0 = Date.now();
const log = (m) => console.log(m);

// ── 1. 新規フォルダと入力コピー ───────────────────────────────
fs.mkdirSync(DST, { recursive: false });
fs.mkdirSync(path.join(DST, 'voice'));
fs.mkdirSync(path.join(DST, 'qa'));
fs.mkdirSync(path.join(DST, 'video_build'));
log(`新規フォルダ: ${DST}`);
const copied = [];
for (const name of fs.readdirSync(SRC)) {
  if (/^(report\.json|data_.*\.json|news_brief\.json)$/.test(name)) { copyNew(path.join(SRC, name), path.join(DST, name)); copied.push(name); }
}
for (const name of fs.readdirSync(path.join(SRC, 'voice'))) {
  if (name === `${UNIT}.wav` || name === `${UNIT}.txt` || name === '_concat.txt') continue; // 対象文と連結リストはコピーしない（新規作成）
  copyNew(path.join(SRC, 'voice', name), path.join(DST, 'voice', name)); copied.push(`voice/${name}`);
}
log(`入力コピー: ${copied.length} 件（対象文 ${UNIT} と _concat.txt を除く）`);

// ── 2. 台本の1文を置換 → TTS/字幕テキスト（make_tts_text.mjs と同じ整形） ──
const mdSrc = fs.readFileSync(path.join(SRC, 'news_script.md'), 'utf8');
const occurrences = mdSrc.split(OLD).length - 1;
if (occurrences !== 1) die(`台本内の対象文が ${occurrences} 件（1件であること）: ${OLD}`);
const mdNew = mdSrc.replace(OLD, NEW);
writeNew(path.join(DST, 'news_script.md'), mdNew);
{
  const md = mdNew.replace(/^\uFEFF/, '');
  const parts = md.split(/\r?\n---\r?\n/);
  const body = parts.length > 1 ? parts.slice(1).join('\n') : md.replace(/^#[^\n]*\n/, '');
  const lines = body.split(/\r?\n/).filter(l => !/^\s*---\s*$/.test(l)).filter(l => !/^#/.test(l)).map(l => l.replace(/\*\*/g, ''));
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  writeNew(path.join(DST, 'news_script_tts.txt'), text);
  writeNew(path.join(DST, 'news_script_subtitles.txt'), text);
}
log(`台本修正: 「${OLD}」→「${NEW}」`);

// ── 3. 文一覧は原本 manifest を正とし、対象文だけ差し替え ──────────
const srcManifest = JSON.parse(fs.readFileSync(path.join(SRC, 'voicepeak_manifest.json'), 'utf8'));
const units = srcManifest.units.map(u => ({ ...u }));
const target = units.find(u => u.id === UNIT);
if (!target) die(`manifest に unit ${UNIT} が無い`);
if (target.display !== OLD) die(`unit ${UNIT} の表示文が --old と一致しない: ${target.display}`);
// 整形後テキストの文分割が manifest と一致するか（voicepeak_tts.mjs と同じ規則で検算）
{
  const text = fs.readFileSync(path.join(DST, 'news_script_tts.txt'), 'utf8');
  const paragraphs = text.split(/\n\s*\n+/).map(p => p.trim()).filter(Boolean);
  const split = [];
  for (const p of paragraphs) for (const s of p.replace(/\r?\n/g, '').split(/(?<=[。！？!?])/).map(s => s.trim()).filter(Boolean)) split.push(s);
  if (split.length !== units.length) die(`文数が一致しない: 新 ${split.length} / 原本 ${units.length}`);
  split.forEach((s, i) => { const want = units[i].id === UNIT ? NEW : units[i].display; if (s !== want) die(`文 ${units[i].id} が一致しない: ${s}`); });
}
target.display = NEW;
target.reading = NEW.replace(/(\d),(?=\d{3})/g, '$1').replace(/[“”「」『』]/g, '');

// ── 4. 対象文だけ VOICEPEAK CLI で合成（他は原本 WAV を再利用） ──────
const profile = srcManifest.profile;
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
  return { ...fmt, seconds: dataLen / (fmt.rate * fmt.channels * fmt.bits / 8) };
}
{
  const txt = writeNew(path.join(DST, 'voice', `${UNIT}.txt`), target.reading);
  const wav = assertNew(path.join(DST, 'voice', `${UNIT}.wav`));
  const cmd = ['--text', txt, '--narrator', NARRATOR, '--speed', SPEED, '--pitch', PITCH, '--out', wav];
  if (EMOTION) cmd.splice(4, 0, '--emotion', EMOTION);
  let ok = false;
  for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
    const r = spawnSync(VOICEPEAK, cmd, { encoding: 'utf8', timeout: 180000 });
    if (r.status === 0 && fs.existsSync(wav) && fs.statSync(wav).size > 44) ok = true;
    else log(`  ⚠ VOICEPEAK 合成 ${UNIT} 失敗 (exit ${r.status}) ${String(r.stderr || '').trim().slice(0, 200)}${attempt === 1 ? ' → 再試行' : ''}`);
  }
  if (!ok) die(`VOICEPEAK CLI で ${UNIT} を合成できませんでした（GUI が開いていると失敗することがあります）。原本は無傷、${DST} は途中状態のまま残しています`);
  const info = wavInfo(wav);
  if (info.channels !== profile.channels || info.rate !== profile.rate) die(`WAV形式が原本と不一致: ${JSON.stringify(info)}`);
  target.wav = wav; target.seconds = info.seconds;
  log(`再合成: ${UNIT} ${info.seconds.toFixed(3)}s（原本 ${srcManifest.units.find(u => u.id === UNIT).seconds.toFixed(3)}s）`);
}
for (const u of units) if (u.id !== UNIT) u.wav = path.join(DST, 'voice', `${u.id}.wav`);

// ── 5. 再連結（voicepeak_tts.mjs と同じ無音規則） ───────────────
const GAP_S = srcManifest.settings.gap_sentence, GAP_P = srcManifest.settings.gap_paragraph;
const esc = p => p.replace(/\\/g, '/').replace(/'/g, "'\\''");
const silence = (s) => { const f = path.join(DST, 'voice', `_silence_${s.toFixed(3)}.wav`); if (!fs.existsSync(f)) ff(['-f', 'lavfi', '-i', `anullsrc=r=${profile.rate}:cl=${profile.channels === 1 ? 'mono' : 'stereo'}`, '-t', String(s), '-c:a', 'pcm_s16le', f], 'silence'); return f; };
const listLines = []; let cursor = 0; const cues = [];
units.forEach((u, i) => {
  if (i > 0) { const gap = units[i - 1].paragraph !== u.paragraph ? GAP_P : GAP_S; if (gap > 0) { listLines.push(`file '${esc(silence(gap))}'`); cursor += gap; } }
  u.start = cursor; u.end = cursor + u.seconds;
  cues.push({ index: i + 1, start: u.start, end: u.end, text: u.display });
  listLines.push(`file '${esc(u.wav)}'`); cursor += u.seconds;
});
const listFile = writeNew(path.join(DST, 'voice', '_concat.txt'), listLines.join('\n') + '\n');
const WAV_OUT = assertNew(path.join(DST, 'news_audio.wav'));
const MP3_OUT = assertNew(path.join(DST, 'news_audio.mp3'));
ff(['-f', 'concat', '-safe', '0', '-i', listFile, '-c:a', 'pcm_s16le', WAV_OUT], 'concat');
ff(['-i', WAV_OUT, '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '1', '-map_metadata', '-1', MP3_OUT], 'mp3');
log(`再連結: ${cursor.toFixed(3)}s（原本 ${srcManifest.total_seconds.toFixed(3)}s、差 ${(cursor - srcManifest.total_seconds).toFixed(3)}s）`);

// ── 6. SRT（英語名の途中で割れない明示改行） ──────────────────
const width = ch => (/[\x20-\x7E]/.test(ch) ? ASCII_W : 1);
const textWidth = s => [...s].reduce((a, c) => a + width(c), 0);
function tokens(s) { // 改行してよい位置で分割: 「、」「。」の後ろ、英数字塊の前後（英数字塊の内側では割らない）
  const out = []; let cur = '';
  const flush = () => { if (cur) { out.push(cur); cur = ''; } };
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]; const ascii = /[A-Za-z0-9,.'\-]/.test(c) || (c === ' ' && /[A-Za-z0-9]/.test(chars[i + 1] || '') && /[A-Za-z0-9.,]/.test(chars[i - 1] || ''));
    if (ascii) { if (cur && !/[A-Za-z0-9,.'\- ]$/.test(cur)) flush(); cur += c; continue; }
    if (cur && /[A-Za-z0-9,.'\- ]$/.test(cur)) flush();
    cur += c;
    if (c === '、' || c === '。' || c === '！' || c === '？' || c === '」') flush();
  }
  flush(); return out;
}
function wrap(s) {
  if (textWidth(s) <= MAX_LINE) return s;
  const toks = tokens(s); const total = textWidth(s); const nLines = Math.ceil(total / MAX_LINE); const target = total / nLines;
  const lines = []; let cur = '';
  for (const t of toks) {
    if (cur && textWidth(cur + t) > MAX_LINE) { lines.push(cur); cur = t.replace(/^ +/, ''); continue; } // 行頭の空白は落とす
    if (cur && textWidth(cur) >= target * 0.9 && lines.length < nLines - 1 && textWidth(cur + t) > target) { lines.push(cur); cur = t.replace(/^ +/, ''); continue; }
    cur += t;
  }
  if (cur) lines.push(cur);
  return lines.map(l => l.trim()).join('\n');
}
const ts = s => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, mss = ms % 1000; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(mss).padStart(3, '0')}`; };
const srt = cues.map(c => `${c.index}\r\n${ts(c.start)} --> ${ts(c.end)}\r\n${wrap(c.text).replace(/\n/g, '\r\n')}\r\n`).join('\r\n') + '\r\n';
const SRT_OUT = writeNew(path.join(DST, 'news_subtitles.srt'), srt);
const wrappedCount = cues.filter(c => wrap(c.text).includes('\n')).length;
log(`SRT: ${cues.length} ブロック、明示改行 ${wrappedCount} ブロック（1行上限 全角${MAX_LINE}）`);

// ── 7. manifest ───────────────────────────────────────────────
writeNew(path.join(DST, 'voicepeak_manifest.json'), JSON.stringify({
  date: srcManifest.date, generated_at: new Date().toISOString(), engine: 'voicepeak-cli', fix_of: SRC, fixed_unit: UNIT, fixed_from: OLD, fixed_to: NEW,
  settings: srcManifest.settings, profile, total_seconds: cursor,
  units: units.map(u => ({ id: u.id, paragraph: u.paragraph, display: u.display, reading: u.reading, wav: u.wav, seconds: u.seconds, start: u.start, end: u.end })),
}, null, 2));

// ── 8. タイムライン（make_timeline.mjs と同じ規則） ────────────────
const BG_RULES = [[/オープニング|締め|エンディング/, 'bg_opening.svg'], [/全体状況|戦況|世界/, 'bg_system.svg'], [/市場|注目|マーケット/, 'bg_market.svg'], [/行動分析|フォーラム|勢力/, 'bg_faction.svg']];
let segments = [];
{
  const lines = mdNew.split(/\r?\n/); const sections = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^##\s*■?\s*(.+?)\s*$/); if (!m) continue;
    let first = '';
    for (let j = i + 1; j < lines.length; j++) { const l = lines[j].trim(); if (!l || /^---$/.test(l) || /^#/.test(l)) continue; first = l.replace(/\*\*/g, ''); break; }
    sections.push({ name: m[1], firstLine: first });
  }
  const norm = s => s.replace(/\s/g, ''); const marks = [];
  for (const sec of sections) {
    const key = norm(sec.firstLine);
    const unit = units.find(u => key.startsWith(norm(u.display)) || norm(u.display).startsWith(key.slice(0, 20)));
    if (!unit) { console.warn(`⚠ 章「${sec.name}」の先頭文が見つかりません`); continue; }
    const svg = (BG_RULES.find(([re]) => re.test(sec.name)) ?? [null, 'bg_system.svg'])[1];
    marks.push({ section: sec.name, svg, start: +Math.max(0, unit.start - 0.3).toFixed(3) });
  }
  marks[0].start = 0;
  for (const m of marks) { const last = segments.at(-1); if (last && last.svg === m.svg) { last.sections.push(m.section); continue; } segments.push({ svg: m.svg, start: m.start, sections: [m.section] }); }
  for (let i = 0; i < segments.length; i++) { const end = i + 1 < segments.length ? segments[i + 1].start : cursor; segments[i].duration = +(end - segments[i].start).toFixed(3); }
  writeNew(path.join(DST, 'video_timeline.json'), JSON.stringify({ date: srcManifest.date, generated_at: new Date().toISOString(), total_seconds: cursor, segments }, null, 2));
}
log(`タイムライン: ${segments.length} 区間`);

// ── 9. 動画（build_video.mjs と同じ規則。中間ファイルは video_build/ に残す） ──
const TOTAL_SECONDS = Math.ceil(Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', MP3_OUT], { encoding: 'utf8' }).trim()));
const segs = segments.map(s => ({ svg: s.svg, start: s.start, duration: s.duration }));
segs.at(-1).duration = Math.max(1, +(TOTAL_SECONDS - segs.at(-1).start).toFixed(3));
const BUILD = path.join(DST, 'video_build'); const ASSETS = path.join(repoRoot, 'assets');
const seen = new Set();
for (const seg of segs) {
  if (seen.has(seg.svg)) continue; seen.add(seg.svg);
  const svgData = fs.readFileSync(path.join(ASSETS, seg.svg));
  const png = new Resvg(svgData, { fitTo: { mode: 'width', value: 1920 } }).render().asPng();
  writeNew(path.join(BUILD, seg.svg.replace('.svg', '.png')), png, null);
}
const segVideos = [];
segs.forEach((seg, i) => {
  const out = assertNew(path.join(BUILD, `seg_${i}.mp4`));
  ff(['-loop', '1', '-i', path.join(BUILD, seg.svg.replace('.svg', '.png')), '-t', String(seg.duration), '-vf', 'scale=1920:1080,fps=24', '-c:v', 'libx264', '-preset', 'fast', '-pix_fmt', 'yuv420p', out], `seg_${i}`);
  segVideos.push(out);
});
const segList = writeNew(path.join(BUILD, 'segments.txt'), segVideos.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
const videoOnly = assertNew(path.join(BUILD, 'video_only.mp4'));
ff(['-f', 'concat', '-safe', '0', '-i', segList, '-c', 'copy', videoOnly], 'concat video');
const finalVideo = assertNew(path.join(DST, 'spacemolt_news.mp4'));
const subFilter = `subtitles='${SRT_OUT.replace(/\\/g, '/').replace(/:/g, '\\:')}':force_style='FontName=Arial,FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Shadow=1,Alignment=2,MarginV=40'`;
ff(['-i', videoOnly, '-i', MP3_OUT, '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-vf', subFilter, '-movflags', '+faststart', finalVideo], 'final');

// ── 10. QA: 静止画・ハッシュ・要約 ──────────────────────────────
const dur = f => Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', f], { encoding: 'utf8' }).trim());
const tgt = units.find(u => u.id === UNIT);
const frames = [];
const grab = (sec, name) => { const p = assertNew(path.join(DST, 'qa', `${name}.png`)); ff(['-ss', String(sec), '-i', finalVideo, '-frames:v', '1', p], `frame ${name}`); frames.push(p); };
grab(tgt.start + tgt.seconds / 2, `fixed_unit_${UNIT}`);
for (const u of units) if (/Station Reactor Core/.test(u.display)) grab(u.start + u.seconds / 2, `core_${u.id}`);
grab(units[0].start + 1, 'opening');
const summary = {
  src: SRC, dst: DST, fixed_unit: UNIT, old: OLD, new: NEW, elapsed_seconds: +((Date.now() - t0) / 1000).toFixed(1),
  outputs: Object.fromEntries(['spacemolt_news.mp4', 'news_audio.wav', 'news_audio.mp3', 'news_subtitles.srt', 'news_script.md', 'news_script_tts.txt', 'voicepeak_manifest.json', 'video_timeline.json'].map(n => { const p = path.join(DST, n); return [n, { path: p, bytes: fs.statSync(p).size, sha256: sha256(p) }]; })),
  durations: { mp4: dur(finalVideo), wav: dur(WAV_OUT), mp3: dur(MP3_OUT), manifest_total: cursor, src_total: srcManifest.total_seconds },
  fixed_unit_timing: { start: tgt.start, end: tgt.end, seconds: tgt.seconds, src_seconds: srcManifest.units.find(u => u.id === UNIT).seconds },
  reused_units: units.length - 1, srt_blocks: cues.length, srt_wrapped_blocks: wrappedCount, frames,
};
writeNew(path.join(DST, 'qa', 'fix_summary.json'), JSON.stringify(summary, null, 2));
log('━'.repeat(60));
log(`✓ 完成: ${finalVideo}（${(fs.statSync(finalVideo).size / 1024 / 1024).toFixed(1)} MB、${summary.durations.mp4.toFixed(2)}s、所要 ${summary.elapsed_seconds}s）`);
log(`  QA: ${path.join(DST, 'qa', 'fix_summary.json')}`);
