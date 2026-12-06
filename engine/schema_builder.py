"""Builds the per-project C2 schema: worker, zone and equipment IDs become enums so the model cannot invent them."""
import copy
import json

from .config import SCHEMA_PATH
from .models import ProjectContext


def _strip_meta(schema: dict) -> dict:
    s = copy.deepcopy(schema)
    for k in ("$schema", "$id", "version", "title", "description"):
        s.pop(k, None)
    return s


def build(ctx: ProjectContext) -> dict:
    base = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    s = _strip_meta(base)
    worker_ids = [w.id for w in ctx.roster]
    equip_ids = [e.id for e in ctx.equipment] or ["NONE"]
    defect_ids = [d.id for d in ctx.open_defects] or ["NONE"]
    d = s["$defs"]
    d["Attendance"]["properties"]["worker_id"] = {"type": "string", "enum": worker_ids}
    d["Task"]["properties"]["worker_ids"] = {"type": "array", "items": {"type": "string", "enum": worker_ids}}
    d["Defect"]["properties"]["assigned_worker_id"] = {"type": ["string", "null"], "enum": worker_ids + [None]}
    d["EquipmentUse"]["properties"]["equipment_id"] = {"type": "string", "enum": equip_ids}
    d["PreviousDefect"]["properties"]["defect_id"] = {"type": "string", "enum": defect_ids}
    s["properties"]["zone_id"] = {"type": "string", "enum": [ctx.zone_id]}
    return s
