# Free demo on Hugging Face Spaces

A backup way to put SiteSync online for free, until the team moves to the Blaze plan (`docs/DEPLOY.md`).

> If Hugging Face asks for a paid plan to run a Docker Space, use GitHub Codespaces instead: [deploy/codespaces/README.md](../codespaces/README.md). It runs this same container for free.

One Docker container runs everything: the web app, the API and the Firebase emulators (Auth, Firestore, Storage), behind one proxy (Caddy) on port 7860.

| What | How |
| --- | --- |
| Host | Hugging Face Spaces, Docker, free "CPU basic" hardware (2 vCPU, 16 GB RAM) |
| Address | `https://<your-name>-<space-name>.hf.space` |
| Data | Test data only, in memory. Every restart starts again from the seed |
| AI | Real Gemini if you add `GEMINI_API_KEY` as a secret, otherwise fixture results (`MOCK_AI=true`). At most 6 analyses an hour (`DEMO_MAX_ANALYSES_PER_HOUR`) |
| Sleep | A free Space sleeps after 48 hours without visitors; the next visit wakes it in about 1–2 minutes |

Not for real sites: the emulators have no real security or backups.

## Deploy, step by step

### 1. Make the upload folder (on your PC)

In a terminal at the repo root:

```
git checkout main
git pull
npm run space:prepare
```

This creates the `.hf-space` folder with only the files the demo needs. It never copies `.env` files.

### 2. Create a Hugging Face account and a Space

1. Sign up at https://huggingface.co/join (free) and confirm your email.
2. Open https://huggingface.co/new-space.
3. Fill in:
   - **Space name**: `sitesync-demo`
   - **License**: leave empty or pick MIT
   - **Select the Space SDK**: **Docker**, then **Blank**
   - **Space hardware**: **CPU basic · FREE**
   - **Visibility**: **Public** (so judges can open it)
4. Click **Create Space**.

### 3. Add the Gemini key as a secret (optional, for real AI)

1. In your Space, open **Settings**.
2. Under **Variables and secrets**, click **New secret**.
3. Name: `GEMINI_API_KEY`. Value: your AI Studio key. Save.

Without it the demo runs with fixture results. Never put the key in a file you upload.

### 4. Upload the files

1. In your Space, open **Files**, then **+ Contribute → Upload files**.
2. Open the `.hf-space` folder on your PC, select **everything inside it** (including the hidden `.dockerignore`; in File Explorer turn on **View → Show → Hidden items**), and drag it onto the page.
3. Wait until every file is listed, then click **Commit changes to main**.

### 5. Wait for the build

1. Open the **App** tab. It shows **Building**; the first build takes about 10–15 minutes.
2. When it shows **Running**, the app opens inside the page. For the full-size app, open `https://<your-name>-sitesync-demo.hf.space`.
3. Sign in with `supervisor1@demo.test` / `demo1234` (other accounts: `supervisor2@`, `engineer@`, `owner@`, `admin@demo.test`).

If it fails, open **Logs** (next to the status badge). The container log shows each start step: `Emulators ready`, the seeded accounts, then the API.

### 6. Update it later

Run `npm run space:prepare` again and upload the changed files the same way. Each upload rebuilds the Space.

## Try it on your PC first (optional, needs Docker Desktop and about 6 GB free on its drive)

```
docker build -f deploy/hf-space/Dockerfile -t sitesync-demo .
docker run --rm -p 7860:7860 -e PUBLIC_SCHEME=http sitesync-demo
```

Open http://localhost:7860. Add `-e GEMINI_API_KEY=...` for real AI.
