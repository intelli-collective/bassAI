"""S2 (M2): POST /captures/{pid}/{cid}/process

Flow: claim the capture (status `processing`) -> engine.analyze() -> replace the
capture's review items -> cut an evidence frame per timestamp -> status `ready`.
Any failure sets status `failed` so the supervisor can retry the same capture.
"""
import os
import subprocess
import tempfile
import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
from fastapi import APIRouter, HTTPException
from firebase_admin import firestore

import engine
from engine.models import CaptureAnalysis, CaptureMedia
from api.common.auth import UidDep, require
from api.common.context import project_context
from api.common.db import bucket, db, ok, project_ref

router = APIRouter(tags=["S2 capture"])

# C2 analysis list -> C3 item `type`. Order sets the item IDs (`defect-00`, ...).
ITEM_KEYS = {
    "work_done": "work", "defects": "defect", "previous_defects": "previous_defect",
    "attendance": "attendance", "materials": "material", "equipment": "equipment", "tasks": "task",
}
BATCH_LIMIT = 450  # Firestore allows 500 writes per batch; keep headroom.
# A run lasts at most one Cloud Run request (300 s). A capture still `processing`
# after this long lost its instance mid-run and may be claimed again.
STALE_PROCESSING = timedelta(minutes=6)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _secs(ts: str | None) -> int | None:
    """`MM:SS` (C2 Timestamp) -> seconds into the video."""
    if not ts:
        return None
    m, s = ts.split(":")
    return int(m) * 60 + int(s)


# ---------- review items ----------
def build_items(analysis: CaptureAnalysis) -> list[tuple[str, dict]]:
    """C2 analysis -> (itemId, C3 item doc) pairs, all pending review, no frames yet."""
    items = []
    for key, kind in ITEM_KEYS.items():
        for i, item in enumerate(getattr(analysis, key)):
            d = item.model_dump()
            items.append((f"{kind}-{i:02d}", {
                "type": kind, "data": d, "source": d.get("source", "supervisor_said"),
                "confidence": d.get("confidence", "high"), "timestamp": d.get("timestamp"),
                "framePath": None, "reviewState": "pending", "editedData": None,
            }))
    return items


def replace_items(client, items_ref, items: list[tuple[str, dict]]) -> None:
    """Swap the capture's items for `items`.

    A retried capture may already hold items from an earlier, partial run. Deleting
    them first stops stale IDs (say `defect-03` when the new run finds only two
    defects) from reaching review as pending findings.
    """
    ops = [("delete", ref, None) for ref in items_ref.list_documents()]
    ops += [("set", items_ref.document(item_id), doc) for item_id, doc in items]
    for start in range(0, len(ops), BATCH_LIMIT):
        batch = client.batch()
        for op, ref, doc in ops[start:start + BATCH_LIMIT]:
            if op == "delete":
                batch.delete(ref)
            else:
                batch.set(ref, doc)
        batch.commit()


# ---------- evidence frames ----------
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


def attach_frames(blob, media_bucket, items_ref, pid: str, cid: str, items: list[tuple[str, dict]]) -> None:
    """Cut one evidence frame per timestamped item (C4 `frames/{itemId}.jpg`)."""
    timed = [(item_id, _secs(doc["timestamp"])) for item_id, doc in items]
    timed = [(item_id, t) for item_id, t in timed if t is not None]
    if not timed:
        return
    with tempfile.TemporaryDirectory() as tmp:
        local = Path(tmp) / "video.mp4"
        blob.download_to_filename(str(local))
        for item_id, t in timed:
            out = Path(tmp) / f"{item_id}.jpg"
            if _sharpest_frame(local, t, out):
                path = f"projects/{pid}/captures/{cid}/frames/{item_id}.jpg"
                media_bucket.blob(path).upload_from_filename(str(out), content_type="image/jpeg")
                items_ref.document(item_id).update({"framePath": path})


# ---------- route ----------
def can_claim(cap: dict, now: datetime) -> bool:
    """`uploaded` and `failed` captures can run; so can a stuck `processing` one."""
    status = cap.get("status")
    if status in ("uploaded", "failed"):
        return True
    updated = cap.get("updatedAt")
    return status == "processing" and isinstance(updated, datetime) and now - updated > STALE_PROCESSING


@firestore.transactional
def _claim_capture(transaction, cap_ref, uid: str, role: str, video_path: str):
    cap = cap_ref.get(transaction=transaction).to_dict()
    if cap is None:
        raise HTTPException(404, "Capture not found")
    if role != "admin" and cap.get("supervisorUid") != uid:
        raise HTTPException(403, "This capture belongs to another supervisor")
    if not can_claim(cap, _now()):
        raise HTTPException(409, "This capture is already being processed or reviewed")
    if cap.get("videoPath") != video_path:
        raise HTTPException(409, "Finish uploading the walkthrough before processing")

    transaction.update(cap_ref, {"status": "processing", "error": None, "updatedAt": _now()})
    return cap


# Public demo guard (deploy/hf-space): at most N analyses per hour across all users, so a shared
# Gemini key can't be drained. 0 or unset = no limit (local and team use).
DEMO_MAX_ANALYSES_PER_HOUR = int(os.getenv("DEMO_MAX_ANALYSES_PER_HOUR", "0") or 0)
_recent_analyses: deque[float] = deque()
_rate_lock = threading.Lock()


def take_analysis_slot(now: float, limit: int = 0, window: float = 3600.0) -> bool:
    """True if another analysis may start now; records it. Always True when limit is 0."""
    if limit <= 0:
        return True
    with _rate_lock:
        while _recent_analyses and now - _recent_analyses[0] >= window:
            _recent_analyses.popleft()
        if len(_recent_analyses) >= limit:
            return False
        _recent_analyses.append(now)
        return True


@router.post("/captures/{pid}/{cid}/process")
def process_capture(pid: str, cid: str, uid: str = UidDep):
    role = require(pid, uid, "supervisor")
    if not take_analysis_slot(time.monotonic(), DEMO_MAX_ANALYSES_PER_HOUR):
        raise HTTPException(429, "The public demo has reached its analyses for this hour. Please try again later.")
    client = db()
    cap_ref = project_ref(pid).collection("captures").document(cid)
    video_path = f"projects/{pid}/captures/{cid}/video.mp4"
    cap = _claim_capture(client.transaction(), cap_ref, uid, role, video_path)

    try:
        media_bucket = bucket()
        blob = media_bucket.blob(video_path)
        if not blob.exists():
            raise HTTPException(409, "The uploaded walkthrough is missing from Storage")
        gs_uri = f"gs://{media_bucket.name}/{video_path}"
        analysis = engine.analyze(CaptureMedia(video_uri=gs_uri), project_context(pid, cap["zoneId"]))

        items_ref = cap_ref.collection("items")
        items = build_items(analysis)
        replace_items(client, items_ref, items)
        attach_frames(blob, media_bucket, items_ref, pid, cid, items)

        cap_ref.update({"status": "ready", "aiOutput": analysis.model_dump(), "updatedAt": _now()})
        return ok({"status": "ready", "itemCount": len(items)})
    except Exception as e:  # keep the capture retryable
        cap_ref.update({"status": "failed", "error": str(e)[:500], "updatedAt": _now()})
        raise
