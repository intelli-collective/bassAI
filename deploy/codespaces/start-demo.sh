#!/usr/bin/env bash
# Builds and starts the SiteSync one-container demo inside a GitHub Codespace.
# Runs on every Codespace start (postStartCommand). Safe to run again by hand:
#   bash deploy/codespaces/start-demo.sh
set -euo pipefail

cd "$(dirname "$0")/../.."
IMAGE=sitesync-demo
NAME=sitesync
PORT=7860

echo "==> Waiting for Docker"
for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
docker info >/dev/null 2>&1 || { echo "Docker did not start. Rebuild the Codespace." >&2; exit 1; }

echo "==> Building the demo image (first time takes about 5 to 10 minutes)"
# Docker inside a Codespace gets a bridge network with a larger MTU than the Codespace itself, so
# big HTTPS downloads (pypi, npm, Gemini uploads) can hang. Use the Codespace's network instead.
docker build --network host -f deploy/hf-space/Dockerfile -t "$IMAGE" .

echo "==> Starting the demo"
docker rm -f "$NAME" >/dev/null 2>&1 || true
# Host network: the app listens on port $PORT of the Codespace directly (no -p needed).
run_args=(-d --name "$NAME" --restart unless-stopped --network host)
if [ -n "${GEMINI_API_KEY:-}" ]; then
  # Pass the secret by name so its value never shows in the process list or logs.
  run_args+=(-e GEMINI_API_KEY)
  echo "    Real AI: on (GEMINI_API_KEY secret found)"
else
  echo "    Real AI: off (mock AI). Add a GEMINI_API_KEY Codespaces secret to turn it on."
fi
docker run "${run_args[@]}" "$IMAGE" >/dev/null

echo "==> Waiting for the app (about 30 to 60 seconds)"
ready=""
for _ in $(seq 1 90); do
  if curl -fsS "http://localhost:$PORT/api/health" >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
if [ -z "$ready" ]; then
  echo "The app did not answer in time. Last log lines:" >&2
  docker logs --tail 40 "$NAME" >&2 || true
  exit 1
fi

url="http://localhost:$PORT"
if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
  url="https://${CODESPACE_NAME}-${PORT}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  # Let judges open it without a GitHub sign-in. Organisations can block this; then do it in the Ports tab.
  gh codespace ports visibility "$PORT:public" -c "$CODESPACE_NAME" >/dev/null 2>&1 \
    && echo "    Port $PORT is public." \
    || echo "    Could not make port $PORT public. Ports tab > right-click $PORT > Port Visibility > Public."
fi

cat <<EOF

SiteSync demo is running:
  $url

Sign in with a demo account (password demo1234):
  supervisor1@demo.test  engineer@demo.test  owner@demo.test  admin@demo.test
Data resets when the Codespace stops. Logs: docker logs -f $NAME
EOF
