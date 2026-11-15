"""SpaceMolt の動画を上げた直後に読み戻して、公開範囲が public か確かめる（TO_APPLY A012）。
使い方（youtube_upload の venv の python で）: python verify_upload.py <動画ID>
public なら終了コード 0、違えば 1。
"""
import json
import sys

sys.argv = [sys.argv[0], "--channel", "spacemolt"] + sys.argv[1:]
sys.path.insert(0, "C:/Users/mkryo/ai_anxiety_youtube_materials/scripts_history/youtube_upload")
import yt_upload as Y  # noqa: E402  （--channel spacemolt はここで読まれる）

vid = sys.argv[1]
yt = Y.build("youtube", "v3", credentials=Y.load())
Y.check_channel(yt)
items = yt.videos().list(part="snippet,status", id=vid).execute().get("items", [])
if not items:
    print(json.dumps({"video_id": vid, "found": False}, ensure_ascii=False)); sys.exit(1)
v = items[0]
r = {"video_id": vid, "title": v["snippet"]["title"], "channel": v["snippet"]["channelId"],
     "privacy": v["status"]["privacyStatus"], "upload_status": v["status"].get("uploadStatus")}
print(json.dumps(r, ensure_ascii=False))
sys.exit(0 if r["privacy"] == "public" and r["channel"] == Y.CHANNELS["spacemolt"]["id"] else 1)
