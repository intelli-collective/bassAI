"""Unit tests for engine.schema_builder."""
import json
from pathlib import Path

import jsonschema

from engine import schema_builder
from engine.models import NamedRef, OpenDefect, ProjectContext, RosterEntry

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_Z01 = json.loads((ROOT / "contracts" / "fixtures" / "analysis_z01_sup1.json").read_text(encoding="utf-8"))
SEED = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))


def test_schema_builder_validates_seed_fixture():
    ctx = ProjectContext(
        project_id=SEED["projectId"],
        zone_id="Z-01",
        roster=[RosterEntry(id=w["id"], name=w["name"], aliases=w["aliases"]) for w in SEED["workers"]],
        zones=[NamedRef(id=z["id"], name=z["name"]) for z in SEED["zones"]],
        equipment=[NamedRef(id=e["id"], name=e["name"]) for e in SEED["equipment"]],
        open_defects=[
            OpenDefect(id=d["id"], description=d["description"])
            for d in SEED["defects"]
            if d["zoneId"] == "Z-01"
        ],
        vocabulary=SEED["vocabulary"],
    )
    schema = schema_builder.build(ctx)
    jsonschema.validate(FIXTURE_Z01, schema)
    assert schema["properties"]["zone_id"] == {"type": "string", "enum": ["Z-01"]}
    assert schema["$defs"]["Defect"]["properties"]["assigned_worker_id"] == {
        "anyOf": [
            {"type": "string", "enum": ["W-01", "W-02", "W-03", "W-04", "W-05"]},
            {"type": "null"},
        ]
    }


def test_schema_builder_handles_empty_lists_without_empty_enums():
    ctx = ProjectContext(
        project_id="p1",
        zone_id="Z-99",
        roster=[],
        zones=[NamedRef(id="Z-99", name="Empty Zone")],
        equipment=[],
        open_defects=[],
    )
    schema = schema_builder.build(ctx)
    assert schema["$defs"]["Attendance"]["properties"]["worker_id"]["enum"] == ["NONE"]
    assert schema["$defs"]["EquipmentUse"]["properties"]["equipment_id"]["enum"] == ["NONE"]
    assert schema["$defs"]["PreviousDefect"]["properties"]["defect_id"]["enum"] == ["NONE"]
    assert schema["$defs"]["Defect"]["properties"]["assigned_worker_id"] == {
        "anyOf": [{"type": "string", "enum": ["NONE"]}, {"type": "null"}]
    }
