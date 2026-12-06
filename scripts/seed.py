"""Load contracts/seed/demo-project.json into Firestore (owner M3).

Usage: python scripts/seed.py [--uid-map uids.json]
uids.json maps seed emails to Firebase Auth UIDs, e.g. {"admin@demo.test": "abc123"}.
Works against the emulator when FIRESTORE_EMULATOR_HOST is set.
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api.common.db import project_ref  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--uid-map", default=None)
    args = ap.parse_args()
    seed = json.loads((ROOT / "contracts" / "seed" / "demo-project.json").read_text(encoding="utf-8"))
    uid_map = json.loads(Path(args.uid_map).read_text()) if args.uid_map else {}
    pid = seed["projectId"]
    p = project_ref(pid)
    members = {uid_map.get(m["email"], m["email"]): m["role"] for m in seed["members"]}
    p.set({**seed["project"], "members": members, "vocabulary": seed["vocabulary"]})
    for z in seed["zones"]:
        p.collection("zones").document(z["id"]).set({"name": z["name"], "qrValue": f"baas:{pid}:{z['id']}"})
    for w in seed["workers"]:
        p.collection("workers").document(w["id"]).set({k: v for k, v in w.items() if k != "id"} | {"active": True})
    for e in seed["equipment"]:
        p.collection("equipment").document(e["id"]).set({k: v for k, v in e.items() if k != "id"})
    for d in seed["defects"]:
        p.collection("defects").document(d["id"]).set({k: v for k, v in d.items() if k != "id"} | {"photos": [], "fixedAt": None, "assignedWorkerId": None})
    print(f"seeded project {pid}")


if __name__ == "__main__":
    main()
