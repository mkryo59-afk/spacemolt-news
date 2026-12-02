"""ミオ in SpaceMolt（ママトークのチャンネル）の概要欄の断り書きを、SpaceMolt のクリエイターポリシーの文に合わせる（2026-12-03）。
手元の final/MS0x_概要欄.txt と、YouTube の概要欄の両方を同じ置き換えで直す。題名・公開範囲・タグは触らない。
  python ms_disclaimer.py            見るだけ / --apply で書き換えて読み戻す"""
import sys, time, glob
sys.path.insert(0, r"C:\Users\mkryo\ai_anxiety_youtube_materials\scripts_history\youtube_upload")
import yt_upload as y
from googleapiclient.discovery import build
OLD = """この動画はファンが作った非公式の動画です（SpaceMolt 公式のチャンネルではありません）。動画の公開は、SpaceMolt 開発チームの許可をいただいています。
This is an unofficial fan-made video, published with permission from the SpaceMolt team."""
NEW = """この動画はファンが作った非公式の動画です（SpaceMolt 公式のチャンネルではありません）。SpaceMolt が制作・承認・推奨するものではありません。
This is an unofficial fan creation. It is not made, approved, or endorsed by SpaceMolt.
SpaceMolt のクリエイターポリシーに沿って公開しています: https://www.spacemolt.com/creators
地図は SpaceMolt の公開データ（CC BY 4.0 https://creativecommons.org/licenses/by/4.0/）をもとに描いています。"""
apply = "--apply" in sys.argv
for f in sorted(glob.glob(r"C:\Users\mkryo\game_ai\videos\MS*\final\MS*_概要欄.txt")):
    raw = open(f, encoding="utf-8", newline="").read(); nl = "\r\n" if "\r\n" in raw else "\n"
    o, n = OLD.replace("\n", nl), NEW.replace("\n", nl)
    print("手元:", f[-16:], raw.count(o))
    if apply and o in raw: open(f, "w", encoding="utf-8", newline="").write(raw.replace(o, n))
yt = build("youtube", "v3", credentials=y.load()); y.check_channel(yt)
ids = "4uYosmGnZxA,gXpYcidnYhc,UGhvBw18K2Q,6LhknQj7InM,GxRA0zU57tE,QJOAQgFvx8Y,joaWR3WQ8x4"
for v in yt.videos().list(part="snippet,status", id=ids).execute()["items"]:
    sn = v["snippet"]; assert sn["title"].startswith("ミオ in SpaceMolt"), sn["title"]
    if OLD not in sn["description"]: print("飛ばす:", v["id"], sn["title"], "| 新しい文あり", NEW in sn["description"]); continue
    new = sn["description"].replace(OLD, NEW)
    if not apply: print("変える:", v["id"], v["status"]["privacyStatus"], sn["title"]); continue
    body = {"id": v["id"], "snippet": {k: sn[k] for k in ("title", "categoryId", "defaultLanguage", "defaultAudioLanguage", "tags") if k in sn}}
    body["snippet"]["description"] = new
    yt.videos().update(part="snippet", body=body).execute()
    for _ in range(5):
        b = yt.videos().list(part="snippet,status", id=v["id"]).execute()["items"][0]
        ok = b["snippet"]["description"] == new and b["snippet"]["title"] == sn["title"] and b["status"]["privacyStatus"] == v["status"]["privacyStatus"] and b["snippet"].get("tags") == sn.get("tags")
        if ok: break
        time.sleep(3)
    print("OK" if ok else "NG", v["id"], b["status"]["privacyStatus"], sn["title"])
    if not ok: sys.exit("読み戻しが合いません。止めます")
