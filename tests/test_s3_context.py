"""Defect memory: open defects reach the engine with their before photo (C3 photos[0])."""
from api.common.context import MAX_BEFORE_PHOTOS, before_photo, open_defect_refs
from engine.models import ProjectContext

BUCKET = "demo-bassai.appspot.com"


def _defect(i, opened, photos):
    return {"id": f"D-{i:03d}", "description": f"crack {i}", "openedAt": opened, "photos": photos}


def _photo(cid, frame="frames/defect-00.jpg"):
    return {"captureId": cid, "framePath": f"projects/demo/captures/{cid}/{frame}" if frame else None, "date": "2026-12-01"}


def test_before_photo_is_the_first_photo():
    assert before_photo(_defect(1, "2026-12-01", [_photo("a"), _photo("b")])) == "projects/demo/captures/a/frames/defect-00.jpg"


def test_no_photo_or_no_frame_gives_none():
    assert before_photo(_defect(1, "2026-12-01", [])) is None
    assert before_photo({"id": "D-001", "description": "seeded"}) is None
    assert before_photo(_defect(1, "2026-12-01", [_photo("a", frame=None)])) is None


def test_refs_carry_gs_uri_and_fit_the_engine_model():
    refs = open_defect_refs([_defect(1, "2026-12-01", [_photo("a")]), _defect(2, "2026-12-02", [])], BUCKET)
    assert refs == [
        {"id": "D-002", "description": "crack 2", "photo_uri": None},
        {"id": "D-001", "description": "crack 1",
         "photo_uri": f"gs://{BUCKET}/projects/demo/captures/a/frames/defect-00.jpg"},
    ]
    ctx = ProjectContext(project_id="demo", zone_id="Z-01", roster=[], zones=[], equipment=[], open_defects=refs)
    assert ctx.open_defects[1].photo_uri.startswith("gs://")


def test_only_the_newest_defects_send_photos_but_all_are_listed():
    defects = [_defect(i, f"2026-11-{i:02d}", [_photo(f"c{i}")]) for i in range(1, MAX_BEFORE_PHOTOS + 3)]
    refs = open_defect_refs(defects, BUCKET)
    assert len(refs) == len(defects)
    with_photo = [r["id"] for r in refs if r["photo_uri"]]
    assert with_photo == [f"D-{i:03d}" for i in range(MAX_BEFORE_PHOTOS + 2, 2, -1)]
