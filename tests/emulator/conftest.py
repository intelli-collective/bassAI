"""Shared setup for tests that run against the Firebase Emulator Suite.

Run with `npm run test:emulators`: it starts fresh emulators for the project
`demo-bassai-test` and runs this folder. Plain `pytest tests` skips it, and the
tests refuse any other project, so saved demo data (`demo-bassai`) is never touched.
"""
import os
import subprocess
import sys
from pathlib import Path

import httpx
import pytest

TEST_PROJECT = "demo-bassai-test"
RUNNING = os.getenv("GCLOUD_PROJECT") == TEST_PROJECT and bool(os.getenv("FIRESTORE_EMULATOR_HOST"))

if not RUNNING:
    collect_ignore_glob = ["test_*.py"]  # not started by emulators:exec: skip quietly
else:
    # Set before the API and engine are imported (both read the environment once).
    # Explicit values win over a developer's .env, which load_dotenv never overrides.
    os.environ.update({
        "GOOGLE_CLOUD_PROJECT": TEST_PROJECT,
        "FIREBASE_STORAGE_BUCKET": f"{TEST_PROJECT}.appspot.com",
        "FIREBASE_AUTH_EMULATOR_HOST": os.getenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099"),
        "STORAGE_EMULATOR_HOST": "http://" + os.getenv("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9199").removeprefix("http://"),
        "MOCK_AI": "true",
        "DEV_AUTH_BYPASS": "false",
    })

ROOT = Path(__file__).resolve().parents[2]
PID = "demo"            # seeded construction site (contracts/seed/demo-project.json)
PASSWORD = "test-pass-1234"


class Emulators:
    """REST access to the emulators as a signed-in user, the way the web app talks to them."""

    def __init__(self):
        self.auth = f"http://{os.environ['FIREBASE_AUTH_EMULATOR_HOST']}/identitytoolkit.googleapis.com/v1"
        self.firestore = f"http://{os.environ['FIRESTORE_EMULATOR_HOST']}/v1/projects/{TEST_PROJECT}/databases/(default)/documents"
        self.storage = f"{os.environ['STORAGE_EMULATOR_HOST']}/v0/b/{os.environ['FIREBASE_STORAGE_BUCKET']}/o"
        self.http = httpx.Client(timeout=60)
        self._tokens: dict[str, tuple[str, str]] = {}

    def sign_in(self, email: str) -> tuple[str, str]:
        """(uid, ID token) for a seeded account."""
        if email not in self._tokens:
            r = self.http.post(f"{self.auth}/accounts:signInWithPassword?key=test",
                               json={"email": email, "password": PASSWORD, "returnSecureToken": True})
            r.raise_for_status()
            body = r.json()
            self._tokens[email] = (body["localId"], body["idToken"])
        return self._tokens[email]

    def bearer(self, email: str) -> dict:
        return {"Authorization": f"Bearer {self.sign_in(email)[1]}"}

    def doc_url(self, path: str) -> str:
        return f"{self.firestore}/{path}"


@pytest.fixture(scope="session")
def emulators() -> Emulators:
    """Fresh accounts and seed data, created once per run."""
    from firebase_admin import auth
    from api.common.db import app

    app()
    seed_members = ["admin", "engineer", "supervisor1", "supervisor2", "owner"]
    for name in seed_members:
        email = f"{name}@demo.test"
        try:
            auth.get_user_by_email(email)
        except auth.UserNotFoundError:
            auth.create_user(email=email, password=PASSWORD, email_verified=True)
    subprocess.run([sys.executable, str(ROOT / "scripts" / "seed.py")], check=True, env=os.environ.copy())
    return Emulators()


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient
    from api.main import app

    return TestClient(app)
