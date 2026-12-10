"""I3 demo chain: two supervisors' videos -> review -> confirm -> merged diary -> outputs."""
import uuid
from urllib.parse import quote

from conftest import PID
from test_end_to_end import _clip, _fields

DATE = "2026-12-15"
WEEK = "2026-12-14"   # its own pay week, apart from test_end_to_end (2026-12-07)


def _walk(em, client, who, zone, clip):
    uid, token = em.sign_in(who)
    cid = uuid.uuid4().hex[:20]
    now = f"{DATE}T04:00:00Z"
    r = em.http.post(em.doc_url(f"projects/{PID}/captures?documentId={cid}"), headers=em.bearer(who), json={"fields": {
        "zoneId": {"stringValue": zone}, "supervisorUid": {"stringValue": uid}, "date": {"stringValue": DATE},
        "videoPath": {"stringValue": ""}, "status": {"stringValue": "uploaded"}, "error": {"nullValue": "NULL_VALUE"},
        "createdAt": {"timestampValue": now}, "updatedAt": {"timestampValue": now}}})
    assert r.status_code == 200, r.text
    path = f"projects/{PID}/captures/{cid}/video.mp4"
    assert em.http.post(f"{em.storage}?name={quote(path, safe='')}", content=clip,
                        headers={"Authorization": f"Firebase {token}", "Content-Type": "video/mp4"}).status_code == 200
    assert em.http.patch(em.doc_url(f"projects/{PID}/captures/{cid}?updateMask.fieldPaths=videoPath"),
                         headers=em.bearer(who), json={"fields": {"videoPath": {"stringValue": path}}}).status_code == 200
    r = client.post(f"/captures/{PID}/{cid}/process", headers=em.bearer(who))
    assert r.status_code == 200 and r.json()["data"]["status"] == "ready", r.json()
    docs = em.http.get(em.doc_url(f"projects/{PID}/captures/{cid}/items?pageSize=200"), headers=em.bearer(who)).json()["documents"]
    items = {d["name"].rsplit("/", 1)[1]: _fields(d) for d in docs}
    framed = [i for i in items.values() if i.get("framePath")]
    assert framed, "evidence frames cut"
    for i in framed:
        img = em.http.get(f"{em.storage}/{quote(i['framePath'], safe='')}?alt=media", headers={"Authorization": f"Firebase {token}"})
        assert img.status_code == 200 and img.content[:2] == b"\xff\xd8"
    # Review: reject the first item (attendance-00), confirm the rest.
    ids = sorted(items)
    assert ids[0] == "attendance-00"
    body = {"items": [{"itemId": i, "reviewState": "rejected" if n == 0 else "confirmed"} for n, i in enumerate(ids)]}
    r = client.post(f"/captures/{PID}/{cid}/confirm", headers=em.bearer(who), json=body)
    assert r.status_code == 200, r.json()
    return cid, len(items)


def test_two_supervisors_one_diary(emulators, client, tmp_path):
    em = emulators
    clip = _clip(tmp_path)
    _walk(em, client, "supervisor1@demo.test", "Z-01", clip)
    _walk(em, client, "supervisor2@demo.test", "Z-02", clip)

    from api.common.db import project_ref
    p = project_ref(PID)
    for audience in ("engineer", "owner"):
        for lang in ("en", "si"):
            r = client.post(f"/projects/{PID}/reports", headers=em.bearer("engineer@demo.test"),
                            json={"date": DATE, "audience": audience, "language": lang})
            assert r.status_code == 200, r.json()
            rep = p.collection("reports").document(r.json()["data"]["reportId"]).get().to_dict()
            assert rep["captureCount"] == 2 and rep["markdown"].strip()
            if audience == "engineer" and lang == "en":
                diary_id = r.json()["data"]["reportId"]

    # The engineer approves the diary (C6); nobody else can, and a second approval keeps the first.
    approve = f"/projects/{PID}/reports/{diary_id}/approve"
    for who in ("supervisor1@demo.test", "owner@demo.test"):
        denied = client.post(approve, headers=em.bearer(who))
        assert denied.status_code == 403 and denied.json()["error"]["code"] == "forbidden"
    first = client.post(approve, headers=em.bearer("engineer@demo.test"))
    assert first.status_code == 200, first.json()
    engineer_uid = em.sign_in("engineer@demo.test")[0]
    assert first.json()["data"]["approvedBy"] == engineer_uid
    again = client.post(approve, headers=em.bearer("engineer@demo.test"))
    assert again.json()["data"]["approvedAt"] == first.json()["data"]["approvedAt"]
    missing = client.post(f"/projects/{PID}/reports/no-such-report/approve", headers=em.bearer("engineer@demo.test"))
    assert missing.status_code == 404
    audits = [e.to_dict() for e in p.collection("auditLog").where("target", "==", f"reports/{diary_id}").stream()]
    assert [a["action"] for a in audits] == ["report:approve"]
    seen = _fields(em.http.get(em.doc_url(f"projects/{PID}/reports/{diary_id}"), headers=em.bearer("owner@demo.test")).json())
    assert seen["approvedBy"] == engineer_uid and seen["approvedAt"], "the owner sees the sign-off"

    zones = {d.to_dict().get("zoneId") for d in p.collection("defects").stream()}
    assert {"Z-01", "Z-02"} <= zones, f"defect list has both zones: {zones}"

    r = client.post(f"/projects/{PID}/alerts/run", headers=em.bearer("engineer@demo.test"), json={"date": DATE})
    assert r.status_code == 200, r.json()
    assert "E-02" in [a["equipmentId"] for a in r.json()["data"]["alerts"]]   # rented scaffolding left idle

    r = client.post(f"/projects/{PID}/paysheet?week={WEEK}", headers=em.bearer("engineer@demo.test"))
    assert r.status_code == 200, r.json()
    # W-01 and W-04 attendance were rejected in review: W-02 3500 + W-03 half day 1250; W-05 absent.
    assert r.json()["data"]["total"] == 4750
    for lang in ("en", "si"):
        r = client.get(f"/projects/{PID}/workers/W-01/message?week={WEEK}&lang={lang}", headers=em.bearer("engineer@demo.test"))
        assert r.status_code == 200 and r.json()["data"]["link"].startswith("https://wa.me/"), r.json()
