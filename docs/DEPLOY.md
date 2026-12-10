# Deploy runbook (Blaze plan)

Moves the app from the local emulators to a real Firebase project: Firestore, Storage and Auth on Firebase, the API on Cloud Run, the web app on Firebase Hosting. No code changes are needed; only settings. Owner: M2. Allow about half a day, including the smoke test.

Commands are for PowerShell in `D:\bassAI`. Replace `<PROJECT_ID>`, `<BUCKET>` and `<API_URL>` with your values. Region: `asia-south1` (Mumbai) for everything except Gemini (step 6).

## 0. Before you start

- [ ] Google Cloud CLI installed (`gcloud --version`) and signed in: `gcloud auth login`, then `gcloud config set project <PROJECT_ID>`.
- [ ] Python venv and web packages installed (see [LOCAL_DEV.md](LOCAL_DEV.md)).
- [ ] `main` is green: `.venv\Scripts\python -m pytest -q tests engine` and `cd web; npm run build`.

## 1. Upgrade and cap the cost

1. Firebase console → bottom-left plan → **Upgrade → Blaze**, link the billing account (hackathon credits sit on it, if claimed).
2. Cloud console → **Billing → Budgets & alerts → Create budget**: this project, about $10, alerts at 50/90/100%.

## 2. Turn on the services

```powershell
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com `
  firestore.googleapis.com storage.googleapis.com secretmanager.googleapis.com aiplatform.googleapis.com
```

In the Firebase console:
- **Firestore Database → Create database**: `(default)`, `asia-south1`, production mode.
- **Storage → Get started**: same location, production mode. Note the bucket name after `gs://`: this is `<BUCKET>`.
- **Authentication → Get started → Sign-in method → Email/Password → Enable**.
- **Project settings → Your apps → Web (`</>`)**: register `sitesync-web` (no Hosting tick here). Keep the config values for step 8.

## 3. Security rules

```powershell
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules,storage --project <PROJECT_ID>
```

Answer **y** if asked to let Storage rules read Firestore (the rules check roles in Firestore). No Firestore indexes are needed: every query uses equality or one range field.

## 4. Raw video lifecycle (C4: delete raw videos after 30 days)

Save as `lifecycle.json` outside the repo (for example in your Downloads folder):

```json
{ "rule": [{ "action": { "type": "Delete" },
             "condition": { "age": 30, "matchesPrefix": ["projects/"], "matchesSuffix": ["/video.mp4"] } }] }
```

```powershell
gcloud storage buckets update gs://<BUCKET> --lifecycle-file=<path>\lifecycle.json
```

Frames and reports are kept.

## 5. Accounts and demo data

1. **Authentication → Users → Add user** for each account in `contracts/seed/demo-project.json` (`admin@`, `engineer@`, `supervisor1@`, `supervisor2@`, `owner@demo.test`). Use strong passwords and share them only through the team's password channel.
2. Seed from your machine with your own Google login:

```powershell
gcloud auth application-default login
gcloud auth application-default set-quota-project <PROJECT_ID>
$env:GOOGLE_CLOUD_PROJECT="<PROJECT_ID>"; $env:FIREBASE_STORAGE_BUCKET="<BUCKET>"
.venv\Scripts\python scripts\seed.py
```

Expect `Seeded project demo`. Make sure no `*_EMULATOR_HOST` line is active in your `.env` while you do this.

## 6. API service account and Gemini

Create the identity Cloud Run runs as, with only the roles it needs:

```powershell
gcloud iam service-accounts create sitesync-api --display-name "SiteSync API"
$SA = "sitesync-api@<PROJECT_ID>.iam.gserviceaccount.com"
gcloud projects add-iam-policy-binding <PROJECT_ID> --member "serviceAccount:$SA" --role roles/datastore.user
gcloud storage buckets add-iam-policy-binding gs://<BUCKET> --member "serviceAccount:$SA" --role roles/storage.objectAdmin
gcloud projects add-iam-policy-binding <PROJECT_ID> --member "serviceAccount:$SA" --role roles/aiplatform.user
```

Choose the Gemini backend with M1:

| Backend | Settings | Notes |
| --- | --- | --- |
| Vertex AI (recommended on Blaze) | `GEMINI_BACKEND=vertex`, `GEMINI_LOCATION=global` (or `us-central1`) | Billed to the project and covered by credits. Check the model is offered in the chosen location; `asia-south1` may not serve it |
| AI Studio key | `GEMINI_BACKEND=studio` plus the key in Secret Manager (below) | Same key as the emulator demo; free-tier rate limits |

For the AI Studio key only: Cloud console → **Security → Secret Manager → Create secret**, name `gemini-api-key`, paste the key as the value (no spaces or line breaks), **Create**. Then:

```powershell
gcloud secrets add-iam-policy-binding gemini-api-key --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor
```

## 7. Deploy the API to Cloud Run

Builds the repo `Dockerfile` (Python 3.12 + ffmpeg). `.gcloudignore` keeps the upload to what the image needs: no `.env`, `.venv`, `node_modules`, web app, docs or emulator data.

```powershell
gcloud run deploy sitesync-api --source . --region asia-south1 `
  --service-account $SA --allow-unauthenticated `
  --memory 2Gi --cpu 2 --timeout 300 --concurrency 4 --min-instances 0 --max-instances 3 `
  --set-env-vars "^@^MOCK_AI=true@GOOGLE_CLOUD_PROJECT=<PROJECT_ID>@FIREBASE_STORAGE_BUCKET=<BUCKET>@GEMINI_BACKEND=vertex@GEMINI_LOCATION=global@CORS_ORIGINS=https://<PROJECT_ID>.web.app,https://<PROJECT_ID>.firebaseapp.com"
```

The `^@^` prefix makes `@` the separator between variables, so the comma inside `CORS_ORIGINS` stays part of its value.

- `--allow-unauthenticated` is required: browsers call the API directly. Every route still checks the Firebase ID token and the caller's role (C6).
- `--timeout 300` matches the API contract: analysis runs inside the request. Clips are capped at 5 minutes in the app.
- `--memory 2Gi --cpu 2` leaves room for the video download and ffmpeg.
- Never set `DEV_AUTH_BYPASS` on Cloud Run.
- For the AI Studio key add `--set-secrets GEMINI_API_KEY=gemini-api-key:latest` and set `GEMINI_BACKEND=studio`.

The command prints the service URL: this is `<API_URL>`. Check it: open `<API_URL>/health`; expect `{"ok":true,"data":{"mock_ai":true},"error":null}`.

Start with `MOCK_AI=true`, finish the smoke test (step 9), then switch to real AI:

```powershell
gcloud run services update sitesync-api --region asia-south1 --update-env-vars MOCK_AI=false
```

## 8. Deploy the web app to Firebase Hosting

Create `web\.env.production` (git-ignored; values from step 2). These are the public web config values, not secrets, but keep them out of the repo with the rest of the settings:

```ini
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=<PROJECT_ID>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<PROJECT_ID>
VITE_FIREBASE_STORAGE_BUCKET=<BUCKET>
VITE_FIREBASE_APP_ID=...
VITE_API_URL=<API_URL>
VITE_PROJECT_ID=demo
```

`VITE_USE_EMULATORS` is ignored by production builds, so a leftover `web\.env.local` cannot point the deployed app at emulators. Values in `.env.production` take priority over `.env.local` for the build.

```powershell
cd web; npm run build; cd ..
npx firebase-tools deploy --only hosting --project <PROJECT_ID>
```

Open `https://<PROJECT_ID>.web.app`. Both Hosting domains are already in **Authentication → Settings → Authorized domains**; add any custom domain there and to `CORS_ORIGINS`.

## 9. Smoke test

- [ ] `<API_URL>/health` answers `ok: true`.
- [ ] Sign in as each role; each lands on its home screen; the owner cannot open pay.
- [ ] On an Android phone over https: scan a zone QR, record, upload → **Ready for review** with evidence photos.
- [ ] Review and confirm → engineer diary report → pay sheet → WhatsApp link.
- [ ] Run [the device test plan](testing/s2-device-test-plan.md) on two phones and a laptop; record results.
- [ ] Switch `MOCK_AI=false` (step 7) and repeat one capture with a real narrated clip.
- [ ] Tick I1 (and I2, I3 when they pass) in [INTEGRATION.md](INTEGRATION.md).

## Updating and rolling back

| Change | Command |
| --- | --- |
| New API version | Re-run the step 7 deploy command |
| New web version | Step 8 build and deploy |
| Change one setting | `gcloud run services update sitesync-api --region asia-south1 --update-env-vars KEY=value` |
| Roll back the API | Cloud console → Cloud Run → `sitesync-api` → Revisions → send 100% traffic to the previous revision |
| Roll back the web app | Firebase console → Hosting → Release history → previous release → Roll back |
| Rules | Edit `firestore.rules` or `storage.rules` through a PR, then step 3 |

## If something fails

| Symptom | Fix |
| --- | --- |
| Browser console: CORS error | The page's origin is missing from `CORS_ORIGINS`; update the env var |
| API logs: `403 Permission denied` on Firestore or Storage | Missing role on the service account (step 6) |
| `/process` ends with "missing from Storage" | `FIREBASE_STORAGE_BUCKET` differs from the bucket name |
| Analysis fails with a Gemini location or model error | Set `GEMINI_LOCATION=global` or `us-central1` |
| Requests stop at 300 s | The clip is too long for one request; keep walks to 1–3 minutes |
| Sign-in error `auth/unauthorized-domain` | Add the domain in Authentication → Settings → Authorized domains |
| `gcloud run deploy` fails while building with a permission error | Grant the role the error names to the account it names (often the Compute Engine default service account), then deploy again |

Logs: Cloud console → Cloud Run → `sitesync-api` → **Logs**.
