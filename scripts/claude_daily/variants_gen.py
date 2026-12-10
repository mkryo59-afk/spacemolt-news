"""直らないまとまりの読み方の候補を、いくつかの seed で作る（検査は variants_check.py。別の文字起こしで確かめるため）。
使い方: voice_lab/Irodori-TTS で  uv run --no-sync python <このファイル> <output/DATE> <候補.json> <出力フォルダ> [seed の数=4]
候補.json: {"32": ["読み方1", "読み方2"], ...}（番号は units.json の id）。出力: <出力フォルダ>/<id>_<候補の番号>_<seed>.wav
"""
import json, sys
from pathlib import Path
sys.path.insert(0, r"C:\Users\mkryo\voice_lab")
from irodori_ver import use_manifest  # 版は manifest で決める（2026-12-10）
CAPFLAG = use_manifest(Path(sys.argv[1]) / "voice/irodori_ref")
import infer
O, cand, out = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")), Path(sys.argv[3]); out.mkdir(parents=True, exist_ok=True)
n = int(sys.argv[4]) if len(sys.argv) > 4 else 4
man = json.loads((O / "voice/irodori_ref/manifest.json").read_text(encoding="utf-8")); v = man["voice"]["サナ"]
for i, texts in cand.items():
    for k, text in enumerate(texts):
        for s in range(7001, 7001 + n):
            w = out / f"{int(i):03d}_{k}_{s}.wav"
            if w.exists(): continue
            sys.argv = ["infer.py", "--hf-checkpoint", man["checkpoint"], "--text", text, "--seed", str(s), "--output-wav", str(w), "--ref-wavs", *v["refs"], CAPFLAG, v["caption"]]
            try: infer.main()
            except SystemExit as e:
                if e.code not in (0, None): raise
print("done")
