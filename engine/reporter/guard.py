"""Number guard for the Reporter (S4, owner M4).

Gemini only *words* the outputs. Every number in its text must already exist in the
facts we gave it (counts, days, rates, amounts, dates, IDs). If a number is new,
we retry once, then fall back to text written by code. Money never comes from the model.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Callable, Iterable

from ..models import EngineError

log = logging.getLogger(__name__)

# "17,500" or "4.5" or "08". Comma groups must be thousands, so "1,2" is two numbers.
_NUM = re.compile(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?")
# Markdown list numbers ("1. ", "2) ") are layout, not facts.
_LIST_MARKER = re.compile(r"^\s*\d+[.)]\s", re.MULTILINE)


def _norm(raw: str) -> str:
    value = float(raw.replace(",", ""))
    return str(int(value)) if value.is_integer() else f"{value:g}"


def numbers_in(text: str) -> set[str]:
    """All numbers in a text, normalised ("17,500" -> "17500", "5.0" -> "5", "08" -> "8")."""
    return {_norm(m) for m in _NUM.findall(_LIST_MARKER.sub("", text))}


def allowed_numbers(*facts: object) -> set[str]:
    """Every number that appears anywhere in the facts (dicts, lists, models or strings)."""
    out: set[str] = set()
    for f in facts:
        if hasattr(f, "model_dump"):
            f = f.model_dump()
        text = f if isinstance(f, str) else json.dumps(f, ensure_ascii=False, default=str)
        out |= numbers_in(text)
    return out


def unknown_numbers(text: str, allowed: set[str]) -> list[str]:
    return sorted(numbers_in(text) - allowed)


def guarded(generate: Callable[[str], str], prompt: str, allowed: set[str],
            fallback: Callable[[], str], attempts: int = 2) -> str:
    """Ask the model, check every number, retry once with feedback, else use the code fallback.

    Also falls back if Gemini itself fails (quota, timeout), so the demo never breaks.
    """
    ask = prompt
    for attempt in range(1, attempts + 1):
        try:
            text = generate(ask).strip()
        except EngineError as e:
            log.warning("reporter: Gemini failed (%s); using code fallback", e)
            return fallback()
        bad = unknown_numbers(text, allowed)
        if not bad:
            return text
        log.warning("reporter: attempt %d had numbers not in the facts: %s", attempt, bad)
        ask = (f"{prompt}\n\nYour last answer used numbers that are not in the facts: {', '.join(bad)}. "
               "Write it again using only numbers that appear in the facts.")
    return fallback()


def fmt_days(days: float) -> str:
    return str(int(days)) if float(days).is_integer() else f"{days:g}"


def join(items: Iterable[str], sep: str = "; ") -> str:
    return sep.join(i for i in items if i)
