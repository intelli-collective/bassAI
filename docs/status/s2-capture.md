# S2 Capture and platform status
Owner: M2 · Last updated: 2026-12-10 20:00

## Done
- Sign-in, password recovery and sign-out; role guards and home routes in the shared shell (with M4).
- Slice 1: upload, `videoPath` saved before `/process`, atomic claim, pending review items.
- Slice 2: zone QR scan (`baas:{pid}:{zoneId}`) checked against the project, manual zone list as fallback; MP4 recording with permission and device states, timer with a 5-minute stop, no-microphone warning, phone camera-app fallback (PRs #13, #14).
- Slice 3: retries replace review items, so no stale pending items; ffmpeg frame test; a capture stuck in `processing` can be retried after 6 minutes (PR #10).
- Slice 4: removed the unused starter `shared/AuthGate.tsx` (PR #12).
- Slice 5: retry upload and analysis on the same capture, refresh recovery from `?captureId=`, offline notice, repeat-tap guard (PR #15).
- C5 error envelope for every API error; shared `api()` never throws (PR #11).
- Local Firebase emulators (`npm run emulators`, `scripts/dev_emulator_setup.py`, `docs/LOCAL_DEV.md`). Full capture path verified on them through the repo's rules: upload → `/process` → ready with 13 pending items and 8 evidence frames (PR #17).
- Architecture diagram (`docs/ARCHITECTURE.md`), device test plan (`docs/testing/s2-device-test-plan.md`), M2 entry in `AI_TOOLS.md`.

## In progress
- Demo without the Blaze plan: run on the emulators on one laptop, real Gemini through an AI Studio key (`GEMINI_BACKEND=studio`) with M1.

## Next
- Run the device test plan: laptop end to end; phones record with the camera app and the clip is uploaded with "Choose file".
- Five-video end-to-end run with M1, M3 and M4 on the emulator setup.
- After submission: move to the Blaze plan and deploy with `docs/DEPLOY.md` (Cloud Run, Hosting, rules, seed, smoke test).
- Architecture section and Antigravity screenshots for the submission (pick `docs/ARCHITECTURE.md` diagram or `docs/architecture.svg`).

## Blocked on
- Hosted deploy (I1): Cloud Run and Cloud Storage need the Blaze plan, which the team cannot enable now. Fallback in use: local backend for the demo (build plan, Risks).
- Real AI: an AI Studio Gemini API key in `.env` (waiting for M1).

## Contract changes requested
- None.
- Team to confirm: the build plan moves the idle-equipment alert to M3, but `AGENTS.md` and `api/routers/alerts.py` still list it as S2.
