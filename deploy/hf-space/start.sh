#!/bin/sh
# Free demo container: emulators -> demo accounts and seed -> API -> one public port (Caddy).
# Data lives in memory: every restart starts again from the seed.
set -e
cd /home/user/app

if [ -z "${MOCK_AI:-}" ]; then
  if [ -n "${GEMINI_API_KEY:-}" ]; then export MOCK_AI=false; else export MOCK_AI=true; fi
fi
echo "Starting SiteSync demo (MOCK_AI=$MOCK_AI)"

firebase emulators:start --only auth,firestore,storage --project "$GOOGLE_CLOUD_PROJECT" > /tmp/emulators.log 2>&1 &
i=0
until grep -q "All emulators ready" /tmp/emulators.log; do
  i=$((i + 1))
  if [ "$i" -gt 120 ]; then echo "Emulators did not start:"; cat /tmp/emulators.log; exit 1; fi
  sleep 1
done
echo "Emulators ready"

python scripts/dev_emulator_setup.py --password "${DEMO_PASSWORD:-demo1234}"

uvicorn api.main:app --host 127.0.0.1 --port 8080 &
exec caddy run --config /home/user/app/Caddyfile --adapter caddyfile
