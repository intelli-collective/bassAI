"""Cross-supervisor daily merge for CaptureAnalysis (M1).

Combines deterministic field rules (attendance, equipment, previous_defects)
with RapidFuzz + optional Gemini semantic deduplication across captures.
"""
from __future__ import annotations

import json
from typing import TypeVar

from pydantic import BaseModel
from rapidfuzz import fuzz

from . import config, gemini
from .models import (
    Attendance,
    CaptureAnalysis,
    Defect,
    EquipmentUse,
    Material,
    PreviousDefect,
    Task,
    WorkItem,
)

T = TypeVar("T")

_CONF_RANK = {"high": 3, "medium": 2, "low": 1}
_SOURCE_RANK = {"supervisor_said": 2, "ai_observed": 1}
_ATT_RANK = {"full_day": 3, "half_day": 2, "absent": 1}
_PROG_RANK = {"completed": 3, "in_progress": 2, "started": 1}
_PREV_RANK = {"not_fixed": 3, "fixed": 2, "not_visible": 1}


class _MergeGroups(BaseModel):
    duplicate_groups: list[list[int]] = []


def _ts_secs(ts: str | None) -> int:
    if not ts:
        return 10**9
    try:
        m, s = ts.split(":")
        return int(m) * 60 + int(s)
    except ValueError:
        return 10**9


def _pick_ts(a: str | None, b: str | None) -> str | None:
    if a and b:
        return a if _ts_secs(a) <= _ts_secs(b) else b
    return a or b


def _merge_attendance(items: list[Attendance]) -> list[Attendance]:
    by_worker: dict[str, Attendance] = {}
    notes_by_worker: dict[str, list[str]] = {}
    for item in items:
        if item.note and item.note.strip():
            notes = notes_by_worker.setdefault(item.worker_id, [])
            if item.note.strip() not in notes:
                notes.append(item.note.strip())
        prev = by_worker.get(item.worker_id)
        if prev is None:
            by_worker[item.worker_id] = item.model_copy(deep=True)
            continue
        prev_rank = (_ATT_RANK[prev.status], _CONF_RANK[prev.confidence])
        curr_rank = (_ATT_RANK[item.status], _CONF_RANK[item.confidence])
        winner = item if curr_rank > prev_rank else prev
        merged = winner.model_copy(deep=True)
        merged.timestamp = _pick_ts(prev.timestamp, item.timestamp)
        by_worker[item.worker_id] = merged

    for wid, att in by_worker.items():
        if notes_by_worker.get(wid):
            att.note = "; ".join(notes_by_worker[wid])
    return list(by_worker.values())


def _merge_equipment(items: list[EquipmentUse]) -> list[EquipmentUse]:
    by_eq: dict[str, EquipmentUse] = {}
    for item in items:
        prev = by_eq.get(item.equipment_id)
        if prev is None:
            by_eq[item.equipment_id] = item.model_copy(deep=True)
            continue
        prev_rank = (int(prev.used_today), _CONF_RANK[prev.confidence])
        curr_rank = (int(item.used_today), _CONF_RANK[item.confidence])
        winner = item if curr_rank > prev_rank else prev
        merged = winner.model_copy(deep=True)
        if prev.used_today and item.used_today:
            merged.timestamp = _pick_ts(prev.timestamp, item.timestamp)
        by_eq[item.equipment_id] = merged
    return list(by_eq.values())


def _merge_previous_defects(items: list[PreviousDefect]) -> list[PreviousDefect]:
    by_id: dict[str, PreviousDefect] = {}
    for item in items:
        prev = by_id.get(item.defect_id)
        if prev is None:
            by_id[item.defect_id] = item.model_copy(deep=True)
            continue
        if _PREV_RANK[item.status] > _PREV_RANK[prev.status]:
            by_id[item.defect_id] = item.model_copy(deep=True)
        elif item.status == prev.status and item.status != "not_visible":
            prev.timestamp = _pick_ts(prev.timestamp, item.timestamp)
    return list(by_id.values())


def _combine_work(a: WorkItem, b: WorkItem) -> WorkItem:
    a_rank = (_SOURCE_RANK[a.source], _CONF_RANK[a.confidence], len(a.description))
    b_rank = (_SOURCE_RANK[b.source], _CONF_RANK[b.confidence], len(b.description))
    winner = b if b_rank > a_rank else a
    out = winner.model_copy(deep=True)
    out.timestamp = _pick_ts(a.timestamp, b.timestamp) or "00:00"
    if a.progress and b.progress:
        out.progress = a.progress if _PROG_RANK[a.progress] >= _PROG_RANK[b.progress] else b.progress
    else:
        out.progress = a.progress or b.progress
    return out


def _combine_defect(a: Defect, b: Defect) -> Defect:
    a_rank = (_SOURCE_RANK[a.source], _CONF_RANK[a.confidence], len(a.description))
    b_rank = (_SOURCE_RANK[b.source], _CONF_RANK[b.confidence], len(b.description))
    winner = b if b_rank > a_rank else a
    out = winner.model_copy(deep=True)
    out.timestamp = _pick_ts(a.timestamp, b.timestamp) or "00:00"
    out.assigned_worker_id = a.assigned_worker_id or b.assigned_worker_id
    out.due = a.due or b.due
    return out


def _combine_material(a: Material, b: Material) -> Material:
    a_rank = (_SOURCE_RANK[a.source], _CONF_RANK[a.confidence], len(a.name))
    b_rank = (_SOURCE_RANK[b.source], _CONF_RANK[b.confidence], len(b.name))
    winner = b if b_rank > a_rank else a
    out = winner.model_copy(deep=True)
    out.timestamp = _pick_ts(a.timestamp, b.timestamp) or "00:00"
    out.quantity = a.quantity or b.quantity
    return out


def _combine_task(a: Task, b: Task) -> Task:
    winner = b if len(b.description) > len(a.description) else a
    out = winner.model_copy(deep=True)
    out.timestamp = _pick_ts(a.timestamp, b.timestamp) or "00:00"
    out.worker_ids = list(dict.fromkeys([*a.worker_ids, *b.worker_ids]))
    out.due = a.due or b.due
    return out


def _is_fuzzy_match(
    a_zone: str,
    a_text: str,
    b_zone: str,
    b_text: str,
    *,
    same_zone_threshold: float = 85.0,
    cross_zone_ratio_threshold: float = 95.0,
) -> bool:
    if a_zone == b_zone or a_zone == "ALL" or b_zone == "ALL":
        return fuzz.token_set_ratio(a_text, b_text) >= same_zone_threshold
    return fuzz.ratio(a_text, b_text) >= cross_zone_ratio_threshold


def _fuzzy_dedupe(
    items: list[tuple[str, T]],
    key_fn,
    combine_fn,
    *,
    same_zone_threshold: float = 85.0,
    cross_zone_ratio_threshold: float = 95.0,
) -> list[tuple[str, T]]:
    kept: list[tuple[str, T]] = []
    for zone, item in items:
        text = key_fn(item).lower().strip()
        matched_idx = None
        for idx, (existing_zone, existing) in enumerate(kept):
            existing_text = key_fn(existing).lower().strip()
            if _is_fuzzy_match(
                zone,
                text,
                existing_zone,
                existing_text,
                same_zone_threshold=same_zone_threshold,
                cross_zone_ratio_threshold=cross_zone_ratio_threshold,
            ):
                matched_idx = idx
                break
        if matched_idx is not None:
            prev_zone, prev_item = kept[matched_idx]
            kept[matched_idx] = (prev_zone, combine_fn(prev_item, item))
        else:
            kept.append((zone, item.model_copy(deep=True)))  # type: ignore[attr-defined]
    return kept


def _llm_find_duplicate_groups(section: str, tagged_items: list[tuple[str, str]]) -> list[list[int]]:
    """Ask Gemini to identify cross-capture semantic duplicates as index groups."""
    if len(tagged_items) < 2 or len({z for z, _ in tagged_items}) < 2:
        return []
    lines = [f"{i}: [zone={z}] {txt}" for i, (z, txt) in enumerate(tagged_items)]
    system = (
        "You deduplicate construction site findings reported by multiple supervisors on the same day. "
        "Group ONLY indices that describe the exact same physical work item, defect, material event, or task. "
        "Items in different locations/zones or describing different issues must NOT be grouped."
    )
    prompt = f"Section: {section}\nItems:\n" + "\n".join(lines)
    raw = gemini.generate_json(
        config.GEMINI_MODEL,
        [prompt],
        _MergeGroups.model_json_schema(),
        system,
        temperature=0.0,
    )
    parsed = _MergeGroups.model_validate(json.loads(gemini.strip_json_fences(raw)))
    return parsed.duplicate_groups


def _semantic_dedupe(
    section: str,
    tagged_items: list[tuple[str, T]],
    key_fn,
    combine_fn,
    *,
    use_llm: bool,
    cross_zone_ratio_threshold: float = 95.0,
) -> list[T]:
    if not tagged_items:
        return []
    after_fuzzy = _fuzzy_dedupe(
        tagged_items,
        key_fn,
        combine_fn,
        cross_zone_ratio_threshold=cross_zone_ratio_threshold,
    )
    if not use_llm or len(after_fuzzy) < 2 or len({z for z, _ in after_fuzzy}) < 2:
        return [item for _, item in after_fuzzy]

    try:
        groups = _llm_find_duplicate_groups(
            section,
            [(z, key_fn(item)) for z, item in after_fuzzy],
        )
    except Exception:
        return [item for _, item in after_fuzzy]

    consumed: set[int] = set()
    merged_out: list[T] = []
    n = len(after_fuzzy)
    for grp in groups:
        valid = [i for i in grp if isinstance(i, int) and 0 <= i < n and i not in consumed]
        if len(valid) < 2:
            continue
        acc = after_fuzzy[valid[0]][1]
        for idx in valid[1:]:
            acc = combine_fn(acc, after_fuzzy[idx][1])
        merged_out.append(acc)
        consumed.update(valid)

    for idx, (_, item) in enumerate(after_fuzzy):
        if idx not in consumed:
            merged_out.append(item)
    return merged_out


def merge_day(analyses: list[CaptureAnalysis], *, use_llm: bool = True) -> CaptureAnalysis:
    """Merge multiple supervisor captures from one day into a single CaptureAnalysis."""
    if not analyses:
        return CaptureAnalysis(zone_id="ALL")

    if len(analyses) == 1:
        single = analyses[0].model_copy(deep=True)
        single.zone_id = "ALL"
        single.attendance = _merge_attendance(single.attendance)
        single.equipment = _merge_equipment(single.equipment)
        single.previous_defects = _merge_previous_defects(single.previous_defects)
        return single

    work_tagged = [(a.zone_id, w) for a in analyses for w in a.work_done]
    defect_tagged = [(a.zone_id, d) for a in analyses for d in a.defects]
    material_tagged = [(a.zone_id, m) for a in analyses for m in a.materials]
    task_tagged = [(a.zone_id, t) for a in analyses for t in a.tasks]

    all_attendance = [att for a in analyses for att in a.attendance]
    all_equipment = [eq for a in analyses for eq in a.equipment]
    all_prev = [pd for a in analyses for pd in a.previous_defects]

    seen_unmatched: set[str] = set()
    unmatched: list[str] = []
    for a in analyses:
        for name in a.unmatched_names:
            k = name.strip().lower()
            if k and k not in seen_unmatched:
                seen_unmatched.add(k)
                unmatched.append(name.strip())

    return CaptureAnalysis(
        zone_id="ALL",
        work_done=_semantic_dedupe(
            "work_done",
            work_tagged,
            lambda w: w.description,
            _combine_work,
            use_llm=use_llm,
        ),
        defects=_semantic_dedupe(
            "defects",
            defect_tagged,
            lambda d: d.description,
            _combine_defect,
            use_llm=use_llm,
            cross_zone_ratio_threshold=90.0,
        ),
        previous_defects=_merge_previous_defects(all_prev),
        attendance=_merge_attendance(all_attendance),
        materials=_semantic_dedupe(
            "materials",
            material_tagged,
            lambda m: f"{m.name} {m.status}",
            _combine_material,
            use_llm=use_llm,
        ),
        equipment=_merge_equipment(all_equipment),
        tasks=_semantic_dedupe(
            "tasks",
            task_tagged,
            lambda t: t.description,
            _combine_task,
            use_llm=use_llm,
            cross_zone_ratio_threshold=90.0,
        ),
        unmatched_names=unmatched,
    )
