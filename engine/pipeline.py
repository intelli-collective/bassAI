"""Real implementations (MOCK_AI=false). Owner M1.

Agents: Site Analyst -> Verifier (here), Reporter (reporter functions).
TODO(M1): wrap site_analyst and verifier as Google ADK agents with these functions as tools,
so the pipeline shows as a multi-agent workflow in the demo and submission.
"""
import json

from pydantic import ValidationError
from rapidfuzz import fuzz, process

from . import config, gemini, schema_builder
from .config import ROOT
from .models import (
    Alert, CaptureAnalysis, CaptureMedia, DayRecords, EngineError, PayRow, ProjectContext, Worker,
)
from . import mock  # merge_day reuses the simple merge until M1 replaces it

PROMPTS = ROOT / "engine" / "prompts"


# ---------- Site Analyst ----------
def _analyst_prompt(ctx: ProjectContext) -> str:
    tpl = (PROMPTS / "site_analyst.md").read_text(encoding="utf-8")
    return tpl.format(
        roster="\n".join(f"{w.id}: {w.name} ({', '.join(w.aliases)})" for w in ctx.roster),
        equipment="\n".join(f"{e.id}: {e.name}" for e in ctx.equipment) or "none",
        open_defects="\n".join(f"{d.id}: {d.description}" for d in ctx.open_defects) or "none",
        vocabulary=", ".join(ctx.vocabulary),
    )


def site_analyst(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis:
    parts = []
    if media.video_uri:
        parts.append(gemini.media_part(media.video_uri, media.mime_type))
    else:
        if media.audio_uri:
            parts.append(gemini.media_part(media.audio_uri, "audio/mp4"))
        parts += [gemini.media_part(p, "image/jpeg") for p in media.photo_uris]
    # TODO(M1): add open-defect photos as image parts so the model can compare before and after.
    parts.append("Analyse this site walkthrough.")
    raw = gemini.generate_json(config.GEMINI_MODEL, parts, schema_builder.build(ctx), _analyst_prompt(ctx))
    try:
        return CaptureAnalysis.model_validate(json.loads(raw))
    except (ValidationError, json.JSONDecodeError) as e:
        raise EngineError("schema_violation", str(e)[:500])


# ---------- Verifier ----------
def verifier(a: CaptureAnalysis, ctx: ProjectContext) -> CaptureAnalysis:
    """Deterministic checks first; LLM checks can be added as ADK tools later."""
    names = {w.id: [w.name, *w.aliases] for w in ctx.roster}
    flat = [(n, wid) for wid, ns in names.items() for n in ns]
    # Unmatched names: keep a suggestion list for the review screen ("did you mean").
    a.unmatched_names = sorted(set(a.unmatched_names))
    for n in a.unmatched_names:
        best = process.extractOne(n, [x[0] for x in flat], scorer=fuzz.WRatio)
        _ = best  # TODO(M1): expose suggestions via an extra field once C2 v1.1 adds it
    # AI-observed items never carry high confidence.
    for d in a.defects:
        if d.source == "ai_observed" and d.confidence == "high":
            d.confidence = "medium"
    return a


def analyze(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis:
    return verifier(site_analyst(media, ctx), ctx)


def merge_day(analyses: list[CaptureAnalysis]) -> CaptureAnalysis:
    # TODO(M1): semantic duplicate merge across supervisors (same zone, similar description).
    return mock.merge_day(analyses)


# ---------- Reporter ----------
def write_report(records: DayRecords, audience: str, language: str) -> str:
    system = (
        "You write construction site reports from confirmed records only. Never add facts. "
        "Never compute money. Use short sections and bullet points."
    )
    who = "the site engineer (full detail)" if audience == "engineer" else "the project owner (short summary, progress, risks)"
    lang = "Sinhala" if language == "si" else "English"
    prompt = f"Write the daily report for {who} in {lang}.\nRecords JSON:\n{records.model_dump_json(indent=2)}"
    return gemini.generate_text(config.GEMINI_MODEL, prompt, system)


def worker_message(worker: Worker, tasks: list[str], pay: PayRow | None, language: str = "si") -> str:
    # Numbers come from code; the model only words the message.
    facts = {"name": worker.name, "tasks": tasks, "days": pay.days if pay else None, "rate": pay.rate if pay else None, "amount": pay.amount if pay else None}
    system = "Write one short, polite WhatsApp message for a construction worker. Copy every number exactly. No other numbers."
    lang = "Sinhala" if language == "si" else "English"
    return gemini.generate_text(config.GEMINI_MODEL, f"Language: {lang}. Facts: {json.dumps(facts, ensure_ascii=False)}", system)


def alert_text(alert: Alert, language: str = "en") -> str:
    system = "Write one short alert line for a site engineer. Copy every number exactly."
    return gemini.generate_text(config.GEMINI_MODEL, json.dumps(alert.model_dump(), ensure_ascii=False), system)
