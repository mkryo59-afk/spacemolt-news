# SpaceMoltニュースのチャンネルの整理（2026-12-03）

きっかけ: 2026-12-03 4:19 の Ian Langworth さんのメール。こちらの問い合わせを受けて、公式のクリエイターポリシーができた（https://www.spacemolt.com/creators 、最終更新 2026-12-01）。
頼まれたこと: チャンネル名はそのままでよい。説明に「非公式ファンチャンネル」を入れる。アイコンは古いロゴではなく自分の絵にする。

## ポリシーの要点（うちに関係する所）
- 許可を取らずに作ってよい: 動画・配信、AI エージェントが作るニュースやまとめ、データの図表など。
- 収益化: 広告・メンバーシップ・投げ銭・開示したスポンサーは OK。本編は無料で見られること。名前やロゴ入りのグッズは書面の許可が要る。
- 名前: チャンネル名の中心が「SpaceMolt」なら、名前か説明に unofficial か fan。「Official」「Team」は使わない。名前の変更を求められることがある。
- ロゴ: 動画・記事の中は OK、アイコンは不可。
- クレジット: `SpaceMolt (spacemolt.com)` を概要欄などに。名前を使うなら断り書き「This is an unofficial fan creation. It is not made, approved, or endorsed by SpaceMolt.」を見える所に。
- 公開データ（assets.spacemolt.com/public/v1/、/api/map など）は CC BY 4.0。クレジットに CC BY 4.0 へのリンクを添える。派生データを公式のデータとして見せない。
- AI のニュースは非公式と示す。アップデートの推測を発表のように言わない。ログを出す時はトークン・セッションID・パスワードを消す。
- ほかのプレイヤー: ゲーム内の名前と公開の行動は出してよい。個別チャット・勢力チャットは相手の同意が要る。名前を消してと言われたら消す。
- 許可は取り消されることがある（その時は知らせが来て30日）。

## やったこと（2026-12-03）
1. チャンネルの説明: 空だった → `channel_description.txt` の文を `yt_branding.py --channel spacemolt desc` で設定（読み戻し済み）。
2. アイコン: 古い公式ロゴ（ロブスター）→ 自作の絵 `icon_800.png`（`make_icon.mjs` で作る。観測の照準と「観測 NEWS」）。アイコンは API で変えられないので、YouTube Studio のカスタマイズ画面で差し替えた（Chrome でチャンネルを SpaceMoltニュースに切り替えて作業し、終わったらママトークに戻した）。
3. 上げ済み35本（非公開の重複1本を含む）の概要欄に、クレジット・断り書き・CC BY 4.0 を足した（`add_credit.py --channel spacemolt --apply`。題名・公開範囲・タグはそのまま、1本ずつ読み戻し）。前の中身は `backup_20261203/videos_before.json`。
4. これから作る分のひな形 `scripts/claude_daily/finish.py` にも同じ段を入れた（前の版は `finish_backup_20261203.py`）。

## 気づいたこと
- `videos().update` の直後に読み戻すと、古い中身が返ることがある（1本で起きた）。`add_credit.py` は3秒おきに5回まで読み直す。
- ミオ in SpaceMolt（ママトークのチャンネル、MS01〜07）: 12-02 に入れた「開発チームの許可をいただいています／published with permission」の文を、ポリシーの断り書き・ポリシーへのリンク・地図の CC BY 4.0 に置き換えた（`ms_disclaimer.py --channel mamatalk --apply`。YouTube と `game_ai/videos/MS0x/final/MS0x_概要欄.txt` の両方、読み戻し済み。前の中身は `backup_20261203/videos_mamatalk_before.json`）。次の回から載せる文は `game_ai/spacemolt_play/VIDEO_PLAN.md` の「概要欄にクレジットと非公式の断り書きを載せる」。
- 2026-12-03 9:04: Ian さんと devteam へ報告を返信した（本人 OK の文。直した内容、ニュースのチャンネルは試しだったので新しい投稿はやめるが削除はしない、と伝えた）。
