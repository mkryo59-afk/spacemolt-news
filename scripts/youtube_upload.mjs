/**
 * youtube_upload.mjs
 * SpaceMolt 観測ニュース動画を SpaceMolt 専用チャンネルへ「非公開」でアップロードする工程（2026-10-27 新規、同日硬化）。
 *
 * 安全設計:
 *   - 既定はドライラン。実送信は youtube.config.json の "enabled": true と --live の両方が必要。
 *   - チャンネルID一致が必須。channels.list(mine=true) の id が config.channel_id と違えば送信しない。
 *     config.blocked_channel_ids に一致しても送信しない。channel_id 未設定なら送信しない。
 *   - 排他ロック（output/DATE/youtube_upload.lock、O_EXCL 作成）。同時に2プロセス起動しても送信は1つ。
 *     残ったロックは自動で消さない（--break-lock かつ所有プロセスが生きていない時だけ引き継ぐ）。
 *   - 台帳 output/DATE/youtube_upload.json は一時ファイル→rename の原子的更新。秘密（session_uri）は別ファイル
 *     output/DATE/youtube_upload.session.json（git 管理外）に置き、台帳・ログ・例外に出さない。
 *   - 動画本体の送信結果が「不明」になる状況（最終 PUT の応答消失後に 404 など）では新規投稿せず unknown で止める。
 *     新規セッションを作るのは「バイトを一度も送っていない」と台帳で証明できる時だけ。
 *   - video id を受け取った瞬間に台帳へ永続化。字幕・サムネ・処理確認はその後の「付属物」として分離し、失敗しても再投稿しない。
 *   - 動画ファイルの sha256・サイズ・チャンネルIDを台帳に記録。差し替え・別チャンネルなら停止。
 *   - selfDeclaredMadeForKids / containsSyntheticMedia は未決定なら送信しない（config か CLI で明示）。
 *
 * 使用方法:
 *   node spacemolt/scripts/youtube_upload.mjs [YYYY-MM-DD] [--live] [--synthetic true|false] [--made-for-kids true|false]
 *                                            [--privacy private|unlisted|public] [--retry-failed] [--break-lock]
 *   node spacemolt/scripts/youtube_upload.mjs --auth            # 初回認証（ブラウザ同意。本人操作が必要）
 *   node spacemolt/scripts/youtube_upload.mjs --check-channel   # 認証中チャンネルと config の一致確認のみ（送信なし）
 *
 * 公式資料（2026-10-27 確認）:
 *   videos.insert: https://developers.google.com/youtube/v3/docs/videos/insert
 *   resumable:     https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
 *   captions.insert: https://developers.google.com/youtube/v3/docs/captions/insert（要 youtube.force-ssl、400ユニット）
 *   OAuth:         https://developers.google.com/identity/protocols/oauth2 ／ https://developers.google.com/youtube/data/guides/auth/installed-apps
 *   クォータ:      https://developers.google.com/youtube/v3/getting-started
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

export const SCOPE_UPLOAD = 'https://www.googleapis.com/auth/youtube.upload';     // videos.insert / thumbnails.set
export const SCOPE_READONLY = 'https://www.googleapis.com/auth/youtube.readonly'; // channels.list / playlistItems.list / videos.list（照合・処理確認）
export const SCOPE_FORCE_SSL = 'https://www.googleapis.com/auth/youtube.force-ssl'; // 上記すべて＋captions.insert
export const SCOPE_YOUTUBE = 'https://www.googleapis.com/auth/youtube';           // force-ssl と同等の管理スコープ（受理のみ。要求はしない）
export const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const API = 'https://www.googleapis.com/youtube/v3';
export const UPLOAD_API = 'https://www.googleapis.com/upload/youtube/v3';

export class AuthRequiredError extends Error { constructor(m) { super(m); this.name = 'AuthRequiredError'; } }
export class ChannelMismatchError extends Error { constructor(m) { super(m); this.name = 'ChannelMismatchError'; } }
export class LedgerBlockedError extends Error { constructor(m, state) { super(m); this.name = 'LedgerBlockedError'; this.state = state; } }
export class LockedError extends Error { constructor(m) { super(m); this.name = 'LockedError'; } }
export class VideoChangedError extends Error { constructor(m) { super(m); this.name = 'VideoChangedError'; } }

/**
 * 要求するスコープ（必要最小限）。
 *   字幕あり（既定）: youtube.force-ssl 1つ（videos.insert・thumbnails.set・captions.insert の各公式ページに記載。読み取り系も包含）
 *   字幕なし:         youtube.upload（投稿・サムネ）＋ youtube.readonly（チャンネル照合・処理確認・候補検索）
 * youtube.upload 単独では channels.list 等の読み取りが許可される保証がないため、照合のために readonly を加える。
 */
export function scopesFor(config) { return config.captions === false ? [SCOPE_UPLOAD, SCOPE_READONLY] : [SCOPE_FORCE_SSL]; }

/** 保存済みトークンのスコープが、この設定で呼ぶ全メソッドを賄えるかを静的に判定。不足分を返す（空なら可）。 */
export function missingScopes(tokenScopes, config) {
  const has = new Set(Array.isArray(tokenScopes) ? tokenScopes : String(tokenScopes || '').split(/\s+/).filter(Boolean));
  const full = has.has(SCOPE_FORCE_SSL) || has.has(SCOPE_YOUTUBE);
  const missing = [];
  if (config.captions !== false) { if (!full) missing.push(SCOPE_FORCE_SSL); return missing; }
  if (!(full || has.has(SCOPE_UPLOAD))) missing.push(SCOPE_UPLOAD);
  if (!(full || has.has(SCOPE_READONLY))) missing.push(SCOPE_READONLY);
  return missing;
}

// ── 設定 ─────────────────────────────────────────────────
export function loadConfig(repoRoot = REPO_ROOT) {
  const p = path.join(repoRoot, 'youtube.config.json');
  const base = { enabled: false, channel_id: '', blocked_channel_ids: [], privacy: 'private', captions: true, contains_synthetic_media: null, made_for_kids: null };
  if (!fs.existsSync(p)) return { ...base, missing: true };
  return { ...base, ...JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')) };
}

export function readEnvNames(repoRoot = REPO_ROOT) {
  // .env の「値」は読まない。名前の有無だけ返す。
  const p = path.join(repoRoot, 'scripts', '.env');
  if (!fs.existsSync(p)) return new Set();
  return new Set(fs.readFileSync(p, 'utf8').split(/\r?\n/).map(l => l.split('=')[0].trim()).filter(Boolean));
}

// ── メタデータ ───────────────────────────────────────────
export function buildMetadata({ date, scriptMd, config, privacy, synthetic, madeForKids }) {
  const md = (scriptMd || '').replace(/^﻿/, '');
  const headings = [...md.matchAll(/^##\s*■?\s*(.+?)\s*$/gm)].map(m => m[1]);
  const version = (md.match(/ゲームバージョン:\s*([^\s]+)/) || [])[1];
  const title = (config.title_template || 'SpaceMolt観測ニュース {date}').replace('{date}', date).slice(0, 100);
  const lines = [config.description_header || 'AIエージェントが動かす銀河社会を、人間が外側から観測する日刊ニュース。', ''];
  if (headings.length) { lines.push('■ 構成'); headings.forEach(h => lines.push(`・${h}`)); lines.push(''); }
  if (version) lines.push(`ゲームバージョン: ${version}`);
  lines.push(`データ日付: ${date}`);
  if (config.description_footer) { lines.push(''); lines.push(config.description_footer); }
  if (synthetic !== true && synthetic !== false) throw new Error('containsSyntheticMedia が未決定です。youtube.config.json の contains_synthetic_media か --synthetic true|false で指定してください');
  if (madeForKids !== true && madeForKids !== false) throw new Error('selfDeclaredMadeForKids が未決定です。youtube.config.json の made_for_kids か --made-for-kids true|false で指定してください');
  return {
    snippet: { title, description: lines.join('\n').slice(0, 5000), tags: Array.isArray(config.tags) ? config.tags.slice(0, 30) : [], categoryId: String(config.category_id || '20'), defaultLanguage: 'ja', defaultAudioLanguage: 'ja' },
    status: { privacyStatus: privacy, selfDeclaredMadeForKids: madeForKids, containsSyntheticMedia: synthetic },
  };
}

// ── 原子的なファイル更新・台帳・秘密ファイル・ロック ───────────
export function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file); // 同一ボリューム内の rename は置換を含めて原子的
}
export function ledgerPath(outputDir) { return path.join(outputDir, 'youtube_upload.json'); }
export function sessionPath(outputDir) { return path.join(outputDir, 'youtube_upload.session.json'); }
export function lockPath(outputDir) { return path.join(outputDir, 'youtube_upload.lock'); }
export function readJson(p) { return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; }
export function readLedger(outputDir) { return readJson(ledgerPath(outputDir)); }
export function writeLedger(outputDir, data) { writeJsonAtomic(ledgerPath(outputDir), { ...data, updated_at: new Date().toISOString() }); }
export function readSession(outputDir) { return readJson(sessionPath(outputDir)); }
export function writeSession(outputDir, data) { writeJsonAtomic(sessionPath(outputDir), data); }
export function clearSession(outputDir) { try { fs.unlinkSync(sessionPath(outputDir)); } catch { /* 無ければ何もしない */ } }

function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

/** 排他ロックを取る。既にあれば LockedError。所有プロセスが死んでいて --break-lock の時だけ引き継ぐ。 */
export function acquireLock(outputDir, { breakLock = false, pid = process.pid, now = () => Date.now() } = {}) {
  fs.mkdirSync(outputDir, { recursive: true });
  const p = lockPath(outputDir);
  const payload = JSON.stringify({ pid, started_at: new Date(now()).toISOString() });
  try {
    fs.writeFileSync(p, payload, { flag: 'wx' }); // O_EXCL: 存在すれば失敗
    return { path: p, release: () => { try { const cur = readJson(p); if (cur && cur.pid === pid) fs.unlinkSync(p); } catch { /* 他者のロックは消さない */ } } };
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const cur = readJson(p) || {};
    const alive = cur.pid ? pidAlive(cur.pid) : false;
    if (alive) throw new LockedError(`別のアップロード処理が実行中です（pid ${cur.pid}、開始 ${cur.started_at || '?'}）。終わるまで待ってください`);
    if (!breakLock) throw new LockedError(`前回のロックが残っています（pid ${cur.pid || '?'}、開始 ${cur.started_at || '?'}、プロセスは終了済み）。状況を確認のうえ --break-lock で引き継いでください`);
    fs.unlinkSync(p);
    return acquireLock(outputDir, { breakLock: false, pid, now });
  }
}

export function fileDigest(file) {
  const buf = fs.readFileSync(file);
  return { sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length, buf };
}

/** 台帳から次の動作を決める。盲目的な再投稿をしないのが原則。 */
export function decideAction(ledger, session, { retryFailed = false } = {}) {
  if (!ledger) return 'upload';
  switch (ledger.state) {
    case 'uploaded': return (ledger.processing === 'pending' || ledger.caption === 'pending' || ledger.thumbnail === 'pending') ? 'attachments' : 'skip_uploaded';
    case 'uploading': return session?.session_uri ? 'resume' : 'blocked_unknown';
    case 'failed': return retryFailed ? 'upload' : 'blocked_failed';
    case 'processing_failed': return 'blocked_failed';
    case 'unknown': return 'blocked_unknown';
    default: return 'blocked_unknown';
  }
}

// ── 認証 ─────────────────────────────────────────────────
export function tokenPath(repoRoot = REPO_ROOT) { return path.join(repoRoot, 'scripts', '.youtube_token.json'); }

export async function getAccessToken(deps) {
  const { fetch: f, repoRoot = REPO_ROOT, env = process.env, now = () => Date.now() } = deps;
  const tp = tokenPath(repoRoot);
  if (!fs.existsSync(tp)) throw new AuthRequiredError('トークンがありません。`--auth` で初回認証してください');
  const tok = JSON.parse(fs.readFileSync(tp, 'utf8'));
  if (deps.config) {
    const miss = missingScopes(tok.scopes, deps.config);
    if (miss.length) throw new AuthRequiredError(`保存済みトークンのスコープが不足しています（不足: ${miss.map(s => s.split('/').pop()).join(', ')}）。youtube.config.json の captions 設定に合わせて \`--auth\` で再認証してください`);
  }
  if (tok.access_token && tok.expiry && now() < tok.expiry - 60_000) return tok.access_token;
  if (!tok.refresh_token) throw new AuthRequiredError('refresh_token がありません。`--auth` で再認証してください');
  if (!env.YOUTUBE_CLIENT_ID) throw new AuthRequiredError('YOUTUBE_CLIENT_ID が未設定です（scripts/.env）');
  const body = new URLSearchParams({ client_id: env.YOUTUBE_CLIENT_ID, client_secret: env.YOUTUBE_CLIENT_SECRET || '', grant_type: 'refresh_token', refresh_token: tok.refresh_token });
  const r = await f(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === 'invalid_grant') throw new AuthRequiredError('リフレッシュトークンが失効しています（invalid_grant）。同意画面が「テスト」状態だと7日で失効します。`--auth` で再認証してください');
    throw new Error(`トークン更新に失敗: HTTP ${r.status} ${j.error || ''}`);
  }
  tok.access_token = j.access_token; tok.expiry = now() + Number(j.expires_in || 3600) * 1000;
  writeJsonAtomic(tp, tok);
  return tok.access_token;
}

/** 認可URL（PKCE S256、ループバック 127.0.0.1、必要最小限スコープ） */
export function buildAuthUrl({ clientId, port, state, challenge, scopes }) {
  return `${AUTH_URL}?${new URLSearchParams({ client_id: clientId, redirect_uri: `http://127.0.0.1:${port}/callback`, response_type: 'code', scope: scopes.join(' '), access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256' })}`;
}

/** コールバック処理（純粋関数）。最初の正当な1回だけ code を受理し、以後は 409。state 不一致・code 無しは 400。 */
export function handleCallback(reqUrl, expectedState, box) {
  const u = new URL(reqUrl, 'http://127.0.0.1');
  if (u.pathname !== '/callback') return { status: 404, body: 'not found' };
  if (box.done) return { status: 409, body: '認証は既に処理済みです。このタブは閉じて構いません。' };
  const err = u.searchParams.get('error');
  if (err) { box.done = true; return { status: 400, body: '認証がキャンセルまたは拒否されました。', error: err }; }
  const code = u.searchParams.get('code');
  if (u.searchParams.get('state') !== expectedState || !code) return { status: 400, body: '認証応答が不正です（state 不一致）。ターミナルを確認してください。' };
  box.done = true;
  return { status: 200, body: '認証を受け付けました。このタブは閉じて構いません。', code };
}

/** 初回認証。本人がブラウザで同意する必要がある。Ctrl+C で中止可。 */
export async function interactiveAuth(deps) {
  const { fetch: f, repoRoot = REPO_ROOT, env = process.env, log = console.log, openUrl, timeoutMs = 600_000 } = deps;
  if (!env.YOUTUBE_CLIENT_ID) throw new AuthRequiredError('YOUTUBE_CLIENT_ID が未設定です（scripts/.env）');
  const config = loadConfig(repoRoot);
  const scopes = scopesFor(config);
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  const server = http.createServer();
  await new Promise(res => server.listen(0, '127.0.0.1', res)); // ループバックのみ bind
  const port = server.address().port;
  const url = buildAuthUrl({ clientId: env.YOUTUBE_CLIENT_ID, port, state, challenge, scopes });
  log('ブラウザで次のURLを開き、SpaceMolt 用チャンネルを選んで同意してください（Ctrl+C で中止）:\n' + url);
  if (openUrl) openUrl(url);
  const box = { done: false };
  const code = await new Promise((resolve, reject) => {
    const finish = (fn) => { clearTimeout(timer); process.off('SIGINT', onSigint); server.close(); fn(); };
    const timer = setTimeout(() => finish(() => reject(new Error(`認証待ちがタイムアウトしました（${Math.round(timeoutMs / 60000)}分）`))), timeoutMs);
    const onSigint = () => finish(() => reject(new Error('認証を中止しました')));
    process.once('SIGINT', onSigint);
    server.on('request', (req, res) => {
      const out = handleCallback(req.url, state, box);
      res.statusCode = out.status; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(out.body);
      if (out.code) finish(() => resolve(out.code));
      else if (out.error) finish(() => reject(new Error(`認証が拒否されました: ${out.error}`)));
    });
  });
  const body = new URLSearchParams({ client_id: env.YOUTUBE_CLIENT_ID, client_secret: env.YOUTUBE_CLIENT_SECRET || '', code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: `http://127.0.0.1:${port}/callback` });
  const r = await f(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error(`トークン取得に失敗: HTTP ${r.status} ${j.error || ''}（refresh_token が返らない場合は同意画面で「オフライン」を許可）`);
  writeJsonAtomic(tokenPath(repoRoot), { refresh_token: j.refresh_token, access_token: j.access_token, expiry: Date.now() + Number(j.expires_in || 3600) * 1000, scopes });
  log('✓ トークンを保存しました（git 管理外）');
}

// ── API ヘルパ ───────────────────────────────────────────
async function apiJson(f, token, url, init = {}) {
  const r = await f(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  const text = await r.text();
  let j = {}; try { j = text ? JSON.parse(text) : {}; } catch { j = {}; }
  if (!r.ok) { const reason = j?.error?.errors?.[0]?.reason || j?.error?.message || j.error || ''; const e = new Error(`YouTube API エラー: HTTP ${r.status} ${reason}`); e.status = r.status; e.reason = reason; throw e; }
  return j;
}

export async function verifyChannel(deps, config) {
  const { fetch: f, token } = deps;
  if (!config.channel_id) throw new ChannelMismatchError('youtube.config.json の channel_id が未設定です。本人がチャンネルURLを確認して記入するまで送信しません');
  const j = await apiJson(f, token, `${API}/channels?part=id,snippet,contentDetails&mine=true`);
  const mine = j.items?.[0];
  if (!mine) throw new ChannelMismatchError('認証中のアカウントにチャンネルが見つかりません');
  if ((config.blocked_channel_ids || []).includes(mine.id)) throw new ChannelMismatchError(`認証中のチャンネル ${mine.id}（${mine.snippet?.title || ''}）は送信禁止リストに入っています`);
  if (mine.id !== config.channel_id) throw new ChannelMismatchError(`認証中のチャンネル ${mine.id}（${mine.snippet?.title || ''}）が config の channel_id ${config.channel_id} と一致しません`);
  const title = mine.snippet?.title || '';
  const nameMismatch = Boolean(config.channel_name) && config.channel_name !== title; // 名前は変わり得るので警告のみ（IDが正）
  return { id: mine.id, title, uploads_playlist: mine.contentDetails?.relatedPlaylists?.uploads || null, nameMismatch };
}

/** 完了不明時の手がかり: 自分のアップロード一覧から同じタイトルの動画を探す（自動採用はしない） */
export async function findCandidates(deps, uploadsPlaylist, title) {
  if (!uploadsPlaylist) return [];
  const { fetch: f, token } = deps;
  const j = await apiJson(f, token, `${API}/playlistItems?part=snippet&maxResults=25&playlistId=${encodeURIComponent(uploadsPlaylist)}`);
  return (j.items || []).filter(i => i.snippet?.title === title).map(i => ({ video_id: i.snippet.resourceId?.videoId, published_at: i.snippet.publishedAt }));
}

export async function startSession(deps, metadata, size) {
  const { fetch: f, token } = deps;
  const r = await f(`${UPLOAD_API}/videos?uploadType=resumable&part=snippet,status`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' }, body: JSON.stringify(metadata) });
  if (!r.ok) throw new Error(`セッション開始に失敗: HTTP ${r.status}`);
  const loc = r.headers.get('location');
  if (!loc) throw new Error('セッション開始応答に Location がありません');
  return loc;
}

export async function querySession(deps, sessionUri, size) {
  const { fetch: f, token } = deps;
  const r = await f(sessionUri, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Length': '0', 'Content-Range': `bytes */${size}` } });
  if (r.status === 308) { const range = r.headers.get('range'); return { done: false, received: range ? Number(range.split('-')[1]) + 1 : 0 }; }
  if (r.status === 200 || r.status === 201) return { done: true, video: await r.json() };
  if (r.status === 404) return { expired: true };
  throw new Error(`セッション状態の確認に失敗: HTTP ${r.status}`);
}

export async function putBytes(deps, sessionUri, buf, offset) {
  const { fetch: f, token } = deps;
  const size = buf.length; const chunk = buf.subarray(offset);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'video/mp4', 'Content-Length': String(chunk.length) };
  if (offset > 0) headers['Content-Range'] = `bytes ${offset}-${size - 1}/${size}`;
  const r = await f(sessionUri, { method: 'PUT', headers, body: chunk });
  if (r.status === 200 || r.status === 201) return await r.json();
  if (r.status === 308) return null;
  if ([500, 502, 503, 504].includes(r.status)) { const e = new Error(`サーバーエラー HTTP ${r.status}（再開可能）`); e.retryable = true; throw e; }
  throw new Error(`アップロードに失敗: HTTP ${r.status}`);
}

export async function pollProcessing(deps, videoId, { timeoutMs = 20 * 60_000, intervalMs = 30_000, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const { fetch: f, token, now = () => Date.now() } = deps;
  const start = now();
  for (;;) {
    const j = await apiJson(f, token, `${API}/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`);
    const v = j.items?.[0]; const st = v?.processingDetails?.processingStatus; const up = v?.status?.uploadStatus;
    if (st === 'succeeded' || up === 'processed') return { status: 'succeeded', privacy: v?.status?.privacyStatus };
    if (st === 'failed' || st === 'terminated' || up === 'failed' || up === 'rejected') return { status: 'failed', reason: v?.processingDetails?.processingFailureReason || v?.status?.failureReason || v?.status?.rejectionReason || st || up };
    if (now() - start > timeoutMs) return { status: 'pending' };
    await sleep(intervalMs);
  }
}

export async function insertCaption(deps, videoId, srtPath, name = '日本語') {
  const { fetch: f, token } = deps;
  const boundary = 'b' + crypto.randomBytes(12).toString('hex');
  const meta = JSON.stringify({ snippet: { videoId, language: 'ja', name, isDraft: false } });
  const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`), fs.readFileSync(srtPath), Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return apiJson(f, token, `${UPLOAD_API}/captions?uploadType=multipart&part=snippet`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
}

export async function setThumbnail(deps, videoId, imgPath) {
  const { fetch: f, token } = deps;
  const type = path.extname(imgPath).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
  return apiJson(f, token, `${UPLOAD_API}/thumbnails/set?videoId=${encodeURIComponent(videoId)}`, { method: 'POST', headers: { 'Content-Type': type }, body: fs.readFileSync(imgPath) });
}

// ── 付属物（字幕・サムネ・処理確認）。動画本体は触らない ─────────
async function runAttachments(api, outputDir, { srt, thumb, config, deps, log, result }) {
  const led = readLedger(outputDir);
  const upd = (patch) => writeLedger(outputDir, { ...readLedger(outputDir), ...patch });
  if (led.processing === 'pending') {
    const proc = await pollProcessing(api, led.video_id, { sleep: deps.sleep });
    result.processing = proc;
    if (proc.status === 'failed') { upd({ state: 'processing_failed', processing: 'failed', reason: proc.reason }); throw new Error(`YouTube 側の処理が失敗: ${proc.reason}`); }
    upd({ processing: proc.status });
    if (proc.status === 'pending') log('処理がまだ続いています（後で再実行すると続きから確認します）');
  }
  if (led.caption === 'pending') {
    if (!fs.existsSync(srt)) upd({ caption: 'skipped' });
    else { try { await insertCaption(api, led.video_id, srt, config.caption_name || '日本語'); upd({ caption: 'done' }); result.actions.push('caption'); log('✓ 字幕を追加'); }
      catch (e) { upd({ caption: `failed: ${e.message}` }); result.actions.push('caption_failed'); log(`⚠ 字幕追加に失敗（動画は残っています。再実行で再試行）: ${e.message}`); } }
  }
  if (led.thumbnail === 'pending') {
    if (!thumb) upd({ thumbnail: 'skipped' });
    else { try { await setThumbnail(api, led.video_id, thumb); upd({ thumbnail: 'done' }); result.actions.push('thumbnail'); log('✓ サムネイルを設定'); }
      catch (e) { upd({ thumbnail: `failed: ${e.message}` }); result.actions.push('thumbnail_failed'); log(`⚠ サムネイル設定に失敗（再実行で再試行）: ${e.message}`); } }
  }
}

// ── メイン ───────────────────────────────────────────────
export async function run(opts, deps = {}) {
  const repoRoot = opts.repoRoot || REPO_ROOT;
  const log = deps.log || console.log;
  const env = deps.env || process.env;
  const date = opts.date;
  const outputDir = path.join(repoRoot, 'output', date);
  const mp4 = path.join(outputDir, 'spacemolt_news.mp4');
  const srt = path.join(outputDir, 'news_subtitles.srt');
  const scriptMd = path.join(outputDir, 'news_script.md');
  const thumb = ['thumbnail.jpg', 'thumbnail.png'].map(n => path.join(outputDir, n)).find(p => fs.existsSync(p));
  const config = loadConfig(repoRoot);
  const privacy = opts.privacy || config.privacy || 'private';
  const synthetic = opts.synthetic ?? config.contains_synthetic_media ?? null;
  const madeForKids = opts.madeForKids ?? config.made_for_kids ?? null;
  const live = Boolean(opts.live) && config.enabled === true;

  const result = { request: 'youtube_upload', date, mode: live ? 'live' : 'dry-run', privacy, checks: [], actions: [], decisions_required: [] };
  const check = (ok, msg) => { result.checks.push({ ok, msg }); log(`${ok ? '✓' : '✗'} ${msg}`); return ok; };

  let ok = true;
  ok = check(!config.missing, config.missing ? 'youtube.config.json がありません（youtube.config.example.json をコピーして作成）' : 'youtube.config.json を読み込みました') && ok;
  ok = check(fs.existsSync(mp4), `動画: ${mp4}`) && ok;
  ok = check(fs.existsSync(scriptMd), `台本: ${scriptMd}`) && ok;
  log(`ℹ 字幕SRT: ${fs.existsSync(srt) ? srt : 'なし（字幕追加をスキップ）'}`);
  log(`ℹ サムネイル: ${thumb || 'なし（スキップ）'}`);
  ok = check(Boolean(config.channel_id), config.channel_id ? `送信先チャンネルID: ${config.channel_id}${config.channel_name ? `（${config.channel_name}）` : ''}` : 'channel_id が未設定（本人がチャンネルURLを確認して記入するまで送信しません）') && ok;
  ok = check(!config.channel_id || /^UC[A-Za-z0-9_-]{22}$/.test(config.channel_id), config.channel_id ? 'channel_id の形式（UC＋22文字）' : 'channel_id 形式チェックは未設定のためスキップ') && ok;
  ok = check(['private', 'unlisted', 'public'].includes(privacy), `privacyStatus: ${privacy}`) && ok;
  if (synthetic !== true && synthetic !== false) result.decisions_required.push('contains_synthetic_media（改変・合成コンテンツの開示）を true/false で決める');
  if (madeForKids !== true && madeForKids !== false) result.decisions_required.push('made_for_kids（子ども向けかどうか）を true/false で決める');
  ok = check(synthetic === true || synthetic === false, `containsSyntheticMedia: ${synthetic === null ? '未決定（config か --synthetic で指定）' : synthetic}`) && ok;
  ok = check(madeForKids === true || madeForKids === false, `selfDeclaredMadeForKids: ${madeForKids === null ? '未決定（config か --made-for-kids で指定）' : madeForKids}`) && ok;
  const envNames = readEnvNames(repoRoot);
  check(envNames.has('YOUTUBE_CLIENT_ID'), envNames.has('YOUTUBE_CLIENT_ID') ? 'scripts/.env に YOUTUBE_CLIENT_ID あり（値は未読）' : 'scripts/.env に YOUTUBE_CLIENT_ID なし（設定が必要）');
  const tokExists = fs.existsSync(tokenPath(repoRoot));
  check(tokExists, tokExists ? 'トークンファイルあり' : 'トークンファイルなし（`--auth` で初回認証が必要）');
  if (tokExists) { // スコープの静的照合（値は読まない。scopes 配列だけ見る）
    let miss = []; try { miss = missingScopes(JSON.parse(fs.readFileSync(tokenPath(repoRoot), 'utf8')).scopes, config); } catch { miss = ['(読取失敗)']; }
    check(miss.length === 0, miss.length ? `トークンのスコープ不足: ${miss.map(s => String(s).split('/').pop()).join(', ')}（--auth で再認証）` : 'トークンのスコープはこの設定を賄える');
  }
  check(config.enabled === true, config.enabled === true ? 'config.enabled = true' : 'config.enabled = false（実送信は無効。ドライランのみ）');
  result.scopes = scopesFor(config);
  log(`ℹ 要求スコープ（captions=${config.captions !== false}）: ${result.scopes.map(s => s.split('/').pop()).join(' + ')}`);

  const ledger = readLedger(outputDir);
  const session = readSession(outputDir);
  const action = decideAction(ledger, session, { retryFailed: opts.retryFailed });
  result.ledger_state = ledger?.state || null; result.action = action;
  log(`台帳: ${ledger ? ledger.state : 'なし'} → 動作: ${action}`);

  // 動画の同一性（差し替え検出）
  let digest = null;
  if (fs.existsSync(mp4)) {
    digest = fileDigest(mp4);
    result.mp4 = { sha256: digest.sha256, size: digest.size };
    if (ledger?.mp4_sha256 && ledger.mp4_sha256 !== digest.sha256) {
      ok = check(false, `動画ファイルが台帳の記録と一致しません（差し替え検出）。台帳 ${ledger.mp4_sha256.slice(0, 12)}… / 現在 ${digest.sha256.slice(0, 12)}…。別動画として扱うには台帳を別名保存してから再実行`) && ok;
      result.video_changed = true;
    }
  }

  let metadata = null;
  try { if (ok) metadata = buildMetadata({ date, scriptMd: fs.readFileSync(scriptMd, 'utf8'), config, privacy, synthetic, madeForKids }); }
  catch (e) { check(false, e.message); ok = false; }
  if (metadata) { result.metadata = metadata; log(`タイトル: ${metadata.snippet.title}`); }

  if (!live) {
    result.note = 'ドライラン: ネットワーク・認証・外部書込は行っていません';
    writeJsonAtomic(path.join(outputDir, 'youtube_upload.dryrun.json'), result);
    log(`ドライラン結果を保存: ${path.join(outputDir, 'youtube_upload.dryrun.json')}`);
    return result;
  }
  if (result.video_changed) throw new VideoChangedError('動画ファイルが差し替えられています。台帳を確認してください');
  if (!ok) throw new Error('前提チェックに失敗したため送信しません');
  if (action === 'skip_uploaded') { log(`既に投稿済み: ${ledger.url}`); result.video_id = ledger.video_id; result.url = ledger.url; return result; }
  if (action === 'blocked_failed') throw new LedgerBlockedError(`前回 ${ledger.state}（${ledger.reason || ''}）。自動では再投稿しません${ledger.state === 'failed' ? '。確認後に --retry-failed を付けてください' : ''}`, ledger.state);
  if (action === 'blocked_unknown') throw new LedgerBlockedError(`前回の結果が不明です${ledger.candidates?.length ? `（同名の動画候補: ${ledger.candidates.map(c => c.video_id).join(', ')}）` : ''}。YouTube Studio で確認し、投稿済みなら台帳を uploaded に、未投稿なら台帳を退避してから再実行してください`, ledger.state);

  // 排他ロック（ここから先は同時に1プロセスだけ）
  const lock = acquireLock(outputDir, { breakLock: opts.breakLock, now: deps.now });
  try {
    const token = await getAccessToken({ ...deps, fetch: deps.fetch || fetch, repoRoot, env, config });
    const api = { fetch: deps.fetch || fetch, token, now: deps.now };
    const ch = await verifyChannel(api, config);
    result.channel = { id: ch.id, title: ch.title, name_mismatch: ch.nameMismatch }; log(`チャンネル一致: ${ch.title} (${ch.id})`);
    if (ch.nameMismatch) log(`⚠ config の channel_name「${config.channel_name}」と実際の名前「${ch.title}」が違います（IDは一致。名前を更新してください）`);
    if (ledger?.channel_id && ledger.channel_id !== ch.id) throw new ChannelMismatchError(`台帳のチャンネル ${ledger.channel_id} と認証中のチャンネル ${ch.id} が違います。別チャンネルへの再投稿はしません`);
    if (opts.checkOnly) return result;

    if (action === 'attachments') { await runAttachments(api, outputDir, { srt, thumb, config, deps, log, result }); const l = readLedger(outputDir); result.video_id = l.video_id; result.url = l.url; return result; }

    const buf = digest.buf; const size = digest.size;
    const base = { title: metadata.snippet.title, privacy, channel_id: ch.id, mp4_sha256: digest.sha256, mp4_size: size };
    let sessionUri = action === 'resume' ? session.session_uri : null;
    let offset = 0; let video = null;

    if (sessionUri) {
      const q = await querySession(api, sessionUri, size);
      if (q.done) { video = q.video; log('前回の送信は完了していました'); }
      else if (q.expired) {
        if (ledger.put_attempted) {
          // 最終 PUT の応答消失後に 404 → 動画は存在するかもしれない。新規投稿せず unknown。
          let candidates = [];
          try { candidates = await findCandidates(api, ch.uploads_playlist, metadata.snippet.title); } catch { /* 手がかり取得失敗は無視 */ }
          writeLedger(outputDir, { ...ledger, state: 'unknown', reason: '送信途中でセッションが失効（404）。動画が作成済みかどうか不明', candidates });
          clearSession(outputDir);
          throw new LedgerBlockedError(`送信結果が不明です（セッション失効）。${candidates.length ? `同名の動画候補: ${candidates.map(c => c.video_id).join(', ')}。` : ''}YouTube Studio で確認してください`, 'unknown');
        }
        log('前回のセッションは期限切れで、バイトは未送信。新しいセッションで送ります'); sessionUri = null;
      } else { offset = q.received; log(`中断位置から再開: ${offset}/${size} bytes`); }
    }
    if (!video) {
      if (!sessionUri) {
        sessionUri = await startSession(api, metadata, size);
        writeSession(outputDir, { session_uri: sessionUri, size, created_at: new Date().toISOString() });
        writeLedger(outputDir, { ...base, state: 'uploading', put_attempted: false });
      }
      writeLedger(outputDir, { ...readLedger(outputDir), state: 'uploading', put_attempted: true }); // 送信前に必ず記録
      try {
        video = await putBytes(api, sessionUri, buf, offset);
        if (!video) { const q = await querySession(api, sessionUri, size); if (q.done) video = q.video; }
      } catch (e) {
        writeLedger(outputDir, { ...readLedger(outputDir), last_error: String(e.message) });
        throw e; // session ファイルは残す → 次回は resume
      }
    }
    if (!video?.id) { writeLedger(outputDir, { ...readLedger(outputDir), state: 'unknown', reason: '応答に video id がありません' }); throw new LedgerBlockedError('応答に video id がありません。台帳を unknown にしました', 'unknown'); }

    // video id は受け取った瞬間に永続化。以後は再投稿しない。
    const url = `https://youtu.be/${video.id}`;
    writeLedger(outputDir, { ...base, state: 'uploaded', video_id: video.id, url, uploaded_at: new Date().toISOString(), processing: 'pending', caption: fs.existsSync(srt) && config.captions !== false ? 'pending' : 'skipped', thumbnail: thumb ? 'pending' : 'skipped' });
    clearSession(outputDir);
    result.video_id = video.id; result.url = url; result.actions.push('uploaded');
    log(`✓ アップロード完了（${privacy}）: ${url}`);

    await runAttachments(api, outputDir, { srt, thumb, config, deps, log, result });
    return result;
  } finally {
    lock.release();
  }
}

// ── CLI ──────────────────────────────────────────────────
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const date = args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date().toISOString().slice(0, 10);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const bool = (v) => v === 'true' ? true : v === 'false' ? false : undefined;
  try { (await import('dotenv')).config({ path: path.join(REPO_ROOT, 'scripts', '.env'), quiet: true }); } catch { /* dotenv 無しでも動く */ }
  try {
    if (args.includes('--auth')) {
      const { exec } = await import('child_process');
      await interactiveAuth({ fetch, openUrl: (u) => { try { exec(`start "" "${u}"`); } catch { /* 手動で開く */ } } });
      process.exit(0);
    }
    const r = await run({ date, live: args.includes('--live'), privacy: opt('--privacy'), synthetic: bool(opt('--synthetic')), madeForKids: bool(opt('--made-for-kids')), retryFailed: args.includes('--retry-failed'), breakLock: args.includes('--break-lock'), checkOnly: args.includes('--check-channel') }, { fetch });
    if (r.decisions_required?.length) console.log('要判断: ' + r.decisions_required.join(' / '));
    console.log(r.url ? `URL: ${r.url}` : (r.mode === 'dry-run' ? 'ドライラン完了' : '完了'));
    process.exit(0);
  } catch (e) {
    console.error(`✗ ${e.name || 'Error'}: ${e.message}`);
    const codes = { AuthRequiredError: 3, ChannelMismatchError: 4, LedgerBlockedError: 5, LockedError: 6, VideoChangedError: 7 };
    process.exit(codes[e.name] || 1);
  }
}
