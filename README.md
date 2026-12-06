# Baas.ai

*Talk the site. Get the report.*

Sinhala and Singlish AI site assistant for Sri Lankan construction. AI Kasthiram 2026 (DevFest Sri Lanka), Track 4: Future of Work.

A supervisor walks the site for 2 minutes while talking. The engineer gets a checked site diary with photo evidence, the owner gets a progress summary, and workers get their tasks and weekly pay on WhatsApp.

## Read first

| File | What |
| --- | --- |
| `docs/ONBOARDING.md` | Start here: roles, setup, I0 agenda, pre-start steps, test clips |
| `AGENTS.md` | Rules for every coding agent and every member |
| `docs/PROJECT.md` | Scope, priorities, slices |
| `docs/ARCHITECTURE.md` | System boundary and data flow |
| `contracts/` | C1 to C6, the only shared surface (frozen at I0) |
| `docs/status/` | One status file per slice |
| `docs/INTEGRATION.md` | I0 to I5 checklist |
| `docs/DECISIONS.md` | Append-only decision log |

## Layout

```text
contracts/   C1-C6, JSON schema, fixtures, seed data
engine/      S1 AI engine (Python, M1); engine/reporter/ is S4 (M4)
api/         Cloud Run FastAPI service; one router per slice
web/         React + Vite PWA and dashboard; one folder per slice
scripts/     seed, type generation
docs/        project memory for humans and agents
```

## Setup

Requirements: Python 3.12, Node 20+, ffmpeg, Google Cloud SDK, Firebase CLI.

```bash
# 1. Commit tooling (root)
npm install            # installs commitlint + husky, sets up the commit-msg hook

# 2. Backend + engine
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in values; keep MOCK_AI=true unless you work on S1
uvicorn api.main:app --reload --port 8080

# 3. Frontend
cd web && npm install && cp .env.example .env.local && npm run dev

# 4. Seed a demo project (needs Firestore access or the emulator)
python scripts/seed.py

# 5. Regenerate types after a schema change (contract owner only)
bash scripts/gen_types.sh
```

Firebase emulators (optional, for offline work): `firebase emulators:start --only firestore,storage,auth`.

## Deploy

```bash
gcloud run deploy baas-ai-api --source . --region asia-south1 --set-env-vars MOCK_AI=true
cd web && npm run build && firebase deploy --only hosting
```

## Commits

Conventional Commits, scope = slice. Examples:

```text
feat(s2-capture): resumable upload with retry
fix(s1-engine): match roster aliases
chore(contracts): add optional severity to defects
docs(s3-records): update status
```

Allowed scopes: `s1-engine`, `s2-capture`, `s3-records`, `s4-outputs`, `contracts`, `shared`, `infra`, `docs`.
