/**
 * run_pipeline.mjs の統合分岐試験（各工程をスタブに差し替え、音声・動画は再生成しない）
 *   node --test spacemolt/scripts/tests/run_pipeline.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REAL_PIPELINE = path.join(HERE, '..', 'run_pipeline.mjs');
const DATE = '2030-01-01';
const STUBS = ['analyze_report', 'make_prompt', 'generate_script_local', 'generate_script', 'make_tts_text', 'elevenlabs_tts', 'voicepeak_tts', 'make_timeline', 'generate_assets', 'build_video', 'notion_upload', 'youtube_upload'];

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-test-'));
  const scripts = path.join(root, 'scripts');
  fs.mkdirSync(scripts, { recursive: true });
  fs.copyFileSync(REAL_PIPELINE, path.join(scripts, 'run_pipeline.mjs'));
  for (const name of STUBS) {
    fs.writeFileSync(path.join(scripts, `${name}.mjs`), `import fs from 'fs'; fs.appendFileSync(process.env.CALLS_LOG, ${JSON.stringify(name)} + ' ' + process.argv.slice(2).join(' ') + '\\n');\n`);
  }
  const out = path.join(root, 'output', DATE);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.json'), '{}');
  fs.writeFileSync(path.join(out, 'news_brief.json'), '{}');
  fs.writeFileSync(path.join(out, 'news_script_tts.txt'), 'x');
  fs.writeFileSync(path.join(out, 'news_audio.mp3'), 'x');
  return { root, scripts, calls: path.join(root, 'calls.log') };
}

function runPipeline(repo, args) {
  fs.writeFileSync(repo.calls, '');
  const r = spawnSync(process.execPath, [path.join(repo.scripts, 'run_pipeline.mjs'), DATE, ...args], { env: { ...process.env, CALLS_LOG: repo.calls }, encoding: 'utf8' });
  const calls = fs.readFileSync(repo.calls, 'utf8').trim().split('\n').filter(Boolean);
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls };
}

const BASE = ['--skip-brief', '--skip-prompt', '--skip-script', '--skip-tts', '--skip-video', '--skip-notion'];

test('既存経路: --youtube 無しでは YouTube 工程を呼ばず、既存の工程だけが従来どおり動く', () => {
  const repo = makeRepo();
  const r = runPipeline(repo, BASE);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.calls.some(c => c.startsWith('youtube_upload')), 'youtube_upload は呼ばれない');
  assert.ok(!r.calls.some(c => /^(voicepeak_tts|elevenlabs_tts|build_video|notion_upload)/.test(c)), 'スキップ指定の工程は呼ばれない');
  assert.ok(r.calls.some(c => c.startsWith('generate_assets')), '既存の素材生成は従来どおり呼ばれる');
  assert.match(r.stdout, /YouTube: なし/);
});

test('--youtube のみ: YouTube 工程は日付だけで呼ばれる（= ドライラン）', () => {
  const repo = makeRepo();
  const r = runPipeline(repo, [...BASE, '--youtube']);
  assert.equal(r.status, 0, r.stderr);
  const yt = r.calls.find(c => c.startsWith('youtube_upload'));
  assert.equal(yt, `youtube_upload ${DATE}`);
  assert.match(r.stdout, /YouTube: ドライラン/);
  assert.ok(r.calls.indexOf(yt) === r.calls.length - 1, 'YouTube 工程は最後');
});

test('--youtube --live --synthetic false --made-for-kids false: フラグがそのまま渡る', () => {
  const repo = makeRepo();
  const r = runPipeline(repo, [...BASE, '--youtube', '--live', '--synthetic', 'false', '--made-for-kids', 'false']);
  assert.equal(r.status, 0, r.stderr);
  const yt = r.calls.find(c => c.startsWith('youtube_upload'));
  assert.equal(yt, `youtube_upload ${DATE} --live --synthetic false --made-for-kids false`);
});

test('YouTube 工程が失敗しても既存成果物は残り、終了コードで失敗が伝わる', () => {
  const repo = makeRepo();
  fs.writeFileSync(path.join(repo.scripts, 'youtube_upload.mjs'), "process.exit(5);\n");
  const r = runPipeline(repo, [...BASE, '--youtube', '--live']);
  assert.notEqual(r.status, 0);
  assert.ok(fs.existsSync(path.join(repo.root, 'output', DATE, 'news_audio.mp3')));
});
