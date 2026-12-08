"""Unit tests for the 6-metric evaluation scorer in engine.eval.run_eval."""
import json
from engine.eval.run_eval import ctx_for, format_markdown, init_answer_key, score, summarize_rows


def test_eval_scorer_computes_all_six_metrics_with_out_of_order_items():
    ctx = ctx_for("Z-01")
    key = {
        "zone_id": "Z-01",
        "work_done": [
            {"description": "Second-floor slab concreting completed", "timestamp": "00:08", "source": "supervisor_said", "confidence": "high"},
        ],
        "defects": [
            {"description": "Crack in column near the stairs", "timestamp": "00:42", "source": "supervisor_said", "confidence": "high"},
            {"description": "Cement bags left uncovered in the rain", "timestamp": "01:15", "source": "ai_observed", "confidence": "medium"},
        ],
        "previous_defects": [
            {"defect_id": "D-001", "status": "fixed", "timestamp": "00:58"},
            {"defect_id": "D-002", "status": "not_visible", "timestamp": None},
        ],
        "attendance": [
            {"worker_id": "W-01", "status": "full_day", "confidence": "high"},
            {"worker_id": "W-02", "status": "half_day", "confidence": "high"},
        ],
        "materials": [],
        "equipment": [],
        "tasks": [],
        "unmatched_names": [],
    }
    pred = {
        "zone_id": "Z-01",
        "work_done": [
            {"description": "Slab concreting completed on second floor", "timestamp": "00:10", "source": "supervisor_said", "confidence": "high"},
        ],
        "defects": [
            {"description": "Uncovered cement bags sitting in rain", "timestamp": "01:14", "source": "ai_observed", "confidence": "medium"},
            {"description": "Crack in column near stairs", "timestamp": "00:44", "source": "supervisor_said", "confidence": "high"},
        ],
        "previous_defects": [
            {"defect_id": "D-001", "status": "fixed", "timestamp": "00:58"},
            {"defect_id": "D-002", "status": "not_visible", "timestamp": None},
        ],
        "attendance": [
            {"worker_id": "W-01", "status": "full_day", "confidence": "high"},
            {"worker_id": "W-02", "status": "half_day", "confidence": "high"},
        ],
        "materials": [],
        "equipment": [],
        "tasks": [],
        "unmatched_names": [],
    }

    res = score(pred, key, ctx)
    assert res["attendance_accuracy"] == 1.0
    assert res["spoken_defect_recall"] == 1.0
    assert res["timestamp_within_3s_rate"] == 1.0
    assert res["ai_hazard_precision"] == 1.0
    assert res["previous_defect_accuracy"] == 1.0
    assert res["invented_ids"] == 0

    summary = summarize_rows([{"video": "clip1", **res}])
    md = format_markdown([{"video": "clip1", **res}], summary)
    assert "PASS" in md
    assert "clip1" in md


def test_init_answer_key_creates_valid_c2_skeleton(tmp_path):
    created = init_answer_key("sample_clip", "Z-01", out_dir=tmp_path)
    data = json.loads(created.read_text(encoding="utf-8"))
    assert data["zone_id"] == "Z-01"
    assert [d["defect_id"] for d in data["previous_defects"]] == ["D-001", "D-002"]


def test_run_eval_mock_cli_generates_summary_files(tmp_path, monkeypatch):
    import engine.eval.run_eval as run_eval

    ans_dir = tmp_path / "answer_keys"
    ans_dir.mkdir()
    fixture = (run_eval.HERE.parent.parent / "contracts" / "fixtures" / "analysis_z01_sup1.json").read_text(encoding="utf-8")
    (ans_dir / "clip_01.json").write_text(fixture, encoding="utf-8")

    monkeypatch.setattr(run_eval, "HERE", tmp_path)
    run_eval.main(["--mock", "--video", "clip_01"])

    summary_json = json.loads((tmp_path / "results" / "summary.json").read_text(encoding="utf-8"))
    summary_md = (tmp_path / "results" / "summary.md").read_text(encoding="utf-8")
    assert summary_json["summary"]["clips_evaluated"] == 1
    assert summary_json["summary"]["invented_ids_total"] == 0
    assert "clip_01" in summary_md


def test_validate_answer_keys_flags_invalid_and_passes_valid(tmp_path):
    import engine.eval.run_eval as run_eval

    valid = init_answer_key("good_clip", "Z-01", out_dir=tmp_path)
    assert run_eval.validate_answer_keys(tmp_path) == []

    bad = json.loads(valid.read_text(encoding="utf-8"))
    bad["attendance"] = [{"worker_id": "W-999", "status": "full_day", "confidence": "high"}]
    (tmp_path / "bad_clip.json").write_text(json.dumps(bad), encoding="utf-8")
    errs = run_eval.validate_answer_keys(tmp_path)
    assert len(errs) == 1 and "bad_clip.json" in errs[0]
