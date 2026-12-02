"""SpaceMoltニュースの上げ済み動画の概要欄に、クレジットと非公式の断り書きを足す（2026-12-03、SpaceMolt のクリエイターポリシー https://www.spacemolt.com/creators）。
題名・公開範囲・タグは触らない。もう入っている動画は飛ばす。最後の行が #SpaceMolt ならその前に入れる。
  python add_credit.py --channel spacemolt          何が変わるかを見るだけ
  python add_credit.py --channel spacemolt --apply  書き換えて、読み戻して確かめる
"""
import sys, time
sys.path.insert(0, r"C:\Users\mkryo\ai_anxiety_youtube_materials\scripts_history\youtube_upload")
import yt_upload as y
from googleapiclient.discovery import build
BLOCK = """――――
出典: SpaceMolt (spacemolt.com) https://www.spacemolt.com/
この動画は非公式のファン制作です。SpaceMolt が制作・承認・推奨するものではなく、公式の発表ではありません。
This is an unofficial fan creation. It is not made, approved, or endorsed by SpaceMolt.
公開データのライセンス: CC BY 4.0 https://creativecommons.org/licenses/by/4.0/"""
MARK = "This is an unofficial fan creation."
def add(d):
    d = d.strip()
    if d.endswith("#SpaceMolt"):
        return d[:-len("#SpaceMolt")].rstrip() + "\n\n" + BLOCK + "\n\n#SpaceMolt"
    return (d + "\n\n" if d else "") + BLOCK
if __name__ == "__main__":
    apply = "--apply" in sys.argv
    yt = build("youtube", "v3", credentials=y.load()); y.check_channel(yt)
    up = yt.channels().list(part="contentDetails", mine=True).execute()["items"][0]["contentDetails"]["relatedPlaylists"]["uploads"]
    ids, tok = [], None
    while True:
        r = yt.playlistItems().list(part="contentDetails", playlistId=up, maxResults=50, pageToken=tok).execute()
        ids += [i["contentDetails"]["videoId"] for i in r["items"]]; tok = r.get("nextPageToken")
        if not tok: break
    done = skip = 0
    for i in range(0, len(ids), 50):
        for v in yt.videos().list(part="snippet,status", id=",".join(ids[i:i+50])).execute()["items"]:
            sn = v["snippet"]
            if MARK in sn["description"]: skip += 1; continue
            new = add(sn["description"])
            if not apply: print("変える:", v["id"], v["status"]["privacyStatus"], sn["title"][:40]); done += 1; continue
            body = {"id": v["id"], "snippet": {k: sn[k] for k in ("title", "categoryId", "defaultLanguage", "defaultAudioLanguage", "tags") if k in sn}}
            body["snippet"]["description"] = new
            yt.videos().update(part="snippet", body=body).execute()
            for _ in range(5):  # 書いた直後は古い中身が返ることがある（2026-12-03、1本で起きた）ので、少し待って読み直す
                b = yt.videos().list(part="snippet,status", id=v["id"]).execute()["items"][0]
                ok = b["snippet"]["description"] == new and b["snippet"]["title"] == sn["title"] and b["status"]["privacyStatus"] == v["status"]["privacyStatus"] and b["snippet"].get("tags") == sn.get("tags")
                if ok: break
                time.sleep(3)
            print("OK" if ok else "NG", v["id"], b["status"]["privacyStatus"], sn["title"][:40]); done += 1
            if not ok: sys.exit("読み戻しが合いません。止めます")
    print("変えた" if apply else "変える予定", done, "本 / もう入っている", skip, "本")
