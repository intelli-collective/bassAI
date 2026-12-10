"""Create the demo sign-in accounts in the Firebase Auth emulator, then seed the demo project.

Local only: refuses to run unless the Auth and Firestore emulator hosts are set and the
project ID starts with "demo-", so it can never create accounts in a real project.

Usage (with `firebase emulators:start --project demo-sitesync` running):
    python scripts/emulator_setup.py
Every account uses the password below. Safe to run again: existing accounts are kept.
"""
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from firebase_admin import auth

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

PASSWORD = "sitesync-demo"
NAMES = {
    "admin@demo.test": "Demo Admin",
    "engineer@demo.test": "Demo Engineer",
    "supervisor1@demo.test": "Demo Supervisor 1",
    "supervisor2@demo.test": "Demo Supervisor 2",
    "owner@demo.test": "Demo Owner",
}


def main():
    load_dotenv()
    project = os.getenv("GOOGLE_CLOUD_PROJECT", "")
    missing = [k for k in ("FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST") if not os.getenv(k)]
    if missing or not project.startswith("demo-"):
        raise SystemExit("Emulator only: set GOOGLE_CLOUD_PROJECT=demo-..., FIREBASE_AUTH_EMULATOR_HOST "
                         "and FIRESTORE_EMULATOR_HOST in .env (see .env.emulator.example).")

    from api.common.db import app, db, project_ref  # noqa: E402
    from scripts.seed import demo_uids, seed_project  # noqa: E402

    app()
    seed = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))
    for member in seed["members"]:
        email = member["email"]
        try:
            auth.get_user_by_email(email)
            print(f"  exists   {email}")
        except auth.UserNotFoundError:
            auth.create_user(email=email, password=PASSWORD, display_name=NAMES.get(email), email_verified=True)
            print(f"  created  {email}  ({member['role']})")

    uids = demo_uids(seed, {})
    p = project_ref(seed["projectId"])
    seed_project(db().transaction(), p, seed, uids)
    print(f"Seeded project {p.id}. Sign in with any account above, password: {PASSWORD}")


if __name__ == "__main__":
    main()
