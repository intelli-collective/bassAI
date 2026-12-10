"""Builds engine.ProjectContext from Firestore (shared, add-only)."""
from engine.models import ProjectContext

from .db import bucket, project_ref

# Each before photo is one more image the engine downloads and sends to Gemini.
MAX_BEFORE_PHOTOS = 5


def before_photo(defect: dict) -> str | None:
    """C3 `photos[0]` is the photo the defect was opened with; None if it has no frame."""
    photos = defect.get("photos") or []
    first = photos[0] if photos else None
    return first.get("framePath") if isinstance(first, dict) else None


def open_defect_refs(defects: list[dict], bucket_name: str) -> list[dict]:
    """Open defects for the engine's defect memory, with a before photo for the newest few."""
    newest_first = sorted(defects, key=lambda d: str(d.get("openedAt") or ""), reverse=True)
    refs = []
    for n, d in enumerate(newest_first):
        path = before_photo(d) if n < MAX_BEFORE_PHOTOS else None
        refs.append({"id": d["id"], "description": d["description"],
                     "photo_uri": f"gs://{bucket_name}/{path}" if path else None})
    return refs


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
        open_defects=open_defect_refs(open_defects, bucket().name) if open_defects else [],
        vocabulary=proj.get("vocabulary", []),
    )
