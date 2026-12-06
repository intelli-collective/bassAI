"""MOCK_AI=true implementations: fixtures only, no Gemini calls."""
import json

from .config import FIXTURES
from .models import Alert, CaptureAnalysis, CaptureMedia, DayRecords, PayRow, ProjectContext, Worker


def analyze(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis:
    name = "analysis_z02_sup2.json" if ctx.zone_id == "Z-02" else "analysis_z01_sup1.json"
    data = json.loads((FIXTURES / name).read_text(encoding="utf-8"))
    data["zone_id"] = ctx.zone_id
    return CaptureAnalysis.model_validate(data)


def merge_day(analyses: list[CaptureAnalysis]) -> CaptureAnalysis:
    if not analyses:
        return CaptureAnalysis(zone_id="ALL")
    merged = CaptureAnalysis(zone_id="ALL")
    seen_defects: set[str] = set()
    for a in analyses:
        merged.work_done += a.work_done
        for d in a.defects:
            key = d.description.lower().strip()
            if key not in seen_defects:
                seen_defects.add(key)
                merged.defects.append(d)
        merged.previous_defects += a.previous_defects
        merged.attendance += a.attendance
        merged.materials += a.materials
        merged.equipment += a.equipment
        merged.tasks += a.tasks
        merged.unmatched_names += a.unmatched_names
    return merged


def write_report(records: DayRecords, audience: str, language: str) -> str:
    return (FIXTURES / "report_engineer_en.md").read_text(encoding="utf-8")


def worker_message(worker: Worker, tasks: list[str], pay: PayRow | None, language: str = "si") -> str:
    if language == "si":
        return (FIXTURES / "worker_message_si.txt").read_text(encoding="utf-8").strip()
    days = pay.days if pay else 0
    amount = pay.amount if pay else 0
    return f"{worker.name}, this week: {days} days, Rs. {amount:,}. Tomorrow: {'; '.join(tasks) or 'see supervisor'}."


def alert_text(alert: Alert, language: str = "en") -> str:
    f = alert.facts
    return f"{f.get('name', alert.ref_id)} unused {f.get('idle_days', '?')} days, costing Rs. {f.get('cost_lkr', 0):,}."
