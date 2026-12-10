"""S4 (M4): reports and worker messages.

Reports and WhatsApp texts are built only from items a supervisor confirmed or edited.
Rejected and pending items never reach the owner or the workers.
"""
import urllib.parse
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel

import engine
from engine.reporter import owner_decisions, templates  # S4's own Reporter additions (not part of M1's C1 list)
from engine.models import CaptureAnalysis, DayRecords, PayRow, Worker
from api.common import audit
from api.common.auth import UidDep, require
from api.common.db import err, ok, project_ref

router = APIRouter(tags=["S4 outputs"])

# Item type (C3) -> CaptureAnalysis field (C2). Same mapping as process.py, reversed.
FIELD = {
    "work": "work_done", "defect": "defects", "previous_defect": "previous_defects",
    "attendance": "attendance", "material": "materials", "equipment": "equipment", "task": "tasks",
}
KEPT = ("confirmed", "edited")


def confirmed_analysis(cap_snap) -> CaptureAnalysis:
    """Rebuild one capture's analysis from its reviewed items. Supervisor edits win over AI values."""
    cap = cap_snap.to_dict() or {}
    out: dict[str, list] = {f: [] for f in FIELD.values()}
    for item_snap in cap_snap.reference.collection("items").stream():
        it = item_snap.to_dict() or {}
        field = FIELD.get(it.get("type", ""))
        if field is None or it.get("reviewState") not in KEPT:
            continue
        out[field].append({**(it.get("data") or {}), **(it.get("editedData") or {})})
    return CaptureAnalysis.model_validate({"zone_id": cap.get("zoneId", ""), **out, "unmatched_names": []})


def _week_days(week: str) -> list[str]:
    start = date.fromisoformat(week)
    return [(start + timedelta(i)).isoformat() for i in range(7)]


IDLE_DAYS = 3
ZONE_LOOKBACK_DAYS = 30


def zone_progress(p, zones: dict[str, str], until: str) -> list[dict]:
    """Latest confirmed work per zone (last 30 days up to `until`). No percentages: only confirmed states."""
    since = (date.fromisoformat(until) - timedelta(ZONE_LOOKBACK_DAYS)).isoformat()
    latest: dict[str, dict] = {}
    for c in p.collection("captures").where("status", "==", "confirmed").stream():
        cd = c.to_dict() or {}
        d, z = cd.get("date", ""), cd.get("zoneId")
        if not (since <= d <= until):
            continue
        for w in confirmed_analysis(c).work_done:
            if z not in latest or d >= latest[z]["lastDate"]:
                latest[z] = {"zoneId": z, "state": w.progress or "in_progress", "lastDate": d, "latest": w.description}
    return [latest.get(z, {"zoneId": z, "state": "no_record", "lastDate": None, "latest": None}) | {"name": n}
            for z, n in sorted(zones.items())]


def milestone_status(m: dict, today: str) -> str:
    """done | late | due_soon (7 days) | on_track. Milestones are optional on the project doc."""
    if m.get("doneAt"):
        return "done"
    if not m.get("due"):
        return "on_track"
    left = (date.fromisoformat(m["due"]) - date.fromisoformat(today)).days
    return "late" if left < 0 else "due_soon" if left <= 7 else "on_track"


def idle_equipment(p, today: str) -> list[dict]:
    out = []
    for e in p.collection("equipment").where("ownership", "==", "rented").stream():
        d = e.to_dict() or {}
        if not d.get("lastUsedDate"):
            continue
        idle = (date.fromisoformat(today) - date.fromisoformat(d["lastUsedDate"])).days
        if idle >= IDLE_DAYS:
            out.append({"name": d.get("name", e.id), "idle_days": idle, "cost_lkr": idle * int(d.get("dailyRate", 0))})
    return out


class ReportBody(BaseModel):
    date: str
    audience: str = "engineer"   # engineer | owner
    language: str = "en"         # en | si


@router.post("/projects/{pid}/reports")
def make_report(pid: str, body: ReportBody, uid: str = UidDep):
    require(pid, uid, "engineer")
    if body.audience not in ("engineer", "owner") or body.language not in ("en", "si"):
        return JSONResponse(status_code=400, content=err("bad_request", "audience must be engineer|owner, language en|si"))
    p = project_ref(pid)
    caps = p.collection("captures").where("date", "==", body.date).where("status", "==", "confirmed").stream()
    analyses = [confirmed_analysis(c) for c in caps]
    if not analyses:
        return JSONResponse(status_code=404, content=err("no_confirmed_captures", f"No confirmed captures on {body.date}"))
    merged = engine.merge_day(analyses)
    proj = p.get().to_dict() or {}
    workers = {w.id: (w.to_dict() or {}).get("name", w.id) for w in p.collection("workers").stream()}
    equip = {e.id: (e.to_dict() or {}).get("name", e.id) for e in p.collection("equipment").stream()}
    records = DayRecords(project_name=proj.get("name", pid), date=body.date, analysis=merged,
                         worker_names=workers, equipment_names=equip)
    # With MOCK_AI the team mock returns one fixed English sample; build from the real confirmed records instead,
    # in the chosen language (code-written). With real AI, Gemini words it and the number guard checks it.
    md = templates.render_report(records, body.audience, body.language) if engine.MOCK_AI \
        else engine.write_report(records, body.audience, body.language)

    # Snapshot for the owner's Insights charts (owners can't read capture items). Counts by code only.
    zones = {z.id: (z.to_dict() or {}).get("name", z.id) for z in p.collection("zones").stream()}
    att = {"full_day": 0, "half_day": 0, "absent": 0}
    for a in merged.attendance:
        att[a.status] += 1
    milestones = [m | {"status": milestone_status(m, body.date)} for m in proj.get("milestones", []) if isinstance(m, dict)]
    open_defects = sum(1 for d in p.collection("defects").where("status", "==", "open").stream())
    snapshot = {
        "zones": zone_progress(p, zones, body.date),
        "attendance": att | {"recorded": len(merged.attendance)},
        "workCompleted": sum(1 for w in merged.work_done if w.progress == "completed"),
        "materialsShort": [{"name": m.name, "status": m.status} for m in merged.materials if m.status in ("running_low", "out")],
        "idleEquipment": idle_equipment(p, body.date),
        "openDefects": open_defects,
    }
    decisions: list[str] = []
    if body.audience == "owner":
        decisions = owner_decisions({
            "date": body.date,
            "milestones_late": [{"name": m.get("name"), "due": m.get("due")} for m in milestones if m["status"] == "late"],
            "milestones_due_soon": [{"name": m.get("name"), "due": m.get("due")} for m in milestones if m["status"] == "due_soon"],
            "idle_equipment": snapshot["idleEquipment"], "materials_short": snapshot["materialsShort"],
            "open_defects": open_defects, "work_completed_today": snapshot["workCompleted"],
        }, body.language)

    ref = p.collection("reports").document()
    ref.set({"date": body.date, "audience": body.audience, "language": body.language, "markdown": md,
             "pdfPath": None, "captureCount": len(analyses), "createdBy": uid,
             "snapshot": snapshot, "decisions": decisions,
             "createdAt": datetime.now(timezone.utc)})
    # PDF: the dashboard prints the rendered report (browser print, Sinhala font in CSS). pdfPath stays null.
    return ok({"reportId": ref.id, "pdfPath": None})


@router.post("/projects/{pid}/reports/{rid}/approve")
def approve_report(pid: str, rid: str, uid: str = UidDep):
    """The engineer signs off a report (C6: "approve the diary"). Approving twice keeps the first sign-off."""
    require(pid, uid, "engineer")
    ref = project_ref(pid).collection("reports").document(rid)
    snap = ref.get()
    if not snap.exists:
        return JSONResponse(status_code=404, content=err("not_found", "This report doesn't exist."))
    report = snap.to_dict() or {}
    if report.get("approvedAt"):
        return ok({"reportId": rid, "approvedBy": report.get("approvedBy"), "approvedAt": report["approvedAt"].isoformat()})
    now = datetime.now(timezone.utc)
    ref.update({"approvedBy": uid, "approvedAt": now})
    audit.log(pid, uid, "report:approve", f"reports/{rid}", before=None,
              after={"date": report.get("date"), "audience": report.get("audience"), "approvedAt": now.isoformat()})
    return ok({"reportId": rid, "approvedBy": uid, "approvedAt": now.isoformat()})


def open_tasks_for(p, wid: str, week: str) -> list[str]:
    """Confirmed tasks for this worker from captures in the pay week (newest last, max 3)."""
    days = _week_days(week)
    tasks: list[str] = []
    for c in p.collection("captures").where("status", "==", "confirmed").stream():
        if (c.to_dict() or {}).get("date") not in days:
            continue
        tasks += [t.description for t in confirmed_analysis(c).tasks if wid in t.worker_ids]
    return list(dict.fromkeys(tasks))[-3:]  # drop duplicates, keep order


@router.get("/projects/{pid}/workers/{wid}/message")
def worker_message(pid: str, wid: str, week: str, lang: str = "si", uid: str = UidDep):
    """`lang` is optional (si | en); defaults to Sinhala so existing callers are unchanged."""
    require(pid, uid, "engineer", "supervisor")
    if lang not in ("si", "en"):
        return JSONResponse(status_code=400, content=err("bad_request", "lang must be si or en"))
    p = project_ref(pid)
    w = p.collection("workers").document(wid).get().to_dict()
    if not w:
        return JSONResponse(status_code=404, content=err("not_found", f"Worker {wid} not found"))
    sheet = (p.collection("paySheets").document(week).get().to_dict() or {}).get("rows", [])
    row = next((r for r in sheet if r["workerId"] == wid), None)
    pay = PayRow(worker_id=wid, days=row["days"], rate=row["rate"], amount=row["amount"]) if row else None
    tasks = open_tasks_for(p, wid, week)
    worker = Worker(id=wid, name=w["name"], phone=w.get("phone"))
    # MOCK_AI's fixture is one fixed sample message; use the code template with this worker's real pay instead.
    text = templates.render_worker_message(worker, tasks, pay, lang) if engine.MOCK_AI \
        else engine.worker_message(worker, tasks, pay, lang)
    phone = (w.get("phone") or "").lstrip("+")
    link = f"https://wa.me/{phone}?text={urllib.parse.quote(text)}"
    return ok({"text": text, "link": link})
