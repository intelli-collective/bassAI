"""S4 (M4) checks: number guard, code fallbacks, confirmed-items-only reports. No Firebase, no Gemini."""
import json
from pathlib import Path

import pytest

from engine import reporter
from engine.models import Alert, CaptureAnalysis, DayRecords, EngineError, PayRow, Worker
from engine.reporter import templates
from engine.reporter.guard import allowed_numbers, guarded, numbers_in, unknown_numbers

ROOT = Path(__file__).resolve().parent.parent
FIX = json.loads((ROOT / "contracts" / "fixtures" / "analysis_z01_sup1.json").read_text(encoding="utf-8"))


def _records() -> DayRecords:
    return DayRecords(project_name="Demo Apartment Block", date="2026-12-08",
                      analysis=CaptureAnalysis.model_validate(FIX),
                      worker_names={"W-01": "Nimal", "W-02": "Kamal", "W-03": "Sunil"},
                      equipment_names={"E-01": "Concrete mixer", "E-02": "Scaffolding set"})


# ---------- guard ----------
def test_numbers_are_normalised():
    assert numbers_in("Rs. 17,500 for 5.0 days on 2026-12-08") == {"17500", "5", "2026", "12", "8"}
    assert numbers_in("1. Work\n2. Defects") == set()          # list markers are layout


def test_unknown_numbers_found():
    allowed = allowed_numbers({"days": 5, "rate": 3500, "amount": 17500})
    assert unknown_numbers("5 days x Rs. 3,500 = Rs. 17,500", allowed) == []
    assert unknown_numbers("5 days, total Rs. 18,000", allowed) == ["18000"]


def test_guard_retries_then_accepts():
    answers = iter(["Total Rs. 99,999", "Total Rs. 17,500"])
    out = guarded(lambda _p: next(answers), "p", allowed_numbers({"a": 17500}), lambda: "FALLBACK")
    assert out == "Total Rs. 17,500"


def test_guard_falls_back_after_two_bad_answers():
    out = guarded(lambda _p: "Rs. 1", "p", allowed_numbers({"a": 17500}), lambda: "FALLBACK")
    assert out == "FALLBACK"


def test_guard_falls_back_when_gemini_fails():
    def boom(_p):
        raise EngineError("quota", "out of quota")
    assert guarded(boom, "p", set(), lambda: "FALLBACK") == "FALLBACK"


# ---------- templates ----------
def test_worker_message_template_has_exact_numbers():
    pay = PayRow(worker_id="W-01", days=4.5, rate=3500, amount=15750)
    si = templates.render_worker_message(Worker(id="W-01", name="Nimal"), ["Repair the crack"], pay, "si")
    assert "4.5" in si and "3,500" in si and "15,750" in si and "Repair the crack" in si
    en = templates.render_worker_message(Worker(id="W-01", name="Nimal"), [], pay, "en")
    assert unknown_numbers(en, allowed_numbers(pay)) == []


def test_worker_message_says_one_day_not_one_days():
    one = PayRow(worker_id="W-01", days=1, rate=3500, amount=3500)
    text = templates.render_worker_message(Worker(id="W-01", name="Nimal"), [], one, "en")
    assert "worked 1 day at" in text
    half = PayRow(worker_id="W-01", days=0.5, rate=3500, amount=1750)
    assert "days at" in templates.render_worker_message(Worker(id="W-01", name="Nimal"), [], half, "en")


def test_report_template_engineer_and_owner():
    eng = templates.render_report(_records(), "engineer", "en")
    assert "Crack in column near the stairs" in eng and "AI noticed, confirmed" in eng
    assert "Nimal" in eng and "1 half day" in eng
    owner = templates.render_report(_records(), "owner", "en")
    assert "Nimal" not in owner                                # owner view never names workers
    assert "## Next tasks" not in owner
    assert "# දෛනික වාර්තාව" in templates.render_report(_records(), "engineer", "si")


def test_alert_template():
    a = Alert(kind="idle_equipment", ref_id="E-02", facts={"name": "Scaffolding set", "idle_days": 3, "cost_lkr": 9000})
    assert templates.render_alert(a, "en") == "Scaffolding set has not been used for 3 days. Idle rent so far: Rs. 9,000."


# ---------- reporter with a fake Gemini ----------
def test_write_report_rejects_invented_numbers(monkeypatch):
    monkeypatch.setattr(reporter.gemini, "generate_text", lambda *a, **k: "# Diary\n- 42 workers came")
    md = reporter.write_report(_records(), "engineer", "en")
    assert "42" not in md and md.startswith("# Site diary")    # fell back to the code report


def test_write_report_keeps_good_ai_text(monkeypatch):
    text = "# Site diary 2026-12-08\n## Attendance\n- 3 workers recorded: 2 full day, 1 half day."
    monkeypatch.setattr(reporter.gemini, "generate_text", lambda *a, **k: text)
    assert reporter.write_report(_records(), "engineer", "en") == text


# ---------- outputs.py: confirmed items only ----------
class _Snap:
    def __init__(self, data, items=()):
        self._data, self.reference = data, self
        self._items = items

    def to_dict(self):
        return self._data

    def collection(self, _name):
        return self

    def stream(self):
        return [_Snap(i) for i in self._items]


def test_confirmed_analysis_drops_rejected_and_applies_edits():
    outputs = pytest.importorskip("api.routers.outputs")
    att = FIX["attendance"]
    cap = _Snap({"zoneId": "Z-01"}, items=[
        {"type": "attendance", "data": att[0], "reviewState": "confirmed", "editedData": None},
        {"type": "attendance", "data": att[1], "reviewState": "rejected", "editedData": None},
        {"type": "attendance", "data": att[2], "reviewState": "edited", "editedData": {"status": "full_day"}},
        {"type": "defect", "data": FIX["defects"][1], "reviewState": "pending", "editedData": None},
    ])
    a = outputs.confirmed_analysis(cap)
    assert [(x.worker_id, x.status) for x in a.attendance] == [("W-01", "full_day"), ("W-03", "full_day")]
    assert a.defects == []                                     # pending AI item never reaches a report


# ---------- owner decisions ----------
def test_owner_decisions_template_uses_only_given_numbers():
    facts = {"milestones_late": [{"name": "Ground floor slab", "due": "2026-12-05"}],
             "idle_equipment": [{"name": "Scaffolding set", "idle_days": 4, "cost_lkr": 12000}],
             "materials_short": [{"name": "Cement", "status": "running_low"}], "open_defects": 2}
    out = templates.render_decisions(facts, "en")
    assert len(out) == 3 and "Ground floor slab" in out[0] and "12,000" in out[1] and "Cement" in out[2]
    assert all(unknown_numbers(x, allowed_numbers(facts)) == [] for x in out)
    assert templates.render_decisions({}, "en") == ["Nothing needs your decision today."]


def test_owner_decisions_rejects_invented_numbers(monkeypatch):
    monkeypatch.setattr(reporter.config, "MOCK_AI", False)
    monkeypatch.setattr(reporter.gemini, "generate_text", lambda *a, **k: "- Order 500 bags of cement")
    out = reporter.owner_decisions({"materials_short": [{"name": "Cement", "status": "out"}]}, "en")
    assert out == ["Approve an order for Cement so work does not stop."]


def test_milestone_status():
    outputs = pytest.importorskip("api.routers.outputs")
    assert outputs.milestone_status({"due": "2026-12-01"}, "2026-12-09") == "late"
    assert outputs.milestone_status({"due": "2026-12-12"}, "2026-12-09") == "due_soon"
    assert outputs.milestone_status({"due": "2027-01-30"}, "2026-12-09") == "on_track"
    assert outputs.milestone_status({"due": "2026-12-01", "doneAt": "2026-11-30"}, "2026-12-09") == "done"
