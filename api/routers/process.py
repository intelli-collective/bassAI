"""S2 (M2): POST /captures/{pid}/{cid}/process"""
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import cv2
from fastapi import APIRouter, HTTPException
from firebase_admin import firestore

import engine
from engine.models import CaptureMedia
from api.common.auth import UidDep, require
from api.common.context import project_context
from api.common.db import bucket, db, ok, project_ref

router = APIRouter(tags=["S2 capture"])

ITEM_KEYS = {
    "work_done": "work", "defects": "defect", "previous_defects": "previous_defect",
    "attendance": "attendance", "materials": "material", "equipment": "equipment", "tasks": "task",
}


def _secs(ts: str | None) -> int | None:
    if not ts:
        return None
    m, s = ts.split(":")
    return int(m) * 60 + int(s)


def _sharpest_frame(video: Path, t: int, out: Path) -> bool:
    """Grab frames at t-1, t, t+1 and keep the sharpest (Laplacian variance)."""
    best, best_score = None, -1.0
    with tempfile.TemporaryDirectory() as tmp:
        for dt in (-1, 0, 1):
            ts = max(0, t + dt)
            f = Path(tmp) / f"{ts}.jpg"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", str(ts), "-i", str(video), "-frames:v", "1", str(f)], check=False)
            if f.exists():
                img = cv2.imread(str(f), cv2.IMREAD_GRAYSCALE)
                if img is not None:
                    score = cv2.Laplacian(img, cv2.CV_64F).var()
                    if score > best_score:
                        best, best_score = f.read_bytes(), score
    if best:
        out.write_bytes(best)
    return best is not None


@firestore.transactional
def _claim_capture(transaction, cap_ref, uid: str, role: str, video_path: str):
    cap = cap_ref.get(transaction=transaction).to_dict()
    if cap is None:
        raise HTTPException(404, "Capture not found")
    if role != "admin" and cap.get("supervisorUid") != uid:
        raise HTTPException(403, "This capture belongs to another supervisor")
    if cap.get("status") not in ("uploaded", "failed"):
        raise HTTPException(409, "This capture is already being processed or reviewed")
    if cap.get("videoPath") != video_path:
        raise HTTPException(409, "Finish uploading the walkthrough before processing")

    transaction.update(cap_ref, {
        "status": "processing", "error": None, "updatedAt": datetime.now(timezone.utc),
    })
    return cap


@router.post("/captures/{pid}/{cid}/process")
def process_capture(pid: str, cid: str, uid: str = UidDep):
    role = require(pid, uid, "supervisor")
    cap_ref = project_ref(pid).collection("captures").document(cid)
    video_path = f"projects/{pid}/captures/{cid}/video.mp4"
    cap = _claim_capture(db().transaction(), cap_ref, uid, role, video_path)

    try:
        media_bucket = bucket()
        blob = media_bucket.blob(video_path)
        if not blob.exists():
            raise HTTPException(409, "The uploaded walkthrough is missing from Storage")
        gs_uri = f"gs://{media_bucket.name}/{video_path}"
        ctx = project_context(pid, cap["zoneId"])
        analysis = engine.analyze(CaptureMedia(video_uri=gs_uri), ctx)

        items_ref = cap_ref.collection("items")
        written = []
        for key, kind in ITEM_KEYS.items():
            for i, item in enumerate(getattr(analysis, key)):
                d = item.model_dump()
                doc = items_ref.document(f"{kind}-{i:02d}")
                doc.set({
                    "type": kind, "data": d, "source": d.get("source", "supervisor_said"),
                    "confidence": d.get("confidence", "high"), "timestamp": d.get("timestamp"),
                    "framePath": None, "reviewState": "pending", "editedData": None,
                })
                written.append((doc.id, d.get("timestamp")))

        with tempfile.TemporaryDirectory() as tmp:
            local = Path(tmp) / "video.mp4"
            blob.download_to_filename(str(local))
            for item_id, ts in written:
                t = _secs(ts)
                if t is None:
                    continue
                out = Path(tmp) / f"{item_id}.jpg"
                if _sharpest_frame(local, t, out):
                    path = f"projects/{pid}/captures/{cid}/frames/{item_id}.jpg"
                    media_bucket.blob(path).upload_from_filename(str(out), content_type="image/jpeg")
                    items_ref.document(item_id).update({"framePath": path})

        cap_ref.update({"status": "ready", "aiOutput": analysis.model_dump(), "updatedAt": datetime.now(timezone.utc)})
        return ok({"status": "ready", "itemCount": len(written)})
    except Exception as e:  # keep the capture retryable
        cap_ref.update({"status": "failed", "error": str(e)[:500], "updatedAt": datetime.now(timezone.utc)})
        raise
