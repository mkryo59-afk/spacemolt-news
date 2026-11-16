"""【2026-11-16 から使っていない】voice_lab/voice_check.py に1つにまとめた（run_day.sh はそちらを呼ぶ）。比べるための写しとして残す。
SpaceMolt 観測ニュース: 音声の数字が台本どおりかを文字起こしで確かめ、違うまとまりは seed を変えて作り直す。
使い方: voice_lab/Irodori-TTS フォルダで
  uv run --no-sync python <このファイル> <output/DATE> [試す回数=6]
前提: <output/DATE>/voice/units.json（表示文・読み）と voice/irodori_ref/（irodori_full.py の出力: parts・chunks.tsv・manifest.json）
判定: 表示文と文字起こしで、数字だけを順に並べたものが同じ（「10万3770」は 103770、区切り方の違いは無視）で、
      かつ数字以外の言葉のかなの一致度が 0.72 以上なら合格。全部のまとまりを調べる。
結果: voice/number_check.json（合格・作り直して合格・直らなかったまとまり）。直らなかったものは台本の言い方を変える。
"""
import json, re, sys
from pathlib import Path

LAB = Path(r"C:\Users\mkryo\voice_lab")
sys.path.insert(0, str(LAB / "Irodori-TTS"))
import soundfile as sf, torch, torchaudio
from transformers import WhisperForConditionalGeneration, WhisperProcessor
import infer

OUT = Path(sys.argv[1]); N = int(sys.argv[2]) if len(sys.argv) > 2 else 6
REF = OUT / "voice" / "irodori_ref"
units = json.loads((OUT / "voice" / "units.json").read_text(encoding="utf-8"))
man = json.loads((REF / "manifest.json").read_text(encoding="utf-8"))
KD = {c: i for i, c in enumerate("〇一二三四五六七八九")}; KD["零"] = 0


def kanji_to_digits(s):
    """文字起こしに漢数字が混じった時のための変換（十・百・千を含む並びだけ）。"""
    def conv(m):
        t, total, cur = m.group(), 0, 0
        for ch in t:
            if ch in KD: cur = KD[ch]
            else:
                total += (cur or 1) * {"十": 10, "百": 100, "千": 1000}[ch]; cur = 0
        return str(total + cur)
    return re.sub(r"[〇一二三四五六七八九零]*[十百千][〇一二三四五六七八九零十百千]*", conv, s)


def digits(s):
    """数字だけを順に並べた文字列にする（「10万3770」→103770、「ゼロ」→0、「一つ」→1。区切り方の違いは無視する）。"""
    s = re.sub(r"(?<=\d),(?=\d{3})", "", s).replace("ゼロ", "0").replace("零", "0")
    s = kanji_to_digits(s)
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
import difflib, pykakasi
_kks = pykakasi.kakasi()
def kana(t):
    t = re.sub(r"[\d万億]|ゼロ", "", t)
    t = "".join(x["hira"] for x in _kks.convert(t)); return re.sub(r"(.)\1+", lambda m: m.group(1), re.sub(r"[^ぁ-ゖ]", "", t).replace("っ", ""))
READ = json.loads((Path(__file__).resolve().parent / "readings.json").read_text(encoding="utf-8"))
def words_ok(display, hyp):
    """数字以外の言葉がだいたい合っているか（かなにして比べる）。英語名は読み辞書でカナにしてから。"""
    d = display
    for k in sorted(READ, key=len, reverse=True):
        if re.fullmatch(r"[\d.万億]+", k): continue   # 数字だけの見出し（0.714.0 など）は数字の検査で見るので、言葉の比較には入れない
        d = d.replace(k, READ[k])
    return difflib.SequenceMatcher(None, kana(d), kana(hyp), autojunk=False).ratio()
TH = 0.72
def good(u, hyp):
    return digits_ok(u["display"], hyp) and words_ok(u["display"], hyp) >= TH


proc = WhisperProcessor.from_pretrained("kotoba-tech/kotoba-whisper-v2.0")
model = WhisperForConditionalGeneration.from_pretrained("kotoba-tech/kotoba-whisper-v2.0", torch_dtype=torch.float16).to("cuda:0").eval()
def asr(p):
    d, sr = sf.read(str(p), dtype="float32")
    f = proc(torchaudio.functional.resample(torch.from_numpy(d), sr, 16000).numpy(), sampling_rate=16000, return_tensors="pt").input_features.to("cuda:0", torch.float16)
    with torch.no_grad(): return proc.batch_decode(model.generate(f, language="ja", task="transcribe", max_new_tokens=220), skip_special_tokens=True)[0]


v = man["voice"]["サナ"]; res = dict(ok=[], fixed={}, failed={})
for u in units:
    i = u["id"]
    part = REF / "parts" / f"{i:03d}.wav"; hyp = asr(part)
    if good(u, hyp): res["ok"].append(i); continue
    print("NG", i, f"{words_ok(u['display'], hyp):.2f}", digits(u["display"]), digits(hyp), u["display"], "=>", hyp, flush=True)
    # まず同じ読みで N 回。だめなら、数字の位ごとに「、」で区切った読み（七百、十四／八万、七千、四十六）でもう N 回
    alt = re.sub(r"([千百])(?=[一二三四五六七八九十])", lambda m: m.group(1) + "、", u["reading"])
    tries = [(9000 + i * 20 + k, u["reading"]) for k in range(N)] + ([(9500 + i * 20 + k, alt) for k in range(N)] if alt != u["reading"] else [])
    for seed, text in tries:
        tmp = REF / "parts" / f"{i:03d}_try.wav"
        sys.argv = ["infer.py", "--hf-checkpoint", man["checkpoint"], "--text", text, "--seed", str(seed), "--output-wav", str(tmp), "--ref-wavs", *v["refs"], "--caption", v["caption"]]
        try: infer.main()
        except SystemExit as e:
            if e.code not in (0, None): raise
        h2 = asr(tmp)
        if good(u, h2):
            tmp.replace(part); res["fixed"][i] = dict(seed=seed, hyp=h2, text=text); print("  FIXED", seed, "(位ごとに区切った読み)" if text != u["reading"] else "", h2, flush=True); break
        print("  try", seed, h2, flush=True)
    else:
        tmp.unlink(missing_ok=True); res["failed"][i] = dict(display=u["display"], reading=u["reading"], hyp=hyp)
(OUT / "voice" / "number_check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print("RESULT まとまり", len(res["ok"]) + len(res["fixed"]) + len(res["failed"]), "最初から合格", len(res["ok"]), "作り直して合格", len(res["fixed"]), "直らず", sorted(res["failed"]))
