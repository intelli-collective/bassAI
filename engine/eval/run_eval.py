"""Evaluation script (M1). Compares engine output with hand-written answer keys.

Usage:
    MOCK_AI=false python -m engine.eval.run_eval

Layout:
    engine/eval/videos/<name>.mp4          (git-ignored)
    engine/eval/answer_keys/<name>.json    (C2 shape, written BEFORE running)
    engine/eval/results/                   (git-ignored)
"""
import json
from pathlib import Path

from engine import analyze
from engine.models import CaptureMedia, ProjectContext

HERE = Path(__file__).parent
SEED = json.loads((HERE.parent.parent / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))


def ctx_for(zone_id: str) -> ProjectContext:
    return ProjectContext(
        project_id=SEED["projectId"], zone_id=zone_id,
        roster=[{"id": w["id"], "name": w["name"], "aliases": w["aliases"]} for w in SEED["workers"]],
        zones=[{"id": z["id"], "name": z["name"]} for z in SEED["zones"]],
        equipment=[{"id": e["id"], "name": e["name"]} for e in SEED["equipment"]],
        open_defects=[{"id": d["id"], "description": d["description"]} for d in SEED["defects"] if d["zoneId"] == zone_id],
        vocabulary=SEED["vocabulary"],
    )


def mmss(t: str | None) -> int | None:
    if not t:
        return None
    m, s = t.split(":")
    return int(m) * 60 + int(s)


def score(pred: dict, key: dict) -> dict:
    key_def = [d["description"].lower() for d in key["defects"]]
    pred_def = [d["description"].lower() for d in pred["defects"]]
    # TODO(M1): replace substring matching with a stricter rule or manual labels.
    hit = sum(any(k[:20] in p or p[:20] in k for p in pred_def) for k in key_def)
    att_key = {a["worker_id"]: a["status"] for a in key["attendance"]}
    att_pred = {a["worker_id"]: a["status"] for a in pred["attendance"]}
    att_ok = sum(att_pred.get(w) == s for w, s in att_key.items())
    ts_pairs = [(mmss(p["timestamp"]), mmss(k["timestamp"])) for p, k in zip(pred["defects"], key["defects"])]
    ts_ok = sum(1 for a, b in ts_pairs if a is not None and b is not None and abs(a - b) <= 3)
    return {
        "defect_recall": hit / len(key_def) if key_def else None,
        "defects_predicted": len(pred_def),
        "attendance_correct": f"{att_ok}/{len(att_key)}",
        "timestamps_within_3s": f"{ts_ok}/{len(ts_pairs)}",
    }


def main() -> None:
    out = HERE / "results"
    out.mkdir(exist_ok=True)
    rows = []
    for key_file in sorted((HERE / "answer_keys").glob("*.json")):
        key = json.loads(key_file.read_text(encoding="utf-8"))
        video = HERE / "videos" / f"{key_file.stem}.mp4"
        if not video.exists():
            print(f"skip {key_file.stem}: no video")
            continue
        pred = analyze(CaptureMedia(video_uri=str(video)), ctx_for(key["zone_id"])).model_dump()
        (out / f"{key_file.stem}.json").write_text(json.dumps(pred, indent=2, ensure_ascii=False), encoding="utf-8")
        rows.append({"video": key_file.stem, **score(pred, key)})
        print(rows[-1])
    (out / "summary.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
