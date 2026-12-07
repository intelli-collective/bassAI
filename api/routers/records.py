"""S3 (M3): POST /captures/{pid}/{cid}/confirm, POST /projects/{pid}/paysheet"""
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter
from pydantic import BaseModel

from api.common import audit
from api.common.auth import UidDep, require
from api.common.db import ok, project_ref

router = APIRouter(tags=["S3 records"])


class ReviewedItem(BaseModel):
    itemId: str
    reviewState: str            # confirmed | edited | rejected
    editedData: dict | None = None


class ConfirmBody(BaseModel):
    items: list[ReviewedItem]


@router.post("/captures/{pid}/{cid}/confirm")
def confirm(pid: str, cid: str, body: ConfirmBody, uid: str = UidDep):
    require(pid, uid, "supervisor")
    p = project_ref(pid)
    cap_ref = p.collection("captures").document(cid)
    cap = cap_ref.get().to_dict()
    counts = {"attendance": 0, "defectsOpened": 0, "defectsFixed": 0}

    for r in body.items:
        item_ref = cap_ref.collection("items").document(r.itemId)
        item = item_ref.get().to_dict()
        item_ref.update({"reviewState": r.reviewState, "editedData": r.editedData})
        if r.reviewState == "rejected":
            continue
        d = r.editedData or item["data"]
        kind = item["type"]

        if kind == "attendance":
            doc_id = f"{cap['date']}_{d['worker_id']}"
            p.collection("attendance").document(doc_id).set({
                "workerId": d["worker_id"], "date": cap["date"], "status": d["status"],
                "captureId": cid, "confirmedBy": uid,
            })
            counts["attendance"] += 1
        elif kind == "defect":
            ref = p.collection("defects").document()
            ref.set({
                "zoneId": cap["zoneId"], "description": d["description"], "status": "open",
                "assignedWorkerId": d.get("assigned_worker_id"),
                "photos": [{"captureId": cid, "framePath": item.get("framePath"), "date": cap["date"]}],
                "openedAt": cap["date"], "fixedAt": None,
            })
            counts["defectsOpened"] += 1
        elif kind == "previous_defect" and d["status"] == "fixed":
            ref = p.collection("defects").document(d["defect_id"])
            before = ref.get().to_dict()
            photos = (before or {}).get("photos", []) + [{"captureId": cid, "framePath": item.get("framePath"), "date": cap["date"]}]
            ref.update({"status": "fixed", "fixedAt": cap["date"], "photos": photos})
            counts["defectsFixed"] += 1
        elif kind == "equipment" and d.get("used_today"):
            p.collection("equipment").document(d["equipment_id"]).update({"lastUsedDate": cap["date"]})

        audit.log(pid, uid, f"confirm:{kind}", f"captures/{cid}/items/{r.itemId}", item["data"], d)

    cap_ref.update({"status": "confirmed", "updatedAt": datetime.now(timezone.utc)})
    return ok(counts)


@router.post("/captures/{pid}/{cid}/admin-unlock")
def admin_unlock(pid: str, cid: str, body: ConfirmBody, uid: str = UidDep):
    """Engineer/admin override: confirm or reject items without supervisor role."""
    require(pid, uid, "engineer", "admin")
    p = project_ref(pid)
    cap_ref = p.collection("captures").document(cid)
    cap = cap_ref.get().to_dict()
    counts = {"attendance": 0, "defectsOpened": 0, "defectsFixed": 0}

    for r in body.items:
        item_ref = cap_ref.collection("items").document(r.itemId)
        item = item_ref.get().to_dict()
        before_state = item.get("reviewState")
        item_ref.update({"reviewState": r.reviewState, "editedData": r.editedData, "adminUnlockedBy": uid})
        if r.reviewState == "rejected":
            continue
        d = r.editedData or item["data"]
        kind = item["type"]

        if kind == "attendance":
            doc_id = f"{cap['date']}_{d['worker_id']}"
            p.collection("attendance").document(doc_id).set({
                "workerId": d["worker_id"], "date": cap["date"], "status": d["status"],
                "captureId": cid, "confirmedBy": uid,
            })
            counts["attendance"] += 1
        elif kind == "defect":
            ref = p.collection("defects").document()
            ref.set({
                "zoneId": cap["zoneId"], "description": d["description"], "status": "open",
                "assignedWorkerId": d.get("assigned_worker_id"),
                "photos": [{"captureId": cid, "framePath": item.get("framePath"), "date": cap["date"]}],
                "openedAt": cap["date"], "fixedAt": None,
            })
            counts["defectsOpened"] += 1
        elif kind == "previous_defect" and d["status"] == "fixed":
            ref = p.collection("defects").document(d["defect_id"])
            before = ref.get().to_dict()
            photos = (before or {}).get("photos", []) + [{"captureId": cid, "framePath": item.get("framePath"), "date": cap["date"]}]
            ref.update({"status": "fixed", "fixedAt": cap["date"], "photos": photos})
            counts["defectsFixed"] += 1
        elif kind == "equipment" and d.get("used_today"):
            p.collection("equipment").document(d["equipment_id"]).update({"lastUsedDate": cap["date"]})

        audit.log(pid, uid, f"admin_unlock:{kind}", f"captures/{cid}/items/{r.itemId}", {"reviewState": before_state, "data": item["data"]}, {"reviewState": r.reviewState, "data": d})

    cap_ref.update({"status": "confirmed", "updatedAt": datetime.now(timezone.utc), "adminUnlockedBy": uid})
    return ok(counts)


@router.post("/projects/{pid}/paysheet")
def paysheet(pid: str, week: str, uid: str = UidDep):
    """Pay by code: days = full + 0.5 * half; amount = days * dailyRate."""
    require(pid, uid, "engineer")
    p = project_ref(pid)
    start = date.fromisoformat(week)
    days = [(start + timedelta(i)).isoformat() for i in range(7)]
    workers = {w.id: w.to_dict() for w in p.collection("workers").stream()}
    tally: dict[str, dict] = {}
    for a in p.collection("attendance").where("date", "in", days).stream():
        a = a.to_dict()
        t = tally.setdefault(a["workerId"], {"full": 0, "half": 0})
        if a["status"] == "full_day":
            t["full"] += 1
        elif a["status"] == "half_day":
            t["half"] += 1
    rows = []
    for wid, t in sorted(tally.items()):
        rate = int(workers.get(wid, {}).get("dailyRate", 0))
        d = t["full"] + 0.5 * t["half"]
        rows.append({"workerId": wid, "fullDays": t["full"], "halfDays": t["half"], "days": d, "rate": rate, "amount": int(round(d * rate))})
    total = sum(r["amount"] for r in rows)
    p.collection("paySheets").document(week).set({"weekStart": week, "rows": rows, "total": total, "generatedAt": datetime.now(timezone.utc), "generatedBy": uid})
    audit.log(pid, uid, "paysheet:generate", f"paySheets/{week}", None, {"total": total})
    return ok({"weekId": week, "total": total})
