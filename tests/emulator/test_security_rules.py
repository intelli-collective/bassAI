"""C6 roles enforced by firestore.rules and storage.rules, checked as each signed-in user.

Test data is written with the Admin SDK (which bypasses rules); every check goes
through the rules over REST, the way the browser does. Denied reads and writes
return 403; allowed reads of existing documents return 200.
"""
import uuid
from datetime import datetime, timezone
from urllib.parse import quote

import pytest

from conftest import PID

ADMIN, ENGINEER, OWNER = "admin@demo.test", "engineer@demo.test", "owner@demo.test"
SUP1, SUP2, OUTSIDER = "supervisor1@demo.test", "supervisor2@demo.test", "outsider@demo.test"
WEEK, DAY = "2026-11-30", "2026-11-30"
RUN = uuid.uuid4().hex[:8]
CAP = f"rules-cap-{RUN}"          # supervisor1's analyzed capture
CAP_UPLOAD = f"rules-up-{RUN}"    # supervisor1's capture still waiting for its video


@pytest.fixture(scope="module")
def world(emulators):
    """Records each test reads or tries to change, owned by supervisor1."""
    from firebase_admin import auth
    from api.common.db import bucket, project_ref
    from conftest import PASSWORD

    try:
        auth.get_user_by_email(OUTSIDER)
    except auth.UserNotFoundError:
        auth.create_user(email=OUTSIDER, password=PASSWORD)   # signed in, not a project member

    sup1_uid = emulators.sign_in(SUP1)[0]
    p = project_ref(PID)
    now = datetime.now(timezone.utc)
    base = {"zoneId": "Z-01", "supervisorUid": sup1_uid, "date": DAY, "error": None, "createdAt": now, "updatedAt": now}
    p.collection("captures").document(CAP).set(
        {**base, "status": "ready", "videoPath": f"projects/{PID}/captures/{CAP}/video.mp4"})
    p.collection("captures").document(CAP).collection("items").document("defect-00").set(
        {"type": "defect", "data": {}, "source": "supervisor_said", "confidence": "high", "timestamp": "00:05",
         "framePath": f"projects/{PID}/captures/{CAP}/frames/defect-00.jpg", "reviewState": "pending", "editedData": None})
    p.collection("captures").document(CAP_UPLOAD).set({**base, "status": "uploaded", "videoPath": ""})
    p.collection("paySheets").document(WEEK).set({"weekStart": WEEK, "rows": [{"workerId": "W-01", "amount": 3500}], "total": 3500})
    p.collection("attendance").document(f"{DAY}_W-01").set({"workerId": "W-01", "date": DAY, "status": "full_day"})
    p.collection("reports").document(f"r-{RUN}").set({"date": DAY, "audience": "owner", "markdown": "ok"})
    p.collection("alerts").document(f"a-{RUN}").set({"kind": "idle_equipment", "dismissed": False})
    p.collection("auditLog").document(f"l-{RUN}").set({"action": "test", "at": now})

    media = bucket()
    for name, kind in (("video.mp4", "video/mp4"), ("frames/defect-00.jpg", "image/jpeg")):
        media.blob(f"projects/{PID}/captures/{CAP}/{name}").upload_from_string(b"\xff\xd8test", content_type=kind)
    return emulators


def _get(em, who, path):
    return em.http.get(em.doc_url(f"projects/{PID}/{path}" if path else f"projects/{PID}"), headers=em.bearer(who)).status_code


# ---------- Firestore reads: who may see what (C6) ----------
READS = [
    # Pay and attendance: engineer only. "A supervisor cannot see another worker's pay."
    (f"paySheets/{WEEK}", {ENGINEER, ADMIN}),
    (f"attendance/{DAY}_W-01", {ENGINEER, ADMIN}),
    # Worker roster carries rates and phone numbers: not for owners.
    ("workers/W-01", {ENGINEER, SUP1, SUP2, ADMIN}),
    # Capture evidence: its own supervisor and engineers only; never owners or other supervisors.
    (f"captures/{CAP}", {SUP1, ENGINEER, ADMIN}),
    (f"captures/{CAP}/items/defect-00", {SUP1, ENGINEER, ADMIN}),
    # Outputs for engineers and owners.
    (f"reports/r-{RUN}", {ENGINEER, OWNER, ADMIN}),
    (f"alerts/a-{RUN}", {ENGINEER, OWNER, ADMIN}),
    (f"auditLog/l-{RUN}", {ENGINEER, ADMIN}),
    # Project setup: every member, nobody else.
    ("", {ENGINEER, OWNER, SUP1, SUP2, ADMIN}),
    ("zones/Z-01", {ENGINEER, OWNER, SUP1, SUP2, ADMIN}),
]
EVERYONE = [ADMIN, ENGINEER, OWNER, SUP1, SUP2, OUTSIDER]


@pytest.mark.parametrize("path, allowed", READS, ids=[p or "project" for p, _ in READS])
def test_firestore_reads(world, path, allowed):
    results = {who: _get(world, who, path) for who in EVERYONE}
    expected = {who: 200 if who in allowed else 403 for who in EVERYONE}
    assert results == expected


# ---------- Firestore writes: official records only through the API ----------
@pytest.mark.parametrize("path", [f"paySheets/{RUN}", f"attendance/{RUN}", f"defects/{RUN}", f"auditLog/{RUN}"])
@pytest.mark.parametrize("who", [SUP1, ENGINEER, OWNER])
def test_official_records_cannot_be_written_from_the_app(world, who, path):
    collection, doc_id = path.split("/")
    r = world.http.post(world.doc_url(f"projects/{PID}/{collection}?documentId={doc_id}"), headers=world.bearer(who),
                        json={"fields": {"note": {"stringValue": "forged"}}})
    assert r.status_code == 403


def test_supervisor_cannot_change_status_or_rates(world):
    em = world
    # Status belongs to the API (/process, /confirm).
    r = em.http.patch(em.doc_url(f"projects/{PID}/captures/{CAP_UPLOAD}?updateMask.fieldPaths=status"),
                      headers=em.bearer(SUP1), json={"fields": {"status": {"stringValue": "confirmed"}}})
    assert r.status_code == 403
    # Rates are project setup: admin only.
    r = em.http.patch(em.doc_url(f"projects/{PID}/workers/W-01?updateMask.fieldPaths=dailyRate"),
                      headers=em.bearer(SUP1), json={"fields": {"dailyRate": {"integerValue": "99999"}}})
    assert r.status_code == 403


def _capture_fields(uid, zone="Z-01", status="uploaded"):
    now = "2026-11-30T03:00:00Z"
    return {"fields": {
        "zoneId": {"stringValue": zone}, "supervisorUid": {"stringValue": uid}, "date": {"stringValue": DAY},
        "videoPath": {"stringValue": ""}, "status": {"stringValue": status}, "error": {"nullValue": "NULL_VALUE"},
        "createdAt": {"timestampValue": now}, "updatedAt": {"timestampValue": now}}}


@pytest.mark.parametrize("case", ["valid", "for another supervisor", "unknown zone", "already ready", "by the owner"])
def test_capture_create_rules(world, case):
    em = world
    sup1 = em.sign_in(SUP1)[0]
    who, body = {
        "valid": (SUP1, _capture_fields(sup1)),
        "for another supervisor": (SUP1, _capture_fields(em.sign_in(SUP2)[0])),
        "unknown zone": (SUP1, _capture_fields(sup1, zone="Z-99")),
        "already ready": (SUP1, _capture_fields(sup1, status="ready")),
        "by the owner": (OWNER, _capture_fields(em.sign_in(OWNER)[0])),
    }[case]
    r = em.http.post(em.doc_url(f"projects/{PID}/captures?documentId=c{uuid.uuid4().hex[:18]}"), headers=em.bearer(who), json=body)
    assert r.status_code == (200 if case == "valid" else 403), r.text


# ---------- Storage: evidence and uploads ----------
def _download(em, who, name):
    path = quote(f"projects/{PID}/captures/{CAP}/{name}", safe="")
    return em.http.get(f"{em.storage}/{path}?alt=media",
                       headers={"Authorization": f"Firebase {em.sign_in(who)[1]}"}).status_code


@pytest.mark.parametrize("name", ["video.mp4", "frames/defect-00.jpg"])
def test_capture_media_reads(world, name):
    results = {who: _download(world, who, name) for who in EVERYONE}
    allowed = {SUP1, ENGINEER, ADMIN}
    assert results == {who: 200 if who in allowed else 403 for who in EVERYONE}


def _upload(em, who, cid, name="video.mp4", kind="video/mp4"):
    path = quote(f"projects/{PID}/captures/{cid}/{name}", safe="")
    return em.http.post(f"{em.storage}?name={path}", content=b"\x00\x00\x00\x18ftypmp42",
                        headers={"Authorization": f"Firebase {em.sign_in(who)[1]}", "Content-Type": kind}).status_code


def test_video_upload_rules(world):
    em = world
    assert _upload(em, SUP1, CAP_UPLOAD) == 200                       # own capture, waiting for its video
    assert _upload(em, SUP2, CAP_UPLOAD) == 403                       # someone else's capture
    assert _upload(em, SUP1, CAP) == 403                              # already analyzed: the evidence is fixed
    assert _upload(em, SUP1, CAP_UPLOAD, kind="text/html") == 403     # only video under video.mp4
    assert _upload(em, SUP1, CAP_UPLOAD, name="frames/x.jpg", kind="image/jpeg") == 403   # frames are cut by the API
