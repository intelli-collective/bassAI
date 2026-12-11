# SiteSync free demo: one container with the web app, the API and the Firebase emulators.
# Build from the repo root:  docker build -f deploy/hf-space/Dockerfile -t sitesync-demo .
# Demo only: data is in memory and resets on restart. For production use docs/DEPLOY.md.

FROM node:20-bookworm-slim AS web
WORKDIR /web
COPY web/package.json ./
RUN npm install --no-audit --no-fund
COPY web/ ./
RUN rm -f .env .env.local .env.production
ENV VITE_FIREBASE_API_KEY=demo-key \
    VITE_FIREBASE_AUTH_DOMAIN=localhost \
    VITE_FIREBASE_PROJECT_ID=demo-bassai \
    VITE_FIREBASE_STORAGE_BUCKET=demo-bassai.appspot.com \
    VITE_FIREBASE_APP_ID=demo \
    VITE_API_URL=/api \
    VITE_PROJECT_ID=demo \
    VITE_EMULATORS_SAME_ORIGIN=true
RUN npm run build

FROM caddy:2 AS caddy

FROM python:3.12-slim-trixie
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg openjdk-21-jre-headless nodejs npm ca-certificates \
 && npm install -g firebase-tools@latest \
 && npm cache clean --force \
 && rm -rf /var/lib/apt/lists/*
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy

# Hugging Face Spaces runs the container as user 1000.
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH
WORKDIR /home/user/app

COPY --chown=user requirements.txt ./
# Slow or flaky networks (Docker inside Codespaces): wait longer and retry more.
RUN pip install --no-cache-dir --user --timeout 60 --retries 10 -r requirements.txt
RUN firebase setup:emulators:firestore && firebase setup:emulators:storage

COPY --chown=user contracts/ contracts/
COPY --chown=user engine/ engine/
COPY --chown=user api/ api/
COPY --chown=user scripts/seed.py scripts/dev_emulator_setup.py scripts/
COPY --chown=user firestore.rules storage.rules ./
COPY --chown=user deploy/hf-space/firebase.json deploy/hf-space/Caddyfile deploy/hf-space/start.sh ./
# Files checked out on Windows can carry CRLF line endings; the shell needs LF.
RUN sed -i 's/\r$//' start.sh Caddyfile
COPY --chown=user --from=web /web/dist web/dist

ENV PORT=7860 \
    PUBLIC_SCHEME=https \
    GOOGLE_CLOUD_PROJECT=demo-bassai \
    FIREBASE_STORAGE_BUCKET=demo-bassai.appspot.com \
    FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8081 \
    STORAGE_EMULATOR_HOST=http://127.0.0.1:9199 \
    GEMINI_BACKEND=studio \
    GEMINI_MODEL=gemini-3.6-flash \
    GEMINI_MODEL_HARD=gemini-3.8-flash \
    USE_ADK=false \
    DEV_AUTH_BYPASS=false \
    DEMO_MAX_ANALYSES_PER_HOUR=6

EXPOSE 7860
CMD ["sh", "start.sh"]
