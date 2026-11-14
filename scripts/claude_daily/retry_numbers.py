"""SpaceMolt 観測ニュース: 音声の数字が台本どおりかを文字起こしで確かめ、違うまとまりは seed を変えて作り直す。
使い方: voice_lab/Irodori-TTS フォルダで
  uv run --no-sync python <このファイル> <output/DATE> [試す回数=6]
前提: <output/DATE>/voice/units.json（表示文・読み）と voice/irodori_ref/（irodori_full.py の出力: parts・chunks.tsv・manifest.json）
判定: 表示文の数字の並び（桁区切りを除き、「10万3770」は 103770 として読む。版番号のような点つきの数は対象外）と、
      文字起こしの数字の並びが同じなら合格。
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


def numbers(s):
    s = re.sub(r"(\d),(?=\d{3})", r"\1", s)
    s = re.sub(r"\d+(?:\.\d+)+", " ", s)                      # 版番号・小数は対象外
    s = kanji_to_digits(s)
    out = []
    for m in re.finditer(r"(?:(\d+)億)?(?:(\d+)万)?(\d+)?", s):
        if not any(m.groups()): continue
        out.append(int(m.group(1) or 0) * 10 ** 8 + int(m.group(2) or 0) * 10 ** 4 + int(m.group(3) or 0))
    return out


proc = WhisperProcessor.from_pretrained("kotoba-tech/kotoba-whisper-v2.0")
model = WhisperForConditionalGeneration.from_pretrained("kotoba-tech/kotoba-whisper-v2.0", torch_dtype=torch.float16).to("cuda:0").eval()
def asr(p):
    d, sr = sf.read(str(p), dtype="float32")
    f = proc(torchaudio.functional.resample(torch.from_numpy(d), sr, 16000).numpy(), sampling_rate=16000, return_tensors="pt").input_features.to("cuda:0", torch.float16)
    with torch.no_grad(): return proc.batch_decode(model.generate(f, language="ja", task="transcribe", max_new_tokens=220), skip_special_tokens=True)[0]


v = man["voice"]["サナ"]; res = dict(ok=[], fixed={}, failed={})
for u in units:
    i = u["id"]; want = numbers(u["display"])
    if not want: continue
    part = REF / "parts" / f"{i:03d}.wav"; hyp = asr(part)
    if numbers(hyp) == want: res["ok"].append(i); continue
    print("NG", i, u["display"], "=>", hyp, flush=True)
    for seed in range(9000 + i * 20, 9000 + i * 20 + N):
        tmp = REF / "parts" / f"{i:03d}_try.wav"
        sys.argv = ["infer.py", "--hf-checkpoint", man["checkpoint"], "--text", u["reading"], "--seed", str(seed), "--output-wav", str(tmp), "--ref-wavs", *v["refs"], "--caption", v["caption"]]
        try: infer.main()
        except SystemExit as e:
            if e.code not in (0, None): raise
        h2 = asr(tmp)
        if numbers(h2) == want:
            tmp.replace(part); res["fixed"][i] = dict(seed=seed, hyp=h2); print("  FIXED", seed, h2, flush=True); break
        print("  try", seed, h2, flush=True)
    else:
        tmp.unlink(missing_ok=True); res["failed"][i] = dict(display=u["display"], reading=u["reading"], hyp=hyp)
(OUT / "voice" / "number_check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print("RESULT 数字のあるまとまり", len(res["ok"]) + len(res["fixed"]) + len(res["failed"]), "最初から合格", len(res["ok"]), "作り直して合格", len(res["fixed"]), "直らず", sorted(res["failed"]))
