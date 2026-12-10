# S2 Capture and platform status
Owner: M2 · Last updated: 2026-12-10 12:00

## Done
- Branded email/password sign-in, password recovery and sign-out; role guards and home routes in the shared shell (with M4).
- Slice 1: upload, `videoPath` saved before `/process`, atomic claim, pending review items.
- Slice 2 (`feat/m2-qr-zone-scan`, `feat/m2-phone-recording`): zone QR scan (`baas:{pid}:{zoneId}`) checked against the project and its zones, manual zone list as fallback; MP4 type negotiation, permission/device error states, timer with 5-minute stop, no-microphone warning, phone camera-app fallback.
- Slice 3 (`fix/m2-reprocess-stale-items`): retries replace review items in batches, so no stale pending items; ffmpeg frame test; stuck `processing` captures can be retried after 6 minutes.
- Slice 4: removed the unused starter `shared/AuthGate.tsx` (`refactor/m2-remove-legacy-auth-gate`).
- Slice 5 (`feat/m2-capture-recovery`): retry upload and analysis on the same capture, refresh recovery from `?captureId=`, offline notice, repeat-tap guard.
- C5 error envelope for all HTTP errors; shared `api()` never throws on network or non-JSON replies (`fix/m2-c5-error-envelope`).
- Architecture diagram in `docs/ARCHITECTURE.md`; device test plan in `docs/testing/s2-device-test-plan.md`.

## In progress
- PR review and merge of the branches above (merge order in each PR).

## Next
- Run the device test plan on two Android phones and one laptop; record results.
- Real AI swap (I2) with M1 on the shared deployment; five-video end-to-end run with M1, M3, M4.

## Blocked on
- Shared Firebase configuration, seeded supervisor login and deployed API URL for the device run (waiting for M3 seed and team deploy).

## Contract changes requested
- None. Error responses now follow the existing C5 envelope.
- Note for the team: the build plan moves the idle-equipment alert to M3, but `AGENTS.md` and `api/routers/alerts.py` still list it as S2. Please confirm the owner.
