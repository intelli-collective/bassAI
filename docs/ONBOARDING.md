# Onboarding: before anyone builds

Do these in order. Tick boxes as you go and post a line in the team chat when your part is done.

## 1. Pick M1 to M4 (15 minutes)

| Role | Pick the person who |
| --- | --- |
| M1 AI engine | Is strongest in Python and prompting, comfortable with Gemini and agents (highest risk) |
| M2 Capture and platform | Knows Google Cloud, Firebase, deploys and phone browser APIs (camera, upload) |
| M3 Records | Is careful with data, security rules and correctness (pay must be exact) |
| M4 Dashboard and outputs | Is strongest at frontend and UI, and writes well (reports, Sinhala messages) |

Write names in `docs/PROJECT.md` and in each `docs/status/` file.

## 2. Shared setup (M2 leads)

- [ ] One Google Cloud project with Firebase linked; all four members added
- [ ] Billing or credits linked; Gemini credits claimed today (last claim day Mon 7 Dec)
- [ ] APIs enabled: Vertex AI, Cloud Run, Cloud Build, Artifact Registry, Firestore, Cloud Storage, Secret Manager
- [ ] Firebase email sign-in on; 5 demo users created (emails in `contracts/seed/demo-project.json`)
- [ ] GitHub repo pushed; branches `s1-engine`, `s2-capture`, `s3-records`, `s4-outputs`; `main` protected (PR + CI)
- [ ] Check which Vertex AI region offers the Gemini model you need; if not `asia-south1`, use `us-central1` or the global endpoint for Gemini only

```bash
gcloud services enable aiplatform.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firestore.googleapis.com storage.googleapis.com secretmanager.googleapis.com
```

## 3. Your machine

- [ ] `git clone` the repo, then `npm install` at the root (installs the commit hook)
- [ ] `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
- [ ] `cp .env.example .env` and `cp web/.env.example web/.env.local`; fill in values
- [ ] `MOCK_AI=true pytest tests` passes
- [ ] `cd web && npm install && npm run dev` opens the app
- [ ] Google Antigravity installed and signed in; bonus screenshot saved
- [ ] Read `AGENTS.md`, `docs/PROJECT.md`, this file and your status file

## 4. I0 call 
1. Confirm roles and names.
2. M1 shows the Day 1 test result; freeze `contracts/analysis.schema.json` at v1.0.0.
3. Decide Vertex AI or AI Studio and the region; log both in `docs/DECISIONS.md`.
4. M3 runs `python scripts/seed.py` on the shared project.
5. Pass: every member runs their slice on fixtures and seed. Tick I0 in `docs/INTEGRATION.md`.

## 5. Before you start your slice

| Member | Before the first task | First task |
| --- | --- | --- |
| M1 | Working Gemini key or Vertex access; `MOCK_AI=false` locally (M1 only); Day 1 test on 3 to 5 narrated clips, go/no-go decided today | Site Analyst prompt and schema builder on those clips |
| M2 | Cloud setup done; API (mock) and web app deployed for I1 tonight; camera and upload tested on a real Android phone | QR scan, record, resumable upload |
| M3 | `firestore.rules` for the four roles; seed run on the shared project; each demo user sees only what their role allows | Review screen from fixture items |
| M4 | Seeded project visible on the dashboard route; baseline question sent to 2 or 3 construction contacts | Admin setup page, then dashboard shell |

## 6. Test material

We are not filming a live site. Each member makes 3 to 4 staged clips:

- [ ] Download free-licensed construction clips from Pexels or Pixabay; check each licence; add the link to `engine/eval/SOURCES.md`
- [ ] Write a short Singlish narration script matched to what is on screen: work done, defects, worker names from the seed roster, materials, equipment
- [ ] Record the narration (phone voice memo is fine) and merge it with the clip:

```bash
ffmpeg -i clip.mp4 -i narration.m4a -map 0:v -map 1:a -c:v copy -c:a aac -shortest z01_<name>_01.mp4
```

- [ ] Write the answer key from the script **before** running the engine: `engine/eval/answer_keys/<same name>.json` (C2 shape, seed IDs)
- [ ] Put the clip in the shared Drive folder; locally in `engine/eval/videos/` (git-ignored). Never commit videos.

Never use downloaded YouTube or social media videos: no licence and no consent.

## 7. Baseline (M4 leads)

- [ ] Message 2 or 3 construction contacts: "How long does your daily site report take? And the weekly pay sheet?"
- [ ] If no one replies by Tue, a team member times writing a report by hand from a test clip. Label it "team simulation" everywhere.
