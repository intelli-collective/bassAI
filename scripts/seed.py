"""Load demo setup into Firestore without overwriting existing site records.

Usage: python scripts/seed.py [--uid-map uids.json]
uids.json maps seed emails to Firebase Auth UIDs. Unmapped emails are looked up
in Firebase Auth. Use a demo-* project and Firebase emulator hosts for local testing.
"""
import argparse
import json
import sys
from pathlib import Path

from dotenv import load_dotenv
from firebase_admin import auth, firestore

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api.common import audit  # noqa: E402
from api.common.db import app, db, project_ref  # noqa: E402


def demo_uids(seed, uid_map):
    app()
    uids = {}
    for member in seed["members"]:
        email = member["email"]
        uid = uid_map.get(email)
        if not uid:
            try:
                uid = auth.get_user_by_email(email).uid
            except auth.UserNotFoundError as exc:
                raise SystemExit(f"Create the Firebase Auth account for {email} or supply its UID in --uid-map.") from exc
        if not isinstance(uid, str) or uid in uids.values():
            raise SystemExit(f"Provide a distinct Firebase Auth UID for {email}.")
        uids[email] = uid
    return uids


@firestore.transactional
def seed_project(transaction, p, seed, uids):
    existing_project = p.get(transaction=transaction).to_dict()
    if existing_project is not None:
        # Translate email keys used by older seeds while keeping the current roles.
        members = existing_project.get("members", {}).copy()
        for email, uid in uids.items():
            if email in members and email != uid:
                members.setdefault(uid, members.pop(email))
        project_update = {
            "members": members,
            "vocabulary": existing_project.get("vocabulary", seed["vocabulary"]),
            "createdAt": existing_project.get("createdAt", firestore.SERVER_TIMESTAMP),
        }
    else:
        members = {uids[member["email"]]: member["role"] for member in seed["members"]}
        project_update = {**seed["project"], "members": members, "vocabulary": seed["vocabulary"],
                          "createdAt": firestore.SERVER_TIMESTAMP}

    collections = {
        "zones": [(z["id"], {"name": z["name"], "qrValue": f"baas:{p.id}:{z['id']}"}) for z in seed["zones"]],
        "workers": [(w["id"], {**w, "active": True}) for w in seed["workers"]],
        "equipment": [(e["id"], e) for e in seed["equipment"]],
        "defects": [(d["id"], {**d, "photos": [], "fixedAt": None, "assignedWorkerId": None}) for d in seed["defects"]],
    }
    missing = []
    for collection, documents in collections.items():
        for key, document in documents:
            ref = p.collection(collection).document(key)
            if not ref.get(transaction=transaction).exists:
                missing.append((ref, {k: v for k, v in document.items() if k != "id"}))

    if existing_project is None:
        transaction.create(p, project_update)
    else:
        transaction.update(p, project_update)
    for ref, document in missing:
        transaction.create(ref, document)
        if ref.parent.id == "defects":
            audit.log(p.id, "seed", "seed:defect", f"defects/{ref.id}", None, document, writer=transaction)


def main():
    load_dotenv()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--uid-map", type=Path)
    args = parser.parse_args()
    seed = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))
    uid_map = json.loads(args.uid_map.read_text(encoding="utf-8")) if args.uid_map else {}
    uids = demo_uids(seed, uid_map)
    p = project_ref(seed["projectId"])
    seed_project(db().transaction(), p, seed, uids)
    print(f"Seeded project {p.id}")


if __name__ == "__main__":
    main()
