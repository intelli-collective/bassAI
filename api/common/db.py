"""Firebase Admin init (shared, add-only). Firestore client and Storage bucket."""
import os
from functools import lru_cache

import firebase_admin
from firebase_admin import firestore, storage


@lru_cache(maxsize=1)
def app():
    if not firebase_admin._apps:
        opts = {"storageBucket": os.getenv("FIREBASE_STORAGE_BUCKET")} if os.getenv("FIREBASE_STORAGE_BUCKET") else None
        firebase_admin.initialize_app(options=opts)
    return firebase_admin.get_app()


def db():
    app()
    return firestore.client()


def bucket():
    app()
    return storage.bucket()


def project_ref(pid: str):
    return db().collection("projects").document(pid)


def ok(data=None):
    return {"ok": True, "data": data, "error": None}


def err(code: str, message: str):
    return {"ok": False, "data": None, "error": {"code": code, "message": message}}
