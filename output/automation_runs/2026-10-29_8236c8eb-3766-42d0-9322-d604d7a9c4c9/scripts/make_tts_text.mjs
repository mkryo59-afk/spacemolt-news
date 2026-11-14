import './preserve_files.mjs';
/**
 * make_tts_text.mjs
 * 手動台本 news_script.md から、読み上げ用 news_script_tts.txt と字幕用 news_script_subtitles.txt を作る。
 *   - 先頭のメタ情報ブロック（最初の --- まで）を除く
 *   - 見出し行（# …）と区切り線（---）を除く（見出しは単語だけ読み上げられて不自然なため）
 *   - 強調記号 ** を除く
 *   - 段落は空行区切りのまま（voicepeak_tts.mjs / elevenlabs_tts.mjs はこの空行で区切る）
 *
 * 使用方法:
 *   node spacemolt/scripts/make_tts_text.mjs [YYYY-MM-DD]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const DATE = process.argv.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date().toISOString().slice(0, 10);
const OUTPUT_DIR = path.join(repoRoot, 'output', DATE);
const mdPath = path.join(OUTPUT_DIR, 'news_script.md');
if (!fs.existsSync(mdPath)) { console.error(`エラー: ${mdPath} が見つかりません`); process.exit(1); }

const md = fs.readFileSync(mdPath, 'utf8').replace(/^﻿/, '');
const parts = md.split(/\r?\n---\r?\n/);
const body = parts.length > 1 ? parts.slice(1).join('\n') : md.replace(/^#[^\n]*\n/, '');
const lines = body.split(/\r?\n/)
  .filter(l => !/^\s*---\s*$/.test(l))
  .filter(l => !/^#/.test(l))
  .map(l => l.replace(/\*\*/g, ''));
const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

const ttsPath = path.join(OUTPUT_DIR, 'news_script_tts.txt');
const subPath = path.join(OUTPUT_DIR, 'news_script_subtitles.txt');
fs.writeFileSync(ttsPath, text, 'utf8');
fs.writeFileSync(subPath, text, 'utf8');
const chars = text.replace(/\s/g, '').length;
console.log(`✓ news_script_tts.txt / news_script_subtitles.txt（${chars}字・${text.split(/\n\n+/).length}段落）`);
if (chars < 3000 || chars > 4500) console.warn(`⚠ 文字数 ${chars} は目安（3000〜4500）の範囲外です`);
