"""Builds engine.ProjectContext from Firestore (shared, add-only)."""
from engine.models import ProjectContext

from .db import project_ref


def project_context(pid: str, zone_id: str) -> ProjectContext:
    p = project_ref(pid)
    workers = [d.to_dict() | {"id": d.id} for d in p.collection("workers").stream()]
    zones = [d.to_dict() | {"id": d.id} for d in p.collection("zones").stream()]
    equipment = [d.to_dict() | {"id": d.id} for d in p.collection("equipment").stream()]
    open_defects = [
        d.to_dict() | {"id": d.id}
        for d in p.collection("defects").where("zoneId", "==", zone_id).where("status", "==", "open").stream()
    ]
    proj = p.get().to_dict() or {}
    return ProjectContext(
        project_id=pid, zone_id=zone_id,
        roster=[{"id": w["id"], "name": w["name"], "aliases": w.get("aliases", [])} for w in workers if w.get("active", True)],
        zones=[{"id": z["id"], "name": z["name"]} for z in zones],
        equipment=[{"id": e["id"], "name": e["name"]} for e in equipment],
        open_defects=[{"id": d["id"], "description": d["description"]} for d in open_defects],
        vocabulary=proj.get("vocabulary", []),
    )
