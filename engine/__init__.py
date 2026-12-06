"""C1: the only public interface of the AI engine (owner M1).

Callers import only these names. With MOCK_AI=true, every function returns fixtures.
"""
from .config import MOCK_AI
from .models import (
    Alert, CaptureAnalysis, CaptureMedia, DayRecords, EngineError, PayRow, ProjectContext, Worker,
)

if MOCK_AI:
    from . import mock as _impl
else:
    from . import pipeline as _impl

__all__ = ["analyze", "merge_day", "write_report", "worker_message", "alert_text", "EngineError", "MOCK_AI"]


def analyze(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis:
    return _impl.analyze(media, ctx)


def merge_day(analyses: list[CaptureAnalysis]) -> CaptureAnalysis:
    return _impl.merge_day(analyses)


def write_report(records: DayRecords, audience: str = "engineer", language: str = "en") -> str:
    return _impl.write_report(records, audience, language)


def worker_message(worker: Worker, tasks: list[str], pay: PayRow | None, language: str = "si") -> str:
    return _impl.worker_message(worker, tasks, pay, language)


def alert_text(alert: Alert, language: str = "en") -> str:
    return _impl.alert_text(alert, language)
