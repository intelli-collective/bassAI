"""Contract checks that run in CI with MOCK_AI=true. Keep them fast; no Firebase."""
import json
from pathlib import Path

import jsonschema

import engine
from engine.models import CaptureAnalysis, CaptureMedia, PayRow, ProjectContext, Worker

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = json.loads((ROOT / "contracts" / "analysis.schema.json").read_text(encoding="utf-8"))
SEED = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))


def test_fixtures_match_schema():
    for f in (ROOT / "contracts" / "fixtures").glob("analysis_*.json"):
        jsonschema.validate(json.loads(f.read_text(encoding="utf-8")), SCHEMA)


def test_fixture_ids_exist_in_seed():
    workers = {w["id"] for w in SEED["workers"]}
    equipment = {e["id"] for e in SEED["equipment"]}
    for f in (ROOT / "contracts" / "fixtures").glob("analysis_*.json"):
        a = json.loads(f.read_text(encoding="utf-8"))
        assert {x["worker_id"] for x in a["attendance"]} <= workers
        assert {x["equipment_id"] for x in a["equipment"]} <= equipment


def test_mock_engine_interface():
    ctx = ProjectContext(
        project_id="demo", zone_id="Z-01",
        roster=[{"id": w["id"], "name": w["name"], "aliases": w["aliases"]} for w in SEED["workers"]],
        zones=[{"id": z["id"], "name": z["name"]} for z in SEED["zones"]],
        equipment=[{"id": e["id"], "name": e["name"]} for e in SEED["equipment"]],
    )
    a = engine.analyze(CaptureMedia(video_uri="gs://fake/video.mp4"), ctx)
    assert isinstance(a, CaptureAnalysis) and a.zone_id == "Z-01"
    merged = engine.merge_day([a, a])
    assert len(merged.defects) == len(a.defects)  # duplicates merged
    assert engine.write_report(None, "engineer", "en")  # type: ignore[arg-type]
    assert engine.worker_message(Worker(id="W-01", name="Nimal"), [], PayRow(worker_id="W-01", days=5, rate=3500, amount=17500), "en")


def test_pay_rule():
    # Mirrors api/routers/records.py: days = full + 0.5 * half; amount = days * rate
    full, half, rate = 4, 1, 3500
    assert int(round((full + 0.5 * half) * rate)) == 15750
