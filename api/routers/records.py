"""Human review and code-calculated pay for S3 records."""

import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from math import isfinite
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import BaseModel, ValidationError

from api.common import audit
from api.common.auth import UidDep, require
from api.common.db import db, err, ok, project_ref
from engine import models


class RecordsRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def with_error_envelope(request: Request):
            try:
                return await handle(request)
            except RequestValidationError as exc:
                return JSONResponse(err("invalid_request", exc.errors()[0]["msg"]), status_code=422)
            except HTTPException as exc:
                codes = {401: "unauthenticated", 403: "forbidden", 404: "not_found", 409: "conflict", 422: "invalid_request"}
                return JSONResponse(err(codes.get(exc.status_code, "request_failed"), exc.detail),
                                    status_code=exc.status_code, headers=exc.headers)

        return with_error_envelope


router = APIRouter(tags=["S3 records"], route_class=RecordsRoute)

ITEM_MODELS = {
    "work": models.WorkItem, "defect": models.Defect,
    "previous_defect": models.PreviousDefect, "attendance": models.Attendance,
    "material": models.Material, "equipment": models.EquipmentUse, "task": models.Task,
}
AI_METADATA = {"source", "timestamp", "confidence"}


class ReviewedItem(BaseModel):
    itemId: str
    reviewState: Literal["confirmed", "edited", "rejected"]
    editedData: dict | None = None


class ConfirmBody(BaseModel):
    items: list[ReviewedItem]


def _where(collection, field, op, value):
    return collection.where(filter=FieldFilter(field, op, value))


def _valid_id(value):
    return isinstance(value, str) and value not in ("", ".", "..") and "/" not in value


def _date(value):
    try:
        parsed = date.fromisoformat(value)
        if parsed.isoformat() == value:
            return parsed
    except (ValueError, TypeError):
        pass
    raise HTTPException(422, "Use a date in YYYY-MM-DD format")


def _accepted(item):
    if item["reviewState"] == "rejected":
        return None
    # Older reviews sometimes saved pending despite applying the records.
    return item["data"] | (item.get("editedData") or {})


def _review_data(item, review):
    patch = review.editedData
    if review.reviewState != "edited":
        if patch:
            raise HTTPException(422, f"{review.itemId}: editedData requires an edited decision")
        if review.reviewState == "rejected":
            return None
        data = item["data"]
        if item["type"] == "defect" and item["source"] == "ai_observed" and data.get("assigned_worker_id"):
            return {**data, "assigned_worker_id": None}
        return data

    model = ITEM_MODELS[item["type"]]
    base = _accepted(item) if item["reviewState"] == "edited" else item["data"]
    allowed = model.model_fields.keys() - AI_METADATA
    if not patch or any(key not in allowed and (key not in AI_METADATA or base.get(key) != value)
                        for key, value in patch.items()):
        raise HTTPException(422, f"{review.itemId}: edit a finding field")
    data = base | patch
    if item["type"] == "defect" and item["source"] == "ai_observed":
        data["assigned_worker_id"] = None
    try:
        return model.model_validate(data, strict=True).model_dump(exclude_unset=True)
    except ValidationError as exc:
        error = exc.errors()[0]
        field = ".".join(map(str, error["loc"]))
        raise HTTPException(422, f"{review.itemId}: {field} {error['msg']}") from exc


def _validate_refs(p, transaction, kind, data, source):
    worker_ids = []
    if kind == "attendance":
        worker_ids = [data["worker_id"]]
    if kind == "defect" and source != "ai_observed" and data.get("assigned_worker_id") is not None:
        worker_ids = [data["assigned_worker_id"]]
    if kind == "task":
        worker_ids = data.get("worker_ids", [])
    for worker_id in worker_ids:
        if not _valid_id(worker_id) or not p.collection("workers").document(worker_id).get(transaction=transaction).exists:
            raise HTTPException(422, f"Unknown worker: {worker_id}")
    if kind == "equipment" and (
        not _valid_id(data["equipment_id"])
        or not p.collection("equipment").document(data["equipment_id"]).get(transaction=transaction).exists
    ):
        raise HTTPException(422, "Unknown equipment")


def _validate_site_condition(p, transaction, description):
    for snap in p.collection("workers").stream(transaction=transaction):
        worker = snap.to_dict()
        names = [snap.id, worker.get("name"), *worker.get("aliases", [])]
        if any(name and re.search(rf"(?<!\w){re.escape(name)}(?!\w)", description, re.IGNORECASE) for name in names):
            raise HTTPException(422, "Describe the AI-observed condition without naming a worker")


def _other_reviews(p, transaction, capture_id, kind, *, day=None):
    captures = p.collection("captures")
    if day:
        captures = _where(captures, "date", "==", day)
    else:
        captures = _where(captures, "status", "==", "confirmed")
    for capture in captures.stream(transaction=transaction):
        if capture.id == capture_id:
            continue
        cap = capture.to_dict()
        if cap["status"] != "confirmed":
            continue
        for snap in _where(capture.reference.collection("items"), "type", "==", kind).stream(transaction=transaction):
            data = _accepted(snap.to_dict())
            if data is not None:
                yield capture.id, cap, snap.update_time, data


class RecordChanges:
    """Read original records once and stage all writes until transaction reads finish."""

    def __init__(self, transaction, p, cap_ref, cap, uid):
        self.transaction = transaction
        self.p = p
        self.capture_id = cap_ref.id
        self.cap = cap
        self.uid = uid
        self.records = {}
        self.defects = None
        self.equipment_observations = set()

    def read(self, collection, record_id):
        ref = self.p.collection(collection).document(record_id)
        if ref not in self.records:
            value = ref.get(transaction=self.transaction).to_dict()
            self.records[ref] = (value, value)
        return self.records[ref][1]

    def stage(self, collection, record_id, value):
        ref = self.p.collection(collection).document(record_id)
        self.records[ref] = (self.records[ref][0], value)

    def remove_attendance(self, worker):
        day = self.cap["date"]
        key = f"{day}_{worker}"
        current = self.read("attendance", key)
        if not current or current["captureId"] != self.capture_id:
            return
        other = max(
            ((cid, cap, reviewed_at, entry) for cid, cap, reviewed_at, entry in _other_reviews(
                self.p, self.transaction, self.capture_id, "attendance", day=day
            ) if entry["worker_id"] == worker),
            key=lambda row: (row[2], row[0]),
            default=None,
        )
        replacement = None
        if other:
            cid, cap, _, entry = other
            replacement = {"workerId": worker, "date": day, "status": entry["status"],
                           "captureId": cid, "confirmedBy": cap.get("supervisorUid")}
        self.stage("attendance", key, replacement)

    def add_attendance(self, entry):
        day = self.cap["date"]
        key = f"{day}_{entry['worker_id']}"
        self.read("attendance", key)
        self.stage("attendance", key, {
            "workerId": entry["worker_id"], "date": day, "status": entry["status"],
            "captureId": self.capture_id, "confirmedBy": self.uid,
        })

    def change_defect(self, old, new, photo, source, item_id):
        if self.defects is None:
            refs = self.p.collection("defects").stream(transaction=self.transaction)
            self.defects = {snap.id: snap.to_dict() for snap in refs}

        if old:
            history = _where(self.p.collection("auditLog"), "target", "==",
                             f"captures/{self.capture_id}/items/{item_id}")
            linked = max(
                (entry for snap in history.stream(transaction=self.transaction)
                 if ((entry := snap.to_dict()).get("after") or {}).get("defectId")),
                key=lambda entry: entry["at"], default=None,
            )
            if linked:
                key = linked["after"]["defectId"]
            else:
                matches = [
                    key for key, record in self.defects.items()
                    if record["zoneId"] == self.cap["zoneId"] and record["description"] == old["description"]
                    and (record.get("photos") or [None])[0] == photo
                ]
                if len(matches) != 1:
                    raise HTTPException(409, "The original defect could not be identified uniquely")
                key = matches[0]
            current = self.read("defects", key)
            if current is None:
                raise HTTPException(409, "The original defect is missing")
        else:
            number = max((int(key[2:]) for key in self.defects if key.startswith("D-") and key[2:].isdecimal()), default=0)
            key = f"D-{number + 1:03d}"
            current = self.read("defects", key)

        if new is None:
            if current["status"] == "fixed" or len(current.get("photos", [])) > 1:
                raise HTTPException(409, "Correct the follow-up review before rejecting this defect")
            self.stage("defects", key, None)
            return key

        value = current or {
            "zoneId": self.cap["zoneId"], "status": "open", "photos": [photo],
            "openedAt": self.cap["date"], "fixedAt": None,
        }
        updated = {**value, "description": new["description"],
                   "assignedWorkerId": None if source == "ai_observed" else new.get("assigned_worker_id")}
        self.stage("defects", key, updated)
        self.defects[key] = updated
        return key

    def previous_defect(self, key):
        if not _valid_id(key):
            raise HTTPException(422, "Unknown previous defect")
        current = self.read("defects", key)
        if not current or current["zoneId"] != self.cap["zoneId"]:
            raise HTTPException(422, "The previous defect must belong to this zone")
        return current

    def reopen_defect(self, key, photo):
        current = self.previous_defect(key)
        photos = current.get("photos", [])
        if photo not in photos:
            return
        dates = [cap["date"] for _, cap, _, entry in _other_reviews(
            self.p, self.transaction, self.capture_id, "previous_defect"
        ) if entry["defect_id"] == key and entry["status"] == "fixed" and cap["zoneId"] == current["zoneId"]]
        fixed_at = min(dates, default=None)
        self.stage("defects", key, {**current, "photos": [entry for entry in photos if entry != photo],
                                   "fixedAt": fixed_at, "status": "fixed" if fixed_at else "open"})

    def fix_defect(self, key, photo):
        current = self.previous_defect(key)
        photos = current.get("photos", [])
        self.stage("defects", key, {**current, "status": "fixed",
                                   "fixedAt": min(current.get("fixedAt") or self.cap["date"], self.cap["date"]),
                                   "photos": photos if photo in photos else [*photos, photo]})
        return current["status"] != "fixed"

    def remove_equipment_use(self, key):
        day = self.cap["date"]
        equipment = self.read("equipment", key)
        if not equipment or equipment.get("lastUsedDate") != day:
            return
        history = _where(self.p.collection("auditLog"), "target", "==", f"equipment/{key}")
        first = min(
            (snap.to_dict() for snap in history.stream(transaction=self.transaction)
             if snap.get("action") in ("review:record", "review:equipment_baseline")),
            key=lambda row: row["at"], default=None,
        )
        dates = [cap["date"] for _, cap, _, entry in _other_reviews(
            self.p, self.transaction, self.capture_id, "equipment"
        ) if entry["equipment_id"] == key and entry["used_today"]]
        if first and first["before"] and first["before"].get("lastUsedDate"):
            dates.append(first["before"]["lastUsedDate"])
        self.stage("equipment", key, {**equipment, "lastUsedDate": max(dates, default=None)})

    def add_equipment_use(self, key):
        equipment = self.read("equipment", key)
        self.equipment_observations.add(key)
        if self.cap["date"] > (equipment.get("lastUsedDate") or ""):
            self.stage("equipment", key, {**equipment, "lastUsedDate": self.cap["date"]})

    def write(self):
        for ref, (before, after) in self.records.items():
            if before == after:
                if ref.parent.id == "equipment" and ref.id in self.equipment_observations:
                    audit.log(self.p.id, self.uid, "review:equipment_baseline", f"equipment/{ref.id}",
                              before, after, writer=self.transaction)
                continue
            if after is None:
                self.transaction.delete(ref)
            else:
                self.transaction.set(ref, after)
            audit.log(self.p.id, self.uid, "review:record", f"{ref.parent.id}/{ref.id}",
                      before, after, writer=self.transaction)


def _record_target(kind, data):
    if kind == "attendance":
        return kind, data["worker_id"]
    if kind == "equipment" and data["used_today"]:
        return kind, data["equipment_id"]
    if kind == "previous_defect" and data["status"] == "fixed":
        return kind, data["defect_id"]
    return None


@firestore.transactional
def _submit(transaction, p, cid, body, uid, role, override):
    cap_ref = p.collection("captures").document(cid)
    cap = cap_ref.get(transaction=transaction).to_dict()
    if cap is None:
        raise HTTPException(404, "Capture not found")
    if role == "supervisor" and cap["supervisorUid"] != uid:
        raise HTTPException(403, "This capture belongs to another supervisor")
    was_confirmed = cap["status"] == "confirmed"
    if cap["status"] != "ready" and not (override and was_confirmed):
        raise HTTPException(409, "This capture is no longer ready for review")

    _date(cap["date"])
    items = {snap.id: snap for snap in cap_ref.collection("items").stream(transaction=transaction)}
    reviews = {r.itemId: r for r in body.items}
    if len(reviews) != len(body.items) or reviews.keys() - items.keys():
        raise HTTPException(422, "Submit each known item at most once")
    if not was_confirmed and reviews.keys() != items.keys():
        raise HTTPException(422, "Review every item before submitting")
    if was_confirmed and not reviews:
        raise HTTPException(422, "Submit at least one correction")

    reviewed = []
    targets = set()
    for key, snap in items.items():
        item = snap.to_dict()
        previous = _accepted(item) if was_confirmed else None
        review = reviews.get(key)
        data = _review_data(item, review) if review else previous
        if data is not None:
            target = _record_target(item["type"], data)
            if target in targets:
                raise HTTPException(422, f"Reconcile duplicate {item['type'].replace('_', ' ')} items for {target[1]}")
            if target:
                targets.add(target)
            if review:
                _validate_refs(p, transaction, item["type"], data, item["source"])
                if item["type"] == "defect" and item["source"] == "ai_observed" and review.editedData:
                    if "description" in review.editedData:
                        _validate_site_condition(p, transaction, data["description"])
        if review:
            reviewed.append((snap, item, review, previous, data))

    counts = {"attendance": 0, "defectsOpened": 0, "defectsFixed": 0}
    changes = RecordChanges(transaction, p, cap_ref, cap, uid)
    defect_links = {}
    # Remove old contributions before installing replacements. This also handles
    # corrections that swap the workers or equipment named in two rows.
    additions = []
    for snap, item, _, previous, data in reviewed:
        if previous == data:
            continue
        kind = item["type"]
        photo = {"captureId": cid, "framePath": item.get("framePath"), "date": cap["date"]}
        if kind == "defect":
            defect_links[snap.id] = changes.change_defect(previous, data, photo, item["source"], snap.id)
            counts["defectsOpened"] += previous is None
            continue
        if kind == "previous_defect" and data:
            changes.previous_defect(data["defect_id"])
        old_target = _record_target(kind, previous) if previous else None
        new_target = _record_target(kind, data) if data else None
        if old_target != new_target and old_target:
            _, key = old_target
            if kind == "attendance":
                changes.remove_attendance(key)
            elif kind == "previous_defect":
                changes.reopen_defect(key, photo)
            elif kind == "equipment":
                changes.remove_equipment_use(key)
        attendance_changed = kind == "attendance" and previous and data and previous["status"] != data["status"]
        if new_target and (old_target != new_target or attendance_changed):
            additions.append((kind, new_target[1], data, photo))

    for kind, key, data, photo in additions:
        if kind == "attendance":
            changes.add_attendance(data)
            counts["attendance"] += 1
        elif kind == "previous_defect":
            counts["defectsFixed"] += changes.fix_defect(key, photo)
        elif kind == "equipment":
            changes.add_equipment_use(key)

    changes.write()
    action = "admin_unlock" if override else "confirm"
    changed = False
    for snap, item, review, _, data in reviewed:
        edited = review.reviewState == "edited" or (data is not None and data != item["data"])
        update = {"reviewState": "edited" if edited else review.reviewState, "editedData": data if edited else None}
        before = {key: item.get(key) for key in update}
        if before != update:
            changed = True
            transaction.update(snap.reference, update)
            after = {"data": item["data"], **update}
            if snap.id in defect_links and data:
                after["defectId"] = defect_links[snap.id]
            audit.log(p.id, uid, f"{action}:{item['type']}", f"captures/{cid}/items/{snap.id}",
                      {"data": item["data"], **before}, after, writer=transaction)
    if not was_confirmed or changed:
        update = {"status": "confirmed", "updatedAt": datetime.now(timezone.utc)}
        transaction.update(cap_ref, update)
        audit.log(p.id, uid, action, f"captures/{cid}",
                  {"status": cap["status"], "updatedAt": cap.get("updatedAt")}, update, writer=transaction)
    return ok(counts)


def _review(pid, cid, body, uid, override=False):
    role = require(pid, uid, "engineer", "admin") if override else require(pid, uid, "supervisor")
    if not _valid_id(cid):
        raise HTTPException(404, "Capture not found")
    return _submit(db().transaction(), project_ref(pid), cid, body, uid, role, override)


@router.post("/captures/{pid}/{cid}/confirm")
def confirm(pid: str, cid: str, body: ConfirmBody, uid: str = UidDep):
    return _review(pid, cid, body, uid)


@router.post("/captures/{pid}/{cid}/admin-unlock")
def admin_unlock(pid: str, cid: str, body: ConfirmBody, uid: str = UidDep):
    return _review(pid, cid, body, uid, override=True)


@firestore.transactional
def _generate_pay(transaction, p, uid, week, days):
    workers = {w.id: w.to_dict() for w in p.collection("workers").stream(transaction=transaction)}
    tally = {}
    for snap in _where(p.collection("attendance"), "date", "in", days).stream(transaction=transaction):
        entry = snap.to_dict()
        if not entry.get("confirmedBy"):
            continue
        full_half = tally.setdefault(entry["workerId"], [0, 0])
        if entry["status"] == "full_day":
            full_half[0] += 1
        elif entry["status"] == "half_day":
            full_half[1] += 1

    rows = []
    total = Decimal(0)
    for worker_id, (full, half) in sorted(tally.items()):
        rate = workers.get(worker_id, {}).get("dailyRate")
        if type(rate) not in (int, float) or not isfinite(rate) or rate < 0:
            raise HTTPException(409, f"Worker {worker_id} has no valid daily rate")
        worked_days = full + half / 2
        amount = Decimal(str(rate)) * Decimal(2 * full + half) / 2
        total += amount
        rows.append({"workerId": worker_id, "fullDays": full, "halfDays": half,
                     "days": worked_days, "rate": rate, "amount": _money(amount)})
    ref = p.collection("paySheets").document(week)
    before = ref.get(transaction=transaction).to_dict()
    after = {"weekStart": week, "rows": rows, "total": _money(total),
             "generatedAt": datetime.now(timezone.utc), "generatedBy": uid}
    transaction.set(ref, after)
    audit.log(p.id, uid, "paysheet:generate", f"paySheets/{week}", before, after, writer=transaction)
    return ok({"weekId": week, "total": after["total"]})


def _money(amount):
    return int(amount) if amount == amount.to_integral_value() else float(amount)


@router.post("/projects/{pid}/paysheet")
def paysheet(pid: str, week: str, uid: str = UidDep):
    require(pid, uid, "engineer")
    start = _date(week)
    try:
        days = [(start + timedelta(days=offset)).isoformat() for offset in range(7)]
    except OverflowError as exc:
        raise HTTPException(422, "The pay week exceeds the date range") from exc
    return _generate_pay(db().transaction(), project_ref(pid), uid, week, days)
