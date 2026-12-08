"""Builds the per-project C2 schema: worker, zone and equipment IDs become enums so the model cannot invent them."""
import copy
import json

from .config import SCHEMA_PATH, SENTINEL_NONE
from .models import ProjectContext


def _strip_meta(schema: dict) -> dict:
    s = copy.deepcopy(schema)
    for k in ("$schema", "$id", "version", "title", "description"):
        s.pop(k, None)
    return s


def _normalize_nullable_props(node: object) -> None:
    """Convert JSON-Schema `type: ["string", "null"]` to `anyOf` for Gemini compatibility."""
    if isinstance(node, dict):
        t = node.get("type")
        if isinstance(t, list) and "null" in t:
            non_null = [x for x in t if x != "null"]
            base = {k: v for k, v in node.items() if k not in ("type", "description")}
            base["type"] = non_null[0] if len(non_null) == 1 else non_null
            if "enum" in base and isinstance(base["enum"], list):
                base["enum"] = [x for x in base["enum"] if x is not None]
            desc = node.get("description")
            node.clear()
            node["anyOf"] = [base, {"type": "null"}]
            if desc is not None:
                node["description"] = desc
            return
        for v in node.values():
            _normalize_nullable_props(v)
    elif isinstance(node, list):
        for item in node:
            _normalize_nullable_props(item)


def build(ctx: ProjectContext) -> dict:
    """Return a per-project JSON Schema with enum-constrained project IDs."""
    base = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    s = _strip_meta(base)

    worker_ids = list(dict.fromkeys(w.id for w in ctx.roster)) or [SENTINEL_NONE]
    equip_ids = list(dict.fromkeys(e.id for e in ctx.equipment)) or [SENTINEL_NONE]
    defect_ids = list(dict.fromkeys(d.id for d in ctx.open_defects)) or [SENTINEL_NONE]

    d = s["$defs"]
    d["Attendance"]["properties"]["worker_id"] = {"type": "string", "enum": worker_ids}
    d["Task"]["properties"]["worker_ids"] = {
        "type": "array",
        "items": {"type": "string", "enum": worker_ids},
    }
    d["Defect"]["properties"]["assigned_worker_id"] = {
        "anyOf": [
            {"type": "string", "enum": worker_ids},
            {"type": "null"},
        ]
    }
    d["EquipmentUse"]["properties"]["equipment_id"] = {"type": "string", "enum": equip_ids}
    d["PreviousDefect"]["properties"]["defect_id"] = {"type": "string", "enum": defect_ids}
    s["properties"]["zone_id"] = {"type": "string", "enum": [ctx.zone_id]}

    _normalize_nullable_props(s)
    return s
