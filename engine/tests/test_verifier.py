"""Unit tests for engine.verifier."""
from engine import config, verifier
from engine.models import (
    Attendance,
    CaptureAnalysis,
    Defect,
    EquipmentUse,
    Material,
    NamedRef,
    OpenDefect,
    PreviousDefect,
    ProjectContext,
    RosterEntry,
    Task,
    WorkItem,
)


def _ctx() -> ProjectContext:
    return ProjectContext(
        project_id="demo",
        zone_id="Z-01",
        roster=[
            RosterEntry(id="W-01", name="Nimal", aliases=["Nimal aiya"]),
            RosterEntry(id="W-02", name="Kamal", aliases=[]),
            RosterEntry(id="W-05", name="Chamara", aliases=[]),
        ],
        zones=[NamedRef(id="Z-01", name="Block A")],
        equipment=[NamedRef(id="E-01", name="Concrete mixer")],
        open_defects=[
            OpenDefect(id="D-001", description="Honeycombing on beam B2"),
            OpenDefect(id="D-002", description="Misaligned window frame"),
        ],
    )


def test_verifier_enforces_zero_invented_ids_and_backfills_open_defects():
    raw = CaptureAnalysis(
        zone_id="Z-WRONG",
        work_done=[WorkItem(description="Pouring concrete", timestamp="00:05", source="ai_observed", confidence="high")],
        defects=[
            Defect(
                description="Nimal left cement bags open near edge",
                assigned_worker_id="W-01",
                timestamp="01:65",
                source="ai_observed",
                confidence="high",
            ),
            Defect(
                description="Column crack",
                assigned_worker_id="W-999",
                timestamp="00:42",
                source="supervisor_said",
                confidence="high",
            ),
        ],
        previous_defects=[
            PreviousDefect(defect_id="NONE", status="not_visible", timestamp="00:10"),
            PreviousDefect(defect_id="D-001", status="fixed", timestamp="0:58"),
        ],
        attendance=[
            Attendance(worker_id="W-01", status="full_day", timestamp="01:10", confidence="high"),
            Attendance(worker_id="W-01", status="half_day", timestamp="01:30", confidence="high"),
            Attendance(worker_id="W-FAKE", status="full_day", timestamp="01:35", confidence="medium"),
        ],
        materials=[
            Material(name="Cement", status="running_low", timestamp="01:05", source="ai_observed", confidence="high"),
        ],
        equipment=[
            EquipmentUse(equipment_id="NONE", used_today=False, confidence="low"),
            EquipmentUse(equipment_id="E-01", used_today=False, confidence="low"),
            EquipmentUse(equipment_id="E-01", used_today=True, timestamp="00:15", confidence="high"),
        ],
        tasks=[
            Task(description="Fix crack", worker_ids=["W-01", "W-888", "NONE"], timestamp="00:50"),
        ],
        unmatched_names=["Nimaliya", "CompletelyUnknown"],
    )

    out = verifier.verify_analysis(raw, _ctx())

    assert out.zone_id == "Z-01"
    # ai_observed confidence capped at medium and worker names scrubbed
    assert out.work_done[0].confidence == "medium"
    assert out.work_done[0].timestamp == "00:05"
    assert out.materials[0].confidence == "medium"
    assert out.defects[0].confidence == "medium"
    assert out.defects[0].assigned_worker_id is None
    assert "Nimal" not in out.defects[0].description
    assert out.defects[0].timestamp == "02:05"
    # Invented assigned_worker_id cleared and moved to unmatched_names
    assert out.defects[1].assigned_worker_id is None
    # Deduplicated attendance and equipment
    assert [(a.worker_id, a.status) for a in out.attendance] == [("W-01", "half_day")]
    assert len(out.equipment) == 1 and out.equipment[0].used_today is True
    # Task worker IDs filtered
    assert out.tasks[0].worker_ids == ["W-01"]
    # Previous defects stripped NONE and backfilled D-002
    assert [(p.defect_id, p.status, p.timestamp) for p in out.previous_defects] == [
        ("D-001", "fixed", "00:58"),
        ("D-002", "not_visible", None),
    ]
    # RapidFuzz did-you-mean suggestion on Nimaliya
    assert any("Nimaliya" in u and "did you mean: Nimal (W-01)" in u for u in out.unmatched_names)
    assert any("W-999" in u for u in out.unmatched_names)
    assert any("W-FAKE" in u for u in out.unmatched_names)
    assert any("W-888" in u for u in out.unmatched_names)


def test_verifier_can_drop_low_confidence_ai_observed(monkeypatch):
    monkeypatch.setattr(config, "DROP_LOW_CONFIDENCE_AI_OBSERVED", True)
    raw = CaptureAnalysis(
        zone_id="Z-01",
        defects=[
            Defect(description="Minor shadow", timestamp="00:10", source="ai_observed", confidence="low"),
            Defect(description="Open slab edge", timestamp="00:20", source="ai_observed", confidence="medium"),
        ],
    )
    out = verifier.verify_analysis(raw, _ctx())
    assert [d.description for d in out.defects] == ["Open slab edge"]


def test_normalize_timestamp_variants():
    assert verifier.normalize_timestamp("0:5", required=True) == "00:05"
    assert verifier.normalize_timestamp("1:05:09", required=True) == "65:09"
    assert verifier.normalize_timestamp("01:65", required=True) == "02:05"
    assert verifier.normalize_timestamp("03:00", required=True, max_seconds=95) == "01:35"
    assert verifier.normalize_timestamp("bad", required=True) == "00:00"
    assert verifier.normalize_timestamp(None, required=False) is None


def test_verifier_dedupes_ai_observed_overlapping_supervisor_said():
    raw = CaptureAnalysis(
        zone_id="Z-01",
        defects=[
            Defect(
                description="Crack in column near the stairs",
                assigned_worker_id="W-01",
                timestamp="00:42",
                source="supervisor_said",
                confidence="high",
            ),
            Defect(
                description="Visible crack in column near stairs",
                timestamp="00:45",
                source="ai_observed",
                confidence="medium",
            ),
            Defect(
                description="Cement bags left uncovered in rain",
                timestamp="01:15",
                source="ai_observed",
                confidence="medium",
            ),
        ],
    )
    out = verifier.verify_analysis(raw, _ctx(), max_seconds=120)
    assert [d.description for d in out.defects] == [
        "Crack in column near the stairs",
        "Cement bags left uncovered in rain",
    ]
