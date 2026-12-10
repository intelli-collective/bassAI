"""Local development only: create the demo accounts in the Firebase Auth emulator, then seed.

Usage (with the emulators running and .env pointing at them):
    python scripts/dev_emulator_setup.py [--password demo1234]

Refuses to run unless every Firebase host points at an emulator and the project
ID starts with `demo-`, so it can never touch a real Firebase project.
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
REQUIRED = ("FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "STORAGE_EMULATOR_HOST")


def main():
    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--password", default="demo1234", help="password for every demo account (default: demo1234)")
    args = parser.parse_args()

    missing = [name for name in REQUIRED if not os.getenv(name)]
    project = os.getenv("GOOGLE_CLOUD_PROJECT", "")
    if missing or not project.startswith("demo-"):
        raise SystemExit(f"Emulators only. Set {', '.join(missing) or 'GOOGLE_CLOUD_PROJECT=demo-...'} in .env first.")

    from firebase_admin import auth
    from api.common.db import app

    app()
    seed = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))
    for member in seed["members"]:
        email = member["email"]
        try:
            auth.get_user_by_email(email)
            print(f"exists   {email}")
        except auth.UserNotFoundError:
            auth.create_user(email=email, password=args.password, email_verified=True)
            print(f"created  {email} ({member['role']})")

    subprocess.run([sys.executable, str(ROOT / "scripts" / "seed.py")], check=True)
    print(f"\nDone. Sign in at http://localhost:5173 with any account above and password {args.password}.")


if __name__ == "__main__":
    main()
