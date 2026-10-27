# SpaceMolt YouTube 非公開アップロード工程（セットアップ手順）

2026-10-27 新規、同日に安全性を硬化。動画生成（`run_pipeline.mjs`）の末尾に「SpaceMolt 専用チャンネルへの非公開アップロード」を追加した。**初期状態は無効**（ドライランのみ）。

## 仕組み（要点）

- スクリプト: `scripts/youtube_upload.mjs`。`run_pipeline.mjs` は `--youtube` を付けた時だけ呼ぶ。
- 実送信の条件: `youtube.config.json` の `"enabled": true` **かつ** `--live`。どちらか欠けるとドライラン（ネットワーク・認証・外部書込なし。`output/DATE/youtube_upload.dryrun.json` に計画と「要判断」を保存）。
- 送信先の安全弁: 送信前に `channels.list(mine=true)` で認証中チャンネルの ID を取得し、`channel_id` と一致しなければ送信しない。`blocked_channel_ids`（既定で AI時代のママトーク）に一致しても送信しない。`channel_id` 未設定でも送信しない。台帳に記録されたチャンネルIDと違う場合も送信しない。
- 動画の同一性: 台帳に動画ファイルの sha256・サイズを記録。差し替えられていたら停止（`VideoChangedError`）。日付だけで同一扱いしない。
- 排他ロック: `output/DATE/youtube_upload.lock`（O_EXCL 作成）。同時に2プロセス起動しても送信は1つ。残骸ロックは自動で消さない。所有プロセスが終了済みで、本人が `--break-lock` を付けた時だけ引き継ぐ。
- 台帳 `output/DATE/youtube_upload.json`（一時ファイル→rename の原子的更新、秘密を含まない）:
  - `uploaded`: 既投稿。付属物（処理確認・字幕・サムネ）が `pending` なら付属物だけ再試行し、動画は再投稿しない。
  - `uploading` + session ファイルあり: 同じセッションを `Content-Range: bytes */N` で照会して続きから送る。
  - `uploading` + session ファイルなし / `unknown`: 人が YouTube Studio で確認するまで再投稿しない。
  - `processing_failed`: YouTube 側で処理失敗。自動再投稿しない（`--retry-failed` でも不可）。
  - `failed`: `--retry-failed` を付けた時だけ新規。
- 完了不明の扱い: 本体バイトを送った後（`put_attempted: true`）にセッションが 404 になった場合、最終 PUT が成功して応答だけ失われた可能性があるため **新規投稿せず `unknown`** にし、自分のアップロード一覧から同名動画の候補IDを台帳に記録する。新規セッションを作るのは「バイトを一度も送っていない」と台帳で証明できる時だけ。
- video id は受信した瞬間に台帳へ永続化。以後の字幕・サムネ・処理確認が失敗しても動画本体は再投稿しない（再実行で付属物だけ再試行）。
- 秘密の分離: `session_uri` は `output/DATE/youtube_upload.session.json`（git 管理外）にだけ置き、完了時に削除。台帳・ログ・例外メッセージに `session_uri`・トークン・client secret を出さない。
- OAuth: PKCE（S256）、`state` 検証、`127.0.0.1` のみ bind、10分タイムアウト、Ctrl+C で中止、余分なコールバックは 409 で拒否。
- スコープ（必要最小限。コードが呼ぶ全メソッドの公式ページで確認）:
  | 呼ぶメソッド | 用途 | 受理されるスコープ（公式記載） |
  |---|---|---|
  | `videos.insert` | 投稿 | upload / youtube / force-ssl / youtubepartner |
  | `thumbnails.set` | サムネ | upload / youtube / force-ssl / youtubepartner |
  | `captions.insert` | 字幕 | force-ssl / youtubepartner（**upload では不可**） |
  | `channels.list(mine=true)`・`videos.list(processingDetails)`・`playlistItems.list` | チャンネル照合・処理確認・完了不明時の候補検索 | 公式ページにスコープ列挙なし（`mine`・`processingDetails` は認可必須。サンプルは `youtube.readonly`）。**`youtube.upload` 単独で許可される保証がない**ため読み取りスコープを要求する |
  - 字幕あり（既定 `captions: true`）: **`youtube.force-ssl` 1つ**（上記すべてを包含）。
  - 字幕なし（`captions: false`）: **`youtube.upload` + `youtube.readonly`**。
  - 保存済みトークンの `scopes` を実行前に静的照合し、不足なら通信せず `AuthRequiredError`（終了コード3）。実認証での権限不足は試していない（未検証）。
- 送信先の名前: `channel_name` は表示・警告用。実際の名前と違っても ID が一致すれば続行し、警告を出す（名前は変更され得るため ID が正）。
- 申告項目: `contains_synthetic_media`（改変・合成コンテンツの開示）と `made_for_kids`（子ども向け）は一律に決めない。`null` のままなら送信せず、ドライランに「要判断」として表示。config か `--synthetic` / `--made-for-kids` で動画ごとに指定。

## 初回認証で起きること（本人確認用の要約）

- **操作**: `node spacemolt/scripts/youtube_upload.mjs --auth` を実行 → ターミナルに Google の同意URLが出る → ブラウザでログインし、**SpaceMoltニュース（UCI9c3_9rpFKfxrdeigCMs7A）のチャンネル**を選んで「許可」。
- **求められるアクセス範囲**: 既定（字幕あり）では `youtube.force-ssl`＝「YouTube の動画・評価・コメント・字幕の表示、編集、完全削除」。字幕なし設定なら `youtube.upload`（動画の管理）＋ `youtube.readonly`（アカウントの表示）。
- **保存先**: トークンは `spacemolt/scripts/.youtube_token.json`（git 管理外、このPCのみ）。クライアントID/シークレットは `spacemolt/scripts/.env`。**client secret・トークンをチャットや dots に貼らない。** 貼る必要がある場面はない。
- **取り消し**: Google アカウントの「サードパーティのアクセス」から取り消せる。トークンファイルを削除しても再認証で復旧できる。
- **既定の投稿状態**: `private`。公開・限定公開には変えない。

## 事前準備

### 区分の考え方
「API・OAuth の制約として本人でなければできない」（技術的制約）と、「代行はできるが本人の承認が要る」（運用方針）を分けて書く。

### A. 運用方針として本人の承認が必要（技術的には代行可能）
- Google Cloud でのプロジェクト作成・YouTube Data API v3 の有効化・OAuth 同意画面・デスクトップ用 OAuth クライアント作成（ブラウザ操作または gcloud CLI で代行可能だが、本人の Google アカウントでのログインと承認が前提）。
- `scripts/.env` への `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET` の追記（値を扱う作業なので本人承認のもとで）。
- `youtube.config.json` の作成・`channel_id` の記入（認証後に `--check-channel` で表示されるチャンネル名とIDを本人が照合）。
- `contains_synthetic_media` / `made_for_kids` の値の決定（本人の判断。代行不可の判断項目）。

### B. API・OAuth の技術的制約として本人が必要
- ブラウザでの OAuth 同意（Google アカウントのログイン・2段階認証・チャンネル（ブランドアカウント）の選択）。インストール型アプリの OAuth は本人の対話的同意が前提。
- サムネイルを使う場合のチャンネルの電話番号確認（YouTube 側の要件。必要かどうかは Studio で確認）。

### C. 運用方針として本人の判断に委ねる（技術的には誰でも値を書ける）
- `contains_synthetic_media` / `made_for_kids` の値（申告内容の責任は本人）。
- 試験投稿後の試聴と公開可否の判断。

注意: OAuth 同意画面の公開ステータスが「テスト」のままだと、リフレッシュトークンは **7日で失効**する（Google 公式: https://developers.google.com/identity/protocols/oauth2 「Refresh token expiration」）。無人運用するなら「本番環境に公開」する（自分だけで使う場合も可。審査を求められることがある）。

## 手順（本人）

1. Google Cloud Console（https://console.cloud.google.com/）でプロジェクト作成 → YouTube Data API v3 を有効化 → OAuth 同意画面（外部・テストユーザーに自分）→ 認証情報「OAuth クライアント ID → デスクトップアプリ」。
2. `scripts/.env` に追記:
   ```
   YOUTUBE_CLIENT_ID=...
   YOUTUBE_CLIENT_SECRET=...
   ```
3. `youtube.config.json`（作成済み: `channel_id` = `UCI9c3_9rpFKfxrdeigCMs7A`、`channel_name` = SpaceMoltニュース、`enabled: false`）の `contains_synthetic_media`、`made_for_kids` を記入。
4. 初回認証: `node spacemolt/scripts/youtube_upload.mjs --auth` → ブラウザで **SpaceMolt 用チャンネルを選んで**同意。
5. 照合: `enabled: true` にしてから `node spacemolt/scripts/youtube_upload.mjs --check-channel --live`。「チャンネル一致: <名前> (<ID>)」が出ればOK。
6. 試験投稿（非公開）: `node spacemolt/scripts/run_pipeline.mjs YYYY-MM-DD --skip-brief --skip-prompt --skip-script --skip-tts --skip-video --skip-notion --youtube --live` で既存動画を非公開アップロードし、Studio で確認。

## 日常運用

```bash
# 動画生成のみ（従来どおり）
node spacemolt/scripts/run_pipeline.mjs YYYY-MM-DD --skip-brief --skip-prompt --skip-script --skip-notion

# 生成 → 非公開アップロードまで
node spacemolt/scripts/run_pipeline.mjs YYYY-MM-DD --skip-brief --skip-prompt --skip-script --skip-notion --youtube --live

# ドライラン（送信せず計画と要判断だけ確認）
node spacemolt/scripts/youtube_upload.mjs YYYY-MM-DD

# 動画ごとに申告を上書き
node spacemolt/scripts/youtube_upload.mjs YYYY-MM-DD --live --synthetic false --made-for-kids false
```

- アップロード後は `output/DATE/youtube_upload.json` の `url` を試聴し、公開は Studio で行う。
- 再実行は安全: 既投稿はスキップ、付属物が未完なら付属物だけ、中断は同じセッションから再開、結果不明は止まる。
- 終了コード: 3=要認証、4=チャンネル不一致、5=台帳で停止（要確認）、6=ロック中、7=動画差し替え。
- PC がスリープ中は動かない。翌日以降に同じコマンドを再実行すればよい。
- 既定クォータは `videos.insert` 100回/日、字幕追加 400ユニット。

## 試験

```bash
cd C:\Users\mkryo\spacemolt
node --test scripts/tests/youtube_upload.test.mjs   # モック試験（30件）
node --test scripts/tests/run_pipeline.test.mjs     # 統合分岐試験（4件。各工程をスタブに差し替え、音声・動画は再生成しない）
```

## 未検証（実環境で初めて分かること）

- 実際の OAuth 同意・トークン取得、`channels.list` の実応答、resumable アップロードの実通信、字幕 `.srt` の受理（公式の対応形式一覧 https://developers.google.com/youtube/v3/docs/captions#caption-formats を実装前に再確認）、サムネ設定の要件。
- 「未審査の API プロジェクトからのアップロードは非公開固定」の規定は Google の資料間で記述が食い違う。非公開運用なら影響なし。
- 同時実行の排他は同一PC内のファイルロック。複数PCからの同時実行は想定しない。
