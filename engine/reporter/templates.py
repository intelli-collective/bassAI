"""Code-written fallbacks for the Reporter (S4, owner M4).

Used when Gemini fails or invents a number. Plain, correct and boring on purpose.
"""
from __future__ import annotations

from ..models import Alert, DayRecords, PayRow, Worker
from .guard import fmt_days

LABELS = {
    "en": {
        "title": "Site diary", "summary": "Owner summary", "work": "Work done", "defects": "Defects",
        "previous": "Earlier defects", "attendance": "Attendance", "materials": "Materials",
        "equipment": "Equipment", "tasks": "Next tasks", "new": "NEW", "ai": "AI noticed, confirmed",
        "full_day": "full day", "half_day": "half day", "absent": "absent",
        "fixed": "fixed", "not_fixed": "not fixed yet", "not_visible": "not visible in today's video",
        "used": "used today", "unused": "not used today", "assigned": "assigned to", "due": "due",
        "none": "Nothing recorded.", "roster": "workers recorded",
    },
    "si": {
        "title": "දෛනික වාර්තාව", "summary": "හිමිකරුට සාරාංශය", "work": "කළ වැඩ", "defects": "දෝෂ",
        "previous": "පෙර දෝෂ", "attendance": "පැමිණීම", "materials": "ද්‍රව්‍ය",
        "equipment": "උපකරණ", "tasks": "ඊළඟ වැඩ", "new": "අලුත්", "ai": "AI දුටු, තහවුරු කළ",
        "full_day": "සම්පූර්ණ දින", "half_day": "අර්ධ දින", "absent": "නොපැමිණි",
        "fixed": "අලුත්වැඩියා කළා", "not_fixed": "තවම අලුත්වැඩියා කර නැත", "not_visible": "අද වීඩියෝවේ නොපෙනුණි",
        "used": "අද භාවිතා කළා", "unused": "අද භාවිතා නොකළා", "assigned": "භාරදුන්නේ", "due": "කල් දිනය",
        "none": "කිසිවක් සටහන් වී නැත.", "roster": "සේවකයින් සටහන් විය",
    },
}


def attendance_counts(records: DayRecords) -> dict[str, int]:
    counts = {"full_day": 0, "half_day": 0, "absent": 0}
    for a in records.analysis.attendance:
        counts[a.status] += 1
    return counts


def render_report(records: DayRecords, audience: str, language: str) -> str:
    L = LABELS.get(language, LABELS["en"])
    a = records.analysis
    name = lambda wid: records.worker_names.get(wid or "", wid or "")  # noqa: E731
    equip = lambda eid: records.equipment_names.get(eid, eid)  # noqa: E731
    title = L["title"] if audience == "engineer" else L["summary"]
    out = [f"# {title} · {records.project_name} · {records.date}", ""]

    def section(heading: str, lines: list[str]) -> None:
        out.extend([f"## {heading}", *(lines or [L["none"]]), ""])

    section(L["work"], [f"- {w.description}" for w in a.work_done])

    defect_lines = []
    for d in a.defects:
        tag = L["ai"] if d.source == "ai_observed" else L["new"]
        extra = ""
        if audience == "engineer" and d.assigned_worker_id:
            extra += f" — {L['assigned']} {name(d.assigned_worker_id)}"
        if d.due:
            extra += f" ({L['due']}: {d.due})"
        defect_lines.append(f"- {tag}: {d.description}{extra}")
    section(L["defects"], defect_lines)

    if a.previous_defects:
        section(L["previous"], [f"- {p.defect_id}: {L[p.status]}" for p in a.previous_defects])

    c = attendance_counts(records)
    att = [f"- {len(a.attendance)} {L['roster']}: {c['full_day']} {L['full_day']}, "
           f"{c['half_day']} {L['half_day']}, {c['absent']} {L['absent']}."] if a.attendance else []
    if audience == "engineer":
        att += [f"  - {name(x.worker_id)}: {L[x.status]}" for x in a.attendance]
    section(L["attendance"], att)

    section(L["materials"], [f"- {m.name}: {m.status.replace('_', ' ')}" + (f" ({m.quantity})" if m.quantity else "")
                             for m in a.materials])
    section(L["equipment"], [f"- {equip(e.equipment_id)}: {L['used'] if e.used_today else L['unused']}"
                             for e in a.equipment])
    if audience == "engineer":
        section(L["tasks"], [f"- {t.description}" + (f" — {', '.join(name(w) for w in t.worker_ids)}" if t.worker_ids else "")
                             + (f" ({L['due']}: {t.due})" if t.due else "") for t in a.tasks])
    return "\n".join(out).rstrip() + "\n"


def render_worker_message(worker: Worker, tasks: list[str], pay: PayRow | None, language: str) -> str:
    if language == "si":
        parts = [f"{worker.name},"]
        if pay:
            parts.append(f"මේ සතියේ ඔබගේ වැඩ දින: {fmt_days(pay.days)}. දෛනික වැටුප රු. {pay.rate:,}. මුළු මුදල රු. {pay.amount:,}.")
        if tasks:
            parts.append(f"ඊළඟ වැඩ: {'; '.join(tasks)}.")
        return " ".join(parts)
    parts = [f"{worker.name},"]
    if pay:
        parts.append(f"this week you worked {fmt_days(pay.days)} {'day' if pay.days == 1 else 'days'} at Rs. {pay.rate:,} a day. Total: Rs. {pay.amount:,}.")
    if tasks:
        parts.append(f"Next: {'; '.join(tasks)}.")
    return " ".join(parts)


def render_alert(alert: Alert, language: str) -> str:
    f = alert.facts
    name, days, cost = f.get("name", alert.ref_id), f.get("idle_days", "?"), int(f.get("cost_lkr", 0) or 0)
    if language == "si":
        return f"{name} දින {days}ක් භාවිතා කර නැත. කුලියට රු. {cost:,} ගෙවිලා ඇත."
    return f"{name} has not been used for {days} days. Idle rent so far: Rs. {cost:,}."


def render_decisions(facts: dict, language: str) -> list[str]:
    """Code-written owner suggestions from the same facts the AI sees. At most 3, most urgent first."""
    si = language == "si"
    out: list[str] = []
    for m in facts.get("milestones_late", [])[:1]:
        out.append(f"{m['name']}: නියමිත දිනය {m['due']} පසු වී ඇත. ඉංජිනේරු සමඟ යථා තත්ත්වයට පත් කිරීමේ සැලැස්මක් සාකච්ඡා කරන්න."
                   if si else f"{m['name']} is past its due date ({m['due']}). Ask the engineer for a recovery plan.")
    for e in facts.get("idle_equipment", [])[:1]:
        out.append(f"{e['name']} දින {e['idle_days']}ක් භාවිතා නොකළා (රු. {e['cost_lkr']:,}). ආපසු දීම සලකා බලන්න."
                   if si else f"Consider returning the {e['name']}: unused for {e['idle_days']} days, Rs. {e['cost_lkr']:,} of rent so far.")
    short = [m["name"] for m in facts.get("materials_short", [])]
    if short:
        out.append(f"{', '.join(short)} අවසන් වෙමින් පවතී. ඇණවුම අනුමත කරන්න." if si
                   else f"Approve an order for {', '.join(short)} so work does not stop.")
    if facts.get("open_defects", 0) and len(out) < 3:
        n = facts["open_defects"]
        out.append(f"විවෘත දෝෂ {n}ක් ඇත. අලුත්වැඩියා දින ඉල්ලන්න." if si
                   else f"Ask for repair dates for the {n} open defect{'s' if n != 1 else ''}.")
    return out[:3] or (["අවධානය අවශ්‍ය කිසිවක් නැත."] if si else ["Nothing needs your decision today."])
