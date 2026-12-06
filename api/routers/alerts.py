"""S2 (M2): POST /projects/{pid}/alerts/run (idle-equipment rule; cost computed by code)."""
from datetime import date, datetime, timezone

from fastapi import APIRouter
from pydantic import BaseModel

import engine
from engine.models import Alert
from api.common.auth import UidDep, require
from api.common.db import ok, project_ref

router = APIRouter(tags=["S2 alerts"])

IDLE_DAYS = 3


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
