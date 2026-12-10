"""S2 (M2) checks for /process: review items and evidence frames. No Firebase, no Gemini."""
import json
import shutil
from datetime import datetime, timedelta, timezone
import subprocess
from pathlib import Path

import pytest

from api.routers import process
from engine.models import CaptureAnalysis

ROOT = Path(__file__).resolve().parent.parent
FIX = json.loads((ROOT / "contracts" / "fixtures" / "analysis_z01_sup1.json").read_text(encoding="utf-8"))


# ---------- in-memory Firestore fakes ----------
class FakeDoc:
    def __init__(self, store: dict, doc_id: str):
        self.store, self.id = store, doc_id

    def update(self, fields: dict):
        self.store[self.id].update(fields)


class FakeCollection:
    def __init__(self, store: dict):
        self.store = store

    def document(self, doc_id: str) -> FakeDoc:
        return FakeDoc(self.store, doc_id)

    def list_documents(self):
        return [FakeDoc(self.store, doc_id) for doc_id in list(self.store)]


class FakeBatch:
    def __init__(self, client):
        self.client, self.ops = client, []

    def delete(self, ref):
        self.ops.append(("delete", ref, None))

    def set(self, ref, doc):
        self.ops.append(("set", ref, doc))

    def commit(self):
        self.client.commits.append(len(self.ops))
        for op, ref, doc in self.ops:
            if op == "delete":
                ref.store.pop(ref.id, None)
            else:
                ref.store[ref.id] = dict(doc)


class FakeClient:
    def __init__(self):
        self.commits: list[int] = []

    def batch(self):
        return FakeBatch(self)


def _analysis() -> CaptureAnalysis:
    return CaptureAnalysis.model_validate(FIX)


# ---------- build_items ----------
def test_build_items_are_pending_with_stable_ids():
    items = process.build_items(_analysis())
    ids = [item_id for item_id, _ in items]
    assert len(ids) == len(set(ids))
    assert all(doc["reviewState"] == "pending" and doc["framePath"] is None for _, doc in items)
    defects = [item_id for item_id, doc in items if doc["type"] == "defect"]
    assert defects == [f"defect-{i:02d}" for i in range(len(FIX["defects"]))]


# ---------- replace_items ----------
def test_replace_items_drops_items_from_an_earlier_run():
    store = {"defect-00": {"stale": True}, "defect-03": {"stale": True}, "task-07": {"stale": True}}
    items = process.build_items(_analysis())

    process.replace_items(FakeClient(), FakeCollection(store), items)

    assert set(store) == {item_id for item_id, _ in items}
    assert not any(doc.get("stale") for doc in store.values())


def test_replace_items_splits_large_writes_into_batches(monkeypatch):
    monkeypatch.setattr(process, "BATCH_LIMIT", 3)
    store = {f"old-{i}": {} for i in range(4)}
    client = FakeClient()
    items = [(f"task-{i:02d}", {"timestamp": None}) for i in range(4)]

    process.replace_items(client, FakeCollection(store), items)

    assert client.commits == [3, 3, 2]
    assert set(store) == {item_id for item_id, _ in items}


# ---------- timestamps ----------
@pytest.mark.parametrize("ts, secs", [("00:00", 0), ("01:05", 65), ("12:30", 750), (None, None), ("", None)])
def test_secs(ts, secs):
    assert process._secs(ts) == secs


# ---------- evidence frames ----------
@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_attach_frames_cuts_one_jpeg_per_timestamped_item(tmp_path):
    video = tmp_path / "source.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=10",
                    "-t", "6", "-pix_fmt", "yuv420p", str(video)], check=True)

    class Blob:
        def __init__(self, path=None):
            self.path, self.uploaded = path, None

        def download_to_filename(self, dest):
            shutil.copy(video, dest)

        def upload_from_filename(self, src, content_type):
            assert content_type == "image/jpeg"
            self.uploaded = Path(src).read_bytes()

    class Bucket:
        def __init__(self):
            self.blobs: dict[str, Blob] = {}

        def blob(self, path):
            return self.blobs.setdefault(path, Blob(path))

    store = {"work-00": {"framePath": None}, "attendance-00": {"framePath": None}}
    items = [("work-00", {"timestamp": "00:03"}), ("attendance-00", {"timestamp": None})]
    media = Bucket()

    process.attach_frames(Blob(), media, FakeCollection(store), "demo", "cap1", items)

    path = "projects/demo/captures/cap1/frames/work-00.jpg"
    assert store["work-00"]["framePath"] == path
    assert media.blobs[path].uploaded[:2] == b"\xff\xd8"      # JPEG magic
    assert store["attendance-00"]["framePath"] is None        # no timestamp, no frame


def test_attach_frames_skips_download_without_timestamps():
    class Blob:
        def download_to_filename(self, _dest):
            raise AssertionError("video should not be downloaded")

    process.attach_frames(Blob(), None, FakeCollection({}), "demo", "cap1", [("task-00", {"timestamp": None})])


# ---------- claiming ----------
NOW = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)


@pytest.mark.parametrize("cap, claimable", [
    ({"status": "uploaded"}, True),
    ({"status": "failed"}, True),
    ({"status": "ready"}, False),
    ({"status": "confirmed"}, False),
    ({"status": "processing", "updatedAt": NOW - timedelta(minutes=1)}, False),   # still running
    ({"status": "processing", "updatedAt": NOW - timedelta(minutes=7)}, True),    # instance lost
    ({"status": "processing"}, False),
])
def test_can_claim(cap, claimable):
    assert process.can_claim(cap, NOW) is claimable


def test_demo_rate_limit_allows_n_per_hour_then_refuses():
    from api.routers import process

    process._recent_analyses.clear()
    assert all(process.take_analysis_slot(100.0 + i, limit=3) for i in range(3))
    assert not process.take_analysis_slot(200.0, limit=3)
    assert process.take_analysis_slot(100.0 + 3600, limit=3)      # the oldest one has aged out
    assert all(process.take_analysis_slot(1.0, limit=0) for _ in range(10))   # 0 = no limit
    process._recent_analyses.clear()
