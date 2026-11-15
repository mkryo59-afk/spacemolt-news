"""別の文字起こし（whisper large-v3-turbo）で数字を確かめる。ふつうの python で動かす（openai-whisper は uv の環境に無い）。
  python variants_check.py <output/DATE> parts 28 32 ...      いまの parts の音を確かめる（kotoba-whisper の癖か、音の崩れかを分ける）
  python variants_check.py <output/DATE> <候補フォルダ> [--apply]  variants_gen.py の候補を確かめる。--apply で、数字が合った最初の候補を parts に置き number_check.json に書く
"""
import json, re, sys
from pathlib import Path
import whisper
KD = {c: i for i, c in enumerate("〇一二三四五六七八九")}; KD["零"] = 0
def digits(s):   # retry_numbers.py の digits() と同じ
    def conv(m):
        total, cur = 0, 0
        for ch in m.group():
            if ch in KD: cur = KD[ch]
            else: total += (cur or 1) * {"十": 10, "百": 100, "千": 1000}[ch]; cur = 0
        return str(total + cur)
    s = re.sub(r"(?<=\d),(?=\d{3})", "", s).replace("ゼロ", "0").replace("零", "0")
    s = re.sub(r"[〇一二三四五六七八九零]*[十百千][〇一二三四五六七八九零十百千]*", conv, s)
    s = re.sub(r"[一二三四五六七八九](?=[つ個件人日品枚本回倍割])", lambda m: str(KD[m.group()]), s)
    s = re.sub(r"(?<=第)[一二三四五六七八九]", lambda m: str(KD[m.group()]), s)   # 「第二に」は文字起こしが「第2に」と書く（2026-11-15）
    s = re.sub(r"(\d+)億(?:(\d+)万)?(\d+)?", lambda m: str(int(m.group(1)) * 10 ** 8 + int(m.group(2) or 0) * 10 ** 4 + int(m.group(3) or 0)), s)
    s = re.sub(r"(\d+)万(\d+)?", lambda m: str(int(m.group(1)) * 10 ** 4 + int(m.group(2) or 0)), s)
    return re.sub(r"\D", "", s)
EN = {"One": 1, "Two": 2, "Three": 3, "Four": 4, "Five": 5, "Six": 6, "Seven": 7, "Eight": 8, "Nine": 9, "Ten": 10}
def digits_ok(display, hyp):
    """数字が同じか。題名の英語の数（Five Rooms）を文字起こしが「5ルームズ」と書くことがあるので、その書き方も合格にする（2026-11-15）。"""
    alt = re.sub(r"\b(" + "|".join(EN) + r")\b", lambda m: str(EN[m.group()]), display)
    return digits(hyp) in (digits(display), digits(alt))
O = Path(sys.argv[1]); us = json.loads((O / "voice/units.json").read_text(encoding="utf-8")); P = O / "voice/irodori_ref/parts"
m = whisper.load_model("large-v3-turbo")
def asr(p): return m.transcribe(str(p), language="ja", temperature=0, condition_on_previous_text=False)["text"].strip()
if sys.argv[2] == "parts":
    for i in map(int, sys.argv[3:]):
        h = asr(P / f"{i:03d}.wav"); print("OK" if digits_ok(us[i]["display"], h) else "NG", i, us[i]["display"], "=>", h, flush=True)
else:
    D, apply = Path(sys.argv[2]), "--apply" in sys.argv; done = {}
    nc = O / "voice/number_check.json"; res = json.loads(nc.read_text(encoding="utf-8"))
    for w in sorted(D.glob("*.wav")):
        i = int(w.name[:3])
        h = asr(w); ok = digits_ok(us[i]["display"], h); print("OK" if ok else "NG", w.name, h, flush=True)
        if ok and apply and i not in done:
            done[i] = w.name; (P / f"{i:03d}.wav").write_bytes(w.read_bytes())
            res["failed"].pop(str(i), None); res["fixed"][str(i)] = dict(file=w.name, hyp=h, note="whisper large-v3-turbo で数字を確認して手で置いた")
    if apply: nc.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8"); print("置いた", done, "残り", sorted(res["failed"]))
