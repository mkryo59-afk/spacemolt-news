# 11月9日分 読み準備と再開条件

- 候補一覧: reading_terms_v3.json。台本中の完全な語句43件。読みは推定で公式読み・実聴済みではない。英字残存の机上確認は辞書キーと語句候補の文字列比較に限る。過去11月5日公開動画 KOosNxZX5II のmanifest例4件は入力読みの証拠であり発音の正しさの証明ではない。
- 検証優先: mission_not_found、版0.676.0、Station Need、Tritium Ice、Grand Tour of the Five Empires、Blauwe Reiger、Mining economics: realized proceeds versus fuel、HEXC、Kestrel Eisenvoss、115%・1万6001・10万3900。語句のみの合成後、前後を含む実際の文で確認。最少の試聴単位は同じ文を含む短い音声。件数や実施順は監督の音声解放後に確定。
- voicepeak_tts.mjs は news_script_tts.txt を文に分け、displayと既存READINGSを適用したreadingを作成し、displayからSRT、両者と実測時間をmanifestへ保存する。news_script_subtitles.txtはこのスクリプトから直接読まれない。文字を発音用に書き換えると表示にも反映されるため、安易な書き換えはしない。実生成後は manifest のdisplay全文と台本、reading、SRT、実尺を比較する。辞書変更は未提案・未実行で、必要なら事前に変更理由・適用範囲・比較条件を記録する。
- 生成前に当日条件・取得6時間内・hashを再検査。11月10日以降なら日付例外を偽装せず統括へ判断依頼。週間採用側の共有音声利用とGUIの明示解放を待つ。実聴・実生成・字幕時刻・出力前後全件描画検証は未実施。
