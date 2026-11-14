"""SpaceMolt 観測ニュースの音声を、サナの声（Irodori-TTS＋Sidon＋tone_fix＋1.1倍）で作るための前後処理。
VOICEPEAK は使わない（2026-11-15 本人決定：SpaceMolt はサナ1人が読む）。

  python sana_tts.py prep <出力フォルダ output/DATE>
      news_script_tts.txt を文に分け、長い文は「、」で区切り（読みで75字以内）、
      英語名をカナに・数字を漢数字に直した「読み」を作る。
      → voice/sana.tsv（irodori_full.py 用: 番号<TAB>サナ<TAB>読み）、voice/units.json（表示文・段落・読み）
  （この間に voice_lab の irodori_full.py → check_parts.py → sidon_run.py → tone_fix.py → speed_fix.py を回す）
  python sana_tts.py assemble <出力フォルダ output/DATE> <仕上げ済み parts フォルダ>
      parts をつなぎ（同じ段落 0.15秒、段落の間 0.6秒）、news_audio.wav / news_audio.mp3、
      news_subtitles.srt（表示文＋実測の時刻）、voicepeak_manifest.json（既存の make_timeline.mjs・generate_assets.mjs が読む形）を作る。

読み辞書は同じフォルダの readings.json（表示は変えず、読みだけ置き換える）。辞書に無い英字が残ったら prep は止まる。
"""
import json, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
READINGS = json.loads((HERE / "readings.json").read_text(encoding="utf-8"))
MAX_READING = 75
GAP_SENTENCE, GAP_PARAGRAPH = 0.15, 0.6
DIG = "〇一二三四五六七八九"
KANA_DIG = ["ゼロ", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"]


def kanji_int(n: int) -> str:
    if n == 0: return "ゼロ"
    out = ""
    for unit, name in ((10 ** 8, "億"), (10 ** 4, "万"), (1, "")):
        q, n = divmod(n, unit)
        if not q: continue
        s = ""
        for u, nm in ((1000, "千"), (100, "百"), (10, "十"), (1, "")):
            d, q = divmod(q, u)
            if not d: continue
            s += (("" if d == 1 and u > 1 else DIG[d]) + nm)
        out += s + name + ("、" if name and n else "")   # 「九万、六千…」と区切る（続けて読ませると万と千が潰れて聞こえた）
    return out


def read_numbers(s: str) -> str:
    s = re.sub(r"(\d),(?=\d{3})", r"\1", s)                                   # 桁区切りのカンマ
    s = re.sub(r"\d+(?:\.\d+){2,}", lambda m: "てん".join(kanji_int(int(p)) for p in m.group().split(".")), s)   # 版番号 0.714.0
    s = re.sub(r"(\d+)\.(\d+)", lambda m: kanji_int(int(m.group(1))) + "てん" + "".join(KANA_DIG[int(c)] for c in m.group(2)), s)      # 小数
    s = re.sub(r"\d+", lambda m: kanji_int(int(m.group())), s)
    s = re.sub(r"([万億])(?=[一二三四五六七八九十百千])", lambda m: m.group(1) + "、", s)   # 台本に「9万6496」と書いた時も「九万、六千…」と区切る
    return s.replace("%", "パーセント").replace("％", "パーセント")


def to_reading(text: str) -> str:
    s = text
    for k in sorted(READINGS, key=len, reverse=True): s = s.replace(k, READINGS[k])
    s = re.sub(r"[“”「」『』]", "", s)
    return read_numbers(s)


def units_from(text: str):
    units = []
    for pi, para in enumerate(p.strip() for p in re.split(r"\n\s*\n+", text) if p.strip()):
        for sent in (x.strip() for x in re.split(r"(?<=[。！？!?])", para.replace("\n", "")) if x.strip()):
            cur = ""
            for piece in re.split(r"(?<=、)", sent):
                if cur and len(to_reading(cur + piece)) > MAX_READING: units.append((pi, cur)); cur = ""
                cur += piece
            if cur: units.append((pi, cur))
    return units


def prep(out: Path):
    text = (out / "news_script_tts.txt").read_text(encoding="utf-8").lstrip("﻿")
    us = [dict(id=i, paragraph=pi, display=d, reading=to_reading(d)) for i, (pi, d) in enumerate(units_from(text))]
    bad = sorted({w for u in us for w in re.findall(r"[A-Za-z][A-Za-z']+", u["reading"])})
    assert not bad, f"読み辞書（readings.json）に無い英字: {bad}"
    long = [(u["id"], len(u["reading"])) for u in us if len(u["reading"]) > 80]
    assert not long, f"80字を超える読み（「、」が無く区切れない）: {long}"
    assert not any(re.search(r"[0-9]", u["reading"]) for u in us)
    (out / "voice").mkdir(exist_ok=True)
    (out / "voice" / "units.json").write_text(json.dumps(us, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "voice" / "sana.tsv").write_text("".join(f"{u['id'] + 1}-{u['id'] + 1}\tサナ\t{u['reading']}\n" for u in us), encoding="utf-8")
    print("まとまり", len(us), "段落", us[-1]["paragraph"] + 1, "読みの最長", max(len(u["reading"]) for u in us), "表示の文字数", sum(len(re.sub(r'\s', '', u['display'])) for u in us))


def assemble(out: Path, parts: Path):
    import numpy as np, soundfile as sf
    us = json.loads((out / "voice" / "units.json").read_text(encoding="utf-8"))
    buf, t, sr0 = [], 0.0, None
    for k, u in enumerate(us):
        w, sr = sf.read(str(parts / f"{u['id']:03d}.wav"), dtype="float32"); sr0 = sr0 or sr; assert sr == sr0
        if w.ndim > 1: w = w.mean(axis=1)
        u["start"], u["end"] = round(t, 3), round(t + len(w) / sr, 3); u["seconds"] = round(len(w) / sr, 3)
        gap = 0.0 if k == len(us) - 1 else (GAP_SENTENCE if us[k + 1]["paragraph"] == u["paragraph"] else GAP_PARAGRAPH)
        buf += [w, np.zeros(int(sr * gap), dtype="float32")]; t += len(w) / sr + int(sr * gap) / sr
    full = np.concatenate(buf)
    sf.write(str(out / "news_audio.wav"), full, sr0, subtype="PCM_16")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(out / "news_audio.wav"), "-b:a", "192k", str(out / "news_audio.mp3")], check=True)
    def ts(x):
        ms = int(round(x * 1000)); return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    with open(out / "news_subtitles.srt", "w", encoding="utf-8", newline="\n") as f:
        for k, u in enumerate(us):
            end = us[k + 1]["start"] if k + 1 < len(us) and us[k + 1]["start"] - u["end"] < 0.3 else u["end"]
            f.write(f"{k + 1}\n{ts(u['start'])} --> {ts(end)}\n{u['display']}\n\n")
    total = round(len(full) / sr0, 3)
    man = dict(engine="Irodori-TTS v4.1 Small + Sidon + tone_fix + speed 1.1", narrator="サナ（オリジナルの合成音声）", total_seconds=total,
               units=[dict(id=f"{u['id'] + 1:03d}", paragraph=u["paragraph"], display=u["display"], reading=u["reading"], start=u["start"], end=u["end"], seconds=u["seconds"]) for u in us])
    (out / "voicepeak_manifest.json").write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
    print("総尺", total, "秒", "字幕", len(us))


if __name__ == "__main__":
    cmd, out = sys.argv[1], Path(sys.argv[2])
    prep(out) if cmd == "prep" else assemble(out, Path(sys.argv[3]))
