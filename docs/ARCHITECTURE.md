# Architecture

## System boundary

```text
            ┌──────────────── one React PWA (web/) ────────────────┐
Screens     │ capture/ (S2)   shared/ (S2, add-only)   dashboard/ (S4)   review/ + admin/ (S3) │
            └───────┬────────────────────────────────────┬──────────────┬──────┘
                    │ C5 API                             │ C5 API       │ C5 API
            ┌───────▼─────── one Cloud Run service (api/) ─▼──────────────▼──────┐
Routes      │ routers/process.py (S2) ──► engine (S1) ◄── routers/outputs.py (S4) │
            │                                         routers/records.py (S3)     │
            └───────┬────────────────────────────────────┬──────────────┬──────┘
                    │ C3 / C4                            │              │
            ┌───────▼────────────────────────────────────▼──────────────▼──────┐
Data        │        Firestore + Storage: each slice writes only its own docs   │
            └───────────────────────────────────────────────────────────────────┘
```

- Screens call only their own routes (C5). Screens may read Firestore directly (live status, lists) but write only through routes.
- Only `process.py`, `outputs.py` and `alerts.py` call the engine (C1). Only code inside `engine/` calls Gemini.
- `records.py` is the only writer of official records.

## Data flow (one capture)

1. Supervisor scans zone QR, records video, uploads to `projects/{pid}/captures/{cid}/video.mp4`; app creates the capture doc (`status: uploaded`).
2. App calls `POST /captures/{pid}/{cid}/process` → status `processing` → `engine.analyze()` → items written with `reviewState: pending` → ffmpeg frames at each timestamp → status `ready`.
3. Supervisor reviews items beside frames; confirms, edits or rejects; app calls `POST /captures/{pid}/{cid}/confirm` → attendance, defects, equipment use, audit → status `confirmed`.
4. Engineer opens the dashboard; `POST /projects/{pid}/reports` merges the day (`engine.merge_day`) and writes the report (`engine.write_report`) and PDF.
5. `POST /projects/{pid}/paysheet?week=` builds pay by code; WhatsApp links use `engine.worker_message`.
6. `POST /projects/{pid}/alerts/run` (S2) runs the idle-equipment rule; `engine.alert_text` (S4) words it.

## Agents (inside engine/)

| Agent | Job |
| --- | --- |
| Site Analyst | Video + audio → analysis JSON (C2), IDs from enums, timestamps |
| Verifier | Said vs seen, roster match, unmatched names, confidence, open-defect status, merge across supervisors |
| Reporter (M4, `engine/reporter/`) | Engineer diary, owner summary, WhatsApp text, alert text |

## Fallback mode

If video accuracy fails: voice note plus a photo tapped at each problem. Same routes, same contracts; `analyze()` takes an audio URI and photo URIs instead of a video URI.

## Submission diagram (M2)

One capture from the supervisor's phone to the outputs. Boxes name the slice that owns them.

```mermaid
flowchart LR
    Phone["Supervisor PWA<br/>scan zone QR, record, upload · S2"] --> Auth["Firebase Auth"]
    Phone -->|"create capture, watch status"| DB[("Firestore")]
    Phone -->|"resumable upload<br/>captures/{cid}/video.mp4"| Media[("Cloud Storage")]
    Phone -->|"POST /captures/{pid}/{cid}/process"| API["FastAPI on Cloud Run · S2"]
    API -->|"analyze()"| AI["AI engine · S1<br/>Site Analyst + Verifier (ADK, Gemini)"]
    AI -->|"findings with timestamps (C2)"| API
    API -->|"ffmpeg: sharpest of 3 frames<br/>frames/{itemId}.jpg"| Media
    API -->|"pending items + framePath"| DB
    DB --> Review["Review and confirm · S3"]
    Media --> Review
    Review -->|"POST /confirm<br/>attendance, defects, equipment, audit"| DB
    DB --> Outputs["Dashboard, PDF, pay sheet,<br/>WhatsApp links · S4"]
    Outputs -->|"report wording (engine/reporter)"| AI
```

Capture recovery: the capture ID stays in the URL (`/capture?captureId=`). Retries reuse it, so a dropped upload, a failed analysis or a refresh never creates a second capture. A capture left `processing` by a lost Cloud Run instance can be claimed again after 6 minutes.
