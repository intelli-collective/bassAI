"""Evaluation script (M1). Compares engine output with hand-written answer keys.

Usage:
    MOCK_AI=false python -m engine.eval.run_eval
    MOCK_AI=false python -m engine.eval.run_eval --video z01_example_01 --no-adk

Layout:
    engine/eval/videos/<name>.mp4          (git-ignored)
    engine/eval/answer_keys/<name>.json    (C2 shape, written BEFORE running)
    engine/eval/results/                   (git-ignored)
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import jsonschema
from rapidfuzz import fuzz

from engine import config
from engine.models import CaptureMedia, ProjectContext

HERE = Path(__file__).parent
SEED = json.loads((HERE.parent.parent / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))

TARGETS = {
    "attendance_accuracy": 0.90,
    "spoken_defect_recall": 0.90,
    "timestamp_within_3s": 0.85,
    "ai_hazard_precision": 0.70,
    "previous_defect_accuracy": 0.80,
    "invented_ids": 0,
}


def ctx_for(zone_id: str) -> ProjectContext:
    return ProjectContext(
        project_id=SEED["projectId"],
        zone_id=zone_id,
        roster=[{"id": w["id"], "name": w["name"], "aliases": w["aliases"]} for w in SEED["workers"]],
        zones=[{"id": z["id"], "name": z["name"]} for z in SEED["zones"]],
        equipment=[{"id": e["id"], "name": e["name"]} for e in SEED["equipment"]],
        open_defects=[
            {"id": d["id"], "description": d["description"]}
            for d in SEED["defects"]
            if d["zoneId"] == zone_id
        ],
        vocabulary=SEED["vocabulary"],
    )


def mmss(t: str | None) -> int | None:
    if not t:
        return None
    parts = t.split(":")
    if len(parts) != 2:
        return None
    return int(parts[0]) * 60 + int(parts[1])


def _pair_by_description(
    key_items: list[dict],
    pred_items: list[dict],
    *,
    min_score: float = 55.0,
) -> list[tuple[dict, dict]]:
    """Greedily match key items to predicted items by highest description similarity."""
    candidates: list[tuple[float, int, int]] = []
    for ki, k in enumerate(key_items):
        k_desc = (k.get("description") or "").lower().strip()
        for pi, p in enumerate(pred_items):
            p_desc = (p.get("description") or "").lower().strip()
            score = float(fuzz.token_set_ratio(k_desc, p_desc))
            if score >= min_score:
                candidates.append((score, ki, pi))
    candidates.sort(reverse=True)

    used_k: set[int] = set()
    used_p: set[int] = set()
    pairs: list[tuple[dict, dict]] = []
    for _, ki, pi in candidates:
        if ki in used_k or pi in used_p:
            continue
        used_k.add(ki)
        used_p.add(pi)
        pairs.append((key_items[ki], pred_items[pi]))
    return pairs


def count_invented_ids(pred: dict, ctx: ProjectContext) -> int:
    """Count any worker, zone, equipment, or open-defect ID not in ProjectContext."""
    valid_workers = {w.id for w in ctx.roster}
    valid_equip = {e.id for e in ctx.equipment}
    valid_defects = {d.id for d in ctx.open_defects}
    valid_zones = {ctx.zone_id, *(z.id for z in ctx.zones)}

    invented = 0
    if pred.get("zone_id") not in valid_zones:
        invented += 1
    for att in pred.get("attendance", []):
        if att.get("worker_id") not in valid_workers:
            invented += 1
    for defect in pred.get("defects", []):
        aw = defect.get("assigned_worker_id")
        if aw is not None and aw not in valid_workers:
            invented += 1
    for task in pred.get("tasks", []):
        for wid in task.get("worker_ids", []):
            if wid not in valid_workers:
                invented += 1
    for eq in pred.get("equipment", []):
        if eq.get("equipment_id") not in valid_equip:
            invented += 1
    for pd in pred.get("previous_defects", []):
        if pd.get("defect_id") not in valid_defects:
            invented += 1
    return invented


def score(pred: dict, key: dict, ctx: ProjectContext | None = None) -> dict:
    """Score one prediction against its hand-written answer key across all 6 metrics."""
    ctx = ctx or ctx_for(key["zone_id"])

    # 1. Attendance accuracy (worker ID + status)
    att_key = {a["worker_id"]: a["status"] for a in key.get("attendance", [])}
    att_pred = {a["worker_id"]: a["status"] for a in pred.get("attendance", [])}
    att_ok = sum(1 for w, s in att_key.items() if att_pred.get(w) == s)
    att_acc = att_ok / len(att_key) if att_key else None

    # 2. Spoken defect recall (supervisor_said)
    spoken_key = [d for d in key.get("defects", []) if d.get("source", "supervisor_said") == "supervisor_said"]
    pred_defects = pred.get("defects", [])
    spoken_pairs = _pair_by_description(spoken_key, pred_defects)
    spoken_recall = len(spoken_pairs) / len(spoken_key) if spoken_key else None

    # 3. Timestamps within ±3s across matched work_done + defects
    work_pairs = _pair_by_description(key.get("work_done", []), pred.get("work_done", []))
    defect_pairs = _pair_by_description(key.get("defects", []), pred_defects)
    ts_checked = 0
    ts_ok = 0
    for k_item, p_item in [*work_pairs, *defect_pairs]:
        kt = mmss(k_item.get("timestamp"))
        pt = mmss(p_item.get("timestamp"))
        if kt is not None and pt is not None:
            ts_checked += 1
            if abs(pt - kt) <= 3:
                ts_ok += 1
    ts_rate = ts_ok / ts_checked if ts_checked else None

    # 4. AI-noticed hazards that are real (precision on ai_observed defects)
    ai_pred = [d for d in pred_defects if d.get("source") == "ai_observed"]
    ai_pairs = _pair_by_description(key.get("defects", []), ai_pred)
    ai_precision = len(ai_pairs) / len(ai_pred) if ai_pred else None

    # 5. Fixed / not-fixed previous defect decisions
    prev_key = {p["defect_id"]: p["status"] for p in key.get("previous_defects", [])}
    prev_pred = {p["defect_id"]: p["status"] for p in pred.get("previous_defects", [])}
    prev_ok = sum(1 for did, st in prev_key.items() if prev_pred.get(did) == st)
    prev_acc = prev_ok / len(prev_key) if prev_key else None

    # 6. Invented IDs (must be 0)
    invented = count_invented_ids(pred, ctx)

    return {
        "attendance_correct": f"{att_ok}/{len(att_key)}",
        "attendance_accuracy": round(att_acc, 4) if att_acc is not None else None,
        "spoken_defects_found": f"{len(spoken_pairs)}/{len(spoken_key)}",
        "spoken_defect_recall": round(spoken_recall, 4) if spoken_recall is not None else None,
        "timestamps_within_3s": f"{ts_ok}/{ts_checked}",
        "timestamp_within_3s_rate": round(ts_rate, 4) if ts_rate is not None else None,
        "ai_hazards_real": f"{len(ai_pairs)}/{len(ai_pred)}",
        "ai_hazard_precision": round(ai_precision, 4) if ai_precision is not None else None,
        "prev_defects_correct": f"{prev_ok}/{len(prev_key)}",
        "previous_defect_accuracy": round(prev_acc, 4) if prev_acc is not None else None,
        "invented_ids": invented,
    }


def summarize_rows(rows: list[dict]) -> dict:
    """Aggregate per-video rows into overall accuracy metrics and gate pass flags."""

    def _avg(field: str) -> float | None:
        vals = [r[field] for r in rows if r.get(field) is not None]
        return round(sum(vals) / len(vals), 4) if vals else None

    summary = {
        "clips_evaluated": len(rows),
        "attendance_accuracy": _avg("attendance_accuracy"),
        "spoken_defect_recall": _avg("spoken_defect_recall"),
        "timestamp_within_3s_rate": _avg("timestamp_within_3s_rate"),
        "ai_hazard_precision": _avg("ai_hazard_precision"),
        "previous_defect_accuracy": _avg("previous_defect_accuracy"),
        "invented_ids_total": sum(r.get("invented_ids", 0) for r in rows),
    }
    return summary


def format_markdown(rows: list[dict], summary: dict) -> str:
    def _pct(v: float | None) -> str:
        return f"{v * 100:.1f}%" if v is not None else "n/a"

    def _status(v: float | None, target: float) -> str:
        if v is None:
            return "n/a"
        return "PASS" if v >= target else "BELOW TARGET"

    lines = [
        "# M1 Evaluation Accuracy Summary",
        "",
        f"Clips evaluated: **{summary['clips_evaluated']}**",
        "",
        "| Measure | Measured | Target | Status |",
        "| --- | --- | --- | --- |",
        f"| Attendance names correct | {_pct(summary['attendance_accuracy'])} | >= 90.0% | {_status(summary['attendance_accuracy'], TARGETS['attendance_accuracy'])} |",
        f"| Spoken defects found (`supervisor_said`) | {_pct(summary['spoken_defect_recall'])} | >= 90.0% | {_status(summary['spoken_defect_recall'], TARGETS['spoken_defect_recall'])} |",
        f"| Timestamps within 3 seconds | {_pct(summary['timestamp_within_3s_rate'])} | >= 85.0% | {_status(summary['timestamp_within_3s_rate'], TARGETS['timestamp_within_3s'])} |",
        f"| AI-noticed hazards that are real | {_pct(summary['ai_hazard_precision'])} | >= 70.0% | {_status(summary['ai_hazard_precision'], TARGETS['ai_hazard_precision'])} |",
        f"| Fixed / not-fixed defect decisions | {_pct(summary['previous_defect_accuracy'])} | >= 80.0% | {_status(summary['previous_defect_accuracy'], TARGETS['previous_defect_accuracy'])} |",
        f"| Invented IDs | {summary['invented_ids_total']} | 0 | {'PASS' if summary['invented_ids_total'] == 0 else 'FAIL'} |",
        "",
        "## Per-clip results",
        "",
        "| Video | Attendance | Spoken Defects | Timestamps <=3s | AI Hazards | Prev Defects | Invented IDs |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        lines.append(
            f"| {r['video']} | {r['attendance_correct']} | {r['spoken_defects_found']} | "
            f"{r['timestamps_within_3s']} | {r['ai_hazards_real']} | {r['prev_defects_correct']} | {r['invented_ids']} |"
        )
    return "\n".join(lines) + "\n"


def init_answer_key(stem: str, zone_id: str, *, out_dir: Path | None = None) -> Path:
    """Scaffold a valid C2-shaped answer key JSON pre-populated with zone open defects."""
    ctx = ctx_for(zone_id)
    target_dir = out_dir or (HERE / "answer_keys")
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{stem}.json"
    if target.exists():
        raise FileExistsError(f"Answer key already exists: {target}")
    skeleton = {
        "zone_id": ctx.zone_id,
        "work_done": [],
        "defects": [],
        "previous_defects": [
            {"defect_id": d.id, "status": "not_visible", "timestamp": None}
            for d in ctx.open_defects
        ],
        "attendance": [],
        "materials": [],
        "equipment": [],
        "tasks": [],
        "unmatched_names": [],
    }
    target.write_text(json.dumps(skeleton, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return target


def validate_answer_keys(answer_dir: Path | None = None) -> list[str]:
    """Validate all answer key JSON files against C2 schema and seed IDs."""
    schema = json.loads(config.SCHEMA_PATH.read_text(encoding="utf-8"))
    target_dir = answer_dir or (HERE / "answer_keys")
    errors_found: list[str] = []
    for key_file in sorted(target_dir.glob("*.json")):
        try:
            data = json.loads(key_file.read_text(encoding="utf-8"))
            jsonschema.validate(data, schema)
            ctx = ctx_for(data["zone_id"])
            invented = count_invented_ids(data, ctx)
            if invented:
                errors_found.append(f"{key_file.name}: contains {invented} ID(s) not in demo-project.json")
        except Exception as exc:
            errors_found.append(f"{key_file.name}: {exc}")
    return errors_found


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Run M1 AI engine evaluation against answer keys.")
    parser.add_argument("--video", help="Evaluate only the specified clip stem (without .mp4).")
    parser.add_argument("--model", help="Override GEMINI_MODEL for this evaluation run.")
    parser.add_argument("--no-adk", action="store_true", help="Bypass ADK wrapper and run pipeline directly.")
    parser.add_argument("--mock", action="store_true", help="Force mock analyze() for offline dry run.")
    parser.add_argument("--init-key", metavar="STEM", help="Create a blank C2 answer key template for STEM.")
    parser.add_argument("--zone", default="Z-01", help="Zone ID used with --init-key (default: Z-01).")
    parser.add_argument("--validate-keys", action="store_true", help="Validate all answer keys against C2 schema and seed.")
    args = parser.parse_args(argv)

    if args.init_key:
        created = init_answer_key(args.init_key, args.zone)
        print(f"Created answer key template: {created}")
        return

    if args.validate_keys:
        errs = validate_answer_keys()
        if errs:
            for e in errs:
                print(f"INVALID: {e}")
            raise SystemExit(1)
        print("All answer keys are valid.")
        return

    if args.model:
        config.GEMINI_MODEL = args.model
    if args.no_adk:
        config.USE_ADK = False

    if args.mock:
        from engine.mock import analyze as run_analyze
    else:
        from engine import analyze as run_analyze

    out = HERE / "results"
    out.mkdir(exist_ok=True)
    rows: list[dict] = []

    for key_file in sorted((HERE / "answer_keys").glob("*.json")):
        if args.video and key_file.stem != args.video:
            continue
        key = json.loads(key_file.read_text(encoding="utf-8"))
        video = HERE / "videos" / f"{key_file.stem}.mp4"
        if not video.exists() and not args.mock:
            print(f"skip {key_file.stem}: no video at {video}")
            continue
        ctx = ctx_for(key["zone_id"])
        pred = run_analyze(CaptureMedia(video_uri=str(video)), ctx).model_dump()
        (out / f"{key_file.stem}.json").write_text(
            json.dumps(pred, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        row = {"video": key_file.stem, **score(pred, key, ctx)}
        rows.append(row)
        print(row)

    summary = summarize_rows(rows)
    (out / "summary.json").write_text(
        json.dumps({"summary": summary, "clips": rows}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    (out / "summary.md").write_text(format_markdown(rows, summary), encoding="utf-8")
    print("SUMMARY:", summary)


if __name__ == "__main__":
    main()
