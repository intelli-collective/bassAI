# Project

**Baas.ai**: a supervisor records a 2-minute walk-and-talk video in Sinhala or Singlish; the system produces a checked site diary with evidence photos, an owner summary, a weekly pay sheet and WhatsApp messages for workers.

- Hackathon: AI Kasthiram 2026, Track 4 (Future of Work)
- Target worker: site supervisor (baas) on a mid-size Sri Lankan building site
- Submission: Thu 10 Dec 2026, 11:59 PM (team target: 6 PM)
- Full plan (for humans): Claude Doc "Baas.ai: Final Project Plan", Implementation plan tab

## Priorities

| Priority | Features |
| --- | --- |
| P0 (demo fails without it) | Capture and upload, AI analysis, evidence frames, supervisor review, pay sheet, merged site diary, defect list, PDF report, WhatsApp links, admin setup (seeded for the demo) |
| P1 (AI depth) | Defect memory with before and after photos, idle-equipment alert, evaluation script and accuracy numbers |
| P2 (only if ahead after I3) | Weather-aware plan, "Ask your project" Q&A, Tamil |

## Won't build

WhatsApp Business API, offline capture, face blurring, schedule import, separate QS view, multi-company accounts.

## Slices

| Slice | Owner | Summary |
| --- | --- | --- |
| S1 AI engine | M1: ___ | Site Analyst, Verifier, schema builder, defect memory, merge across supervisors, ADK orchestration, evaluation (~28 h, highest risk) |
| S2 Capture and platform | M2: ___ | Repo, cloud and deploy, app shell, QR, video, upload, `/process`, frames, retries, `/alerts` idle-equipment rule (~28 h, front-loaded) |
| S3 Records | M3: ___ | Roles, rules, seed, review screen, `/confirm`, pay sheet, audit log, admin unlock (~24 h) |
| S4 Dashboard and outputs | M4: ___ | Admin setup page, dashboard, diary, defects with before/after, Reporter agent (`engine/reporter/`), `/reports`, PDF, WhatsApp links (~25 h) |

Demo video, filming, supervisor interview and submission are shared team work. If Gemini struggles with Singlish, M2 pairs with M1 on Monday.

## Responsible AI (non-negotiable)

Human confirmation before saving; evidence photo for every finding; no AI arithmetic for pay; AI-noticed safety items not tied to named workers; filmed people consented; real video only through a credit-backed key; role-based access; audit log.
