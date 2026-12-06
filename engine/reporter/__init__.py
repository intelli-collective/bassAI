"""Reporter agent (S4, owner M4): report, WhatsApp and alert wording.

Inside engine/ so that only engine code calls Gemini. Numbers always come from code; the model only words them.
Mock versions stay in engine/mock.py.
TODO(M4): wrap as an ADK agent with tools over confirmed records.
"""
import json

from .. import config, gemini
from ..models import Alert, DayRecords, PayRow, Worker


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
