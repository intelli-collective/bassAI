"""C6 roles. Verifies the Firebase ID token and the caller's role on a project."""
import os

from fastapi import Depends, Header, HTTPException
from firebase_admin import auth as fb_auth

from .db import app, project_ref

BYPASS = os.getenv("DEV_AUTH_BYPASS", "false").lower() == "true"


def current_uid(authorization: str = Header(default="")) -> str:
    if BYPASS:
        return "dev"
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "missing token")
    app()
    try:
        return fb_auth.verify_id_token(authorization.removeprefix("Bearer "))["uid"]
    except Exception:
        raise HTTPException(401, "invalid token")


def role_on(pid: str, uid: str) -> str | None:
    if BYPASS:
        return "admin"
    snap = project_ref(pid).get()
    return (snap.to_dict() or {}).get("members", {}).get(uid) if snap.exists else None


def require(pid: str, uid: str, *allowed: str) -> str:
    role = role_on(pid, uid)
    if role is None or (role != "admin" and role not in allowed):
        raise HTTPException(403, f"role {role} not allowed")
    return role


UidDep = Depends(current_uid)
