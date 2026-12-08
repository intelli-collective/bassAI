"""Deterministic and fuzzy Verifier for CaptureAnalysis (M1).

Enforces:
- Zero invented IDs across zone, workers, equipment, and open defects
- RapidFuzz roster matching ("did you mean" hints for unmatched names)
- Responsible AI rules (ai_observed capped at medium confidence, never tied to named workers)
- MM:SS timestamp normalization, sentinel stripping, and open-defect completeness
"""
from __future__ import annotations

import re

from rapidfuzz import fuzz, process

from . import config
from .models import (
    Attendance,
    CaptureAnalysis,
    Defect,
    EquipmentUse,
    PreviousDefect,
    ProjectContext,
)

_HONORIFICS_RE = re.compile(r"\b(aiya|baas|bass|malli|nangi|akka|sir|mahaththaya)\b", re.IGNORECASE)
_DID_YOU_MEAN_RE = re.compile(r"\s*\(did you mean:.*\)$", re.IGNORECASE)
_CONF_RANK = {"high": 3, "medium": 2, "low": 1}
_PREV_STATUS_RANK = {"not_fixed": 3, "fixed": 2, "not_visible": 1}


def _clean_name(raw: str) -> str:
    base = _DID_YOU_MEAN_RE.sub("", raw).strip()
    return base


def _strip_honorifics(name: str) -> str:
    return re.sub(r"\s+", " ", _HONORIFICS_RE.sub("", name)).strip()


def normalize_timestamp(
    ts: str | None,
    *,
    required: bool = False,
    max_seconds: int | None = None,
) -> str | None:
    """Normalize M:SS / MM:SS / HH:MM:SS into strict MM:SS, clamped to max_seconds if given."""
    if ts is None:
        return "00:00" if required else None
    raw = ts.strip()
    if not raw:
        return "00:00" if required else None

    m = re.match(r"^(\d+):(\d{1,2})(?::(\d{1,2}))?$", raw)
    if not m:
        return "00:00" if required else None

    if m.group(3) is not None:
        hours, mins, secs = int(m.group(1)), int(m.group(2)), int(m.group(3))
        total_mins = hours * 60 + mins
    else:
        total_mins, secs = int(m.group(1)), int(m.group(2))

    if secs >= 60:
        total_mins += secs // 60
        secs = secs % 60
    total_secs = total_mins * 60 + secs
    if max_seconds is not None and max_seconds >= 0:
        total_secs = min(total_secs, max_seconds)
    total_secs = min(total_secs, 99 * 60 + 59)
    return f"{total_secs // 60:02d}:{total_secs % 60:02d}"


def _ts_seconds(ts: str | None) -> int:
    if not ts:
        return -1
    m, s = ts.split(":")
    return int(m) * 60 + int(s)


def suggest_worker_matches(
    name: str,
    ctx: ProjectContext,
    *,
    limit: int = 2,
    score_cutoff: float = 65.0,
) -> list[dict]:
    """Return top fuzzy roster matches for a spoken name."""
    query = _clean_name(name)
    if not query or query == config.SENTINEL_NONE or not ctx.roster:
        return []

    candidates: list[tuple[str, str, str]] = []
    for w in ctx.roster:
        for label in [w.name, *w.aliases]:
            if label.strip():
                candidates.append((label.strip(), w.id, w.name))
                stripped = _strip_honorifics(label)
                if stripped and stripped != label.strip():
                    candidates.append((stripped, w.id, w.name))

    if not candidates:
        return []

    labels = [c[0] for c in candidates]
    queries = [query]
    stripped_q = _strip_honorifics(query)
    if stripped_q and stripped_q != query:
        queries.append(stripped_q)

    best_by_worker: dict[str, dict] = {}
    for q in queries:
        for _, score, idx in process.extract(q, labels, scorer=fuzz.WRatio, limit=6, score_cutoff=score_cutoff):
            _, wid, canonical = candidates[idx]
            existing = best_by_worker.get(wid)
            rounded = round(float(score), 1)
            if existing is None or rounded > existing["score"]:
                best_by_worker[wid] = {
                    "worker_id": wid,
                    "name": canonical,
                    "score": rounded,
                }

    ranked = sorted(best_by_worker.values(), key=lambda item: item["score"], reverse=True)
    return ranked[:limit]


def _scrub_worker_names(text: str, ctx: ProjectContext) -> str:
    """Ensure ai_observed descriptions never name a roster worker."""
    out = text
    terms: list[str] = []
    for w in ctx.roster:
        terms.append(w.name)
        terms.extend(w.aliases)
    for term in sorted({t.strip() for t in terms if len(t.strip()) >= 3}, key=len, reverse=True):
        pattern = re.compile(rf"\b{re.escape(term)}\b", re.IGNORECASE)
        out = pattern.sub("a worker", out)
    return out


def _cap_ai_observed(item) -> None:
    if getattr(item, "source", None) == "ai_observed" and getattr(item, "confidence", None) == "high":
        item.confidence = "medium"


def _dedupe_ai_vs_said_defects(defects: list[Defect]) -> list[Defect]:
    """Drop ai_observed defects that duplicate a supervisor_said defect in the same clip."""
    said = [d for d in defects if d.source == "supervisor_said"]
    if not said:
        return defects

    kept: list[Defect] = []
    for d in defects:
        if d.source != "ai_observed":
            kept.append(d)
            continue
        d_desc = d.description.lower().strip()
        d_secs = _ts_seconds(d.timestamp)
        is_dup = False
        for s in said:
            sim = fuzz.token_set_ratio(d_desc, s.description.lower().strip())
            close_in_time = d_secs >= 0 and _ts_seconds(s.timestamp) >= 0 and abs(d_secs - _ts_seconds(s.timestamp)) <= 8
            if sim >= 78 or (close_in_time and sim >= 62):
                is_dup = True
                break
        if not is_dup:
            kept.append(d)
    return kept


def verify_analysis(
    analysis: CaptureAnalysis,
    ctx: ProjectContext,
    *,
    max_seconds: int | None = None,
) -> CaptureAnalysis:
    """Run all deterministic and fuzzy verification rules on a CaptureAnalysis."""
    a = analysis.model_copy(deep=True)
    a.zone_id = ctx.zone_id

    valid_workers = {w.id for w in ctx.roster}
    valid_equipment = {e.id for e in ctx.equipment}
    valid_defects = {d.id for d in ctx.open_defects}

    extra_unmatched: list[str] = []

    # 1. Work items: timestamp + ai_observed confidence cap
    for w_item in a.work_done:
        w_item.timestamp = normalize_timestamp(w_item.timestamp, required=True, max_seconds=max_seconds) or "00:00"
        _cap_ai_observed(w_item)

    # 2. Defects: ID guard, Responsible AI rules, timestamp, optional low-conf filter
    clean_defects: list[Defect] = []
    for d in a.defects:
        d.timestamp = normalize_timestamp(d.timestamp, required=True, max_seconds=max_seconds) or "00:00"
        _cap_ai_observed(d)
        if d.source == "ai_observed":
            d.assigned_worker_id = None
            d.description = _scrub_worker_names(d.description, ctx)
            if config.DROP_LOW_CONFIDENCE_AI_OBSERVED and d.confidence == "low":
                continue
        elif d.assigned_worker_id is not None:
            if d.assigned_worker_id not in valid_workers:
                if d.assigned_worker_id != config.SENTINEL_NONE:
                    extra_unmatched.append(d.assigned_worker_id)
                d.assigned_worker_id = None
        clean_defects.append(d)
    a.defects = _dedupe_ai_vs_said_defects(clean_defects)

    # 3. Materials: timestamp + ai_observed confidence cap
    for mat in a.materials:
        mat.timestamp = normalize_timestamp(mat.timestamp, required=True, max_seconds=max_seconds) or "00:00"
        _cap_ai_observed(mat)

    # 4. Tasks: filter worker_ids strictly to roster, normalize timestamp
    for task in a.tasks:
        task.timestamp = normalize_timestamp(task.timestamp, required=True, max_seconds=max_seconds) or "00:00"
        kept_ids: list[str] = []
        for wid in task.worker_ids:
            if wid in valid_workers:
                if wid not in kept_ids:
                    kept_ids.append(wid)
            elif wid and wid != config.SENTINEL_NONE:
                extra_unmatched.append(wid)
        task.worker_ids = kept_ids

    # 5. Attendance: strict worker IDs + deduplicate by worker_id
    att_by_worker: dict[str, Attendance] = {}
    for att in a.attendance:
        if att.worker_id not in valid_workers:
            if att.worker_id and att.worker_id != config.SENTINEL_NONE:
                extra_unmatched.append(att.worker_id)
            continue
        att.timestamp = normalize_timestamp(att.timestamp, required=False, max_seconds=max_seconds)
        prev = att_by_worker.get(att.worker_id)
        if prev is None:
            att_by_worker[att.worker_id] = att
        else:
            prev_key = (_CONF_RANK[prev.confidence], _ts_seconds(prev.timestamp))
            curr_key = (_CONF_RANK[att.confidence], _ts_seconds(att.timestamp))
            if curr_key >= prev_key:
                att_by_worker[att.worker_id] = att
    a.attendance = list(att_by_worker.values())

    # 6. Equipment: strict equipment IDs + deduplicate (used_today=True wins)
    equip_by_id: dict[str, EquipmentUse] = {}
    for eq in a.equipment:
        if eq.equipment_id not in valid_equipment:
            continue
        eq.timestamp = normalize_timestamp(eq.timestamp, required=False, max_seconds=max_seconds)
        prev = equip_by_id.get(eq.equipment_id)
        if prev is None:
            equip_by_id[eq.equipment_id] = eq
        else:
            if (eq.used_today and not prev.used_today) or (
                eq.used_today == prev.used_today and _CONF_RANK[eq.confidence] > _CONF_RANK[prev.confidence]
            ):
                equip_by_id[eq.equipment_id] = eq
    a.equipment = list(equip_by_id.values())

    # 7. Previous defects: strict defect IDs, deduplicate, and backfill missing open defects
    prev_by_id: dict[str, PreviousDefect] = {}
    for pd in a.previous_defects:
        if pd.defect_id not in valid_defects:
            continue
        if pd.status == "not_visible":
            pd.timestamp = None
        else:
            pd.timestamp = normalize_timestamp(pd.timestamp, required=False, max_seconds=max_seconds)
        existing = prev_by_id.get(pd.defect_id)
        if existing is None or _PREV_STATUS_RANK[pd.status] > _PREV_STATUS_RANK[existing.status]:
            prev_by_id[pd.defect_id] = pd

    for open_def in ctx.open_defects:
        if open_def.id not in prev_by_id:
            prev_by_id[open_def.id] = PreviousDefect(
                defect_id=open_def.id,
                status="not_visible",
                timestamp=None,
            )
    a.previous_defects = [prev_by_id[od.id] for od in ctx.open_defects if od.id in prev_by_id]

    # 8. Unmatched names: deduplicate + attach RapidFuzz "did you mean" hints
    seen_names: set[str] = set()
    formatted_unmatched: list[str] = []
    for raw in [*a.unmatched_names, *extra_unmatched]:
        clean = _clean_name(raw)
        if not clean or clean == config.SENTINEL_NONE:
            continue
        key = clean.lower()
        if key in seen_names:
            continue
        seen_names.add(key)
        suggestions = suggest_worker_matches(clean, ctx)
        if suggestions:
            hint = ", ".join(f"{s['name']} ({s['worker_id']})" for s in suggestions)
            formatted_unmatched.append(f"{clean} (did you mean: {hint}?)")
        else:
            formatted_unmatched.append(clean)
    a.unmatched_names = formatted_unmatched

    return a
