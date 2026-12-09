"""Reporter agent (S4, owner M4): report, WhatsApp and alert wording.

Inside engine/ so that only engine code calls Gemini. Flow for every output:
  facts computed by code -> Gemini words them -> number guard checks every number
  -> retry once with feedback -> code-written fallback (templates.py).
Numbers always come from code; the model only words them. Mock versions stay in engine/mock.py (M1).
"""
from __future__ import annotations

import json

from .. import config, gemini
from ..models import Alert, DayRecords, PayRow, Worker
from . import templates
from .guard import allowed_numbers, guarded

_LANG = {"si": "Sinhala (simple, everyday words a site worker understands)", "en": "English"}


def _ask(system: str):
    return lambda prompt: gemini.generate_text(config.GEMINI_MODEL, prompt, system, temperature=0.3)


def _strip(value, keys: set[str]):
    """Drop video timestamps etc.: the report never needs them, and their digits would weaken the number guard."""
    if isinstance(value, dict):
        return {k: _strip(v, keys) for k, v in value.items() if k not in keys}
    if isinstance(value, list):
        return [_strip(v, keys) for v in value]
    return value


def report_facts(records: DayRecords) -> dict:
    """Everything the model may say, including counts computed here (never by the model)."""
    a = records.analysis
    counts = templates.attendance_counts(records)
    return {
        "project": records.project_name,
        "date": records.date,
        "counts": {
            "workers_recorded": len(a.attendance), **counts,
            "new_defects": sum(d.source == "supervisor_said" for d in a.defects),
            "ai_noticed_defects": sum(d.source == "ai_observed" for d in a.defects),
            "earlier_defects_fixed": sum(p.status == "fixed" for p in a.previous_defects),
            "open_tasks": len(a.tasks),
        },
        "records": _strip(a.model_dump(exclude={"unmatched_names"}), {"timestamp", "confidence"}),
        "worker_names": records.worker_names,
        "equipment_names": records.equipment_names,
    }


def write_report(records: DayRecords, audience: str, language: str) -> str:
    system = (
        "You write construction site daily reports from CONFIRMED records only. "
        "Never add facts, never guess, never compute anything: every number you write must appear in the facts "
        "(use the 'counts' block for totals). Use Markdown: one '# ' title, '## ' sections, short bullet points. "
        "Label defects with source 'ai_observed' as 'AI noticed, confirmed'. "
        "Never link an AI-noticed safety issue to a named worker. Use worker and equipment names, not IDs."
    )
    if audience == "engineer":
        who = ("the site engineer: full detail. Sections: Work done, Defects, Earlier defects, Attendance "
               "(counts plus each worker), Materials, Equipment, Next tasks.")
    else:
        who = ("the project owner: a short summary for a busy reader. Sections: Progress, Problems and risks, "
               "Attendance (counts only, no names), Materials and equipment. No worker pay, no worker names.")
    facts = report_facts(records)
    if audience != "engineer":
        facts.pop("worker_names")  # the owner view never names workers
    prompt = (f"Write the daily report for {who}\nLanguage: {_LANG.get(language, 'English')}. "
              f"Keep IDs like D-001 as they are.\nFacts JSON:\n{json.dumps(facts, ensure_ascii=False, indent=1)}")
    return guarded(_ask(system), prompt, allowed_numbers(facts),
                   lambda: templates.render_report(records, audience, language))


def worker_message(worker: Worker, tasks: list[str], pay: PayRow | None, language: str = "si") -> str:
    facts = {"name": worker.name, "tasks": tasks,
             "days_worked": pay.days if pay else None, "daily_rate_lkr": pay.rate if pay else None,
             "total_pay_lkr": pay.amount if pay else None}
    system = ("Write one short, polite WhatsApp message (2 to 4 sentences) to a construction worker. "
              "Greet them by name, state this week's days worked, daily rate and total pay, then their next tasks. "
              "Copy every number exactly as given. Write money as 'Rs.' (English) or 'රු.' (Sinhala). "
              "No other numbers, no emojis, no sign-off name.")
    prompt = f"Language: {_LANG.get(language, 'English')}.\nFacts: {json.dumps(facts, ensure_ascii=False)}"
    return guarded(_ask(system), prompt, allowed_numbers(facts),
                   lambda: templates.render_worker_message(worker, tasks, pay, language))


def alert_text(alert: Alert, language: str = "en") -> str:
    system = ("Write one short alert line for a site engineer about rented equipment that is not being used. "
              "Copy every number exactly. Mention the money wasted. No other numbers.")
    facts = alert.model_dump()
    prompt = f"Language: {_LANG.get(language, 'English')}.\nFacts: {json.dumps(facts, ensure_ascii=False)}"
    return guarded(_ask(system), prompt, allowed_numbers(facts),
                   lambda: templates.render_alert(alert, language))


def owner_decisions(facts: dict, language: str = "en") -> list[str]:
    """2-3 suggested actions for the owner, grounded only in code-computed facts (S4 addition).

    Same guard as every Reporter output: any number not in the facts -> retry once -> code template.
    In MOCK_AI mode the template is used directly (no Gemini call).
    """
    fallback = lambda: templates.render_decisions(facts, language)  # noqa: E731
    if config.MOCK_AI:
        return fallback()
    system = ("You advise the owner of a construction project. From the facts only, write 2 or 3 short suggested "
              "actions, most urgent first, one per line starting with '- '. Each line names a concrete decision "
              "(approve an order, return idle rented equipment, ask for a recovery plan or repair date). "
              "Never invent facts; copy every number exactly; never blame or name individual workers.")
    prompt = f"Language: {_LANG.get(language, 'English')}.\nFacts JSON:\n{json.dumps(facts, ensure_ascii=False)}"
    text = guarded(_ask(system), prompt, allowed_numbers(facts), lambda: "\n".join(f"- {x}" for x in fallback()))
    lines = [ln.strip().lstrip("-•* ").strip() for ln in text.splitlines() if ln.strip()]
    return [ln for ln in lines if ln][:3] or fallback()
