"""Real implementations (MOCK_AI=false). Owner M1.

Agents: Site Analyst -> Verifier (here and in engine/agents/). Reporter functions live in engine/reporter/ (M4).
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

from pydantic import ValidationError

from . import config, gemini, merger, schema_builder, verifier as verifier_mod
from .config import ROOT
from .models import CaptureAnalysis, CaptureMedia, EngineError, ProjectContext

logger = logging.getLogger(__name__)

PROMPTS = ROOT / "engine" / "prompts"


def _infer_image_mime(uri: str) -> str:
    ext = Path(uri.split("?")[0]).suffix.lower()
    if ext == ".png":
        return "image/png"
    if ext == ".webp":
        return "image/webp"
    return "image/jpeg"


def _infer_audio_mime(uri: str) -> str:
    ext = Path(uri.split("?")[0]).suffix.lower()
    if ext == ".mp3":
        return "audio/mpeg"
    if ext == ".wav":
        return "audio/wav"
    if ext == ".ogg":
        return "audio/ogg"
    return "audio/mp4"


def _infer_video_mime(uri: str, declared: str) -> str:
    if declared != "video/mp4":
        return declared
    ext = Path(uri.split("?")[0]).suffix.lower()
    if ext == ".mov":
        return "video/quicktime"
    if ext == ".webm":
        return "video/webm"
    return declared


# ---------- Site Analyst ----------
def _analyst_prompt(ctx: ProjectContext) -> str:
    tpl = (PROMPTS / "site_analyst.md").read_text(encoding="utf-8")
    zone_name = next((z.name for z in ctx.zones if z.id == ctx.zone_id), ctx.zone_id)
    roster_lines = [
        f"{w.id}: {w.name} ({', '.join(w.aliases) if w.aliases else 'no aliases'})"
        for w in ctx.roster
    ]
    return tpl.format(
        zone_id=ctx.zone_id,
        zone_name=zone_name,
        roster="\n".join(roster_lines) or "none",
        equipment="\n".join(f"{e.id}: {e.name}" for e in ctx.equipment) or "none",
        open_defects="\n".join(f"{d.id}: {d.description}" for d in ctx.open_defects) or "none",
        vocabulary=", ".join(ctx.vocabulary) or "none",
    )


def _resolve_media_uri(uri: str) -> str:
    """Resolve Firestore Storage object paths (projects/...) to gs:// when bucket is configured."""
    if uri.startswith("gs://") or Path(uri).exists():
        return uri
    if config.GEMINI_BACKEND == "vertex" and config.FIREBASE_STORAGE_BUCKET and "/" in uri:
        return f"gs://{config.FIREBASE_STORAGE_BUCKET}/{uri.lstrip('/')}"
    return uri


def _build_media_parts(media: CaptureMedia, ctx: ProjectContext) -> list:
    if not media.video_uri and not media.audio_uri and not media.photo_uris:
        raise EngineError("invalid_media", "CaptureMedia must provide video_uri or audio_uri/photo_uris")

    parts: list = []

    # Attach open-defect reference photos first for visual before/after comparison.
    for defect in ctx.open_defects:
        if not defect.photo_uri:
            continue
        try:
            resolved_uri = _resolve_media_uri(defect.photo_uri)
            photo_part = gemini.media_part(resolved_uri, _infer_image_mime(resolved_uri))
            parts.append(f"Reference BEFORE photo for open defect {defect.id} ({defect.description}):")
            parts.append(photo_part)
        except Exception as exc:
            logger.warning("Skipping before-photo for %s (%s): %s", defect.id, defect.photo_uri, exc)

    if media.video_uri:
        resolved_video = _resolve_media_uri(media.video_uri)
        parts.append("Supervisor walkthrough video to analyze:")
        parts.append(gemini.media_part(resolved_video, _infer_video_mime(resolved_video, media.mime_type)))
        parts.append("Analyze this site walkthrough video and return CaptureAnalysis JSON.")
    else:
        if media.audio_uri:
            resolved_audio = _resolve_media_uri(media.audio_uri)
            parts.append("Supervisor walkthrough audio note:")
            parts.append(gemini.media_part(resolved_audio, _infer_audio_mime(resolved_audio)))
        for idx, photo_uri in enumerate(media.photo_uris, start=1):
            resolved_photo = _resolve_media_uri(photo_uri)
            parts.append(f"Walkthrough Photo {idx}:")
            parts.append(gemini.media_part(resolved_photo, _infer_image_mime(resolved_photo)))
        parts.append("Analyze this walkthrough audio and photos and return CaptureAnalysis JSON.")

    return parts


def site_analyst(media: CaptureMedia, ctx: ProjectContext, *, model: str | None = None) -> CaptureAnalysis:
    """Analyze site walkthrough media with Gemini into a validated CaptureAnalysis."""
    parts = _build_media_parts(media, ctx)
    schema = schema_builder.build(ctx)
    system = _analyst_prompt(ctx)
    primary_model = model or config.GEMINI_MODEL

    try:
        raw = gemini.generate_json(primary_model, parts, schema, system)
    except EngineError as busy:
        # 503 "high demand" and timeouts map to `timeout`; one model being overloaded shouldn't fail the walk.
        hard = config.GEMINI_MODEL_HARD
        if busy.code != "timeout" or model is not None or not hard or hard == primary_model:
            raise
        logger.warning("Primary model %s unavailable (%s); retrying with %s", primary_model, busy.message[:200], hard)
        primary_model = hard
        raw = gemini.generate_json(primary_model, parts, schema, system)
    try:
        return CaptureAnalysis.model_validate(json.loads(gemini.strip_json_fences(raw)))
    except (ValidationError, json.JSONDecodeError) as first_err:
        if model is None and config.GEMINI_MODEL_HARD and config.GEMINI_MODEL_HARD != primary_model:
            logger.warning(
                "Primary model %s returned invalid schema (%s); retrying with %s",
                primary_model,
                first_err,
                config.GEMINI_MODEL_HARD,
            )
            raw_hard = gemini.generate_json(config.GEMINI_MODEL_HARD, parts, schema, system)
            try:
                return CaptureAnalysis.model_validate(json.loads(gemini.strip_json_fences(raw_hard)))
            except (ValidationError, json.JSONDecodeError) as second_err:
                raise EngineError("schema_violation", str(second_err)[:500]) from second_err
        raise EngineError("schema_violation", str(first_err)[:500]) from first_err


def _probe_video_duration_seconds(video_uri: str | None) -> int | None:
    """Return integer duration in seconds for local video files, or None if unavailable."""
    if not video_uri or video_uri.startswith("gs://"):
        return None
    path = Path(video_uri)
    if not path.is_file():
        return None
    try:
        import cv2

        cap = cv2.VideoCapture(str(path))
        try:
            fps = cap.get(cv2.CAP_PROP_FPS)
            frames = cap.get(cv2.CAP_PROP_FRAME_COUNT)
            if fps > 0 and frames > 0:
                return max(1, int(round(frames / fps)))
        finally:
            cap.release()
    except Exception:
        return None
    return None


# ---------- Verifier ----------
def verifier(
    analysis: CaptureAnalysis,
    ctx: ProjectContext,
    *,
    max_seconds: int | None = None,
) -> CaptureAnalysis:
    """Apply deterministic ID, Responsible AI, defect-memory, and fuzzy name checks."""
    return verifier_mod.verify_analysis(analysis, ctx, max_seconds=max_seconds)


def analyze_direct(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis:
    """Direct two-step pipeline without ADK wrapper."""
    max_seconds = _probe_video_duration_seconds(media.video_uri)
    return verifier(site_analyst(media, ctx), ctx, max_seconds=max_seconds)


def analyze(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis:
    """Run Site Analyst -> Verifier (via ADK orchestration when enabled, with direct fallback)."""
    max_seconds = _probe_video_duration_seconds(media.video_uri)
    if config.USE_ADK:
        try:
            from .agents import run_pipeline as adk_run_pipeline

            out = adk_run_pipeline(media, ctx)
            return verifier(out, ctx, max_seconds=max_seconds) if max_seconds is not None else out
        except EngineError:
            raise
        except Exception as exc:
            logger.warning("ADK orchestration failed (%s); falling back to direct pipeline", exc)
    return analyze_direct(media, ctx)


def merge_day(analyses: list[CaptureAnalysis]) -> CaptureAnalysis:
    """Merge multiple supervisor captures from one day across zones."""
    return merger.merge_day(analyses, use_llm=True)


# ---------- Reporter (owned by M4, lives in engine/reporter/) ----------
from .reporter import alert_text, worker_message, write_report  # noqa: E402,F401
