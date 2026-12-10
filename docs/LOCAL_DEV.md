# Run the app locally with the Firebase emulators

No Firebase account, billing or internet is needed. Auth, Firestore and Storage run on your computer; the AI uses fixtures (`MOCK_AI=true`). The app, rules and API are the same as in production.

**Needs:** Node 20+, Python 3.12+, Java 11+ (for the emulators), ffmpeg on `PATH` (evidence frames).

## One-time setup

```powershell
npm install                                   # repo root: commit hook
py -3.13 -m venv .venv                        # or python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd web; npm install; cd ..
```

Create `.env` in the repo root:

```ini
MOCK_AI=true
GOOGLE_CLOUD_PROJECT=demo-bassai
FIREBASE_STORAGE_BUCKET=demo-bassai.appspot.com
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:8081
STORAGE_EMULATOR_HOST=http://127.0.0.1:9199
CORS_ORIGINS=http://localhost:5173
DEV_AUTH_BYPASS=false
```

Create `web/.env.local`:

```ini
VITE_USE_EMULATORS=true
VITE_FIREBASE_API_KEY=demo-key
VITE_FIREBASE_AUTH_DOMAIN=demo-bassai.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-bassai
VITE_FIREBASE_STORAGE_BUCKET=demo-bassai.appspot.com
VITE_FIREBASE_APP_ID=demo-app
VITE_API_URL=http://localhost:8080
VITE_PROJECT_ID=demo
```

The project ID must start with `demo-`: the emulators then never contact a real Firebase project.

## Every time: three terminals

| Terminal | Command | Ready when |
| --- | --- | --- |
| 1. Emulators | `npm run emulators` | `All emulators ready!` |
| 2. Demo data (first time, or after a reset) | `.venv\Scripts\python scripts\dev_emulator_setup.py` | `Seeded project demo` |
| 3a. API | `.venv\Scripts\python -m uvicorn api.main:app --reload --port 8080` | `Application startup complete` |
| 3b. Web | `cd web; npm run dev` | `Local: http://localhost:5173/` |

Step 2 creates `admin@`, `engineer@`, `supervisor1@`, `supervisor2@` and `owner@demo.test` with password `demo1234`, then runs `scripts/seed.py`. Running it again is safe: existing accounts and records are kept.

Open http://localhost:5173. The Emulator UI at http://127.0.0.1:4000 shows users, documents and uploaded files.

## Keep your data between runs

The emulators load saved data from `.emulator-data/` when they start and save it there when you stop them with **Ctrl+C**. The folder is git-ignored.

| Command | Use it |
| --- | --- |
| `npm run emulators:save` | In another terminal while the emulators run. Saves accounts, data and uploaded videos now. Do this before closing VS Code or after preparing demo data, because a forced close skips the save on exit |
| `npm run emulators:reset` | With the emulators stopped. Deletes the saved data; the next start is empty, so run step 2 again |

**Demo day:** prepare the demo state (seed, a few confirmed walks), run `npm run emulators:save`, and keep a copy of the `.emulator-data` folder. To return to that state later, stop the emulators and copy the folder back.

## Try the capture flow

1. Sign in as `admin@demo.test`, open **Project setup → Zones** and show a zone QR code on your phone screen. Sign out.
2. Sign in as `supervisor1@demo.test`. Scan the code with the webcam (or **Can't scan? → Use this zone**).
3. Record about 20 seconds or **Choose file** with an MP4, then **Upload walkthrough**.
4. Watch Uploading → Analyzing → **Ready for review**, then **Open review**.

## Limits

- Phones cannot use the camera over plain http from your laptop's IP address. Test phones on the deployed site.
- `VITE_USE_EMULATORS` works only with `npm run dev`; production builds ignore it.

## Run the tests

| Command | What it checks |
| --- | --- |
| `.venv\Scripts\python -m pytest -q tests engine` | Unit tests, no emulators (about 10 s) |
| `npm run test:emulators` | The full chain on fresh emulators: security rules, upload, `/process`, confirm, pay for 3 workers, report, WhatsApp (about 1 minute) |

`npm run test:emulators` starts its own emulators for the project `demo-bassai-test`, so stop `npm run emulators` first (same ports). It never reads or changes your saved demo data. CI runs both on every pull request.
