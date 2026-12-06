"""Audit log helper (owner M3). Every route that changes an official record calls log()."""
from datetime import datetime, timezone

from .db import project_ref


def log(pid: str, actor_uid: str, action: str, target: str, before=None, after=None) -> None:
    project_ref(pid).collection("auditLog").add({
        "actorUid": actor_uid, "action": action, "target": target,
        "before": before, "after": after, "at": datetime.now(timezone.utc),
    })
