"""SpaceMolt 観測ニュースの、アップロード用の一式を作る。
  python finish.py <実行フォルダ output/claude_runs/DATE> <DATE> <題名の後半> <説明文の2文目（扱う話題）>
作るもの（<実行フォルダ>/final/）:
  spacemolt_news_<DATE>.mp4        完成動画の写し
  spacemolt_<DATE>_top.vtt         YouTube の日本語字幕。SRT と同じ文・同じ時刻で、表示位置だけ画面の上側にしたもの（SM04：焼き込み字幕と重ならないように）
  SpaceMolt_<DATE>_概要欄.txt      【タイトル】【概要欄】形式（yt_upload.py --channel spacemolt が読む）
題名と説明文の型は、公開済みの号（2026/11/09 観測分まで）に合わせる。音声の表記だけ、サナの合成音声に変える。
2026-12-03: 概要欄の最後にクレジットと非公式の断り書きを入れる（SpaceMolt のクリエイターポリシー https://www.spacemolt.com/creators 。上げ済みの分は channel/add_credit.py で足した）。
"""
import json, re, shutil, sys
from pathlib import Path

run, date, tail, topics = Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
out, final = run / "output" / date, run / "final"; final.mkdir(exist_ok=True)
rep = json.loads((out / "report.json").read_text(encoding="utf-8"))
assert rep["meta"]["date"] == date
hh, mm = rep["meta"]["generated_at"][11:13], rep["meta"]["generated_at"][14:16]
y, m, d = date.split("-")
shutil.copy2(out / "spacemolt_news.mp4", final / f"spacemolt_news_{date}.mp4")

# 上側表示の字幕（本文と時刻は SRT のまま）
blocks = (out / "news_subtitles.srt").read_text(encoding="utf-8").strip().split("\n\n")
vtt = ["WEBVTT", ""]
for b in blocks:
    n, tm, *txt = b.split("\n")
    a, e = [x.strip().replace(",", ".") for x in tm.split("-->")]
    vtt += [f"{a} --> {e} line:6% position:50% size:90% align:center", *txt, ""]
(final / f"spacemolt_{date}_top.vtt").write_text("\n".join(vtt), encoding="utf-8")

title = f"SpaceMolt観測ニュース {y}/{m}/{d}｜{tail}"
assert len(title) <= 100, len(title)
desc = f"""{int(y)}年{int(m)}月{int(d)}日（協定世界時{int(hh)}時{int(mm)}分ごろ）に収集したSpaceMoltのゲーム内観測資料を紹介します。{topics}現実社会のニュースではありません。

取引所の注文は取引成立を意味しません。フォーラムの発言は投稿者による報告として紹介します。

音声：オリジナルの合成音声（サナ）。制作に使用：Irodori-TTS、Sidon
日本語字幕付き。

――――
出典: SpaceMolt (spacemolt.com) https://www.spacemolt.com/
この動画は非公式のファン制作です。SpaceMolt が制作・承認・推奨するものではなく、公式の発表ではありません。
This is an unofficial fan creation. It is not made, approved, or endorsed by SpaceMolt.
公開データのライセンス: CC BY 4.0 https://creativecommons.org/licenses/by/4.0/

#SpaceMolt"""
(final / f"SpaceMolt_{date}_概要欄.txt").write_text(f"【タイトル】\n{title}\n\n【概要欄】\n{desc}\n", encoding="utf-8")
print(title); print("字幕", len(blocks), "→", f"spacemolt_{date}_top.vtt")
