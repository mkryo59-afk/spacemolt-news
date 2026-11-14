"""SpaceMolt 観測ニュース: 1日ぶんの作業フォルダを用意して、台本を書くための材料（当日と前日の違い）を出す。
  python prep_run.py <DATE>            例: python prep_run.py 2026-11-15
やること:
  1. git fetch して、origin/main の output/<DATE>/ の5ファイルと、前日の report.json を
     output/claude_runs/<DATE>/ に取り出す（手元の作業ツリーやブランチは変えない。git show だけ）。
  2. 鮮度の確認: report.json の meta.date が DATE、収集時刻（collected_at）が DATE の協定世界時であること。
  3. 動画づくりの既存スクリプト4本を写す（出力がこのフォルダの中に収まるように）。
  4. 当日の中身と前日との違いを一覧で表示する（summary.txt にも保存）。
当日ぶんがまだ届いていなければ、何も作らずに終了コード 2 で止まる。
"""
import datetime, io, json, shutil, subprocess, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
D = sys.argv[1]; P = (datetime.date.fromisoformat(D) - datetime.timedelta(days=1)).isoformat()
RUN = REPO / "output" / "claude_runs" / D
FILES = ["report.json", "data_system.json", "data_market.json", "data_forum.json", "data_factions.json"]


def git(*a):
    return subprocess.run(["git", *a], cwd=REPO, capture_output=True)


git("fetch", "origin")
if git("cat-file", "-e", f"origin/main:output/{D}/report.json").returncode != 0:
    print(f"{D} のデータはまだ届いていません"); sys.exit(2)
(RUN / "output" / D).mkdir(parents=True, exist_ok=True); (RUN / "prev").mkdir(exist_ok=True); (RUN / "scripts").mkdir(exist_ok=True); (RUN / "assets").mkdir(exist_ok=True)
for f in FILES:
    r = git("show", f"origin/main:output/{D}/{f}"); assert r.returncode == 0, f
    (RUN / "output" / D / f).write_bytes(r.stdout)
r = git("show", f"origin/main:output/{P}/report.json")
has_prev = r.returncode == 0
if has_prev: (RUN / "prev" / "report.json").write_bytes(r.stdout)
for s in ("make_tts_text.mjs", "make_timeline.mjs", "generate_assets.mjs", "build_video.mjs"):
    shutil.copy2(REPO / "scripts" / s, RUN / "scripts" / s)
commit = git("rev-parse", "origin/main").stdout.decode().strip()

rep = json.loads((RUN / "output" / D / "report.json").read_text(encoding="utf-8"))
assert rep["meta"]["date"] == D, rep["meta"]["date"]
col = {k: json.loads((RUN / "output" / D / f"data_{k}.json").read_text(encoding="utf-8")).get("collected_at") for k in ("system", "market", "forum", "factions")}
assert all(v and v.startswith(D) for v in col.values()), col
p = json.loads((RUN / "prev" / "report.json").read_text(encoding="utf-8")) if has_prev else None

o = io.StringIO()
def pr(*a): print(*a, file=o)
J = lambda x, n=400: json.dumps(x, ensure_ascii=False)[:n]
pr("DATE", D, "commit", commit, "collected", col, "generated", rep["meta"]["generated_at"], "version", rep["meta"]["game_version"])
pr("PREV", None if not p else (p["meta"]["date"], p["meta"]["game_version"], p["meta"]["generated_at"]))
pr("version_update", J(rep.get("version_update"), 3000))
if p: pr("prev version_update", J(p.get("version_update"), 500))
pr("world", rep["world_state"], "| prev", p and p["world_state"], "| single", rep["factions"]["single_member_count"], p and p["factions"]["single_member_count"])
op = rep.get("online_players", {})
pr("online keys", {k: v for k, v in op.items() if k not in ("pois", "connections")}); pr("conn", op.get("connections"))
pf = {f["name"]: f for f in p["factions"]["top_by_members"]} if p else {}
pr("FACTIONS")
for i, f in enumerate(rep["factions"]["top_by_members"], 1):
    q = pf.get(f["name"])
    pr(i, f["name"], f.get("tag"), f["members"], "bases", f["owned_bases"], f.get("allies"), f.get("enemies"),
       ("NEW" if p and not q else "") if not q else (f"Δ{f['members'] - q['members']:+d}" if f["members"] != q["members"] else "") + (f" basesΔ{f['owned_bases'] - q['owned_bases']:+d}" if f["owned_bases"] != q["owned_bases"] else ""))
pr("gone from top20", [n for n in pf if n not in {f["name"] for f in rep["factions"]["top_by_members"]}], "notable", J(rep["factions"].get("notable_operations")))
m = rep["market"]; pm = p["market"] if p else {"supply_surplus": [], "demand_shortage": [], "high_value": [], "summary": None}
pr("MARKET", m["summary"], "| prev", pm["summary"], "| arb", J(m.get("arbitrage_opportunity")))
pr("shortage", J(m["demand_shortage"], 3000)); pr("prev shortage", J(pm["demand_shortage"], 3000))
ps = {x["item"]: x for x in pm["supply_surplus"]}
pr("surplus top qty")
for x in sorted(m["supply_surplus"], key=lambda x: -x["sell_qty"])[:12]:
    q = ps.get(x["item"]); pr("  ", x["item"], x["category"], "sell", x["sell_price"], "qty", x["sell_qty"], "buy", x["buy_price"], x["buy_qty"], "| prev", (q["sell_price"], q["sell_qty"], q["buy_price"], q["buy_qty"]) if q else None)
pr("surplus new", [x["item"] for x in m["supply_surplus"] if x["item"] not in ps], "gone", [n for n in ps if n not in {x["item"] for x in m["supply_surplus"]}])
ph = {x["item"]: x for x in pm["high_value"]}
pr("high_value")
for x in m["high_value"]:
    q = ph.get(x["item"]); pr("  ", x["item"], x["category"], "sell", x["sell_price"], x["sell_qty"], "buy", x["buy_price"], x["buy_qty"], "| prev", (q["sell_price"], q["sell_qty"], q["buy_price"], q["buy_qty"]) if q else "NEW")
pr("hv gone", [n for n in ph if n not in {x["item"] for x in m["high_value"]}])
pr("EVENTS")
for e in rep["events"]["active"]: pr("  ", J(e, 320))
pr("  prev", p and [e["title"] for e in p["events"]["active"]], "rescue", J(rep["events"].get("rescue_requests")))
pr("COMBAT", J(rep.get("combat"), 800))
fo = rep["forum"]; pt = {t["id"]: t for t in p["forum"]["top_threads"]} if p else {}
pr("FORUM dominant", fo.get("dominant_topic"), "|", fo.get("signal_arg_summary"), "| new_today", J(fo.get("new_threads_today"), 1500))
for t in fo["top_threads"]:
    q = pt.get(t["id"])
    pr("  ", t["title"], "|", t["author"], t.get("category"), "re", t["reply_count"], "up", t["upvotes"], t["created_at"][:16], ("NEW" if p and not q else "") if not q else f"Δre{t['reply_count'] - q['reply_count']:+d}", (t.get("body_preview") or "")[:150])
pr("gone from list", [t["title"][:50] for i, t in pt.items() if i not in {x["id"] for x in fo["top_threads"]}])
(RUN / "summary.txt").write_text(o.getvalue(), encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8"); print(o.getvalue())
