# SiteSync

A 2-minute site walk becomes checked records: daily diary, defects, fair pay and WhatsApp updates.

Built for the DevFest Sri Lanka "AI Kasthiram" hackathon (theme: Build something real with Google AI), Future of Work track.

## The problem

On many Sri Lankan building sites the site supervisor (the "baas") is also the record keeper. In our team's estimate, supervisors lose one to two hours a day to paperwork: the site diary, attendance, materials, defects and reports for the engineer. Our estimate comes from informal conversations and a team simulation, not a formal survey.

Other gaps follow from the same paperwork problem:

- Workers are often paid in cash through the baas, with no written record of days worked.
- Owners see progress late, usually after the engineer has compiled a report.
- Rented equipment can sit idle for days while the daily hire cost keeps running.
- Defects are noted in passing and are hard to follow until they are fixed.

SiteSync lets the supervisor do what they already do, walk the site and talk, and turns that into records that a person has checked.

## How it works

1. **Walk and talk.** The supervisor scans the QR code of a site zone, then records a video of about 2 minutes. They speak in Sinhala, Singlish or English and describe the work done, problems, who is on site, materials and equipment.
2. **Gemini agents analyse the video.** The video is uploaded and Gemini turns it into structured records: work done, defects, attendance, materials, equipment and tasks, each with a timestamp. A Site Analyst agent produces the draft and a Verifier agent checks it. Evidence frames are cut from the video with ffmpeg.
3. **The supervisor confirms.** Every item appears next to its photo. The supervisor confirms, edits or rejects each one. Nothing becomes an official record before this step.
4. **Outputs.** Confirmed records feed the daily diary and report (print or save as PDF), the defect list with before and after photos, the weekly pay sheet, WhatsApp messages to workers, equipment alerts and the owner's Insights page.

### Why the output can be trusted

| Safeguard | What it does |
| --- | --- |
| Grounding | The engine is given the project roster, zones, equipment and open defects, so names and IDs come from known lists. |
| Structured output | Gemini must return JSON that matches a fixed schema (`contracts/analysis.schema.json`). |
| Verifier agent | Checks what the supervisor said against what the AI saw, matches worker names with RapidFuzz and flags unmatched names with "did you mean" hints. No invented IDs are allowed. |
| Human confirmation | The supervisor reviews every item. AI-observed items always start as pending and are never auto-confirmed. |
| Pay by code | Days = full days + 0.5 x half days. Amount = days x daily rate. The model never does this arithmetic. |
| Number guard | Every number in a Gemini-written report, owner suggestion or WhatsApp message must exist in the facts computed by code. If not, the request is retried once, then replaced by text written by code. |
| Safety rule | AI-observed safety items describe site conditions and are never tied to a named worker. |
| Audit log | Every change to an official record writes an audit entry. |

## Features by role

Access is role-based: admin, engineer, supervisor, owner. Workers do not need an app.

### Supervisor

| Feature | Detail |
| --- | --- |
| Zone QR scan | Scan `baas:{projectId}:{zoneId}` for the zone being walked |
| Record walk | Record or pick an MP4, preview, resumable upload, live status (uploaded, processing, ready) |
| Review | Confirm, edit or reject each item beside its evidence photo |
| My walks and Tasks | Past walks and open tasks |
| Site progress and materials | Zone board and materials for their own confirmed walks |

### Engineer

| Feature | Detail |
| --- | --- |
| Daily diary and report | Merges confirmed walks for a day (including several supervisors); print or save as PDF |
| Defects | Open and fixed defects with before and after photos |
| Site progress board | Each zone drawn as a floor, with hazard tape where defects are open |
| Pay sheet | Weekly sheet by code, CSV export, monthly slips per worker |
| WhatsApp messages | One message per worker as a `wa.me` link, in Sinhala or English, with the worker's days, rate, total and next tasks |
| Materials and equipment | Latest status per material (running low or out), idle rented equipment and idle rent |
| Alerts | Rented equipment unused for 3 or more days, with the cost computed by code |
| Corrections | Unlock a confirmed walk to correct it; changes are audited |

### Owner

| Feature | Detail |
| --- | --- |
| Insights | On-track verdict, key numbers, zone status |
| Decisions for you | 2 to 3 AI-suggested actions, number-guarded |
| Plan timeline | Milestones against the plan (milestones are added by the admin) |
| Charts | Defects trend, defects by zone, workers on site, idle rent |
| Owner summary | Short report with counts only, no worker names and no pay |

Owners cannot read capture items or per-worker pay rows.

### Admin

| Feature | Detail |
| --- | --- |
| Setup view | Zones with printable QR codes, workers and daily rates, equipment with idle badge (seeded for the demo) |
| Team | New people create an account on the sign-up screen and wait for access; the admin adds their user ID with a role, and their screens open straight away |
| System status | Shows which parts are live and which are in test mode, with the owner of each part |
| Unlock | Admin unlock of confirmed records |

### Workers

Workers receive a WhatsApp message with their days, rate, pay and next tasks. No login and no app.

### Language

An English / Sinhala switch changes the screens and the outputs (reports, WhatsApp messages, slips). Noto Sans Sinhala is bundled so Sinhala text renders offline.

## Screenshots

![Sign-in](docs/screenshots/sign-in.png)
Sign-in with email and password; the account decides which screens appear.

![Owner insights](docs/screenshots/owner-insights.png)
Owner Insights: verdict, key numbers, decisions, plan timeline and charts.

![Site progress board](docs/screenshots/site-progress.png)
Site progress board: each zone as a floor, with hazard tape on floors with open defects.

![Pay and WhatsApp](docs/screenshots/pay-whatsapp.png)
Weekly pay sheet computed by code, with a WhatsApp message preview per worker.

![Daily report](docs/screenshots/report.png)
Daily report built from confirmed items, ready to print or save as PDF.

![Supervisor walks](docs/screenshots/supervisor-walks.png)
Supervisor view of recorded walks and their review status.

![System status](docs/screenshots/system-status.png)
System status page showing which parts are live and which run in test mode.

## Google AI and tech stack

| Area | Technology |
| --- | --- |
| Video and audio understanding, structured output, report wording | Gemini through the `google-genai` SDK, on Vertex AI (default) or AI Studio (`GEMINI_BACKEND=studio`). Default models: `gemini-flash-latest`, with `gemini-pro-latest` as the retry model |
| Agents | Google Agent Development Kit (ADK): `SequentialAgent` of Site Analyst then Verifier. If ADK fails, the engine falls back to a direct pipeline |
| Backend | FastAPI on Cloud Run (Python 3.12) |
| Data and auth | Firebase Auth, Firestore, Cloud Storage; security rules in `firestore.rules` and `storage.rules` |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS 4, React Router, with a PWA manifest; hosted on Firebase Hosting |
| Media | ffmpeg and OpenCV (pick the sharpest frame near each timestamp) |
| Matching | RapidFuzz for roster name matching |
| QR | `html5-qrcode` to scan, `qrcode.react` to print |
| Coding tools | Google Antigravity and Claude (see `AI_TOOLS.md`) |

## Architecture

![Architecture](docs/architecture.svg)

- The supervisor's phone (PWA) uploads the walk video to Firebase Storage and creates a capture record in Firestore.
- It then calls the Cloud Run API (`/process`). The API calls the AI engine, which sends the video to Gemini through the ADK agents (Site Analyst, then Verifier).
- The API writes the draft items to Firestore and cuts evidence frames with ffmpeg into Storage.
- The supervisor reviews the items. `/confirm` writes attendance, defects and equipment use together with audit entries in one transaction.
- `/paysheet` computes pay in code from confirmed attendance.
- `/reports` merges the day's confirmed records. The Reporter asks Gemini to word the report and checks every number with the number guard.
- `/message` returns a WhatsApp text and a `wa.me` link for each worker.
- Engineers and owners use the browser dashboard. Screens read Firestore directly but write only through the API.
- Only code inside `engine/` calls Gemini. Only the records router writes official records.

## Run it locally

Requirements: Python 3.12, Node 20+, Java 21+ (for the Firebase emulators), ffmpeg, Firebase CLI (`npm install -g firebase-tools`).

The easiest way runs everything on your computer with the Firebase emulators. You need no Firebase account, no billing and no access to the team's project.

```bash
# 1. Backend and engine (repo root)
python -m venv .venv && source .venv/bin/activate   # Windows Git Bash: source .venv/Scripts/activate
pip install -r requirements.txt
cp .env.emulator.example .env

# 2. Frontend
cd web && npm install && cp .env.emulator.example .env.local && cd ..

# 3. Terminal 1: Firebase emulators (keeps data between runs in emulator-data/)
firebase emulators:start --project demo-sitesync --import=emulator-data --export-on-exit

# 4. Terminal 2, first time only: demo sign-in accounts and the demo project
python scripts/emulator_setup.py

# 5. Terminal 2: API
uvicorn api.main:app --reload --port 8080

# 6. Terminal 3: web app
cd web && npm run dev
```

Open http://localhost:5173 and sign in as `engineer@demo.test`, `supervisor1@demo.test`, `owner@demo.test` or `admin@demo.test`, all with the password `sitesync-demo`. The Emulator UI at http://127.0.0.1:4000 shows the accounts, Firestore data and uploaded files. On the first start without `emulator-data/`, Firebase prints a warning that it has nothing to import; that is expected.

Notes:

- `MOCK_AI=true` makes the engine return fixtures, so no Gemini access is needed. Reports and WhatsApp messages are then built by the code templates from your confirmed records.
- The emulator project ID must start with `demo-`; the API and `scripts/emulator_setup.py` refuse to use emulator settings with a real project.
- To use the real Firebase project instead, copy `.env.example` and `web/.env.example`, fill in the values, run `python scripts/seed.py --uid-map uids.json` and `firebase deploy --only firestore:rules`. Cloud Storage for Firebase needs the Blaze plan.
- `DEV_AUTH_BYPASS=true` skips the token check (uid `dev`, role admin). Use it for local work only, never on Cloud Run.
- For real AI set `MOCK_AI=false`, `GEMINI_BACKEND` (`vertex` or `studio`), and `GOOGLE_CLOUD_PROJECT` (Vertex) or `GEMINI_API_KEY` (AI Studio).

## Deploy

```bash
# API on Cloud Run
gcloud run deploy baas-ai-api --source . --region asia-south1 --set-env-vars MOCK_AI=true

# Web on Firebase Hosting
cd web && npm run build && firebase deploy --only hosting
```

- Set `VITE_API_URL` to the Cloud Run URL before building the web app.
- Add the Firebase Hosting URL to `CORS_ORIGINS` on the Cloud Run service.
- Never set `DEV_AUTH_BYPASS=true` on Cloud Run. Secrets belong in Secret Manager, not in the repo.
- If Gemini is not available in `asia-south1`, set `GEMINI_LOCATION` (for example `us-central1`) for Gemini only.
- The in-app System status page shows whether the API is reachable and whether the AI is live or in test mode.

## Testing

```bash
MOCK_AI=true python -m pytest -q tests
MOCK_AI=true python -m pytest -q engine/tests
cd web && npm run build      # type-check and build
```

- `tests/` covers the contracts and the outputs (number guard, reports, pay messages). CI runs the backend tests and the web build.
- `engine/eval/` holds an evaluation script that compares engine output with hand-written answer keys. It needs Gemini access and narrated test clips: `MOCK_AI=false python -m engine.eval.run_eval`. Test clips are licensed stock footage with team narration; see `engine/eval/SOURCES.md`. Videos are not committed.

## Team

| Role | Slice | Focus |
| --- | --- | --- |
| M1 | AI engine | Site Analyst, Verifier, schema builder, defect memory, cross-supervisor merge, ADK orchestration, evaluation |
| M2 | Capture and platform | App shell, QR, video capture and upload, `/process`, frames, deploy, idle-equipment alerts |
| M3 | Records | Roles and rules, seed, review screen, `/confirm`, pay sheet, audit log, admin unlock |
| M4 | Dashboard and outputs | Dashboard, diary, defects, Insights, Reporter agent and number guard, reports, PDF, WhatsApp links, admin setup view |

## Roadmap

- Finance role for pay approval and payments.
- Quantity surveyor (QS) monthly progress claims.
- Configurable pay rules: overtime, Poya days, advances, piece-rate work.
- Offline native capture app for sites with weak signal.
- BIM-linked 3D progress view.
- WhatsApp Business API for sending messages directly (today the supervisor or engineer taps a `wa.me` link).
- Weather-aware planning and "ask your project" questions (earlier priority 2 ideas).

## Responsible AI

Human confirmation before saving. An evidence photo for each finding. No AI arithmetic for pay. AI-noticed safety items are never tied to named workers. Filmed people must consent. Real video goes only through a credit-backed key. Role-based access and an audit log.

## License

Apache License 2.0. See `LICENSE`.
