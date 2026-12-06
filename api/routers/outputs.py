"""S4 (M4): reports, alerts, worker messages."""
import urllib.parse
from datetime import date, datetime, timezone

from fastapi import APIRouter
from pydantic import BaseModel

import engine
from engine.models import Alert, CaptureAnalysis, DayRecords, PayRow, Worker
from api.common.auth import UidDep, require
from api.common.db import ok, project_ref

router = APIRouter(tags=["S4 outputs"])

IDLE_DAYS = 3


class ReportBody(BaseModel):
    date: str
    audience: str = "engineer"   # engineer | owner
    language: str = "en"         # en | si


@router.post("/projects/{pid}/reports")
def make_report(pid: str, body: ReportBody, uid: str = UidDep):
    require(pid, uid, "engineer")
    p = project_ref(pid)
    caps = p.collection("captures").where("date", "==", body.date).where("status", "==", "confirmed").stream()
    analyses = []
    for c in caps:
        # Use only confirmed or edited items.
        a = c.to_dict().get("aiOutput") or {}
        kept = {i.id: i.to_dict() for i in c.reference.collection("items").stream() if i.to_dict()["reviewState"] in ("confirmed", "edited")}
        _ = kept  # TODO(M4): rebuild `a` from kept items (editedData wins) instead of the raw aiOutput
        analyses.append(CaptureAnalysis.model_validate(a))
    merged = engine.merge_day(analyses)
    proj = p.get().to_dict() or {}
    workers = {w.id: w.to_dict()["name"] for w in p.collection("workers").stream()}
    equip = {e.id: e.to_dict()["name"] for e in p.collection("equipment").stream()}
    md = engine.write_report(DayRecords(project_name=proj.get("name", pid), date=body.date, analysis=merged, worker_names=workers, equipment_names=equip), body.audience, body.language)
    ref = p.collection("reports").document()
    ref.set({"date": body.date, "audience": body.audience, "language": body.language, "markdown": md, "pdfPath": None, "createdAt": datetime.now(timezone.utc)})
    # PDF: the dashboard prints the rendered markdown (browser print). Server-side PDF is a production item.
    return ok({"reportId": ref.id, "pdfPath": None})


class AlertsBody(BaseModel):
    date: str


@router.post("/projects/{pid}/alerts/run")
def run_alerts(pid: str, body: AlertsBody, uid: str = UidDep):
    require(pid, uid, "engineer")
    p = project_ref(pid)
    today = date.fromisoformat(body.date)
    out = []
    for e in p.collection("equipment").where("ownership", "==", "rented").stream():
        d = e.to_dict()
        if not d.get("lastUsedDate"):
            continue
        idle = (today - date.fromisoformat(d["lastUsedDate"])).days
        if idle >= IDLE_DAYS:
            cost = idle * int(d.get("dailyRate", 0))      # computed by code
            alert = Alert(kind="idle_equipment", ref_id=e.id, facts={"name": d["name"], "idle_days": idle, "cost_lkr": cost})
            msg = engine.alert_text(alert)
            p.collection("alerts").document(f"idle_{e.id}_{body.date}").set({"kind": "idle_equipment", "refId": e.id, "message": msg, "createdAt": datetime.now(timezone.utc), "dismissed": False})
            out.append({"equipmentId": e.id, "idleDays": idle, "costLkr": cost, "message": msg})
    return ok({"alerts": out})


@router.get("/projects/{pid}/workers/{wid}/message")
def worker_message(pid: str, wid: str, week: str, uid: str = UidDep):
    require(pid, uid, "engineer", "supervisor")
    p = project_ref(pid)
    w = p.collection("workers").document(wid).get().to_dict()
    sheet = (p.collection("paySheets").document(week).get().to_dict() or {}).get("rows", [])
    row = next((r for r in sheet if r["workerId"] == wid), None)
    pay = PayRow(worker_id=wid, days=row["days"], rate=row["rate"], amount=row["amount"]) if row else None
    tasks: list[str] = []  # TODO(M4): open tasks for this worker
    text = engine.worker_message(Worker(id=wid, name=w["name"], phone=w.get("phone")), tasks, pay, "si")
    phone = (w.get("phone") or "").lstrip("+")
    link = f"https://wa.me/{phone}?text={urllib.parse.quote(text)}"
    return ok({"text": text, "link": link})
