import './preserve_files.mjs';
/**
 * make_timeline.mjs
 * news_script.md の章見出し（## ■ 章名）と voicepeak_manifest.json の実測タイミングから、
 * 背景SVGの切替タイムライン video_timeline.json を作る（build_video.mjs が読む）。
 *
 * 使用方法:
 *   node spacemolt/scripts/make_timeline.mjs [YYYY-MM-DD]
 *
 * 章名→背景の対応（部分一致・上から優先）:
 *   オープニング/締め → bg_opening.svg
 *   全体状況/戦況      → bg_system.svg
 *   市場/注目          → bg_market.svg
 *   行動分析/フォーラム → bg_faction.svg
 * 連続して同じ背景になる章はひとつの区間にまとめる。最終区間の長さは build_video.mjs が音声長まで伸ばす。
 * 見出しが見つからない・台帳が無い場合は何も書かず終了する（build_video.mjs は固定秒数にフォールバック）。
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const DATE = process.argv.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date().toISOString().slice(0, 10);
const OUTPUT_DIR = path.join(repoRoot, 'output', DATE);
const mdPath = path.join(OUTPUT_DIR, 'news_script.md');
const manifestPath = path.join(OUTPUT_DIR, 'voicepeak_manifest.json');
const outPath = path.join(OUTPUT_DIR, 'video_timeline.json');

const BG_RULES = [
  [/オープニング|締め|エンディング/, 'bg_opening.svg'],
  [/全体状況|戦況|世界/, 'bg_system.svg'],
  [/市場|注目|マーケット/, 'bg_market.svg'],
  [/行動分析|フォーラム|勢力/, 'bg_faction.svg'],
];

if (!fs.existsSync(mdPath) || !fs.existsSync(manifestPath)) {
  console.log('⏭ video_timeline.json は作成しません（news_script.md または voicepeak_manifest.json が無い）');
  process.exit(0);
}

const md = fs.readFileSync(mdPath, 'utf8');
const lines = md.split(/\r?\n/);
const sections = [];
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^##\s*■?\s*(.+?)\s*$/);
  if (!m) continue;
  let first = '';
  for (let j = i + 1; j < lines.length; j++) {
    const l = lines[j].trim();
    if (!l || /^---$/.test(l) || /^#/.test(l)) continue;
    first = l.replace(/\*\*/g, '');
    break;
  }
  sections.push({ name: m[1], firstLine: first });
}
if (!sections.length) {
  console.log('⏭ 章見出し（## ■ …）が無いので video_timeline.json は作成しません');
  process.exit(0);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const units = manifest.units ?? [];
const norm = s => s.replace(/\s/g, '');
const totalSeconds = manifest.total_seconds ?? (units.at(-1)?.end ?? 0);

const marks = [];
for (const sec of sections) {
  const key = norm(sec.firstLine);
  const unit = units.find(u => key.startsWith(norm(u.display)) || norm(u.display).startsWith(key.slice(0, 20)));
  if (!unit) { console.warn(`⚠ 章「${sec.name}」の先頭文が台帳に見つかりません: ${sec.firstLine.slice(0, 30)}`); continue; }
  const svg = (BG_RULES.find(([re]) => re.test(sec.name)) ?? [null, 'bg_system.svg'])[1];
  // 文間の無音ぶんだけ早めに切り替える（前の文の終わりではなく、この文の開始の0.3秒前）
  const start = Math.max(0, unit.start - 0.3);
  marks.push({ section: sec.name, svg, start: +start.toFixed(3) });
}
if (!marks.length) process.exit(0);
marks[0].start = 0;

// 同じ背景が続く区間をまとめる
const segments = [];
for (const m of marks) {
  const last = segments.at(-1);
  if (last && last.svg === m.svg) { last.sections.push(m.section); continue; }
  segments.push({ svg: m.svg, start: m.start, sections: [m.section] });
}
for (let i = 0; i < segments.length; i++) {
  const end = i + 1 < segments.length ? segments[i + 1].start : totalSeconds;
  segments[i].duration = +(end - segments[i].start).toFixed(3);
}

fs.writeFileSync(outPath, JSON.stringify({ date: DATE, generated_at: new Date().toISOString(), total_seconds: totalSeconds, segments }, null, 2), 'utf8');
console.log(`✓ video_timeline.json（${segments.length}区間 / 総尺 ${totalSeconds.toFixed(1)}秒）`);
for (const s of segments) console.log(`  ${String(s.start.toFixed(1)).padStart(7)}s +${String(s.duration.toFixed(1)).padStart(6)}s  ${s.svg.padEnd(16)} ${s.sections.join(' / ')}`);
