"""Unit tests for engine.merger."""
from engine import gemini, merger
from engine.models import (
    Attendance,
    CaptureAnalysis,
    Defect,
    EquipmentUse,
    PreviousDefect,
    Task,
    WorkItem,
)


def test_merge_day_empty_and_single():
    empty = merger.merge_day([], use_llm=False)
    assert empty.zone_id == "ALL"
    assert empty.defects == []

    single = CaptureAnalysis(
        zone_id="Z-01",
        work_done=[WorkItem(description="Plastering east wall", timestamp="00:10", source="supervisor_said", confidence="high")],
    )
    merged = merger.merge_day([single], use_llm=False)
    assert merged.zone_id == "ALL"
    assert len(merged.work_done) == 1


def test_merge_day_deterministic_rules_and_fuzzy_dedupe():
    a1 = CaptureAnalysis(
        zone_id="Z-01",
        work_done=[WorkItem(description="Brickwork on east wall started", progress="started", timestamp="00:20", source="supervisor_said", confidence="high")],
        defects=[Defect(description="Crack in column near the stairs", assigned_worker_id="W-01", timestamp="00:42", source="supervisor_said", confidence="high")],
        previous_defects=[PreviousDefect(defect_id="D-001", status="not_visible", timestamp=None)],
        attendance=[Attendance(worker_id="W-01", status="half_day", note="morning Z-01", timestamp="00:50", confidence="high")],
        equipment=[EquipmentUse(equipment_id="E-01", used_today=False, confidence="medium")],
        tasks=[Task(description="Repair column crack near stairs", worker_ids=["W-01"], timestamp="00:45")],
        unmatched_names=["Saman"],
    )
    a2 = CaptureAnalysis(
        zone_id="Z-02",
        work_done=[WorkItem(description="Brickwork on east wall started", progress="in_progress", timestamp="00:15", source="supervisor_said", confidence="medium")],
        defects=[Defect(description="Crack in column near stairs", timestamp="00:50", source="ai_observed", confidence="medium")],
        previous_defects=[PreviousDefect(defect_id="D-001", status="not_fixed", timestamp="00:33")],
        attendance=[Attendance(worker_id="W-01", status="full_day", note="afternoon Z-02", timestamp="01:10", confidence="high")],
        equipment=[EquipmentUse(equipment_id="E-01", used_today=True, timestamp="00:10", confidence="high")],
        tasks=[Task(description="Repair column crack near stairs", worker_ids=["W-02"], due="tomorrow", timestamp="00:40")],
        unmatched_names=["saman"],
    )

    merged = merger.merge_day([a1, a2], use_llm=False)
    assert merged.zone_id == "ALL"
    assert len(merged.work_done) == 1
    assert merged.work_done[0].progress == "in_progress"
    assert merged.work_done[0].timestamp == "00:15"
    assert len(merged.defects) == 1
    assert merged.defects[0].source == "supervisor_said"
    assert merged.defects[0].assigned_worker_id == "W-01"
    assert merged.previous_defects[0].status == "not_fixed"
    assert merged.attendance[0].status == "full_day"
    assert "morning Z-01" in (merged.attendance[0].note or "")
    assert "afternoon Z-02" in (merged.attendance[0].note or "")
    assert merged.equipment[0].used_today is True
    assert merged.tasks[0].worker_ids == ["W-01", "W-02"]
    assert merged.tasks[0].due == "tomorrow"
    assert merged.unmatched_names == ["Saman"]


def test_merge_day_uses_llm_for_semantic_duplicates_and_falls_back_on_error(monkeypatch):
    a1 = CaptureAnalysis(
        zone_id="Z-01",
        defects=[Defect(description="Vertical fissure on concrete pillar beside stairwell", timestamp="00:30", source="supervisor_said", confidence="high")],
    )
    a2 = CaptureAnalysis(
        zone_id="Z-02",
        defects=[Defect(description="Staircase column shows cracking damage", timestamp="00:40", source="supervisor_said", confidence="medium")],
    )

    monkeypatch.setattr(gemini, "generate_json", lambda *args, **kwargs: '{"duplicate_groups": [[0, 1]]}')
    merged = merger.merge_day([a1, a2], use_llm=True)
    assert len(merged.defects) == 1
    assert merged.defects[0].timestamp == "00:30"

    def _boom(*args, **kwargs):
        raise RuntimeError("network error")

    monkeypatch.setattr(gemini, "generate_json", _boom)
    fallback = merger.merge_day([a1, a2], use_llm=True)
    assert len(fallback.defects) == 2


def test_merge_day_preserves_distinct_floor_work_across_zones():
    a1 = CaptureAnalysis(
        zone_id="Z-01",
        work_done=[WorkItem(description="Second-floor plastering started", timestamp="00:10", source="supervisor_said", confidence="high")],
    )
    a2 = CaptureAnalysis(
        zone_id="Z-02",
        work_done=[WorkItem(description="Ground-floor plastering started", timestamp="00:15", source="supervisor_said", confidence="high")],
    )
    merged = merger.merge_day([a1, a2], use_llm=False)
    assert len(merged.work_done) == 2
