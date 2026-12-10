"""I3 on the emulators: supervisor capture -> analysis -> review -> pay -> report -> WhatsApp.

Each step uses the same path as the app: Firestore and Storage through the security
rules with the user's ID token, the API with a Bearer token. MOCK_AI=true, so the
analysis is contracts/fixtures/analysis_z01_sup1.json.
"""
import json
import shutil
import subprocess
import uuid
from pathlib import Path
from urllib.parse import quote

import pytest

from conftest import PID, ROOT

DATE = "2026-12-07"   # a Monday: the pay week starts here
FIXTURE = json.loads((ROOT / "contracts" / "fixtures" / "analysis_z01_sup1.json").read_text(encoding="utf-8"))
SEED = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))
SUPERVISOR, ENGINEER = "supervisor1@demo.test", "engineer@demo.test"


def _clip(tmp_path: Path) -> bytes:
    """A 75 s H.264/AAC MP4, long enough for every fixture timestamp."""
    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg is needed to make the test clip and cut evidence frames")
    out = tmp_path / "walk.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=15",
                    "-f", "lavfi", "-i", "sine=frequency=440", "-t", "75", "-pix_fmt", "yuv420p",
                    "-c:v", "libx264", "-c:a", "aac", "-shortest", str(out)], check=True)
    return out.read_bytes()


def _fields(doc: dict) -> dict:
    """Firestore REST document -> plain values (strings, numbers, null)."""
    def value(v):
        for key in ("stringValue", "integerValue", "doubleValue", "booleanValue", "timestampValue"):
            if key in v:
                return v[key]
        return None
    return {k: value(v) for k, v in doc.get("fields", {}).items()}


def test_capture_to_outputs(emulators, client, tmp_path, monkeypatch):
    em = emulators
    sup_uid, sup_token = em.sign_in(SUPERVISOR)

    # 1. Supervisor creates the capture (client-side ID, like addDoc) — rules allow it.
    cid = uuid.uuid4().hex[:20]
    now = f"{DATE}T03:00:00Z"
    r = em.http.post(em.doc_url(f"projects/{PID}/captures?documentId={cid}"), headers=em.bearer(SUPERVISOR), json={"fields": {
        "zoneId": {"stringValue": "Z-01"}, "supervisorUid": {"stringValue": sup_uid},
        "date": {"stringValue": DATE}, "videoPath": {"stringValue": ""},
        "status": {"stringValue": "uploaded"}, "error": {"nullValue": "NULL_VALUE"},
        "createdAt": {"timestampValue": now}, "updatedAt": {"timestampValue": now},
    }})
    assert r.status_code == 200, r.text

    # 2. Upload the video to the C4 path — storage rules allow it while status is uploaded.
    video_path = f"projects/{PID}/captures/{cid}/video.mp4"
    r = em.http.post(f"{em.storage}?name={quote(video_path, safe='')}", content=_clip(tmp_path),
                     headers={"Authorization": f"Firebase {sup_token}", "Content-Type": "video/mp4"})
    assert r.status_code == 200, r.text

    # 3. Save videoPath — the only update the rules let a supervisor make.
    r = em.http.patch(em.doc_url(f"projects/{PID}/captures/{cid}?updateMask.fieldPaths=videoPath&updateMask.fieldPaths=updatedAt"),
                      headers=em.bearer(SUPERVISOR),
                      json={"fields": {"videoPath": {"stringValue": video_path}, "updatedAt": {"timestampValue": now}}})
    assert r.status_code == 200, r.text

    # 4. Analysis: ready, every C2 finding is a pending item, timestamped ones have a frame.
    r = client.post(f"/captures/{PID}/{cid}/process", headers=em.bearer(SUPERVISOR))
    assert r.status_code == 200, r.json()
    expected_items = sum(len(FIXTURE[k]) for k in
                         ("work_done", "defects", "previous_defects", "attendance", "materials", "equipment", "tasks"))
    assert r.json()["data"] == {"status": "ready", "itemCount": expected_items}

    r = em.http.get(em.doc_url(f"projects/{PID}/captures/{cid}/items?pageSize=200"), headers=em.bearer(SUPERVISOR))
    items = {d["name"].rsplit("/", 1)[1]: _fields(d) for d in r.json()["documents"]}
    assert len(items) == expected_items
    assert all(i["reviewState"] == "pending" for i in items.values())
    frame = items["defect-00"]["framePath"]
    assert frame == f"projects/{PID}/captures/{cid}/frames/defect-00.jpg"
    img = em.http.get(f"{em.storage}/{quote(frame, safe='')}?alt=media", headers={"Authorization": f"Firebase {sup_token}"})
    assert img.status_code == 200 and img.content[:2] == b"\xff\xd8", "supervisor can open the evidence JPEG"

    # A repeat call cannot run the capture twice.
    again = client.post(f"/captures/{PID}/{cid}/process", headers=em.bearer(SUPERVISOR))
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"

    # 5. Supervisor confirms every item — official records and audit entries are written.
    body = {"items": [{"itemId": item_id, "reviewState": "confirmed"} for item_id in items]}
    r = client.post(f"/captures/{PID}/{cid}/confirm", headers=em.bearer(SUPERVISOR), json=body)
    assert r.status_code == 200, r.json()
    assert r.json()["data"]["attendance"] == len(FIXTURE["attendance"])

    cap = _fields(em.http.get(em.doc_url(f"projects/{PID}/captures/{cid}"), headers=em.bearer(SUPERVISOR)).json())
    assert cap["status"] == "confirmed"

    from api.common.db import project_ref
    p = project_ref(PID)
    for a in FIXTURE["attendance"]:
        record = p.collection("attendance").document(f"{DATE}_{a['worker_id']}").get().to_dict()
        assert record and record["status"] == a["status"] and record["captureId"] == cid
    audit = [e.to_dict() for e in p.collection("auditLog").stream()]
    assert any(cid in str(e.get("target", "")) or cid in str(e.get("after", "")) for e in audit), "confirm is audited"

    # Defect memory: the zone's next analysis gets each new defect's before photo, and it exists in Storage.
    from api.common.context import project_context
    from api.common.db import bucket
    from engine import pipeline
    ctx = project_context(PID, "Z-01")
    photos = [d.photo_uri for d in ctx.open_defects if d.photo_uri and cid in d.photo_uri]
    assert photos, "confirmed defects carry their evidence frame"
    for uri in photos:
        assert bucket().blob(uri.split("/", 3)[3]).exists(), uri
    monkeypatch.setattr(pipeline.gemini, "media_part", lambda uri, mime: f"<{mime} {uri}>")
    parts = pipeline._build_media_parts(pipeline.CaptureMedia(video_uri="gs://b/v.mp4"), ctx)
    assert any(isinstance(x, str) and x.startswith("Reference BEFORE photo") for x in parts)

    # 6. Engineer builds the week's pay sheet — computed by code, checked here by hand.
    rates = {w["id"]: w["dailyRate"] for w in SEED["workers"]}
    expected = {}
    for a in FIXTURE["attendance"]:
        days = {"full_day": 1, "half_day": 0.5}.get(a["status"], 0)
        if days:
            expected[a["worker_id"]] = days * rates[a["worker_id"]]
    assert expected == {"W-01": 3500, "W-02": 3500, "W-03": 1250}   # 3 workers, by hand

    r = client.post(f"/projects/{PID}/paysheet?week={DATE}", headers=em.bearer(ENGINEER))
    assert r.status_code == 200, r.json()
    assert r.json()["data"] == {"weekId": DATE, "total": 8250}
    rows = {row["workerId"]: row for row in p.collection("paySheets").document(DATE).get().to_dict()["rows"]}
    assert {w: row["amount"] for w, row in rows.items()} == expected
    assert rows["W-03"]["halfDays"] == 1 and rows["W-03"]["days"] == 0.5

    # A supervisor cannot build pay.
    denied = client.post(f"/projects/{PID}/paysheet?week={DATE}", headers=em.bearer(SUPERVISOR))
    assert denied.status_code == 403 and denied.json()["error"]["code"] == "forbidden"

    # 7. Engineer report for the day from the confirmed capture.
    r = client.post(f"/projects/{PID}/reports", headers=em.bearer(ENGINEER),
                    json={"date": DATE, "audience": "engineer", "language": "en"})
    assert r.status_code == 200, r.json()
    report = p.collection("reports").document(r.json()["data"]["reportId"]).get().to_dict()
    assert report["date"] == DATE and report["markdown"].strip()

    # 8. WhatsApp message for the half-day worker carries the code-computed amount.
    r = client.get(f"/projects/{PID}/workers/W-03/message?week={DATE}&lang=en", headers=em.bearer(ENGINEER))
    assert r.status_code == 200, r.json()
    msg = r.json()["data"]
    assert "1,250" in msg["text"] and msg["link"].startswith("https://wa.me/")
