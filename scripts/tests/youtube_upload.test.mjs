/**
 * youtube_upload.mjs のモック試験（ネットワーク・認証・外部書込なし）
 *   node --test spacemolt/scripts/tests/youtube_upload.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  run, decideAction, buildMetadata, readLedger, writeLedger, writeSession, readSession, acquireLock, lockPath, sessionPath,
  buildAuthUrl, handleCallback, scopesFor, missingScopes, SCOPE_UPLOAD, SCOPE_READONLY, SCOPE_FORCE_SSL, SCOPE_YOUTUBE,
  AuthRequiredError, ChannelMismatchError, LedgerBlockedError, LockedError, VideoChangedError,
} from '../youtube_upload.mjs';

const DATE = '2030-01-01';
const MY_CH = 'UC_spacemolt_test_000000';
const OTHER_CH = 'UC_other_channel_0000000';   // UC + 22 文字
const BLOCKED_CH = 'UC_blocked_channel_00000'; // UC + 22 文字
const MP4 = Buffer.from('0123456789abcdef'); // 16 bytes
const sha = (b) => import('crypto').then(c => c.createHash('sha256').update(b).digest('hex'));

function makeRepo({ enabled = true, channelId = MY_CH, channelName = '', tokenExpired = false, tokenScopes = [SCOPE_FORCE_SSL], ledger = null, session = null, synthetic = false, madeForKids = false, captions = true, mp4 = MP4 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-test-'));
  const out = path.join(root, 'output', DATE);
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(out, 'spacemolt_news.mp4'), mp4);
  fs.writeFileSync(path.join(out, 'news_script.md'), '# SpaceMolt観測ニュース\n\nゲームバージョン: 0.1.0\n\n---\n\n## ■ オープニング\n\n本文\n\n## ■ 市場\n\n本文\n');
  fs.writeFileSync(path.join(out, 'news_subtitles.srt'), '1\n00:00:00,000 --> 00:00:01,000\nテスト\n');
  fs.writeFileSync(path.join(root, 'youtube.config.json'), JSON.stringify({ enabled, channel_id: channelId, channel_name: channelName, blocked_channel_ids: [BLOCKED_CH], privacy: 'private', contains_synthetic_media: synthetic, made_for_kids: madeForKids, captions, tags: ['SpaceMolt'] }));
  fs.writeFileSync(path.join(root, 'scripts', '.env'), 'YOUTUBE_CLIENT_ID=dummy\nYOUTUBE_CLIENT_SECRET=dummy\n');
  fs.writeFileSync(path.join(root, 'scripts', '.youtube_token.json'), JSON.stringify({ refresh_token: 'r', access_token: 'tok-secret', expiry: tokenExpired ? 0 : Date.now() + 3600_000, scopes: tokenScopes }));
  if (ledger) writeLedger(out, ledger);
  if (session) writeSession(out, session);
  return { root, out };
}

function mockFetch(routes) {
  const calls = [];
  const f = async (url, init = {}) => {
    const u = String(url); const m = (init.method || 'GET').toUpperCase();
    calls.push({ url: u, method: m, headers: init.headers || {}, bodyLen: init.body ? (init.body.length ?? String(init.body).length) : 0 });
    for (const r of routes) {
      if ((r.method ? r.method === m : true) && (typeof r.match === 'string' ? u.includes(r.match) : r.match.test(u))) {
        const res = typeof r.respond === 'function' ? r.respond({ url: u, init, calls }) : r.respond;
        if (res instanceof Error) throw res;
        return new Response(res.body == null ? null : (typeof res.body === 'string' ? res.body : JSON.stringify(res.body)), { status: res.status || 200, headers: res.headers || {} });
      }
    }
    throw new Error(`unexpected fetch: ${m} ${u}`);
  };
  f.calls = calls; return f;
}

const deps = (f, extra = {}) => ({ fetch: f, env: { YOUTUBE_CLIENT_ID: 'dummy', YOUTUBE_CLIENT_SECRET: 'dummy' }, log: () => {}, sleep: async () => {}, ...extra });
const channelRoute = (id, title = 'SpaceMolt Test') => ({ method: 'GET', match: '/channels?', respond: { body: { items: [{ id, snippet: { title }, contentDetails: { relatedPlaylists: { uploads: 'UU_uploads' } } }] } } });
const sessionRoute = { method: 'POST', match: 'uploadType=resumable', respond: { status: 200, body: '', headers: { Location: 'https://upload.example/session/1' } } };
const videoOkRoute = { method: 'GET', match: '/videos?part=status', respond: { body: { items: [{ status: { uploadStatus: 'processed', privacyStatus: 'private' }, processingDetails: { processingStatus: 'succeeded' } }] } } };
const captionRoute = { method: 'POST', match: '/captions?', respond: { body: { id: 'cap1' } } };
// 状態照会（Content-Length: 0 の PUT）は送信ではない。新規セッション作成と本体バイトの PUT が無いことを確認する。
const noUpload = (f) => assert.ok(!f.calls.some(c => c.url.includes('uploadType=resumable') || (c.method === 'PUT' && c.url.includes('upload.example') && c.bodyLen > 0)), '動画本体の送信が行われていないこと');
const uploadedLedger = (extra = {}) => ({ state: 'uploaded', video_id: 'vid1', url: 'https://youtu.be/vid1', channel_id: MY_CH, processing: 'succeeded', caption: 'done', thumbnail: 'skipped', ...extra });

// ── ドライラン ──
test('ドライラン: 既定ではネットワーク・認証を使わず、計画だけ保存する', async () => {
  const { root, out } = makeRepo({ enabled: false });
  const f = mockFetch([]);
  const r = await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  assert.equal(r.mode, 'dry-run'); assert.equal(f.calls.length, 0);
  assert.ok(fs.existsSync(path.join(out, 'youtube_upload.dryrun.json')));
  assert.equal(readLedger(out), null);
  assert.deepEqual(r.decisions_required, []);
  assert.ok(!fs.existsSync(lockPath(out)), 'ドライランはロックを作らない');
});

test('ドライラン: 合成開示と子ども向けが未決定なら「要判断」として明示し、live では送信しない', async () => {
  const { root } = makeRepo({ synthetic: null, madeForKids: null, enabled: false });
  const r = await run({ date: DATE, live: false, repoRoot: root }, deps(mockFetch([])));
  assert.equal(r.decisions_required.length, 2);
  const { root: r2 } = makeRepo({ synthetic: false, madeForKids: null });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: r2 }, deps(f)), /前提チェック/);
  assert.equal(f.calls.length, 0);
});

// ── チャンネル ──
test('チャンネルID不一致: 送信しない', async () => {
  const { root, out } = makeRepo();
  const f = mockFetch([channelRoute(OTHER_CH, 'Other')]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), ChannelMismatchError);
  noUpload(f); assert.equal(readLedger(out), null);
  assert.ok(!fs.existsSync(lockPath(out)), '失敗時もロックは解放される');
});

test('送信禁止リストのチャンネルは送信しない', async () => {
  const { root } = makeRepo({ channelId: BLOCKED_CH });
  const f = mockFetch([channelRoute(BLOCKED_CH, 'Blocked')]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), /送信禁止リスト/);
  noUpload(f);
});

test('channel_id 未設定は前提チェックで止まる', async () => {
  const { root } = makeRepo({ channelId: '' });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), /前提チェック/);
  assert.equal(f.calls.length, 0);
});

test('台帳のチャンネルIDと認証中チャンネルが違えば付属物処理でも止まる', async () => {
  const { root } = makeRepo({ ledger: uploadedLedger({ channel_id: OTHER_CH, caption: 'pending' }) });
  const f = mockFetch([channelRoute(MY_CH)]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), ChannelMismatchError);
  noUpload(f);
});

// ── 台帳・二重防止 ──
test('二重実行: 台帳 uploaded（付属物も完了）なら何も呼ばずスキップ', async () => {
  const { root } = makeRepo({ ledger: uploadedLedger() });
  const f = mockFetch([]);
  const r = await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  assert.equal(r.action, 'skip_uploaded'); assert.equal(r.video_id, 'vid1'); assert.equal(f.calls.length, 0);
});

test('付属物だけの再試行: 字幕が pending なら字幕だけ送り、動画は再投稿しない', async () => {
  const { root, out } = makeRepo({ ledger: uploadedLedger({ caption: 'pending' }) });
  const f = mockFetch([channelRoute(MY_CH), captionRoute]);
  const r = await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  assert.equal(r.action, 'attachments'); noUpload(f);
  assert.ok(f.calls.some(c => c.url.includes('/captions?')));
  assert.equal(readLedger(out).caption, 'done'); assert.equal(readLedger(out).state, 'uploaded');
});

test('台帳 failed / unknown / URIなし uploading は自動再投稿しない', () => {
  assert.equal(decideAction({ state: 'failed' }, null), 'blocked_failed');
  assert.equal(decideAction({ state: 'failed' }, null, { retryFailed: true }), 'upload');
  assert.equal(decideAction({ state: 'processing_failed' }, null, { retryFailed: true }), 'blocked_failed');
  assert.equal(decideAction({ state: 'unknown' }, null), 'blocked_unknown');
  assert.equal(decideAction({ state: 'uploading' }, null), 'blocked_unknown');
  assert.equal(decideAction({ state: 'uploading' }, { session_uri: 'x' }), 'resume');
  assert.equal(decideAction(uploadedLedger({ processing: 'pending' }), null), 'attachments');
  assert.equal(decideAction(null, null), 'upload');
});

test('台帳 unknown は実送信前に止まる（候補IDを提示）', async () => {
  const { root } = makeRepo({ ledger: { state: 'unknown', reason: 'x', candidates: [{ video_id: 'cand1' }] } });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), (e) => e instanceof LedgerBlockedError && /cand1/.test(e.message));
  assert.equal(f.calls.length, 0);
});

// ── 再開・完了不明 ──
test('中断再開: session ファイルの URI を照会し、続きから PUT（新規セッションなし）。完了後 session ファイルは消える', async () => {
  const { root, out } = makeRepo({ ledger: { state: 'uploading', put_attempted: true, channel_id: MY_CH, mp4_sha256: await sha(MP4) }, session: { session_uri: 'https://upload.example/session/old', size: 16 } });
  const f = mockFetch([
    channelRoute(MY_CH),
    { method: 'PUT', match: 'session/old', respond: ({ init }) => init.headers['Content-Range'] === 'bytes */16' ? { status: 308, body: '', headers: { Range: 'bytes=0-4' } } : { status: 201, body: { id: 'vidR' } } },
    videoOkRoute, captionRoute,
  ]);
  const r = await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  assert.equal(r.action, 'resume'); assert.equal(r.video_id, 'vidR');
  assert.ok(!f.calls.some(c => c.url.includes('uploadType=resumable')));
  const put = f.calls.find(c => c.method === 'PUT' && c.headers['Content-Range'] === 'bytes 5-15/16');
  assert.ok(put); assert.equal(put.bodyLen, 11);
  assert.equal(readLedger(out).state, 'uploaded'); assert.equal(readSession(out), null);
});

test('完了不明: PUT 済み（put_attempted）後に 404 なら新規投稿せず unknown にし、同名候補を記録する', async () => {
  const { root, out } = makeRepo({ ledger: { state: 'uploading', put_attempted: true, channel_id: MY_CH, mp4_sha256: await sha(MP4), title: 'SpaceMolt観測ニュース 2030-01-01' }, session: { session_uri: 'https://upload.example/session/lost', size: 16 } });
  const f = mockFetch([
    channelRoute(MY_CH),
    { method: 'PUT', match: 'session/lost', respond: { status: 404, body: '' } },
    { method: 'GET', match: '/playlistItems?', respond: { body: { items: [{ snippet: { title: 'SpaceMolt観測ニュース 2030-01-01', publishedAt: 'x', resourceId: { videoId: 'maybe1' } } }, { snippet: { title: '別の動画', resourceId: { videoId: 'other' } } }] } } },
  ]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), (e) => e instanceof LedgerBlockedError && /maybe1/.test(e.message));
  noUpload(f);
  const l = readLedger(out);
  assert.equal(l.state, 'unknown'); assert.deepEqual(l.candidates.map(c => c.video_id), ['maybe1']);
  assert.equal(readSession(out), null, '失効した URI は捨てる');
});

test('安全な再送: セッション失効(404)でもバイト未送信（put_attempted=false）が台帳で証明できる時だけ新規セッション', async () => {
  const { root } = makeRepo({ ledger: { state: 'uploading', put_attempted: false, channel_id: MY_CH, mp4_sha256: await sha(MP4) }, session: { session_uri: 'https://upload.example/session/expired', size: 16 } });
  const f = mockFetch([
    channelRoute(MY_CH),
    { method: 'PUT', match: 'session/expired', respond: { status: 404, body: '' } },
    sessionRoute,
    { method: 'PUT', match: 'session/1', respond: { status: 201, body: { id: 'vidN' } } },
    videoOkRoute, captionRoute,
  ]);
  const r = await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  assert.equal(r.video_id, 'vidN');
  assert.ok(f.calls.some(c => c.url.includes('uploadType=resumable')));
});

test('通信エラー: PUT 中の失敗は session ファイルを残し、台帳は uploading/put_attempted=true、次回は resume', async () => {
  const { root, out } = makeRepo();
  const f = mockFetch([channelRoute(MY_CH), sessionRoute, { method: 'PUT', match: 'session/1', respond: new Error('ECONNRESET') }]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), /ECONNRESET/);
  const l = readLedger(out); const s = readSession(out);
  assert.equal(l.state, 'uploading'); assert.equal(l.put_attempted, true);
  assert.equal(s.session_uri, 'https://upload.example/session/1');
  assert.equal(decideAction(l, s), 'resume');
  assert.ok(!('session_uri' in l), '台帳に session_uri を書かない');
});

test('video id は受信直後に永続化: 処理確認が通信エラーでも台帳は uploaded のまま、再実行は付属物のみ', async () => {
  const { root, out } = makeRepo();
  let polls = 0;
  const f = mockFetch([
    channelRoute(MY_CH), sessionRoute,
    { method: 'PUT', match: 'session/1', respond: { status: 201, body: { id: 'vidP' } } },
    { method: 'GET', match: '/videos?part=status', respond: () => { polls++; return polls === 1 ? new Error('ETIMEDOUT') : { body: { items: [{ status: { uploadStatus: 'processed' }, processingDetails: { processingStatus: 'succeeded' } }] } }; } },
    captionRoute,
  ]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), /ETIMEDOUT/);
  let l = readLedger(out);
  assert.equal(l.state, 'uploaded'); assert.equal(l.video_id, 'vidP'); assert.equal(l.processing, 'pending'); assert.equal(l.caption, 'pending');
  assert.equal(readSession(out), null);
  const before = f.calls.length;
  const r = await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  assert.equal(r.action, 'attachments'); assert.equal(r.video_id, 'vidP');
  assert.ok(!f.calls.slice(before).some(c => c.url.includes('uploadType=resumable') || c.url.includes('upload.example')), '再投稿しない');
  l = readLedger(out); assert.equal(l.processing, 'succeeded'); assert.equal(l.caption, 'done');
});

test('処理失敗: processingStatus=failed → processing_failed、以後は --retry-failed でも再投稿しない', async () => {
  const { root, out } = makeRepo();
  const f = mockFetch([
    channelRoute(MY_CH), sessionRoute,
    { method: 'PUT', match: 'session/1', respond: { status: 201, body: { id: 'vidF' } } },
    { method: 'GET', match: '/videos?part=status', respond: { body: { items: [{ status: { uploadStatus: 'uploaded' }, processingDetails: { processingStatus: 'failed', processingFailureReason: 'transcodeFailed' } }] } } },
  ]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), /transcodeFailed/);
  const l = readLedger(out);
  assert.equal(l.state, 'processing_failed'); assert.equal(l.video_id, 'vidF');
  assert.equal(decideAction(l, null, { retryFailed: true }), 'blocked_failed');
});

// ── 同一性 ──
test('動画差し替え: 台帳の sha256 と違えば live は停止、dry-run は video_changed を報告', async () => {
  const { root } = makeRepo({ ledger: uploadedLedger({ mp4_sha256: 'deadbeef'.repeat(8), caption: 'pending' }) });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), VideoChangedError);
  assert.equal(f.calls.length, 0);
  const { root: r2 } = makeRepo({ enabled: false, ledger: uploadedLedger({ mp4_sha256: 'deadbeef'.repeat(8) }) });
  const r = await run({ date: DATE, live: false, repoRoot: r2 }, deps(mockFetch([])));
  assert.equal(r.video_changed, true);
});

test('台帳に sha256・サイズ・チャンネルIDが記録される', async () => {
  const { root, out } = makeRepo();
  const f = mockFetch([channelRoute(MY_CH), sessionRoute, { method: 'PUT', match: 'session/1', respond: { status: 201, body: { id: 'vidH' } } }, videoOkRoute, captionRoute]);
  await run({ date: DATE, live: true, repoRoot: root }, deps(f));
  const l = readLedger(out);
  assert.equal(l.mp4_sha256, await sha(MP4)); assert.equal(l.mp4_size, 16); assert.equal(l.channel_id, MY_CH);
});

// ── ロック・原子性・秘匿 ──
test('排他ロック: 生きているプロセスのロックがあれば LockedError、通信は一切しない', async () => {
  const { root, out } = makeRepo();
  const held = acquireLock(out, { pid: process.pid });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), LockedError);
  assert.equal(f.calls.length, 0);
  assert.ok(fs.existsSync(lockPath(out)), '他者のロックを消さない');
  held.release();
});

test('排他ロック: 残骸ロック（プロセス終了済み）は --break-lock がある時だけ引き継ぐ', async () => {
  const { root, out } = makeRepo();
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(lockPath(out), JSON.stringify({ pid: 999999, started_at: 'x' }));
  const f = mockFetch([channelRoute(MY_CH)]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root, checkOnly: true }, deps(f)), /--break-lock/);
  assert.ok(fs.existsSync(lockPath(out)));
  const r = await run({ date: DATE, live: true, repoRoot: root, checkOnly: true, breakLock: true }, deps(f));
  assert.equal(r.channel.id, MY_CH);
  assert.ok(!fs.existsSync(lockPath(out)), '正常終了でロック解放');
});

test('同時2プロセス相当: 同じ出力フォルダで2回目の acquireLock は失敗し、1回目の解放後に取れる', () => {
  const { out } = makeRepo();
  const a = acquireLock(out, { pid: process.pid });
  assert.throws(() => acquireLock(out, { pid: process.pid + 1 }), LockedError);
  a.release();
  const b = acquireLock(out, { pid: process.pid + 1 }); b.release();
});

test('原子的更新: 実行後に一時ファイルが残らず、台帳・ログに秘密（session_uri / トークン）が無い', async () => {
  const { root, out } = makeRepo();
  const logs = [];
  const f = mockFetch([channelRoute(MY_CH), sessionRoute, { method: 'PUT', match: 'session/1', respond: { status: 201, body: { id: 'vidS' } } }, videoOkRoute, captionRoute]);
  await run({ date: DATE, live: true, repoRoot: root }, deps(f, { log: (m) => logs.push(String(m)) }));
  assert.ok(!fs.readdirSync(out).some(n => n.includes('.tmp-')), '一時ファイルなし');
  const text = fs.readFileSync(path.join(out, 'youtube_upload.json'), 'utf8') + '\n' + logs.join('\n');
  assert.ok(!text.includes('upload.example/session'), 'session_uri を出さない');
  assert.ok(!text.includes('tok-secret') && !text.includes('Bearer'), 'トークンを出さない');
  assert.ok(!fs.existsSync(sessionPath(out)));
});

// ── 認証 ──
test('トークン失効: invalid_grant は AuthRequiredError、チャンネル照合も送信もしない', async () => {
  const { root } = makeRepo({ tokenExpired: true });
  const f = mockFetch([{ method: 'POST', match: 'oauth2.googleapis.com/token', respond: { status: 400, body: { error: 'invalid_grant' } } }]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root }, deps(f)), AuthRequiredError);
  assert.equal(f.calls.length, 1);
});

test('トークン更新成功: refresh 後に照合へ進む', async () => {
  const { root } = makeRepo({ tokenExpired: true });
  const f = mockFetch([{ method: 'POST', match: 'oauth2.googleapis.com/token', respond: { body: { access_token: 'new', expires_in: 3600 } } }, channelRoute(MY_CH)]);
  const r = await run({ date: DATE, live: true, repoRoot: root, checkOnly: true }, deps(f));
  assert.equal(r.channel.id, MY_CH);
});

test('OAuth: 認可URLは PKCE S256・127.0.0.1 ループバック・必要最小限スコープ', () => {
  const u = new URL(buildAuthUrl({ clientId: 'cid', port: 4321, state: 'st', challenge: 'ch', scopes: scopesFor({ captions: false }) }));
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('redirect_uri'), 'http://127.0.0.1:4321/callback');
  assert.equal(u.searchParams.get('scope'), `${SCOPE_UPLOAD} ${SCOPE_READONLY}`, '字幕なしは upload + readonly（照合用の読み取り）');
  assert.deepEqual(scopesFor({ captions: true }), [SCOPE_FORCE_SSL], '字幕ありは force-ssl 1つ');
  assert.deepEqual(scopesFor({}), [SCOPE_FORCE_SSL], '既定は字幕あり');
});

test('スコープ整合: 保存トークンのスコープ不足を静的に検出する', () => {
  assert.deepEqual(missingScopes([SCOPE_UPLOAD], { captions: true }), [SCOPE_FORCE_SSL]);
  assert.deepEqual(missingScopes([SCOPE_UPLOAD], { captions: false }), [SCOPE_READONLY], 'upload 単独では照合の読み取りが保証されない');
  assert.deepEqual(missingScopes([SCOPE_UPLOAD, SCOPE_READONLY], { captions: false }), []);
  assert.deepEqual(missingScopes([SCOPE_FORCE_SSL], { captions: false }), [], 'force-ssl は上位互換');
  assert.deepEqual(missingScopes([SCOPE_YOUTUBE], { captions: true }), [], 'youtube 管理スコープも受理');
  assert.deepEqual(missingScopes(undefined, { captions: true }), [SCOPE_FORCE_SSL]);
  assert.deepEqual(missingScopes(`${SCOPE_UPLOAD} ${SCOPE_READONLY}`, { captions: false }), [], '空白区切り文字列も可');
});

test('スコープ不足のトークンでは、通信する前に AuthRequiredError で止まる', async () => {
  const { root } = makeRepo({ tokenScopes: [SCOPE_UPLOAD], captions: true });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: root, checkOnly: true }, deps(f)), (e) => e instanceof AuthRequiredError && /スコープ/.test(e.message));
  assert.equal(f.calls.length, 0);
  const { root: r2 } = makeRepo({ tokenScopes: [SCOPE_UPLOAD, SCOPE_READONLY], captions: false });
  const f2 = mockFetch([channelRoute(MY_CH)]);
  const r = await run({ date: DATE, live: true, repoRoot: r2, checkOnly: true }, deps(f2));
  assert.equal(r.channel.id, MY_CH);
});

test('channel_name は警告のみ（IDが正）。channel_id の形式が不正なら前提チェックで止まる', async () => {
  const { root } = makeRepo({ channelName: '旧い名前' });
  const logs = [];
  const r = await run({ date: DATE, live: true, repoRoot: root, checkOnly: true }, deps(mockFetch([channelRoute(MY_CH, 'SpaceMoltニュース')]), { log: (m) => logs.push(String(m)) }));
  assert.equal(r.channel.name_mismatch, true);
  assert.ok(logs.some(l => l.includes('channel_name')));
  const { root: r2 } = makeRepo({ channelId: 'not-a-channel-id' });
  const f = mockFetch([]);
  await assert.rejects(run({ date: DATE, live: true, repoRoot: r2 }, deps(f)), /前提チェック/);
  assert.equal(f.calls.length, 0);
});

test('OAuth: state 不一致は拒否、正当な応答は1回だけ受理、2回目は 409、error は 400', () => {
  const box = { done: false };
  assert.equal(handleCallback('/callback?code=abc&state=WRONG', 'good', box).status, 400);
  assert.equal(box.done, false);
  const ok = handleCallback('/callback?code=abc&state=good', 'good', box);
  assert.equal(ok.status, 200); assert.equal(ok.code, 'abc');
  assert.equal(handleCallback('/callback?code=zzz&state=good', 'good', box).status, 409, '余分なコールバックは拒否');
  assert.equal(handleCallback('/other', 'good', { done: false }).status, 404);
  const box2 = { done: false };
  const den = handleCallback('/callback?error=access_denied&state=good', 'good', box2);
  assert.equal(den.status, 400); assert.equal(den.error, 'access_denied');
});

// ── メタデータ ──
test('メタデータ: 未決定の開示は例外、タイトル100字、見出しが説明に入る、made_for_kids は設定値を使う', () => {
  const cfg = { title_template: 'あ'.repeat(200) };
  assert.throws(() => buildMetadata({ date: DATE, scriptMd: '', config: cfg, privacy: 'private', synthetic: null, madeForKids: false }), /containsSyntheticMedia/);
  assert.throws(() => buildMetadata({ date: DATE, scriptMd: '', config: cfg, privacy: 'private', synthetic: true, madeForKids: null }), /selfDeclaredMadeForKids/);
  const md = '# x\n\nゲームバージョン: 0.9\n\n---\n\n## ■ オープニング\n\n## ■ 戦況\n';
  const m = buildMetadata({ date: DATE, scriptMd: md, config: cfg, privacy: 'unlisted', synthetic: false, madeForKids: true });
  assert.equal(m.snippet.title.length, 100);
  assert.match(m.snippet.description, /・オープニング[\s\S]*・戦況/);
  assert.equal(m.status.selfDeclaredMadeForKids, true); assert.equal(m.status.privacyStatus, 'unlisted');
});
